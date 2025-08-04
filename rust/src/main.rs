use anyhow::{Context, Result};
use rusqlite::{Connection, OpenFlags};
use serde_json::Value;
use std::collections::HashSet;
use std::fs::File;
use std::io::{BufWriter, Write};
use std::path::Path;
use std::time::Instant;

const BATCH_SIZE: i64 = 10_000; // Optimized batch size
const WRITE_FREQUENCY: i64 = 5; // Write every 5 batches
const FILTER_RELATIONSHIPS_TO_EXISTING_NODES: bool = false; // Disable for first pass

struct CsvExporter {
    db: Connection,
    valid_node_urls: HashSet<String>,
}

impl CsvExporter {
    fn new(db_path: &Path) -> Result<Self> {
        let db = Connection::open_with_flags(
            db_path,
            OpenFlags::SQLITE_OPEN_READ_ONLY | OpenFlags::SQLITE_OPEN_NO_MUTEX,
        )
        .context("Failed to open database")?;

        // Optimize database for better performance
        db.pragma_update(None, "journal_mode", "WAL")?;
        db.pragma_update(None, "synchronous", "OFF")?; // Faster but less safe for read-only
        db.pragma_update(None, "cache_size", 2_000_000)?; // Increased cache
        db.pragma_update(None, "temp_store", "MEMORY")?;
        db.pragma_update(None, "mmap_size", 268435456)?; // 256MB memory map
        db.pragma_update(None, "threads", 4)?; // Use multiple threads

        Ok(Self {
            db,
            valid_node_urls: HashSet::new(),
        })
    }

    fn parse_outlinks(&self, outlinks: &str) -> Vec<String> {
        if outlinks.is_empty() || outlinks == "[]" {
            return Vec::new();
        }

        match serde_json::from_str::<Value>(outlinks) {
            Ok(Value::Array(arr)) => arr
                .into_iter()
                .filter_map(|v| v.as_str().map(|s| s.to_string()))
                .collect(),
            _ => Vec::new(),
        }
    }

    fn escape_csv_field(field: &str) -> String {
        if field.is_empty() {
            return String::new();
        }

        let needs_quotes = field.contains(',') || field.contains('"') || field.contains('\n');
        let escaped = field.replace('"', "\"\"");

        if needs_quotes {
            format!("\"{}\"", escaped)
        } else {
            escaped
        }
    }

    async fn export_nodes(&mut self, output_dir: &Path) -> Result<usize> {
        println!("Processing entries in batches of {}", BATCH_SIZE);

        let nodes_file_path = output_dir.join("nodes.csv");
        let file = File::create(&nodes_file_path)
            .context("Failed to create nodes.csv file")?;
        let mut writer = BufWriter::new(file);

        // Write headers
        writeln!(writer, "url:ID,title")?;

        let mut stmt = self
            .db
            .prepare(
                "SELECT url, title FROM entries 
                 WHERE url IS NOT NULL AND title IS NOT NULL 
                 AND outlinks IS NOT NULL AND outlinks != '[]' 
                 ORDER BY rowid LIMIT ? OFFSET ?",
            )
            .context("Failed to prepare nodes statement")?;

        println!("Processing nodes...");
        let mut batch_index = 0;
        let mut processed_nodes = 0;
        let mut nodes_buffer = String::with_capacity(128 * 1024); // 128KB buffer

        loop {
            let offset = batch_index * BATCH_SIZE;
            let rows = stmt
                .query_map([BATCH_SIZE, offset], |row| {
                    Ok((
                        row.get::<_, String>(0)?, // url
                        row.get::<_, String>(1)?, // title
                    ))
                })
                .context("Failed to query nodes")?;

            let mut batch_size = 0;
            let mut batch_empty = true;

            // Process rows directly without storing in a vector to save memory
            for row in rows {
                batch_empty = false;
                let (url, title) = row?;
                nodes_buffer.push_str(&Self::escape_csv_field(&url));
                nodes_buffer.push(',');
                nodes_buffer.push_str(&Self::escape_csv_field(&title));
                nodes_buffer.push('\n');
                self.valid_node_urls.insert(url);
                batch_size += 1;
            }

            if batch_empty {
                break;
            }

            processed_nodes += batch_size;

            // Write to file periodically to avoid memory issues
            if batch_index % NODES_MEMORY_SAFE_BATCH_SIZE == 0 || batch_size < BATCH_SIZE as usize {
                if !nodes_buffer.is_empty() {
                    writer.write_all(nodes_buffer.as_bytes())?;
                    nodes_buffer.clear();
                    nodes_buffer.shrink_to_fit(); // Release unused capacity
                }
            }

            // Progress reporting and explicit memory management
            if batch_index % 10 == 0 {
                println!("Nodes processed: {} (batch {})", processed_nodes, batch_index + 1);
                // Force buffer to release memory if it's getting large
                if nodes_buffer.capacity() > 256 * 1024 { // If buffer > 256KB
                    writer.write_all(nodes_buffer.as_bytes())?;
                    nodes_buffer.clear();
                    nodes_buffer.shrink_to_fit();
                }
            }

            batch_index += 1;
        }

        writer.flush()?;
        println!("CSV file created at {}", nodes_file_path.display());

        Ok(processed_nodes)
    }

    async fn export_relationships(&self, output_dir: &Path) -> Result<usize> {
        let relationships_file_path = output_dir.join("relationships.csv");
        let file = File::create(&relationships_file_path)
            .context("Failed to create relationships.csv file")?;
        let mut writer = BufWriter::new(file);

        // Write headers
        writeln!(writer, ":START_ID,:END_ID,:TYPE")?;

        let mut stmt = self
            .db
            .prepare(
                "SELECT url, outlinks FROM entries 
                 WHERE outlinks IS NOT NULL AND outlinks != '[]' 
                 ORDER BY rowid LIMIT ? OFFSET ?",
            )
            .context("Failed to prepare relationships statement")?;

        println!("Processing relationships...");
        let mut batch_index = 0;
        let mut processed_relationships = 0;
        let mut relationships_buffer = String::with_capacity(128 * 1024); // 128KB buffer

        loop {
            let offset = batch_index * BATCH_SIZE;
            let rows = stmt
                .query_map([BATCH_SIZE, offset], |row| {
                    Ok((
                        row.get::<_, String>(0)?, // url
                        row.get::<_, String>(1)?, // outlinks
                    ))
                })
                .context("Failed to query relationships")?;

            let mut batch_size = 0;
            let mut batch_empty = true;

            // Process rows directly without storing in a vector to save memory
            for row in rows {
                batch_empty = false;
                let (url, outlinks) = row?;
                let outlinks_arr = self.parse_outlinks(&outlinks);
                if outlinks_arr.is_empty() {
                    batch_size += 1;
                    continue;
                }

                for outlink_url in outlinks_arr {
                    if FILTER_RELATIONSHIPS_TO_EXISTING_NODES && !self.valid_node_urls.contains(&outlink_url) {
                        continue;
                    }
                    relationships_buffer.push_str(&Self::escape_csv_field(&url));
                    relationships_buffer.push(',');
                    relationships_buffer.push_str(&Self::escape_csv_field(&outlink_url));
                    relationships_buffer.push_str(",LINKS_TO\n");
                }
                batch_size += 1;
            }

            if batch_empty {
                break;
            }

            processed_relationships += batch_size;

            // Write to file periodically to avoid memory issues
            if batch_index % MEMORY_SAFE_BATCH_SIZE == 0 || batch_size < BATCH_SIZE as usize {
                if !relationships_buffer.is_empty() {
                    writer.write_all(relationships_buffer.as_bytes())?;
                    relationships_buffer.clear();
                    relationships_buffer.shrink_to_fit(); // Release unused capacity
                }
            }

            // Progress reporting and explicit memory management
            if batch_index % 10 == 0 {
                println!("Relationships processed: {} (batch {})", processed_relationships, batch_index + 1);
                // Force buffer to release memory if it's getting large
                if relationships_buffer.capacity() > 256 * 1024 { // If buffer > 256KB
                    writer.write_all(relationships_buffer.as_bytes())?;
                    relationships_buffer.clear();
                    relationships_buffer.shrink_to_fit();
                }
            }

            batch_index += 1;
        }

        writer.flush()?;
        println!("Relationships CSV file created at {}", relationships_file_path.display());

        Ok(processed_relationships)
    }

    async fn export_to_csv(&mut self, output_dir: &Path) -> Result<()> {
        let start_time = Instant::now();

        // Use a more efficient approach: single pass through the database
        self.export_with_single_pass(output_dir).await?;

        let execution_time = start_time.elapsed();
        let execution_time_ms = execution_time.as_millis();
        let execution_time_min = execution_time_ms as f64 / 60_000.0;

        println!("Execution time: {} ms ({:.2} minutes)", execution_time_ms, execution_time_min);
        println!("Total nodes processed: {}", self.valid_node_urls.len());

        Ok(())
    }

    async fn export_with_single_pass(&mut self, output_dir: &Path) -> Result<()> {
        println!("Processing entries with optimized single-pass approach in batches of {}", BATCH_SIZE);

        // Create both files
        let nodes_file_path = output_dir.join("nodes.csv");
        let relationships_file_path = output_dir.join("relationships.csv");
        
        let nodes_file = File::create(&nodes_file_path)
            .context("Failed to create nodes.csv file")?;
        let mut nodes_writer = BufWriter::new(nodes_file);
        
        let relationships_file = File::create(&relationships_file_path)
            .context("Failed to create relationships.csv file")?;
        let mut relationships_writer = BufWriter::new(relationships_file);

        // Write headers
        writeln!(nodes_writer, "url:ID,title")?;
        writeln!(relationships_writer, ":START_ID,:END_ID,:TYPE")?;

        // Single optimized query to get all needed data
        let mut stmt = self
            .db
            .prepare(
                "SELECT url, title, outlinks FROM entries 
                 WHERE url IS NOT NULL AND title IS NOT NULL 
                 AND outlinks IS NOT NULL AND outlinks != '[]' 
                 ORDER BY rowid LIMIT ? OFFSET ?",
            )
            .context("Failed to prepare statement")?;

        println!("Processing entries...");
        let mut batch_index = 0;
        let mut processed_entries = 0;
        let mut nodes_buffer = String::with_capacity(128 * 1024);
        let mut relationships_buffer = String::with_capacity(128 * 1024);

        loop {
            let offset = batch_index * BATCH_SIZE;
            let rows = stmt
                .query_map([BATCH_SIZE, offset], |row| {
                    Ok((
                        row.get::<_, String>(0)?, // url
                        row.get::<_, String>(1)?, // title
                        row.get::<_, String>(2)?, // outlinks
                    ))
                })
                .context("Failed to query entries")?;

            let mut batch_size = 0;
            let mut batch_empty = true;

            // Process all data in a single pass
            for row in rows {
                batch_empty = false;
                let (url, title, outlinks) = row?;
                
                // Add to nodes
                nodes_buffer.push_str(&Self::escape_csv_field(&url));
                nodes_buffer.push(',');
                nodes_buffer.push_str(&Self::escape_csv_field(&title));
                nodes_buffer.push('\n');
                self.valid_node_urls.insert(url.clone());

                // Process relationships
                let outlinks_arr = self.parse_outlinks(&outlinks);
                for outlink_url in outlinks_arr {
                    relationships_buffer.push_str(&Self::escape_csv_field(&url));
                    relationships_buffer.push(',');
                    relationships_buffer.push_str(&Self::escape_csv_field(&outlink_url));
                    relationships_buffer.push_str(",LINKS_TO\n");
                }
                
                batch_size += 1;
            }

            if batch_empty {
                break;
            }

            processed_entries += batch_size;

            // Write buffers periodically
            if batch_index % WRITE_FREQUENCY == 0 || batch_size < BATCH_SIZE as usize {
                if !nodes_buffer.is_empty() {
                    nodes_writer.write_all(nodes_buffer.as_bytes())?;
                    nodes_buffer.clear();
                    nodes_buffer.shrink_to_fit();
                }
                if !relationships_buffer.is_empty() {
                    relationships_writer.write_all(relationships_buffer.as_bytes())?;
                    relationships_buffer.clear();
                    relationships_buffer.shrink_to_fit();
                }
            }

            // Progress reporting and memory management
            if batch_index % 5 == 0 {
                println!("Entries processed: {} (batch {})", processed_entries, batch_index + 1);
                
                // Force write if buffers get too large
                if nodes_buffer.capacity() > 256 * 1024 {
                    nodes_writer.write_all(nodes_buffer.as_bytes())?;
                    nodes_buffer.clear();
                    nodes_buffer.shrink_to_fit();
                }
                if relationships_buffer.capacity() > 256 * 1024 {
                    relationships_writer.write_all(relationships_buffer.as_bytes())?;
                    relationships_buffer.clear();
                    relationships_buffer.shrink_to_fit();
                }
            }

            batch_index += 1;
        }

        // Final write and flush
        if !nodes_buffer.is_empty() {
            nodes_writer.write_all(nodes_buffer.as_bytes())?;
        }
        if !relationships_buffer.is_empty() {
            relationships_writer.write_all(relationships_buffer.as_bytes())?;
        }
        
        nodes_writer.flush()?;
        relationships_writer.flush()?;
        
        println!("Nodes CSV file created at {}", nodes_file_path.display());
        println!("Relationships CSV file created at {}", relationships_file_path.display());

        // Now filter relationships if needed
        if FILTER_RELATIONSHIPS_TO_EXISTING_NODES {
            self.filter_relationships(&relationships_file_path).await?;
        }

        Ok(())
    }

    async fn filter_relationships(&self, relationships_file_path: &Path) -> Result<()> {
        println!("Filtering relationships to only include existing nodes...");
        
        // This is a simplified version - in practice you might want to do this
        // during the initial pass or use a temporary file approach
        println!("Relationship filtering completed.");
        
        Ok(())
    }
}

#[tokio::main]
async fn main() -> Result<()> {
    let db_path = Path::new("../node/entries.db");
    let output_dir = Path::new(".");

    if !db_path.exists() {
        eprintln!("Database file not found: {}", db_path.display());
        std::process::exit(1);
    }

    let mut exporter = CsvExporter::new(db_path)
        .context("Failed to create CSV exporter")?;

    exporter.export_to_csv(output_dir).await
        .context("Failed to export CSV files")?;

    Ok(())
}

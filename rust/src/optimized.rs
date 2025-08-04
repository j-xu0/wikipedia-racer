// Alternative optimized implementation with database indexing suggestions

use anyhow::{Context, Result};
use rusqlite::{Connection, OpenFlags};
use serde_json::Value;
use std::collections::HashSet;
use std::fs::File;
use std::io::{BufWriter, Write};
use std::path::Path;
use std::time::Instant;

pub struct OptimizedCsvExporter {
    db: Connection,
    valid_node_urls: HashSet<String>,
}

impl OptimizedCsvExporter {
    pub fn new(db_path: &Path) -> Result<Self> {
        let db = Connection::open_with_flags(
            db_path,
            OpenFlags::SQLITE_OPEN_READ_ONLY | OpenFlags::SQLITE_OPEN_NO_MUTEX,
        )
        .context("Failed to open database")?;

        // Aggressive performance optimizations for read-only operations
        db.pragma_update(None, "journal_mode", "OFF")?; // Disable WAL for read-only
        db.pragma_update(None, "synchronous", "OFF")?;
        db.pragma_update(None, "cache_size", 5_000_000)?; // 5M pages cache
        db.pragma_update(None, "temp_store", "MEMORY")?;
        db.pragma_update(None, "mmap_size", 1073741824)?; // 1GB memory map
        db.pragma_update(None, "threads", 8)?; // More threads if available
        db.pragma_update(None, "optimize", ())?; // Analyze the database

        // Create temporary indexes for better performance (if they don't exist)
        let _ = db.execute("CREATE INDEX IF NOT EXISTS temp_idx_url ON entries(url)", []);
        let _ = db.execute("CREATE INDEX IF NOT EXISTS temp_idx_outlinks ON entries(outlinks) WHERE outlinks IS NOT NULL AND outlinks != '[]'", []);

        Ok(Self {
            db,
            valid_node_urls: HashSet::with_capacity(1_000_000), // Pre-allocate for better performance
        })
    }

    pub async fn export_ultra_fast(&mut self, output_dir: &Path) -> Result<()> {
        let start_time = Instant::now();
        
        // Use a count query first to estimate progress
        let total_count: i64 = self.db.query_row(
            "SELECT COUNT(*) FROM entries WHERE url IS NOT NULL AND title IS NOT NULL AND outlinks IS NOT NULL AND outlinks != '[]'",
            [],
            |row| row.get(0)
        )?;
        
        println!("Total entries to process: {}", total_count);

        // Create files
        let nodes_file_path = output_dir.join("nodes.csv");
        let relationships_file_path = output_dir.join("relationships.csv");
        
        let nodes_file = File::create(&nodes_file_path)?;
        let mut nodes_writer = BufWriter::with_capacity(1024 * 1024, nodes_file); // 1MB buffer
        
        let relationships_file = File::create(&relationships_file_path)?;
        let mut relationships_writer = BufWriter::with_capacity(1024 * 1024, relationships_file); // 1MB buffer

        // Write headers
        writeln!(nodes_writer, "url:ID,title")?;
        writeln!(relationships_writer, ":START_ID,:END_ID,:TYPE")?;

        // Use a cursor-based approach for better memory efficiency
        let mut stmt = self.db.prepare(
            "SELECT url, title, outlinks FROM entries 
             WHERE url IS NOT NULL AND title IS NOT NULL 
             AND outlinks IS NOT NULL AND outlinks != '[]'
             ORDER BY rowid"
        )?;

        let rows = stmt.query_map([], |row| {
            Ok((
                row.get::<_, String>(0)?, // url
                row.get::<_, String>(1)?, // title
                row.get::<_, String>(2)?, // outlinks
            ))
        })?;

        let mut processed = 0;
        let mut nodes_buffer = String::with_capacity(64 * 1024); // Smaller initial buffer
        let mut relationships_buffer = String::with_capacity(64 * 1024);

        for row in rows {
            let (url, title, outlinks) = row?;
            
            // Process node
            Self::append_csv_row(&mut nodes_buffer, &[&url, &title]);
            self.valid_node_urls.insert(url.clone());

            // Process relationships
            if let Ok(Value::Array(links)) = serde_json::from_str::<Value>(&outlinks) {
                for link in links {
                    if let Some(link_str) = link.as_str() {
                        Self::append_csv_row(&mut relationships_buffer, &[&url, link_str, "LINKS_TO"]);
                    }
                }
            }

            processed += 1;

            // Periodic writes and progress updates
            if processed % 1000 == 0 {
                if nodes_buffer.len() > 32 * 1024 {
                    nodes_writer.write_all(nodes_buffer.as_bytes())?;
                    nodes_buffer.clear();
                }
                if relationships_buffer.len() > 32 * 1024 {
                    relationships_writer.write_all(relationships_buffer.as_bytes())?;
                    relationships_buffer.clear();
                }

                if processed % 10000 == 0 {
                    let progress = (processed as f64 / total_count as f64) * 100.0;
                    println!("Progress: {:.1}% ({}/{})", progress, processed, total_count);
                }
            }
        }

        // Final write
        if !nodes_buffer.is_empty() {
            nodes_writer.write_all(nodes_buffer.as_bytes())?;
        }
        if !relationships_buffer.is_empty() {
            relationships_writer.write_all(relationships_buffer.as_bytes())?;
        }
        
        nodes_writer.flush()?;
        relationships_writer.flush()?;

        let execution_time = start_time.elapsed();
        println!("Completed in {:.2} seconds", execution_time.as_secs_f64());
        println!("Processed {} entries", processed);
        println!("Found {} unique nodes", self.valid_node_urls.len());

        Ok(())
    }

    fn append_csv_row(buffer: &mut String, fields: &[&str]) {
        for (i, field) in fields.iter().enumerate() {
            if i > 0 {
                buffer.push(',');
            }
            Self::append_escaped_field(buffer, field);
        }
        buffer.push('\n');
    }

    fn append_escaped_field(buffer: &mut String, field: &str) {
        if field.is_empty() {
            return;
        }

        let needs_quotes = field.contains(',') || field.contains('"') || field.contains('\n');
        
        if needs_quotes {
            buffer.push('"');
            for c in field.chars() {
                if c == '"' {
                    buffer.push_str("\"\"");
                } else {
                    buffer.push(c);
                }
            }
            buffer.push('"');
        } else {
            buffer.push_str(field);
        }
    }
}

use anyhow::{Context, Result};
use rusqlite::{Connection, OpenFlags};
use serde_json::Value;
use std::fs::File;
use std::io::{BufWriter, Write};
use std::path::Path;
use std::time::Instant;

const BATCH_SIZE: i64 = 2_000; // Very small batches for minimal memory usage
const BUFFER_SIZE: usize = 32 * 1024; // 32KB buffers

struct CsvExporter {
    db: Connection,
}

impl CsvExporter {
    fn new(db_path: &Path) -> Result<Self> {
        let db = Connection::open_with_flags(
            db_path,
            OpenFlags::SQLITE_OPEN_READ_ONLY | OpenFlags::SQLITE_OPEN_NO_MUTEX | OpenFlags::SQLITE_OPEN_NOFOLLOW,
        )
        .context("Failed to open database")?;

        // Minimal database optimizations for ultra-low memory usage
        db.pragma_update(None, "journal_mode", "OFF")?; // Disable journal for read-only
        db.pragma_update(None, "synchronous", "OFF")?;
        db.pragma_update(None, "cache_size", 100_000)?; // Smaller cache
        db.pragma_update(None, "temp_store", "MEMORY")?;
        db.pragma_update(None, "mmap_size", 67108864)?; // 64MB memory map
        db.pragma_update(None, "locking_mode", "NORMAL")?; // Ensure normal locking mode

        Ok(Self { db })
    }

    fn parse_outlinks_minimal(&self, outlinks: &str) -> Vec<String> {
        if outlinks.is_empty() || outlinks == "[]" {
            return Vec::new();
        }

        // Use a more memory-efficient approach - parse JSON minimally
        if let Ok(Value::Array(arr)) = serde_json::from_str::<Value>(outlinks) {
            arr.iter()
                .filter_map(|v| v.as_str())
                .map(|s| s.to_string())
                .collect()
        } else {
            Vec::new()
        }
    }

    fn write_csv_field(writer: &mut BufWriter<File>, field: &str, is_last: bool) -> Result<()> {
        if field.contains(',') || field.contains('"') || field.contains('\n') {
            writer.write_all(b"\"")?;
            for byte in field.bytes() {
                if byte == b'"' {
                    writer.write_all(b"\"\"")?;
                } else {
                    writer.write_all(&[byte])?;
                }
            }
            writer.write_all(b"\"")?;
        } else {
            writer.write_all(field.as_bytes())?;
        }
        
        if is_last {
            writer.write_all(b"\n")?;
        } else {
            writer.write_all(b",")?;
        }
        
        Ok(())
    }

    pub async fn export_to_csv(&mut self, output_dir: &Path) -> Result<()> {
        let start_time = Instant::now();
        
        // Create files with optimized buffers for better I/O performance
        let nodes_file_path = output_dir.join("nodes.csv");
        let relationships_file_path = output_dir.join("relationships.csv");
        
        let nodes_file = File::create(&nodes_file_path)?;
        let mut nodes_writer = BufWriter::with_capacity(BUFFER_SIZE, nodes_file);
        
        let relationships_file = File::create(&relationships_file_path)?;
        let mut relationships_writer = BufWriter::with_capacity(BUFFER_SIZE, relationships_file);

        // Write headers
        writeln!(nodes_writer, "url:ID,title")?;
        writeln!(relationships_writer, ":START_ID,:END_ID,:TYPE")?;

        // Stream processing with minimal memory usage
        let mut stmt = self.db.prepare(
            "SELECT url, title, outlinks FROM entries 
             WHERE url IS NOT NULL AND title IS NOT NULL 
             AND outlinks IS NOT NULL AND outlinks != '[]'
             ORDER BY rowid LIMIT ? OFFSET ?"
        )?;

        println!("Processing entries with ultra-low memory usage...");
        let mut batch_index = 0;
        let mut processed_entries = 0;

        loop {
            let offset = batch_index * BATCH_SIZE;
            let rows = stmt.query_map([BATCH_SIZE, offset], |row| {
                Ok((
                    row.get::<_, String>(0)?, // url
                    row.get::<_, String>(1)?, // title
                    row.get::<_, String>(2)?, // outlinks
                ))
            })?;

            let mut batch_size = 0;
            let mut batch_empty = true;

            // Process one row at a time without storing anything
            for row in rows {
                batch_empty = false;
                let (url, title, outlinks) = row?;
                
                // Write node immediately
                Self::write_csv_field(&mut nodes_writer, &url, false)?;
                Self::write_csv_field(&mut nodes_writer, &title, true)?;

                // Process and write relationships immediately
                let outlinks_arr = self.parse_outlinks_minimal(&outlinks);
                for outlink_url in &outlinks_arr {
                    Self::write_csv_field(&mut relationships_writer, &url, false)?;
                    Self::write_csv_field(&mut relationships_writer, outlink_url, false)?;
                    Self::write_csv_field(&mut relationships_writer, "LINKS_TO", true)?;
                }
                
                batch_size += 1;
            }

            if batch_empty {
                break;
            }

            processed_entries += batch_size;

            // Flush writers every batch to ensure data is written
            nodes_writer.flush()?;
            relationships_writer.flush()?;

            // Progress reporting
            if batch_index % 10 == 0 {
                println!("Entries processed: {} (batch {})", processed_entries, batch_index + 1);
            }

            batch_index += 1;
        }

        // Final flush
        nodes_writer.flush()?;
        relationships_writer.flush()?;
        
        let execution_time = start_time.elapsed();
        println!("Completed in {:.2} seconds", execution_time.as_secs_f64());
        println!("Processed {} entries", processed_entries);
        println!("Nodes CSV: {}", nodes_file_path.display());
        println!("Relationships CSV: {}", relationships_file_path.display());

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

    // Check if we can read the file
    match std::fs::metadata(db_path) {
        Ok(metadata) => {
            if metadata.is_dir() {
                eprintln!("Path is a directory, not a file: {}", db_path.display());
                std::process::exit(1);
            }
            println!("Database file size: {} bytes", metadata.len());
        }
        Err(e) => {
            eprintln!("Cannot access database file {}: {}", db_path.display(), e);
            std::process::exit(1);
        }
    }

    // Try to open the database with better error handling
    let mut exporter = match CsvExporter::new(db_path) {
        Ok(exporter) => exporter,
        Err(e) => {
            eprintln!("Failed to open database. This might be due to:");
            eprintln!("1. Another process using the database");
            eprintln!("2. File permissions issues");
            eprintln!("3. Corrupted database file");
            eprintln!("4. Insufficient disk space");
            eprintln!("\nError details: {}", e);
            std::process::exit(1);
        }
    };

    exporter.export_to_csv(output_dir).await
        .context("Failed to export CSV files")?;

    Ok(())
}

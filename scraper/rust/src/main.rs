use anyhow::{Context, Result};
use rusqlite::{Connection, OpenFlags, Row};
use serde_json::Value;
use std::fs::File;
use std::io::{BufWriter, Write};
use std::path::Path;
use std::time::Instant;

// Faster configuration: larger in-memory buffers & single-pass query (no LIMIT/OFFSET scanning)
const NODE_REL_BUFFER_FLUSH_THRESHOLD: usize = 8 * 1024 * 1024; // 8MB flush threshold per file
const IO_BUFFER_SIZE: usize = 512 * 1024; // Larger OS write buffers (512KB)

struct CsvExporter { db: Connection }

impl CsvExporter {
    fn new(db_path: &Path) -> Result<Self> {
            let db = Connection::open_with_flags(
                db_path,
                OpenFlags::SQLITE_OPEN_READ_ONLY,
            )
            .context("Failed to open database")?;

            // Removed PRAGMA settings for compatibility

            Ok(Self { db })
    }

    fn parse_outlinks_fast(&self, outlinks: &str) -> Vec<String> {
        if outlinks.is_empty() || outlinks == "[]" { return Vec::new(); }
        // Accept either an array of strings or generic JSON array of strings
        if let Ok(v) = serde_json::from_str::<Vec<String>>(outlinks) { return v; }
        if let Ok(Value::Array(arr)) = serde_json::from_str::<Value>(outlinks) {
            return arr.iter().filter_map(|v| v.as_str().map(|s| s.to_owned())).collect();
        }
        Vec::new()
    }

    #[inline]
    fn escape_csv(field: &str, out: &mut String) {
        if field.contains([',', '"', '\n']) {
            out.push('"');
            for ch in field.chars() {
                if ch == '"' { out.push_str("\"\""); } else { out.push(ch); }
            }
            out.push('"');
        } else {
            out.push_str(field);
        }
    }

    fn row_to_tuple(row: &Row<'_>) -> rusqlite::Result<(String, String, String)> {
        Ok((row.get(0)?, row.get(1)?, row.get(2)?))
    }

    pub async fn export_to_csv(&mut self, output_dir: &Path) -> Result<()> {
        let start_time = Instant::now();
        
        // Create files (larger buffered writers)
        let nodes_file_path = output_dir.join("nodes.csv");
        let rels_file_path = output_dir.join("relationships.csv");
        let mut nodes_writer = BufWriter::with_capacity(IO_BUFFER_SIZE, File::create(&nodes_file_path)?);
        let mut rels_writer  = BufWriter::with_capacity(IO_BUFFER_SIZE, File::create(&rels_file_path)?);

        nodes_writer.write_all(b"url:ID,title\n")?;
        rels_writer.write_all(b":START_ID,:END_ID,:TYPE\n")?;

        // Single-pass query eliminates O(n^2) LIMIT/OFFSET cost.
        let mut stmt = self.db.prepare(
            "SELECT url, title, outlinks FROM entries \
             WHERE url IS NOT NULL AND title IS NOT NULL \
             ORDER BY rowid"
        )?;
        let mut rows = stmt.query([])?;

        let mut nodes_buffer = String::with_capacity(NODE_REL_BUFFER_FLUSH_THRESHOLD.min(1_000_000));
        let mut rels_buffer  = String::with_capacity(NODE_REL_BUFFER_FLUSH_THRESHOLD.min(1_000_000));
        let mut processed: u64 = 0;

        while let Some(row) = rows.next()? {
            let (url, title, outlinks) = Self::row_to_tuple(row)?;

            // Build node line
            Self::escape_csv(&url, &mut nodes_buffer); nodes_buffer.push(',');
            Self::escape_csv(&title, &mut nodes_buffer); nodes_buffer.push('\n');

            // Relationships (only if outlinks non-empty)
            if !outlinks.is_empty() && outlinks != "[]" {
                let out_vec = self.parse_outlinks_fast(&outlinks);
                if !out_vec.is_empty() {
                    for target in out_vec {
                        Self::escape_csv(&url, &mut rels_buffer); rels_buffer.push(',');
                        Self::escape_csv(&target, &mut rels_buffer); rels_buffer.push(',');
                        rels_buffer.push_str("LINKS_TO\n");
                    }
                }
            }

            processed += 1;
            if processed % 50_000 == 0 { // periodic progress
                println!("Processed {} entries", processed);
            }

            // Flush large buffers
            if nodes_buffer.len() >= NODE_REL_BUFFER_FLUSH_THRESHOLD { nodes_writer.write_all(nodes_buffer.as_bytes())?; nodes_buffer.clear(); }
            if rels_buffer.len()  >= NODE_REL_BUFFER_FLUSH_THRESHOLD { rels_writer.write_all(rels_buffer.as_bytes())?; rels_buffer.clear(); }
        }

        // Final buffer flush
        if !nodes_buffer.is_empty() { nodes_writer.write_all(nodes_buffer.as_bytes())?; }
        if !rels_buffer.is_empty()  { rels_writer.write_all(rels_buffer.as_bytes())?; }
        nodes_writer.flush()?;
        rels_writer.flush()?;

        let elapsed = start_time.elapsed();
        println!("Completed in {:.2} seconds ({} entries)", elapsed.as_secs_f64(), processed);
        println!("Nodes CSV: {}", nodes_file_path.display());
        println!("Relationships CSV: {}", rels_file_path.display());

        Ok(())
    }
}

#[tokio::main]
async fn main() -> Result<()> {
    let db_path = Path::new("../node/entries.db");
    let output_dir = Path::new("output"); // Change to desired output directory

    if !db_path.exists() {
        eprintln!("Database file not found: {}", db_path.display());
        std::process::exit(1);
    }

    // Create output directory if it does not exist
    if !output_dir.exists() {
        std::fs::create_dir_all(output_dir)
            .context(format!("Failed to create output directory: {}", output_dir.display()))?;
    }

    let mut exporter = CsvExporter::new(db_path)
        .context("Failed to create CSV exporter")?;

    exporter.export_to_csv(output_dir).await
        .context("Failed to export CSV files")?;

    Ok(())
}

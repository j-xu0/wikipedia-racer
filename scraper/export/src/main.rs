use anyhow::{ensure, Context, Result};
use memmap2::{Mmap, MmapMut};
use rusqlite::{params, Connection, OpenFlags};
use serde_json::{json, Value};
use std::collections::HashMap;
use std::fs::{self, File, OpenOptions};
use std::io::{BufReader, BufWriter, Read, Seek, Write};
use std::path::{Path, PathBuf};
use std::time::Instant;

const NPY_HEADER_SIZE: usize = 128;

fn write_npy_header(writer: &mut impl Write, dtype: &str, count: u64) -> Result<()> {
    let mut header =
        format!("{{'descr': '{dtype}', 'fortran_order': False, 'shape': ({count},), }}");
    let header_len = NPY_HEADER_SIZE - 10;
    header.extend(std::iter::repeat_n(' ', header_len - 1 - header.len()));
    header.push('\n');
    writer.write_all(b"\x93NUMPY\x01\x00")?;
    writer.write_all(&(header_len as u16).to_le_bytes())?;
    writer.write_all(header.as_bytes())?;
    Ok(())
}

fn write_offsets(path: &Path, offsets: &[u64]) -> Result<()> {
    let mut writer = BufWriter::new(File::create(path)?);
    write_npy_header(&mut writer, "<u8", offsets.len() as u64)?;
    for offset in offsets {
        writer.write_all(&offset.to_le_bytes())?;
    }
    writer.flush()?;
    Ok(())
}

fn write_in_neighbors(
    dir: &Path,
    out_offsets: &[u64],
    mut cursors: Vec<u64>,
    edge_count: u64,
) -> Result<()> {
    let outgoing = File::open(dir.join("out_neighbors.npy"))?;
    let mut incoming = OpenOptions::new()
        .read(true)
        .write(true)
        .create_new(true)
        .open(dir.join("in_neighbors.npy"))?;
    write_npy_header(&mut incoming, "<i4", edge_count)?;
    incoming.set_len(NPY_HEADER_SIZE as u64 + 4 * edge_count)?;
    if edge_count == 0 {
        return Ok(());
    }

    // Both files are private to this export until the mappings are dropped.
    // Transpose directly on disk without allocating an edge-sized heap buffer.
    let outgoing = unsafe { Mmap::map(&outgoing)? };
    let mut incoming = unsafe { MmapMut::map_mut(&incoming)? };
    for (source, bounds) in out_offsets.windows(2).enumerate() {
        let start = NPY_HEADER_SIZE + 4 * bounds[0] as usize;
        let end = NPY_HEADER_SIZE + 4 * bounds[1] as usize;
        let source = (source as i32).to_le_bytes();
        for bytes in outgoing[start..end].chunks_exact(4) {
            let target = i32::from_le_bytes(bytes.try_into()?) as usize;
            let cursor = &mut cursors[target];
            let start = NPY_HEADER_SIZE + 4 * *cursor as usize;
            incoming[start..start + 4].copy_from_slice(&source);
            *cursor += 1;
        }
    }
    incoming.flush()?;
    Ok(())
}

fn parse_links(raw: &str) -> Vec<Value> {
    // Malformed lists and non-string elements do not contribute edges.
    serde_json::from_str(raw).unwrap_or_default()
}

fn intern_url(urls: &mut HashMap<String, u32>, url: String) -> Result<u32> {
    let next =
        i32::try_from(urls.len()).context("Graph exceeds the signed 32-bit node ID limit")?;
    Ok(*urls.entry(url).or_insert(next as u32))
}

fn spool_links(
    db: &Connection,
    spool: &mut impl Write,
    urls: &mut HashMap<String, u32>,
) -> Result<(usize, u64)> {
    let mut statement = db.prepare(
        "SELECT url, outlinks FROM entries
         WHERE url IS NOT NULL AND title IS NOT NULL AND outlinks IS NOT NULL
         ORDER BY rowid",
    )?;
    let mut rows = statement.query([])?;
    let mut groups = 0;
    let mut edges = 0;
    while let Some(row) = rows.next()? {
        let mut links = parse_links(row.get_ref(1)?.as_str()?);
        links.retain(Value::is_string);
        if links.is_empty() {
            continue;
        }
        let count = u32::try_from(links.len()).context("Too many links for one article")?;
        let source = intern_url(urls, row.get(0)?)?;
        spool.write_all(&source.to_le_bytes())?;
        spool.write_all(&count.to_le_bytes())?;
        for link in links {
            if let Value::String(target) = link {
                let target = intern_url(urls, target)?;
                spool.write_all(&target.to_le_bytes())?;
            }
        }
        groups += 1;
        edges += u64::from(count);
    }
    spool.flush()?;
    Ok((groups, edges))
}

fn read_spool_id(spool: &mut impl Read) -> Result<usize> {
    let mut bytes = [0; 4];
    spool.read_exact(&mut bytes)?;
    Ok(u32::from_le_bytes(bytes) as usize)
}

fn report_phase(name: &str, phase: &mut Instant) {
    println!("{name}: {:.2}s", phase.elapsed().as_secs_f64());
    *phase = Instant::now();
}

fn export(db: &mut Connection, dir: &Path) -> Result<(usize, u64)> {
    let mut phase = Instant::now();
    let snapshot = db.transaction()?;
    let mut spool = BufWriter::with_capacity(512 * 1024, tempfile::tempfile_in(dir)?);
    let mut urls = HashMap::new();
    let (groups, edge_count) = spool_links(&snapshot, &mut spool, &mut urls)?;
    let node_count = urls.len();
    report_phase("Spool links and find connected URLs", &mut phase);

    let mut lookup = Connection::open(dir.join("nodes.sqlite"))?;
    let index = lookup.transaction()?;
    index.execute_batch(
        "CREATE TABLE nodes (id INTEGER PRIMARY KEY, url TEXT NOT NULL);
         CREATE TABLE titles (title TEXT NOT NULL, id INTEGER NOT NULL);",
    )?;

    let mut remap = vec![0_i32; node_count];
    {
        let mut insert_node = index.prepare("INSERT INTO nodes VALUES (?, ?)")?;
        let mut insert_title = index.prepare("INSERT INTO titles VALUES (?, ?)")?;
        let mut next_id = 0_usize;
        let mut add_node = |url: &str, temporary_id: u32| -> Result<i32> {
            let id = i32::try_from(next_id)?;
            insert_node.execute(params![id, url])?;
            remap[temporary_id as usize] = id;
            next_id += 1;
            Ok(id)
        };

        let mut nodes = snapshot.prepare(
            "SELECT url, title FROM entries
             WHERE url IS NOT NULL AND title IS NOT NULL ORDER BY rowid",
        )?;
        let mut rows = nodes.query([])?;
        while let Some(row) = rows.next()? {
            let url = row.get_ref(0)?.as_str()?;
            if let Some(temporary_id) = urls.remove(url) {
                let id = add_node(url, temporary_id)?;
                let title = row.get_ref(1)?.as_str()?;
                insert_title.execute(params![title, id])?;
            }
        }

        // Remaining URLs have no article metadata. Assign IDs in first-link order.
        let mut missing: Vec<_> = urls.into_iter().collect();
        missing.sort_unstable_by_key(|(_, temporary_id)| *temporary_id);
        for (url, temporary_id) in missing {
            add_node(&url, temporary_id)?;
        }
    }
    snapshot.commit()?;
    report_phase("Write article lookup rows", &mut phase);

    let mut out_offsets = Vec::with_capacity(node_count + 1);
    let mut in_counts = vec![0_u64; node_count];
    let mut written = 0_u64;
    {
        let mut spool = BufReader::with_capacity(512 * 1024, spool.into_inner()?);
        spool.rewind()?;
        let mut writer =
            BufWriter::with_capacity(512 * 1024, File::create(dir.join("out_neighbors.npy"))?);
        write_npy_header(&mut writer, "<i4", edge_count)?;
        for _ in 0..groups {
            let source = remap[read_spool_id(&mut spool)?] as usize;
            let count = read_spool_id(&mut spool)?;
            // Source groups are in rowid order. Fill gaps for nodes without outgoing links.
            out_offsets.resize(source + 1, written);
            for _ in 0..count {
                let target = remap[read_spool_id(&mut spool)?];
                writer.write_all(&target.to_le_bytes())?;
                in_counts[target as usize] += 1;
            }
            written += count as u64;
        }
        writer.flush()?;
    }
    out_offsets.resize(node_count + 1, written);
    drop(remap);
    report_phase("Write outgoing adjacency", &mut phase);
    index.commit()?;

    // The lookup indexes and incoming adjacency write to separate files.
    // Build the indexes in bulk after inserting the rows.
    let lookup_worker = std::thread::spawn(move || -> Result<()> {
        let mut started = Instant::now();
        let indexes = lookup.transaction()?;
        indexes.execute_batch(
            "CREATE UNIQUE INDEX node_url_lookup ON nodes(url);
             CREATE INDEX title_lookup ON titles(title, id);",
        )?;
        indexes.commit()?;
        lookup.close().map_err(|(_, error)| error)?;
        report_phase("Build lookup indexes", &mut started);
        Ok(())
    });

    let adjacency_result = (|| -> Result<()> {
        let mut started = Instant::now();
        write_adjacency(dir, &out_offsets, in_counts, edge_count)?;
        report_phase("Write offsets and incoming adjacency", &mut started);
        Ok(())
    })();
    let lookup_result = lookup_worker
        .join()
        .map_err(|_| anyhow::anyhow!("Lookup index worker panicked"))?;
    adjacency_result?;
    lookup_result?;
    report_phase("Finish lookup and adjacency (wall time)", &mut phase);

    fs::write(
        dir.join("metadata.json"),
        serde_json::to_vec_pretty(
            &json!({"version": 1, "nodes": node_count, "edges": edge_count}),
        )?,
    )?;
    Ok((node_count, edge_count))
}

fn write_adjacency(
    dir: &Path,
    out_offsets: &[u64],
    mut in_counts: Vec<u64>,
    edge_count: u64,
) -> Result<()> {
    let mut total = 0;
    for count in &mut in_counts {
        let next = total + *count;
        *count = total;
        total = next;
    }
    write_offsets(&dir.join("out_offsets.npy"), out_offsets)?;
    in_counts.push(edge_count);
    write_offsets(&dir.join("in_offsets.npy"), &in_counts)?;
    write_in_neighbors(dir, out_offsets, in_counts, edge_count)
}

fn main() -> Result<()> {
    let mut args = std::env::args_os().skip(1);
    let db_path = args
        .next()
        .map_or_else(|| PathBuf::from("../crawler/entries.db"), PathBuf::from);
    let output = args
        .next()
        .map_or_else(|| PathBuf::from("wiki_csr"), PathBuf::from);
    ensure!(
        args.next().is_none(),
        "Usage: sqlite-to-csr [DATABASE [OUTPUT_DIR]]"
    );

    let start = Instant::now();
    let mut db = Connection::open_with_flags(&db_path, OpenFlags::SQLITE_OPEN_READ_ONLY)
        .with_context(|| format!("Failed to open {}", db_path.display()))?;
    ensure!(
        !output.try_exists()?,
        "Output already exists: {}",
        output.display()
    );
    let parent = output
        .parent()
        .filter(|path| !path.as_os_str().is_empty())
        .unwrap_or(Path::new("."));
    fs::create_dir_all(parent)?;
    let staging = tempfile::Builder::new()
        .prefix(".csr-export-")
        .tempdir_in(parent)?;
    let (nodes, edges) = export(&mut db, staging.path()).context("Failed to export CSR")?;
    fs::rename(staging.path(), &output)
        .with_context(|| format!("Failed to publish {}", output.display()))?;
    println!(
        "Wrote {nodes} nodes and {edges} directed links to {} in {:.2}s",
        output.display(),
        start.elapsed().as_secs_f64()
    );
    Ok(())
}

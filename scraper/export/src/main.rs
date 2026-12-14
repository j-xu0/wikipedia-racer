use anyhow::{ensure, Context, Result};
use memmap2::Mmap;
use rayon::prelude::*;
use rusqlite::{params, Connection, OpenFlags};
use serde_json::json;
mod links;
mod spool;
use ahash::AHashMap as HashMap;
use std::fs::{self, File};
use std::io::{BufWriter, Write};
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
    cursors: Vec<u64>,
    edge_count: u64,
    tile_edges: u64,
) -> Result<()> {
    let outgoing = File::open(dir.join("out_neighbors.npy"))?;
    // The file is private to this export and has no writers.
    let outgoing = unsafe { Mmap::map(&outgoing)? };
    let mut writer =
        BufWriter::with_capacity(512 * 1024, File::create(dir.join("in_neighbors.npy"))?);
    write_npy_header(&mut writer, "<i4", edge_count)?;
    // Random writes to file-backed mappings trigger repeated writeback/COW of
    // partially filled pages. Fill bounded anonymous buffers, then write once.
    for base in (0..edge_count).step_by(tile_edges as usize) {
        let end = (base + tile_edges).min(edge_count);
        // A high-degree target may span several tiles. Replaying from the
        // original cursors keeps duplicate edges and source order intact.
        let first = cursors.partition_point(|n| *n <= base).saturating_sub(1);
        let last = cursors.partition_point(|n| *n < end);
        let mut incoming = vec![0_i32; (end - base) as usize];
        let mut positions = cursors[first..last].to_vec();
        for (source, bounds) in out_offsets.windows(2).enumerate() {
            let start = NPY_HEADER_SIZE + 4 * bounds[0] as usize;
            let outgoing_end = NPY_HEADER_SIZE + 4 * bounds[1] as usize;
            for bytes in outgoing[start..outgoing_end].chunks_exact(4) {
                let target = i32::from_le_bytes(bytes.try_into()?) as usize;
                if target >= first && target < last {
                    let cursor = &mut positions[target - first];
                    if *cursor >= base && *cursor < end {
                        incoming[(*cursor - base) as usize] = source as i32;
                    }
                    *cursor += 1;
                }
            }
        }
        for chunk in incoming.chunks(128 * 1024) {
            let mut bytes = Vec::with_capacity(4 * chunk.len());
            for n in chunk {
                bytes.extend_from_slice(&n.to_le_bytes());
            }
            writer.write_all(&bytes)?;
        }
    }
    writer.flush()?;
    writer.get_ref().sync_all()?;
    Ok(())
}

fn intern_url(urls: &mut HashMap<String, u32>, url: &str) -> Result<u32> {
    if let Some(id) = urls.get(url) {
        return Ok(*id);
    }
    let next =
        i32::try_from(urls.len()).context("Graph exceeds the signed 32-bit node ID limit")? as u32;
    urls.insert(url.to_owned(), next);
    Ok(next)
}

struct SpoolSummary {
    groups: usize,
    edge_count: u64,
    titles: Vec<String>,
    title_errors: HashMap<usize, rusqlite::Error>,
    connected: Vec<bool>,
}

struct ParsedRow {
    source: u32,
    targets: Vec<u32>,
    missing: Vec<(usize, String)>,
}

fn spool_links(
    db: &Connection,
    spool: &mut spool::Spool,
    urls: &mut HashMap<String, u32>,
) -> Result<SpoolSummary> {
    // Assign provisional metadata IDs first, so parsing workers can resolve the
    // common case through an immutable map without locks or per-edge allocation.
    let mut titles = Vec::new();
    let mut title_errors = HashMap::new();
    let mut metadata = db.prepare(
        "SELECT url,title FROM entries WHERE url IS NOT NULL AND title IS NOT NULL ORDER BY rowid",
    )?;
    let mut rows = metadata.query([])?;
    while let Some(row) = rows.next()? {
        intern_url(urls, row.get_ref(0)?.as_str()?)?;
        match row.get(1) {
            Ok(title) => titles.push(title),
            Err(error) => {
                // Isolated metadata is never exported. Preserve its decoding
                // error without making it fatal until connectivity is known.
                title_errors.insert(titles.len(), error);
                titles.push(String::new());
            }
        }
    }
    let mut connected = vec![false; urls.len()];
    let mut statement = db.prepare(
        "SELECT url, outlinks FROM entries
         WHERE url IS NOT NULL AND title IS NOT NULL AND outlinks IS NOT NULL
         ORDER BY rowid",
    )?;
    let mut rows = statement.query([])?;
    let mut groups = 0;
    let mut edges = 0;
    let threads = match std::env::var("CSR_EXPORT_THREADS") {
        Ok(s) => s
            .parse::<usize>()
            .context("CSR_EXPORT_THREADS must be a positive integer")?,
        Err(std::env::VarError::NotPresent) => std::thread::available_parallelism()
            .map_or(1, usize::from)
            .min(8),
        Err(error) => return Err(error.into()),
    };
    ensure!(threads > 0, "CSR_EXPORT_THREADS must be positive");
    let pool = rayon::ThreadPoolBuilder::new()
        .num_threads(threads)
        .build()?;
    loop {
        let mut batch = Vec::new();
        let mut bytes = 0;
        while bytes < 16 * 1024 * 1024 && batch.len() < 8192 {
            let Some(row) = rows.next()? else {
                break;
            };
            let source = urls[row.get_ref(0)?.as_str()?];
            let raw: String = row.get(1)?;
            bytes += raw.len();
            batch.push((source, raw));
        }
        if batch.is_empty() {
            break;
        }
        let parsed: Vec<ParsedRow> = pool.install(|| {
            batch
                .par_iter()
                .map(|(source, raw)| {
                    let (targets, missing) = links::resolve(raw, urls);
                    ParsedRow {
                        source: *source,
                        targets,
                        missing,
                    }
                })
                .collect()
        });
        // Indexed parallel collect preserves row order and therefore first-link
        // order for targets with no metadata, including across batch boundaries.
        for mut row in parsed {
            if row.targets.is_empty() {
                continue;
            }
            for (position, url) in row.missing {
                row.targets[position] = intern_url(urls, &url)?;
            }
            connected.resize(urls.len(), false);
            connected[row.source as usize] = true;
            let count =
                u32::try_from(row.targets.len()).context("Too many links for one article")?;
            spool.push(row.source)?;
            spool.push(count)?;
            for target in row.targets {
                connected[target as usize] = true;
                spool.push(target)?;
            }
            groups += 1;
            edges += u64::from(count);
        }
    }
    Ok(SpoolSummary {
        groups,
        edge_count: edges,
        titles,
        title_errors,
        connected,
    })
}

fn report_phase(name: &str, phase: &mut Instant) {
    println!("{name}: {:.2}s", phase.elapsed().as_secs_f64());
    *phase = Instant::now();
}

fn export(db: &mut Connection, dir: &Path) -> Result<(usize, u64)> {
    let mut phase = Instant::now();
    let snapshot = db.transaction()?;
    let mut spool = spool::Spool::new(dir);
    let mut urls = HashMap::new();
    let SpoolSummary {
        groups,
        edge_count,
        titles,
        title_errors,
        connected,
    } = spool_links(&snapshot, &mut spool, &mut urls)?;
    let provisional_count = urls.len();
    let node_count = connected.iter().filter(|v| **v).count();
    report_phase("Spool links and find connected URLs", &mut phase);

    let mut ordered: Vec<_> = urls.into_iter().collect();
    ordered.retain(|(_, id)| connected[*id as usize]);
    ordered.sort_unstable_by_key(|(_, id)| *id);
    let mut remap = vec![0_i32; provisional_count];
    for (id, (_, temporary_id)) in ordered.iter().enumerate() {
        remap[*temporary_id as usize] = i32::try_from(id)?;
    }
    drop(connected);
    snapshot.commit()?;
    report_phase("Order connected URLs", &mut phase);

    // Both tasks write private, independent files. Always join the lookup
    // worker, including when writing adjacency fails, before staging is removed.
    let lookup_dir = dir.to_owned();
    let lookup_worker =
        std::thread::spawn(move || write_lookup(&lookup_dir, ordered, titles, title_errors));
    let adjacency_result = (|| -> Result<()> {
        let mut out_offsets = Vec::with_capacity(node_count + 1);
        let mut in_counts = vec![0_u64; node_count];
        let mut written = 0_u64;
        {
            let mut spool = spool.reader()?;
            let mut writer =
                BufWriter::with_capacity(512 * 1024, File::create(dir.join("out_neighbors.npy"))?);
            write_npy_header(&mut writer, "<i4", edge_count)?;
            for _ in 0..groups {
                let source = remap[spool.next_id()?] as usize;
                let count = spool.next_id()?;
                // Source groups are in rowid order. Fill gaps for nodes without outgoing links.
                out_offsets.resize(source + 1, written);
                for _ in 0..count {
                    let target = remap[spool.next_id()?];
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

fn write_lookup(
    dir: &Path,
    ordered: Vec<(String, u32)>,
    titles: Vec<String>,
    mut title_errors: HashMap<usize, rusqlite::Error>,
) -> Result<()> {
    let mut phase = Instant::now();
    let mut lookup = Connection::open(dir.join("nodes.sqlite"))?;
    let index = lookup.transaction()?;
    index.execute_batch(
        "CREATE TABLE nodes (id INTEGER PRIMARY KEY, url TEXT NOT NULL);
         CREATE TABLE titles (title TEXT NOT NULL, id INTEGER NOT NULL);",
    )?;
    {
        let mut insert_node = index.prepare("INSERT INTO nodes VALUES (?, ?)")?;
        let mut insert_title = index.prepare("INSERT INTO titles VALUES (?, ?)")?;
        for (id, (url, temporary_id)) in ordered.into_iter().enumerate() {
            let id = i32::try_from(id)?;
            insert_node.execute(params![id, url])?;
            if let Some(error) = title_errors.remove(&(temporary_id as usize)) {
                return Err(error.into());
            }
            if let Some(title) = titles.get(temporary_id as usize) {
                insert_title.execute(params![title, id])?;
            }
        }
    }
    drop(titles);
    index.commit()?;
    report_phase("Write article lookup rows", &mut phase);
    let indexes = lookup.transaction()?;
    indexes.execute_batch(
        "CREATE UNIQUE INDEX node_url_lookup ON nodes(url);
         CREATE INDEX title_lookup ON titles(title, id);",
    )?;
    indexes.commit()?;
    lookup.close().map_err(|(_, error)| error)?;
    report_phase("Build lookup indexes", &mut phase);
    Ok(())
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
    write_in_neighbors(dir, out_offsets, in_counts, edge_count, 128 * 1024 * 1024)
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

#[cfg(test)]
mod tests {
    use super::*;

    fn array_i32(dir: &Path, name: &str) -> Vec<i32> {
        fs::read(dir.join(name)).unwrap()[NPY_HEADER_SIZE..]
            .chunks_exact(4)
            .map(|n| i32::from_le_bytes(n.try_into().unwrap()))
            .collect()
    }
    fn array_u64(dir: &Path, name: &str) -> Vec<u64> {
        fs::read(dir.join(name)).unwrap()[NPY_HEADER_SIZE..]
            .chunks_exact(8)
            .map(|n| u64::from_le_bytes(n.try_into().unwrap()))
            .collect()
    }
    #[test]
    fn preserves_graph_lookup_order_and_prunes_only_isolated_nodes() -> Result<()> {
        let mut db = Connection::open_in_memory()?;
        db.execute_batch("CREATE TABLE entries(url TEXT PRIMARY KEY,title TEXT,outlinks TEXT)")?;
        for (url, title, links) in [
            ("isolated", Some("Isolated"), Some("[]")),
            (
                "A",
                Some("Same title"),
                Some(r#"["B","ghost","B",9,{"x":[true]}]"#),
            ),
            ("B", Some("Same title"), None),
            ("C", Some("C"), Some(r#"["A"]"#)),
            ("malformed", Some("Malformed"), Some(r#"["A",]"#)),
            ("ghost", None, Some(r#"["A"]"#)),
        ] {
            db.execute(
                "INSERT INTO entries VALUES (?,?,?)",
                params![url, title, links],
            )?;
        }
        db.execute_batch("INSERT INTO entries VALUES ('invalid_isolated', X'FF', '[]')")?;
        let dir = tempfile::tempdir()?;
        assert_eq!(export(&mut db, dir.path())?, (4, 4));
        assert_eq!(array_u64(dir.path(), "out_offsets.npy"), [0, 3, 3, 4, 4]);
        assert_eq!(array_i32(dir.path(), "out_neighbors.npy"), [1, 3, 1, 0]);
        assert_eq!(array_u64(dir.path(), "in_offsets.npy"), [0, 1, 3, 3, 4]);
        assert_eq!(array_i32(dir.path(), "in_neighbors.npy"), [2, 0, 0, 0]);
        let incoming = fs::read(dir.path().join("in_neighbors.npy"))?;
        for tile_edges in [1, 2, 3] {
            write_in_neighbors(
                dir.path(),
                &[0, 3, 3, 4, 4],
                vec![0, 1, 3, 3],
                4,
                tile_edges,
            )?;
            assert_eq!(fs::read(dir.path().join("in_neighbors.npy"))?, incoming);
        }
        let lookup = Connection::open(dir.path().join("nodes.sqlite"))?;
        let nodes: Vec<(i32, String)> = lookup
            .prepare("SELECT id,url FROM nodes ORDER BY id")?
            .query_map([], |r| Ok((r.get(0)?, r.get(1)?)))?
            .collect::<rusqlite::Result<_>>()?;
        assert_eq!(
            nodes,
            vec![
                (0, "A".into()),
                (1, "B".into()),
                (2, "C".into()),
                (3, "ghost".into())
            ]
        );
        let titles: Vec<(i32, String, i32)> = lookup
            .prepare("SELECT rowid,title,id FROM titles ORDER BY rowid")?
            .query_map([], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)))?
            .collect::<rusqlite::Result<_>>()?;
        assert_eq!(
            titles,
            vec![
                (1, "Same title".into(), 0),
                (2, "Same title".into(), 1),
                (3, "C".into(), 2)
            ]
        );
        db.execute_batch("UPDATE entries SET title = X'FF' WHERE url = 'B'")?;
        let invalid_connected = tempfile::tempdir()?;
        assert!(export(&mut db, invalid_connected.path()).is_err());
        Ok(())
    }
    #[test]
    fn empty_graph_has_valid_empty_arrays() -> Result<()> {
        let mut db = Connection::open_in_memory()?;
        db.execute_batch("CREATE TABLE entries(url TEXT PRIMARY KEY,title TEXT,outlinks TEXT); INSERT INTO entries VALUES ('A','A','[]')")?;
        let dir = tempfile::tempdir()?;
        assert_eq!(export(&mut db, dir.path())?, (0, 0));
        assert_eq!(array_u64(dir.path(), "out_offsets.npy"), [0]);
        assert_eq!(array_u64(dir.path(), "in_offsets.npy"), [0]);
        assert!(array_i32(dir.path(), "in_neighbors.npy").is_empty());
        Ok(())
    }
}

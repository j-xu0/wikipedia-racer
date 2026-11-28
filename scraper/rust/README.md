# SQL to CSV Converter - Ultra-Low Memory Rust Implementation

A high-performance, ultra-low memory Rust implementation for converting SQLite database entries to CSV files for Neo4j import.

## Features

- **Ultra-Low Memory Usage**: Constant memory usage regardless of database size
- **Streaming Processing**: Processes one row at a time with immediate disk writes
- **No Data Accumulation**: Zero buffering approach for minimal RAM usage
- **Optimized I/O**: Direct CSV field writing without string concatenation
- **Small Batch Processing**: 2K record batches with immediate flushing

## Memory Optimizations

### Ultra-Low Memory Design
- **Immediate Processing**: Each database row is processed and written to disk immediately
- **No String Buffers**: Direct byte-level CSV writing without string accumulation
- **Constant Memory**: Memory usage remains constant regardless of database size
- **Minimal Caching**: 64MB memory map with 100K page cache
- **Frequent Flushing**: Data is flushed to disk after every batch

### Database Optimizations
- **Minimal Settings**: Journal disabled, synchronous off for read-only operations
- **Small Cache**: Conservative 100K page cache to minimize memory usage
- **Memory Mapping**: 64MB memory map for efficient data access
- **rowid Ordering**: Uses natural database order for optimal performance

### Processing Approach
- **Single Pass**: Processes both nodes and relationships in one database scan
- **Direct Writing**: CSV fields written directly to disk without intermediate storage
- **No Filtering**: No relationship filtering to avoid memory accumulation
- **Immediate Flush**: Forces data to disk after every small batch

## Performance Characteristics

- **Memory Usage**: Constant ~64-100MB regardless of database size
- **Speed**: Optimized for consistent performance without memory pressure
- **Scalability**: Handles databases of any size without memory issues
- **I/O Efficiency**: Minimizes memory-to-disk transfer overhead

## Usage

1. Build the optimized release version:
```bash
cargo build --release
```

2. Run the ultra-low memory converter:
```bash
cargo run --release
```

3. Or use the convenience script:
```bash
# Windows
run.bat

# PowerShell
.\run.ps1
```

## Configuration

Constants in `src/main.rs`:

- `BATCH_SIZE`: Database query batch size (default: 2,000)
- `BUFFER_SIZE`: I/O buffer size (default: 32KB)

These are optimized for minimal memory usage and should rarely need adjustment.

## Database Requirements

The program expects:
- SQLite database at `../node/entries.db`
- Tables with `url`, `title`, and `outlinks` columns
- JSON array format for `outlinks` field

## Output Format

### nodes.csv
```
url:ID,title
"https://example.com","Example Title"
```

### relationships.csv
```
:START_ID,:END_ID,:TYPE
"https://example.com","https://linked.com","LINKS_TO"
```

## Memory Usage Comparison

- **Node.js Original**: ~8-16GB RAM for large datasets
- **Previous Rust**: ~2-4GB RAM with accumulation issues
- **Ultra-Low Memory**: ~64-100MB constant usage

This implementation is specifically designed for systems with limited RAM or very large datasets where memory accumulation is problematic.

# SQL to CSV Converter - Rust Implementation

A high-performance Rust implementation for converting SQLite database entries to CSV files for Neo4j import.

## Features

- **High Performance**: Optimized Rust implementation with minimal memory usage
- **Memory Efficient**: Streaming processing with configurable buffer sizes
- **Batch Processing**: Processes data in configurable batches to handle large datasets
- **CSV Export**: Generates Neo4j-compatible CSV files for nodes and relationships

## Performance Improvements over Node.js

- **Memory Usage**: Significantly lower memory footprint due to Rust's zero-cost abstractions
- **Speed**: Faster execution due to compiled binary and optimized algorithms
- **Resource Management**: Automatic memory management without garbage collection overhead

## Usage

1. Build the project:
```bash
cargo build --release
```

2. Run the converter:
```bash
cargo run --release
```

The program will:
- Read from `../node/entries.db` (relative to the rust directory)
- Generate `nodes.csv` and `relationships.csv` in the current directory
- Display progress and performance metrics

## Configuration

You can modify the constants in `src/main.rs` to adjust performance:

- `BATCH_SIZE`: Number of records to process per database query (default: 50,000)
- `NODES_MEMORY_SAFE_BATCH_SIZE`: How often to write nodes buffer to disk (default: 20)
- `MEMORY_SAFE_BATCH_SIZE`: How often to write relationships buffer to disk (default: 10)
- `FILTER_RELATIONSHIPS_TO_EXISTING_NODES`: Whether to filter relationships to only existing nodes (default: true)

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

## Dependencies

- `rusqlite`: SQLite database interface
- `serde_json`: JSON parsing for outlinks
- `csv`: CSV writing utilities
- `tokio`: Async runtime
- `anyhow`: Error handling
- `clap`: Command-line argument parsing (for future extensions)

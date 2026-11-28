# SQLite to CSV export

From this directory, run `cargo run --release` against `../crawler/entries.db`.
The exporter opens SQLite read-only, scans it once, and writes buffered
`output/nodes.csv` and `output/relationships.csv` files.

- Nodes include rows with a URL and title, including rows without outlinks.
- Relationships include the stored links from those rows. Some targets may
  be missing from the node CSV when the crawl is incomplete.
- For a filtered export that excludes nodes with empty or missing outlinks
  and restricts relationship targets to exported nodes, run
  `node sqlToCsv.js` from `../crawler/`. This reads `entries.db` and writes both
  CSVs in that directory.

For Neo4j import, use the CSVs together and ensure relationship endpoints
exist. For DuckDB, see the [site's input format](../../site/README.md).

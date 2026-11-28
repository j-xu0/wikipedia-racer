# Wikipedia Racer

| Project | Role |
| --- | --- |
| [Site](site/README.md) | SvelteKit app that finds paths between Wikipedia articles using Neo4j or a local DuckDB dataset. |
| [Scraper](scraper/) | Crawls Wikipedia article links into SQLite. Includes [Node.js](scraper/node/README.md), [Bun](scraper/bun/README.md), and [Rust](scraper/rust/README.md) implementations. |
| [Article link API](scraper/api/) | Fetches a Wikipedia article and extracts its outgoing links. Includes a Cloudflare Worker and standalone [Node.js](scraper/api/node-server/README.md) and [Rust](scraper/api/rust-server/README.md) servers. |

Run each project from its own directory. The Node.js scraper uses the API on
port 3001, and the Bun scraper uses port 3000. The standalone Node.js and Rust
API servers use those ports respectively.

To run the site with an existing graph, follow the site README for DuckDB or set
`NEO4J_URI`, `NEO4J_USER`, and `NEO4J_PASSWORD` for Neo4j. To refresh a Neo4j
graph, run the API and scraper, then export and import the crawler's data.

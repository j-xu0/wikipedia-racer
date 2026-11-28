# Wikipedia Racer

| Project | Role |
| --- | --- |
| [Site](site/README.md) | SvelteKit app that finds paths between Wikipedia articles using Neo4j or a local DuckDB dataset. |
| [Scraper](scraper/README.md) | Node.js crawler, article link APIs, and SQLite-to-CSV export tools. |

To run the site with an existing graph, follow the site README for DuckDB or set
`NEO4J_URI`, `NEO4J_USER`, and `NEO4J_PASSWORD` for Neo4j. To refresh a Neo4j
graph, run the API and scraper, then export and import the crawler's data.

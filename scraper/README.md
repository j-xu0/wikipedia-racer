# Wikipedia graph collection

| Directory | Use |
| --- | --- |
| [crawler/](crawler/README.md) | Node.js crawler. Seeds SQLite and visits pending articles. Includes the Discord runner and SQLite maintenance commands. |
| [api/](api/README.md) | Article link API. Fetches one article from Wikipedia and returns its title and outgoing links. |
| [export/](export/README.md) | Rust CSR exporter. Writes directed adjacency arrays and a SQLite article index. |

The crawler reads pending articles from SQLite and requests each one from the
article link API on port 3001. It saves the returned links in SQLite and queues
newly discovered articles for later batches. The CSR exporter reads a snapshot of the crawl database.

For a fresh crawl, start the Node API with `npm ci && npm start` from
`api/node-server/`. In another terminal, run these commands from `crawler/`:

```sh
npm ci
cp .env.example .env
# Set DISCORD_WEBHOOK_URL in .env before running a batch.
node firstNode.js --db entries.db --page Nul
npm run loop -- --db entries.db
```

Run further batches with the same database or configure the Discord runner.
Run `cargo run --release` from `export/` for a CSR snapshot. The Node exporter remains available for a filtered export
using `node sqlToCsv.js` from `crawler/`. See the [export notes](export/README.md)
for the file format and [benchmark results](BENCHMARKS.md) for earlier timings.

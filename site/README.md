# SvelteKit App

This is a SvelteKit application with Tailwind CSS.

## Getting Started

Install dependencies:

```bash
npm install
```

Start the development server:

```bash
npm run dev
```

## Building

To create a production version of your app:

```bash
npm run build
```

You can preview the production build with `npm run preview`.

## Scripts

- `npm run dev` - Start development server
- `npm run build` - Build for production
- `npm run preview` - Preview production build
- `npm run check` - Type checking
- `npm run format` - Format code with Prettier
- `npm run lint` - Check code formatting

## DuckDB graph data

Set `WIKI_DUCKDB_DATA_DIR` to a directory on the server containing these files:

- `nodes.csv` with the `url:ID,title` header.
- `relationships_by_start.parquet` sorted by `:START_ID`.
- `relationships_by_end.parquet` sorted by `:END_ID`.

Both Parquets must contain the same directed edges, with `:START_ID` and
`:END_ID` stored as string URL keys. With this directory configured, the
solve, verify, and random endpoints use DuckDB. Otherwise they use Neo4j.
The DuckDB route requires a Node-compatible server with local disk access.

DuckDB defaults to a 1 GB database memory limit. Set
`WIKI_DUCKDB_MEMORY_LIMIT` to change it. The process also uses memory for
the search frontiers. Each server process runs one solve at a time.

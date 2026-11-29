# SvelteKit App

This SvelteKit application finds directed paths through Wikipedia using a local CSR export. Run it on Node.js 24 or Bun 1.4 with local disk access.

## Getting Started

Install dependencies:

```bash
npm install
```

Set the graph directory before starting the development server. You can also set the variable in `site/.env.local`.

```bash
export WIKI_CSR_DATA_DIR=/path/to/csr-export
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

You can preview the production build with `npm run preview`. To run the
standalone server, set `WIKI_CSR_DATA_DIR` in the process environment and run
`node build`.

## Scripts

- `npm run dev` - Start development server
- `npm run build` - Build for production
- `npm run preview` - Preview production build
- `npm run check` - Type checking
- `npm run format` - Format code with Prettier
- `npm run lint` - Check code formatting

## CSR graph data

Point `WIKI_CSR_DATA_DIR` at the directory produced by the graph exporter.
Keep these files together:

- `metadata.json`
- `out_offsets.npy` and `out_neighbors.npy` for outgoing edges
- `in_offsets.npy` and `in_neighbors.npy` for incoming edges
- `nodes.sqlite` for article titles and URL keys

The site opens the SQLite index read-only and loads the arrays once per server
process on the first graph request. Allow about 700 MiB for the arrays with the
November 28 export, plus memory for the server and search frontiers. Each
process runs one solve at a time. Restart the server when switching exports.

The solve, verify, random, and entries endpoints use the local graph. The
legacy entries endpoint returns up to 100 title-prefix matches with links in
the requested direction. The search endpoint used by the article picker
queries Wikipedia.

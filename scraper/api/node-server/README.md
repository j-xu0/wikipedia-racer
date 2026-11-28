# Node article link API

Run `npm ci` and `npm start` from this directory. The server listens on port
3001, the default for the Node crawler. Run `npm run dev` for watch mode.

```sh
curl 'http://localhost:3001/?page=Rust_(programming_language)'
curl 'http://localhost:3001/title?page=Rust_(programming_language)'
```

Both endpoints return the resolved title and redirects. The root endpoint
also returns outgoing links. See the [API overview](../README.md) for link
filtering differences.

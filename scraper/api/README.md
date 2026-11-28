# Article link API

| Variant | Use |
| --- | --- |
| [Node server](node-server/README.md) | Local crawler API on port 3001. |
| [Rust server](rust-server/README.md) | Standalone API on port 3000 with different link filtering. |
| Cloudflare Worker | Cloudflare deployment with `npm ci` and `npm run deploy` from this directory. The Worker exposes a link response with a count and lacks a dedicated `/title` handler. |

The standalone APIs expose `/?page=...` and `/title?page=...`. Node skips
links containing a colon or fragment. Rust skips file links and exact self
links and strips fragments. Changing API variants can change the graph.

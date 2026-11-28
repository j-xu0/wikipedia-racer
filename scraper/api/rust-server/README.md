# Rust article link API

Run `cargo run --release` from this directory. The server listens on port
3000. It uses Axum and reqwest and allows five concurrent upstream requests.

```sh
curl 'http://localhost:3000/?page=Rust_(programming_language)'
curl 'http://localhost:3000/title?page=Rust_(programming_language)'
```

Both endpoints return the resolved title and redirects. The root endpoint
also returns outgoing links. See the [API overview](../README.md) for link
filtering differences and the [benchmarks](../../BENCHMARKS.md) for measured
local throughput.

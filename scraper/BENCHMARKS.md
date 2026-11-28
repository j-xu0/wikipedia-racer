# Scraper benchmarks

Local Linux run on an Intel Core i7-1270P with Node 24.15.0, Bun 1.4.5,
and Rust 1.95.0. Figures are medians of three runs. All inputs were
synthetic, and all HTTP requests went to loopback fixtures. The Bun implementation was
removed after benchmarking and is available in Git history.

## SQLite to CSV

| Exporter | Wall time | Peak RSS |
| --- | ---: | ---: |
| Node | 2.33 s | 712 MiB |
| Bun | 1.66 s | 245 MiB |
| Rust (release) | 0.26 s | 23 MiB |

Each process started from the same SQLite fixture with 200,003 titled
articles and 12 links per article. Every link pointed to an exported node.
The three exporters produced byte-identical CSVs with 200,003 nodes and
2,400,036 relationships.
Wall time includes startup and writing both CSVs. RSS is the peak resident
memory reported for each process.

Rust scans SQLite once and buffers output. The JavaScript exporters paginate
with `LIMIT/OFFSET` and keep a set of exported URLs in memory. The historical
Bun exporter also requires an `id` column and caps input at two million rows.
The fixture makes their exports comparable by giving every row a title and
outlinks. On a partial crawl, use the [export notes](rust/README.md) to choose
the desired graph.

## Crawlers

| Crawler | Wall time for 1,000 articles |
| --- | ---: |
| Node | 737 ms |
| Bun | 68 ms |

Each cold process started from a fresh copy of the same 1,000 pending rows.
A local server returned two existing outlinks per article and accepted the
Node webhook traffic. Both finished all 1,000 updates. The historical Bun
script used a temporary local database path. This measures both workflows as
configured, including Node reporting and process startup. It does not
isolate the runtimes or predict throughput against Wikipedia.

## Standalone article APIs

| API | 1 concurrent request | 10 concurrent requests |
| --- | ---: | ---: |
| Node | 126 req/s | 303 req/s |
| Rust (release) | 220 req/s | 453 req/s |

Each server fetched the same MediaWiki-shaped response over loopback.
The HTML contained 1,500 anchors with 500 unique article links. Each run
warmed up with 100 requests and timed 500 requests, validating all 500 unique
links per response. The Rust server was faster on this input. The variants
have [different link filtering](api/README.md), and the benchmark excludes live
Wikipedia latency, rate limits, and the Cloudflare Worker deployment.

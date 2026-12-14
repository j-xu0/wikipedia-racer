# SQLite to CSR export

Run from this directory:

```sh
cargo run --release
cargo run --release -- /path/to/entries.db /path/to/wiki_csr
```

The defaults are `../crawler/entries.db` and `wiki_csr`. The exporter reads a
consistent SQLite snapshot and publishes the completed graph as a new directory.
Use a fresh output path for each snapshot.

| File | Contents |
| --- | --- |
| `out_offsets.npy`, `out_neighbors.npy` | Outgoing links from each article |
| `in_offsets.npy`, `in_neighbors.npy` | Incoming links for reverse traversal |
| `nodes.sqlite` | Dense ID to URL mapping and indexed title lookup |
| `metadata.json` | Format version, node count, and directed edge count |

Offsets are little-endian unsigned 64-bit integers. Neighbor IDs are
little-endian signed 32-bit integers. For node `i`, its neighbors are
`neighbors[offsets[i]:offsets[i + 1]]`. Each link occupies one slot per direction,
including repeated links. Articles with zero incoming and zero outgoing links
are omitted. Link targets without article metadata get a URL and an empty
outgoing row.

```python
import numpy as np

offsets = np.load("wiki_csr/out_offsets.npy", mmap_mode="r")
neighbors = np.load("wiki_csr/out_neighbors.npy", mmap_mode="r")
article_id = 0
outlinks = neighbors[offsets[article_id]:offsets[article_id + 1]]
```

The four arrays occupy about `8 × edges + 16 × (nodes + 1)` bytes, plus
headers and the SQLite index. Keep the six files together since node IDs are
assigned per export.

The exporter reads article metadata first, resolves links in parallel against
an immutable URL map, and parses each populated list once. It preserves rowid
order for titled nodes and first-link order for targets without metadata.
Duplicate links remain duplicate edges. Malformed lists contribute no edges;
non-string list elements are ignored.

By default parsing uses up to eight workers. To limit CPU usage:

```sh
CSR_EXPORT_THREADS=4 cargo run --release -- /path/to/entries.db /path/to/wiki_csr
```

An integer spool uses up to 512 MiB of payload RAM. Larger spools spill to a
private temporary file on the destination filesystem, requiring approximately
`4 × edges + 8 × sources_with_links` bytes of temporary disk space. Incoming
adjacency uses anonymous RAM tiles of at most 512 MiB, then writes each tile
sequentially and synchronizes the completed incoming file. This avoids repeated
writeback of partially filled pages from a writable file mapping. Larger graphs
replay outgoing adjacency once per tile, trading additional reads for bounded
heap usage. A single large incoming list can span tiles.

These limits cover the edge buffers, not total process memory. The URL map,
titles, remapping and offsets also use RAM, and the read-only outgoing mapping
contributes to RSS. Metadata is retained for all eligible articles until linked
nodes are identified; a NULL-heavy database can therefore use more RAM than the
previous exporter. The spool is released before incoming tiles are allocated.
Lookup rows and indexes are built concurrently with adjacency output.

A local benchmark on a fixed 500,000-row induced subgraph with 80.4 million
edges measured a 3.37× median speedup across three alternating warm-cache pairs
(26.45 to 7.86 seconds), with peak RSS increasing from 654 to 710 MiB. All edges
and lookup rows matched the baseline. Filesystem writeback caused substantial
baseline variation; these results do not establish full-database performance
or meet the requested 10× target.

For a filtered CSV export, run `node sqlToCsv.js` from `../crawler/`. It
excludes nodes with empty or missing outlinks and restricts relationship
targets to exported nodes. See the [site README](../../site/README.md)
to use a CSR export with the site.

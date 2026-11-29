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
assigned per export. The build uses RAM for the URL map and offsets, and disk
for the edge arrays. The exporter skips NULL outlinks and parses the remaining
link lists once. It temporarily spools integer IDs on the destination filesystem
(4 bytes per edge plus 8 bytes per source with links) and discards the spool
after writing outgoing adjacency. Building incoming links can incur random
disk writes.

In-progress crawls can have many NULL outlink lists for queued articles.
Completed crawls may have many more populated lists, so timing gains from
skipping NULLs depend on crawl progress. Parsing each stored list once also
avoids decoding populated outlinks twice. Temporary spool space scales with
the number of stored links.

For a filtered CSV export, run `node sqlToCsv.js` from `../crawler/`. It
excludes nodes with empty or missing outlinks and restricts relationship
targets to exported nodes. See the [site README](../../site/README.md)
to use a CSR export with the site.

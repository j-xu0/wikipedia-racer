import { readFile } from 'node:fs/promises';
import { endianness } from 'node:os';
import { join } from 'node:path';
import { setImmediate } from 'node:timers/promises';
import { DatabaseSync } from 'node:sqlite';

interface Article {
	id: number;
	url: string;
	title: string;
}

interface Adjacency {
	offsets: BigUint64Array;
	neighbors: Int32Array;
}

async function readNpy(directory: string, file: string, dtype: '<u8' | '<i4', count: number) {
	const data = await readFile(join(directory, file));
	if (data.length < 10 || data.toString('latin1', 0, 6) !== '\x93NUMPY' || data[6] !== 1) {
		throw new Error(`Unsupported NumPy header in ${file}`);
	}

	const start = 10 + data.readUInt16LE(8);
	const header = data.toString('ascii', 10, start);
	const bytes = dtype === '<u8' ? 8 : 4;
	if (
		!header.includes(`'descr': '${dtype}'`) ||
		!header.includes("'fortran_order': False") ||
		Number(header.match(/'shape':\s*\((\d+),\s*\)/)?.[1]) !== count ||
		start + count * bytes !== data.length ||
		(data.byteOffset + start) % bytes !== 0 ||
		endianness() !== 'LE'
	) {
		throw new Error(`Unexpected CSR array format in ${file}`);
	}
	return { buffer: data.buffer, offset: data.byteOffset + start };
}

async function loadDirection(
	directory: string,
	direction: 'out' | 'in',
	nodes: number,
	edges: number
) {
	const [offsetsFile, neighborsFile] = await Promise.all([
		readNpy(directory, `${direction}_offsets.npy`, '<u8', nodes + 1),
		readNpy(directory, `${direction}_neighbors.npy`, '<i4', edges)
	]);
	const offsets = new BigUint64Array(offsetsFile.buffer, offsetsFile.offset, nodes + 1);
	const neighbors = new Int32Array(neighborsFile.buffer, neighborsFile.offset, edges);
	if (offsets[0] !== 0n || offsets[nodes] !== BigInt(edges)) {
		throw new Error(`Invalid CSR offsets for ${direction} edges`);
	}
	return { offsets, neighbors };
}

function decodeUrl(url: string) {
	try {
		return decodeURIComponent(url);
	} catch {
		return url;
	}
}

export class CsrGraph {
	private readonly byTitle;
	private readonly byId;
	private readonly byPrefix;
	private solveQueue = Promise.resolve();

	private constructor(
		index: DatabaseSync,
		private readonly nodes: number,
		private readonly outgoing: Adjacency,
		private readonly incoming: Adjacency
	) {
		this.byTitle = index.prepare(
			'SELECT n.id, n.url, t.title FROM titles t JOIN nodes n USING (id) WHERE t.title = ? ORDER BY n.url'
		);
		// The v1 exporter inserts titled nodes in dense ID order, then adds
		// untitled targets. The rowid lookup avoids scanning titles by ID.
		this.byId = index.prepare(
			'SELECT n.url, t.title FROM nodes n LEFT JOIN titles t ON t.rowid = n.id + 1 AND t.id = n.id WHERE n.id = ?'
		);
		this.byPrefix = index.prepare(
			'SELECT n.id, n.url, t.title FROM titles t JOIN nodes n USING (id) WHERE t.title GLOB ? ORDER BY t.title, t.id'
		);
	}

	static async load(directory: string) {
		const { nodes, edges, version } = JSON.parse(
			await readFile(join(directory, 'metadata.json'), 'utf8')
		);
		if (
			version !== 1 ||
			!Number.isInteger(nodes) ||
			nodes < 0 ||
			nodes > 0x7fffffff ||
			!Number.isSafeInteger(edges) ||
			edges < 0
		) {
			throw new Error('Invalid or unsupported CSR metadata');
		}
		const [outgoing, incoming] = await Promise.all([
			loadDirection(directory, 'out', nodes, edges),
			loadDirection(directory, 'in', nodes, edges)
		]);
		const index = new DatabaseSync(join(directory, 'nodes.sqlite'), { readOnly: true });
		try {
			return new CsrGraph(index, nodes, outgoing, incoming);
		} catch (error) {
			index.close();
			throw error;
		}
	}

	private articles(title: string) {
		const matches = this.byTitle.all(title) as unknown as Article[];
		const key = title.replaceAll(' ', '_');
		const canonical =
			matches.find(({ url }) => url === key) ?? matches.find(({ url }) => decodeUrl(url) === key);
		return canonical ? [canonical] : matches;
	}

	private hasEdges(id: number, isStart: boolean) {
		const { offsets } = isStart ? this.outgoing : this.incoming;
		return offsets[id] < offsets[id + 1];
	}

	nodeExists(title: string, isStart: boolean) {
		return this.articles(title).some(({ id }) => this.hasEdges(id, isStart));
	}

	randomTitle(isStart: boolean) {
		let id = Math.floor(Math.random() * this.nodes);
		for (let checked = 0; checked < this.nodes; checked++) {
			if (this.hasEdges(id, isStart)) {
				const row = this.byId.get(id);
				if (typeof row?.title === 'string' && this.nodeExists(row.title, isStart)) {
					return row.title;
				}
			}
			id = (id + 1) % this.nodes;
		}
		return null;
	}

	getEntries(query: string, isStart: boolean) {
		const prefix = query.replace(/[*?\[]/g, (char) => `[${char}]`);
		const entries: { title: string; url: string }[] = [];
		for (const row of this.byPrefix.iterate(`${prefix}*`)) {
			const { id, title, url } = row as unknown as Article;
			if (this.hasEdges(id, isStart)) entries.push({ title, url });
			if (entries.length === 100) break;
		}
		return entries;
	}

	private async shortestPath(starts: Article[], ends: Article[]) {
		let fromStart = starts.map(({ id }) => id);
		let fromEnd = ends.map(({ id }) => id);
		if (!fromStart.length || !fromEnd.length) return;

		// Zero means unseen, -1 marks roots, and other values encode parent ID + 1.
		const previous = new Int32Array(this.nodes);
		const following = new Int32Array(this.nodes);
		for (const id of fromStart) previous[id] = -1;
		for (const id of fromEnd) following[id] = -1;

		let edgesSinceYield = 0;
		while (fromStart.length && fromEnd.length) {
			const forward = fromStart.length <= fromEnd.length;
			const own = forward ? previous : following;
			const other = forward ? following : previous;
			const { offsets, neighbors } = forward ? this.outgoing : this.incoming;
			const next: number[] = [];

			for (const id of forward ? fromStart : fromEnd) {
				const start = Number(offsets[id]);
				const end = Number(offsets[id + 1]);
				for (let edge = start; edge < end; edge++) {
					const neighbor = neighbors[edge];
					// Meet across an edge so identical endpoints still require a cycle.
					if (other[neighbor]) {
						const path: number[] = [];
						for (let node = forward ? id : neighbor; node >= 0; node = previous[node] - 1) {
							path.push(node);
						}
						path.reverse();
						for (let node = forward ? neighbor : id; node >= 0; node = following[node] - 1) {
							path.push(node);
						}
						return path;
					}
					if (!own[neighbor]) {
						own[neighbor] = id + 1;
						next.push(neighbor);
					}
				}
				edgesSinceYield += end - start;
				if (edgesSinceYield >= 65536) {
					await setImmediate();
					edgesSinceYield = 0;
				}
			}
			if (forward) fromStart = next;
			else fromEnd = next;
		}
	}

	getPath(start: string, end: string) {
		// Bound the number of simultaneous frontier and parent allocations.
		const solve = this.solveQueue.then(async () => {
			const began = performance.now();
			const starts = this.articles(start);
			const ids = await this.shortestPath(starts, start === end ? starts : this.articles(end));
			if (!ids) return [];

			const path = ids.map((id) => {
				const { title, url } = this.byId.get(id) as { title: string | null; url: string };
				return { title: title ?? decodeUrl(url).replaceAll('_', ' '), url };
			});
			path[0].title = start;
			path[path.length - 1].title = end;
			return { time: Math.round(performance.now() - began), paths: [path] };
		});
		this.solveQueue = solve.then(
			() => {},
			() => {}
		);
		return solve;
	}
}

import { join } from 'node:path';
import type { DuckDBConnection, DuckDBInstance, DuckDBValue } from '@duckdb/node-api';
import type { PathEntry, PathResult } from '$lib/neo4j';

const forward = {
	file: 'relationships_by_start.parquet',
	key: '":START_ID"',
	neighbor: '":END_ID"'
};
const backward = {
	file: 'relationships_by_end.parquet',
	key: '":END_ID"',
	neighbor: '":START_ID"'
};
const batchSize = 256;

function decodedKey(url: string) {
	try {
		return decodeURIComponent(url);
	} catch {
		return url;
	}
}

async function rows(connection: DuckDBConnection, sql: string, params: DuckDBValue[] = []) {
	const reader = await connection.runAndReadAll(sql, params);
	try {
		return reader.getRows();
	} finally {
		reader.closeSync();
	}
}

export class DuckDBGraph {
	private database?: Promise<DuckDBInstance>;
	private solveQueue = Promise.resolve();

	constructor(
		private readonly dataDir: string,
		private readonly memoryLimit = '1GB'
	) {}

	private async initialize() {
		const { DuckDBInstance } = await import('@duckdb/node-api');
		const instance = await DuckDBInstance.create(':memory:', {
			memory_limit: this.memoryLimit,
			threads: '4',
			preserve_insertion_order: 'false'
		});
		try {
			const connection = await instance.connect();
			try {
				await rows(
					connection,
					`
					CREATE TABLE articles AS
					SELECT "url:ID" AS url, title
					FROM read_csv(?, header = true, delim = ',', all_varchar = true)
					WHERE "url:ID" IS NOT NULL AND title IS NOT NULL
				`,
					[join(this.dataDir, 'nodes.csv')]
				);

				// Sample real edge keys from the sorted columns' row group statistics.
				// Joining to articles keeps random suggestions resolvable by title.
				for (const [table, direction] of [
					['random_start', forward],
					['random_end', backward]
				] as const) {
					await rows(
						connection,
						`
						CREATE TABLE ${table} AS
						SELECT DISTINCT title, url
						FROM articles
						JOIN (
							SELECT DISTINCT stats_min_value AS url
							FROM parquet_metadata(?) WHERE path_in_schema = ? AND min_is_exact IS NOT FALSE
						) USING (url)
					`,
						[join(this.dataDir, direction.file), direction.key.slice(1, -1)]
					);
				}
			} finally {
				connection.closeSync();
			}
			return instance;
		} catch (err) {
			instance.closeSync();
			throw err;
		}
	}

	private async withConnection<T>(run: (connection: DuckDBConnection) => Promise<T>): Promise<T> {
		this.database ??= this.initialize().catch((err) => {
			this.database = undefined;
			throw err;
		});
		const connection = await (await this.database).connect();
		try {
			return await run(connection);
		} finally {
			connection.closeSync();
		}
	}

	private async articleKeys(connection: DuckDBConnection, title: string) {
		const keys = (
			await rows(connection, 'SELECT DISTINCT url FROM articles WHERE title = ? ORDER BY url', [
				title
			])
		).map(([url]) => url as string);
		const titleKey = title.replaceAll(' ', '_');
		const canonical =
			keys.find((url) => url === titleKey) ?? keys.find((url) => decodedKey(url) === titleKey);
		return canonical === undefined ? keys : [canonical];
	}

	async nodeExists(title: string, isStart: boolean) {
		const direction = isStart ? forward : backward;
		return this.withConnection(async (connection) => {
			const keys = await this.articleKeys(connection, title);
			for (const key of keys) {
				const result = await rows(
					connection,
					`
					SELECT 1 FROM read_parquet(?) WHERE ${direction.key} = ? LIMIT 1
				`,
					[join(this.dataDir, direction.file), key]
				);
				if (result.length) return true;
			}
			return false;
		});
	}

	async randomTitle(isStart: boolean) {
		const table = isStart ? 'random_start' : 'random_end';
		const direction = isStart ? forward : backward;
		return this.withConnection(async (connection) => {
			let candidates = await rows(
				connection,
				`SELECT title, url FROM ${table} ORDER BY random() LIMIT 16`
			);
			if (!candidates.length) {
				// Small or unusual datasets can have no matching row group minima.
				candidates = await rows(
					connection,
					`SELECT title, url FROM read_parquet(?) AS edges
					 JOIN articles ON edges.${direction.key} = articles.url LIMIT 16`,
					[join(this.dataDir, direction.file)]
				);
			}
			for (const [title, url] of candidates) {
				if (typeof title !== 'string' || typeof url !== 'string') continue;
				if (url === title.replaceAll(' ', '_')) return title;
				if ((await this.articleKeys(connection, title)).includes(url)) return title;
			}
			return null;
		});
	}

	private async *edges(
		connection: DuckDBConnection,
		frontier: string[],
		direction: typeof forward
	) {
		// DuckDB sorts strings by UTF-8 bytes. URL-escaped keys are ASCII,
		// but raw Unicode keys need the same ordering for the range filter.
		if (frontier.some((key) => /[\uD800-\uDFFF]/.test(key))) {
			frontier.sort((a, b) => Buffer.compare(Buffer.from(a), Buffer.from(b)));
		} else {
			frontier.sort();
		}
		for (let offset = 0; offset < frontier.length; offset += batchSize) {
			const keys = frontier.slice(offset, offset + batchSize);
			const filter = keys.map(() => '?').join(', ');
			const result = await connection.stream(
				`
				SELECT ${direction.key}, ${direction.neighbor}
				FROM read_parquet(?)
				WHERE ${direction.key} IN (${filter})
					AND ${direction.key} BETWEEN ? AND ?
			`,
				[join(this.dataDir, direction.file), ...keys, keys[0], keys[keys.length - 1]]
			);
			try {
				for await (const chunk of result.yieldRows()) {
					for (const [key, neighbor] of chunk) {
						if (typeof key === 'string' && typeof neighbor === 'string') {
							yield [key, neighbor] as const;
						}
					}
				}
			} finally {
				result.closeSync();
			}
		}
	}

	private async shortestPath(connection: DuckDBConnection, starts: string[], ends: string[]) {
		let fromStart = starts;
		let fromEnd = ends;
		const previous = new Map<string, string | null>(starts.map((key) => [key, null]));
		const following = new Map<string, string | null>(ends.map((key) => [key, null]));

		while (fromStart.length && fromEnd.length) {
			const expandForward = fromStart.length <= fromEnd.length;
			const own = expandForward ? previous : following;
			const other = expandForward ? following : previous;
			const next: string[] = [];

			// Expand a complete BFS layer from the smaller frontier. The first
			// connecting edge gives a shortest path and requires at least one hop,
			// including when both requested titles are the same.
			for await (const [key, neighbor] of this.edges(
				connection,
				expandForward ? fromStart : fromEnd,
				expandForward ? forward : backward
			)) {
				if (other.has(neighbor)) {
					const path: string[] = [];
					for (
						let url: string | null = expandForward ? key : neighbor;
						url !== null;
						url = previous.get(url)!
					) {
						path.push(url);
					}
					path.reverse();
					for (
						let url: string | null = expandForward ? neighbor : key;
						url !== null;
						url = following.get(url)!
					) {
						path.push(url);
					}
					return path;
				}
				if (!own.has(neighbor)) {
					own.set(neighbor, key);
					next.push(neighbor);
				}
			}
			if (expandForward) fromStart = next;
			else fromEnd = next;
		}
	}

	getPath(start: string, end: string): Promise<PathResult | PathEntry[][]> {
		// Only one search builds frontiers at a time. Verify and random use
		// separate connections so lightweight requests can still run.
		const solve = this.solveQueue.then(() =>
			this.withConnection(async (connection) => {
				const began = performance.now();
				const starts = await this.articleKeys(connection, start);
				const ends = start === end ? starts : await this.articleKeys(connection, end);
				const path = await this.shortestPath(connection, starts, ends);
				if (!path) return [];

				const metadata = await rows(
					connection,
					`
				SELECT url, min(title) FROM articles WHERE url IN (${path.map(() => '?').join(', ')}) GROUP BY url
			`,
					path
				);
				const titles = new Map(metadata.map(([url, title]) => [url as string, title as string]));
				const entries = path.map((url) => ({
					title: titles.get(url) ?? decodedKey(url).replaceAll('_', ' '),
					url
				}));
				entries[0].title = start;
				entries[entries.length - 1].title = end;

				return {
					time: Math.round(performance.now() - began),
					paths: [entries]
				};
			})
		);
		this.solveQueue = solve.then(
			() => {},
			() => {}
		);
		return solve;
	}
}

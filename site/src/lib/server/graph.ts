import { env } from '$env/dynamic/private';
import * as neo4j from '$lib/neo4j';
import { DuckDBGraph } from './duckdb';

const duckdb = env.WIKI_DUCKDB_DATA_DIR
	? new DuckDBGraph(env.WIKI_DUCKDB_DATA_DIR, env.WIKI_DUCKDB_MEMORY_LIMIT)
	: undefined;

export const getPath = (start: string, end: string) =>
	duckdb ? duckdb.getPath(start, end) : neo4j.getPath(start, end);

export const nodeExists = (title: string, isStart: boolean) =>
	duckdb ? duckdb.nodeExists(title, isStart) : neo4j.nodeExists(title, isStart);

export const getRandomTitle = (isStart: boolean) =>
	duckdb
		? duckdb.randomTitle(isStart)
		: isStart
			? neo4j.getRandomStartingNode()
			: neo4j.getRandomEndingNode();

import { env } from '$env/dynamic/private';
import { CsrGraph } from './csr';

let graph: Promise<CsrGraph> | undefined;

function getGraph() {
	if (!env.WIKI_CSR_DATA_DIR) {
		throw new Error('Set WIKI_CSR_DATA_DIR to the directory containing the CSR export');
	}

	graph ??= CsrGraph.load(env.WIKI_CSR_DATA_DIR).catch((error) => {
		graph = undefined;
		throw error;
	});
	return graph;
}

export const getPath = async (start: string, end: string) => (await getGraph()).getPath(start, end);

export const nodeExists = async (title: string, isStart: boolean) =>
	(await getGraph()).nodeExists(title, isStart);

export const getRandomTitle = async (isStart: boolean) => (await getGraph()).randomTitle(isStart);

export const getEntries = async (query: string, isStart: boolean) =>
	(await getGraph()).getEntries(query, isStart);

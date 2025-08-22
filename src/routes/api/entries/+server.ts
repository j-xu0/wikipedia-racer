import { json, error } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { getStartingNodes, getEndingNodes } from '$lib/neo4j';

export const GET: RequestHandler = async ({ url }) => {
  const query = url.searchParams.get('query');
  const isStartingEntry = url.searchParams.get('start');

  if (query || isStartingEntry) {
    if (!query) {
      throw error(400, { message: 'Query parameter is required.' });
    }
    if (!isStartingEntry) {
      throw error(400, { message: 'start parameter is required.' });
    }
    if (isStartingEntry !== 'true' && isStartingEntry !== 'false') {
      throw error(400, { message: 'start must be \'true\' or \'false\'.' });
    }

    try {
      if (isStartingEntry === 'true') {
        const startingNodes = await getStartingNodes(100, query);
        return json(startingNodes);
      } else {
        const endingNodes = await getEndingNodes(100, query);
        return json(endingNodes);
      }
    } catch (err) {
      console.error('Error fetching entries:', err);
      throw error(500, { message: 'Failed to fetch entries.' });
    }
  } else {
    throw error(400, { message: 'Query parameter or start parameter is required.' });
  }
};
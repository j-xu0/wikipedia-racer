import { json, error } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { getRandomStartingNode, getRandomEndingNode } from '$lib/neo4j';

export const GET: RequestHandler = async ({ url }) => {
  const start = url.searchParams.get('start');

  if (start === null) {
    throw error(400, {
      message: 'start parameter is required. Use \'true\' for starting nodes or \'false\' for ending nodes.'
    });
  }

  if (start !== 'true' && start !== 'false') {
    throw error(400, { message: 'start must be \'true\' or \'false\'.' });
  }

  try {
    const randomEntries = start === 'true'
      ? await getRandomStartingNode()
      : await getRandomEndingNode();

    return json(randomEntries);
  } catch (err) {
    console.error('Error fetching random entries:', err);
    throw error(500, { message: 'Failed to fetch random entries.' });
  }
};
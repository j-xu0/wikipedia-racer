import { json, error } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { getPath } from '$lib/server/graph';

export const GET: RequestHandler = async ({ url }) => {
  const start = url.searchParams.get('start');
  const end = url.searchParams.get('end');

  if (!start || !end) {
    throw error(400, { message: 'Both start and end parameters are required.' });
  }

  try {
    const result = await getPath(start, end);
    return json(result);
  } catch (err) {
    console.error('Error in solve endpoint:', err);
    throw error(500, { message: 'Failed to find path.' });
  }
};
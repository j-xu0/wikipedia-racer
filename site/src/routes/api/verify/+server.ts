import { json, error } from '@sveltejs/kit';
import { nodeExists } from '$lib/server/graph';

export const GET = async ({ url }: any) => {
  const title = url.searchParams.get('title');
  const start = url.searchParams.get('start');

  if (!title) {
    throw error(400, { message: 'title parameter is required.' });
  }
  if (start !== 'true' && start !== 'false') {
    throw error(400, { message: "start parameter must be 'true' or 'false'" });
  }

  try {
    const exists = await nodeExists(title, start === 'true');
    return json({ exists });
  } catch (err) {
    console.error('Error verifying node:', err);
    throw error(500, { message: 'Failed to verify node.' });
  }
};

import { json, error } from '@sveltejs/kit';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async ({ url }) => {
  const query = url.searchParams.get('q');
  const limit = url.searchParams.get('limit') || '10';

  if (!query) {
    throw error(400, { message: 'Query parameter "q" is required.' });
  }

  try {
    const searchUrl = `https://en.wikipedia.org/w/rest.php/v1/search/title?q=${encodeURIComponent(query)}&limit=${limit}`;

    const response = await fetch(searchUrl, {
      method: 'GET',
      headers: {
        'accept': 'application/json',
        'accept-language': 'en-US,en;q=0.9',
        'user-agent': 'Mozilla/5.0 (Linux; Android 6.0; Nexus 5 Build/MRA58N) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/139.0.0.0 Mobile Safari/537.36',
        'sec-ch-ua': '"Not;A=Brand";v="99", "Google Chrome";v="139", "Chromium";v="139"',
        'sec-ch-ua-mobile': '?1',
        'sec-ch-ua-platform': '"Android"',
        'sec-fetch-dest': 'empty',
        'sec-fetch-mode': 'cors',
        'sec-fetch-site': 'same-origin',
        'dnt': '1',
        'priority': 'u=1, i',
        'sec-gpc': '1'
      }
    });

    if (!response.ok) {
      throw error(response.status, { message: `Wikipedia API error: ${response.statusText}` });
    }

    const data = await response.json();

    // Optimize response to only include fields used by frontend
    const optimizedData = {
      pages: data.pages?.map((page: any) => ({
        title: page.title,
        key: page.key,
        description: page.description
      })) || []
    };

    return json(optimizedData);
  } catch (err) {
    console.error('Error searching Wikipedia:', err);
    throw error(500, { message: 'Failed to search Wikipedia.' });
  }
};
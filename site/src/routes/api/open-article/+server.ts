import { error } from '@sveltejs/kit';
import { articleUrl, nextLinkFragment } from '$lib/server/wikipedia-link';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async ({ url, fetch }) => {
	const from = url.searchParams.get('from');
	const to = url.searchParams.get('to');
	if (!from?.trim() || from.length > 1024 || !to?.trim() || to.length > 1024) {
		error(400, 'Both article keys are required.');
	}

	const article = articleUrl(from);
	let fragment: string | undefined;
	try {
		const key = article.slice(article.lastIndexOf('/') + 1);
		const response = await fetch(`https://en.wikipedia.org/w/rest.php/v1/page/${key}/html`, {
			headers: {
				'User-Agent': 'WikipediaRaceSolver/1.0 (https://github.com/j-xu0/wiki-solver-site)'
			},
			signal: AbortSignal.timeout(3000)
		});
		if (response.ok) fragment = nextLinkFragment(await response.text(), to);
	} catch {
		// The article itself is still useful if the highlight lookup fails.
	}

	return new Response(null, {
		status: 302,
		headers: {
			Location: article + (fragment ?? ''),
			'Cache-Control': fragment ? 'public, max-age=300' : 'no-store'
		}
	});
};

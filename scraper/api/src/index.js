/**
 * Welcome to Cloudflare Workers! This is your first worker.
 *
 * - Run `npm run dev` in your terminal to start a development server
 * - Open a browser tab at http://localhost:8787/ to see your worker in action
 * - Run `npm run deploy` to publish your worker
 *
 * Learn more at https://developers.cloudflare.com/workers/
 */

import * as htmlparser2 from "htmlparser2";

export default {
	async fetch(request, env, ctx) {
		// return new Response('Hello World!');
		const { searchParams } = new URL(request.url)
		const page = searchParams.get('page')

		if (!page) return new Response(JSON.stringify({ error: 'Page parameter is required' }), {
			status: 400,
			headers: { 'Content-Type': 'application/json' },
		});
		let resJson;
		try {
			const response = await fetch(`https://en.wikipedia.org/w/api.php?format=json&action=parse&page=${encodeURIComponent(page)}&prop=text%7Crevid&redirects=1&formatversion=2`, { method: 'GET' });
			if (response.status === 429) {
				void response.body?.cancel().catch(() => {});
				const headers = { 'Content-Type': 'application/json' };
				const retryAfter = response.headers.get('Retry-After');
				if (retryAfter !== null) headers['Retry-After'] = retryAfter;
				return new Response(JSON.stringify({ error: 'Wikipedia rate limit exceeded' }), { status: 429, headers });
			}
			resJson = await response.json();
		} catch (error) {
			console.error('Error fetching data:', error);
			resJson = { error: 'Failed to fetch data' };
		}
		if (resJson.error) {
			return new Response(JSON.stringify(resJson), {
				status: 500,
				headers: { 'Content-Type': 'application/json' },
			});
		}

		const linksSet = new Set();
		const htmlContent = resJson.parse.text;
		const parser = new htmlparser2.Parser({
			onopentag(name, attribs) {
				if (name === 'a' && attribs.href) {
					const href = attribs.href;
					if (href.startsWith('/wiki/') && !href.includes(':') && !href.includes('#')) {
						const link = href.replace('/wiki/', '');
						linksSet.add(link);
					}
				}
			}
		});

		parser.write(htmlContent);
		parser.end();
		
		return new Response(JSON.stringify({ count: linksSet.size, title: resJson.parse.title, revision_id: resJson.parse.revid ?? null, outlinks: Array.from(linksSet) }), {
			status: 200,
			headers: { 'Content-Type': 'application/json' },
		});
	},
};

/**
 * Welcome to Cloudflare Workers! This is your first worker.
 *
 * - Run `npm run dev` in your terminal to start a development server
 * - Open a browser tab at http://localhost:8787/ to see your worker in action
 * - Run `npm run deploy` to publish your worker
 *
 * Learn more at https://developers.cloudflare.com/workers/
 */

import * as cheerio from 'cheerio';

export default {
	async fetch(request, env, ctx) {
		// return new Response('Hello World!');
		const { searchParams } = new URL(request.url)
		const page = searchParams.get('page')

		if (!page) return new Response(JSON.stringify({ error: 'Page parameter is required' }), {
			status: 400,
			headers: { 'Content-Type': 'application/json' },
		});

		const resJson = await fetch(`https://en.wikipedia.org/w/api.php?format=json&action=parse&page=${page}&prop=text&redirects=1&formatversion=2`, { method: 'GET' })
			.then(response => response.json())
			.catch(error => {
				console.error('Error fetching data:', error);
				return { error: 'Failed to fetch data' };
			});
		if (resJson.error) {
			return new Response(JSON.stringify(resJson), {
				status: 500,
				headers: { 'Content-Type': 'application/json' },
			});
		}
		const htmlContent = resJson.parse.text;
		const $ = cheerio.load(htmlContent);

		// extract anchor tag links, using a Set to remove duplicates
		const linksSet = new Set();

		$("a").each((index, element) => {
			const href = $(element).attr("href");
			if (href && href.startsWith("/wiki/") && !href.includes(":") && !href.includes("#")) {
				linksSet.add(href.replace("/wiki/", ""));
			}
		});

		const links = Array.from(linksSet);

		return new Response(JSON.stringify({ count: links.length, outlinks: links }), {
			status: 200,
			headers: { 'Content-Type': 'application/json' },
		});
	},
};

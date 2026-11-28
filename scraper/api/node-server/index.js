import { createServer } from 'http';
import { URL } from 'url';
import { performance } from 'perf_hooks';
import * as htmlparser2 from 'htmlparser2';

const server = createServer(async (req, res) => {
	// Set CORS and keep-alive headers
	res.setHeader('Access-Control-Allow-Origin', '*');
	res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
	res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
	res.setHeader('Connection', 'keep-alive');

	// Handle preflight requests
	if (req.method === 'OPTIONS') {
		res.writeHead(204);
		res.end();
		return;
	}

	let url;
	try {
		url = new URL(req.url || '', `http://${req.headers.host}`);
	} catch {
		res.writeHead(400, { 'Content-Type': 'text/plain' });
		res.end('Bad Request');
		return;
	}
	const pathname = url.pathname;
	const method = req.method;

	try {
		if (pathname === '/' && method === 'GET') {
			await handleRootEndpoint(req, res, url);
		} else if (pathname === '/title' && method === 'GET') {
			await handleTitleEndpoint(req, res, url);
		} else {
			res.writeHead(404, { 'Content-Type': 'text/plain' });
			res.end('Not Found');
		}
	} catch (error) {
		// Avoid logging every error in production for performance
		res.writeHead(500, { 'Content-Type': 'application/json' });
		res.end(JSON.stringify({ error: 'Internal Server Error' }));
	}
});

function sendRateLimit(response, res) {
	void response.body?.cancel().catch(() => {});
	const headers = { 'Content-Type': 'application/json' };
	const retryAfter = response.headers.get('Retry-After');
	if (retryAfter !== null) headers['Retry-After'] = retryAfter;
	res.writeHead(429, headers);
	res.end(JSON.stringify({ error: 'Wikipedia rate limit exceeded' }));
}

async function handleRootEndpoint(req, res, url) {
	const t1 = performance.now();
	const page = url.searchParams.get('page');
	if (!page) {
		res.writeHead(400, { 'Content-Type': 'text/plain' });
		res.end('Page parameter is required');
		return;
	}

	let resJson;
	try {
		const response = await fetch(
			`https://en.wikipedia.org/w/api.php?format=json&action=parse&page=${encodeURIComponent(page)}&prop=text%7Crevid&redirects=1&formatversion=2`,
			{ method: 'GET' }
		);
		if (response.status === 429) return sendRateLimit(response, res);
		resJson = await response.json();
	} catch {
		res.writeHead(502, { 'Content-Type': 'application/json' });
		res.end(JSON.stringify({ error: 'Failed to fetch data' }));
		return;
	}

	if (resJson.error) {
		if (resJson.error.code === 'missingtitle') {
			res.writeHead(404, { 'Content-Type': 'application/json' });
			res.end(JSON.stringify(resJson));
			return;
		}
		res.writeHead(500, { 'Content-Type': 'application/json' });
		res.end(JSON.stringify(resJson));
		return;
	}

	// Use a Set for unique links, minimize allocations
	const linksSet = new Set();
	const htmlContent = resJson.parse.text;
	const parser = new htmlparser2.Parser({
		onopentag(name, attribs) {
			if (name === 'a' && attribs.href) {
				const href = attribs.href;
				if (href.startsWith('/wiki/') && !href.includes(':') && !href.includes('#')) {
					linksSet.add(href.slice(6));
				}
			}
		},
	});
	parser.write(htmlContent);
	parser.end();
	const t2 = performance.now();
	console.log(`Processing time: ${t2 - t1} ms`);
	res.writeHead(200, { 'Content-Type': 'application/json' });
	res.end(JSON.stringify({
		title: resJson.parse.title,
		redirects: resJson.parse.redirects || [],
		outlinks: Array.from(linksSet),
		revision_id: resJson.parse.revid ?? null,
	}));
}

async function handleTitleEndpoint(req, res, url) {
	const page = url.searchParams.get('page');
	if (!page) {
		res.writeHead(400, { 'Content-Type': 'text/plain' });
		res.end('Page parameter is required');
		return;
	}

	let resJson;
	try {
		const response = await fetch(
			`https://en.wikipedia.org/w/api.php?format=json&action=parse&page=${encodeURIComponent(page)}&prop=text&redirects=1&formatversion=2`,
			{ method: 'GET' }
		);
		if (response.status === 429) return sendRateLimit(response, res);
		resJson = await response.json();
	} catch {
		res.writeHead(502, { 'Content-Type': 'application/json' });
		res.end(JSON.stringify({ error: 'Failed to fetch data' }));
		return;
	}

	if (resJson.error) {
		if (resJson.error.code === 'missingtitle') {
			res.writeHead(404, { 'Content-Type': 'application/json' });
			res.end(JSON.stringify(resJson));
			return;
		}
		res.writeHead(500, { 'Content-Type': 'application/json' });
		res.end(JSON.stringify(resJson));
		return;
	}

	res.writeHead(200, { 'Content-Type': 'application/json' });
	res.end(JSON.stringify({
		title: resJson.parse.title,
		redirects: resJson.parse.redirects || [],
	}));
}

const port = 3001;
server.listen(port, () => {
	console.log(`Server running at http://localhost:${port}/`);
});

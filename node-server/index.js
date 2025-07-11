import { createServer } from 'http';
import { URL } from 'url';
import { performance } from 'perf_hooks';
import * as htmlparser2 from 'htmlparser2';

const server = createServer(async (req, res) => {
	// Set CORS headers
	res.setHeader('Access-Control-Allow-Origin', '*');
	res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
	res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');

	// Handle preflight requests
	if (req.method === 'OPTIONS') {
		res.writeHead(200);
		res.end();
		return;
	}

	const url = new URL(req.url || '', `http://${req.headers.host}`);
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
		console.error('Server error:', error);
		res.writeHead(500, { 'Content-Type': 'application/json' });
		res.end(JSON.stringify({ error: 'Internal Server Error' }));
	}
});

async function handleRootEndpoint(req, res, url) {
	const tTotal_start = performance.now();
	const params = Object.fromEntries(url.searchParams.entries());
	const page = params.page;

	if (!page) {
		res.writeHead(400, { 'Content-Type': 'text/plain' });
		res.end('Page parameter is required');
		return;
	}

	const tFetch_start = performance.now();
	const resJson = await fetch(
		`https://en.wikipedia.org/w/api.php?format=json&action=parse&page=${encodeURIComponent(
			page
		)}&prop=text&redirects=1&formatversion=2`,
		{ method: 'GET' }
	)
		.then((response) => response.json())
		.catch((error) => {
			console.error('Error fetching data:', error);
			return { error: 'Failed to fetch data' };
		});
	const tFetch_end = performance.now();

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

	const t1_start = performance.now();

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
		},
	});

	parser.write(htmlContent);
	parser.end();
	const t1_end = performance.now();

	const tTotal_end = performance.now();
	console.log(`tTotal: ${Math.round(tTotal_end - tTotal_start)}ms | count: ${linksSet.size} \t| page: ${page}`);

	res.writeHead(200, { 'Content-Type': 'application/json' });
	res.end(JSON.stringify({
		// t1: t1_end - t1_start,
		// fetch: tFetch_end - tFetch_start,
		// total: tTotal_end - tTotal_start,
		// count: linksSet.size,
		title: resJson.parse.title,
		redirects: resJson.parse.redirects || [],
		outlinks: Array.from(linksSet),
	}));
}

async function handleTitleEndpoint(req, res, url) {
	const params = Object.fromEntries(url.searchParams.entries());
	const page = params.page;

	if (!page) {
		res.writeHead(400, { 'Content-Type': 'text/plain' });
		res.end('Page parameter is required');
		return;
	}

	const resJson = await fetch(
		`https://en.wikipedia.org/w/api.php?format=json&action=parse&page=${encodeURIComponent(
			page
		)}&prop=text&redirects=1&formatversion=2`,
		{ method: 'GET' }
	)
		.then((response) => response.json())
		.catch((error) => {
			console.error('Error fetching data:', error);
			return { error: 'Failed to fetch data' };
		});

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

	// console.log(page);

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

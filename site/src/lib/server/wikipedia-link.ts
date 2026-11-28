import { load } from 'cheerio/slim';

const origin = 'https://en.wikipedia.org';
const articlePrefix = '/wiki/';

function titleFromKey(key: string) {
	try {
		key = decodeURIComponent(key);
	} catch {
		// A literal percent sign in an unescaped title is valid.
	}
	return key.replaceAll('_', ' ');
}

export function articleUrl(key: string) {
	const title = titleFromKey(key).replaceAll(' ', '_');
	return `${origin}${articlePrefix}${encodeURIComponent(title)}`;
}

function fragmentPart(text: string) {
	return encodeURIComponent(text).replaceAll('-', '%2D');
}

function normalizeText(text: string) {
	return text.replace(/\s+/g, ' ').trim();
}

export function nextLinkFragment(html: string, nextKey: string): string | undefined {
	const $ = load(html);
	const target = titleFromKey(nextKey);
	const matches = $('a[href]')
		.filter((_, link) => {
			const href = $(link).attr('href')!;
			if (href.startsWith('#')) return false;
			try {
				const url = new URL(href, `${origin}${articlePrefix}`);
				return (
					url.origin === origin &&
					url.pathname.startsWith(articlePrefix) &&
					titleFromKey(url.pathname.slice(articlePrefix.length)) === target
				);
			} catch {
				return false;
			}
		})
		.toArray();

	// Prefer links in prose. Wikipedia's tables and navigation templates can
	// contain the same title, with less surrounding text to identify the link.
	const prose = matches.filter((link) => $(link).closest('p').length > 0);
	for (const link of [...prose, ...matches.filter((link) => !prose.includes(link))]) {
		const anchor = $(link);
		if (anchor.closest('.reference, .mw-ref, [hidden]').length) continue;
		const text = normalizeText(anchor.text());
		if (!text) continue;

		const block = anchor.closest('p, li, dd, dt, td, th, div').first();
		if (!block.length) return `#:~:text=${fragmentPart(text)}`;

		// Read context at this exact anchor, even if its label repeats earlier.
		// The delimiters are removed before trying another match.
		const start = $('<span>').text('\uE000');
		const end = $('<span>').text('\uE001');
		anchor.before(start).after(end);
		const [before = '', , after = ''] = block.text().split(/[\uE000\uE001]/u);
		start.remove();
		end.remove();
		const prefix = normalizeText(before).split(' ').slice(-4).join(' ');
		const suffix = normalizeText(after).split(' ').slice(0, 4).join(' ');
		return `#:~:text=${prefix ? fragmentPart(prefix) + '-,' : ''}${fragmentPart(text)}${suffix ? ',-' + fragmentPart(suffix) : ''}`;
	}
}

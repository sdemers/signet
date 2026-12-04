import { parse } from 'node-html-parser';
import { safeFetch, UrlError } from './url';

export interface Preview {
	title: string;
	description: string;
	imageUrl: string | null;
}

const NAMED_ENTITIES: Record<string, string> = {
	amp: '&',
	lt: '<',
	gt: '>',
	quot: '"',
	apos: "'",
	nbsp: ' ',
	hellip: '…',
	mdash: '—',
	ndash: '–',
	rsquo: '’',
	lsquo: '‘',
	rdquo: '”',
	ldquo: '“'
};

export function decodeEntities(input: string): string {
	return input.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (match, code: string) => {
		if (code[0] === '#') {
			const value =
				code[1] === 'x' || code[1] === 'X'
					? Number.parseInt(code.slice(2), 16)
					: Number.parseInt(code.slice(1), 10);
			return Number.isFinite(value) && value > 0 && value <= 0x10ffff
				? String.fromCodePoint(value)
				: match;
		}
		return NAMED_ENTITIES[code.toLowerCase()] ?? match;
	});
}

function resolveHttpUrl(candidate: string | null | undefined, baseUrl: string): string | null {
	if (!candidate) return null;
	const trimmed = decodeEntities(candidate.trim());
	if (!trimmed || trimmed.startsWith('data:')) return null;
	try {
		const resolved = new URL(trimmed, baseUrl);
		return resolved.protocol === 'http:' || resolved.protocol === 'https:' ? resolved.toString() : null;
	} catch {
		return null;
	}
}

/** Extracts title, description and a representative image from an HTML document. */
export function extractMeta(html: string, baseUrl: string): Preview {
	const root = parse(html, { blockTextElements: { script: false, style: false, noscript: false } });

	const meta = new Map<string, string>();
	for (const el of root.querySelectorAll('meta')) {
		const key = (el.getAttribute('property') ?? el.getAttribute('name') ?? el.getAttribute('itemprop') ?? '')
			.trim()
			.toLowerCase();
		const content = el.getAttribute('content');
		if (key && content && !meta.has(key)) meta.set(key, decodeEntities(content.trim()));
	}

	const firstMeta = (...keys: string[]): string | null => {
		for (const key of keys) {
			const value = meta.get(key);
			if (value) return value;
		}
		return null;
	};

	let imageUrl = resolveHttpUrl(
		firstMeta('og:image:secure_url', 'og:image:url', 'og:image', 'twitter:image', 'twitter:image:src'),
		baseUrl
	);

	if (!imageUrl) {
		for (const link of root.querySelectorAll('link')) {
			if ((link.getAttribute('rel') ?? '').toLowerCase().includes('image_src')) {
				imageUrl = resolveHttpUrl(link.getAttribute('href'), baseUrl);
				if (imageUrl) break;
			}
		}
	}

	if (!imageUrl) {
		for (const img of root.querySelectorAll('img')) {
			const width = Number.parseInt(img.getAttribute('width') ?? '', 10);
			const height = Number.parseInt(img.getAttribute('height') ?? '', 10);
			if (Number.isFinite(width) && width > 0 && width < 200) continue;
			if (Number.isFinite(height) && height > 0 && height < 120) continue;
			const src = img.getAttribute('src') ?? img.getAttribute('data-src');
			imageUrl = resolveHttpUrl(src, baseUrl);
			if (imageUrl) break;
		}
	}

	const rawTitle =
		firstMeta('og:title', 'twitter:title') ??
		root.querySelector('title')?.text ??
		root.querySelector('h1')?.text ??
		'';
	const title = decodeEntities(rawTitle).replace(/\s+/g, ' ').trim();

	const description = (firstMeta('og:description', 'twitter:description', 'description') ?? '')
		.replace(/\s+/g, ' ')
		.trim();

	return { title, description, imageUrl };
}

export async function fetchPreview(target: string): Promise<Preview> {
	const { body, contentType, finalUrl } = await safeFetch(target, {
		maxBytes: 2 * 1024 * 1024,
		accept: 'text/html,application/xhtml+xml'
	});

	if (!contentType.includes('html')) throw new UrlError('That link is not a web page');

	const html = new TextDecoder('utf-8').decode(body);
	return extractMeta(html, finalUrl);
}

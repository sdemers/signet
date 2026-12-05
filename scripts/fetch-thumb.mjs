#!/usr/bin/env node
// Fetches a page's preview image exactly the way Signet does, so you can compare
// alternatives (headers, extraction strategy) against the real result.
//
// Mirrors src/lib/server/preview.ts + src/lib/server/image.ts:
//   same user-agent / accept headers, manual redirects (max 3 hops),
//   2 MB page cap, 8 MB image cap, same og:image -> image_src -> <img> priority,
//   same 1024 px / quality 82 / no-enlargement WebP-or-JPEG pipeline.
// The only thing omitted is the private-IP guard, so you can test local URLs too.
//
// Usage:
//   node scripts/fetch-thumb.mjs <page-url>
//   node scripts/fetch-thumb.mjs <page-url> --list          # show every candidate image URL
//   node scripts/fetch-thumb.mjs <image-url> --image-only   # skip HTML, treat arg as the image
//   node scripts/fetch-thumb.mjs <page-url> --browser       # full browser headers (sec-fetch-*, sec-ch-ua, referer)
//   node scripts/fetch-thumb.mjs <page-url> --referer <url> # add a Referer header
//   node scripts/fetch-thumb.mjs <page-url> --no-ua         # send no User-Agent
//   node scripts/fetch-thumb.mjs <page-url> --out thumb.webp
//   node scripts/fetch-thumb.mjs <page-url> --json
//   node scripts/fetch-thumb.mjs --selftest
//
// Inside the container: docker cp scripts/fetch-thumb.mjs signet:/app/ &&
//                       docker exec signet node /app/fetch-thumb.mjs <url>

import { writeFile } from 'node:fs/promises';
import { parse } from 'node-html-parser';
import sharp from 'sharp';

const USER_AGENT =
	'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36';

const MAX_SIDE = 1024;
const QUALITY = 82;
const MAX_INPUT_PIXELS = 50_000_000;
const PAGE_MAX_BYTES = 2 * 1024 * 1024;
const IMAGE_MAX_BYTES = 8 * 1024 * 1024;
const PAGE_TIMEOUT_MS = 8000;
const IMAGE_TIMEOUT_MS = 10000;
const REDIRECT_CODES = new Set([301, 302, 303, 307, 308]);

const NAMED_ENTITIES = {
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

function decodeEntities(input) {
	return input.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (match, code) => {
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

function resolveHttpUrl(candidate, baseUrl) {
	if (!candidate) return null;
	const trimmed = decodeEntities(candidate.trim());
	if (!trimmed || trimmed.startsWith('data:')) return null;
	try {
		const resolved = new URL(trimmed, baseUrl);
		return resolved.protocol === 'http:' || resolved.protocol === 'https:'
			? resolved.toString()
			: null;
	} catch {
		return null;
	}
}

function metaMap(html) {
	const root = parse(html, {
		blockTextElements: { script: false, style: false, noscript: false }
	});
	const meta = new Map();
	for (const el of root.querySelectorAll('meta')) {
		const key = (el.getAttribute('property') ?? el.getAttribute('name') ?? el.getAttribute('itemprop') ?? '')
			.trim()
			.toLowerCase();
		const content = el.getAttribute('content');
		if (key && content && !meta.has(key)) meta.set(key, decodeEntities(content.trim()));
	}
	return { root, meta };
}

/** True when a CDN URL carries a blur transform step. */
function hasBlurStep(url) {
	return /(^|[/,(])b\(/.test(url);
}

/** Ordered, deduped image candidates with the rule that produced each. */
function collectCandidates(html, root, meta, baseUrl) {
	const primary = [];
	const fallback = [];
	const push = (list, value, source) => {
		const url = resolveHttpUrl(value ?? null, baseUrl);
		if (url && !list.some((candidate) => candidate.url === url)) list.push({ url, source });
	};

	for (const key of ['og:image:secure_url', 'og:image:url', 'og:image', 'twitter:image', 'twitter:image:src']) {
		push(primary, meta.get(key), `meta[${key}]`);
	}
	// <video poster> usually sits inside <noscript>, which the parser skips.
	for (const match of html.matchAll(/<video[^>]*\sposter=["']([^"']+)["']/gi)) push(primary, match[1], '<video poster>');
	for (const link of root.querySelectorAll('link')) {
		const rel = (link.getAttribute('rel') ?? '').toLowerCase();
		const href = link.getAttribute('href');
		if (rel.includes('preload') && (link.getAttribute('as') ?? '').toLowerCase() === 'image') {
			if (!/(^|\/)(promo|banner|ads?)\//i.test(href ?? '')) push(primary, href, 'link[rel=preload][as=image]');
		}
		if (rel.includes('image_src')) push(primary, href, 'link[rel*=image_src]');
	}
	for (const img of root.querySelectorAll('img')) {
		const width = Number.parseInt(img.getAttribute('width') ?? '', 10);
		const height = Number.parseInt(img.getAttribute('height') ?? '', 10);
		if (Number.isFinite(width) && width > 0 && width < 200) continue;
		if (Number.isFinite(height) && height > 0 && height < 120) continue;
		push(fallback, img.getAttribute('src') ?? img.getAttribute('data-src'), '<img>');
	}

	return { primary, fallback };
}

/** Same priority as Signet, plus which rule won so alternatives are comparable. */
export function extractMeta(html, baseUrl) {
	const { root, meta } = metaMap(html);

	const firstMeta = (...keys) => {
		for (const key of keys) {
			const value = meta.get(key);
			if (value) return { value, key };
		}
		return null;
	};

	// Prefer a sharper candidate, but a blurred placeholder is still the page's
	// own image — better than a related-video thumbnail from the <img> fallback.
	const { primary, fallback } = collectCandidates(html, root, meta, baseUrl);
	const ownImage = primary.find((candidate) => !hasBlurStep(candidate.url)) ?? null;
	const chosen =
		ownImage ??
		primary[0] ??
		fallback.find((candidate) => !hasBlurStep(candidate.url)) ??
		fallback[0] ??
		null;

	const rawTitle =
		firstMeta('og:title', 'twitter:title')?.value ??
		root.querySelector('title')?.text ??
		root.querySelector('h1')?.text ??
		'';
	const title = decodeEntities(rawTitle).replace(/\s+/g, ' ').trim();
	const description = (firstMeta('og:description', 'twitter:description', 'description')?.value ?? '')
		.replace(/\s+/g, ' ')
		.trim();

	return {
		title,
		description,
		imageUrl: chosen?.url ?? null,
		source: chosen?.source ?? null,
		candidates: [...primary, ...fallback]
	};
}

/** Every image URL the page offers, for --list. */
export function listCandidates(html, baseUrl) {
	const { root, meta } = metaMap(html);
	return collectCandidates(html, root, meta, baseUrl);
}

async function readCapped(response, maxBytes) {
	const reader = response.body?.getReader();
	if (!reader) return new Uint8Array();
	const chunks = [];
	let total = 0;
	for (; ;) {
		const { done, value } = await reader.read();
		if (done) break;
		total += value.length;
		if (total > maxBytes) {
			await reader.cancel();
			throw new Error(`body exceeded ${maxBytes} bytes`);
		}
		chunks.push(value);
	}
	const body = new Uint8Array(total);
	let offset = 0;
	for (const chunk of chunks) {
		body.set(chunk, offset);
		offset += chunk.length;
	}
	return body;
}

async function fetchFollow(url, { accept, maxBytes, timeoutMs, headers }) {
	let current = url;
	for (let hop = 0; hop <= 3; hop++) {
		const parsed = new URL(current);
		if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
			throw new Error('only http and https are supported');
		}
		const response = await fetch(current, {
			redirect: 'manual',
			signal: AbortSignal.timeout(timeoutMs),
			headers: { ...headers, accept }
		});
		if (REDIRECT_CODES.has(response.status)) {
			const location = response.headers.get('location');
			if (!location) throw new Error('empty redirect');
			current = new URL(location, current).toString();
			continue;
		}
		if (!response.ok) throw new Error(`HTTP ${response.status}`);
		const body = await readCapped(response, maxBytes);
		return {
			status: response.status,
			contentType: (response.headers.get('content-type') ?? '').toLowerCase(),
			body,
			finalUrl: current
		};
	}
	throw new Error('too many redirects');
}

/** Signet's pipeline: fit inside 1024, never enlarge, WebP or JPEG whichever is smaller. */
export async function prepareThumbnail(input) {
	const source = Buffer.from(input);
	if (source.length === 0) return null;
	const pipeline = () =>
		sharp(source, { failOn: 'none', limitInputPixels: MAX_INPUT_PIXELS })
			.rotate()
			.resize({ width: MAX_SIDE, height: MAX_SIDE, fit: 'inside', withoutEnlargement: true });
	try {
		const [webp, jpeg] = await Promise.all([
			pipeline().webp({ quality: QUALITY }).toBuffer(),
			pipeline().jpeg({ quality: QUALITY, mozjpeg: true }).toBuffer()
		]);
		const useWebp = webp.length <= jpeg.length;
		const bytes = useWebp ? webp : jpeg;
		return { data: bytes, mime: useWebp ? 'image/webp' : 'image/jpeg' };
	} catch {
		return null;
	}
}

/** Variance of the Laplacian — higher is sharper. Compare alternatives with this. */
async function blurScore(buffer) {
	try {
		const { data } = await sharp(buffer)
			.greyscale()
			.resize({ width: 256, fit: 'inside' })
			.convolve({ width: 3, height: 3, kernel: [-1, -1, -1, -1, 8, -1, -1, -1, -1] })
			.raw()
			.toBuffer({ resolveWithObject: true });
		let mean = 0;
		for (const v of data) mean += v;
		mean /= data.length;
		let variance = 0;
		for (const v of data) variance += (v - mean) ** 2;
		return variance / data.length;
	} catch {
		return null;
	}
}

function buildHeaders(opts) {
	const headers = { 'accept-language': 'en' };
	if (!opts.noUa) headers['user-agent'] = USER_AGENT;
	if (opts.referer) headers.referer = opts.referer;
	if (opts.browser) {
		headers['sec-fetch-dest'] = 'image';
		headers['sec-fetch-mode'] = 'no-cors';
		headers['sec-fetch-site'] = 'same-site';
		headers['sec-ch-ua'] = '"Chromium";v="126", "Not:A-Brand";v="24"';
		headers['sec-ch-ua-mobile'] = '?0';
		headers['sec-ch-ua-platform'] = '"Windows"';
	}
	return headers;
}

function parseArgs(argv) {
	const opts = {
		url: null,
		imageOnly: false,
		list: false,
		browser: false,
		noUa: false,
		json: false,
		out: null,
		referer: null
	};
	for (let i = 0; i < argv.length; i++) {
		const arg = argv[i];
		if (arg === '--image-only') opts.imageOnly = true;
		else if (arg === '--list') opts.list = true;
		else if (arg === '--browser') opts.browser = true;
		else if (arg === '--no-ua') opts.noUa = true;
		else if (arg === '--json') opts.json = true;
		else if (arg === '--out') opts.out = argv[++i];
		else if (arg === '--referer') opts.referer = argv[++i];
		else if (!arg.startsWith('-')) opts.url = arg;
	}
	return opts;
}

async function describeImage(buffer) {
	const meta = await sharp(buffer).metadata();
	return {
		format: meta.format,
		width: meta.width,
		height: meta.height,
		bytes: buffer.length,
		blur: await blurScore(buffer)
	};
}

function fmt(value) {
	return value === null ? 'n/a' : value.toFixed(0);
}

async function main() {
	const opts = parseArgs(process.argv.slice(2));
	if (!opts.url) {
		console.error(
			'usage: node scripts/fetch-thumb.mjs <url> [--list] [--image-only] [--browser] [--referer <url>] [--no-ua] [--out <file>] [--json]'
		);
		process.exit(2);
	}

	const headers = buildHeaders(opts);
	let imageUrl = opts.url;
	let source = 'argument (--image-only)';

	if (!opts.imageOnly) {
		const page = await fetchFollow(opts.url, {
			accept: 'text/html,application/xhtml+xml',
			maxBytes: PAGE_MAX_BYTES,
			timeoutMs: PAGE_TIMEOUT_MS,
			headers
		});
		const html = new TextDecoder('utf-8').decode(page.body);

		if (opts.list) {
			const { primary, fallback } = listCandidates(html, page.finalUrl);
			console.log(
				`page ${opts.url} -> ${page.finalUrl} (${page.status}, ${page.contentType}, ${page.body.length} bytes)`
			);
			const ownImage = primary.find((candidate) => !hasBlurStep(candidate.url)) ?? null;
			const chosen =
				ownImage ??
				primary[0] ??
				fallback.find((candidate) => !hasBlurStep(candidate.url)) ??
				fallback[0] ??
				null;

			const print = (candidate, kind) => {
				const mark = candidate === chosen ? '->' : hasBlurStep(candidate.url) ? '!!' : '  ';
				const note = hasBlurStep(candidate.url)
					? '  (blurred placeholder)'
					: kind === 'fallback'
						? '  (related <img>, only used when no declared image exists)'
						: '';
				console.log(`  ${mark} ${candidate.source}\t${candidate.url}${note}`);
			};
			primary.forEach((candidate) => print(candidate, 'primary'));
			fallback.forEach((candidate) => print(candidate, 'fallback'));
			if (primary.length === 0 && fallback.length === 0) console.log('  (no image candidates)');
			if (!chosen) console.log('  Signet would store no image: no usable candidate');
			return;
		}

		const meta = extractMeta(html, page.finalUrl);
		imageUrl = meta.imageUrl;
		source = meta.source ?? '(none found)';
		if (!imageUrl) {
			console.log(JSON.stringify({ ok: false, reason: 'no image found on page', page: opts.url }, null, 2));
			process.exitCode = 1;
			return;
		}
	}

	const image = await fetchFollow(imageUrl, {
		accept: 'image/*',
		maxBytes: IMAGE_MAX_BYTES,
		timeoutMs: IMAGE_TIMEOUT_MS,
		headers
	});
	const original = await describeImage(Buffer.from(image.body));
	const thumb = await prepareThumbnail(image.body);

	// Some URLs carry their transform in the path; a "b(...)" step is a blur.
	const placeholder = hasBlurStep(imageUrl) || Math.max(original.width ?? 0, original.height ?? 0) < 200;

	const result = {
		ok: Boolean(thumb),
		page: opts.url,
		imageUrl,
		source,
		placeholder,
		imageStatus: image.status,
		imageType: image.contentType,
		original,
		thumbnail: thumb ? { ...(await describeImage(thumb.data)), mime: thumb.mime } : null
	};

	if (opts.out) {
		if (!thumb) throw new Error('no thumbnail to write');
		await writeFile(opts.out, thumb.data);
		result.written = opts.out;
	}

	if (opts.json) {
		console.log(JSON.stringify(result, null, 2));
		return;
	}

	console.log(`page        ${result.page}`);
	console.log(`source      ${result.source}`);
	console.log(`image       ${imageUrl}`);
	console.log(`served      HTTP ${result.imageStatus} ${result.imageType} ${original.bytes} bytes`);
	console.log(`original    ${original.format} ${original.width}x${original.height}  blur=${fmt(original.blur)}`);
	if (result.placeholder) {
		console.log('placeholder YES — the site served a blurred/tiny image (blur transform or <200 px)');
	}
	if (result.thumbnail) {
		const t = result.thumbnail;
		console.log(`signet      ${t.mime} ${t.width}x${t.height} ${t.bytes} bytes  blur=${fmt(t.blur)}`);
		const ratio = 350 / Math.max(1, t.width);
		console.log(
			`upscale     ${ratio.toFixed(2)}x CSS, ${(ratio * 2).toFixed(2)}x at DPR 2${ratio > 1.2 ? '  <- will look blurry' : ''}`
		);
		if (result.written) console.log(`written     ${result.written}`);
	} else {
		console.log('signet      could not decode the image (Signet would store no thumbnail)');
	}
}

function selftest() {
	const assert = (cond, message) => {
		if (!cond) throw new Error(`selftest failed: ${message}`);
	};
	assert(decodeEntities('a &amp; b &#65; &#x42;') === 'a & b A B', 'entity decoding');

	const base = 'https://example.test/path/page';
	const og = extractMeta('<meta property="og:image" content="/img/a.png">', base);
	assert(og.imageUrl === 'https://example.test/img/a.png', 'og:image resolution');
	assert(og.source === 'meta[og:image]', 'og:image source label');

	const priority = extractMeta(
		'<meta property="og:image" content="/og.png"><meta name="twitter:image" content="/tw.png">',
		base
	);
	assert(priority.imageUrl === 'https://example.test/og.png', 'og:image beats twitter:image');

	const secure = extractMeta('<meta property="og:image:secure_url" content="https://cdn.test/s.png">', base);
	assert(secure.imageUrl === 'https://cdn.test/s.png', 'secure_url wins');

	const dataUri = extractMeta('<meta property="og:image" content="data:image/png;base64,AAA">', base);
	assert(dataUri.imageUrl === null, 'data: urls are skipped');

	const tinyImg = extractMeta('<img src="/tiny.png" width="100" height="50">', base);
	assert(tinyImg.imageUrl === null, 'tiny <img> is skipped');

	const bigImg = extractMeta('<img src="/big.png" width="400">', base);
	assert(bigImg.imageUrl === 'https://example.test/big.png', '<img> fallback');

	const blurredOg = extractMeta(
		'<meta property="og:image" content="https://cdn.test/a/tok/b(2)/16x9.jpg">' +
		'<video poster="https://cdn.test/a/tok/s(w:1280,h:720)/1280x720.jpg"></video>',
		base
	);
	assert(
		blurredOg.imageUrl === 'https://cdn.test/a/tok/s(w:1280,h:720)/1280x720.jpg',
		'blurred og:image falls back to <video poster>'
	);
	assert(blurredOg.source === '<video poster>', 'poster source label');

	const allBlurred = extractMeta(
		'<meta property="og:image" content="https://cdn.test/a/tok/b(2)/16x9.jpg">',
		base
	);
	assert(
		allBlurred.imageUrl === 'https://cdn.test/a/tok/b(2)/16x9.jpg',
		'keeps a blurred og:image when nothing sharper exists'
	);

	const preloadOnly = extractMeta(
		'<link rel="preload" as="image" href="https://cdn.test/hero.jpg">',
		base
	);
	assert(preloadOnly.imageUrl === 'https://cdn.test/hero.jpg', 'preload image is used');

	console.log('selftest ok');
}

if (process.argv.includes('--selftest')) {
	selftest();
} else {
	main().catch((error) => {
		console.error(`error: ${error.message}`);
		process.exit(1);
	});
}

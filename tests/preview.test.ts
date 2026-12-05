import { describe, expect, it } from 'vitest';
import { decodeEntities, extractMeta } from '../src/lib/server/preview';

describe('decodeEntities', () => {
	it('decodes named and numeric entities', () => {
		expect(decodeEntities('Tom &amp; Jerry &#39;show&#x27;')).toBe("Tom & Jerry 'show'");
		expect(decodeEntities('&unknown; stays')).toBe('&unknown; stays');
	});
});

describe('extractMeta', () => {
	it('prefers Open Graph tags and resolves a relative image', () => {
		const html = `
			<html><head>
				<title>Fallback title</title>
				<meta property="og:title" content="Real &amp; Title" />
				<meta property="og:description" content="A description" />
				<meta property="og:image" content="/img/hero.png" />
			</head><body></body></html>`;

		expect(extractMeta(html, 'https://example.com/post/1')).toEqual({
			title: 'Real & Title',
			description: 'A description',
			imageUrl: 'https://example.com/img/hero.png'
		});
	});

	it('falls back to twitter, image_src and the first large image', () => {
		const twitter = extractMeta(
			`<head><meta name="twitter:image" content="https://cdn.test/a.jpg"></head>`,
			'https://example.com'
		);
		expect(twitter.imageUrl).toBe('https://cdn.test/a.jpg');

		const link = extractMeta(
			`<head><link rel="image_src" href="//cdn.test/b.png"></head>`,
			'https://example.com'
		);
		expect(link.imageUrl).toBe('https://cdn.test/b.png');

		const img = extractMeta(
			`<body>
				<img src="/tiny.gif" width="16" height="16" />
				<img src="/big.jpg" width="640" height="480" />
			</body>`,
			'https://example.com'
		);
		expect(img.imageUrl).toBe('https://example.com/big.jpg');
	});

	it('ignores data URIs and falls back to the title element', () => {
		const result = extractMeta(
			`<head><title>  Spaced
				out  </title><meta property="og:image" content="data:image/png;base64,AAAA"></head>`,
			'https://example.com'
		);
		expect(result.imageUrl).toBeNull();
		expect(result.title).toBe('Spaced out');
	});

	it('skips a blurred og:image in favour of the real poster', () => {
		const html = `
			<head>
				<meta property="og:image" content="https://cdn.test/a/tok/b(2),s(w:16,h:9),webp/16x9.3.jpg" />
			</head>
			<body>
				<video poster="https://cdn.test/a/tok/s(w:1280,h:720),webp/1280x720.3.jpg"></video>
			</body>`;
		expect(extractMeta(html, 'https://example.com').imageUrl).toBe(
			'https://cdn.test/a/tok/s(w:1280,h:720),webp/1280x720.3.jpg'
		);
	});

	it('uses a preload image when the og:image is blurred', () => {
		const html = `
			<head>
				<meta property="og:image" content="https://cdn.test/a/tok/b(2)/16x9.jpg" />
				<link rel="preload" as="image" href="https://cdn.test/hero.jpg" />
			</head>`;
		expect(extractMeta(html, 'https://example.com').imageUrl).toBe('https://cdn.test/hero.jpg');
	});

	it('keeps the blurred og:image when nothing sharper exists', () => {
		const html = `
			<head>
				<meta property="og:image" content="https://cdn.test/a/tok/b(2)/16x9.jpg" />
				<link rel="preload" as="image" href="https://cdn.test/a/tok/b(4)/tiny.jpg" />
			</head>`;
		expect(extractMeta(html, 'https://example.com').imageUrl).toBe('https://cdn.test/a/tok/b(2)/16x9.jpg');
	});

	it('never substitutes a related-video thumbnail for a blurred poster', () => {
		const html = `
			<head><meta property="og:image" content="https://cdn.test/a/tok/b(2)/16x9.jpg" /></head>
			<body>
				<video poster="https://cdn.test/a/tok/b(2)/poster.jpg"></video>
				<img src="/other-video-1.jpg" width="640" height="360" />
				<img src="/other-video-2.jpg" width="640" height="360" />
			</body>`;
		expect(extractMeta(html, 'https://example.com').imageUrl).toBe('https://cdn.test/a/tok/b(2)/16x9.jpg');
	});

	it('ignores promo art preloaded as an image', () => {
		const html = `
			<head>
				<meta property="og:image" content="https://cdn.test/a/tok/b(2)/16x9.jpg" />
				<link rel="preload" as="image" href="https://cdn.test/promo/message/banner.jpg" />
			</head>`;
		expect(extractMeta(html, 'https://example.com').imageUrl).toBe('https://cdn.test/a/tok/b(2)/16x9.jpg');
	});
});

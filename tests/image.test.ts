import { createHash } from 'node:crypto';
import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import { isPlaceholderImage, MIN_THUMB_SIDE, prepareThumbnail } from '../src/lib/server/image';

function photo(width: number, height: number): Promise<Buffer> {
	return sharp({
		create: { width, height, channels: 3, background: { r: 40, g: 90, b: 200 } }
	})
		.png()
		.toBuffer();
}

describe('prepareThumbnail', () => {
	it('shrinks the long side to 1024 and keeps the aspect ratio', async () => {
		const result = await prepareThumbnail(await photo(2000, 1200));
		expect(result).not.toBeNull();

		const bytes = Buffer.from(result!.data, 'base64');
		const meta = await sharp(bytes).metadata();
		expect(Math.max(meta.width!, meta.height!)).toBe(1024);
		expect(meta.width! / meta.height!).toBeCloseTo(2000 / 1200, 1);
	});

	it('does not upscale a small image', async () => {
		const result = await prepareThumbnail(await photo(320, 200));
		const meta = await sharp(Buffer.from(result!.data, 'base64')).metadata();
		expect(meta.width).toBe(320);
		expect(meta.height).toBe(200);
	});

	it('always emits WebP or JPEG, never the source format', async () => {
		const result = await prepareThumbnail(await photo(400, 400));
		expect(['image/webp', 'image/jpeg']).toContain(result!.mime);

		const meta = await sharp(Buffer.from(result!.data, 'base64')).metadata();
		expect(meta.format).toBe(result!.mime === 'image/webp' ? 'webp' : 'jpeg');
	});

	it('hashes the stored bytes so the URL can bust the cache', async () => {
		const result = await prepareThumbnail(await photo(500, 300));
		const bytes = Buffer.from(result!.data, 'base64');
		expect(result!.hash).toBe(createHash('sha256').update(bytes).digest('hex').slice(0, 16));
		expect(result!.hash).toMatch(/^[a-f0-9]{16}$/);
	});

	it('returns null for input it cannot decode', async () => {
		expect(await prepareThumbnail(Buffer.from('<html>not an image</html>'))).toBeNull();
		expect(await prepareThumbnail(Buffer.alloc(0))).toBeNull();
	});

	it('rasterises an SVG instead of storing it, so no script survives', async () => {
		const svg = Buffer.from(
			'<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"><rect width="64" height="64" fill="red"/></svg>'
		);
		const result = await prepareThumbnail(svg);
		expect(result).not.toBeNull();

		const meta = await sharp(Buffer.from(result!.data, 'base64')).metadata();
		expect(meta.format).not.toBe('svg');
	});

	it('reports the stored dimensions', async () => {
		const result = await prepareThumbnail(await photo(800, 450));
		expect(result!.width).toBe(800);
		expect(result!.height).toBe(450);
	});
});

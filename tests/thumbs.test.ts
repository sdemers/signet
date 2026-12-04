import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';

// thumbs.ts pulls in db.ts, which opens DATA_DIR on import: keep it out of ./data.
const dir = mkdtempSync(join(tmpdir(), 'sm-thumbs-'));
process.env.DATA_DIR = dir;
const { cacheUploadedThumbnail } = await import('../src/lib/server/thumbs');
const { db } = await import('../src/lib/server/db');

const png = Buffer.from(
	'89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c489',
	'hex'
);

describe('cacheUploadedThumbnail', () => {
	// Windows keeps the SQLite file locked until the handle is closed.
	afterAll(() => {
		db.close();
		rmSync(dir, { recursive: true, force: true });
	});

	it('stores a supported image, named by its content', () => {
		const first = cacheUploadedThumbnail(png, 'image/png');
		expect(first).toMatch(/^[a-f0-9]{32}\.png$/);

		// The same bytes twice is one file, so two bookmarks can share it.
		expect(cacheUploadedThumbnail(png, 'image/png')).toBe(first);
		expect(readdirSync(join(dir, 'thumbs'))).toHaveLength(1);
	});

	it('refuses formats it cannot serve safely, and empty uploads', () => {
		expect(cacheUploadedThumbnail(png, 'image/svg+xml')).toBeNull();
		expect(cacheUploadedThumbnail(png, 'text/html')).toBeNull();
		expect(cacheUploadedThumbnail(new ArrayBuffer(0), 'image/png')).toBeNull();
	});

	it('refuses anything over the 5 MB cap', () => {
		expect(cacheUploadedThumbnail(new ArrayBuffer(5 * 1024 * 1024 + 1), 'image/png')).toBeNull();
	});
});

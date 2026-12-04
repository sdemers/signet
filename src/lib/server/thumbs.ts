import { createHash } from 'node:crypto';
import { existsSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { thumbsDir } from './db';
import { safeFetch } from './url';

const MAX_BYTES = 5 * 1024 * 1024;

// SVG is deliberately absent: serving user-supplied SVG from our own origin is an XSS vector.
const EXTENSIONS: Record<string, string> = {
	'image/jpeg': 'jpg',
	'image/jpg': 'jpg',
	'image/png': 'png',
	'image/webp': 'webp',
	'image/gif': 'gif',
	'image/avif': 'avif'
};

export const THUMB_NAME_PATTERN = /^[a-f0-9]{32}\.(jpg|png|webp|gif|avif)$/;

const CONTENT_TYPES: Record<string, string> = {
	jpg: 'image/jpeg',
	png: 'image/png',
	webp: 'image/webp',
	gif: 'image/gif',
	avif: 'image/avif'
};

export function thumbnailContentType(filename: string): string {
	return CONTENT_TYPES[filename.split('.').pop() ?? ''] ?? 'application/octet-stream';
}

/** Downloads a preview image into the data directory and returns its filename. */
export async function cacheThumbnail(imageUrl: string | null): Promise<string | null> {
	if (!imageUrl) return null;

	try {
		const { body, contentType } = await safeFetch(imageUrl, {
			maxBytes: MAX_BYTES,
			accept: 'image/*',
			timeoutMs: 10000
		});

		const mime = contentType.split(';')[0].trim();
		const extension = EXTENSIONS[mime];
		if (!extension) return null;

		const filename = `${createHash('sha256').update(imageUrl).digest('hex').slice(0, 32)}.${extension}`;
		writeFileSync(join(thumbsDir, filename), body);
		return filename;
	} catch {
		return null;
	}
}

/**
 * Stores an image the user picked or pasted, and returns its filename.
 *
 * Content-hashed like a downloaded one, so the same picture uploaded twice
 * costs one file and two bookmarks can share it.
 */
export function cacheUploadedThumbnail(bytes: ArrayBuffer | Uint8Array, mime: string): string | null {
	const extension = EXTENSIONS[mime.split(';')[0].trim().toLowerCase()];
	if (!extension || bytes.byteLength === 0 || bytes.byteLength > MAX_BYTES) return null;

	const body = Buffer.from(bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes));
	const filename = `${createHash('sha256').update(body).digest('hex').slice(0, 32)}.${extension}`;
	writeFileSync(join(thumbsDir, filename), body);
	return filename;
}

export function removeThumbnail(filename: string | null): void {
	if (!filename || !THUMB_NAME_PATTERN.test(filename)) return;
	const path = join(thumbsDir, filename);
	if (existsSync(path)) rmSync(path, { force: true });
}

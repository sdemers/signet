import { createHash } from 'node:crypto';
import sharp from 'sharp';
import { safeFetch } from './url';

/** Longest side a stored thumbnail keeps. */
const MAX_SIDE = 1024;
const QUALITY = 82;
// Caps decode memory: 50 MP is far above any screenshot or preview image.
const MAX_INPUT_PIXELS = 50_000_000;

export interface Thumbnail {
	/** base64 of the encoded bytes, stored in the database */
	data: string;
	mime: string;
	/** short content hash, used to bust the browser cache when the image changes */
	hash: string;
}

/**
 * Decodes an image, shrinks it to fit MAX_SIDE and re-encodes it as WebP or
 * JPEG — whichever comes out smaller. Returns null for anything that is not a
 * decodable image.
 */
export async function prepareThumbnail(input: Buffer | Uint8Array): Promise<Thumbnail | null> {
	const source = Buffer.from(input instanceof Uint8Array ? input : new Uint8Array(input));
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

		return {
			data: bytes.toString('base64'),
			mime: useWebp ? 'image/webp' : 'image/jpeg',
			hash: createHash('sha256').update(bytes).digest('hex').slice(0, 16)
		};
	} catch {
		return null;
	}
}

/** Downloads a page's preview image and runs it through the same pipeline. */
export async function fetchThumbnail(imageUrl: string | null): Promise<Thumbnail | null> {
	if (!imageUrl) return null;

	try {
		const { body } = await safeFetch(imageUrl, {
			maxBytes: 8 * 1024 * 1024,
			accept: 'image/*',
			timeoutMs: 10000
		});
		return await prepareThumbnail(body);
	} catch {
		return null;
	}
}

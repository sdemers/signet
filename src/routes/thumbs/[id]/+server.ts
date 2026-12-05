import { error } from '@sveltejs/kit';
import { getBookmarkImage } from '#lib/server/bookmarks';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = ({ params }) => {
	const id = Number(params.id);
	if (!Number.isInteger(id) || id <= 0) throw error(404, 'Not found');

	const image = getBookmarkImage(id);
	if (!image) throw error(404, 'Not found');

	return new Response(Buffer.from(image.data, 'base64'), {
		headers: {
			'content-type': image.mime,
			// The URL carries the content hash, so this stays correct after a replacement.
			'cache-control': 'private, max-age=31536000, immutable',
			'x-content-type-options': 'nosniff'
		}
	});
};

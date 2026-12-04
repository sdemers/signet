import { error } from '@sveltejs/kit';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { thumbsDir } from '#lib/server/db';
import { THUMB_NAME_PATTERN, thumbnailContentType } from '#lib/server/thumbs';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async ({ params }) => {
	if (!THUMB_NAME_PATTERN.test(params.file)) throw error(404, 'Not found');

	try {
		const body = await readFile(join(thumbsDir, params.file));
		return new Response(body, {
			headers: {
				'content-type': thumbnailContentType(params.file),
				'cache-control': 'private, max-age=31536000, immutable',
				'x-content-type-options': 'nosniff'
			}
		});
	} catch {
		throw error(404, 'Not found');
	}
};

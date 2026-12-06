import { fail } from '@sveltejs/kit';
import { insertBookmark, setBookmarkImage, urlKeyExists } from '#lib/server/bookmarks';
import { fetchThumbnail } from '#lib/server/image';
import { allLists, createList } from '#lib/server/lists';
import { fetchPreview } from '#lib/server/preview';
import { normalizeUrl, UrlError } from '#lib/server/url';
import { parseTags } from '#lib/tags';
import type { Actions } from './$types';

interface IncomingBookmark {
	url?: string;
	title?: string;
	tags?: string[];
}

interface IncomingList {
	name?: string;
	bookmarks?: IncomingBookmark[];
}

// The browser sends only the ticked rows, but a crafted payload must still not
// turn into an unbounded write.
const MAX_BOOKMARKS = 5000;
const THUMBNAIL_CONCURRENCY = 6;

// Thumbnails are fetched after the import responds. A few thousand outbound
// page fetches would sit through any proxy timeout, so the rows land first and
// their pictures fill in behind the response. Works because this runs on a
// long-lived Node server; they would be lost on a serverless host.
const pending: { id: number; url: string }[] = [];
let draining = false;

async function fillThumbnails(): Promise<void> {
	if (draining) return;
	draining = true;

	try {
		while (pending.length > 0) {
			const batch = pending.splice(0, THUMBNAIL_CONCURRENCY);
			await Promise.all(
				batch.map(async ({ id, url }) => {
					try {
						const preview = await fetchPreview(url);
						const image = await fetchThumbnail(preview.imageUrl);
						if (image) setBookmarkImage(id, image);
					} catch {
						// No usable picture: the card keeps its letter placeholder.
					}
				})
			);
		}
	} finally {
		draining = false;
	}
}

export const actions: Actions = {
	import: async ({ request }) => {
		const form = await request.formData();

		let payload: unknown;
		try {
			payload = JSON.parse(String(form.get('payload') ?? '[]'));
		} catch {
			return fail(400, { error: 'Could not read the selection' });
		}
		if (!Array.isArray(payload)) return fail(400, { error: 'Could not read the selection' });

		const known = new Map(allLists().map((list) => [list.name.toLowerCase(), list.id]));
		let imported = 0;
		let skipped = 0;
		let listsCreated = 0;
		let queued = 0;

		groups: for (const group of payload as IncomingList[]) {
			const name = String(group?.name ?? '').trim().slice(0, 40);
			if (!name) continue;

			let listId = known.get(name.toLowerCase());
			if (listId === undefined) {
				try {
					listId = createList(name);
					known.set(name.toLowerCase(), listId);
					listsCreated += 1;
				} catch {
					continue;
				}
			}

			for (const item of group.bookmarks ?? []) {
				if (imported + skipped >= MAX_BOOKMARKS) break groups;

				let normalized;
				try {
					normalized = normalizeUrl(String(item?.url ?? ''));
				} catch (error) {
					if (!(error instanceof UrlError)) throw error;
					skipped += 1;
					continue;
				}

				if (urlKeyExists(normalized.urlKey)) {
					skipped += 1;
					continue;
				}

				const id = insertBookmark({
					listId,
					url: normalized.url,
					urlKey: normalized.urlKey,
					title: String(item?.title ?? '').trim().slice(0, 300) || normalized.domain,
					description: '',
					domain: normalized.domain,
					image: null,
					tags: parseTags((item?.tags ?? []).join(','))
				});
				pending.push({ id, url: normalized.url });
				queued += 1;
				imported += 1;
			}
		}

		if (queued > 0) void fillThumbnails();

		return { imported, skipped, listsCreated, thumbnailsQueued: queued };
	}
};

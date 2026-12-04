import { fail, redirect } from '@sveltejs/kit';
import { parseTags } from '#lib/tags';
import {
	PAGE_SIZE,
	deleteBookmark,
	getBookmark,
	imagePathInUse,
	insertBookmark,
	moveBookmark,
	searchBookmarks,
	updateBookmark,
	urlKeyExists
} from '#lib/server/bookmarks';
import {
	allLists,
	createList,
	defaultListId,
	deleteList,
	mergeLists,
	renameList
} from '#lib/server/lists';
import { fetchPreview } from '#lib/server/preview';
import { tagsByList } from '#lib/server/tags';
import { cacheThumbnail, cacheUploadedThumbnail, removeThumbnail } from '#lib/server/thumbs';
import { SESSION_COOKIE, destroySession } from '#lib/server/session';
import { UrlError, normalizeUrl } from '#lib/server/url';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = ({ url }) => {
	const lists = allLists();
	const fallbackListId = defaultListId();

	const requestedList = Number(url.searchParams.get('list'));
	const listId = lists.some((list) => list.id === requestedList) ? requestedList : fallbackListId;

	const q = (url.searchParams.get('q') ?? '').trim().slice(0, 120);
	const tag = (url.searchParams.get('tag') ?? '').trim().toLowerCase().slice(0, 32);
	const show = Math.min(600, Math.max(PAGE_SIZE, Number(url.searchParams.get('show')) || PAGE_SIZE));

	const { bookmarks, total } = searchBookmarks({ listId, q, tag, page: 1, perPage: show });
	const tagsByListValue = tagsByList();

	return {
		lists,
		listId,
		defaultListId: fallbackListId,
		q,
		tag,
		show,
		bookmarks,
		total,
		pageSize: PAGE_SIZE,
		tags: tagsByListValue[listId] ?? [],
		tagsByList: tagsByListValue
	};
};

function asId(value: FormDataEntryValue | null): number | null {
	const id = Number(value);
	return Number.isInteger(id) && id > 0 ? id : null;
}

function message(error: unknown, fallback: string): string {
	if (error instanceof UrlError || error instanceof Error) return error.message;
	return fallback;
}

function validListId(value: FormDataEntryValue | null): number {
	const id = asId(value);
	return id && allLists().some((list) => list.id === id) ? id : defaultListId();
}

export const actions: Actions = {
	addBookmark: async ({ request }) => {
		const form = await request.formData();
		const rawUrl = String(form.get('url') ?? '').trim();
		const listId = validListId(form.get('listId'));
		const titleOverride = String(form.get('title') ?? '').trim().slice(0, 300);
		const tags = parseTags(String(form.get('tags') ?? ''));

		let normalized;
		try {
			normalized = normalizeUrl(rawUrl);
		} catch (error) {
			return fail(400, { error: message(error, 'That URL is not valid'), url: rawUrl });
		}

		if (urlKeyExists(normalized.urlKey)) {
			return fail(409, { error: 'That page is already bookmarked', url: rawUrl });
		}

		let title = titleOverride;
		let description = '';
		let image: string | null = null;
		let notice = '';

		// A picture the user uploaded or pasted wins over the scraped one.
		const upload = form.get('image');
		if (upload instanceof File && upload.size > 0) {
			image = cacheUploadedThumbnail(await upload.arrayBuffer(), upload.type);
			if (!image) {
				notice = 'That image was skipped: use a JPEG, PNG, WebP, GIF or AVIF under 5 MB.';
			}
		}

		try {
			const preview = await fetchPreview(normalized.url);
			description = preview.description.slice(0, 500);
			if (!title) title = preview.title;
			image ??= await cacheThumbnail(preview.imageUrl);
		} catch (error) {
			notice ||= `Saved without a preview: ${message(error, 'the page could not be read')}`;
		}

		if (!title) title = normalized.domain;

		insertBookmark({
			listId,
			url: normalized.url,
			urlKey: normalized.urlKey,
			title: title.slice(0, 300),
			description,
			domain: normalized.domain,
			image,
			tags
		});

		return { ok: true, notice };
	},

	updateBookmark: async ({ request }) => {
		const form = await request.formData();
		const id = asId(form.get('id'));
		if (!id) return fail(400, { error: 'Bookmark not found' });

		const existing = getBookmark(id);
		if (!existing) return fail(404, { error: 'Bookmark not found' });

		const title = String(form.get('title') ?? '').trim().slice(0, 300) || existing.title;
		const tags = parseTags(String(form.get('tags') ?? ''));
		let image: string | null | undefined;

		const upload = form.get('image');
		if (upload instanceof File && upload.size > 0) {
			const uploaded = cacheUploadedThumbnail(await upload.arrayBuffer(), upload.type);
			if (!uploaded) {
				return fail(400, {
					error: 'That image could not be used. Pick a JPEG, PNG, WebP, GIF or AVIF under 5 MB.'
				});
			}
			if (existing.image && existing.image !== uploaded && !imagePathInUse(existing.image, id)) {
				removeThumbnail(existing.image);
			}
			image = uploaded;
		}

		if (form.get('refreshImage') && image === undefined) {
			try {
				const preview = await fetchPreview(existing.url);
				const refreshed = await cacheThumbnail(preview.imageUrl);
				if (refreshed) {
					if (existing.image && !imagePathInUse(existing.image, id)) {
						removeThumbnail(existing.image);
					}
					image = refreshed;
				}
			} catch {
				// keep the current thumbnail when the page cannot be re-read
			}
		}

		updateBookmark(id, { title, tags, image });
		return { ok: true };
	},

	deleteBookmark: async ({ request }) => {
		const id = asId((await request.formData()).get('id'));
		if (!id) return fail(400, { error: 'Bookmark not found' });

		const existing = getBookmark(id);
		deleteBookmark(id);
		if (existing?.image && !imagePathInUse(existing.image, id)) {
			removeThumbnail(existing.image);
		}
		return { ok: true };
	},

	moveBookmark: async ({ request }) => {
		const form = await request.formData();
		const id = asId(form.get('id'));
		const listId = asId(form.get('listId'));
		if (!id || !listId) return fail(400, { error: 'Pick a destination list' });

		moveBookmark(id, listId);
		return { ok: true };
	},

	createList: async ({ request }) => {
		const name = String((await request.formData()).get('name') ?? '');
		try {
			createList(name);
			return { ok: true };
		} catch (error) {
			return fail(400, { error: message(error, 'Could not create the list') });
		}
	},

	renameList: async ({ request }) => {
		const form = await request.formData();
		const id = asId(form.get('id'));
		const name = String(form.get('name') ?? '');
		if (!id) return fail(400, { error: 'List not found' });

		try {
			renameList(id, name);
			return { ok: true };
		} catch (error) {
			return fail(400, { error: message(error, 'Could not rename the list') });
		}
	},

	deleteList: async ({ request }) => {
		const id = asId((await request.formData()).get('id'));
		if (!id) return fail(400, { error: 'List not found' });

		try {
			deleteList(id);
			return { ok: true };
		} catch (error) {
			return fail(400, { error: message(error, 'Could not delete the list') });
		}
	},

	mergeLists: async ({ request }) => {
		const form = await request.formData();
		const sourceId = asId(form.get('sourceId'));
		const targetId = asId(form.get('targetId'));
		if (!sourceId || !targetId) return fail(400, { error: 'Pick two lists' });

		try {
			mergeLists(sourceId, targetId);
			return { ok: true };
		} catch (error) {
			return fail(400, { error: message(error, 'Could not merge the lists') });
		}
	},

	logout: async ({ cookies }) => {
		destroySession(cookies.get(SESSION_COOKIE));
		cookies.delete(SESSION_COOKIE, { path: '/' });
		throw redirect(303, '/login');
	}
};

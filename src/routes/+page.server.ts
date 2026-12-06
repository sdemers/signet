import { fail, redirect } from '@sveltejs/kit';
import { parseTags } from '#lib/tags';
import {
	PAGE_SIZE,
	deleteBookmark,
	emptyArchive,
	getBookmark,
	insertBookmark,
	moveBookmark,
	searchBookmarks,
	updateBookmark,
	urlKeyExists
} from '#lib/server/bookmarks';
import { fetchThumbnail, prepareThumbnail, type Thumbnail } from '#lib/server/image';
import {
	allLists,
	archiveListId,
	createList,
	defaultListId,
	deleteList,
	ensureArchiveList,
	mergeLists,
	renameList
} from '#lib/server/lists';
import { fetchPreview } from '#lib/server/preview';
import { tagsByList } from '#lib/server/tags';
import { SESSION_COOKIE, destroySession } from '#lib/server/session';
import { UrlError, normalizeUrl } from '#lib/server/url';
import type { Actions, PageServerLoad } from './$types';

// The page grows by PAGE_SIZE on scroll, and every request re-reads the whole
// visible window, so this bounds the worst-case payload.
const MAX_SHOW = 5000;

export const load: PageServerLoad = ({ url }) => {
	const lists = allLists();
	const fallbackListId = defaultListId();

	const requestedList = Number(url.searchParams.get('list'));
	const listId = lists.some((list) => list.id === requestedList) ? requestedList : fallbackListId;

	const q = (url.searchParams.get('q') ?? '').trim().slice(0, 120);
	const tag = (url.searchParams.get('tag') ?? '').trim().toLowerCase().slice(0, 32);
	const show = Math.min(
		MAX_SHOW,
		Math.max(PAGE_SIZE, Number(url.searchParams.get('show')) || PAGE_SIZE)
	);

	const { bookmarks, total } = searchBookmarks({ listId, q, tag, page: 1, perPage: show });
	const tagsByListValue = tagsByList();
	// Set by actions that redirect back here with a one-off message.
	const notice = (url.searchParams.get('notice') ?? '').trim().slice(0, 200);

	return {
		lists,
		listId,
		defaultListId: fallbackListId,
		archiveListId: archiveListId(),
		q,
		tag,
		show,
		bookmarks,
		total,
		notice,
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

/**
 * After an action SvelteKit navigates to the action URL, which drops the page's
 * query string (the current list, search, tag). Redirect back instead.
 */
function backTo(form: FormData): string {
	const raw = String(form.get('redirectTo') ?? '');
	return raw.startsWith('/') && !raw.startsWith('//') ? raw : '/';
}

/** Carries a one-off message through the redirect, since the action result is lost. */
function withNotice(target: string, notice: string): string {
	const [path, search = ''] = target.split('?');
	const params = new URLSearchParams(search);
	params.set('notice', notice.slice(0, 200));
	return `${path}?${params}`;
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
		let image: Thumbnail | null = null;
		let notice = '';

		// A picture the user uploaded or pasted wins over the scraped one.
		const upload = form.get('image');
		if (upload instanceof File && upload.size > 0) {
			image = await prepareThumbnail(Buffer.from(await upload.arrayBuffer()));
			if (!image) {
				notice = 'That image was skipped: pick a picture under 5 MB.';
			}
		}

		try {
			const preview = await fetchPreview(normalized.url);
			description = preview.description.slice(0, 500);
			if (!title) title = preview.title;
			image ??= await fetchThumbnail(preview.imageUrl);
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

		const target = backTo(form);
		throw redirect(303, notice ? withNotice(target, notice) : target);
	},

	updateBookmark: async ({ request }) => {
		const form = await request.formData();
		const id = asId(form.get('id'));
		if (!id) return fail(400, { error: 'Bookmark not found' });

		const existing = getBookmark(id);
		if (!existing) return fail(404, { error: 'Bookmark not found' });

		const title = String(form.get('title') ?? '').trim().slice(0, 300) || existing.title;
		const tags = parseTags(String(form.get('tags') ?? ''));
		let image: Thumbnail | null | undefined;

		const upload = form.get('image');
		if (upload instanceof File && upload.size > 0) {
			const prepared = await prepareThumbnail(Buffer.from(await upload.arrayBuffer()));
			if (!prepared) {
				return fail(400, { error: 'That image could not be used. Pick a picture under 5 MB.' });
			}
			image = prepared;
		}

		if (form.get('refreshImage') && image === undefined) {
			// An explicit refetch always replaces the current thumbnail, even when
			// the new one cannot be fetched: keeping the old image would hide the
			// failure. Discard first, then overwrite if the fetch succeeds.
			image = null;
			try {
				const preview = await fetchPreview(existing.url);
				image = await fetchThumbnail(preview.imageUrl);
			} catch {
				// No preview available; the current thumbnail stays discarded.
			}
		}

		updateBookmark(id, { title, tags, image });
		// Redirect back to the current list; returning data would make enhance
		// reload at ?/updateBookmark, which drops the list from the URL.
		throw redirect(303, backTo(form));
	},

	deleteBookmark: async ({ request }) => {
		const form = await request.formData();
		const id = asId(form.get('id'));
		if (!id) return fail(400, { error: 'Bookmark not found' });

		deleteBookmark(id);
		throw redirect(303, backTo(form));
	},

	moveBookmark: async ({ request }) => {
		const form = await request.formData();
		const id = asId(form.get('id'));
		const listId = asId(form.get('listId'));
		if (!id || !listId) return fail(400, { error: 'Pick a destination list' });

		moveBookmark(id, listId);
		throw redirect(303, backTo(form));
	},

	archiveBookmark: async ({ request }) => {
		const form = await request.formData();
		const id = asId(form.get('id'));
		if (!id) return fail(400, { error: 'Bookmark not found' });

		const existing = getBookmark(id);
		if (!existing) return fail(404, { error: 'Bookmark not found' });

		const archiveId = ensureArchiveList();
		if (existing.listId !== archiveId) moveBookmark(id, archiveId);

		throw redirect(303, backTo(form));
	},

	createList: async ({ request }) => {
		const form = await request.formData();
		const name = String(form.get('name') ?? '');
		try {
			createList(name);
		} catch (error) {
			return fail(400, { error: message(error, 'Could not create the list') });
		}
		throw redirect(303, backTo(form));
	},

	renameList: async ({ request }) => {
		const form = await request.formData();
		const id = asId(form.get('id'));
		const name = String(form.get('name') ?? '');
		if (!id) return fail(400, { error: 'List not found' });

		try {
			renameList(id, name);
		} catch (error) {
			return fail(400, { error: message(error, 'Could not rename the list') });
		}
		throw redirect(303, backTo(form));
	},

	deleteList: async ({ request }) => {
		const form = await request.formData();
		const id = asId(form.get('id'));
		if (!id) return fail(400, { error: 'List not found' });

		try {
			deleteList(id);
		} catch (error) {
			return fail(400, { error: message(error, 'Could not delete the list') });
		}
		throw redirect(303, backTo(form));
	},

	emptyArchive: async ({ request }) => {
		const form = await request.formData();

		let removed = 0;
		try {
			removed = emptyArchive();
		} catch (error) {
			return fail(400, { error: message(error, 'Could not empty the Archive') });
		}

		const notice =
			removed === 1 ? 'Deleted 1 archived bookmark' : `Deleted ${removed} archived bookmarks`;
		throw redirect(303, withNotice(backTo(form), notice));
	},

	mergeLists: async ({ request }) => {
		const form = await request.formData();
		const sourceId = asId(form.get('sourceId'));
		const targetId = asId(form.get('targetId'));
		if (!sourceId || !targetId) return fail(400, { error: 'Pick two lists' });

		try {
			mergeLists(sourceId, targetId);
		} catch (error) {
			return fail(400, { error: message(error, 'Could not merge the lists') });
		}
		throw redirect(303, backTo(form));
	},

	logout: async ({ cookies }) => {
		destroySession(cookies.get(SESSION_COOKIE));
		cookies.delete(SESSION_COOKIE, { path: '/' });
		throw redirect(303, '/login');
	}
};

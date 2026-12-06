/**
 * Brace.to export parsing.
 *
 * The export is a JSON array of `{ path, data }` rows mirroring a storage tree:
 *   links/<folder>/<linkId>.json              the bookmark itself
 *   tags/<tagId>/<bucket>/<a>/<b>/<ref>.json  one row per (tag, bookmark), empty data
 *   settings<...>.json                        holds listNameMap / tagNameMap
 *   sslts/, images/, pins/                    screenshots and artwork, ignored
 *
 * Tag rows carry no payload: the bookmark is identified by the first two
 * dash-separated parts of the row filename, which match the bookmark id.
 * Folders named Archive or Trash are never imported.
 */

export interface BraceBookmark {
	url: string;
	title: string;
	tags: string[];
}

export interface BraceList {
	name: string;
	bookmarks: BraceBookmark[];
}

interface Entry {
	path?: string;
	data?: unknown;
}

interface Settings {
	listNameMap?: { listName?: string; displayName?: string }[];
	tagNameMap?: { tagName?: string; displayName?: string }[];
}

interface LinkData {
	id?: string;
	url?: string;
	addedDT?: number;
	custom?: { title?: string } | null;
	extractedResult?: { title?: string } | null;
}

const SKIPPED_LISTS = new Set(['archive', 'trash']);

/** `<ts>-<a>-<b>-<ts>` → `<ts>-<a>`; tag rows share that prefix with their link. */
function linkPrefix(id: string): string {
	return id.split('-').slice(0, 2).join('-');
}

export function parseBraceExport(raw: string): BraceList[] {
	let parsed: unknown;
	try {
		parsed = JSON.parse(raw);
	} catch {
		throw new Error('That file is not valid JSON');
	}
	if (!Array.isArray(parsed)) throw new Error('That file is not a Brace.to export');

	const rows = parsed as Entry[];
	const settings = rows.find((row) => (row.path ?? '').startsWith('settings'))?.data as
		| Settings
		| undefined;

	const listNames = new Map<string, string>();
	for (const item of settings?.listNameMap ?? []) {
		if (item.listName) listNames.set(item.listName, item.displayName || item.listName);
	}

	const tagNames = new Map<string, string>();
	for (const item of settings?.tagNameMap ?? []) {
		if (item.tagName) tagNames.set(item.tagName, item.displayName || item.tagName);
	}

	interface Link {
		url: string;
		title: string;
		list: string;
		added: number;
	}

	const links = new Map<string, Link>();
	const byPrefix = new Map<string, string[]>();

	for (const row of rows) {
		const path = row.path ?? '';
		if (!path.startsWith('links/')) continue;

		const parts = path.split('/');
		if (parts.length < 3) continue;

		const listName = listNames.get(parts[1]) ?? parts[1];
		if (SKIPPED_LISTS.has(listName.toLowerCase())) continue;

		const data = (row.data ?? {}) as LinkData;
		if (!data.id || !data.url) continue;

		const title = (data.custom?.title ?? data.extractedResult?.title ?? '').trim() || data.url;
		links.set(data.id, { url: data.url, title, list: listName, added: data.addedDT ?? 0 });

		const prefix = linkPrefix(data.id);
		const bucket = byPrefix.get(prefix);
		if (bucket) bucket.push(data.id);
		else byPrefix.set(prefix, [data.id]);
	}

	const tagsByLink = new Map<string, string[]>();
	for (const row of rows) {
		const path = row.path ?? '';
		if (!path.startsWith('tags/')) continue;

		const parts = path.split('/');
		const tagName = tagNames.get(parts[1]);
		if (!tagName) continue;

		const stem = (parts[parts.length - 1] ?? '').replace(/\.json$/i, '');
		const linkId = byPrefix.get(linkPrefix(stem))?.[0];
		if (!linkId) continue;

		const tags = tagsByLink.get(linkId);
		if (!tags) tagsByLink.set(linkId, [tagName]);
		else if (!tags.includes(tagName)) tags.push(tagName);
	}

	const groups = new Map<string, (BraceBookmark & { added: number })[]>();
	for (const [id, link] of links) {
		const bookmark = {
			url: link.url,
			title: link.title,
			tags: tagsByLink.get(id) ?? [],
			added: link.added
		};
		const group = groups.get(link.list);
		if (group) group.push(bookmark);
		else groups.set(link.list, [bookmark]);
	}

	return [...groups]
		.sort(([a], [b]) => a.localeCompare(b))
		.map(([name, bookmarks]) => ({
			name,
			bookmarks: bookmarks
				.sort((a, b) => b.added - a.added)
				.map(({ url, title, tags }) => ({ url, title, tags }))
		}));
}

import type { Thumbnail } from './image';
import { prepareThumbnail } from './image';
import { db, getSetting, setSetting } from './db';
import { archiveListId } from './lists';
import { pruneTags, setBookmarkTags } from './tags';

export const PAGE_SIZE = 30;

export interface Bookmark {
	id: number;
	listId: number;
	url: string;
	title: string;
	description: string;
	domain: string;
	image: string | null;
	createdAt: number;
	tags: string[];
}

interface BookmarkRow {
	id: number;
	list_id: number;
	url: string;
	title: string;
	description: string | null;
	domain: string;
	image_hash: string | null;
	created_at: number;
}

export interface SearchInput {
	listId: number;
	q: string;
	tag: string;
	page: number;
	perPage?: number;
}

function escapeLike(value: string): string {
	return value.replace(/[\\%_]/g, (m) => `\\${m}`);
}

function attachTags(rows: BookmarkRow[]): Bookmark[] {
	if (rows.length === 0) return [];

	const placeholders = rows.map(() => '?').join(', ');
	const tagRows = db
		.prepare(
			`SELECT bt.bookmark_id, t.name
			 FROM bookmark_tags bt JOIN tags t ON t.id = bt.tag_id
			 WHERE bt.bookmark_id IN (${placeholders})
			 ORDER BY t.name COLLATE NOCASE`
		)
		.all(...rows.map((r) => r.id)) as { bookmark_id: number; name: string }[];

	const byBookmark = new Map<number, string[]>();
	for (const row of tagRows) {
		const list = byBookmark.get(row.bookmark_id) ?? [];
		list.push(row.name);
		byBookmark.set(row.bookmark_id, list);
	}

	return rows.map((row) => ({
		id: row.id,
		listId: row.list_id,
		url: row.url,
		title: row.title,
		description: row.description ?? '',
		domain: row.domain,
		image: row.image_hash ? `/thumbs/${row.id}?v=${row.image_hash}` : null,
		createdAt: row.created_at,
		tags: byBookmark.get(row.id) ?? []
	}));
}

/** Newest first, filtered by list, an optional tag and all whitespace-separated keywords. */
export function searchBookmarks(input: SearchInput): { bookmarks: Bookmark[]; total: number } {
	const perPage = input.perPage ?? PAGE_SIZE;
	const conditions = ['b.list_id = @listId'];
	const params: Record<string, string | number> = { listId: input.listId };

	if (input.tag) {
		conditions.push(
			`EXISTS (SELECT 1 FROM bookmark_tags bt JOIN tags t ON t.id = bt.tag_id
			         WHERE bt.bookmark_id = b.id AND t.name = @tag)`
		);
		params.tag = input.tag;
	}

	const words = input.q.split(/\s+/).filter(Boolean).slice(0, 6);
	words.forEach((word, index) => {
		const key = `word${index}`;
		conditions.push(
			`(b.title LIKE @${key} ESCAPE '\\' OR b.url LIKE @${key} ESCAPE '\\' OR IFNULL(b.description, '') LIKE @${key} ESCAPE '\\')`
		);
		params[key] = `%${escapeLike(word)}%`;
	});

	const where = conditions.join(' AND ');

	const total = (
		db.prepare(`SELECT COUNT(*) AS count FROM bookmarks b WHERE ${where}`).get(params) as {
			count: number;
		}
	).count;

	const rows = db
		.prepare(
			`SELECT b.id, b.list_id, b.url, b.title, b.description, b.domain, b.image_hash, b.created_at
			 FROM bookmarks b
			 WHERE ${where}
			 ORDER BY b.created_at DESC, b.id DESC
			 LIMIT @limit OFFSET @offset`
		)
		.all({ ...params, limit: perPage, offset: (input.page - 1) * perPage }) as BookmarkRow[];

	return { bookmarks: attachTags(rows), total };
}

export function getBookmark(id: number): Bookmark | undefined {
	const row = db
		.prepare(
			'SELECT id, list_id, url, title, description, domain, image_hash, created_at FROM bookmarks WHERE id = ?'
		)
		.get(id) as BookmarkRow | undefined;
	return row ? attachTags([row])[0] : undefined;
}

export function urlKeyExists(urlKey: string): boolean {
	return db.prepare('SELECT 1 FROM bookmarks WHERE url_key = ?').get(urlKey) !== undefined;
}

export interface NewBookmark {
	listId: number;
	url: string;
	urlKey: string;
	title: string;
	description: string;
	domain: string;
	image: Thumbnail | null;
	tags: string[];
}

export function insertBookmark(input: NewBookmark): number {
	const now = Date.now();

	return db.transaction(() => {
		const result = db
			.prepare(
				`INSERT INTO bookmarks (list_id, url, url_key, title, description, domain, image_data, image_mime, image_hash, created_at, updated_at)
				 VALUES (@listId, @url, @urlKey, @title, @description, @domain, @imageData, @imageMime, @imageHash, @now, @now)`
			)
			.run({
				listId: input.listId,
				url: input.url,
				urlKey: input.urlKey,
				title: input.title,
				description: input.description,
				domain: input.domain,
				imageData: input.image?.data ?? null,
				imageMime: input.image?.mime ?? null,
				imageHash: input.image?.hash ?? null,
				now
			});
		const id = Number(result.lastInsertRowid);
		setBookmarkTags(id, input.tags);
		return id;
	})();
}

/** Fills in a thumbnail that arrived after the row was created. */
export function setBookmarkImage(id: number, image: Thumbnail): void {
	db.prepare(
		'UPDATE bookmarks SET image_data = ?, image_mime = ?, image_hash = ? WHERE id = ?'
	).run(image.data, image.mime, image.hash, id);
}

export function updateBookmark(
	id: number,
	changes: { title: string; tags: string[]; image?: Thumbnail | null }
): void {
	db.transaction(() => {
		if (changes.image !== undefined) {
			db.prepare(
				'UPDATE bookmarks SET title = ?, image_data = ?, image_mime = ?, image_hash = ?, updated_at = ? WHERE id = ?'
			).run(
				changes.title,
				changes.image?.data ?? null,
				changes.image?.mime ?? null,
				changes.image?.hash ?? null,
				Date.now(),
				id
			);
		} else {
			db.prepare('UPDATE bookmarks SET title = ?, updated_at = ? WHERE id = ?').run(
				changes.title,
				Date.now(),
				id
			);
		}
		setBookmarkTags(id, changes.tags);
		pruneTags();
	})();
}

/** The stored thumbnail for one bookmark, ready to be streamed. */
export function getBookmarkImage(id: number): { data: string; mime: string } | undefined {
	const row = db
		.prepare('SELECT image_data, image_mime FROM bookmarks WHERE id = ?')
		.get(id) as { image_data: string | null; image_mime: string | null } | undefined;

	if (!row?.image_data || !row.image_mime) return undefined;
	return { data: row.image_data, mime: row.image_mime };
}

/**
 * One-shot: images stored before the resize/re-encode pipeline existed are
 * still whatever the page served (often a 2000 px PNG). Re-run them through
 * prepareThumbnail once, then remember it is done.
 */
export async function normalizeStoredThumbnails(): Promise<number> {
	if (getSetting('thumbnails_normalized') === '1') return 0;

	const rows = db
		.prepare('SELECT id, image_data FROM bookmarks WHERE image_data IS NOT NULL')
		.all() as { id: number; image_data: string }[];
	const update = db.prepare(
		'UPDATE bookmarks SET image_data = ?, image_mime = ?, image_hash = ? WHERE id = ?'
	);

	let changed = 0;
	for (const row of rows) {
		const prepared = await prepareThumbnail(Buffer.from(row.image_data, 'base64'));
		if (!prepared) continue;
		update.run(prepared.data, prepared.mime, prepared.hash, row.id);
		changed += 1;
	}

	setSetting('thumbnails_normalized', '1');
	// The old base64 blobs are dead pages now. VACUUM rewrites them away, and in
	// WAL mode the main file is only truncated by a checkpoint.
	db.exec('VACUUM');
	db.pragma('wal_checkpoint(TRUNCATE)');
	return changed;
}

export function deleteBookmark(id: number): void {
	db.transaction(() => {
		db.prepare('DELETE FROM bookmarks WHERE id = ?').run(id);
		pruneTags();
	})();
}

export function moveBookmark(id: number, listId: number): void {
	db.prepare('UPDATE bookmarks SET list_id = ?, updated_at = ? WHERE id = ?').run(
		listId,
		Date.now(),
		id
	);
}

/** How long an archived bookmark is kept before it is deleted for good. */
export const ARCHIVE_RETENTION_DAYS = 45;

/** Empties the Archive on demand. Returns how many bookmarks went. */
export function emptyArchive(): number {
	const archiveId = archiveListId();
	if (archiveId === null) return 0;

	const result = db.prepare('DELETE FROM bookmarks WHERE list_id = ?').run(archiveId);
	if (result.changes > 0) pruneTags();
	return result.changes;
}

/**
 * Permanently deletes bookmarks that have sat in the Archive untouched for longer
 * than the retention window. Returns how many were removed.
 */
export function purgeArchivedBookmarks(now = Date.now()): number {
	const archiveId = archiveListId();
	if (archiveId === null) return 0;

	const cutoff = now - ARCHIVE_RETENTION_DAYS * 24 * 60 * 60 * 1000;
	const result = db
		.prepare('DELETE FROM bookmarks WHERE list_id = ? AND updated_at < ?')
		.run(archiveId, cutoff);

	if (result.changes > 0) pruneTags();
	return result.changes;
}

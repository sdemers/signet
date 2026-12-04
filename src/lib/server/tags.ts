import { db } from './db';

export interface TagCount {
	name: string;
	count: number;
}

/**
 * Tags keyed by the list they are used in. A tag vocabulary belongs to a list,
 * so the editor only offers the tags that list already uses.
 */
export function tagsByList(): Record<number, TagCount[]> {
	const rows = db
		.prepare(
			`SELECT b.list_id, t.name, COUNT(bt.bookmark_id) AS count
			 FROM bookmark_tags bt
			 JOIN tags t ON t.id = bt.tag_id
			 JOIN bookmarks b ON b.id = bt.bookmark_id
			 GROUP BY b.list_id, t.id
			 ORDER BY count DESC, t.name COLLATE NOCASE`
		)
		.all() as { list_id: number; name: string; count: number }[];

	const byList: Record<number, TagCount[]> = {};
	for (const row of rows) {
		(byList[row.list_id] ??= []).push({ name: row.name, count: row.count });
	}
	return byList;
}

export function setBookmarkTags(bookmarkId: number, names: string[]): void {
	db.prepare('DELETE FROM bookmark_tags WHERE bookmark_id = ?').run(bookmarkId);

	const insertTag = db.prepare('INSERT OR IGNORE INTO tags (name) VALUES (?)');
	const findTag = db.prepare('SELECT id FROM tags WHERE name = ?');
	const link = db.prepare('INSERT OR IGNORE INTO bookmark_tags (bookmark_id, tag_id) VALUES (?, ?)');

	for (const name of names) {
		insertTag.run(name);
		const tag = findTag.get(name) as { id: number } | undefined;
		if (tag) link.run(bookmarkId, tag.id);
	}
}

/** Drops tags that no bookmark references any more. */
export function pruneTags(): void {
	db.prepare('DELETE FROM tags WHERE id NOT IN (SELECT tag_id FROM bookmark_tags)').run();
}

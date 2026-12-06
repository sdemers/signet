import { db } from './db';

export const DEFAULT_LIST_NAME = 'Default';
export const ARCHIVE_LIST_NAME = 'Archive';
const MAX_NAME_LENGTH = 40;

export interface List {
	id: number;
	name: string;
	count: number;
}

function cleanName(raw: string): string {
	const name = raw.trim().replace(/\s+/g, ' ');
	if (!name) throw new Error('List name cannot be empty');
	if (name.length > MAX_NAME_LENGTH) throw new Error(`List name cannot exceed ${MAX_NAME_LENGTH} characters`);
	return name;
}

export function allLists(): List[] {
	return db
		.prepare(
			`SELECT l.id, l.name, COUNT(b.id) AS count
			 FROM lists l
			 LEFT JOIN bookmarks b ON b.list_id = l.id
			 GROUP BY l.id
			 ORDER BY CASE l.name
			            WHEN @defaultName THEN 0
			            WHEN @archiveName THEN 2
			            ELSE 1
			          END,
			          l.name COLLATE NOCASE`
		)
		.all({ defaultName: DEFAULT_LIST_NAME, archiveName: ARCHIVE_LIST_NAME }) as List[];
}

export function getList(id: number): List | undefined {
	return db
		.prepare(
			`SELECT l.id, l.name, COUNT(b.id) AS count
			 FROM lists l LEFT JOIN bookmarks b ON b.list_id = l.id
			 WHERE l.id = ?
			 GROUP BY l.id`
		)
		.get(id) as List | undefined;
}

export function defaultListId(): number {
	const row = db.prepare('SELECT id FROM lists WHERE name = ?').get(DEFAULT_LIST_NAME) as
		| { id: number }
		| undefined;
	if (!row) throw new Error('Default list is missing');
	return row.id;
}

export function ensureDefaultList(): number {
	return ensureList(DEFAULT_LIST_NAME);
}

/** Created at startup so Archive is always a valid destination. */
export function ensureArchiveList(): number {
	return ensureList(ARCHIVE_LIST_NAME);
}

/** The Archive list's id, or null when it has not been created yet. */
export function archiveListId(): number | null {
	const row = db.prepare('SELECT id FROM lists WHERE name = ?').get(ARCHIVE_LIST_NAME) as
		| { id: number }
		| undefined;
	return row?.id ?? null;
}

function ensureList(name: string): number {
	const existing = db.prepare('SELECT id FROM lists WHERE name = ?').get(name) as
		| { id: number }
		| undefined;
	if (existing) return existing.id;

	const result = db
		.prepare('INSERT INTO lists (name, created_at) VALUES (?, ?)')
		.run(name, Date.now());
	return Number(result.lastInsertRowid);
}

export function createList(rawName: string): number {
	const name = cleanName(rawName);
	const exists = db.prepare('SELECT id FROM lists WHERE name = ?').get(name);
	if (exists) throw new Error(`A list named "${name}" already exists`);

	const result = db
		.prepare('INSERT INTO lists (name, created_at) VALUES (?, ?)')
		.run(name, Date.now());
	return Number(result.lastInsertRowid);
}

export function renameList(id: number, rawName: string): void {
	const name = cleanName(rawName);
	const list = getList(id);
	if (!list) throw new Error('List not found');
	if (list.name === DEFAULT_LIST_NAME) throw new Error('The Default list cannot be renamed');

	const clash = db.prepare('SELECT id FROM lists WHERE name = ? AND id != ?').get(name, id);
	if (clash) throw new Error(`A list named "${name}" already exists`);

	db.prepare('UPDATE lists SET name = ? WHERE id = ?').run(name, id);
}

/** Bookmarks are never destroyed with their list — they fall back to Default. */
export function deleteList(id: number): void {
	const list = getList(id);
	if (!list) throw new Error('List not found');
	if (list.name === DEFAULT_LIST_NAME) throw new Error('The Default list cannot be deleted');

	const target = defaultListId();
	db.transaction(() => {
		db.prepare('UPDATE bookmarks SET list_id = ? WHERE list_id = ?').run(target, id);
		db.prepare('DELETE FROM lists WHERE id = ?').run(id);
	})();
}

export function mergeLists(sourceId: number, targetId: number): void {
	if (sourceId === targetId) throw new Error('Pick two different lists');
	const source = getList(sourceId);
	const target = getList(targetId);
	if (!source || !target) throw new Error('List not found');
	if (source.name === DEFAULT_LIST_NAME) throw new Error('The Default list cannot be merged away');

	db.transaction(() => {
		db.prepare('UPDATE bookmarks SET list_id = ? WHERE list_id = ?').run(targetId, sourceId);
		db.prepare('DELETE FROM lists WHERE id = ?').run(sourceId);
	})();
}

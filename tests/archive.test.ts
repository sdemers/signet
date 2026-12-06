import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const DAY = 24 * 60 * 60 * 1000;
let dir: string;
let db: import('better-sqlite3').Database;
let purgeArchivedBookmarks: (now?: number) => number;
let retentionDays: number;

function insertBookmark(urlKey: string, listId: number, updatedAt: number): void {
	db.prepare(
		`INSERT INTO bookmarks (list_id, url, url_key, title, description, domain, created_at, updated_at)
		 VALUES (?, ?, ?, ?, '', ?, ?, ?)`
	).run(listId, urlKey, urlKey, urlKey, 'test.local', updatedAt, updatedAt);
}

beforeAll(async () => {
	dir = mkdtempSync(join(tmpdir(), 'signet-archive-'));
	process.env.DATA_DIR = dir;

	const { db: database } = await import('../src/lib/server/db');
	const bookmarks = await import('../src/lib/server/bookmarks');
	db = database;
	purgeArchivedBookmarks = bookmarks.purgeArchivedBookmarks;
	retentionDays = bookmarks.ARCHIVE_RETENTION_DAYS;

	const now = Date.now();
	db.prepare('INSERT INTO lists (name, created_at) VALUES (?, ?)').run('Archive', now);
	db.prepare('INSERT INTO lists (name, created_at) VALUES (?, ?)').run('Default', now);
});

afterAll(() => {
	db?.close();
	rmSync(dir, { recursive: true, force: true });
});

describe('purgeArchivedBookmarks', () => {
	it('deletes archived bookmarks untouched for longer than the retention window', () => {
		const now = Date.now();
		const archiveId = (db.prepare('SELECT id FROM lists WHERE name = ?').get('Archive') as { id: number }).id;
		const defaultId = (db.prepare('SELECT id FROM lists WHERE name = ?').get('Default') as { id: number }).id;
		const stale = retentionDays * DAY + DAY;

		insertBookmark('https://old.archive', archiveId, now - stale);
		insertBookmark('https://fresh.archive', archiveId, now - DAY);
		// Same age as the stale one, but not archived, so it must survive.
		insertBookmark('https://old.default', defaultId, now - stale);

		const removed = purgeArchivedBookmarks(now);
		expect(removed).toBe(1);

		const left = (db.prepare('SELECT url_key FROM bookmarks ORDER BY url_key').all() as {
			url_key: string;
		}[]).map((row) => row.url_key);
		expect(left).toContain('https://fresh.archive');
		expect(left).toContain('https://old.default');
		expect(left).not.toContain('https://old.archive');
	});
});

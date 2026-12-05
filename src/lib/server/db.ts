import Database from 'better-sqlite3';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';
import schema from './schema.sql?raw';

const dataDir = resolve(process.env.DATA_DIR ?? 'data');
// Only the legacy-file migration reads this; new thumbnails live in the database.
const thumbsDir = join(dataDir, 'thumbs');

const MIME_BY_EXTENSION: Record<string, string> = {
	jpg: 'image/jpeg',
	png: 'image/png',
	webp: 'image/webp',
	gif: 'image/gif',
	avif: 'image/avif'
};

mkdirSync(dataDir, { recursive: true });

export const db = new Database(join(dataDir, 'marks.db'));

db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');
db.exec(schema);
migrate();

/**
 * Older databases kept thumbnails as files in data/thumbs and stored the
 * filename in `image_path`. Move those bytes into the row as base64, then drop
 * the column.
 */
function migrate(): void {
	const columns = new Set(
		(db.prepare('PRAGMA table_info(bookmarks)').all() as { name: string }[]).map((column) => column.name)
	);

	if (!columns.has('image_path')) return;

	if (!columns.has('image_data')) db.exec('ALTER TABLE bookmarks ADD COLUMN image_data TEXT');
	if (!columns.has('image_mime')) db.exec('ALTER TABLE bookmarks ADD COLUMN image_mime TEXT');
	if (!columns.has('image_hash')) db.exec('ALTER TABLE bookmarks ADD COLUMN image_hash TEXT');

	const rows = db
		.prepare('SELECT id, image_path FROM bookmarks WHERE image_path IS NOT NULL')
		.all() as { id: number; image_path: string }[];
	const update = db.prepare(
		'UPDATE bookmarks SET image_data = ?, image_mime = ?, image_hash = ? WHERE id = ?'
	);

	for (const row of rows) {
		const file = join(thumbsDir, row.image_path);
		if (!existsSync(file)) continue;

		const bytes = readFileSync(file);
		const mime = MIME_BY_EXTENSION[row.image_path.split('.').pop() ?? ''] ?? 'application/octet-stream';
		update.run(
			bytes.toString('base64'),
			mime,
			createHash('sha256').update(bytes).digest('hex').slice(0, 16),
			row.id
		);
		rmSync(file, { force: true });
	}

	db.exec('ALTER TABLE bookmarks DROP COLUMN image_path');
}

export function getSetting(key: string): string | null {
	const row = db.prepare('SELECT value FROM settings WHERE key = ?').get(key) as
		| { value: string }
		| undefined;
	return row?.value ?? null;
}

export function setSetting(key: string, value: string): void {
	db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value').run(
		key,
		value
	);
}

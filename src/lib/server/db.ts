import Database from 'better-sqlite3';
import { mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import schema from './schema.sql?raw';

const dataDir = resolve(process.env.DATA_DIR ?? 'data');
export const thumbsDir = join(dataDir, 'thumbs');

mkdirSync(thumbsDir, { recursive: true });

export const db = new Database(join(dataDir, 'marks.db'));

db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');
db.exec(schema);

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

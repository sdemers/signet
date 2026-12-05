#!/usr/bin/env node
// Clears thumbnails that are placeholders so the card falls back to its gradient tile instead of
// stretching a smudge. Only affects rows already stored — new fetches are
// already guarded in src/lib/server/image.ts.
//
// Dry run (default) prints what it would clear:
//   node scripts/clear-placeholders.mjs
// Apply:
//   node scripts/clear-placeholders.mjs --apply
//
// Reads DATA_DIR like the app (defaults to ./data).

import { join, resolve } from 'node:path';
import Database from 'better-sqlite3';
import sharp from 'sharp';

const MIN_SIDE = 200;
const apply = process.argv.includes('--apply');
const dataDir = resolve(process.env.DATA_DIR ?? 'data');
const file = join(dataDir, 'marks.db');

const db = new Database(file, { readonly: !apply });
const rows = db
	.prepare('SELECT id, domain, image_data FROM bookmarks WHERE image_data IS NOT NULL ORDER BY id')
	.all();

const clear = db.prepare(
	'UPDATE bookmarks SET image_data = NULL, image_mime = NULL, image_hash = NULL, updated_at = ? WHERE id = ?'
);

let found = 0;
for (const row of rows) {
	let width = 0;
	let height = 0;
	try {
		({ width, height } = await sharp(Buffer.from(row.image_data, 'base64')).metadata());
	} catch {
		// Undecodable bytes are useless too, so treat them as placeholders.
	}

	if (Math.max(width ?? 0, height ?? 0) >= MIN_SIDE) continue;
	found += 1;
	console.log(`#${row.id}\t${row.domain}\t${width ?? '?'}x${height ?? '?'}\t${apply ? 'cleared' : 'would clear'}`);
	if (apply) clear.run(Date.now(), row.id);
}

console.log(
	`\n${found} placeholder thumbnail(s) ${apply ? 'cleared' : 'found'} in ${file}` +
	(found && !apply ? '\nre-run with --apply to clear them' : '')
);
db.close();

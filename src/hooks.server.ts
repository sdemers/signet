import { redirect } from '@sveltejs/kit';
import type { Handle, ServerInit } from '@sveltejs/kit/hooks';
import { normalizeStoredThumbnails, purgeArchivedBookmarks } from '#lib/server/bookmarks';
import { ensureArchiveList } from '#lib/server/lists';
import { passphraseConfigured, SESSION_COOKIE, sessionIsValid } from '#lib/server/session';

const PUBLIC_PATHS = new Set(['/login']);
const DAY_MS = 24 * 60 * 60 * 1000;

/** Runs once when the server boots — not during `vite build`. */
export const init: ServerInit = async () => {
	try {
		ensureArchiveList();
	} catch (error) {
		console.error('Could not ensure the Archive list:', error);
	}

	try {
		await normalizeStoredThumbnails();
	} catch (error) {
		// A failed re-encode must not stop the app from serving the originals.
		console.error('Thumbnail normalisation failed:', error);
	}

	// Archived bookmarks expire; sweep now and once a day after that so a
	// long-running process does not keep them forever.
	const purge = () => {
		try {
			const removed = purgeArchivedBookmarks();
			if (removed > 0) console.log(`Purged ${removed} archived bookmark(s) past retention`);
		} catch (error) {
			console.error('Archived bookmark purge failed:', error);
		}
	};
	purge();
	setInterval(purge, DAY_MS).unref();
};

export const handle: Handle = async ({ event, resolve }) => {
	const path = event.url.pathname;

	if (!passphraseConfigured()) {
		if (path !== '/setup') throw redirect(303, '/setup');
		return resolve(event);
	}

	if (path === '/setup') throw redirect(303, '/');

	const authed = sessionIsValid(event.cookies.get(SESSION_COOKIE));
	event.locals.authed = authed;

	if (!authed && !PUBLIC_PATHS.has(path)) throw redirect(303, '/login');
	if (authed && path === '/login') throw redirect(303, '/');

	return resolve(event);
};

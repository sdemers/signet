import { redirect } from '@sveltejs/kit';
import type { Handle } from '@sveltejs/kit/hooks';
import { passphraseConfigured, SESSION_COOKIE, sessionIsValid } from '#lib/server/session';

const PUBLIC_PATHS = new Set(['/login']);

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

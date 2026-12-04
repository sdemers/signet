import { fail, redirect, type RequestEvent } from '@sveltejs/kit';
import { verifyPassphrase } from '#lib/server/auth';
import { getSetting } from '#lib/server/db';
import { createSession, passphraseConfigured, setSessionCookie } from '#lib/server/session';
import type { Actions } from './$types';

const MAX_ATTEMPTS = 5;
const WINDOW_MS = 10 * 60 * 1000;
const attempts = new Map<string, { count: number; resetAt: number }>();

function clientKey(event: RequestEvent): string {
	try {
		return event.getClientAddress();
	} catch {
		return 'unknown';
	}
}

function isLocked(key: string): boolean {
	const entry = attempts.get(key);
	return !!entry && entry.resetAt > Date.now() && entry.count >= MAX_ATTEMPTS;
}

function recordFailure(key: string): void {
	const now = Date.now();
	const entry = attempts.get(key);
	if (!entry || entry.resetAt <= now) {
		attempts.set(key, { count: 1, resetAt: now + WINDOW_MS });
		return;
	}
	entry.count += 1;
}

export const load = () => {
	if (!passphraseConfigured()) throw redirect(303, '/setup');
	return {};
};

export const actions: Actions = {
	default: async (event) => {
		const key = clientKey(event);

		if (isLocked(key)) {
			return fail(429, { error: 'Too many attempts. Wait ten minutes.', words: '' });
		}

		const words = String((await event.request.formData()).get('words') ?? '').trim();
		const hash = getSetting('passphrase_hash');
		const salt = getSetting('passphrase_salt');

		if (!hash || !salt || !verifyPassphrase(words, hash, salt)) {
			recordFailure(key);
			return fail(401, { error: 'Those words do not match', words });
		}

		attempts.delete(key);

		const session = createSession();
		setSessionCookie(event.cookies, session.token, session.expiresAt, event.url.protocol === 'https:');

		throw redirect(303, '/');
	}
};

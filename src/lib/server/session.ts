import type { Cookies } from '@sveltejs/kit';
import { generateSessionToken, hashSessionToken } from './auth';
import { db, getSetting } from './db';

export const SESSION_COOKIE = 'sm_session';
const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;

export function passphraseConfigured(): boolean {
	return getSetting('passphrase_hash') !== null;
}

export function createSession(): { token: string; expiresAt: number } {
	const token = generateSessionToken();
	const now = Date.now();
	const expiresAt = now + SESSION_TTL_MS;

	db.prepare('INSERT INTO sessions (token_hash, created_at, expires_at) VALUES (?, ?, ?)').run(
		hashSessionToken(token),
		now,
		expiresAt
	);
	db.prepare('DELETE FROM sessions WHERE expires_at < ?').run(now);

	return { token, expiresAt };
}

export function sessionIsValid(token: string | undefined): boolean {
	if (!token) return false;
	const row = db.prepare('SELECT expires_at FROM sessions WHERE token_hash = ?').get(
		hashSessionToken(token)
	) as { expires_at: number } | undefined;

	if (!row) return false;
	if (row.expires_at < Date.now()) {
		destroySession(token);
		return false;
	}
	return true;
}

export function destroySession(token: string | undefined): void {
	if (!token) return;
	db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(hashSessionToken(token));
}

export function setSessionCookie(cookies: Cookies, token: string, expiresAt: number, secure: boolean): void {
	cookies.set(SESSION_COOKIE, token, {
		path: '/',
		httpOnly: true,
		sameSite: 'lax',
		secure,
		expires: new Date(expiresAt)
	});
}

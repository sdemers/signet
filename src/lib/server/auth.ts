import { createHash, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';

const KEY_LENGTH = 32;
const SALT_BYTES = 16;

/** Word phrases are compared case- and whitespace-insensitively. */
export function normalizePassphrase(input: string): string {
	return input.toLowerCase().replace(/\s+/g, ' ').trim();
}

export function wordCount(input: string): number {
	const normalized = normalizePassphrase(input);
	return normalized ? normalized.split(' ').length : 0;
}

export function hashPassphrase(
	passphrase: string,
	salt: string = randomBytes(SALT_BYTES).toString('hex')
): { hash: string; salt: string } {
	const hash = scryptSync(normalizePassphrase(passphrase), salt, KEY_LENGTH).toString('hex');
	return { hash, salt };
}

export function verifyPassphrase(passphrase: string, hash: string, salt: string): boolean {
	const expected = Buffer.from(hash, 'hex');
	if (expected.length === 0) return false;
	const actual = scryptSync(normalizePassphrase(passphrase), salt, expected.length);
	return timingSafeEqual(expected, actual);
}

export function generateSessionToken(): string {
	return randomBytes(32).toString('base64url');
}

export function hashSessionToken(token: string): string {
	return createHash('sha256').update(token).digest('hex');
}

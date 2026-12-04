import { describe, expect, it } from 'vitest';
import {
	generateSessionToken,
	hashPassphrase,
	hashSessionToken,
	normalizePassphrase,
	verifyPassphrase,
	wordCount
} from '../src/lib/server/auth';

describe('passphrase hashing', () => {
	it('stores a hash and salt, never the words', () => {
		const { hash, salt } = hashPassphrase('Correct Horse Battery Staple');
		expect(hash).not.toContain('correct');
		expect(hash).toMatch(/^[a-f0-9]{64}$/);
		expect(salt).toMatch(/^[a-f0-9]{32}$/);
	});

	it('verifies case- and whitespace-insensitively', () => {
		const { hash, salt } = hashPassphrase('Correct Horse Battery Staple');
		expect(verifyPassphrase('correct   horse battery staple', hash, salt)).toBe(true);
		expect(verifyPassphrase('correct horse battery staples', hash, salt)).toBe(false);
	});

	it('rejects a wrong salt and a malformed hash', () => {
		const { hash } = hashPassphrase('a b c d');
		expect(verifyPassphrase('a b c d', hash, 'deadbeef')).toBe(false);
		expect(verifyPassphrase('a b c d', '', 'deadbeef')).toBe(false);
	});
});

describe('normalizePassphrase', () => {
	it('collapses whitespace and lowercases', () => {
		expect(normalizePassphrase('  One   TWO \n three ')).toBe('one two three');
	});

	it('counts words', () => {
		expect(wordCount('  ')).toBe(0);
		expect(wordCount('one two three four')).toBe(4);
	});
});

describe('session tokens', () => {
	it('produces a random token and a stable sha256 hash', () => {
		const token = generateSessionToken();
		expect(token.length).toBeGreaterThan(30);
		expect(hashSessionToken(token)).toBe(hashSessionToken(token));
		expect(hashSessionToken(token)).not.toBe(hashSessionToken(generateSessionToken()));
	});
});

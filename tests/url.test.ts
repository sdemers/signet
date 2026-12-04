import { describe, expect, it } from 'vitest';
import {
	UrlError,
	assertPublicHost,
	isPrivateAddress,
	normalizeUrl
} from '../src/lib/server/url';

describe('normalizeUrl', () => {
	it('adds a scheme and strips fragments and credentials', () => {
		expect(normalizeUrl('example.com/post#top')).toEqual({
			url: 'https://example.com/post',
			urlKey: 'https://example.com/post',
			domain: 'example.com'
		});
		expect(normalizeUrl('https://user:pw@www.Example.com/a/#x').url).toBe(
			'https://www.example.com/a'
		);
	});

	it('keeps the query string and trims trailing slashes', () => {
		expect(normalizeUrl('http://example.com/a/?q=1').url).toBe('http://example.com/a?q=1');
	});

	it('rejects non-http schemes and nonsense', () => {
		expect(() => normalizeUrl('javascript:alert(1)')).toThrow(UrlError);
		expect(() => normalizeUrl('ftp://example.com/file')).toThrow(UrlError);
		expect(() => normalizeUrl('   ')).toThrow(UrlError);
	});
});

describe('isPrivateAddress', () => {
	it.each([
		'127.0.0.1',
		'10.1.2.3',
		'172.16.0.1',
		'172.31.255.255',
		'192.168.1.1',
		'169.254.169.254',
		'100.64.0.1',
		'0.0.0.0',
		'255.255.255.255',
		'::1',
		'::',
		'fd00::1',
		'fe80::1',
		'::ffff:127.0.0.1'
	])('blocks %s', (address) => {
		expect(isPrivateAddress(address)).toBe(true);
	});

	it.each(['8.8.8.8', '93.184.216.34', '2606:4700::1111', '::ffff:8.8.8.8'])(
		'allows public %s',
		(address) => {
			expect(isPrivateAddress(address)).toBe(false);
		}
	);
});

describe('assertPublicHost', () => {
	it.each(['localhost', 'app.localhost', 'printer.local', 'metadata.internal', 'intranet', '[::1]'])(
		'rejects %s',
		(host) => {
			expect(() => assertPublicHost(host)).toThrow(UrlError);
		}
	);

	it('accepts a normal public hostname', () => {
		expect(() => assertPublicHost('example.com')).not.toThrow();
	});
});

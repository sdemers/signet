import { lookup } from 'node:dns/promises';

export class UrlError extends Error {}

export interface NormalizedUrl {
	url: string;
	urlKey: string;
	domain: string;
}

const BLOCKED_SUFFIXES = ['.localhost', '.local', '.internal', '.home.arpa', '.lan'];

function parseIPv4(address: string): number[] | null {
	const parts = address.split('.');
	if (parts.length !== 4) return null;
	const octets = parts.map((p) => (/^\d{1,3}$/.test(p) ? Number(p) : NaN));
	return octets.every((o) => o >= 0 && o <= 255) ? octets : null;
}

/** Rejects addresses that cannot be reached from the public internet. */
export function isPrivateAddress(address: string): boolean {
	const v6 = address.toLowerCase();

	if (v6.includes(':')) {
		const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(v6);
		if (mapped) return isPrivateAddress(mapped[1]);
		if (v6 === '::' || v6 === '::1') return true;
		if (/^f[cd]/.test(v6)) return true;
		if (/^fe[89ab]/.test(v6)) return true;
		return false;
	}

	const v4 = parseIPv4(address);
	if (!v4) return true;
	const [a, b] = v4;
	return (
		a === 0 ||
		a === 10 ||
		a === 127 ||
		(a === 100 && b >= 64 && b <= 127) ||
		(a === 169 && b === 254) ||
		(a === 172 && b >= 16 && b <= 31) ||
		(a === 192 && b === 0) ||
		(a === 192 && b === 168) ||
		(a === 198 && (b === 18 || b === 19)) ||
		(a === 198 && b === 51 && v4[2] === 100) ||
		(a === 203 && b === 0 && v4[2] === 113) ||
		a >= 224
	);
}

export function normalizeUrl(raw: string): NormalizedUrl {
	let input = raw.trim();
	if (!input) throw new UrlError('Enter a URL');
	if (!/^[a-z][a-z0-9+.-]*:/i.test(input)) input = `https://${input}`;

	let parsed: URL;
	try {
		parsed = new URL(input);
	} catch {
		throw new UrlError('That does not look like a URL');
	}

	if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
		throw new UrlError('Only http and https URLs are supported');
	}

	parsed.hash = '';
	parsed.username = '';
	parsed.password = '';

	const path = parsed.pathname.replace(/\/+$/, '');
	const url = `${parsed.protocol}//${parsed.host}${path}${parsed.search}`;

	return {
		url,
		urlKey: url.toLowerCase(),
		domain: parsed.hostname.replace(/^www\./, '')
	};
}

/** Blocks obviously internal hostnames before any DNS lookup happens. */
export function assertPublicHost(hostname: string): void {
	const host = hostname.toLowerCase().replace(/^\[|\]$/g, '');

	if (!host) throw new UrlError('Enter a URL');
	if (host === 'localhost' || BLOCKED_SUFFIXES.some((s) => host.endsWith(s))) {
		throw new UrlError('That host is not reachable from the internet');
	}
	if (!host.includes('.') && !host.includes(':')) {
		throw new UrlError('That host is not reachable from the internet');
	}
	if (/^[\d.]+$/.test(host) && isPrivateAddress(host)) {
		throw new UrlError('That host is not reachable from the internet');
	}
	if (host.includes(':') && isPrivateAddress(host)) {
		throw new UrlError('That host is not reachable from the internet');
	}
}

/** Resolves a hostname and rejects it when any answer points inside the network. */
export async function assertPublicResolution(hostname: string): Promise<void> {
	assertPublicHost(hostname);
	const host = hostname.toLowerCase().replace(/^\[|\]$/g, '');

	let addresses: { address: string }[];
	try {
		addresses = await lookup(host, { all: true });
	} catch {
		throw new UrlError(`Could not resolve ${host}`);
	}

	if (addresses.length === 0) throw new UrlError(`Could not resolve ${host}`);
	if (addresses.some((a) => isPrivateAddress(a.address))) {
		throw new UrlError('That host is not reachable from the internet');
	}
}

const REDIRECT_CODES = new Set([301, 302, 303, 307, 308]);
const USER_AGENT =
	'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36';

/**
 * Some CDNs carry the transform in the path, and a b(...)
 * step means the site is handing out a blurred placeholder — usually to
 * datacenter IPs. The bytes are useless as a thumbnail.
 */
export function hasBlurStep(url: string): boolean {
	return /(^|[/,(])b\(/.test(url);
}

/**
 * Fetches a public URL, re-validating every redirect hop and capping the body size.
 * This is the only outbound fetch the app performs, so the SSRF checks live here.
 */
export async function safeFetch(
	url: string,
	options: { maxBytes?: number; accept?: string; timeoutMs?: number } = {}
): Promise<{ contentType: string; body: Uint8Array; finalUrl: string }> {
	const maxBytes = options.maxBytes ?? 2 * 1024 * 1024;
	const timeoutMs = options.timeoutMs ?? 8000;
	let current = url;

	for (let hop = 0; hop <= 3; hop++) {
		const parsed = new URL(current);
		if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
			throw new UrlError('Only http and https URLs are supported');
		}
		await assertPublicResolution(parsed.hostname);

		let response: Response;
		try {
			response = await fetch(current, {
				redirect: 'manual',
				signal: AbortSignal.timeout(timeoutMs),
				headers: {
					'user-agent': USER_AGENT,
					accept: options.accept ?? 'text/html,application/xhtml+xml',
					'accept-language': 'en'
				}
			});
		} catch {
			throw new UrlError('Could not reach that page');
		}

		if (REDIRECT_CODES.has(response.status)) {
			const location = response.headers.get('location');
			if (!location) throw new UrlError('That page returned an empty redirect');
			current = new URL(location, current).toString();
			continue;
		}

		if (!response.ok) throw new UrlError(`That page returned HTTP ${response.status}`);

		const body = await readCapped(response, maxBytes);
		return {
			contentType: (response.headers.get('content-type') ?? '').toLowerCase(),
			body,
			finalUrl: current
		};
	}

	throw new UrlError('Too many redirects');
}

async function readCapped(response: Response, maxBytes: number): Promise<Uint8Array> {
	const reader = response.body?.getReader();
	if (!reader) return new Uint8Array();

	const chunks: Uint8Array[] = [];
	let total = 0;

	for (;;) {
		const { done, value } = await reader.read();
		if (done) break;
		total += value.length;
		if (total > maxBytes) {
			await reader.cancel();
			throw new UrlError('That page is too large to preview');
		}
		chunks.push(value);
	}

	const body = new Uint8Array(total);
	let offset = 0;
	for (const chunk of chunks) {
		body.set(chunk, offset);
		offset += chunk.length;
	}
	return body;
}

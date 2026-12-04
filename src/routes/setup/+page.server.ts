import { fail, redirect } from '@sveltejs/kit';
import { hashPassphrase, wordCount } from '#lib/server/auth';
import { setSetting } from '#lib/server/db';
import { ensureDefaultList } from '#lib/server/lists';
import { createSession, passphraseConfigured, setSessionCookie } from '#lib/server/session';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = () => {
	if (passphraseConfigured()) throw redirect(303, '/');
	return {};
};

export const actions: Actions = {
	default: async ({ request, cookies, url }) => {
		if (passphraseConfigured()) throw redirect(303, '/');

		const words = String((await request.formData()).get('words') ?? '').trim();

		if (wordCount(words) < 4) {
			return fail(400, { error: 'Use at least four words', words });
		}

		const { hash, salt } = hashPassphrase(words);
		setSetting('passphrase_hash', hash);
		setSetting('passphrase_salt', salt);
		setSetting('passphrase_set_at', String(Date.now()));

		ensureDefaultList();

		const session = createSession();
		setSessionCookie(cookies, session.token, session.expiresAt, url.protocol === 'https:');

		throw redirect(303, '/');
	}
};

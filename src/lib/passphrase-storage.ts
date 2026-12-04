/**
 * The passphrase kept in this browser so a lost session restores itself.
 *
 * It is the login secret in cleartext, readable by any script on the origin:
 * that is the trade-off the app asks for, and why logging out forgets it.
 */
export const PASSPHRASE_KEY = 'sm_passphrase';

export function rememberPassphrase(words: string): void {
	try {
		localStorage.setItem(PASSPHRASE_KEY, words);
	} catch {
		// private mode or storage disabled: the session cookie still works
	}
}

export function forgetPassphrase(): void {
	try {
		localStorage.removeItem(PASSPHRASE_KEY);
	} catch {
		// nothing to forget
	}
}

export function rememberedPassphrase(): string | null {
	try {
		return localStorage.getItem(PASSPHRASE_KEY);
	} catch {
		return null;
	}
}

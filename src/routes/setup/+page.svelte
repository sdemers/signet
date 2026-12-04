<script lang="ts">
	import { enhance } from '$app/forms';
	import { untrack } from 'svelte';
	import { rememberPassphrase } from '#lib/passphrase-storage';

	let { form } = $props();

	let words = $state(untrack(() => (typeof form?.words === 'string' ? form.words : '')));

	const inputClass =
		'mt-1 w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 placeholder:text-zinc-400 focus:border-indigo-500 focus:outline-none';
</script>

<div class="flex min-h-screen items-center justify-center p-6">
	<form
		method="POST"
		use:enhance={() => {
			return async ({ result, update }) => {
				// Keep the words here too, so the first revisit unlocks itself.
				if (result.type === 'redirect' || result.type === 'success') rememberPassphrase(words);
				await update();
			};
		}}
		class="w-full max-w-md space-y-4 rounded-2xl border border-zinc-200 bg-white p-6"
	>
		<div class="flex items-center gap-2">
			<img src="/favicon.svg" alt="" class="h-7 w-7" />
			<h1 class="text-sm font-semibold tracking-tight">svelte-marks</h1>
		</div>

		<div>
			<h2 class="text-lg font-semibold">Choose your words</h2>
			<p class="mt-1 text-xs text-zinc-500">
				Four or more words separated by spaces. Only a hash is stored — there is no recovery, so
				write them down.
			</p>
		</div>

		<div>
			<label class="text-xs font-medium text-zinc-500" for="words">Passphrase</label>
			<textarea
				id="words"
				name="words"
				rows="3"
				required
				autocomplete="off"
				placeholder="correct horse battery staple"
				bind:value={words}
				class={inputClass}
			></textarea>
		</div>

		{#if form?.error}
			<p class="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">{form.error}</p>
		{/if}

		<button class="w-full rounded-lg bg-indigo-600 px-3 py-2 text-sm font-medium text-white hover:bg-indigo-500">
			Save and continue
		</button>
	</form>
</div>

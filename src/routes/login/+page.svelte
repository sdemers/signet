<script lang="ts">
	import { enhance } from '$app/forms';
	import { onMount, tick, untrack } from 'svelte';
	import {
		forgetPassphrase,
		rememberPassphrase,
		rememberedPassphrase
	} from '#lib/passphrase-storage';

	let { form } = $props();

	let words = $state(untrack(() => (typeof form?.words === 'string' ? form.words : '')));
	let formElement = $state<HTMLFormElement>();

	onMount(async () => {
		const saved = rememberedPassphrase();
		if (!saved) return;
		if (form?.error) {
			// A stored phrase that just failed would loop straight into the lockout.
			forgetPassphrase();
			return;
		}
		words = saved;
		// tick: the textarea must hold the words before the form is submitted.
		await tick();
		formElement?.requestSubmit();
	});

	const inputClass =
		'mt-1 w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 placeholder:text-zinc-400 focus:border-indigo-500 focus:outline-none';
</script>

<div class="flex min-h-screen items-center justify-center p-6">
	<form
		bind:this={formElement}
		method="POST"
		use:enhance={() => {
			return async ({ result, update }) => {
				if (result.type === 'failure') forgetPassphrase();
				else rememberPassphrase(words);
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
			<h2 class="text-lg font-semibold">Say the words</h2>
			<p class="mt-1 text-xs text-zinc-500">Enter the passphrase you chose during setup.</p>
		</div>

		<div>
			<label class="text-xs font-medium text-zinc-500" for="words">Passphrase</label>
			<textarea
				id="words"
				name="words"
				rows="3"
				required
				autocomplete="off"
				bind:value={words}
				class={inputClass}
			></textarea>
		</div>

		{#if form?.error}
			<p class="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">{form.error}</p>
		{/if}

		<button class="w-full rounded-lg bg-indigo-600 px-3 py-2 text-sm font-medium text-white hover:bg-indigo-500">
			Unlock
		</button>

		<p class="text-[11px] text-zinc-400">
			The words are kept in this browser so an expired session unlocks itself. Log out to forget
			them.
		</p>
	</form>
</div>

<script lang="ts">
	import { enhance } from '$app/forms';
	import { page } from '$app/state';
	import { tick, untrack } from 'svelte';
	import type { List } from '#lib/server/lists';
	import type { TagCount } from '#lib/server/tags';
	import Modal from './Modal.svelte';
	import PreviewImagePicker from './PreviewImagePicker.svelte';
	import TagEditor from './TagEditor.svelte';

	let {
		open = $bindable(false),
		lists,
		listId,
		tagsByList,
		error = ''
	}: {
		open?: boolean;
		lists: List[];
		listId: number;
		tagsByList: Record<number, TagCount[]>;
		error?: string;
	} = $props();

	let formElement = $state<HTMLFormElement>();
	let urlInput = $state<HTMLInputElement>();
	let selectedListId = $state(untrack(() => listId));
	let busy = $state(false);
	// Chips and the pasted preview live in component state, so a successful add
	// remounts them instead of leaving the previous bookmark's tags behind.
	let formVersion = $state(0);

	// The tag vocabulary follows the list chosen in this dialog.
	const available = $derived(tagsByList[selectedListId] ?? []);

	$effect(() => {
		if (!open) return;
		selectedListId = listId;
		// tick: the dialog is only shown after Modal's own effect runs.
		tick().then(() => urlInput?.focus());
	});

	const inputClass =
		'mt-1 w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 placeholder:text-zinc-400 focus:border-indigo-500 focus:outline-none';
</script>

<Modal bind:open title="Add bookmark">
	<form
		bind:this={formElement}
		method="POST"
		action="?/addBookmark"
		enctype="multipart/form-data"
		use:enhance={() => {
			busy = true;
			return async ({ result, update }) => {
				busy = false;
				if (result.type === 'success' || result.type === 'redirect') {
					formElement?.reset();
					formVersion += 1;
					open = false;
				}
				await update();
			};
		}}
		class="space-y-3"
	>
		<input type="hidden" name="redirectTo" value="{page.url.pathname}{page.url.search}" />
		<div>
			<label class="text-xs font-medium text-zinc-500" for="add-url">URL</label>
			<input
				bind:this={urlInput}
				id="add-url"
				name="url"
				type="text"
				required
				autocomplete="off"
				placeholder="https://example.com/article"
				class={inputClass}
			/>
		</div>

		<div>
			<label class="text-xs font-medium text-zinc-500" for="add-title">Title (optional)</label>
			<input id="add-title" name="title" placeholder="Taken from the page" class={inputClass} />
		</div>

		<div>
			<label class="text-xs font-medium text-zinc-500" for="add-list">List</label>
			<select id="add-list" name="listId" bind:value={selectedListId} class={inputClass}>
				{#each lists as list (list.id)}
					<option value={list.id}>{list.name}</option>
				{/each}
			</select>
		</div>

		{#key formVersion}
			<TagEditor available={available} />
			<PreviewImagePicker />
		{/key}

		{#if error}
			<p class="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">{error}</p>
		{/if}

		<button
			disabled={busy}
			class="w-full rounded-lg bg-indigo-600 px-3 py-2 text-sm font-medium text-white hover:bg-indigo-500 disabled:opacity-60"
		>
			{busy ? 'Fetching preview…' : 'Add bookmark'}
		</button>
	</form>
</Modal>

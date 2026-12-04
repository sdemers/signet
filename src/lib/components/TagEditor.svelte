<script lang="ts">
	import { untrack } from 'svelte';
	import type { TagCount } from '#lib/server/tags';
	import { parseTags } from '#lib/tags';

	let {
		value = [],
		available = [],
		label = 'Tags',
		placeholder = 'Add a tag…'
	}: {
		value?: string[];
		available?: TagCount[];
		label?: string;
		placeholder?: string;
	} = $props();

	let selected = $state<string[]>(untrack(() => value));
	let draft = $state('');

	const unused = $derived(available.filter((tag) => !selected.includes(tag.name)));

	function add(raw: string): void {
		// Same normalisation as the server, so a chip never becomes a second tag.
		for (const tag of parseTags(raw)) {
			if (selected.length >= 12) return;
			if (!selected.includes(tag)) selected = [...selected, tag];
		}
	}

	function remove(tag: string): void {
		selected = selected.filter((current) => current !== tag);
	}
</script>

<div>
	<span class="text-xs font-medium text-zinc-500">{label}</span>

	{#if selected.length}
		<ul class="mt-1 flex flex-wrap gap-1">
			{#each selected as tag (tag)}
				<li class="flex items-center gap-1 rounded-full bg-indigo-50 py-0.5 pl-2 pr-1 text-xs text-indigo-700">
					{tag}
					<button
						type="button"
						onclick={() => remove(tag)}
						aria-label="Remove {tag}"
						class="rounded-full px-1 leading-none text-indigo-500 hover:bg-indigo-200 hover:text-indigo-900"
					>
						×
					</button>
				</li>
			{/each}
		</ul>
	{/if}

	<input
		value={draft}
		{placeholder}
		autocomplete="off"
		oninput={(event) => (draft = event.currentTarget.value)}
		onkeydown={(event) => {
			if (event.key === 'Enter' || event.key === ',') {
				event.preventDefault();
				add(draft);
				draft = '';
			} else if (event.key === 'Backspace' && !draft && selected.length) {
				selected = selected.slice(0, -1);
			}
		}}
		class="mt-1 w-full rounded-lg border border-zinc-300 bg-white px-2 py-1.5 text-sm text-zinc-900 placeholder:text-zinc-400 focus:border-indigo-500 focus:outline-none"
	/>

	{#if unused.length}
		<div class="mt-1.5 flex flex-wrap gap-1">
			{#each unused as tag (tag.name)}
				<button
					type="button"
					onclick={() => add(tag.name)}
					class="rounded-full bg-zinc-100 px-2 py-0.5 text-[11px] text-zinc-600 hover:bg-zinc-200 hover:text-zinc-900"
				>
					+ {tag.name}
				</button>
			{/each}
		</div>
	{/if}

	<input type="hidden" name="tags" value={selected.join(',')} />
</div>

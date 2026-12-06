<script lang="ts">
	import { enhance, type ActionResult } from '$app/forms';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import type { Bookmark } from '#lib/server/bookmarks';
	import type { List } from '#lib/server/lists';
	import type { TagCount } from '#lib/server/tags';
	import FallbackThumb from './FallbackThumb.svelte';
	import PreviewImagePicker from './PreviewImagePicker.svelte';
	import TagEditor from './TagEditor.svelte';

	let {
		bookmark,
		lists,
		listId,
		tagsByList
	}: {
		bookmark: Bookmark;
		lists: List[];
		listId: number;
		tagsByList: Record<number, TagCount[]>;
	} = $props();

	let imageFailed = $state(false);
	let editOpen = $state(false);
	let menuOpen = $state(false);
	// Bumped after a save so the picker drops its preview and chosen file.
	let pickerGeneration = $state(0);
	const created = $derived(new Date(bookmark.createdAt).toLocaleDateString());
	const available = $derived(tagsByList[bookmark.listId] ?? []);

	/**
	 * These actions redirect back to the page we are already on, so the follow-up
	 * is a refresh. The default navigation scrolls to the top, which throws the
	 * reader out of a long list after every edit.
	 */
	async function settle(result: ActionResult, update: () => Promise<void>): Promise<void> {
		if (result.type === 'redirect') {
			await goto(result.location, { reset: false, replace: true, refreshAll: true });
			return;
		}
		await update();
	}

	// Close the menu when clicking anywhere outside it.
	let menuElement = $state<HTMLElement>();

	$effect(() => {
		if (!menuOpen) return;
		const close = (event: MouseEvent) => {
			const target = event.target;
			if (menuElement && target instanceof Node && menuElement.contains(target)) return;
			menuOpen = false;
		};
		document.addEventListener('click', close);
		return () => document.removeEventListener('click', close);
	});

	const menuItemClass =
		'block w-full rounded px-2 py-1.5 text-left text-xs text-zinc-700 hover:bg-zinc-100';

	const inputClass =
		'mt-1 w-full rounded-lg border border-zinc-300 bg-white px-2 py-1.5 text-sm text-zinc-900 focus:border-indigo-500 focus:outline-none';
</script>

<article
	class="group flex flex-col rounded-xl border border-zinc-200 bg-white transition hover:border-zinc-300"
>
	<a
		href={bookmark.url}
		target="_blank"
		rel="noopener noreferrer"
		aria-hidden="true"
		tabindex="-1"
		class="block aspect-16/10 overflow-hidden rounded-t-xl bg-zinc-100"
	>
		{#if bookmark.image && !imageFailed}
			<img
				src={bookmark.image}
				alt=""
				loading="lazy"
				class="h-full w-full object-cover transition duration-300 group-hover:scale-[1.03]"
				onerror={() => (imageFailed = true)}
			/>
		{:else}
			<FallbackThumb domain={bookmark.domain} />
		{/if}
	</a>

	<div class="flex flex-1 flex-col gap-2 p-3">
		<a
			href={bookmark.url}
			target="_blank"
			rel="noopener noreferrer"
			class="line-clamp-2 text-sm font-medium leading-snug text-zinc-900 hover:text-indigo-600"
			title={bookmark.title}
		>
			{bookmark.title}
		</a>

		<div class="flex items-center justify-between gap-2 text-xs text-zinc-500">
			<span class="truncate">{bookmark.domain}</span>
			<div class="flex shrink-0 items-center gap-1">
				<time datetime={new Date(bookmark.createdAt).toISOString()}>{created}</time>

				<details bind:this={menuElement} bind:open={menuOpen} class="relative">
					<summary
						class="cursor-pointer list-none rounded-md px-1.5 text-xl leading-none text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900"
						aria-label="Actions for {bookmark.title}"
					>
						⋯
					</summary>
					<div
						class="absolute bottom-full right-0 z-20 mb-1 w-40 rounded-lg border border-zinc-200 bg-white p-1 shadow-lg"
					>
						<button
							type="button"
							class={menuItemClass}
							onclick={() => {
								menuOpen = false;
								editOpen = true;
							}}
						>
							Edit
						</button>

						<form
							method="POST"
							action="?/archiveBookmark"
							use:enhance={() => {
								return async ({ result, update }) => {
									menuOpen = false;
									await settle(result, update);
								};
							}}
						>
							<input type="hidden" name="id" value={bookmark.id} />
							<input
								type="hidden"
								name="redirectTo"
								value="{page.url.pathname}{page.url.search}"
							/>
							<button class={menuItemClass}>Archive</button>
						</form>
					</div>
				</details>
			</div>
		</div>

		{#if bookmark.tags.length}
			<div class="flex flex-wrap gap-1">
				{#each bookmark.tags as tag (tag)}
					<a
						href="?list={listId}&tag={encodeURIComponent(tag)}"
						class="rounded-full bg-zinc-100 px-2 py-0.5 text-[11px] text-zinc-600 hover:bg-indigo-100 hover:text-indigo-700"
					>
						{tag}
					</a>
				{/each}
			</div>
		{/if}

		{#if editOpen}
			<div class="mt-auto space-y-3 border-t border-zinc-200 pt-3">
				<form
					method="POST"
					action="?/updateBookmark"
					enctype="multipart/form-data"
					use:enhance={() => {
						return async ({ result, update }) => {
							if (result.type === 'success' || result.type === 'redirect') {
								editOpen = false;
								pickerGeneration += 1;
							}
							await settle(result, update);
						};
					}}
				>
					<input type="hidden" name="id" value={bookmark.id} />
					<input type="hidden" name="redirectTo" value="{page.url.pathname}{page.url.search}" />
					<label class="text-xs text-zinc-500" for="title-{bookmark.id}">Title</label>
					<input id="title-{bookmark.id}" name="title" value={bookmark.title} class={inputClass} />
					<div class="mt-2">
						<TagEditor value={bookmark.tags} available={available} />
					</div>
					<div class="mt-2">
						{#key pickerGeneration}
							<PreviewImagePicker label="Replace preview image (optional)" />
						{/key}
					</div>
					<label class="mt-2 flex items-center gap-2 text-xs text-zinc-500">
						<input type="checkbox" name="refreshImage" class="accent-indigo-500" />
						Refetch preview image
					</label>
					<button class="mt-2 w-full rounded-md bg-zinc-100 px-2 py-1.5 text-xs hover:bg-zinc-200">
						Save changes
					</button>
				</form>

				<form
					method="POST"
					action="?/moveBookmark"
					use:enhance={() => {
						return async ({ result, update }) => {
							await settle(result, update);
						};
					}}
					class="flex gap-2"
				>
					<input type="hidden" name="id" value={bookmark.id} />
					<input type="hidden" name="redirectTo" value="{page.url.pathname}{page.url.search}" />
					<select name="listId" class="flex-1 rounded-md border border-zinc-300 bg-white px-2 py-1 text-xs">
						{#each lists as list (list.id)}
							<option value={list.id} selected={list.id === bookmark.listId}>{list.name}</option>
						{/each}
					</select>
					<button class="rounded-md bg-zinc-100 px-2 py-1 text-xs hover:bg-zinc-200">Move</button>
				</form>

				<form
					method="POST"
					action="?/deleteBookmark"
					use:enhance={({ cancel }) => {
						// preventDefault is not enough: enhance submits through its own
						// listener, so the confirmation has to cancel it here.
						if (!confirm('Delete this bookmark?')) cancel();
						return async ({ result, update }) => {
							await settle(result, update);
						};
					}}
				>
					<input type="hidden" name="id" value={bookmark.id} />
					<input type="hidden" name="redirectTo" value="{page.url.pathname}{page.url.search}" />
					<button class="w-full rounded-md bg-rose-50 px-2 py-1.5 text-xs text-rose-700 hover:bg-rose-100">
						Delete bookmark
					</button>
				</form>

				<button
					type="button"
					onclick={() => (editOpen = false)}
					class="w-full rounded-md px-2 py-1 text-xs text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900"
				>
					Close
				</button>
			</div>
		{/if}
	</div>
</article>

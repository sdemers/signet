<script lang="ts">
	import AddBookmarkDialog from '#lib/components/AddBookmarkDialog.svelte';
	import BookmarkCard from '#lib/components/BookmarkCard.svelte';
	import Sidebar from '#lib/components/Sidebar.svelte';

	let { data, form } = $props();

	let addOpen = $state(false);

	const actionError = $derived(
		form && typeof form === 'object' && 'error' in form ? String(form.error) : ''
	);
	const actionNotice = $derived(
		form && typeof form === 'object' && 'notice' in form ? String(form.notice) : ''
	);
	const currentList = $derived(data.lists.find((list) => list.id === data.listId));

	function href(extra: Record<string, string | number> = {}): string {
		const params = new URLSearchParams({ list: String(data.listId) });
		if (data.q) params.set('q', data.q);
		if (data.tag) params.set('tag', data.tag);
		if (data.show > data.pageSize) params.set('show', String(data.show));

		for (const [key, value] of Object.entries(extra)) {
			if (value === '') params.delete(key);
			else params.set(key, String(value));
		}

		return `?${params}`;
	}
</script>

<div class="min-h-screen lg:flex">
	<Sidebar
		lists={data.lists}
		listId={data.listId}
		defaultListId={data.defaultListId}
		onAdd={() => (addOpen = true)}
	/>

	<main class="flex-1 p-4 lg:p-6">
		{#if actionError && !addOpen}
			<p class="mb-4 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">
				{actionError}
			</p>
		{/if}
		{#if actionNotice}
			<p class="mb-4 rounded-lg border border-zinc-200 bg-zinc-100 px-3 py-2 text-sm text-zinc-600">
				{actionNotice}
			</p>
		{/if}

		<div class="flex flex-wrap items-baseline justify-between gap-2">
			<h1 class="text-lg font-semibold tracking-tight">{currentList?.name ?? 'Bookmarks'}</h1>
			<p class="text-xs text-zinc-500">
				{data.total}
				{data.total === 1 ? 'bookmark' : 'bookmarks'}
			</p>
		</div>

		<form method="GET" class="mt-4 flex flex-wrap items-center gap-2">
			<input type="hidden" name="list" value={data.listId} />
			{#if data.tag}
				<input type="hidden" name="tag" value={data.tag} />
			{/if}
			<input
				name="q"
				value={data.q}
				placeholder="Search titles, descriptions and URLs"
				class="min-w-0 flex-1 rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 placeholder:text-zinc-400 focus:border-indigo-500 focus:outline-none"
			/>
			<button class="rounded-lg bg-zinc-100 px-4 py-2 text-sm hover:bg-zinc-200">Search</button>
			{#if data.q || data.tag}
				<a href={href({ q: '', tag: '' })} class="text-xs text-zinc-500 hover:text-zinc-900">Clear</a>
			{/if}
		</form>

		{#if data.tags.length}
			<div class="mt-3 flex flex-wrap gap-1.5">
				{#each data.tags as tag (tag.name)}
					<a
						href={data.tag === tag.name ? href({ tag: '' }) : href({ tag: tag.name })}
						class="rounded-full px-2.5 py-1 text-xs transition {data.tag === tag.name
							? 'bg-indigo-600 text-white'
							: 'bg-zinc-200/70 text-zinc-600 hover:bg-zinc-300 hover:text-zinc-900'}"
					>
						{tag.name}
						<span class="opacity-60">{tag.count}</span>
					</a>
				{/each}
			</div>
		{/if}

		{#if data.bookmarks.length === 0}
			<div class="mt-20 text-center">
				<p class="text-sm text-zinc-500">
					{data.q || data.tag ? 'No bookmarks match that search.' : 'Nothing here yet.'}
				</p>
				<button
					type="button"
					onclick={() => (addOpen = true)}
					class="mt-3 rounded-lg bg-indigo-600 px-3 py-2 text-sm font-medium text-white hover:bg-indigo-500"
				>
					Add a bookmark
				</button>
			</div>
		{:else}
			<div class="mt-4 grid gap-4 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
				{#each data.bookmarks as bookmark (bookmark.id)}
					<BookmarkCard
						{bookmark}
						lists={data.lists}
						listId={data.listId}
						tagsByList={data.tagsByList}
					/>
				{/each}
			</div>

			{#if data.bookmarks.length < data.total}
				<div class="mt-6 flex justify-center">
					<a
						href={href({ show: data.show + data.pageSize })}
						class="rounded-lg border border-zinc-300 px-4 py-2 text-sm text-zinc-600 hover:bg-zinc-100"
					>
						Load {Math.min(data.pageSize, data.total - data.bookmarks.length)} more
					</a>
				</div>
			{/if}
		{/if}
	</main>
</div>

<AddBookmarkDialog
	bind:open={addOpen}
	lists={data.lists}
	listId={data.listId}
	tagsByList={data.tagsByList}
	error={actionError}
/>

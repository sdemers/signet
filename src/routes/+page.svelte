<script lang="ts">
	import { afterNavigate, goto } from '$app/navigation';
	import { tick } from 'svelte';
	import AddBookmarkDialog from '#lib/components/AddBookmarkDialog.svelte';
	import BookmarkCard from '#lib/components/BookmarkCard.svelte';
	import Sidebar from '#lib/components/Sidebar.svelte';

	let { data, form } = $props();

	let addOpen = $state(false);
	let searchInput = $state<HTMLInputElement>();
	let refocusSearch = false;

	function onSearchSubmit(): void {
		refocusSearch = true;
		// Submitting the same query may not navigate at all; don't keep the flag.
		setTimeout(() => (refocusSearch = false), 2000);
	}

	afterNavigate(async () => {
		if (!refocusSearch) return;
		refocusSearch = false;
		await tick();
		searchInput?.focus();
		// The new value can land a tick after this runs, so place the caret once
		// the input actually holds the query.
		requestAnimationFrame(() => {
			const input = searchInput;
			if (!input) return;
			input.setSelectionRange(input.value.length, input.value.length);
		});
	});

	const actionError = $derived(
		form && typeof form === 'object' && 'error' in form ? String(form.error) : ''
	);
	const actionNotice = $derived(
		form && typeof form === 'object' && 'notice' in form ? String(form.notice) : data.notice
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

	let sentinel = $state<HTMLAnchorElement>();
	let loading = $state(false);

	async function loadMore(): Promise<void> {
		const el = sentinel;
		if (loading || !el || data.bookmarks.length >= data.total) return;

		const before = data.bookmarks.length;
		loading = true;
		try {
			await goto(el.getAttribute('href') ?? '', {
				reset: false,
				replace: true
			});
		} finally {
			loading = false;
		}

		// The server caps how many rows one request may return. Stop when a load
		// brings nothing new so a clamped request cannot loop forever.
		if (data.bookmarks.length <= before) return;

		await tick();
		// A short page leaves the bottom on screen; keep filling until it moves off.
		if (sentinel && sentinel.getBoundingClientRect().top <= window.innerHeight + 200) {
			void loadMore();
		}
	}

	$effect(() => {
		const el = sentinel;
		if (!el) return;

		const observer = new IntersectionObserver(
			(entries) => {
				if (entries.some((entry) => entry.isIntersecting)) void loadMore();
			},
			{ rootMargin: '600px' }
		);
		observer.observe(el);
		return () => observer.disconnect();
	});
</script>

<div class="min-h-screen lg:flex">
	<Sidebar
		lists={data.lists}
		listId={data.listId}
		defaultListId={data.defaultListId}
		archiveListId={data.archiveListId}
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

		<div class="flex flex-wrap items-center justify-between gap-2">
			<div class="flex items-baseline gap-2">
				<h1 class="text-lg font-semibold tracking-tight">{currentList?.name ?? 'Bookmarks'}</h1>
				<p class="text-xs text-zinc-500">
					{data.total}
					{data.total === 1 ? 'bookmark' : 'bookmarks'}
				</p>
			</div>
			<button
				type="button"
				onclick={() => (addOpen = true)}
				class="rounded-lg bg-indigo-600 px-3 py-2 text-sm font-medium text-white hover:bg-indigo-500"
			>
				+ New bookmark
			</button>
		</div>

		<form method="GET" onsubmit={onSearchSubmit} class="mt-4 flex flex-wrap items-center gap-2">
			<input type="hidden" name="list" value={data.listId} />
			{#if data.tag}
				<input type="hidden" name="tag" value={data.tag} />
			{/if}
			<input
				bind:this={searchInput}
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
						bind:this={sentinel}
						href={href({ show: data.show + data.pageSize })}
						onclick={(event) => {
							event.preventDefault();
							void loadMore();
						}}
						class="rounded-lg border border-zinc-300 px-4 py-2 text-sm text-zinc-600 hover:bg-zinc-100"
					>
						{loading
							? 'Loading…'
							: `Load ${Math.min(data.pageSize, data.total - data.bookmarks.length)} more`}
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

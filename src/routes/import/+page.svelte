<script lang="ts">
	import { enhance } from '$app/forms';
	import { parseBraceExport, type BraceBookmark } from '#lib/brace';

	let { form } = $props();

	// Only Brace.to for now; the dropdown is the seam for the next one.
	const SITES = [{ id: 'brace', label: 'Brace.to', parse: parseBraceExport }];

	let site = $state(SITES[0].id);
	let groups = $state<Group[]>([]);
	let fileName = $state('');
	let busy = $state(false);
	let error = $state('');

	interface Row extends BraceBookmark {
		selected: boolean;
	}

	interface Group {
		name: string;
		open: boolean;
		bookmarks: Row[];
	}

	const total = $derived(groups.reduce((sum, group) => sum + group.bookmarks.length, 0));
	const chosen = $derived(
		groups.reduce(
			(sum, group) => sum + group.bookmarks.filter((bookmark) => bookmark.selected).length,
			0
		)
	);

	// Only the ticked rows travel back to the server, so the payload stays small
	// even though the original export cannot be uploaded whole.
	const payload = $derived(
		JSON.stringify(
			groups
				.map((group) => ({
					name: group.name,
					bookmarks: group.bookmarks
						.filter((bookmark) => bookmark.selected)
						.map(({ url, title, tags }) => ({ url, title, tags }))
				}))
				.filter((group) => group.bookmarks.length > 0)
		)
	);

	const result = $derived(
		form && typeof form === 'object' && 'imported' in form
			? (form as {
					imported: number;
					skipped: number;
					listsCreated: number;
					thumbnailsQueued: number;
				})
			: null
	);
	const formError = $derived(
		form && typeof form === 'object' && 'error' in form ? String(form.error) : ''
	);

	function onSiteChange(): void {
		groups = [];
		fileName = '';
		error = '';
	}

	async function onFile(event: Event): Promise<void> {
		const input = event.currentTarget as HTMLInputElement;
		const file = input.files?.[0];
		if (!file) return;

		error = '';
		busy = true;
		fileName = file.name;

		try {
			const parser = SITES.find((entry) => entry.id === site)?.parse;
			if (!parser) throw new Error('Pick a site first');

			const lists = parser(await file.text());
			groups = lists.map((list) => ({
				name: list.name,
				open: false,
				bookmarks: list.bookmarks.map((bookmark) => ({ ...bookmark, selected: true }))
			}));
			if (groups.length === 0) error = 'That export holds no importable bookmarks.';
		} catch (cause) {
			groups = [];
			error = cause instanceof Error ? cause.message : 'Could not read that file.';
		} finally {
			busy = false;
		}
	}

	function toggleAll(group: Group, selected: boolean): void {
		for (const bookmark of group.bookmarks) bookmark.selected = selected;
	}

	function allSelected(group: Group): boolean {
		return group.bookmarks.every((bookmark) => bookmark.selected);
	}
</script>

<main class="mx-auto max-w-3xl p-4 lg:p-8">
	<a href="/" class="text-sm text-zinc-500 hover:text-zinc-900">← Back to bookmarks</a>

	<h1 class="mt-3 text-lg font-semibold tracking-tight">Import bookmarks</h1>
	<p class="mt-1 text-sm text-zinc-500">
		Pick the site you are importing from, then its export file. Archive and Trash are skipped
		automatically. URLs, titles and tags come across; thumbnails are fetched afterwards.
	</p>

	<label class="mt-5 block text-xs font-medium text-zinc-600" for="site">Site</label>
	<select
		id="site"
		bind:value={site}
		onchange={onSiteChange}
		class="mt-1 w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 focus:border-indigo-500 focus:outline-none"
	>
		{#each SITES as entry (entry.id)}
			<option value={entry.id}>{entry.label}</option>
		{/each}
	</select>

	<label
		class="mt-3 flex cursor-pointer items-center justify-between gap-3 rounded-lg border border-dashed border-zinc-300 bg-white px-4 py-3 text-sm hover:border-indigo-400"
	>
		<span class="truncate text-zinc-600">{fileName || 'Choose an export file'}</span>
		<span class="shrink-0 rounded-lg bg-zinc-100 px-3 py-1.5 font-medium text-zinc-700">
			Browse
		</span>
		<input
			type="file"
			accept=".json,.txt,application/json,text/plain"
			onchange={onFile}
			class="hidden"
		/>
	</label>

	{#if busy}
		<p class="mt-3 text-sm text-zinc-500">Reading the export…</p>
	{/if}
	{#if error}
		<p class="mt-3 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">
			{error}
		</p>
	{/if}
	{#if formError}
		<p class="mt-3 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">
			{formError}
		</p>
	{/if}
	{#if result}
		<p class="mt-3 rounded-lg border border-zinc-200 bg-zinc-100 px-3 py-2 text-sm text-zinc-600">
			Imported {result.imported}
			{result.imported === 1 ? 'bookmark' : 'bookmarks'}
			{#if result.listsCreated > 0}
				into {result.listsCreated}
				{result.listsCreated === 1 ? 'new list' : 'new lists'}
			{/if}
			{#if result.skipped > 0}
				· skipped {result.skipped}
				{result.skipped === 1 ? 'duplicate or invalid URL' : 'duplicates or invalid URLs'}
			{/if}
			{#if result.thumbnailsQueued > 0}
				· thumbnails are still being fetched in the background
			{/if}
		</p>
	{/if}

	{#if groups.length}
		<div class="mt-6 flex items-baseline justify-between gap-2">
			<h2 class="text-sm font-semibold text-zinc-900">
				{total}
				{total === 1 ? 'bookmark' : 'bookmarks'} in {groups.length}
				{groups.length === 1 ? 'list' : 'lists'}
			</h2>
			<p class="text-xs text-zinc-500">{chosen} selected</p>
		</div>

		{#each groups as group (group.name)}
			<div class="mt-2 rounded-lg border border-zinc-200 bg-white">
				<div class="flex items-center gap-2 px-3 py-2">
					<input
						type="checkbox"
						checked={allSelected(group)}
						onchange={(event) => toggleAll(group, event.currentTarget.checked)}
						class="size-4 shrink-0 accent-indigo-600"
						aria-label="Select every bookmark in {group.name}"
					/>
					<button
						type="button"
						onclick={() => (group.open = !group.open)}
						aria-expanded={group.open}
						class="flex flex-1 items-center gap-2 text-left text-sm"
					>
						<span class="text-xs text-zinc-400">{group.open ? '▾' : '▸'}</span>
						<span class="font-medium text-zinc-900">{group.name}</span>
						<span class="text-xs text-zinc-500">
							({group.bookmarks.filter((bookmark) => bookmark.selected).length}/{group.bookmarks
								.length})
						</span>
					</button>
				</div>

				{#if group.open}
					<ul class="border-t border-zinc-100">
						{#each group.bookmarks as bookmark}
							<li class="flex gap-2 border-b border-zinc-50 px-3 py-1.5 last:border-0">
								<input
									type="checkbox"
									bind:checked={bookmark.selected}
									class="mt-0.5 size-4 shrink-0 accent-indigo-600"
								/>
								<div class="min-w-0">
									<p class="truncate text-sm text-zinc-800">{bookmark.title}</p>
									<p class="truncate text-xs text-zinc-400">{bookmark.url}</p>
									{#if bookmark.tags.length}
										<p class="mt-0.5 flex flex-wrap gap-1">
											{#each bookmark.tags as tag (tag)}
												<span class="rounded-full bg-zinc-100 px-1.5 text-[11px] text-zinc-500">
													{tag}
												</span>
											{/each}
										</p>
									{/if}
								</div>
							</li>
						{/each}
					</ul>
				{/if}
			</div>
		{/each}

		<form method="POST" action="?/import" use:enhance class="mt-5 flex flex-wrap items-center gap-3">
			<input type="hidden" name="payload" value={payload} />
			<button
				disabled={chosen === 0}
				class="rounded-lg bg-indigo-600 px-3 py-2 text-sm font-medium text-white hover:bg-indigo-500 disabled:cursor-not-allowed disabled:bg-zinc-300"
			>
				Import {chosen}
				{chosen === 1 ? 'bookmark' : 'bookmarks'}
			</button>
			<p class="text-xs text-zinc-500">Lists are matched by name; missing ones are created.</p>
		</form>
	{/if}
</main>

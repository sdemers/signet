<script lang="ts">
	import { enhance } from '$app/forms';
	import { forgetPassphrase } from '#lib/passphrase-storage';
	import type { List } from '#lib/server/lists';

	let {
		lists,
		listId,
		defaultListId,
		onAdd
	}: { lists: List[]; listId: number; defaultListId: number; onAdd: () => void } = $props();

	let creating = $state(false);
	let newName = $state('');

	const inputClass =
		'mt-1 w-full rounded-lg border border-zinc-300 bg-white px-2 py-1.5 text-sm text-zinc-900 focus:border-indigo-500 focus:outline-none';
</script>

<aside class="flex flex-col gap-4 border-zinc-200 p-4 lg:h-screen lg:w-72 lg:shrink-0 lg:border-r">
	<div class="flex items-center gap-2">
		<img src="/favicon.svg" alt="" class="h-7 w-7" />
		<span class="text-sm font-semibold tracking-tight">svelte-marks</span>
	</div>

	<button
		type="button"
		onclick={onAdd}
		class="rounded-lg bg-indigo-600 px-3 py-2 text-sm font-medium text-white hover:bg-indigo-500"
	>
		+ New bookmark
	</button>

	<nav class="flex flex-col gap-1" aria-label="Lists">
		{#each lists as list (list.id)}
			<div
				class="group flex items-center rounded-lg {list.id === listId
					? 'bg-indigo-50 text-indigo-700'
					: 'hover:bg-zinc-100'}"
			>
				<a
					href="?list={list.id}"
					class="flex flex-1 items-center justify-between gap-2 truncate px-3 py-2 text-sm"
					aria-current={list.id === listId ? 'page' : undefined}
				>
					<span class="truncate">{list.name}</span>
					<span class="text-xs text-zinc-500">{list.count}</span>
				</a>

				{#if list.id !== defaultListId}
					<details class="relative">
						<summary
							class="cursor-pointer list-none px-2 py-2 text-zinc-500 hover:text-zinc-800"
							aria-label="Manage {list.name}"
						>
							⋯
						</summary>
						<div
							class="absolute right-0 z-20 mt-1 w-64 space-y-3 rounded-xl border border-zinc-300 bg-white p-3 shadow-2xl"
						>
							<form method="POST" action="?/renameList" use:enhance>
								<input type="hidden" name="id" value={list.id} />
								<label class="text-xs text-zinc-500" for="rename-{list.id}">Rename</label>
								<input id="rename-{list.id}" name="name" value={list.name} class={inputClass} />
								<button class="mt-2 w-full rounded-md bg-zinc-100 px-2 py-1 text-xs hover:bg-zinc-200">
									Save name
								</button>
							</form>

							<form method="POST" action="?/mergeLists" use:enhance>
								<input type="hidden" name="sourceId" value={list.id} />
								<label class="text-xs text-zinc-500" for="merge-{list.id}">Merge into</label>
								<select id="merge-{list.id}" name="targetId" class={inputClass}>
									{#each lists.filter((other) => other.id !== list.id) as other (other.id)}
										<option value={other.id}>{other.name}</option>
									{/each}
								</select>
								<button class="mt-2 w-full rounded-md bg-zinc-100 px-2 py-1 text-xs hover:bg-zinc-200">
									Merge and delete this list
								</button>
							</form>

							<form method="POST" action="?/deleteList" use:enhance>
								<input type="hidden" name="id" value={list.id} />
								<button class="w-full rounded-md bg-rose-50 px-2 py-1 text-xs text-rose-700 hover:bg-rose-100">
									Delete (bookmarks move to Default)
								</button>
							</form>
						</div>
					</details>
				{/if}
			</div>
		{/each}
	</nav>

	{#if creating}
		<form
			method="POST"
			action="?/createList"
			use:enhance={() => {
				return async ({ result, update }) => {
					if (result.type === 'success') {
						newName = '';
						creating = false;
					}
					await update();
				};
			}}
		>
			<input
				name="name"
				bind:value={newName}
				placeholder="New list name"
				class={inputClass}
				required
			/>
			<div class="mt-2 flex gap-2">
				<button class="flex-1 rounded-md bg-indigo-600 px-2 py-1.5 text-xs text-white hover:bg-indigo-500">
					Create
				</button>
				<button
					type="button"
					onclick={() => (creating = false)}
					class="rounded-md px-2 py-1.5 text-xs text-zinc-500 hover:text-zinc-900"
				>
					Cancel
				</button>
			</div>
		</form>
	{:else}
		<button
			type="button"
			onclick={() => (creating = true)}
			class="rounded-lg border border-dashed border-zinc-300 px-3 py-2 text-left text-xs text-zinc-500 hover:border-zinc-400 hover:text-zinc-800"
		>
			+ New list
		</button>
	{/if}

	<form
		method="POST"
		action="?/logout"
		onsubmit={() => forgetPassphrase()}
		class="mt-auto"
	>
		<button class="w-full rounded-lg px-3 py-2 text-left text-xs text-zinc-500 hover:bg-zinc-100 hover:text-zinc-800">
			Log out
		</button>
	</form>
</aside>

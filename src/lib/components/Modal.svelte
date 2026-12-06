<script lang="ts">
	import type { Snippet } from 'svelte';

	let {
		open = $bindable(false),
		title,
		children
	}: { open?: boolean; title: string; children: Snippet } = $props();

	let dialog = $state<HTMLDialogElement>();

	$effect(() => {
		if (!dialog) return;
		if (open && !dialog.open) dialog.showModal();
		if (!open && dialog.open) dialog.close();
	});
</script>

<dialog
	bind:this={dialog}
	onclose={() => (open = false)}
	onkeydown={(event) => {
		// Native Escape relies on the browser's close watcher; handle it plainly so
		// the dialog is always dismissible.
		if (event.key === 'Escape') open = false;
	}}
	class="m-auto w-full max-w-lg rounded-2xl border border-zinc-200 bg-white p-0 text-zinc-900 backdrop:bg-black/40"
>
	<div class="flex items-center justify-between border-b border-zinc-200 px-5 py-3">
		<h2 class="text-sm font-semibold tracking-wide text-zinc-800">{title}</h2>
		<button
			type="button"
			onclick={() => (open = false)}
			class="rounded-md px-2 py-1 text-lg leading-none text-zinc-500 hover:bg-zinc-200 hover:text-zinc-900"
			aria-label="Close"
		>
			×
		</button>
	</div>
	<div class="max-h-[calc(90vh-4rem)] overflow-y-auto p-5">
		{@render children()}
	</div>
</dialog>

<script lang="ts">
	let { label = 'Preview image (optional)', name = 'image' } = $props();

	let uid = $props.id();
	let input = $state<HTMLInputElement>();
	let previewUrl = $state('');
	let error = $state('');

	const MAX_BYTES = 5 * 1024 * 1024;

	function useFile(file: File | null | undefined): void {
		if (!file) return;

		if (!file.type.startsWith('image/')) {
			error = 'That file is not an image.';
			if (previewUrl) {
				URL.revokeObjectURL(previewUrl);
				previewUrl = '';
			}
			if (input) input.value = '';
			return;
		}

		if (file.size > MAX_BYTES) {
			error = 'Images must be 5 MB or smaller.';
			if (previewUrl) {
				URL.revokeObjectURL(previewUrl);
				previewUrl = '';
			}
			if (input) input.value = '';
			return;
		}

		error = '';
		if (previewUrl) URL.revokeObjectURL(previewUrl);
		previewUrl = URL.createObjectURL(file);

		// Put the file on the input so a normal form submit carries it too.
		const transfer = new DataTransfer();
		transfer.items.add(file);
		if (input) input.files = transfer.files;
	}

	function onPaste(event: ClipboardEvent): void {
		const item = Array.from(event.clipboardData?.items ?? []).find((entry) =>
			entry.type.startsWith('image/')
		);
		const file = item?.getAsFile();
		if (!file) return;
		event.preventDefault();
		useFile(file);
	}

	// Pastes land on whatever is focused inside the same form, so listen there.
	$effect(() => {
		const form = input?.form;
		if (!form) return;
		form.addEventListener('paste', onPaste as EventListener);
		return () => form.removeEventListener('paste', onPaste as EventListener);
	});

	$effect(() => () => {
		if (previewUrl) URL.revokeObjectURL(previewUrl);
	});
</script>

<div>
	<label class="text-xs font-medium text-zinc-500" for="{uid}-image">{label}</label>

	<label
		for="{uid}-image"
		class="mt-1 flex aspect-16/10 w-full cursor-pointer items-center justify-center overflow-hidden rounded-md border border-dashed border-zinc-300 bg-zinc-50 hover:border-zinc-400 focus-within:border-indigo-500"
	>
		{#if previewUrl}
			<img src={previewUrl} alt="" class="h-full w-full object-cover" />
		{:else}
			<span class="text-xs text-zinc-400">Preview</span>
		{/if}
		<input
			bind:this={input}
			id="{uid}-image"
			type="file"
			{name}
			accept="image/jpeg,image/png,image/webp,image/gif,image/avif"
			onchange={(event) => useFile(event.currentTarget.files?.[0])}
			class="sr-only"
		/>
	</label>

	<p class="mt-1 text-[11px] text-zinc-400">Click to choose a file, or paste with Ctrl+V. Max 5 MB.</p>
	{#if error}
		<p class="mt-1 text-[11px] text-rose-600">{error}</p>
	{/if}
</div>

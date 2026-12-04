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
	<input
		bind:this={input}
		id="{uid}-image"
		type="file"
		{name}
		accept="image/jpeg,image/png,image/webp,image/gif,image/avif"
		onchange={(event) => useFile(event.currentTarget.files?.[0])}
		class="mt-1 w-full text-xs text-zinc-600 file:mr-2 file:rounded-md file:border-0 file:bg-zinc-100 file:px-2 file:py-1 file:text-xs file:text-zinc-700 hover:file:bg-zinc-200"
	/>
	<p class="mt-1 text-[11px] text-zinc-400">Or paste an image with Ctrl+V. Max 5 MB.</p>
	{#if error}
		<p class="mt-1 text-[11px] text-rose-600">{error}</p>
	{/if}
	{#if previewUrl}
		<img src={previewUrl} alt="" class="mt-2 h-20 w-32 rounded-md border border-zinc-200 object-cover" />
	{/if}
</div>

<script lang="ts">
	let { label = 'Preview', name = 'image' } = $props();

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

	// A paste lands on whatever holds focus, which is not always inside the form:
	// a click on the dialog heading leaves it on the dialog. Listen on the document
	// and only react while the dialog holding this picker is open, so a closed
	// dialog never swallows pastes meant for the page.
	$effect(() => {
		const element = input;
		if (!element) return;

		const document = element.ownerDocument;
		const handle = (event: Event) => {
			const dialog = element.closest('dialog');
			if (dialog && !dialog.open) return;
			onPaste(event as ClipboardEvent);
		};

		document.addEventListener('paste', handle);
		return () => document.removeEventListener('paste', handle);
	});

	$effect(() => () => {
		if (previewUrl) URL.revokeObjectURL(previewUrl);
	});
</script>

<div>
	<span class="text-xs font-medium text-zinc-500">{label}</span>

	<!-- A button only so a click focuses it and Ctrl+V bubbles to the form's paste
	     handler. Opening the file dialog is the Upload control's job. -->
	<button
		type="button"
		class="mt-1 flex aspect-16/10 w-full cursor-pointer items-center justify-center overflow-hidden rounded-md border border-dashed border-zinc-300 bg-zinc-50 hover:border-zinc-400 focus:border-indigo-500 focus:outline-none"
	>
		{#if previewUrl}
			<img src={previewUrl} alt="" class="h-full w-full object-cover" />
		{:else}
			<span class="text-xs text-zinc-400">Preview</span>
		{/if}
	</button>

	<div class="mt-2 flex flex-wrap items-center gap-2">
		<label
			class="cursor-pointer rounded-md bg-zinc-100 px-2 py-1 text-xs font-medium text-zinc-700 hover:bg-zinc-200"
		>
			Upload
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
		<p class="text-[11px] text-zinc-400">Click the preview, then press Ctrl+V. Max 5 MB.</p>
	</div>

	{#if error}
		<p class="mt-1 text-[11px] text-rose-600">{error}</p>
	{/if}
</div>

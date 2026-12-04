<script lang="ts">
	let { domain }: { domain: string } = $props();

	const palettes = [
		'from-indigo-500 to-indigo-800',
		'from-emerald-500 to-emerald-800',
		'from-rose-500 to-rose-800',
		'from-amber-500 to-amber-800',
		'from-sky-500 to-sky-800',
		'from-fuchsia-500 to-fuchsia-800',
		'from-teal-500 to-teal-800'
	];

	const palette = $derived(palettes[[...domain].reduce((sum, ch) => sum + ch.charCodeAt(0), 0) % palettes.length]);
</script>

<div class="flex h-full w-full items-center justify-center bg-gradient-to-br {palette}">
	<span class="text-4xl font-bold text-white/80">{domain.slice(0, 1).toUpperCase()}</span>
</div>

const MAX_TAGS = 12;
const MAX_TAG_LENGTH = 32;

/** Turns "Travel, food ,,travel" into ["travel", "food"]. */
export function parseTags(raw: string | null | undefined): string[] {
	if (!raw) return [];
	const seen = new Set<string>();
	const tags: string[] = [];

	for (const part of raw.split(',')) {
		const tag = part.trim().toLowerCase().replace(/\s+/g, ' ').slice(0, MAX_TAG_LENGTH);
		if (!tag || seen.has(tag)) continue;
		seen.add(tag);
		tags.push(tag);
		if (tags.length === MAX_TAGS) break;
	}

	return tags;
}

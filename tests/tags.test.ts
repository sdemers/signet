import { describe, expect, it } from 'vitest';
import { parseTags } from '../src/lib/tags';

describe('parseTags', () => {
	it('trims, lowercases, dedupes and drops empties', () => {
		expect(parseTags(' Travel, food ,,TRAVEL ,  ')).toEqual(['travel', 'food']);
	});

	it('handles empty input', () => {
		expect(parseTags('')).toEqual([]);
		expect(parseTags(null)).toEqual([]);
	});

	it('caps the number of tags and their length', () => {
		const many = Array.from({ length: 20 }, (_, i) => `tag${i}`).join(',');
		expect(parseTags(many)).toHaveLength(12);
		expect(parseTags('x'.repeat(80))[0]).toHaveLength(32);
	});
});

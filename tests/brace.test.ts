import { describe, expect, it } from 'vitest';
import { parseBraceExport } from '../src/lib/brace';

function entry(path: string, data: unknown = {}) {
	return { path, data };
}

/** A miniature export with the same shape as the real one. */
const sample = JSON.stringify([
	entry('settings1792371366310iuzO_1792371293659DIaI.json', {
		listNameMap: [
			{ listName: 'My List', displayName: 'My List' },
			{ listName: 'Trash', displayName: 'Trash' },
			{ listName: 'Archive', displayName: 'Archive' },
			{ listName: '1770495767571-xtJM', displayName: 'Download' }
		],
		tagNameMap: [
			{ tagName: '1771782734271-xXZa', displayName: 'Big tits' },
			{ tagName: '1771883891108-kjJj', displayName: 'Asian' }
		]
	}),
	entry('links/My List/1732211977752-cWuG-WDrb-1732276157249.json', {
		id: '1732211977752-cWuG-WDrb-1732276157249',
		url: 'https://example.com/kept',
		addedDT: 1732211977752,
		extractedResult: { title: 'Kept bookmark' }
	}),
	entry('links/Archive/1770522831601-jhWe-GZyk-1770581198421.json', {
		id: '1770522831601-jhWe-GZyk-1770581198421',
		url: 'https://example.com/archived',
		addedDT: 1770522831601,
		extractedResult: { title: 'Archived bookmark' }
	}),
	entry('links/Trash/1770522831601-jhWe-GZyk-1770581198422.json', {
		id: '1770522831601-jhWe-GZyk-1770581198422',
		url: 'https://example.com/trashed',
		addedDT: 1770522831601
	}),
	entry('links/1770495767571-xtJM/1771884046015-dAyK-LmJl-1771884058501.json', {
		id: '1771884046015-dAyK-LmJl-1771884058501',
		url: 'https://example.com/download',
		addedDT: 1771884046015,
		custom: { title: 'Renamed by hand' },
		extractedResult: { title: 'Original title' }
	}),
	// Tag rows: empty data, link identified by the first two id parts.
	entry('tags/1771782734271-xXZa/hzzzzz_/1771884047155/1771884047155/1771884046015-dAyK-ghbm.json'),
	entry('tags/1771883891108-kjJj/i00007_/1771884047155/1771884047155/1771884046015-dAyK-zzzz.json'),
	// A tag row whose link is not in the export must be ignored.
	entry('tags/1771883891108-kjJj/i00007_/1/1/9999999999999-aaaa-bbbb.json'),
	entry('sslts/Trash/1792534472018/1792534472018/1791499716471-bzIj-cbDz.json')
]);

describe('parseBraceExport', () => {
	it('groups bookmarks by list and skips Archive and Trash', () => {
		const lists = parseBraceExport(sample);
		expect(lists.map((list) => list.name)).toEqual(['Download', 'My List']);

		const myList = lists.find((list) => list.name === 'My List')!;
		expect(myList.bookmarks).toHaveLength(1);
		expect(myList.bookmarks[0].url).toBe('https://example.com/kept');
		expect(myList.bookmarks[0].title).toBe('Kept bookmark');
	});

	it('prefers the hand-edited title over the extracted one', () => {
		const download = parseBraceExport(sample).find((list) => list.name === 'Download')!;
		expect(download.bookmarks[0].title).toBe('Renamed by hand');
	});

	it('attaches tags using the shared id prefix and ignores orphan rows', () => {
		const download = parseBraceExport(sample).find((list) => list.name === 'Download')!;
		expect(download.bookmarks[0].tags.sort()).toEqual(['Asian', 'Big tits']);
	});

	it('falls back to the url when no title is available', () => {
		const lists = parseBraceExport(
			JSON.stringify([
				entry('links/My List/1732211977752-cWuG-WDrb-1732276157249.json', {
					id: '1732211977752-cWuG-WDrb-1732276157249',
					url: 'https://example.com/untitled',
					addedDT: 1
				})
			])
		);
		expect(lists[0].bookmarks[0].title).toBe('https://example.com/untitled');
	});

	it('rejects files that are not a Brace export', () => {
		expect(() => parseBraceExport('not json')).toThrow(/valid JSON/);
		expect(() => parseBraceExport('{"path":"x"}')).toThrow(/Brace/);
	});
});

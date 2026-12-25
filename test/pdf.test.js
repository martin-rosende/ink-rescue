import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PDFDocument, PDFHexString, PDFName, PDFRawStream, PDFRef, degrees } from 'pdf-lib';
import { analyzePDF, convertPDF, transform } from '../src/pdf.js';
import { acrobatPDF, appearance, ink, makePDF, str } from './fixtures.js';

const STROKE = '2 w 1 0 0 RG 10 10 m 50 60 l 100 100 l S';

async function annotations(bytes, pageIndex = 0) {
	let doc = await PDFDocument.load(bytes, { updateMetadata: false });
	let annots = doc.getPage(pageIndex).node.Annots();
	return annots.asArray().map((_, i) => annots.lookup(i));
}
const subtypes = async bytes => (await annotations(bytes)).map(a => a.lookup(PDFName.of('Subtype')).decodeText());

/** Assert that the only ink on the page is refused and the file is left alone. */
async function assertSkipped(bytes, reason) {
	let { marks, skipped } = await analyzePDF(bytes);
	assert.deepEqual(marks, []);
	assert.deepEqual(skipped, [{ pageIndex: 0, reason }]);
	assert.deepEqual((await convertPDF(bytes)).bytes, bytes);
}

test('Acrobat file: three opaque marks accepted, two transparent marks skipped', async () => {
	let result = await analyzePDF(acrobatPDF);
	assert.deepEqual(result, {
		pages: [{ width: 612, height: 792, toView: [1, 0, 0, 1, 0, 0] }],
		marks: [
			{ pageIndex: 0, paths: [[114, 691.5, 159.75, 631.5]], width: 20, color: '#45f554', author: '', comment: '' },
			{ pageIndex: 0, paths: [[293.54, 407.57, 463.61, 198.11]], width: 15, color: '#ed29e3', author: '', comment: '' },
			{ pageIndex: 0, paths: [[408.75, 684, 454.5, 624]], width: 10, color: '#000000', author: '', comment: '' },
		],
		skipped: [{ pageIndex: 0, reason: 'transparent ink' }, { pageIndex: 0, reason: 'transparent ink' }],
	});
});

// mozilla/pdf.js test/pdfs/inks.pdf (Apache-2.0): four marks from Firefox saved by macOS Preview,
// then marks from Acrobat and from Edge, which draws at 3/4 of the width it stores.
test('real marks from Preview, Acrobat and Edge are all recovered as drawn', async () => {
	let { marks, skipped } = await analyzePDF(await readFile(new URL('inks.pdf', import.meta.url)));
	assert.deepEqual(skipped, []);
	assert.deepEqual(marks.map(mark => mark.width), [4, 4, 4, 4, 1, 1, 5, 1, 4.5, 4.5, 4.5, 2.25, 2.25, 6.75, 9]);
	assert.deepEqual(marks.slice(0, 4).map(mark => mark.color), ['#000000', '#1f1fe8', '#47ed29', '#cc212b']);
});

test('Acrobat file: conversion removes only the accepted marks', async () => {
	let original = acrobatPDF.slice();
	let before = await annotations(acrobatPDF);
	let { bytes, marks } = await convertPDF(acrobatPDF);
	assert.deepEqual(acrobatPDF, original);
	assert.deepEqual(marks, (await analyzePDF(acrobatPDF)).marks);
	assert.deepEqual((await annotations(bytes)).map(String), before.slice(3).map(String));

	let again = await convertPDF(bytes);
	assert.deepEqual(again.marks, []);
	assert.deepEqual(again.bytes, bytes);
});

test('conversion keeps every other object and stream byte for byte', async () => {
	let bytes = await makePDF(doc => [
		{ Type: 'Annot', Subtype: 'Highlight', Rect: [0, 0, 9, 9], Contents: str('keep') },
		ink({ AP: appearance(doc, STROKE) }),
		{ Type: 'Annot', Subtype: 'Link', Rect: [0, 0, 9, 9] },
	]);
	let objects = async (input) => {
		let doc = await PDFDocument.load(input, { updateMetadata: false });
		let page = doc.getPage(0).ref;
		return new Map(doc.context.enumerateIndirectObjects().filter(([ref]) => ref !== page).map(([ref, object]) => [
			String(ref),
			object instanceof PDFRawStream ? [String(object.dict), Buffer.from(object.contents).toString('hex')] : String(object),
		]));
	};
	let { bytes: output } = await convertPDF(bytes);
	assert.deepEqual(await subtypes(output), ['Highlight', 'Link']);
	assert.deepEqual(await objects(output), await objects(bytes));
	let contents = async input => String((await PDFDocument.load(input)).getPage(0).node.get(PDFName.of('Contents')));
	assert.equal(await contents(output), await contents(bytes));
});

test('reads author, comment, gray color, several paths and inline annotations', async () => {
	let bytes = await makePDF(doc => [doc.context.obj(ink({
		T: PDFHexString.fromText('Zoë 日本'),
		Contents: str('one\\rtwo'),
		C: [0.5],
		InkList: [[10, 10, 20, 20.12345], [30, 30, 40, 40]],
	}))]);
	let { marks } = await convertPDF(bytes);
	assert.deepEqual(marks, [{
		pageIndex: 0, paths: [[10, 10, 20, 20.123], [30, 30, 40, 40]], width: 2,
		color: '#808080', author: 'Zoë 日本', comment: 'one\ntwo',
	}]);
});

test('reads UTF-8 text from PDF 2.0', async () => {
	let bytes = await makePDF(() => [ink({ Contents: PDFHexString.of('EFBBBFC3A9') })]);
	assert.equal((await analyzePDF(bytes)).marks[0].comment, 'é');
});

test('page indexes and order hold across pages', async () => {
	let doc = await PDFDocument.create();
	for (let i = 0; i < 3; i++) {
		let page = doc.addPage([200, 300]);
		if (i !== 1) page.node.set(PDFName.of('Annots'), doc.context.obj([ink({ BS: { W: i + 1 } }), ink({ BS: { W: i + 2 } })]));
	}
	// Also covers object streams and cross-reference streams
	let { marks, bytes } = await convertPDF(await doc.save({ useObjectStreams: true }));
	assert.deepEqual(marks.map(m => [m.pageIndex, m.width]), [[0, 1], [0, 2], [2, 3], [2, 4]]);
	assert.deepEqual(await annotations(bytes, 0), []);
	assert.deepEqual(await annotations(bytes, 2), []);
});

test('the comment popup leaves with its mark', async () => {
	let bytes = await makePDF((doc) => {
		let [inkRef, popupRef] = [doc.context.nextRef(), doc.context.nextRef()];
		doc.context.assign(inkRef, doc.context.obj(ink({ Contents: str('hi'), Popup: popupRef })));
		doc.context.assign(popupRef, doc.context.obj({ Subtype: 'Popup', Rect: [0, 0, 9, 9], Parent: inkRef }));
		return [popupRef, inkRef, { Subtype: 'Text', Rect: [0, 0, 9, 9] }];
	});
	let { bytes: output, marks } = await convertPDF(bytes);
	assert.equal(marks[0].comment, 'hi');
	assert.deepEqual(await subtypes(output), ['Text']);
});

test('a mark with a reply is kept', async () => {
	let bytes = await makePDF((doc) => {
		let ref = doc.context.register(doc.context.obj(ink()));
		return [ref, { Subtype: 'Text', Rect: [0, 0, 9, 9], IRT: ref }];
	});
	await assertSkipped(bytes, 'linked to other objects');
});

for (let [name, extra, reason] of [
	['transparent', { CA: 0.5 }, 'transparent ink'],
	['multiply blend', { BM: 'Multiply' }, 'blended ink'],
	['hidden', { F: 2 }, 'hidden or locked ink'],
	['locked', { F: 132 }, 'hidden or locked ink'],
	['dashed', { BS: { W: 2, S: 'D' } }, 'unsupported line style'],
	['dashed border', { BS: null, Border: [0, 0, 2, [3]] }, 'unsupported line style'],
	['zero width', { BS: { W: 0 } }, 'invalid width'],
	['CMYK', { C: [0, 0, 0, 1] }, 'unsupported color'],
	['no color', { C: [] }, 'unsupported color'],
	['color out of range', { C: [255, 0, 0] }, 'unsupported color'],
	['no paths', { InkList: [] }, 'invalid ink paths'],
	['odd coordinates', { InkList: [[10, 10, 20]] }, 'invalid ink paths'],
	['non-numeric point', { InkList: [[10, 10, 20, 'x']] }, 'invalid ink paths'],
	['outside its box', { Rect: [5, 5, 50, 50] }, 'invalid ink bounds'],
	['outside the page', { Rect: [0, 0, 900, 900], InkList: [[210, 10, 900, 900]] }, 'ink outside the page'],
	['optional content', { OC: { Type: 'OCG' } }, 'unsupported ink feature'],
	['Zotero key', { 'Zotero:Key': str('ABCD2345') }, 'already a Zotero annotation'],
	['Zotero name', { NM: str('Zotero-ABCD2345') }, 'already a Zotero annotation'],
	['stamp', { Subtype: 'Stamp' }, 'unsupported annotation type: Stamp'],
]) {
	test(`skips ink: ${name}`, async () => {
		await assertSkipped(await makePDF(() => [ink(extra)]), reason);
	});
}

const LINE = [[10, 10, 50, 60, 100, 100]];
const RED = { paths: LINE, width: 2, color: '#ff0000' };
const APPLE = 'q Q q 0 0 100 100 re W n 2 w 1 J /Cs1 CS 1 0 0 SC q 1 0 0 1 -5 -5 cm 10 10 m 50 60 l 100 100 l S Q Q';
const profile = (doc, N) => ({ BBox: [0, 0, 100, 100], Resources: { ColorSpace: {
	Cs1: ['ICCBased', doc.context.register(doc.context.stream('', { N }))],
} } });
for (let [name, content, expected, extra] of [
	['straight lines', STROKE, RED],
	['local origin', 'q 1 0 0 1 -5 -5 cm 2 w 1 0 0 RG [] 0 d 10 10 m 50 60 l 100 100 l S Q', RED, { BBox: [0, 0, 100, 100] }],
	['opaque state', `/G0 gs ${STROKE}`, RED, { Resources: { ExtGState: { G0: { CA: 1, ca: 1, BM: 'Normal' } } } }],
	['macOS Preview clip and color profile', APPLE, RED, doc => profile(doc, 3)],
	['its own color', STROKE.replace('1 0 0 RG', '0 0 1 RG'), { ...RED, color: '#0000ff' }],
	['its own width', STROKE.replace('2 w', '1.5 w'), { ...RED, width: 1.5 }],
	['its own shape', STROKE.replace('50 60', '50 20'), { ...RED, paths: [[10, 10, 50, 20, 100, 100]] }],
	['extra stroke', `${STROKE} 10 90 m 20 90 l S`, { ...RED, paths: [...LINE, [10, 90, 20, 90]] }],
	['scaled', '4 w 1 0 0 RG 10 10 m 90 110 l 190 190 l S', RED, { BBox: [0, 0, 200, 200] }],
	['dot', '2 w 1 0 0 RG 50 50 m 50 50 l S', { ...RED, paths: [[50, 50, 50, 50]] }],
]) {
	test(`reads what the appearance shows: ${name}`, async () => {
		let bytes = await makePDF(doc => [ink({
			AP: appearance(doc, content, typeof extra === 'function' ? extra(doc) : extra),
		})]);
		let { marks: [{ paths, width, color }], skipped } = await analyzePDF(bytes);
		assert.deepEqual(skipped, []);
		if (name === 'scaled') paths = paths.map(path => path.map(Math.round));
		assert.deepEqual({ paths, width, color }, name === 'scaled' ? { ...RED, paths: [[10, 10, 50, 60, 100, 100]] } : expected);
	});
}

test('curves become points close enough for the Zotero eraser', async () => {
	let bytes = await makePDF(doc => [ink({ AP: appearance(doc, '2 w 1 0 0 RG 10 10 m 10 60 60 100 100 100 c S') })]);
	let [path] = (await analyzePDF(bytes)).marks[0].paths;
	assert.deepEqual([path.slice(0, 2), path.slice(-2)], [[10, 10], [100, 100]]);
	for (let i = 2; i < path.length; i += 2) {
		assert.ok(Math.hypot(path[i] - path[i - 2], path[i + 1] - path[i - 1]) < 2);
	}
});

for (let [name, content, reason, extra] of [
	['empty', '', 'unsupported appearance'],
	['two colors', `${STROKE} 0 0 1 RG 10 90 m 20 90 l S`, 'several colors in one mark'],
	['filled shape', '1 0 0 rg 10 10 m 50 60 l 100 100 l f', 'drawing differs from its stored points'],
	['line and filled shape', `${STROKE} 1 0 0 rg 10 10 m 50 60 l 100 100 l f`, 'unsupported appearance'],
	['filled shape with a border', '1 0 0 RG 1 0 0 rg 2 w 10 10 m 50 60 l 100 100 l B', 'unsupported appearance'],
	['image', '/Im0 Do', 'unsupported appearance'],
	['unpainted path', '10 10 m 100 100 l', 'unsupported appearance'],
	['dashes', STROKE.replace(' S', ' [3 2] 0 d S'), 'dashed ink'],
	['transparent state', `/G0 gs ${STROKE}`, 'transparent ink', { Resources: { ExtGState: { G0: { CA: 0.4 } } } }],
	['blended state', `/G0 gs ${STROKE}`, 'blended ink', { Resources: { ExtGState: { G0: { BM: 'Multiply' } } } }],
	['stretched', STROKE, 'stretched appearance', { BBox: [0, 0, 100, 200] }],
	['partly clipped', `5 5 50 50 re W n ${STROKE}`, 'clipped ink'],
	['drawn rectangle', '2 w 1 0 0 RG 10 10 50 50 re S', 'unsupported appearance'],
	['CMYK profile', APPLE, 'unsupported color', doc => profile(doc, 4)],
	['outside its box', STROKE.replace('50 60', '50 160'), 'invalid ink bounds'],
]) {
	test(`skips appearance: ${name}`, async () => {
		await assertSkipped(await makePDF(doc => [ink({
			AP: appearance(doc, content, typeof extra === 'function' ? extra(doc) : extra),
		})]), reason);
	});
}

for (let [name, extra, expected] of [
	['default width', { BS: null }, { width: 1 }],
	['border array', { BS: null, Border: [0, 0, 3] }, { width: 3 }],
	['a dot', { InkList: [[10, 10, 20, 20], [30, 30]] }, { paths: [[10, 10, 20, 20], [30, 30, 30, 30]] }],
	['past the page edge', { Rect: [0, 0, 900, 900], InkList: [[10, 10, 210, 10]] }, { paths: [[10, 10, 210, 10]] }],
]) {
	test(`accepts ink without an appearance: ${name}`, async () => {
		let { marks: [mark], skipped } = await analyzePDF(await makePDF(() => [ink(extra)]));
		assert.deepEqual(skipped, []);
		assert.deepEqual(mark, { ...mark, ...expected });
	});
}

test('long ink becomes several marks that Zotero can sync, without gaps', async () => {
	let line = Array.from({ length: 30000 }, (_, i) => 10 + (i % 90));
	let { marks } = await convertPDF(await makePDF(() => [ink({ InkList: [line, [10, 10, 20, 20]], Contents: str('note') })]));
	assert.ok(marks.length > 1);
	assert.deepEqual(marks.map(mark => mark.comment), ['note', ...Array(marks.length - 1).fill('')]);
	for (let { pageIndex, width, paths } of marks) {
		assert.ok(JSON.stringify({ pageIndex, width, paths }).length <= 65000);
	}
	let pieces = marks.flatMap(mark => mark.paths);
	assert.deepEqual(pieces.pop(), [10, 10, 20, 20]);
	assert.deepEqual(pieces.flatMap((piece, i) => (i ? piece.slice(2) : piece)), line);
	assert.ok(pieces.every((piece, i) => !i || piece[1] === pieces[i - 1].at(-1)));
});

// Corners of the visible page, in PDF points, and where Zotero shows them from the bottom left.
for (let [name, change, size, corners] of [
	['rotated 90', page => page.setRotation(degrees(90)), [300, 200], [[0, 0, 0, 200], [200, 300, 300, 0]]],
	['rotated 180', page => page.setRotation(degrees(180)), [200, 300], [[0, 0, 200, 300], [200, 300, 0, 0]]],
	['rotated -90', page => page.setRotation(degrees(-90)), [300, 200], [[0, 0, 300, 0], [200, 300, 0, 200]]],
	['cropped', page => page.setCropBox(10, 20, 150, 160), [150, 160], [[10, 20, 0, 0], [160, 180, 150, 160]]],
	['cropped and rotated', (page) => { page.setCropBox(10, 20, 150, 160); page.setRotation(degrees(90)); },
		[160, 150], [[10, 20, 0, 150], [160, 180, 160, 0]]],
	['moved origin', page => page.setMediaBox(-10, 0, 210, 300), [210, 300], [[-10, 0, 0, 0]]],
]) {
	test(`keeps PDF coordinates on a page: ${name}`, async () => {
		let { marks, pages: [page] } = await analyzePDF(await makePDF(doc => (change(doc.getPage(0)), [ink()])));
		assert.deepEqual(marks[0].paths, LINE);
		assert.deepEqual([page.width, page.height], size);
		for (let [x, y, left, bottom] of corners) assert.deepEqual(transform(page.toView, x, y), [left, bottom]);
	});
}

test('skips ink on a page with scaled units', async () => {
	await assertSkipped(await makePDF((doc, page) => {
		page.node.set(PDFName.of('UserUnit'), doc.context.obj(2));
		return [ink()];
	}), 'scaled page units');
});

test('a page listed twice does not block the rest of the file', async () => {
	let doc = await PDFDocument.create();
	let pages = [doc.addPage([200, 300]), doc.addPage([200, 300])];
	for (let page of pages) page.node.set(PDFName.of('Annots'), doc.context.obj([ink()]));
	let tree = doc.catalog.Pages();
	tree.Kids().push(pages[1].ref);
	tree.set(PDFName.of('Count'), doc.context.obj(3));
	let { marks, skipped } = await analyzePDF(await doc.save({ useObjectStreams: false }));
	assert.deepEqual(marks.map(mark => mark.pageIndex), [0]);
	assert.deepEqual(skipped.map(item => [item.pageIndex, item.reason]), [[1, 'page appears twice'], [2, 'page appears twice']]);
});

test('pen pressure becomes one line with the average width', async () => {
	let content = '1 0 0 RG 1 w 10 10 m 10 10 l S 1 w 10 10 m 20 10 l S 3 w 20 10 m 50 10 l S 2 w 60 60 m 70 60 l S';
	let bytes = await makePDF(doc => [ink({ InkList: null, C: null, BS: null, AP: appearance(doc, content) })]);
	let { marks: [mark] } = await analyzePDF(bytes);
	assert.deepEqual(mark.paths, [[10, 10, 20, 10, 50, 10], [60, 60, 70, 60]]);
	assert.equal(mark.width, 2.4);
	assert.equal(mark.evenWidth, true);
});

// PDF Expert and Drawboard fill the outline of the line instead of stroking it.
test('a filled outline becomes its stored line with the width of the outline', async () => {
	let read = async (content, extra) => {
		let bytes = await makePDF(doc => [ink({ InkList: [[10, 50, 90, 50]], BS: { W: 9 }, AP: appearance(doc, content), ...extra })]);
		return analyzePDF(bytes);
	};
	let outline = '0 0 1 rg 10 47 m 90 47 l 94 47 94 53 90 53 c 10 53 l 6 53 6 47 10 47 c';
	for (let paint of ['f', 'h f*', 'h 0 0 1 RG 0 w B*']) {
		let { marks: [mark] } = await read(`${outline} ${paint}`, { BE: { S: 'S' } });
		assert.deepEqual([mark.paths, mark.color, mark.evenWidth], [[[10, 50, 90, 50]], '#0000ff', undefined]);
		assert.ok(Math.abs(mark.width - 6) < 0.1);
	}
	// The second outline is a hole with f*, but only covers the first one again with f.
	let twice = '10 47 m 90 47 l 90 53 l 10 53 l h 40 47 m 60 47 l 60 53 l 40 53 l h';
	assert.equal((await read(`${twice} f`)).marks.length, 1);
	for (let paint of ['f*', '0 w B*']) {
		assert.deepEqual((await read(`${twice} ${paint}`)).skipped, [{ pageIndex: 0, reason: 'unsupported appearance' }]);
	}
	let taper = await read('10 49 m 40 48 l 70 47 l 90 45 l 90 55 l 70 53 l 40 52 l 10 51 l f');
	assert.equal(taper.marks[0].evenWidth, true);
	// Some pens store a line that is not in the middle of its drawing.
	let aside = await read('10 49.5 m 90 49.5 l 90 53 l 10 53 l f');
	assert.ok(Math.abs(aside.marks[0].width - 3.5) < 0.2, `width ${aside.marks[0].width}`);

	let reason = 'drawing differs from its stored points';
	let loop = { InkList: [[10, 10, 90, 10, 90, 90, 10, 90, 10, 10]] };
	for (let [content, extra] of [
		['10 67 m 90 67 l 90 73 l 10 73 l f'], // elsewhere
		['10 47 m 50 47 l 50 53 l 10 53 l f'], // half of the line
		['8 8 m 92 8 l 92 92 l 8 92 l f', loop], // a filled square, not a line around it
	]) assert.deepEqual((await read(content, extra)).skipped, [{ pageIndex: 0, reason }]);
	assert.equal((await read('8 8 m 92 8 l 92 92 l 8 92 l h 12 12 m 12 88 l 88 88 l 88 12 l h f', loop)).marks.length, 1);
});

test('a line drawn as many overlapping outlines, as GoodNotes does, is recovered with its width', async () => {
	let points = Array.from({ length: 81 }, (_, i) => [90 - 30 * Math.sin(i / 27), 50 - 30 * Math.cos(i / 27)]);
	let edge = (i, radius) => `${90 - radius * Math.sin(i / 27)} ${50 - radius * Math.cos(i / 27)}`;
	// Each piece goes around ten steps of the line, and starts three steps before the last one ends.
	let pieces = [];
	for (let start = 0; start < 78; start += 7) {
		let steps = Array.from({ length: Math.min(11, 81 - start) }, (_, i) => start + i);
		let around = [...steps.map(i => edge(i, 28)), ...steps.reverse().map(i => edge(i, 32))];
		pieces.push(`${around.join(' l ').replace(' l ', ' m ')} l h`);
	}
	let read = async (list) => {
		let bytes = await makePDF(doc => [ink({ InkList: [list.flat()], AP: appearance(doc, `${pieces.join(' ')} f`) })]);
		return analyzePDF(bytes);
	};
	let { marks: [mark], skipped } = await read(points);
	assert.deepEqual(skipped, []);
	assert.ok(Math.abs(mark.width - 4) < 0.2, `width ${mark.width}`);

	// Pens leave no paint where they barely touch the page.
	let [x, y] = points.at(-1);
	assert.equal((await read([...points, [x + 2, y]])).marks.length, 1);
	assert.equal((await read([...points, [x + 9, y]])).marks.length, 0);
});

test('a line with an erased part stays in two pieces', async () => {
	let read = async (InkList) => {
		let content = '10 47 m 40 47 l 40 53 l 10 53 l h 60 47 m 90 47 l 90 53 l 60 53 l h f';
		return analyzePDF(await makePDF(doc => [ink({ InkList, AP: appearance(doc, content) })]));
	};
	let { marks: [mark] } = await read([[10, 50, 25, 50, 40, 50, 60, 50, 75, 50, 90, 50]]);
	assert.deepEqual(mark.paths, [[10, 50, 25, 50, 40, 50], [60, 50, 75, 50, 90, 50]]);
	assert.equal((await read([[10, 50, 90, 50]])).marks.length, 0);
});

test('marks on pages merged by another tool are recovered', async () => {
	let source = await PDFDocument.load(await makePDF(() => [ink()]));
	let page = source.getPage(0);
	page.node.Annots().lookup(0).set(PDFName.of('P'), page.ref);
	let merged = await PDFDocument.create();
	merged.addPage((await merged.copyPages(source, [0]))[0]);
	let bytes = await merged.save();
	assert.equal((await analyzePDF(bytes)).marks.length, 1);
	assert.deepEqual(await subtypes((await convertPDF(bytes)).bytes), []);
});

test('a reused object number is refused, so deleted marks cannot come back', async () => {
	let bytes = await makePDF((doc) => {
		let old = doc.context.register(doc.context.obj({ Type: 'Annot', Subtype: 'Stamp', Rect: [0, 0, 9, 9] }));
		doc.context.assign(PDFRef.of(old.objectNumber, 1), doc.context.obj({}));
		return [old, ink()];
	});
	await assert.rejects(analyzePDF(bytes), /still contains deleted parts/);
});

test('white correction ink stays in the PDF', async () => {
	await assertSkipped(await makePDF(() => [ink({ C: [1, 1, 1] })]), 'white ink');
});

test('a popup copied from another page does not block its mark', async () => {
	let bytes = await makePDF((doc) => {
		let old = doc.context.register(doc.context.obj(ink()));
		return [ink({ Popup: doc.context.register(doc.context.obj({ Subtype: 'Popup', Rect: [0, 0, 9, 9], Parent: old })) })];
	});
	assert.equal((await convertPDF(bytes)).marks.length, 1);
});

test('a leftover second popup leaves with its mark', async () => {
	let bytes = await makePDF((doc) => {
		let inkRef = doc.context.nextRef();
		let popups = [0, 1].map(() => doc.context.register(doc.context.obj({ Subtype: 'Popup', Rect: [0, 0, 9, 9], Parent: inkRef })));
		doc.context.assign(inkRef, doc.context.obj(ink({ Popup: popups[1] })));
		return [inkRef, ...popups];
	});
	let { bytes: output, marks } = await convertPDF(bytes);
	assert.equal(marks.length, 1);
	assert.deepEqual(await subtypes(output), []);
});

async function assertRefused(bytes, message) {
	await assert.rejects(analyzePDF(bytes), message);
	await assert.rejects(convertPDF(bytes), message);
}

test('refuses signed files', async () => {
	await assertRefused(await makePDF(doc => [ink(), {
		Subtype: 'Widget', FT: 'Sig', V: doc.context.register(doc.context.obj({ Type: 'Sig', ByteRange: [0, 1, 2, 3] })),
	}]), /signature/);
	await assertRefused(await makePDF((doc) => {
		doc.catalog.set(PDFName.of('AcroForm'), doc.context.obj({ Fields: [], SigFlags: 3 }));
		return [ink()];
	}), /signature/);
});

test('refuses encrypted files', async () => {
	let doc = await PDFDocument.create();
	doc.addPage();
	doc.context.trailerInfo.Encrypt = doc.context.register(doc.context.obj({ Filter: 'Standard', V: 1 }));
	await assertRefused(await doc.save({ useObjectStreams: false }), /encrypted/);
	await assertRefused(await doc.save({ useObjectStreams: true }), /encrypted/);
});

test('refuses damaged files', async () => {
	await assertRefused(new Uint8Array([1, 2, 3]), /could not be read/);
	await assertRefused(await makePDF((doc) => {
		doc.catalog.Pages().set(PDFName.of('Count'), doc.context.obj(2));
		return [ink()];
	}), /damaged/);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { PDFDocument, PDFHexString, PDFName, PDFRawStream, degrees } from 'pdf-lib';
import { analyzePDF, convertPDF } from '../src/pdf.js';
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
		pages: [{ width: 612, height: 792 }],
		marks: [
			{ pageIndex: 0, paths: [[114, 691.5, 159.75, 631.5]], width: 20, color: '#45f554', author: '', comment: '' },
			{ pageIndex: 0, paths: [[293.54, 407.57, 463.61, 198.11]], width: 15, color: '#ed29e3', author: '', comment: '' },
			{ pageIndex: 0, paths: [[408.75, 684, 454.5, 624]], width: 10, color: '#000000', author: '', comment: '' },
		],
		skipped: [{ pageIndex: 0, reason: 'transparent ink' }, { pageIndex: 0, reason: 'transparent ink' }],
	});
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
	['no width', { BS: {} }, 'missing or invalid width'],
	['no border', { BS: null }, 'missing or invalid width'],
	['zero width', { BS: { W: 0 } }, 'missing or invalid width'],
	['CMYK', { C: [0, 0, 0, 1] }, 'unsupported color'],
	['no color', { C: [] }, 'unsupported color'],
	['color out of range', { C: [255, 0, 0] }, 'unsupported color'],
	['no paths', { InkList: [] }, 'invalid ink paths'],
	['odd coordinates', { InkList: [[10, 10, 20]] }, 'invalid ink paths'],
	['single point', { InkList: [[10, 10, 20, 20], [30, 30]] }, 'invalid ink paths'],
	['non-numeric point', { InkList: [[10, 10, 20, 'x']] }, 'invalid ink paths'],
	['outside its box', { Rect: [5, 5, 50, 50] }, 'invalid ink bounds'],
	['outside the page', { Rect: [0, 0, 900, 900], InkList: [[10, 10, 900, 900]] }, 'ink outside the page'],
	['optional content', { OC: { Type: 'OCG' } }, 'unsupported ink feature'],
	['Zotero key', { 'Zotero:Key': str('ABCD2345') }, 'already a Zotero annotation'],
	['Zotero name', { NM: str('Zotero-ABCD2345') }, 'already a Zotero annotation'],
	['too long for Zotero', { InkList: [Array(20000).fill(50.123)] }, 'ink is too long'],
	['stamp', { Subtype: 'Stamp' }, 'unsupported annotation type: Stamp'],
]) {
	test(`skips ink: ${name}`, async () => {
		await assertSkipped(await makePDF(() => [ink(extra)]), reason);
	});
}

for (let [name, content, extra] of [
	['straight lines', STROKE],
	['smooth curves', '2 w 1 0 0 RG 10 10 m 23 27 37 45 50 60 c 66 74 83 87 100 100 c S'],
	['local origin', 'q 1 0 0 1 -5 -5 cm 2 w 1 0 0 RG [] 0 d 10 10 m 50 60 l 100 100 l S Q', { BBox: [0, 0, 100, 100] }],
	['opaque state', `/G0 gs ${STROKE}`, { Resources: { ExtGState: { G0: { CA: 1, ca: 1, BM: 'Normal' } } } }],
]) {
	test(`accepts appearance: ${name}`, async () => {
		let { marks, skipped } = await analyzePDF(await makePDF(doc => [ink({ AP: appearance(doc, content, extra) })]));
		assert.deepEqual(skipped, []);
		assert.equal(marks.length, 1);
	});
}

const MISMATCH = 'appearance does not match the ink';
for (let [name, content, reason, extra] of [
	['empty', '', MISMATCH],
	['other color', STROKE.replace('1 0 0 RG', '0 0 1 RG'), MISMATCH],
	['other width', STROKE.replace('2 w', '9 w'), MISMATCH],
	['other shape', STROKE.replace('50 60', '50 20'), MISMATCH],
	['shorter line', '2 w 1 0 0 RG 10 10 m 50 60 l S', MISMATCH],
	['extra stroke', `${STROKE} 10 90 m 20 90 l S`, MISMATCH],
	['filled shape', '1 0 0 rg 10 10 m 50 60 l 100 100 l f', 'unsupported appearance'],
	['image', '/Im0 Do', 'unsupported appearance'],
	['unpainted path', '10 10 m 100 100 l', 'unsupported appearance'],
	['dashes', STROKE.replace(' S', ' [3 2] 0 d S'), 'dashed ink'],
	['transparent state', `/G0 gs ${STROKE}`, 'transparent ink', { Resources: { ExtGState: { G0: { CA: 0.4 } } } }],
	['blended state', `/G0 gs ${STROKE}`, 'blended ink', { Resources: { ExtGState: { G0: { BM: 'Multiply' } } } }],
	['scaled', STROKE, 'scaled appearance', { BBox: [0, 0, 200, 200] }],
]) {
	test(`skips appearance: ${name}`, async () => {
		await assertSkipped(await makePDF(doc => [ink({ AP: appearance(doc, content, extra) })]), reason);
	});
}

for (let [name, change, reason] of [
	['rotated', page => page.setRotation(degrees(90)), 'rotated page'],
	['cropped', page => page.setCropBox(10, 10, 150, 150), 'cropped page'],
	['moved origin', page => page.setMediaBox(-10, 0, 210, 300), 'page origin is not zero'],
	['scaled units', (page, doc) => page.node.set(PDFName.of('UserUnit'), doc.context.obj(2)), 'scaled page units'],
]) {
	test(`skips ink on a page: ${name}`, async () => {
		await assertSkipped(await makePDF((doc, page) => (change(page, doc), [ink()])), reason);
	});
}

async function assertRefused(bytes, message) {
	await assert.rejects(analyzePDF(bytes), message);
	await assert.rejects(convertPDF(bytes), message);
}

test('refuses signed files', async () => {
	await assertRefused(await makePDF(doc => [ink(), {
		Subtype: 'Widget', FT: 'Sig', V: doc.context.register(doc.context.obj({ Type: 'Sig', ByteRange: [0, 1, 2, 3] })),
	}]), /Signed/);
	await assertRefused(await makePDF((doc) => {
		doc.catalog.set(PDFName.of('AcroForm'), doc.context.obj({ Fields: [], SigFlags: 3 }));
		return [ink()];
	}), /Signed/);
});

test('refuses encrypted files', async () => {
	let doc = await PDFDocument.create();
	doc.addPage();
	doc.context.trailerInfo.Encrypt = doc.context.register(doc.context.obj({ Filter: 'Standard', V: 1 }));
	await assertRefused(await doc.save({ useObjectStreams: false }), /Encrypted/);
	await assertRefused(await doc.save({ useObjectStreams: true }), /Encrypted/);
});

test('refuses damaged files', async () => {
	await assertRefused(new Uint8Array([1, 2, 3]), Error);
	await assertRefused(await makePDF((doc) => {
		doc.catalog.Pages().set(PDFName.of('Count'), doc.context.obj(2));
		return [ink()];
	}), /Damaged/);
});

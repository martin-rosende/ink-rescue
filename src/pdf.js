import {
	PDFArray, PDFDict, PDFDocument, PDFHexString, PDFName, PDFNumber, PDFPageLeaf,
	PDFRawStream, PDFRef, PDFStream, PDFString, ParseSpeeds, decodePDFRawStream,
} from 'pdf-lib';

// Zotero refuses to sync an annotation whose serialized position is longer than this.
const MAX_POSITION_LENGTH = 65000;
const PRINT_FLAG = 4;
const APPEND_ONLY = 2;
const IDENTITY = [1, 0, 0, 1, 0, 0];
// Drawn marks that Zotero cannot edit and we do not convert, reported so the preview is honest.
const OTHER_MARKS = ['Stamp', 'FreeText', 'Line', 'Square', 'Circle', 'Polygon', 'PolyLine'];

class Skip extends Error {}

function need(condition, reason) {
	if (!condition) throw new Skip(reason);
}

const get = (dict, key) => dict.lookup(PDFName.of(key));
const nameOf = value => (value instanceof PDFName ? value.decodeText() : undefined);
const close = (a, b, tolerance = 0.01) => Math.abs(a - b) <= tolerance;
const round = n => Math.round(n * 1000) / 1000;

function text(value) {
	if (!(value instanceof PDFString || value instanceof PDFHexString)) return '';
	let bytes = value.asBytes();
	let isUTF8 = bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf;
	// pdf-lib does not know the UTF-8 strings of PDF 2.0
	let decoded = isUTF8
		? decodeURIComponent(Array.from(bytes.subarray(3), b => '%' + b.toString(16).padStart(2, '0')).join(''))
		: value.decodeText();
	return decoded.replace(/\r\n?/g, '\n');
}

function numbers(value, reason) {
	need(value instanceof PDFArray, reason);
	return Array.from({ length: value.size() }, (_, i) => {
		let item = value.lookup(i);
		need(item instanceof PDFNumber && Number.isFinite(item.asNumber()), reason);
		return item.asNumber();
	});
}

function box(value, reason) {
	let n = numbers(value, reason);
	need(n.length === 4, reason);
	return [Math.min(n[0], n[2]), Math.min(n[1], n[3]), Math.max(n[0], n[2]), Math.max(n[1], n[3])];
}

function hasEncryptKey(bytes) {
	let key = Array.from('/Encrypt', c => c.charCodeAt(0));
	for (let i = bytes.indexOf(key[0]); i !== -1; i = bytes.indexOf(key[0], i + 1)) {
		let next = String.fromCharCode(bytes[i + key.length]);
		if (key.every((c, j) => bytes[i + j] === c) && !/[A-Za-z0-9]/.test(next)) return true;
	}
	return false;
}

/** Load the file, refuse signed or damaged documents, and count references to every object. */
async function open(bytes) {
	// Checked on raw bytes: pdf-lib can lose the key when a file has several cross-reference sections.
	if (hasEncryptKey(bytes)) throw new Error('Encrypted PDFs are not supported');
	// Copied because Zotero can pass an array from another window, which pdf-lib rejects.
	let doc = await PDFDocument.load(new Uint8Array(bytes), {
		updateMetadata: false,
		throwOnInvalidObject: true,
		// Other speeds need setTimeout, which some Zotero scopes do not have.
		parseSpeed: ParseSpeeds.Fastest,
	});

	let refCounts = new Map();
	let stack = doc.context.enumerateIndirectObjects().map(([, object]) => object);
	while (stack.length) {
		let object = stack.pop();
		if (object instanceof PDFStream) object = object.dict;
		if (object instanceof PDFRef) {
			refCounts.set(object, (refCounts.get(object) ?? 0) + 1);
		}
		else if (object instanceof PDFArray) {
			for (let item of object.asArray()) stack.push(item);
		}
		else if (object instanceof PDFDict) {
			let signed = object.has(PDFName.of('ByteRange'))
				|| (nameOf(get(object, 'FT')) === 'Sig' && get(object, 'V'));
			if (signed) throw new Error('Signed PDFs are not supported');
			for (let item of object.values()) stack.push(item);
		}
	}
	let form = get(doc.catalog, 'AcroForm');
	let sigFlags = form instanceof PDFDict ? get(form, 'SigFlags') : undefined;
	if (get(doc.catalog, 'Perms') || (sigFlags instanceof PDFNumber && sigFlags.asNumber() & APPEND_ONLY)) {
		throw new Error('Signed PDFs are not supported');
	}

	let pages = doc.getPages();
	// pdf-lib silently ignores broken pages, which would shift every later page index.
	if (!pages.length || pages.length !== doc.catalog.Pages().Count().asNumber()
		|| new Set(pages.map(page => page.ref)).size !== pages.length
		|| !pages.every(page => page.node instanceof PDFPageLeaf)) {
		throw new Error('Damaged PDF page list');
	}
	return { doc, pages, refCounts };
}

function pageProblem(page, media) {
	let crop = page.node.CropBox();
	let unit = get(page.node, 'UserUnit');
	if (page.getRotation().angle % 360 !== 0) return 'rotated page';
	if (crop && !box(crop, 'invalid page box').every((n, i) => close(n, media[i]))) return 'cropped page';
	if (!close(media[0], 0) || !close(media[1], 0)) return 'page origin is not zero';
	if (unit && !(unit instanceof PDFNumber && unit.asNumber() === 1)) return 'scaled page units';
	return null;
}

/** RGB components from 0 to 1. */
function rgb(components) {
	need((components.length === 1 || components.length === 3)
		&& components.every(n => n >= 0 && n <= 1), 'unsupported color');
	return components.length === 1 ? Array(3).fill(components[0]) : components;
}

const hex = color => '#' + color.map(n => Math.round(n * 255).toString(16).padStart(2, '0')).join('');

/** Apply matrix m first, then n. */
const multiply = (m, n) => [
	m[0] * n[0] + m[1] * n[2], m[0] * n[1] + m[1] * n[3],
	m[2] * n[0] + m[3] * n[2], m[2] * n[1] + m[3] * n[3],
	m[4] * n[0] + m[5] * n[2] + n[4], m[4] * n[1] + m[5] * n[3] + n[5],
];
const transform = (m, x, y) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];

/** Matrix from appearance coordinates to the page (PDF 32000-1, 12.5.5). */
function appearanceMatrix(form, rect) {
	let reason = 'unsupported appearance';
	let bbox = box(get(form, 'BBox'), reason);
	let matrixArray = get(form, 'Matrix');
	let matrix = matrixArray ? numbers(matrixArray, reason) : IDENTITY;
	need(matrix.length === 6, reason);
	let corners = [[0, 1], [0, 3], [2, 1], [2, 3]].map(([x, y]) => transform(matrix, bbox[x], bbox[y]));
	let xs = corners.map(p => p[0]);
	let ys = corners.map(p => p[1]);
	let [left, bottom] = [Math.min(...xs), Math.min(...ys)];
	let sx = (rect[2] - rect[0]) / (Math.max(...xs) - left);
	let sy = (rect[3] - rect[1]) / (Math.max(...ys) - bottom);
	need(Number.isFinite(sx) && Number.isFinite(sy), reason);
	return multiply(matrix, [sx, 0, 0, sy, rect[0] - left * sx, rect[1] - bottom * sy]);
}

function checkGraphicsState(form, name) {
	let resources = get(form, 'Resources');
	let states = resources instanceof PDFDict ? get(resources, 'ExtGState') : undefined;
	let state = states instanceof PDFDict ? states.lookup(PDFName.of(name)) : undefined;
	need(state instanceof PDFDict, 'unsupported appearance');
	for (let key of state.keys()) {
		let value = state.lookup(key);
		switch (key.decodeText()) {
			case 'CA':
			case 'ca':
				need(value instanceof PDFNumber && value.asNumber() === 1, 'transparent ink');
				break;
			case 'BM':
				need(['Normal', 'Compatible'].includes(nameOf(value)), 'blended ink');
				break;
			case 'SMask':
				need(nameOf(value) === 'None', 'transparent ink');
				break;
			case 'Type': case 'AIS': case 'LC': case 'LJ': case 'ML': case 'SA':
				break;
			default:
				need(false, 'unsupported appearance');
		}
	}
}

/** Read an appearance made only of plain stroked lines. Anything else is refused. */
function readAppearance(form, rect) {
	need(form instanceof PDFRawStream && !get(form.dict, 'OC'), 'unsupported appearance');
	let base = appearanceMatrix(form.dict, rect);
	let bytes = decodePDFRawStream(form).decode();
	let source = '';
	for (let byte of bytes) source += String.fromCharCode(byte);
	need(!/[(<]/.test(source), 'unsupported appearance');
	let tokens = source.replace(/%[^\r\n]*/g, ' ').replace(/[[\]]/g, ' $& ').replace(/\//g, ' /')
		.split(/[\s\0]+/).filter(Boolean);

	let state = { ctm: IDENTITY, width: 1, color: [0, 0, 0] };
	let saved = [];
	let strokes = [];
	let paths = [];
	let args = [];
	let current;

	let take = (count) => {
		need(args.length === count, 'unsupported appearance');
		let values = args.map(Number);
		need(values.every(Number.isFinite), 'unsupported appearance');
		return values;
	};
	let point = (x, y) => transform(multiply(state.ctm, base), x, y);
	let curve = (a, b, end) => {
		need(paths.length, 'unsupported appearance');
		for (let t of [0.25, 0.5, 0.75, 1]) {
			let u = 1 - t;
			paths.at(-1).push([0, 1].map(i => u ** 3 * current[i] + 3 * u * u * t * a[i]
				+ 3 * u * t * t * b[i] + t ** 3 * end[i]));
		}
		current = end;
	};

	for (let token of tokens) {
		if (/^[-+.\d/[\]]/.test(token)) {
			args.push(token);
			continue;
		}
		let n;
		switch (token) {
			case 'q': take(0); saved.push({ ...state }); break;
			case 'Q': take(0); need(saved.length, 'unsupported appearance'); state = saved.pop(); break;
			case 'cm': state.ctm = multiply(take(6), state.ctm); break;
			case 'w': [state.width] = take(1); break;
			case 'G': state.color = rgb(take(1)); break;
			case 'RG': state.color = rgb(take(3)); break;
			case 'g': case 'J': case 'j': case 'M': case 'i': take(1); break;
			case 'rg': take(3); break;
			case 'd': need(/^\[ \] 0(\.0*)?$/.test(args.join(' ')), 'dashed ink'); break;
			case 'gs':
				need(args.length === 1 && args[0][0] === '/', 'unsupported appearance');
				checkGraphicsState(form.dict, args[0].slice(1));
				break;
			case 'm': current = point(...take(2)); paths.push([current]); break;
			case 'l':
				current = point(...take(2));
				need(paths.length, 'unsupported appearance');
				paths.at(-1).push(current);
				break;
			case 'c': n = take(6); curve(point(n[0], n[1]), point(n[2], n[3]), point(n[4], n[5])); break;
			case 'v': n = take(4); curve(current, point(n[0], n[1]), point(n[2], n[3])); break;
			case 'y': n = take(4); curve(point(n[0], n[1]), point(n[2], n[3]), point(n[2], n[3])); break;
			case 'S': {
				take(0);
				let matrix = multiply(state.ctm, base);
				need([0, 1, 2, 3].every(i => close(matrix[i], IDENTITY[i], 0.02)), 'scaled appearance');
				for (let path of paths) strokes.push({ path, width: state.width, color: state.color });
				paths = [];
				break;
			}
			default: need(false, 'unsupported appearance');
		}
		args = [];
	}
	need(!paths.length && !args.length, 'unsupported appearance');
	return strokes;
}

function distance([x, y], [x1, y1], [x2, y2]) {
	let [dx, dy] = [x2 - x1, y2 - y1];
	let length = dx * dx + dy * dy;
	let t = length ? Math.max(0, Math.min(1, ((x - x1) * dx + (y - y1) * dy) / length)) : 0;
	return Math.hypot(x - x1 - t * dx, y - y1 - t * dy);
}

/** True if every point lies near the line. Starts at the last match, since both run in the same order. */
function follows(points, line, tolerance) {
	let segments = line.length - 1;
	let last = 0;
	return points.every((point) => {
		for (let step = 0; step < segments; step++) {
			let i = (last + step) % segments;
			if (distance(point, line[i], line[i + 1]) <= tolerance) {
				last = i;
				return true;
			}
		}
		return false;
	});
}

/** The stored points can differ from what the page shows. Convert only when both agree. */
function checkAppearance(annot, mark, color, rect) {
	let appearances = get(annot, 'AP');
	if (!appearances) return;
	need(appearances instanceof PDFDict, 'unsupported appearance');
	let strokes = readAppearance(get(appearances, 'N'), rect);
	let tolerance = Math.max(mark.width / 2, 0.5);
	need(strokes.length === mark.paths.length, 'appearance does not match the ink');
	strokes.forEach((stroke, i) => {
		let points = [];
		for (let j = 0; j < mark.paths[i].length; j += 2) points.push(mark.paths[i].slice(j, j + 2));
		need(close(stroke.width, mark.width, 0.02)
			&& stroke.color.every((n, c) => close(n, color[c]))
			&& follows(stroke.path, points, tolerance)
			&& follows(points, stroke.path, tolerance), 'appearance does not match the ink');
	});
}

/** Return the popup window that belongs to this ink, after checking that nothing else uses either. */
function checkLinks(annot, ref, annots, refCounts) {
	let reason = 'linked to other objects';
	let expected = 1;
	let popupRef = annot.get(PDFName.of('Popup'));
	if (popupRef) {
		let popup = get(annot, 'Popup');
		need(ref && popupRef instanceof PDFRef && popup instanceof PDFDict
			&& nameOf(get(popup, 'Subtype')) === 'Popup'
			&& popup.get(PDFName.of('Parent')) === ref, reason);
		let listed = annots.asArray().filter(item => item === popupRef).length;
		need(listed <= 1 && refCounts.get(popupRef) === 1 + listed, reason);
		expected = 2;
	}
	need(!ref || refCounts.get(ref) === expected, reason);
	return popupRef;
}

function readInk(annot, pageIndex, [, , pageWidth, pageHeight]) {
	let flags = get(annot, 'F');
	need(!flags || (flags instanceof PDFNumber && !(flags.asNumber() & ~PRINT_FLAG)), 'hidden or locked ink');
	for (let key of ['A', 'AA', 'AS', 'BE', 'IRT', 'OC', 'Path']) {
		need(!get(annot, key), 'unsupported ink feature');
	}
	for (let key of ['CA', 'ca']) {
		let alpha = get(annot, key);
		need(!alpha || (alpha instanceof PDFNumber && alpha.asNumber() === 1), 'transparent ink');
	}
	let blend = get(annot, 'BM');
	need(!blend || nameOf(blend) === 'Normal', 'blended ink');

	let border = get(annot, 'BS');
	let widthValue = border instanceof PDFDict ? get(border, 'W') : undefined;
	need(widthValue instanceof PDFNumber && round(widthValue.asNumber()) > 0
		&& Number.isFinite(widthValue.asNumber()), 'missing or invalid width');
	let style = get(border, 'S');
	need(!style || nameOf(style) === 'S', 'unsupported line style');
	let color = rgb(numbers(get(annot, 'C'), 'unsupported color'));

	let inkList = get(annot, 'InkList');
	need(inkList instanceof PDFArray && inkList.size(), 'invalid ink paths');
	let paths = Array.from({ length: inkList.size() }, (_, i) =>
		numbers(inkList.lookup(i), 'invalid ink paths').map(round));
	need(paths.every(path => path.length >= 4 && path.length % 2 === 0), 'invalid ink paths');

	let rect = box(get(annot, 'Rect'), 'invalid ink bounds');
	let inside = (n, axis, min, max) => n >= min[axis] - 0.5 && n <= max[axis] + 0.5;
	for (let path of paths) {
		need(path.every((n, i) => inside(n, i % 2, [0, 0], [pageWidth, pageHeight])), 'ink outside the page');
		need(path.every((n, i) => inside(n, i % 2, rect, rect.slice(2))), 'invalid ink bounds');
	}

	let comment = text(get(annot, 'Contents'));
	need(comment || !get(annot, 'RC'), 'unsupported rich text comment');
	let mark = {
		pageIndex, paths, width: round(widthValue.asNumber()), color: hex(color),
		author: text(get(annot, 'T')), comment,
	};
	need(JSON.stringify({ pageIndex, width: mark.width, paths }).length <= MAX_POSITION_LENGTH, 'ink is too long');
	checkAppearance(annot, mark, color, rect);
	return mark;
}

const isZotero = annot => text(get(annot, 'NM')).startsWith('Zotero-')
	|| annot.keys().some(key => key.decodeText().startsWith('Zotero:'));

async function scan(bytes) {
	let { doc, pages, refCounts } = await open(bytes);
	let result = { pages: [], marks: [], skipped: [] };
	let removals = [];

	pages.forEach((page, pageIndex) => {
		let media = box(page.node.MediaBox(), 'invalid page box');
		result.pages.push({ width: media[2] - media[0], height: media[3] - media[1] });
		let annots = page.node.Annots();
		if (!annots) return;
		let problem = pageProblem(page, media);
		let annotsRef = page.node.get(PDFName.of('Annots'));
		if (annotsRef instanceof PDFRef && refCounts.get(annotsRef) !== 1) problem ??= 'linked to other objects';

		for (let i = 0; i < annots.size(); i++) {
			let annot = annots.lookup(i);
			if (!(annot instanceof PDFDict)) continue;
			let type = nameOf(get(annot, 'Subtype'));
			if (type !== 'Ink' && !OTHER_MARKS.includes(type)) continue;
			try {
				need(!isZotero(annot), 'already a Zotero annotation');
				need(type === 'Ink', `unsupported annotation type: ${type}`);
				need(!problem, problem);
				let entry = annots.get(i);
				let popup = checkLinks(annot, entry instanceof PDFRef ? entry : null, annots, refCounts);
				result.marks.push(readInk(annot, pageIndex, media));
				removals.push({ annots, entries: [entry, popup] });
			}
			catch (error) {
				result.skipped.push({
					pageIndex,
					reason: error instanceof Skip ? error.message : 'unreadable annotation',
				});
			}
		}
	});
	return { doc, result, removals };
}

/** Find the pen marks that can be converted. Throws if the whole file must be refused. */
export async function analyzePDF(bytes) {
	return (await scan(bytes)).result;
}

/** Return a copy of the PDF without the convertible marks, and those marks in analyzePDF order. */
export async function convertPDF(bytes) {
	let { doc, result: { marks }, removals } = await scan(bytes);
	if (!marks.length) return { bytes: new Uint8Array(bytes), marks };
	for (let { annots, entries } of removals) {
		// The popup is the comment window of the mark. Its text is already in mark.comment.
		for (let entry of entries) {
			let index = entry ? annots.asArray().indexOf(entry) : -1;
			if (index !== -1) annots.remove(index);
		}
	}
	return {
		bytes: await doc.save({
			useObjectStreams: false,
			addDefaultPage: false,
			updateFieldAppearances: false,
			objectsPerTick: Infinity,
		}),
		marks,
	};
}

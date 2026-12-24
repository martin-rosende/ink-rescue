import {
	PDFArray, PDFDict, PDFDocument, PDFHexString, PDFName, PDFNumber, PDFPageLeaf,
	PDFRawStream, PDFRef, PDFStream, PDFString, ParseSpeeds, decodePDFRawStream,
} from 'pdf-lib';

// Zotero refuses to sync an annotation whose serialized position is longer than this.
const MAX_POSITION_LENGTH = 65000;
// Always fits in one annotation: a rounded coordinate takes about 10 characters.
const MAX_PATH_NUMBERS = 4000;
const PRINT_FLAG = 4;
const APPEND_ONLY = 2;
const IDENTITY = [1, 0, 0, 1, 0, 0];
// Drawn marks that Zotero cannot edit and we do not convert, reported so the preview is honest.
const OTHER_MARKS = ['Stamp', 'FreeText', 'Line', 'Square', 'Circle', 'Polygon', 'PolyLine'];

class Skip extends Error {}
/** A problem with the whole file, worded for the user. */
class Refusal extends Error {}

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
	if (hasEncryptKey(bytes)) throw new Refusal('Encrypted PDFs are not supported');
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
			if (signed) throw new Refusal('Signed PDFs are not supported');
			for (let item of object.values()) stack.push(item);
		}
	}
	let form = get(doc.catalog, 'AcroForm');
	let sigFlags = form instanceof PDFDict ? get(form, 'SigFlags') : undefined;
	if (get(doc.catalog, 'Perms') || (sigFlags instanceof PDFNumber && sigFlags.asNumber() & APPEND_ONLY)) {
		throw new Refusal('Signed PDFs are not supported');
	}

	let pages = doc.getPages();
	// pdf-lib silently ignores broken pages, which would shift every later page index.
	if (!pages.length || pages.length !== doc.catalog.Pages().Count().asNumber()
		|| !pages.every(page => page.node instanceof PDFPageLeaf)) {
		throw new Refusal('Damaged PDF page list');
	}
	return { doc, pages, refCounts };
}

/** The visible part of the page, and the matrix from PDF points to that page as displayed. */
function readPage(page) {
	let reason = 'invalid page box';
	let media = box(page.node.MediaBox(), reason);
	let crop = page.node.CropBox() ? box(page.node.CropBox(), reason) : media;
	let view = [0, 1, 2, 3].map(i => (i < 2 ? Math.max : Math.min)(media[i], crop[i]));
	if (view[0] >= view[2] || view[1] >= view[3]) view = media;
	let [left, bottom, right, top] = view;
	let [width, height] = [right - left, top - bottom];
	let angle = ((page.getRotation().angle % 360) + 360) % 360;
	let toView = {
		90: [0, -1, 1, 0, 0 - bottom, right],
		180: [-1, 0, 0, -1, right, top],
		270: [0, 1, -1, 0, top, 0 - left],
	}[angle] ?? [1, 0, 0, 1, 0 - left, 0 - bottom];
	let unit = get(page.node, 'UserUnit');
	return {
		view,
		problem: unit && !(unit instanceof PDFNumber && unit.asNumber() === 1) ? 'scaled page units' : null,
		info: angle % 180 ? { width: height, height: width, toView } : { width, height, toView },
	};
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
export const transform = (m, x, y) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];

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

/** Number of components of a gray or RGB color space, or 0. */
function colorSpaceSize(form, name) {
	let resources = get(form, 'Resources');
	let spaces = resources instanceof PDFDict ? get(resources, 'ColorSpace') : undefined;
	let space = (spaces instanceof PDFDict && spaces.lookup(PDFName.of(name))) || PDFName.of(name);
	let type = nameOf(space instanceof PDFArray ? space.lookup(0) : space);
	if (type === 'ICCBased') {
		let profile = space.lookup(1);
		let size = profile instanceof PDFStream ? get(profile.dict, 'N') : undefined;
		return size instanceof PDFNumber && size.asNumber() !== 4 ? size.asNumber() : 0;
	}
	return { DeviceGray: 1, CalGray: 1, DeviceRGB: 3, CalRGB: 3 }[type] ?? 0;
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

	let state = { ctm: IDENTITY, width: 1, color: [0, 0, 0], colorSize: 1 };
	let saved = [];
	let strokes = [];
	let paths = [];
	let args = [];
	let current;
	let rectangle;

	let take = (count) => {
		need(args.length === count, 'unsupported appearance');
		let values = args.map(Number);
		need(values.every(Number.isFinite), 'unsupported appearance');
		return values;
	};
	let point = (x, y) => transform(multiply(state.ctm, base), x, y);
	let curve = (a, b, end) => {
		need(paths.length, 'unsupported appearance');
		let length = Math.hypot(a[0] - current[0], a[1] - current[1]) + Math.hypot(b[0] - a[0], b[1] - a[1])
			+ Math.hypot(end[0] - b[0], end[1] - b[1]);
		// About one point apart, like Zotero's own pen. Its eraser only finds stored points.
		let steps = Math.min(1000, Math.max(1, Math.ceil(length)));
		for (let step = 1; step <= steps; step++) {
			let t = step / steps;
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
			case 'CS':
				need(args.length === 1 && args[0][0] === '/', 'unsupported appearance');
				state.colorSize = colorSpaceSize(form.dict, args[0].slice(1));
				need(state.colorSize, 'unsupported color');
				state.color = [0, 0, 0];
				break;
			case 'SC': case 'SCN': state.color = rgb(take(state.colorSize)); break;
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
			case 're': {
				n = take(4);
				need(!paths.length && !rectangle, 'unsupported appearance');
				let [a, b] = [point(n[0], n[1]), point(n[0] + n[2], n[1] + n[3])];
				rectangle = [0, 1].map(i => Math.min(a[i], b[i])).concat([0, 1].map(i => Math.max(a[i], b[i])));
				break;
			}
			// macOS Preview clips to the annotation box, which changes nothing.
			case 'W': case 'W*':
				take(0);
				need(rectangle?.every((edge, i) => (i < 2 ? edge <= rect[i] + 0.5 : edge >= rect[i] - 0.5)), 'clipped ink');
				break;
			case 'n': take(0); paths = []; rectangle = undefined; break;
			case 'S': {
				take(0);
				need(!rectangle, 'unsupported appearance');
				let [a, b, c, d] = multiply(state.ctm, base);
				let scale = Math.hypot(a, b);
				need(scale > 0 && close(Math.hypot(c, d) / scale, 1, 0.02) && close((a * c + b * d) / scale ** 2, 0, 0.02),
					'stretched appearance');
				let width = state.width * (close(scale, 1, 0.02) ? 1 : scale);
				for (let path of paths) strokes.push({ path, width, color: state.color });
				paths = [];
				break;
			}
			default: need(false, 'unsupported appearance');
		}
		args = [];
	}
	need(strokes.length && !paths.length && !args.length, 'unsupported appearance');
	return strokes;
}

/** The page shows the appearance, so its pen and shape win over the stored values. */
function readVisible(annot, rect) {
	let appearances = get(annot, 'AP');
	need(appearances instanceof PDFDict, 'unsupported appearance');
	let strokes = readAppearance(get(appearances, 'N'), rect);
	let [{ width, color }] = strokes;
	need(strokes.every(stroke => close(stroke.width, width, 0.02)
		&& stroke.color.every((n, i) => close(n, color[i]))), 'several pen styles in one mark');
	return { width, color, paths: strokes.map(stroke => stroke.path.flat().map(round)) };
}

/** Without an appearance, PDF viewers draw the stored points. */
function readStored(annot) {
	let inkList = get(annot, 'InkList');
	need(inkList instanceof PDFArray && inkList.size(), 'invalid ink paths');
	let paths = Array.from({ length: inkList.size() }, (_, i) =>
		numbers(inkList.lookup(i), 'invalid ink paths').map(round));
	need(paths.every(path => path.length >= 2 && path.length % 2 === 0), 'invalid ink paths');
	return { width: borderWidth(annot), color: rgb(numbers(get(annot, 'C'), 'unsupported color')), paths };
}

/** Width of a mark without an appearance. The PDF default is one point. */
function borderWidth(annot) {
	let style = get(annot, 'BS');
	let border = get(annot, 'Border');
	let value;
	if (style instanceof PDFDict) {
		need(['S', undefined].includes(nameOf(get(style, 'S'))), 'unsupported line style');
		value = get(style, 'W');
	}
	else if (border instanceof PDFArray) {
		let dashes = border.size() > 3 ? border.lookup(3) : undefined;
		need(!(dashes instanceof PDFArray && dashes.size()), 'unsupported line style');
		value = border.size() > 2 ? border.lookup(2) : undefined;
	}
	need(!value || value instanceof PDFNumber, 'invalid width');
	return value ? value.asNumber() : 1;
}

/** Split paths into groups that Zotero can sync. Long lines share a point where they are cut. */
function fitPaths(paths) {
	let groups = [];
	let size = Infinity;
	for (let path of paths) {
		for (let start = 0; start === 0 || start < path.length - 2; start += MAX_PATH_NUMBERS - 2) {
			let piece = path.slice(start, start + MAX_PATH_NUMBERS);
			let length = JSON.stringify(piece).length + 1;
			if (size + length > MAX_POSITION_LENGTH - 100) {
				groups.push([]);
				size = 0;
			}
			groups.at(-1).push(piece);
			size += length;
		}
	}
	return groups;
}

/** Return the popup windows that belong to this ink, after checking that nothing else uses either. */
function checkLinks(annot, ref, annots, refCounts) {
	if (!ref) {
		need(!annot.has(PDFName.of('Popup')), 'linked to other objects');
		return [];
	}
	let own = annot.get(PDFName.of('Popup'));
	// Some editors add a new popup and leave the old one on the page.
	let popups = new Set(annots.asArray().filter((item, i) => {
		let other = item instanceof PDFRef ? annots.lookup(i) : null;
		return other instanceof PDFDict && nameOf(get(other, 'Subtype')) === 'Popup'
			&& other.get(PDFName.of('Parent')) === ref;
	}));
	if (own) popups.add(own);
	for (let popupRef of popups) {
		let popup = popupRef instanceof PDFRef ? annot.context.lookup(popupRef) : null;
		let listed = annots.asArray().filter(item => item === popupRef).length;
		need(popup instanceof PDFDict && nameOf(get(popup, 'Subtype')) === 'Popup'
			&& popup.get(PDFName.of('Parent')) === ref && listed <= 1
			&& refCounts.get(popupRef) === listed + (popupRef === own ? 1 : 0), 'linked to other objects');
	}
	need(refCounts.get(ref) === 1 + popups.size, 'linked to other objects');
	return [...popups];
}

/** One annotation can become several marks when it is too long for Zotero. */
function readInk(annot, pageIndex, view) {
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

	let rect = box(get(annot, 'Rect'), 'invalid ink bounds');
	let pen = get(annot, 'AP') ? readVisible(annot, rect) : readStored(annot);
	let width = round(pen.width);
	need(width > 0 && Number.isFinite(width), 'invalid width');
	// A dot needs two points to survive a PDF export from Zotero.
	let paths = pen.paths.map(path => (path.length === 2 ? [...path, ...path] : path));

	let within = (area, margin) => (n, i) => n >= area[i % 2] - margin && n <= area[i % 2 + 2] + margin;
	need(paths.every(path => path.every(within(rect, 0.5))), 'invalid ink bounds');
	let visible = within(view, 0);
	need(paths.some(path => path.some((_, i) => i % 2 === 0 && visible(path[i], 0) && visible(path[i + 1], 1))),
		'ink outside the page');

	let comment = text(get(annot, 'Contents'));
	need(comment || !get(annot, 'RC'), 'unsupported rich text comment');
	return fitPaths(paths).map((group, i) => ({
		pageIndex, paths: group, width, color: hex(pen.color),
		author: text(get(annot, 'T')), comment: i ? '' : comment,
	}));
}

const isZotero = annot => text(get(annot, 'NM')).startsWith('Zotero-')
	|| annot.keys().some(key => key.decodeText().startsWith('Zotero:'));

async function scan(bytes) {
	try {
		return await findMarks(bytes);
	}
	catch (error) {
		if (error instanceof Refusal) throw error;
		// Library errors and broken structure mean nothing to a reader of the dialog.
		throw new Error('This PDF could not be read. It may be damaged.', { cause: error });
	}
}

async function findMarks(bytes) {
	let { doc, pages, refCounts } = await open(bytes);
	let result = { pages: [], marks: [], skipped: [] };
	let removals = [];

	pages.forEach((page, pageIndex) => {
		let { view, problem, info } = readPage(page);
		result.pages.push(info);
		let annots = page.node.Annots();
		if (!annots) return;
		let annotsRef = page.node.get(PDFName.of('Annots'));
		if (pages.some((other, i) => i !== pageIndex && other.ref === page.ref)) problem ??= 'page appears twice';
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
				let popups = checkLinks(annot, entry instanceof PDFRef ? entry : null, annots, refCounts);
				result.marks.push(...readInk(annot, pageIndex, view));
				removals.push({ annots, entries: [entry, ...popups] });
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
		// A popup is the comment window of the mark. Its text is already in mark.comment.
		for (let entry of entries) {
			let index = annots.asArray().indexOf(entry);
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

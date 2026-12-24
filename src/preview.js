/**
 * Preview dialog for Ink Rescue in Zotero's main XUL window.
 */

import { transform } from './pdf.js';

export const XHTML_NS = 'http://www.w3.org/1999/xhtml';
export const SVG_NS = 'http://www.w3.org/2000/svg';

const DEFAULT_PAGE_WIDTH = 612;
const DEFAULT_PAGE_HEIGHT = 792;
const DEFAULT_STROKE_COLOR = '#1d4ed8';
const DEFAULT_STROKE_WIDTH = 1.5;
const HEX_COLOR_RE = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/;

let dialogSequence = 0;

// Words for a reader instead of PDF terms.
const REASONS = {
  'transparent ink': 'Transparent ink',
  'blended ink': 'Highlighter',
  'hidden or locked ink': 'Hidden or locked ink',
  'white ink': 'White correction ink',
  Stamp: 'Stamps',
  FreeText: 'Text boxes',
  Line: 'Shapes',
  Square: 'Shapes',
  Circle: 'Shapes',
  Polygon: 'Shapes',
  PolyLine: 'Shapes',
};

const SCOPED_CSS = `
.ink-rescue-dialog {
  --ir-bg: #ffffff;
  --ir-stage: #eceeed;
  --ir-line: rgba(16, 32, 28, 0.1);
  --ir-hover: rgba(16, 32, 28, 0.06);
  --ir-text: #17211e;
  --ir-muted: #5a6763;
  --ir-accent: #0a6f5c;
  --ir-accent-hover: #075a4a;
  --ir-on-accent: #ffffff;
  --ir-float: rgba(255, 255, 255, 0.92);
  --ir-shadow: 0 30px 80px -20px rgba(10, 25, 20, 0.45);

  box-sizing: border-box;
  margin: auto;
  padding: 0;
  width: min(1060px, calc(100vw - 48px));
  height: min(760px, calc(100vh - 48px));
  max-width: none;
  max-height: none;
  overflow: hidden;
  border: 0;
  border-radius: 16px;
  background: var(--ir-bg);
  color: var(--ir-text);
  box-shadow: var(--ir-shadow);
  font: 13px/1.45 -apple-system, BlinkMacSystemFont, "Segoe UI", system-ui, sans-serif;
  text-align: left;
}

.ink-rescue-dialog[open] {
  display: grid;
  grid-template: minmax(0, 1fr) / minmax(0, 1fr) 312px;
}

.ink-rescue-dialog [hidden] { display: none !important; }
.ink-rescue-dialog * { box-sizing: border-box; }
.ink-rescue-dialog::backdrop { background: rgba(12, 20, 18, 0.45); }

@media (prefers-color-scheme: dark) {
  .ink-rescue-dialog {
    --ir-bg: #1f2322;
    --ir-stage: #141716;
    --ir-line: rgba(255, 255, 255, 0.1);
    --ir-hover: rgba(255, 255, 255, 0.08);
    --ir-text: #eef2f0;
    --ir-muted: #a3afab;
    --ir-accent: #4cc9ab;
    --ir-accent-hover: #6ad8be;
    --ir-on-accent: #06231c;
    --ir-float: rgba(38, 43, 41, 0.94);
    --ir-shadow: 0 30px 80px -20px rgba(0, 0, 0, 0.8);
  }
}

.ink-rescue-dialog button {
  -moz-appearance: none;
  appearance: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  min-width: 32px;
  min-height: 32px;
  margin: 0;
  padding: 0 10px;
  border: 0;
  border-radius: 8px;
  background: transparent;
  color: var(--ir-text);
  font: inherit;
  font-weight: 500;
  transition: background-color 120ms ease, color 120ms ease;
}

.ink-rescue-dialog button:hover:not(:disabled) { background: var(--ir-hover); }
.ink-rescue-dialog button:disabled { opacity: 0.35; }

.ink-rescue-dialog button:focus-visible {
  outline: 2px solid var(--ir-accent);
  outline-offset: 2px;
}

.ink-rescue-dialog .ir-stage {
  position: relative;
  overflow: hidden;
  background: var(--ir-stage);
}

.ink-rescue-dialog .ir-svg {
  position: absolute;
  inset: 28px 28px 76px;
  width: calc(100% - 56px);
  height: calc(100% - 104px);
  overflow: visible;
}

.ink-rescue-dialog .ir-paper { filter: drop-shadow(0 2px 6px rgba(10, 25, 20, 0.22)); }
.ink-rescue-dialog .ir-page { transition: opacity 180ms ease; }
.ink-rescue-dialog .ir-highlight .ir-page { opacity: 0.3; }

.ink-rescue-dialog .ir-draw path { animation: ir-draw 620ms cubic-bezier(0.3, 0, 0.2, 1); }

@keyframes ir-draw {
  from { stroke-dasharray: 1; stroke-dashoffset: 1; }
  to { stroke-dasharray: 1; stroke-dashoffset: 0; }
}

.ink-rescue-dialog .ir-tools {
  position: absolute;
  left: 50%;
  bottom: 18px;
  transform: translateX(-50%);
  display: flex;
  align-items: center;
  gap: 2px;
  padding: 4px;
  border-radius: 12px;
  background: var(--ir-float);
  box-shadow: 0 1px 2px rgba(10, 25, 20, 0.2), 0 8px 24px -6px rgba(10, 25, 20, 0.35);
  white-space: nowrap;
}

.ink-rescue-dialog .ir-nav {
  display: flex;
  align-items: center;
  padding-right: 4px;
  margin-right: 4px;
  border-right: 1px solid var(--ir-line);
}

.ink-rescue-dialog .ir-nav button { padding: 0; }

.ink-rescue-dialog .ir-page-status {
  min-width: 56px;
  text-align: center;
  font-variant-numeric: tabular-nums;
}

.ink-rescue-dialog button[aria-pressed="true"] {
  background: var(--ir-hover);
  color: var(--ir-accent);
}

.ink-rescue-dialog .ir-side {
  display: flex;
  flex-direction: column;
  min-width: 0;
  min-height: 0;
}

.ink-rescue-dialog .ir-header {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 14px 14px 0 22px;
}

.ink-rescue-dialog .ir-title {
  flex: 1;
  min-width: 0;
  margin: 0;
  overflow: hidden;
  color: var(--ir-muted);
  font-size: 13px;
  font-weight: 500;
  white-space: nowrap;
  text-overflow: ellipsis;
}

.ink-rescue-dialog .ir-close-btn { padding: 0; color: var(--ir-muted); }

.ink-rescue-dialog .ir-details {
  flex: 1;
  min-height: 0;
  padding: 14px 22px 20px;
  overflow-y: auto;
}

.ink-rescue-dialog .ir-count {
  margin: 0;
  font-size: 25px;
  font-weight: 650;
  line-height: 1.2;
  letter-spacing: -0.015em;
  text-wrap: balance;
}

.ink-rescue-dialog p { margin: 6px 0 0; color: var(--ir-muted); }

.ink-rescue-dialog .ir-section {
  margin-top: 20px;
  padding-top: 16px;
  border-top: 1px solid var(--ir-line);
}

.ink-rescue-dialog h3 {
  margin: 0 0 8px;
  font-size: 13px;
  font-weight: 600;
}

.ink-rescue-dialog .ir-chips {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(36px, 1fr));
  gap: 4px;
  max-height: 134px;
  margin: 0 -4px;
  padding: 4px;
  overflow-y: auto;
}

.ink-rescue-dialog .ir-chips button {
  padding: 0 4px;
  background: var(--ir-hover);
  font-variant-numeric: tabular-nums;
}

.ink-rescue-dialog .ir-chips button[aria-current="page"] {
  background: var(--ir-accent);
  color: var(--ir-on-accent);
}

.ink-rescue-dialog ul {
  display: grid;
  gap: 7px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.ink-rescue-dialog li {
  display: flex;
  gap: 8px;
  overflow-wrap: anywhere;
}

.ink-rescue-dialog .ir-kept li { justify-content: space-between; }
.ink-rescue-dialog .ir-kept li span:last-child { color: var(--ir-muted); font-variant-numeric: tabular-nums; }

.ink-rescue-dialog .ir-swatches { display: flex; flex-wrap: wrap; gap: 6px; }

.ink-rescue-dialog .ir-swatch {
  flex: none;
  width: 12px;
  height: 12px;
  margin-top: 3px;
  border-radius: 50%;
  box-shadow: inset 0 0 0 1px rgba(128, 128, 128, 0.45);
}

.ink-rescue-dialog .ir-footer {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  padding: 14px 22px 18px;
  border-top: 1px solid var(--ir-line);
}

.ink-rescue-dialog .ir-footer p { flex: 1 0 100%; margin: 0 0 4px; }
.ink-rescue-dialog .ir-footer button { flex: 1 0 auto; min-height: 38px; background: var(--ir-hover); }

.ink-rescue-dialog .ir-footer .ir-primary,
.ink-rescue-dialog .ir-footer .ir-primary:hover:not(:disabled) {
  background: var(--ir-accent);
  color: var(--ir-on-accent);
  font-weight: 600;
}

.ink-rescue-dialog .ir-footer .ir-primary:hover:not(:disabled) { background: var(--ir-accent-hover); }

@media (max-width: 760px) {
  .ink-rescue-dialog[open] { grid-template: minmax(0, 1fr) minmax(0, 1fr) / minmax(0, 1fr); }
}

@media (prefers-reduced-motion: reduce) {
  .ink-rescue-dialog * { animation: none !important; transition: none !important; }
}
`;

function formatCoord(value) {
  const rounded = Math.round(value * 100) / 100;
  return String(Object.is(rounded, -0) ? 0 : rounded);
}

/**
 * Validate an annotation color string against safe hex color formats.
 * @param {unknown} color
 * @param {string} [fallback]
 * @returns {string}
 */
export function sanitizeColor(color, fallback = DEFAULT_STROKE_COLOR) {
  if (typeof color !== 'string') {
    return fallback;
  }
  const trimmed = color.trim();
  return HEX_COLOR_RE.test(trimmed) ? trimmed : fallback;
}

/**
 * Convert a flat PDF coordinate array [x0, y0, x1, y1, ...] (bottom-left origin)
 * into an SVG path `d` string (top-left origin).
 * @param {number[]} flatPath
 * @param {number} pageHeight
 * @returns {string}
 */
export function transformPathToSvg(flatPath, pageHeight) {
  if (!Array.isArray(flatPath) || !Number.isFinite(pageHeight) || pageHeight <= 0) {
    return '';
  }

  const commands = [];
  for (let i = 0; i + 1 < flatPath.length; i += 2) {
    const x = flatPath[i];
    const y = flatPath[i + 1];
    if (!Number.isFinite(x) || !Number.isFinite(y)) {
      continue;
    }
    const svgX = formatCoord(x);
    const svgY = formatCoord(pageHeight - y);
    commands.push(commands.length === 0 ? `M ${svgX} ${svgY}` : `L ${svgX} ${svgY}`);
  }

  if (commands.length === 0) {
    return '';
  }
  // A single-point ink path renders as a dot when closed onto itself with round linecap.
  if (commands.length === 1) {
    const firstCoords = commands[0].slice(2);
    return `${commands[0]} L ${firstCoords}`;
  }
  return commands.join(' ');
}

function normalizePageSize(page) {
  const width = Number.isFinite(page?.width) && page.width > 0 ? page.width : DEFAULT_PAGE_WIDTH;
  const height = Number.isFinite(page?.height) && page.height > 0 ? page.height : DEFAULT_PAGE_HEIGHT;
  return { width, height };
}

function normalizeMark(mark) {
  const pageIndex = Number.isInteger(mark?.pageIndex) && mark.pageIndex >= 0 ? mark.pageIndex : -1;
  const rawWidth = mark?.width;
  const width = rawWidth === 0
    ? 1
    : (Number.isFinite(rawWidth) && rawWidth > 0 ? rawWidth : DEFAULT_STROKE_WIDTH);
  const paths = Array.isArray(mark?.paths) ? mark.paths.filter(Array.isArray) : [];
  return {
    pageIndex,
    paths,
    width,
    color: sanitizeColor(mark?.color),
    author: typeof mark?.author === 'string' ? mark.author.trim() : '',
    comment: typeof mark?.comment === 'string' ? mark.comment.trim() : '',
  };
}

function normalizeSkipped(entry) {
  const pageIndex = Number.isInteger(entry?.pageIndex) && entry.pageIndex >= 0 ? entry.pageIndex : -1;
  const reason = typeof entry?.reason === 'string' && entry.reason.trim()
    ? entry.reason.trim()
    : 'Unsupported annotation';
  return { pageIndex, reason };
}

/**
 * Normalize an incoming report structure into safe predictable collections.
 * @param {object} report
 */
export function normalizeReport(report) {
  const rawPages = Array.isArray(report?.pages) ? report.pages : [];
  const marks = Array.isArray(report?.marks) ? report.marks.map(normalizeMark) : [];
  const skipped = Array.isArray(report?.skipped) ? report.skipped.map(normalizeSkipped) : [];

  let maxReferencedPage = -1;
  for (const mark of marks) {
    if (mark.pageIndex > maxReferencedPage) {
      maxReferencedPage = mark.pageIndex;
    }
  }
  for (const item of skipped) {
    if (item.pageIndex > maxReferencedPage) {
      maxReferencedPage = item.pageIndex;
    }
  }

  const targetPageCount = Math.max(rawPages.length, maxReferencedPage + 1);
  const pages = [];
  for (let i = 0; i < targetPageCount; i += 1) {
    pages.push(normalizePageSize(rawPages[i]));
  }
  // Cropped and rotated pages are drawn the way Zotero shows them.
  for (const mark of marks) {
    const toView = rawPages[mark.pageIndex]?.toView;
    if (toView) {
      mark.paths = mark.paths.map((path) => path.flatMap((x, i) =>
        (i % 2 ? [] : transform(toView, x, path[i + 1]))));
    }
  }

  return { pages, marks, skipped };
}

/**
 * Compute counts, page groupings, and skipped-reason summary from a report.
 * @param {object} report
 */
export function summarizeReport(report) {
  const { pages, marks, skipped } = normalizeReport(report);
  const marksByPage = new Map();
  const markedPageSet = new Set();

  for (const mark of marks) {
    if (mark.pageIndex >= 0 && mark.pageIndex < pages.length) {
      if (!marksByPage.has(mark.pageIndex)) {
        marksByPage.set(mark.pageIndex, []);
      }
      marksByPage.get(mark.pageIndex).push(mark);
      markedPageSet.add(mark.pageIndex);
    }
  }

  const skippedByPage = new Map();
  const reasonBuckets = new Map();

  for (const { pageIndex, reason } of skipped) {
    const item = { pageIndex, reason: REASONS[reason.replace('unsupported annotation type: ', '')] ?? reason };
    if (item.pageIndex >= 0 && item.pageIndex < pages.length) {
      if (!skippedByPage.has(item.pageIndex)) {
        skippedByPage.set(item.pageIndex, []);
      }
      skippedByPage.get(item.pageIndex).push(item);
    }

    if (!reasonBuckets.has(item.reason)) {
      reasonBuckets.set(item.reason, { reason: item.reason, count: 0, pageSet: new Set() });
    }
    const bucket = reasonBuckets.get(item.reason);
    bucket.count += 1;
    if (item.pageIndex >= 0) {
      bucket.pageSet.add(item.pageIndex);
    }
  }

  const reasonSummary = Array.from(reasonBuckets.values())
    .map((bucket) => ({
      reason: bucket.reason,
      count: bucket.count,
      pages: Array.from(bucket.pageSet).sort((a, b) => a - b),
    }))
    .sort((a, b) => b.count - a.count || a.reason.localeCompare(b.reason));

  const markedPageIndices = Array.from(markedPageSet).sort((a, b) => a - b);
  let initialPageIndex = -1;
  if (markedPageIndices.length > 0) {
    initialPageIndex = markedPageIndices[0];
  } else if (pages.length > 0) {
    initialPageIndex = 0;
  }

  return {
    pages,
    pageCount: pages.length,
    recoverableCount: marks.length,
    skippedCount: skipped.length,
    canImport: marks.length > 0,
    marksByPage,
    skippedByPage,
    markedPageIndices,
    initialPageIndex,
    reasonSummary,
  };
}

/**
 * Build the ink-only SVG preview view model for a given page.
 * @param {ReturnType<typeof summarizeReport>} summary
 * @param {number} pageIndex
 */
export function buildPagePreviewModel(summary, pageIndex) {
  if (!summary || summary.pageCount === 0 || pageIndex < 0 || pageIndex >= summary.pageCount) {
    return {
      hasPage: false,
      pageIndex: -1,
      pageNumber: 0,
      pageCount: 0,
      width: DEFAULT_PAGE_WIDTH,
      height: DEFAULT_PAGE_HEIGHT,
      viewBox: `0 0 ${DEFAULT_PAGE_WIDTH} ${DEFAULT_PAGE_HEIGHT}`,
      strokes: [],
      strokeCount: 0,
      skippedOnPage: [],
      ariaLabel: 'No PDF pages to preview',
    };
  }

  const page = summary.pages[pageIndex];
  const rawMarks = summary.marksByPage.get(pageIndex) ?? [];
  const skippedOnPage = summary.skippedByPage.get(pageIndex) ?? [];
  const strokes = rawMarks.map((mark) => ({
    color: mark.color,
    width: mark.width,
    author: mark.author,
    comment: mark.comment,
    pathData: mark.paths
      .map((flatPath) => transformPathToSvg(flatPath, page.height))
      .filter(Boolean),
  }));

  const pageNumber = pageIndex + 1;
  const strokeWord = rawMarks.length === 1 ? 'mark' : 'marks';
  return {
    hasPage: true,
    pageIndex,
    pageNumber,
    pageCount: summary.pageCount,
    width: page.width,
    height: page.height,
    viewBox: `0 0 ${formatCoord(page.width)} ${formatCoord(page.height)}`,
    strokes,
    strokeCount: rawMarks.length,
    skippedOnPage,
    ariaLabel: `Page ${pageNumber} of ${summary.pageCount}: ${rawMarks.length} editable ${strokeWord}`,
  };
}

function createDomHelpers(doc) {
  const create = (namespace) => (tag, attrs, text) => {
    const node = doc.createElementNS(namespace, tag);
    for (const [key, value] of Object.entries(attrs ?? {})) {
      if (value !== undefined && value !== null && value !== false) {
        node.setAttribute(key, value === true ? '' : String(value));
      }
    }
    if (text !== undefined) {
      node.textContent = String(text);
    }
    return node;
  };
  const h = create(XHTML_NS);
  const s = create(SVG_NS);

  function iconButton(label, d) {
    const button = h('button', { type: 'button', 'aria-label': label, title: label });
    const svg = s('svg', { width: 16, height: 16, viewBox: '0 0 16 16', fill: 'none', 'aria-hidden': 'true' });
    svg.appendChild(s('path', {
      d, stroke: 'currentColor', 'stroke-width': 1.6, 'stroke-linecap': 'round', 'stroke-linejoin': 'round',
    }));
    button.appendChild(svg);
    return button;
  }

  return { h, s, iconButton };
}

const plural = (count, word) => `${count.toLocaleString('en')} ${word}${count === 1 ? '' : 's'}`;

function clearElement(node) {
  while (node.firstChild) {
    node.removeChild(node.firstChild);
  }
}

/**
 * Show a modal preview of the ink that can become editable, on top of the real page.
 *
 * @param {Window} win Zotero main XUL window
 * @param {string} title File name
 * @param {object} report Result of analyzePDF, plus hasNativeNotes
 * @param {(pageIndex: number) => Promise<string>} [drawPage] Address of a picture of the page
 * @returns {Promise<boolean>} True if the user wants the editable copy
 */
export function preview(win, title, report, drawPage) {
  if (!win?.document?.documentElement) {
    return Promise.reject(new TypeError('preview() requires a Zotero window with document.documentElement'));
  }

  const doc = win.document;
  const summary = summarizeReport(report);
  const { h, s, iconButton } = createDomHelpers(doc);
  const name = typeof title === 'string' && title.trim() ? title.trim() : 'PDF attachment';

  dialogSequence += 1;
  const countId = `ink-rescue-count-${dialogSequence}`;
  const noteId = `ink-rescue-note-${dialogSequence}`;
  const dialog = h('dialog', { class: 'ink-rescue-dialog', 'aria-labelledby': countId, 'aria-describedby': noteId });
  dialog.appendChild(h('style', null, SCOPED_CSS));

  // The page
  const stage = h('section', { class: 'ir-stage', 'aria-label': 'Page preview' });
  const svg = s('svg', { class: 'ir-svg', role: 'img', preserveAspectRatio: 'xMidYMid meet' });
  stage.appendChild(svg);

  const tools = h('div', { class: 'ir-tools' });
  const nav = h('nav', { class: 'ir-nav', 'aria-label': 'Pages' });
  const prevBtn = iconButton('Previous page', 'M 10 3 L 5 8 L 10 13');
  const nextBtn = iconButton('Next page', 'M 6 3 L 11 8 L 6 13');
  const pageStatus = h('span', { class: 'ir-page-status', 'aria-live': 'polite' });
  nav.appendChild(prevBtn);
  nav.appendChild(pageStatus);
  nav.appendChild(nextBtn);
  nav.hidden = summary.pageCount <= 1;
  const zoom = h('button', { type: 'button' }, 'Zoom to ink');
  const highlight = h('button', { type: 'button' }, 'Highlight ink');
  highlight.hidden = !drawPage || !summary.canImport;
  tools.appendChild(nav);
  tools.appendChild(zoom);
  tools.appendChild(highlight);
  stage.appendChild(tools);
  dialog.appendChild(stage);

  // What will happen
  const side = h('div', { class: 'ir-side' });
  const header = h('header', { class: 'ir-header' });
  const closeBtn = iconButton('Close preview', 'M 4 4 L 12 12 M 12 4 L 4 12');
  closeBtn.setAttribute('class', 'ir-close-btn');
  header.appendChild(h('p', { class: 'ir-title', title: name }, name));
  header.appendChild(closeBtn);
  side.appendChild(header);

  const details = h('div', { class: 'ir-details' });
  const markedPages = summary.markedPageIndices;
  details.appendChild(h('h2', { id: countId, class: 'ir-count' }, summary.canImport
    ? `${plural(summary.recoverableCount, 'mark')} you can edit` : 'No editable ink found'));
  if (!summary.canImport) {
    details.appendChild(h('p', null,
      'Handwriting in scans or flattened pages is part of the picture and cannot be separated.'));
  } else if (summary.pageCount > 1) {
    details.appendChild(h('p', null, `On ${markedPages.length} of ${plural(summary.pageCount, 'page')}`));
  }
  const evened = (report?.marks ?? []).filter(mark => mark.evenWidth).length;
  if (evened) {
    details.appendChild(h('p', null,
      `Pen pressure is not kept: ${plural(evened, 'mark')} will have an even line.`));
  }

  function section(heading, className) {
    const node = h('section', { class: `ir-section ${className ?? ''}`.trim() });
    const label = h('h3', null, heading);
    node.appendChild(label);
    details.appendChild(node);
    return { node, label };
  }

  const chips = markedPages.length > 1 ? markedPages.map((pageIndex) => {
    const count = plural(summary.marksByPage.get(pageIndex).length, 'mark');
    return h('button', { type: 'button', title: count, 'aria-label': `Page ${pageIndex + 1}, ${count}` }, pageIndex + 1);
  }) : [];
  if (chips.length > 0) {
    const list = h('div', { class: 'ir-chips' });
    for (const chip of chips) {
      list.appendChild(chip);
    }
    section('Pages with ink').node.appendChild(list);
  }

  const current = section('This page');
  const currentBody = h('div');
  current.node.appendChild(currentBody);
  current.node.hidden = !summary.canImport;

  if (summary.skippedCount > 0) {
    const list = h('ul');
    for (const { reason, count } of summary.reasonSummary) {
      const row = h('li');
      row.appendChild(h('span', null, reason[0].toUpperCase() + reason.slice(1)));
      row.appendChild(h('span', null, count));
      list.appendChild(row);
    }
    section('Stays in the PDF', 'ir-kept').node.appendChild(list);
  }
  side.appendChild(details);

  const footer = h('footer', { class: 'ir-footer' });
  footer.appendChild(h('p', { id: noteId }, 'Your original PDF stays as it is.'
    + (report?.hasNativeNotes ? ' Zotero notes on it are not copied.' : '')));
  const acceptBtn = h('button', { type: 'button', class: 'ir-primary' }, 'Create editable copy');
  const cancelBtn = h('button', { type: 'button' }, summary.canImport ? 'Cancel' : 'Close');
  acceptBtn.hidden = !summary.canImport;
  footer.appendChild(cancelBtn);
  footer.appendChild(acceptBtn);
  side.appendChild(footer);
  dialog.appendChild(side);

  let currentPageIndex = summary.initialPageIndex;
  let fitInk = false;
  let settled = false;

  function updateZoom() {
    const page = summary.pages[currentPageIndex];
    const marks = summary.marksByPage.get(currentPageIndex) ?? [];
    zoom.hidden = marks.length === 0;
    tools.hidden = nav.hidden && zoom.hidden && highlight.hidden;
    zoom.textContent = fitInk ? 'Whole page' : 'Zoom to ink';
    if (!page) {
      return;
    }
    let bounds = [0, 0, page.width, page.height];
    if (fitInk && marks.length > 0) {
      let [left, top, right, bottom] = [Infinity, Infinity, -Infinity, -Infinity];
      for (const mark of marks) {
        const pad = 12 + mark.width / 2;
        for (const path of mark.paths) {
          for (let i = 0; i + 1 < path.length; i += 2) {
            const [x, y] = [path[i], page.height - path[i + 1]];
            left = Math.min(left, x - pad);
            right = Math.max(right, x + pad);
            top = Math.min(top, y - pad);
            bottom = Math.max(bottom, y + pad);
          }
        }
      }
      bounds = [left, top, right - left, bottom - top];
    }
    svg.setAttribute('viewBox', bounds.map(formatCoord).join(' '));
  }

  function setHighlight(on) {
    highlight.setAttribute('aria-pressed', String(on));
    svg.setAttribute('class', on ? 'ir-svg ir-highlight' : 'ir-svg');
  }

  function renderPageDetails(model) {
    clearElement(currentBody);
    current.label.textContent = summary.pageCount > 1 ? `Page ${model.pageNumber}` : 'On the page';
    if (model.strokeCount === 0) {
      currentBody.appendChild(h('p', null, 'No editable ink on this page.'));
      return;
    }
    const swatch = (color) => {
      const node = h('span', { class: 'ir-swatch' });
      node.style.backgroundColor = color;
      return node;
    };
    const swatches = h('div', { class: 'ir-swatches', 'aria-hidden': 'true' });
    for (const color of new Set(model.strokes.map(stroke => stroke.color))) {
      swatches.appendChild(swatch(color));
    }
    currentBody.appendChild(swatches);
    const authors = [...new Set(model.strokes.map(stroke => stroke.author).filter(Boolean))];
    currentBody.appendChild(h('p', null,
      plural(model.strokeCount, 'mark') + (authors.length > 0 ? ` by ${authors.join(', ')}` : '')));
    const comments = model.strokes.filter(stroke => stroke.comment);
    if (comments.length > 0) {
      const list = h('ul', { style: 'margin-top: 10px' });
      for (const stroke of comments) {
        const row = h('li');
        row.appendChild(swatch(stroke.color));
        row.appendChild(h('span', null, stroke.comment));
        list.appendChild(row);
      }
      currentBody.appendChild(list);
    }
  }

  async function addPagePicture(group, model) {
    const pageIndex = model.pageIndex;
    try {
      const href = await drawPage(pageIndex);
      if (!settled && pageIndex === currentPageIndex) {
        group.appendChild(s('image', { href, width: model.width, height: model.height, preserveAspectRatio: 'none' }));
      }
    } catch {
      // The marks alone are still a useful preview.
    }
  }

  function renderCurrentPage() {
    const model = buildPagePreviewModel(summary, currentPageIndex);
    clearElement(svg);
    updateZoom();
    svg.setAttribute('aria-label', model.ariaLabel);
    pageStatus.textContent = `${model.pageNumber} / ${model.pageCount}`;
    prevBtn.disabled = currentPageIndex <= 0;
    nextBtn.disabled = currentPageIndex >= summary.pageCount - 1;
    chips.forEach((chip, i) => {
      if (markedPages[i] === currentPageIndex) {
        chip.setAttribute('aria-current', 'page');
        chip.scrollIntoView?.({ block: 'nearest' });
      } else {
        chip.removeAttribute('aria-current');
      }
    });
    // A button that just became disabled would drop the keyboard focus.
    if (doc.activeElement?.disabled) {
      (doc.activeElement === prevBtn && !nextBtn.disabled ? nextBtn : cancelBtn).focus();
    }
    renderPageDetails(model);
    if (!model.hasPage) {
      return;
    }

    svg.appendChild(s('rect', { class: 'ir-paper', width: model.width, height: model.height, fill: '#ffffff' }));
    const picture = s('g', { class: 'ir-page' });
    svg.appendChild(picture);
    if (drawPage) {
      addPagePicture(picture, model);
    }
    // Drawing thousands of animated lines would stutter.
    const ink = s('g', model.strokeCount <= 300 ? { class: 'ir-draw' } : null);
    for (const stroke of model.strokes) {
      for (const d of stroke.pathData) {
        ink.appendChild(s('path', {
          d,
          pathLength: 1,
          fill: 'none',
          stroke: stroke.color,
          'stroke-width': formatCoord(stroke.width),
          'stroke-linecap': 'round',
          'stroke-linejoin': 'round',
        }));
      }
    }
    svg.appendChild(ink);
  }

  function goToPage(pageIndex) {
    const next = Math.max(0, Math.min(summary.pageCount - 1, pageIndex));
    if (summary.pageCount > 0 && next !== currentPageIndex) {
      currentPageIndex = next;
      renderCurrentPage();
    }
  }

  setHighlight(!highlight.hidden);
  renderCurrentPage();

  const previousFocus = doc.activeElement ?? null;
  return new Promise((resolve, reject) => {
    function finish(accepted) {
      if (settled) {
        return;
      }
      settled = true;
      win.removeEventListener('keydown', onEscape, true);
      win.removeEventListener('unload', onUnload);
      if (dialog.open) {
        dialog.close();
      }
      dialog.parentNode?.removeChild(dialog);
      if (previousFocus?.isConnected) {
        previousFocus.focus();
      }
      resolve(accepted);
    }

    const onUnload = () => finish(false);
    const onEscape = (event) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        finish(false);
      }
    };

    function onKeyDown(event) {
      if (event.key === 'Tab') {
        const controls = [prevBtn, nextBtn, zoom, highlight, closeBtn, ...chips, cancelBtn, acceptBtn]
          .filter(control => !control.disabled && !control.hidden && !(nav.hidden && control.parentNode === nav));
        const edge = event.shiftKey ? controls[0] : controls.at(-1);
        if (doc.activeElement === edge || !controls.includes(doc.activeElement)) {
          event.preventDefault();
          (event.shiftKey ? controls.at(-1) : controls[0]).focus();
        }
      } else if (!event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey) {
        const step = { ArrowLeft: -1, PageUp: -1, ArrowRight: 1, PageDown: 1 }[event.key];
        if (step) {
          event.preventDefault();
          goToPage(currentPageIndex + step);
        }
      }
    }

    prevBtn.addEventListener('click', () => goToPage(currentPageIndex - 1));
    nextBtn.addEventListener('click', () => goToPage(currentPageIndex + 1));
    chips.forEach((chip, i) => chip.addEventListener('click', () => goToPage(markedPages[i])));
    zoom.addEventListener('click', () => {
      fitInk = !fitInk;
      updateZoom();
    });
    highlight.addEventListener('click', () => setHighlight(highlight.getAttribute('aria-pressed') !== 'true'));
    acceptBtn.addEventListener('click', () => finish(true));
    cancelBtn.addEventListener('click', () => finish(false));
    closeBtn.addEventListener('click', () => finish(false));
    dialog.addEventListener('cancel', (event) => {
      event.preventDefault();
      finish(false);
    });
    dialog.addEventListener('close', () => finish(false));
    dialog.addEventListener('keydown', onKeyDown);
    win.addEventListener('keydown', onEscape, true);
    win.addEventListener('unload', onUnload);

    try {
      doc.documentElement.appendChild(dialog);
      dialog.showModal();
      (acceptBtn.hidden ? cancelBtn : acceptBtn).focus();
    } catch (error) {
      reject(error);
      finish(false);
    }
  });
}

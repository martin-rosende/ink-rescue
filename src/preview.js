/**
 * Accessible XHTML/SVG preview dialog for Ink Rescue in Zotero's main XUL window.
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

const SCOPED_CSS = `
.ink-rescue-dialog {
  --ir-bg: #ffffff;
  --ir-surface: #f8fafc;
  --ir-surface-2: #f1f5f9;
  --ir-stage: #e6ebed;
  --ir-border: #cbd5e1;
  --ir-border-subtle: #e2e8f0;
  --ir-text: #0f172a;
  --ir-muted: #475569;
  --ir-accent: #096b59;
  --ir-accent-hover: #005445;
  --ir-accent-text: #ffffff;
  --ir-accent-soft: #edf8f5;
  --ir-accent-soft-border: #c5e3db;
  --ir-accent-soft-text: #085846;
  --ir-warn-soft: #fffbeb;
  --ir-warn-border: #fde68a;
  --ir-warn-text: #92400e;
  --ir-focus: #2563eb;
  --ir-shadow: 0 24px 48px -12px rgba(15, 23, 42, 0.28);
  --ir-paper-shadow: 0 4px 16px rgba(15, 23, 42, 0.14);

  box-sizing: border-box;
  margin: auto;
  padding: 0;
  width: min(880px, calc(100vw - 40px));
  max-width: calc(100vw - 40px);
  max-height: min(700px, calc(100vh - 40px));
  display: flex;
  flex-direction: column;
  overflow: hidden;
  border: 1px solid var(--ir-border);
  border-radius: 12px;
  background: var(--ir-bg);
  color: var(--ir-text);
  box-shadow: var(--ir-shadow);
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", system-ui, sans-serif;
  font-size: 13px;
  line-height: 1.45;
  text-align: left;
  color-scheme: light dark;
}

.ink-rescue-dialog:not([open]) {
  display: none;
}

.ink-rescue-dialog [hidden] {
  display: none !important;
}

.ink-rescue-dialog::backdrop {
  background: rgba(15, 23, 42, 0.5);
}

@media (prefers-color-scheme: dark) {
  .ink-rescue-dialog {
    --ir-bg: #181b20;
    --ir-surface: #20242b;
    --ir-surface-2: #282d36;
    --ir-stage: #0f1217;
    --ir-border: #363d49;
    --ir-border-subtle: #2b313b;
    --ir-text: #f1f5f9;
    --ir-muted: #94a3b8;
    --ir-accent: #2563eb;
    --ir-accent-hover: #1d4ed8;
    --ir-accent-text: #ffffff;
    --ir-accent-soft: rgba(37, 99, 235, 0.18);
    --ir-accent-soft-border: rgba(96, 165, 250, 0.36);
    --ir-accent-soft-text: #bfdbfe;
    --ir-warn-soft: rgba(217, 119, 6, 0.16);
    --ir-warn-border: rgba(251, 191, 36, 0.34);
    --ir-warn-text: #fde68a;
    --ir-focus: #60a5fa;
    --ir-shadow: 0 24px 56px -12px rgba(0, 0, 0, 0.68);
    --ir-paper-shadow: 0 6px 20px rgba(0, 0, 0, 0.45);
  }

  .ink-rescue-dialog::backdrop {
    background: rgba(2, 6, 23, 0.72);
  }
}

:root[lwt-default-theme-in-dark-mode] .ink-rescue-dialog,
:root[theme="dark"] .ink-rescue-dialog,
:root[data-theme="dark"] .ink-rescue-dialog {
  --ir-bg: #181b20;
  --ir-surface: #20242b;
  --ir-surface-2: #282d36;
  --ir-stage: #0f1217;
  --ir-border: #363d49;
  --ir-border-subtle: #2b313b;
  --ir-text: #f1f5f9;
  --ir-muted: #94a3b8;
  --ir-accent: #2563eb;
  --ir-accent-hover: #1d4ed8;
  --ir-accent-text: #ffffff;
  --ir-accent-soft: rgba(37, 99, 235, 0.18);
  --ir-accent-soft-border: rgba(96, 165, 250, 0.36);
  --ir-accent-soft-text: #bfdbfe;
  --ir-warn-soft: rgba(217, 119, 6, 0.16);
  --ir-warn-border: rgba(251, 191, 36, 0.34);
  --ir-warn-text: #fde68a;
  --ir-focus: #60a5fa;
  --ir-shadow: 0 24px 56px -12px rgba(0, 0, 0, 0.68);
  --ir-paper-shadow: 0 6px 20px rgba(0, 0, 0, 0.45);
}

.ink-rescue-dialog *,
.ink-rescue-dialog *::before,
.ink-rescue-dialog *::after {
  box-sizing: border-box;
}

.ink-rescue-dialog button {
  -moz-appearance: none;
  appearance: none;
  font: inherit;
  margin: 0;
  border-radius: 7px;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  min-height: 32px;
  padding: 6px 12px;
  border: 1px solid var(--ir-border);
  background: var(--ir-surface);
  color: var(--ir-text);
  font-weight: 500;
  transition: background-color 120ms ease, border-color 120ms ease;
}

.ink-rescue-dialog button:hover:not(:disabled) {
  background: var(--ir-surface-2);
}

.ink-rescue-dialog button:disabled {
  opacity: 0.48;
  cursor: not-allowed;
}

.ink-rescue-dialog button:focus-visible,
.ink-rescue-dialog:focus-visible {
  outline: 2px solid var(--ir-focus);
  outline-offset: 2px;
}

@media (prefers-reduced-motion: reduce) {
  .ink-rescue-dialog button {
    transition: none;
  }
}

.ink-rescue-dialog .ir-header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  padding: 14px 18px;
  border-bottom: 1px solid var(--ir-border-subtle);
}

.ink-rescue-dialog .ir-title-wrap {
  min-width: 0;
}

.ink-rescue-dialog .ir-title {
  margin: 0;
  font-size: 16px;
  font-weight: 650;
  line-height: 1.3;
  color: var(--ir-text);
}

.ink-rescue-dialog .ir-doc-title {
  margin: 2px 0 0;
  font-size: 12.5px;
  color: var(--ir-muted);
  overflow-wrap: anywhere;
}

.ink-rescue-dialog .ir-close-btn {
  min-width: 30px;
  min-height: 30px;
  padding: 4px;
  border-color: transparent;
  background: transparent;
  color: var(--ir-muted);
  flex-shrink: 0;
}

.ink-rescue-dialog .ir-close-btn:hover:not(:disabled) {
  background: var(--ir-surface-2);
  color: var(--ir-text);
}

.ink-rescue-dialog .ir-body {
  display: grid;
  grid-template-columns: minmax(0, 1.35fr) minmax(250px, 1fr);
  gap: 16px;
  padding: 16px 18px;
  overflow-y: auto;
  flex: 1 1 auto;
  min-height: 0;
}

@media (max-width: 680px) {
  .ink-rescue-dialog .ir-body {
    grid-template-columns: minmax(0, 1fr);
  }
}

.ink-rescue-dialog .ir-preview-pane {
  position: sticky;
  top: 0;
  align-self: start;
  display: flex;
  flex-direction: column;
  gap: 10px;
  min-width: 0;
}

.ink-rescue-dialog .ir-pane-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: wrap;
}

.ink-rescue-dialog .ir-pane-label {
  font-size: 12px;
  font-weight: 600;
  color: var(--ir-text);
}

.ink-rescue-dialog .ir-zoom {
  font-size: 12px;
  min-height: 26px;
  padding: 3px 9px;
}

.ink-rescue-dialog .ir-logo {
  flex: none;
  padding: 7px;
  border-radius: 9px;
  background: var(--ir-accent);
  color: var(--ir-accent-text);
}

.ink-rescue-dialog .ir-title-wrap { flex: 1; }
.ink-rescue-dialog .ir-doc-title {
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.ink-rescue-dialog .ir-stage {
  position: relative;
  flex: 1 1 auto;
  min-height: 190px;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 16px;
  border-radius: 10px;
  border: 1px solid var(--ir-border-subtle);
  background: var(--ir-stage);
  overflow: hidden;
}

.ink-rescue-dialog .ir-svg {
  display: block;
  width: auto;
  height: auto;
  max-width: 100%;
  max-height: clamp(150px, calc(100vh - 322px), 382px);
  border-radius: 3px;
  box-shadow: var(--ir-paper-shadow);
  background: #ffffff;
}

.ink-rescue-dialog .ir-stage-note {
  position: absolute;
  left: 50%;
  top: 50%;
  transform: translate(-50%, -50%);
  max-width: calc(100% - 32px);
  padding: 8px 12px;
  border-radius: 8px;
  background: rgba(15, 23, 42, 0.82);
  color: #f8fafc;
  font-size: 12px;
  text-align: center;
  pointer-events: none;
}

.ink-rescue-dialog .ir-stage-empty {
  text-align: center;
  color: var(--ir-muted);
  font-size: 13px;
  padding: 16px;
}

.ink-rescue-dialog .ir-ink-caption {
  margin: 0;
  font-size: 11.5px;
  color: var(--ir-muted);
}

.ink-rescue-dialog .ir-nav {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: wrap;
}

.ink-rescue-dialog .ir-nav-group {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}

.ink-rescue-dialog .ir-page-status {
  font-size: 12.5px;
  font-weight: 500;
  color: var(--ir-text);
  padding: 0 4px;
  text-align: center;
}

.ink-rescue-dialog .ir-page-sub {
  color: var(--ir-muted);
  font-weight: 400;
}

.ink-rescue-dialog .ir-sidebar {
  display: flex;
  flex-direction: column;
  gap: 12px;
  min-width: 0;
}

.ink-rescue-dialog .ir-stats {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 8px;
}

.ink-rescue-dialog .ir-stat {
  padding: 10px 10px;
  border-radius: 8px;
  border: 1px solid var(--ir-border-subtle);
  background: var(--ir-surface);
}

.ink-rescue-dialog .ir-stat-value {
  display: block;
  font-size: 19px;
  font-weight: 700;
  line-height: 1.15;
  color: var(--ir-text);
}

.ink-rescue-dialog .ir-stat-recoverable .ir-stat-value {
  color: var(--ir-accent-soft-text);
}

.ink-rescue-dialog .ir-stat-label {
  display: block;
  margin-top: 2px;
  font-size: 11.5px;
  color: var(--ir-muted);
}

.ink-rescue-dialog .ir-card {
  padding: 11px 12px;
  border-radius: 8px;
  border: 1px solid var(--ir-border-subtle);
  background: var(--ir-surface);
}

.ink-rescue-dialog .ir-card-title {
  margin: 0 0 8px;
  font-size: 12px;
  font-weight: 650;
  color: var(--ir-text);
}

.ink-rescue-dialog .ir-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 6px;
  max-height: 145px;
  padding-right: 14px;
  overflow-y: auto;
}

.ink-rescue-dialog .ir-list-item {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;
  font-size: 12.5px;
}

.ink-rescue-dialog .ir-reason-main {
  min-width: 0;
  overflow-wrap: anywhere;
  color: var(--ir-text);
}

.ink-rescue-dialog .ir-reason-pages {
  display: block;
  font-size: 11px;
  color: var(--ir-muted);
}

.ink-rescue-dialog .ir-count-pill {
  flex-shrink: 0;
  padding: 1px 7px;
  border-radius: 999px;
  background: var(--ir-surface-2);
  border: 1px solid var(--ir-border-subtle);
  font-size: 11.5px;
  font-weight: 600;
  color: var(--ir-text);
}

.ink-rescue-dialog .ir-muted-copy {
  margin: 0;
  font-size: 12px;
  color: var(--ir-muted);
}

.ink-rescue-dialog .ir-swatches {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
  margin-bottom: 6px;
}

.ink-rescue-dialog .ir-swatch {
  width: 12px;
  height: 12px;
  border-radius: 999px;
  border: 1px solid rgba(15, 23, 42, 0.22);
  display: inline-block;
  flex-shrink: 0;
}

.ink-rescue-dialog .ir-mark-row {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  font-size: 12px;
}

.ink-rescue-dialog .ir-mark-text {
  min-width: 0;
  overflow-wrap: anywhere;
}

.ink-rescue-dialog .ir-callout {
  margin: 0;
  padding: 10px 12px;
  border-radius: 8px;
  border: 1px solid var(--ir-accent-soft-border);
  background: var(--ir-accent-soft);
  color: var(--ir-accent-soft-text);
  font-size: 12px;
  line-height: 1.45;
}

.ink-rescue-dialog .ir-callout-warn {
  border-color: var(--ir-warn-border);
  background: var(--ir-warn-soft);
  color: var(--ir-warn-text);
}

.ink-rescue-dialog .ir-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 12px 18px;
  border-top: 1px solid var(--ir-border-subtle);
  background: var(--ir-surface);
  flex-wrap: wrap;
}

.ink-rescue-dialog .ir-shortcut-hint {
  font-size: 11.5px;
  color: var(--ir-muted);
}

.ink-rescue-dialog .ir-actions {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  margin-left: auto;
}

.ink-rescue-dialog .ir-btn-primary {
  background: var(--ir-accent);
  border-color: var(--ir-accent);
  color: var(--ir-accent-text);
}

.ink-rescue-dialog .ir-btn-primary:hover:not(:disabled) {
  background: var(--ir-accent-hover);
  border-color: var(--ir-accent-hover);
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

  for (const item of skipped) {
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
 * Find the next marked page index after currentPageIndex, wrapping around.
 * Returns -1 if there is no other marked page to jump to.
 * @param {number[]} markedPageIndices
 * @param {number} currentPageIndex
 * @returns {number}
 */
export function nextMarkedPageIndex(markedPageIndices, currentPageIndex) {
  if (!Array.isArray(markedPageIndices) || markedPageIndices.length === 0) {
    return -1;
  }
  if (markedPageIndices.length === 1 && markedPageIndices[0] === currentPageIndex) {
    return -1;
  }
  for (const idx of markedPageIndices) {
    if (idx > currentPageIndex) {
      return idx;
    }
  }
  return markedPageIndices[0];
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
      ariaLabel: 'No PDF pages available for ink preview',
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
  const strokeWord = rawMarks.length === 1 ? 'stroke' : 'strokes';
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
    ariaLabel: `Ink-only preview of page ${pageNumber} of ${summary.pageCount}: ${rawMarks.length} recoverable ${strokeWord}`,
  };
}

function formatHumanPages(pageIndices) {
  if (!pageIndices || pageIndices.length === 0) {
    return '';
  }
  const oneBased = pageIndices.map((idx) => idx + 1);
  if (oneBased.length === 1) {
    return `Page ${oneBased[0]}`;
  }
  if (oneBased.length <= 4) {
    return `Pages ${oneBased.join(', ')}`;
  }
  return `Pages ${oneBased.slice(0, 3).join(', ')} +${oneBased.length - 3} more`;
}

function setButtonDisabled(button, disabled) {
  button.disabled = Boolean(disabled);
  if (disabled) {
    button.setAttribute('disabled', '');
    button.setAttribute('aria-disabled', 'true');
  } else {
    button.removeAttribute('disabled');
    button.removeAttribute('aria-disabled');
  }
}

function clearElement(node) {
  while (node.firstChild) {
    node.removeChild(node.firstChild);
  }
}

function createDomHelpers(doc) {
  function h(tag, attrs, text) {
    const node = doc.createElementNS(XHTML_NS, tag);
    if (attrs) {
      for (const [key, value] of Object.entries(attrs)) {
        if (value === undefined || value === null || value === false) {
          continue;
        }
        if (value === true) {
          node.setAttribute(key, '');
        } else {
          node.setAttribute(key, String(value));
        }
      }
    }
    if (text !== undefined && text !== null) {
      node.textContent = String(text);
    }
    return node;
  }

  function s(tag, attrs, text) {
    const node = doc.createElementNS(SVG_NS, tag);
    if (attrs) {
      for (const [key, value] of Object.entries(attrs)) {
        if (value !== undefined && value !== null) {
          node.setAttribute(key, String(value));
        }
      }
    }
    if (text !== undefined && text !== null) {
      node.textContent = String(text);
    }
    return node;
  }

  function iconSvg(pathD) {
    const svg = s('svg', {
      width: '14',
      height: '14',
      viewBox: '0 0 16 16',
      fill: 'none',
      'aria-hidden': 'true',
    });
    svg.appendChild(s('path', {
      d: pathD,
      stroke: 'currentColor',
      'stroke-width': '1.75',
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round',
    }));
    return svg;
  }

  return { h, s, iconSvg };
}

/**
 * Show an accessible modal preview dialog for recoverable PDF ink marks inside
 * Zotero's main XUL window.
 *
 * @param {Window} win Zotero main XUL window
 * @param {string} title Attachment or PDF title shown to the user
 * @param {{
 *   pages?: Array<{ width: number, height: number }>,
 *   marks?: Array<{ pageIndex: number, paths: number[][], width?: number, color?: string, author?: string, comment?: string }>,
 *   skipped?: Array<{ pageIndex: number, reason: string }>
 * }} report Inspection report of recoverable marks and skipped items
 * @returns {Promise<boolean>} Resolves true if user confirms working copy creation, false otherwise
 */
export function preview(win, title, report) {
  if (!win || !win.document || !win.document.documentElement) {
    return Promise.reject(new TypeError('preview() requires a Zotero window with document.documentElement'));
  }

  const doc = win.document;
  const root = doc.documentElement;
  const summary = summarizeReport(report);
  const { h, s, iconSvg } = createDomHelpers(doc);

  dialogSequence += 1;
  const titleId = `ink-rescue-dialog-title-${dialogSequence}`;
  const descId = `ink-rescue-dialog-desc-${dialogSequence}`;
  const displayTitle = typeof title === 'string' && title.trim() ? title.trim() : 'PDF attachment';

  const dialog = h('dialog', {
    class: 'ink-rescue-dialog',
    'aria-labelledby': titleId,
    'aria-describedby': descId,
  });

  const styleEl = h('style', null, SCOPED_CSS);
  dialog.appendChild(styleEl);

  // Header
  const header = h('header', { class: 'ir-header' });
  const titleWrap = h('div', { class: 'ir-title-wrap' });
  const heading = h('h2', { id: titleId, class: 'ir-title' }, 'Ink Rescue');
  const docTitle = h('p', { class: 'ir-doc-title' }, displayTitle);
  titleWrap.appendChild(heading);
  titleWrap.appendChild(docTitle);

  const closeBtn = h('button', {
    type: 'button',
    class: 'ir-close-btn',
    'aria-label': 'Close preview',
    title: 'Close preview',
  });
  closeBtn.appendChild(iconSvg('M 4 4 L 12 12 M 12 4 L 4 12'));

  const logo = iconSvg('M2 12 C5 10 8 1 5 2 S1 14 5 10 L8 7 L7 11 Q9 8 10 10 T14 9 M2 14 L14 14');
  logo.setAttribute('class', 'ir-logo');
  logo.setAttribute('width', '36');
  logo.setAttribute('height', '36');
  header.appendChild(logo);
  header.appendChild(titleWrap);
  header.appendChild(closeBtn);
  dialog.appendChild(header);

  // Body
  const body = h('div', { class: 'ir-body' });

  // Left: Ink-only SVG preview pane
  const previewPane = h('section', {
    class: 'ir-preview-pane',
    'aria-label': 'Ink-only page preview',
  });

  const paneHeader = h('div', { class: 'ir-pane-header' });
  paneHeader.appendChild(h('span', { class: 'ir-pane-label' }, 'Ink-only page preview'));
  const zoom = h('button', { type: 'button', class: 'ir-zoom' }, 'Fit ink');
  paneHeader.appendChild(zoom);
  previewPane.appendChild(paneHeader);

  const stage = h('div', { class: 'ir-stage' });
  const svg = s('svg', {
    class: 'ir-svg',
    role: 'img',
    preserveAspectRatio: 'xMidYMid meet',
  });
  const stageOverlay = h('div', { class: 'ir-stage-note', hidden: true });
  const stageEmpty = h('p', { class: 'ir-stage-empty', hidden: true }, 'No PDF pages available to preview.');

  stage.appendChild(svg);
  stage.appendChild(stageOverlay);
  stage.appendChild(stageEmpty);
  previewPane.appendChild(stage);

  previewPane.appendChild(
    h(
      'p',
      { class: 'ir-ink-caption' },
      'Only the marks that will become editable are shown.',
    ),
  );

  // Page navigation
  const nav = h('nav', { class: 'ir-nav', 'aria-label': 'Page navigation' });
  const prevBtn = h('button', {
    type: 'button',
    'aria-label': 'Previous page',
  });
  prevBtn.appendChild(iconSvg('M 10 3 L 5 8 L 10 13'));
  prevBtn.appendChild(h('span', null, 'Previous'));

  const pageStatus = h('div', {
    class: 'ir-page-status',
    'aria-live': 'polite',
    'aria-atomic': 'true',
  });

  const nextBtn = h('button', {
    type: 'button',
    'aria-label': 'Next page',
  });
  nextBtn.appendChild(h('span', null, 'Next'));
  nextBtn.appendChild(iconSvg('M 6 3 L 11 8 L 6 13'));

  const nextMarkedBtn = h('button', {
    type: 'button',
    'aria-label': 'Jump to next page with ink',
    hidden: summary.pageCount <= 1 || summary.markedPageIndices.length === 0,
  }, 'Next with ink');

  const navStepGroup = h('div', { class: 'ir-nav-group' });
  navStepGroup.appendChild(prevBtn);
  navStepGroup.appendChild(pageStatus);
  navStepGroup.appendChild(nextBtn);

  nav.appendChild(navStepGroup);
  nav.appendChild(nextMarkedBtn);
  nav.hidden = summary.pageCount <= 1;
  previewPane.appendChild(nav);

  // Right: Summary & details sidebar
  const sidebar = h('aside', { class: 'ir-sidebar', 'aria-label': 'Import summary' });

  const stats = h('div', { class: 'ir-stats' });
  const recoverableStat = h('div', { class: 'ir-stat ir-stat-recoverable' });
  recoverableStat.appendChild(h('span', { class: 'ir-stat-value' }, String(summary.recoverableCount)));
  recoverableStat.appendChild(h('span', { class: 'ir-stat-label' }, 'Recoverable'));

  const skippedStat = h('div', { class: 'ir-stat' });
  skippedStat.appendChild(h('span', { class: 'ir-stat-value' }, String(summary.skippedCount)));
  skippedStat.appendChild(h('span', { class: 'ir-stat-label' }, 'Skipped'));

  const pagesStat = h('div', { class: 'ir-stat' });
  pagesStat.appendChild(h('span', { class: 'ir-stat-value' }, String(summary.pageCount)));
  pagesStat.appendChild(h('span', { class: 'ir-stat-label' }, summary.pageCount === 1 ? 'Page' : 'Pages'));

  stats.appendChild(recoverableStat);
  stats.appendChild(skippedStat);
  stats.appendChild(pagesStat);
  sidebar.appendChild(stats);

  // Page strokes card
  const pageCard = h('section', { class: 'ir-card' });
  const pageCardTitle = h('h3', { class: 'ir-card-title' }, 'Current page strokes');
  const pageCardBody = h('div');
  pageCard.appendChild(pageCardTitle);
  pageCard.appendChild(pageCardBody);
  sidebar.appendChild(pageCard);

  // Skipped reason summary card
  const skippedCard = h('section', { class: 'ir-card' });
  skippedCard.appendChild(h('h3', { class: 'ir-card-title' }, 'Kept in the PDF'));
  if (summary.reasonSummary.length > 0) {
    const skippedList = h('ul', { class: 'ir-list' });
    for (const item of summary.reasonSummary) {
      const li = h('li', { class: 'ir-list-item' });
      const left = h('div', { class: 'ir-reason-main' });
      left.appendChild(h('span', null, item.reason[0].toUpperCase() + item.reason.slice(1)));
      const pageStr = formatHumanPages(item.pages);
      if (pageStr) {
        left.appendChild(h('span', { class: 'ir-reason-pages' }, pageStr));
      }
      li.appendChild(left);
      li.appendChild(h('span', { class: 'ir-count-pill' }, String(item.count)));
      skippedList.appendChild(li);
    }
    skippedCard.appendChild(skippedList);
  }
  if (summary.skippedCount) sidebar.appendChild(skippedCard);

  // Safety reassurance callout
  const safetyCallout = h(
    'p',
    { id: descId, class: 'ir-callout' },
    'Your original PDF remains untouched. In the copy, you can edit the recovered marks. Unsupported items stay embedded.',
  );
  if (report.hasNativeNotes) {
    safetyCallout.appendChild(h('strong', null, ' Existing Zotero notes stay with the original.'));
  }
  sidebar.appendChild(safetyCallout);

  if (!summary.canImport) {
    sidebar.appendChild(
      h(
        'p',
        { class: 'ir-callout ir-callout-warn', role: 'status' },
        'No editable pen strokes found. Handwriting in scans or flattened pages cannot be separated from the page.',
      ),
    );
  }

  body.appendChild(previewPane);
  body.appendChild(sidebar);
  dialog.appendChild(body);

  // Footer
  const footer = h('footer', { class: 'ir-footer' });
  footer.appendChild(h('span', { class: 'ir-shortcut-hint' }, summary.pageCount > 1 ? 'Esc to cancel · ← → to change page' : 'Esc to cancel'));

  const actions = h('div', { class: 'ir-actions' });
  const cancelBtn = h('button', { type: 'button', class: 'ir-btn-cancel' }, 'Cancel');
  const acceptBtn = h('button', {
    type: 'button',
    class: 'ir-btn-primary',
  }, 'Create working copy');
  setButtonDisabled(acceptBtn, !summary.canImport);

  actions.appendChild(cancelBtn);
  actions.appendChild(acceptBtn);
  footer.appendChild(actions);
  dialog.appendChild(footer);

  let currentPageIndex = summary.initialPageIndex;
  let fitInk = false;

  function updateZoom() {
    const marks = summary.marksByPage.get(currentPageIndex) ?? [];
    const page = summary.pages[currentPageIndex];
    zoom.hidden = marks.length === 0;
    if (!page) return;
    let left = page.width, right = 0, top = page.height, bottom = 0;
    if (fitInk && marks.length) {
      for (const mark of marks) {
        const pad = 12 + mark.width / 2;
        for (const path of mark.paths) {
          for (let i = 0; i + 1 < path.length; i += 2) {
            const x = path[i], y = page.height - path[i + 1];
            left = Math.min(left, x - pad);
            right = Math.max(right, x + pad);
            top = Math.min(top, y - pad);
            bottom = Math.max(bottom, y + pad);
          }
        }
      }
    }
    const bounds = right > left && bottom > top
      ? [left, top, right - left, bottom - top] : [0, 0, page.width, page.height];
    svg.setAttribute('viewBox', bounds.map(formatCoord).join(' '));
    svg.setAttribute('width', '1024');
    svg.setAttribute('height', formatCoord(1024 * bounds[3] / bounds[2]));
    zoom.textContent = fitInk ? 'Full page' : 'Fit ink';
  }

  function toggleZoom() {
    fitInk = !fitInk;
    updateZoom();
  }

  function renderPageDetails(model) {
    clearElement(pageCardBody);
    if (!model.hasPage) {
      pageCardTitle.textContent = 'Current page strokes';
      pageCardBody.appendChild(h('p', { class: 'ir-muted-copy' }, 'No page selected.'));
      return;
    }

    pageCardTitle.textContent = `Page ${model.pageNumber} strokes (${model.strokeCount})`;
    if (model.strokeCount === 0) {
      pageCardBody.appendChild(h('p', { class: 'ir-muted-copy' }, 'No recoverable ink strokes on this page.'));
      return;
    }

    const uniqueColors = [];
    const seenColors = new Set();
    for (const stroke of model.strokes) {
      if (!seenColors.has(stroke.color)) {
        seenColors.add(stroke.color);
        uniqueColors.push(stroke.color);
      }
    }

    const swatchRow = h('div', { class: 'ir-swatches', 'aria-label': 'Stroke colors on this page' });
    for (const color of uniqueColors) {
      const swatch = h('span', { class: 'ir-swatch', title: color });
      swatch.style.backgroundColor = color;
      swatchRow.appendChild(swatch);
    }
    pageCardBody.appendChild(swatchRow);

    const annotatedStrokes = model.strokes.filter((st) => st.comment);
    if (annotatedStrokes.length > 0) {
      const noteList = h('ul', { class: 'ir-list' });
      for (const stroke of annotatedStrokes) {
        const li = h('li', { class: 'ir-mark-row' });
        const dot = h('span', { class: 'ir-swatch' });
        dot.style.backgroundColor = stroke.color;
        dot.style.marginTop = '3px';
        const labelParts = [];
        if (stroke.author) {
          labelParts.push(stroke.author);
        }
        if (stroke.comment) {
          labelParts.push(stroke.comment);
        }
        li.appendChild(dot);
        li.appendChild(h('span', { class: 'ir-mark-text' }, labelParts.join(': ')));
        noteList.appendChild(li);
      }
      pageCardBody.appendChild(noteList);
    } else {
      const strokeWord = model.strokeCount === 1 ? 'stroke' : 'strokes';
      const authors = [...new Set(model.strokes.map((st) => st.author).filter(Boolean))];
      const by = authors.length > 0 ? ` by ${authors.join(', ')}` : '';
      pageCardBody.appendChild(
        h('p', { class: 'ir-muted-copy' }, `${model.strokeCount} recoverable ${strokeWord}${by} ready to convert.`),
      );
    }
  }

  function renderCurrentPage() {
    const model = buildPagePreviewModel(summary, currentPageIndex);
    clearElement(svg);

    if (!model.hasPage) {
      zoom.hidden = true;
      svg.setAttribute('hidden', '');
      stageOverlay.setAttribute('hidden', '');
      stageEmpty.removeAttribute('hidden');
      pageStatus.textContent = 'No pages';
      setButtonDisabled(prevBtn, true);
      setButtonDisabled(nextBtn, true);
      setButtonDisabled(nextMarkedBtn, true);
      renderPageDetails(model);
      return;
    }

    svg.removeAttribute('hidden');
    stageEmpty.setAttribute('hidden', '');
    updateZoom();
    svg.setAttribute('aria-label', model.ariaLabel);

    // Keep white PDF paper backdrop so dark/colored ink maintains true contrast in dark mode.
    svg.appendChild(s('rect', {
      x: '0',
      y: '0',
      width: formatCoord(model.width),
      height: formatCoord(model.height),
      fill: '#ffffff',
    }));

    const strokesGroup = s('g', { class: 'ir-strokes' });
    for (const stroke of model.strokes) {
      const markGroup = s('g', { class: 'ir-mark' });
      const titleParts = [stroke.author, stroke.comment].filter(Boolean);
      if (titleParts.length > 0) {
        markGroup.appendChild(s('title', null, titleParts.join(' — ')));
      }
      for (const d of stroke.pathData) {
        markGroup.appendChild(s('path', {
          d,
          fill: 'none',
          stroke: stroke.color,
          'stroke-width': formatCoord(stroke.width),
          'stroke-linecap': 'round',
          'stroke-linejoin': 'round',
        }));
      }
      strokesGroup.appendChild(markGroup);
    }
    svg.appendChild(strokesGroup);

    if (model.strokeCount === 0) {
      stageOverlay.textContent = `No recoverable strokes on page ${model.pageNumber}`;
      stageOverlay.removeAttribute('hidden');
    } else {
      stageOverlay.setAttribute('hidden', '');
    }

    clearElement(pageStatus);
    pageStatus.appendChild(h('span', null, `Page ${model.pageNumber} of ${model.pageCount} `));
    const subCount = model.strokeCount === 1 ? '1 stroke' : `${model.strokeCount} strokes`;
    pageStatus.appendChild(h('span', { class: 'ir-page-sub' }, `(${subCount})`));

    setButtonDisabled(prevBtn, currentPageIndex <= 0);
    setButtonDisabled(nextBtn, currentPageIndex >= summary.pageCount - 1);
    const nextInk = nextMarkedPageIndex(summary.markedPageIndices, currentPageIndex);
    setButtonDisabled(nextMarkedBtn, nextInk === -1);

    // Keep keyboard focus inside the dialog if the active nav button just became disabled.
    const active = doc.activeElement;
    if (active && active.disabled) {
      if (active === prevBtn && !nextBtn.disabled) {
        nextBtn.focus?.();
      } else if (active === nextBtn && !prevBtn.disabled) {
        prevBtn.focus?.();
      } else {
        (acceptBtn.disabled ? cancelBtn : acceptBtn).focus?.();
      }
    }

    renderPageDetails(model);
  }

  function goToPage(nextIndex) {
    if (summary.pageCount === 0) {
      return;
    }
    const clamped = Math.max(0, Math.min(summary.pageCount - 1, nextIndex));
    if (clamped !== currentPageIndex) {
      currentPageIndex = clamped;
      renderCurrentPage();
    }
  }

  renderCurrentPage();

  const previousFocus = doc.activeElement ?? null;
  const interactiveControls = [closeBtn, zoom, prevBtn, nextBtn, nextMarkedBtn, cancelBtn, acceptBtn];

  return new Promise((resolve, reject) => {
    let settled = false;

    const onAcceptClick = () => finish(true);
    const onCancelClick = () => finish(false);
    const onPrevClick = () => goToPage(currentPageIndex - 1);
    const onNextClick = () => goToPage(currentPageIndex + 1);
    const onNextMarkedClick = () => {
      const target = nextMarkedPageIndex(summary.markedPageIndices, currentPageIndex);
      if (target !== -1) {
        goToPage(target);
      }
    };

    const onDialogCancel = (event) => {
      event?.preventDefault?.();
      finish(false);
    };

    const onDialogClose = () => {
      finish(dialog.returnValue === 'accept');
    };

    const onUnload = () => {
      finish(false);
    };

    const onWinKeyDown = (event) => {
      if (event?.key === 'Escape') {
        event.preventDefault?.();
        event.stopPropagation?.();
        finish(false);
      }
    };

    const onDialogKeyDown = (event) => {
      if (!event) {
        return;
      }
      if (event.key === 'Escape') {
        event.preventDefault?.();
        event.stopPropagation?.();
        finish(false);
        return;
      }
      if (event.key === 'Tab') {
        const focusables = interactiveControls.filter((ctrl) => !ctrl.disabled && !ctrl.hidden);
        if (focusables.length === 0) {
          event.preventDefault?.();
          return;
        }
        const active = doc.activeElement;
        const currentIdx = focusables.indexOf(active);
        if (event.shiftKey) {
          if (currentIdx <= 0) {
            event.preventDefault?.();
            focusables[focusables.length - 1].focus?.();
          }
        } else if (currentIdx === -1 || currentIdx === focusables.length - 1) {
          event.preventDefault?.();
          focusables[0].focus?.();
        }
        return;
      }
      if (!event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey) {
        if (event.key === 'ArrowLeft' || event.key === 'PageUp') {
          event.preventDefault?.();
          goToPage(currentPageIndex - 1);
        } else if (event.key === 'ArrowRight' || event.key === 'PageDown') {
          event.preventDefault?.();
          goToPage(currentPageIndex + 1);
        }
      }
    };

    function cleanup(accepted) {
      zoom.removeEventListener('click', toggleZoom);
      acceptBtn.removeEventListener('click', onAcceptClick);
      cancelBtn.removeEventListener('click', onCancelClick);
      closeBtn.removeEventListener('click', onCancelClick);
      prevBtn.removeEventListener('click', onPrevClick);
      nextBtn.removeEventListener('click', onNextClick);
      nextMarkedBtn.removeEventListener('click', onNextMarkedClick);
      dialog.removeEventListener('cancel', onDialogCancel);
      dialog.removeEventListener('close', onDialogClose);
      dialog.removeEventListener('keydown', onDialogKeyDown);
      win.removeEventListener?.('keydown', onWinKeyDown, true);
      win.removeEventListener?.('unload', onUnload);

      if (dialog.open && typeof dialog.close === 'function') {
        try {
          dialog.close(accepted ? 'accept' : 'cancel');
        } catch {
          // Ignore close errors during window teardown
        }
      }
      if (typeof dialog.remove === 'function') {
        dialog.remove();
      } else if (dialog.parentNode && typeof dialog.parentNode.removeChild === 'function') {
        dialog.parentNode.removeChild(dialog);
      }

      if (previousFocus && typeof previousFocus.focus === 'function' && previousFocus.isConnected !== false) {
        try {
          previousFocus.focus();
        } catch {
          // Ignore focus errors if prior target is gone
        }
      }
    }

    function finish(accepted) {
      if (settled) {
        return;
      }
      settled = true;
      cleanup(Boolean(accepted));
      resolve(Boolean(accepted));
    }

    zoom.addEventListener('click', toggleZoom);
    acceptBtn.addEventListener('click', onAcceptClick);
    cancelBtn.addEventListener('click', onCancelClick);
    closeBtn.addEventListener('click', onCancelClick);
    prevBtn.addEventListener('click', onPrevClick);
    nextBtn.addEventListener('click', onNextClick);
    nextMarkedBtn.addEventListener('click', onNextMarkedClick);
    dialog.addEventListener('cancel', onDialogCancel);
    dialog.addEventListener('close', onDialogClose);
    dialog.addEventListener('keydown', onDialogKeyDown);
    win.addEventListener?.('keydown', onWinKeyDown, true);
    win.addEventListener?.('unload', onUnload);

    try {
      root.appendChild(dialog);
      dialog.showModal();
    } catch (error) {
      if (!settled) {
        settled = true;
        cleanup(false);
        reject(error);
      }
      return;
    }

    try {
      const initialFocus = acceptBtn.disabled ? cancelBtn : acceptBtn;
      initialFocus.focus?.();
    } catch {
      // Ignore focus failures in minimal window mocks
    }
  });
}

import { GLASS_CSS, builders, CROSS } from './glass.js';

const INK_TYPE = 15; // PDF.js AnnotationType.INK
const PILL_ID = 'ink-rescue-reader-pill';
const STYLE_ID = 'ink-rescue-reader-style';

const PILL_CSS = `
#${PILL_ID} {
  position: fixed;
  left: 50%;
  bottom: 22px;
  z-index: 90;
  translate: -50% 0;
  pointer-events: none;
  animation: ir-pill-in 380ms var(--spring);
}

#${PILL_ID} .ir-rp-inner {
  display: inline-flex;
  align-items: center;
  gap: 12px;
  padding: 7px 8px 7px 18px;
  border-radius: 99px;
  pointer-events: auto;
  max-width: calc(100vw - 24px);
}

#${PILL_ID}.is-done .ir-rp-inner {
  padding: 9px 10px 9px 18px;
}

#${PILL_ID} .ir-rp-text {
  font-weight: 560;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

#${PILL_ID} .ir-main {
  min-height: 34px;
  padding: 0 16px;
  font-size: 13px;
}

#${PILL_ID} .ir-rp-close {
  min-width: 30px;
  min-height: 30px;
  color: var(--soft);
}

#${PILL_ID} .ir-rp-close:hover { color: var(--ink); }

#${PILL_ID}.is-out {
  opacity: 0;
  translate: -50% 10px;
  transition: opacity 220ms ease, translate 220ms ease;
  pointer-events: none;
}

:root[data-color-scheme="dark"] #${PILL_ID} {
  --ink: #f5f7fa;
  --soft: #b9c3ce;
  --accent: #3f63ff;
  --accent-top: #5b7bff;
  --glass: rgb(24 32 42 / 0.72);
  --glass-top: rgb(255 255 255 / 0.1);
  --edge: rgb(255 255 255 / 0.16);
  --shine: rgb(255 255 255 / 0.34);
  --hover: rgb(255 255 255 / 0.1);
  --shade: rgb(0 0 0 / 0.6);
}

:root[data-color-scheme="light"] #${PILL_ID} {
  --ink: #0b0f14;
  --soft: #434d58;
  --accent: #2346e0;
  --accent-top: #3b5cf0;
  --glass: rgb(255 255 255 / 0.68);
  --glass-top: rgb(255 255 255 / 0.44);
  --edge: rgb(255 255 255 / 0.85);
  --shine: rgb(255 255 255 / 0.95);
  --hover: rgb(11 15 20 / 0.07);
  --shade: rgb(20 40 70 / 0.28);
}

@keyframes ir-pill-in {
  from { opacity: 0; transform: translateY(14px) scale(0.96); }
}

@media (prefers-reduced-motion: reduce) {
  #${PILL_ID} { animation: none; transition: none; }
}
`;

/**
 * Registers the floating glass pill inside Zotero 11's PDF reader.
 * Uses PDF.js's own worker (`getAnnotationsByType`) so checking a PDF never parses it on the main thread.
 */
export function registerReaderPill({ pluginID, getItem, hasCopy, isCopy, onRescue }) {
  const dismissed = new Set();
  const pendingDone = new Set();
  const attachedDocs = new WeakSet();
  const documents = new Set();
  let stopped = false;

  const wait = (win, ms) => new Promise(resolve => win.setTimeout(resolve, ms));

  function removePill(doc) {
    doc.getElementById(PILL_ID)?.remove();
  }

  function ensureStyle(doc) {
    if (doc.getElementById(STYLE_ID)) return;
    const { h } = builders(doc);
    const style = h('style', { id: STYLE_ID }, GLASS_CSS + PILL_CSS);
    (doc.head || doc.documentElement).append(style);
    documents.add(new WeakRef(doc));
  }

  function mountPill(doc, { mode, item, win }) {
    if (stopped) return;
    removePill(doc);
    ensureStyle(doc);
    const { h, iconButton } = builders(doc);
    const done = mode === 'done';
    const text = done
      ? 'Done. Click any mark to change its color or erase it.'
      : 'Handwriting from another app';
    const closeLabel = done ? 'Close' : 'Not now';
    const closeBtn = iconButton(closeLabel, CROSS, 'ir-rp-close');
    const actionBtn = done ? '' : h('button', { type: 'button', class: 'ir-main' }, 'Make editable');
    const root = h('div', {
      id: PILL_ID,
      class: done ? 'ink-rescue is-done' : 'ink-rescue',
      role: 'status',
      'aria-live': 'polite',
    }, h('div', { class: 'ir-rp-inner ir-glass' },
      h('span', { class: 'ir-rp-text' }, text),
      actionBtn,
      closeBtn,
    ));

    let timer;
    const dismiss = (remember) => {
      if (timer) doc.defaultView?.clearTimeout(timer);
      if (remember && item) dismissed.add(item.id);
      root.classList.add('is-out');
      doc.defaultView?.setTimeout(() => root.remove(), 240);
    };

    closeBtn.addEventListener('click', () => dismiss(!done));
    if (!done) {
      actionBtn.addEventListener('click', () => {
        root.remove();
        onRescue(item, win);
      });
    } else {
      timer = doc.defaultView?.setTimeout(() => dismiss(false), 6500);
    }

    (doc.body || doc.documentElement).append(root);

  }

  async function waitForView(reader, win) {
    for (let i = 0; i < 40 && !stopped; i++) {
      const view = reader._internalReader?._primaryView;
      if (view) return view;
      await wait(win, 125);
    }
  }

  async function detectInk(view, win) {
    await view.initializedPromise;
    const rawWin = view._iframeWindow?.wrappedJSObject ?? view._iframeWindow;
    let pdfDoc = rawWin?.PDFViewerApplication?.pdfDocument;
    for (let i = 0; !pdfDoc && i < 25 && !stopped; i++) {
      await wait(win, 120);
      pdfDoc = rawWin?.PDFViewerApplication?.pdfDocument;
    }
    if (!pdfDoc?.getAnnotationsByType || stopped) return false;
    const SetCtor = rawWin.Set ?? Set;
    // A reader-realm Set cannot iterate an array from the plugin sandbox.
    const annots = await pdfDoc.getAnnotationsByType(new SetCtor().add(INK_TYPE));
    return Array.isArray(annots) ? annots.length > 0 : Boolean(annots?.size);
  }

  async function inspect(reader) {
    const mainWin = Zotero.getMainWindow();
    if (!mainWin || stopped) return;
    const item = getItem(reader.itemID);
    if (!item || !item.isPDFAttachment?.() || item.deleted || item.libraryID !== Zotero.Libraries.userLibraryID) return;
    const view = await waitForView(reader, mainWin);
    if (!view || stopped) return;
    await view.initializedPromise;
    const doc = view._iframeWindow?.document;
    if (!doc || stopped) return;

    if (pendingDone.has(item.id)) {
      pendingDone.delete(item.id);
      mountPill(doc, { mode: 'done', item, win: mainWin });
      return;
    }

    if (doc.getElementById(PILL_ID)?.classList.contains('is-done')) return;
    if (dismissed.has(item.id) || hasCopy(item) || isCopy(item)) {
      removePill(doc);
      return;
    }

    try {
      if (await detectInk(view, mainWin)) {
        mountPill(doc, { mode: 'prompt', item, win: mainWin });
      } else {
        removePill(doc);
      }
    } catch {
      // Never disturb the reader if PDF.js is mid-reload or closed.
    }
  }

  const listener = ({ reader }) => {
    const doc = reader._internalReader?._primaryView?._iframeWindow?.document;
    if (doc && attachedDocs.has(doc)) return;
    if (doc) attachedDocs.add(doc);
    inspect(reader);
  };
  Zotero.Reader.registerEventListener('renderToolbar', listener, pluginID);

  return {
    markDone(copyItem) {
      if (copyItem?.id) pendingDone.add(copyItem.id);
    },
    inspectAll() {
      for (const reader of Zotero.Reader._readers ?? []) inspect(reader);
    },
    destroy() {
      stopped = true;
      Zotero.Reader.unregisterEventListener('renderToolbar', listener);
      for (const ref of documents) {
        try {
          const doc = ref.deref();
          if (doc) {
            removePill(doc);
            doc.getElementById(STYLE_ID)?.remove();
          }
        } catch { /* window may already be gone */ }
      }
      documents.clear();
    },
  };
}

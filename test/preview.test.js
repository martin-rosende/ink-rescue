import test from 'node:test';
import assert from 'node:assert/strict';

import {
  XHTML_NS,
  SVG_NS,
  sanitizeColor,
  transformPathToSvg,
  normalizeReport,
  summarizeReport,
  buildPagePreviewModel,
  preview,
} from '../src/preview.js';

function createMockDom() {
  class MockNode {
    constructor(nodeType) {
      this.nodeType = nodeType;
      this.parentNode = null;
      this.childNodes = [];
    }

    get firstChild() {
      return this.childNodes[0] ?? null;
    }

    appendChild(child) {
      if (child.parentNode) {
        child.parentNode.removeChild(child);
      }
      child.parentNode = this;
      this.childNodes.push(child);
      return child;
    }

    removeChild(child) {
      const idx = this.childNodes.indexOf(child);
      if (idx !== -1) {
        this.childNodes.splice(idx, 1);
        child.parentNode = null;
      }
      return child;
    }

    remove() {
      if (this.parentNode) {
        this.parentNode.removeChild(this);
      }
    }
  }

  class MockElement extends MockNode {
    constructor(namespaceURI, tagName, ownerDocument) {
      super(1);
      this.namespaceURI = namespaceURI;
      this.tagName = tagName;
      this.ownerDocument = ownerDocument;
      this.attributes = new Map();
      this.listeners = new Map();
      this.style = {};
      this.disabled = false;
      this.open = false;
      this.returnValue = '';
      this._textContent = '';
    }

    get isConnected() {
      let cur = this;
      while (cur) {
        if (cur === this.ownerDocument.documentElement) {
          return true;
        }
        cur = cur.parentNode;
      }
      return false;
    }

    get hidden() {
      return this.attributes.has('hidden');
    }

    set hidden(val) {
      if (val) {
        this.attributes.set('hidden', '');
      } else {
        this.attributes.delete('hidden');
      }
    }

    get textContent() {
      return this.childNodes.map((c) => c.textContent ?? '').join('');
    }

    set textContent(val) {
      this.childNodes = [];
      const str = val === undefined || val === null ? '' : String(val);
      if (str.length > 0) {
        const textNode = new MockNode(3);
        textNode.textContent = str;
        textNode.parentNode = this;
        this.childNodes.push(textNode);
      }
    }

    set innerHTML(_val) {
      throw new Error('innerHTML must never be used');
    }

    setAttribute(name, value) {
      this.attributes.set(name, String(value));
    }

    getAttribute(name) {
      return this.attributes.has(name) ? this.attributes.get(name) : null;
    }

    hasAttribute(name) {
      return this.attributes.has(name);
    }

    removeAttribute(name) {
      this.attributes.delete(name);
    }

    addEventListener(type, fn, capture = false) {
      if (!this.listeners.has(type)) {
        this.listeners.set(type, []);
      }
      this.listeners.get(type).push({ fn, capture: Boolean(capture) });
    }

    removeEventListener(type, fn, capture = false) {
      const list = this.listeners.get(type);
      if (!list) {
        return;
      }
      const next = list.filter((entry) => !(entry.fn === fn && entry.capture === Boolean(capture)));
      if (next.length === 0) {
        this.listeners.delete(type);
      } else {
        this.listeners.set(type, next);
      }
    }

    dispatchEvent(event) {
      const evt = event;
      if (!evt.target) {
        evt.target = this;
      }
      const list = [...(this.listeners.get(evt.type) ?? [])];
      for (const entry of list) {
        entry.fn(evt);
      }
    }

    focus() {
      this.ownerDocument.activeElement = this;
    }

    click() {
      if (this.disabled) {
        return;
      }
      this.dispatchEvent(createEvent('click', { target: this }));
    }

    showModal() {
      if (this.tagName !== 'dialog' || this.namespaceURI !== XHTML_NS) {
        throw new Error('showModal called on non-XHTML dialog');
      }
      this.open = true;
    }

    close(returnValue = '') {
      const wasOpen = this.open;
      this.open = false;
      this.returnValue = String(returnValue);
      if (wasOpen) {
        this.dispatchEvent(createEvent('close', { target: this }));
      }
    }
  }

  function createEvent(type, props = {}) {
    const evt = {
      type,
      defaultPrevented: false,
      propagationStopped: false,
      preventDefault() {
        evt.defaultPrevented = true;
      },
      stopPropagation() {
        evt.propagationStopped = true;
      },
      ...props,
    };
    return evt;
  }

  const doc = {
    activeElement: null,
    documentElement: null,
    createdNonNamespaced: false,
    createElement() {
      doc.createdNonNamespaced = true;
      throw new Error('createElement() without namespace must not be used in XUL window');
    },
    createElementNS(ns, tag) {
      return new MockElement(ns, tag, doc);
    },
  };

  const xulRoot = new MockElement('http://www.mozilla.org/keymaster/gatekeeper/there.is.only.xul', 'window', doc);
  const initialFocusEl = new MockElement(XHTML_NS, 'button', doc);
  xulRoot.appendChild(initialFocusEl);
  doc.documentElement = xulRoot;
  doc.activeElement = initialFocusEl;

  const winListeners = new Map();
  const win = {
    document: doc,
    addEventListener(type, fn, capture = false) {
      if (!winListeners.has(type)) {
        winListeners.set(type, []);
      }
      winListeners.get(type).push({ fn, capture: Boolean(capture) });
    },
    removeEventListener(type, fn, capture = false) {
      const list = winListeners.get(type);
      if (!list) {
        return;
      }
      const next = list.filter((entry) => !(entry.fn === fn && entry.capture === Boolean(capture)));
      if (next.length === 0) {
        winListeners.delete(type);
      } else {
        winListeners.set(type, next);
      }
    },
    dispatchEvent(event) {
      const list = [...(winListeners.get(event.type) ?? [])];
      for (const entry of list) {
        entry.fn(event);
      }
    },
    listenerCount() {
      let count = 0;
      for (const list of winListeners.values()) {
        count += list.length;
      }
      return count;
    },
  };

  return { win, doc, xulRoot, initialFocusEl, createEvent };
}

function findAll(root, predicate) {
  const results = [];
  function walk(node) {
    if (node.nodeType === 1 && predicate(node)) {
      results.push(node);
    }
    for (const child of node.childNodes ?? []) {
      walk(child);
    }
  }
  walk(root);
  return results;
}

function findButtonByText(root, label) {
  return findAll(
    root,
    (node) => node.tagName === 'button' && node.textContent.includes(label),
  )[0] ?? null;
}

test('sanitizeColor accepts hex colors and rejects unsafe values', () => {
  assert.equal(sanitizeColor('#1d4ed8'), '#1d4ed8');
  assert.equal(sanitizeColor(' #abc '), '#abc');
  assert.equal(sanitizeColor('#FF00AA80'), '#FF00AA80');
  assert.equal(sanitizeColor('red; background: url(https://evil.test)'), '#1d4ed8');
  assert.equal(sanitizeColor('javascript:alert(1)', '#000000'), '#000000');
  assert.equal(sanitizeColor(null), '#1d4ed8');
});

test('transformPathToSvg transforms bottom-left PDF coords to top-left SVG coords', () => {
  assert.equal(transformPathToSvg([10, 20, 110, 720], 792), 'M 10 772 L 110 72');
  assert.equal(transformPathToSvg([50, 100], 200), 'M 50 100 L 50 100');
  assert.equal(transformPathToSvg([10.126, 20.334, 30, 100], 100), 'M 10.13 79.67 L 30 0');
  // Unpaired trailing coordinate and non-finite pairs are safely ignored.
  assert.equal(transformPathToSvg([10, 20, Number.NaN, 50, 30, 40, 999], 100), 'M 10 80 L 30 60');
  assert.equal(transformPathToSvg([], 100), '');
  assert.equal(transformPathToSvg([10, 20], 0), '');
});

test('summarizeReport groups counts, reasons, pages, and chooses initial marked page', () => {
  const summary = summarizeReport({
    pages: [
      { width: 612, height: 792 },
      { width: 612, height: 792 },
      { width: 800, height: 600 },
    ],
    marks: [
      { pageIndex: 2, paths: [[10, 10, 20, 20]], width: 2, color: '#cc0000', author: 'Ana', comment: 'Note' },
      { pageIndex: 1, paths: [[5, 5, 15, 15]], width: 1.5, color: '#003399', author: '', comment: '' },
    ],
    skipped: [
      { pageIndex: 2, reason: 'Transparent ink' },
      { pageIndex: 0, reason: 'Transparent ink' },
      { pageIndex: 1, reason: 'Digital signature' },
    ],
  });

  assert.equal(summary.pageCount, 3);
  assert.equal(summary.recoverableCount, 2);
  assert.equal(summary.skippedCount, 3);
  assert.equal(summary.canImport, true);
  assert.deepEqual(summary.markedPageIndices, [1, 2]);
  assert.equal(summary.initialPageIndex, 1);
  assert.deepEqual(summary.reasonSummary, [
    { reason: 'Transparent ink', count: 2, pages: [0, 2] },
    { reason: 'Digital signature', count: 1, pages: [1] },
  ]);
});

test('normalizeReport and buildPagePreviewModel handle malformed/empty inputs safely', () => {
  const normalized = normalizeReport(null);
  assert.deepEqual(normalized, { pages: [], marks: [], skipped: [] });

  const summary = summarizeReport(normalized);
  assert.equal(summary.canImport, false);
  assert.equal(summary.initialPageIndex, -1);

  const model = buildPagePreviewModel(summary, 0);
  assert.equal(model.hasPage, false);
  assert.equal(model.strokes.length, 0);
});

test('preview rejects cleanly if window or documentElement is missing', async () => {
  await assert.rejects(() => preview(null, 'Paper', {}), TypeError);
  await assert.rejects(() => preview({ document: {} }, 'Paper', {}), TypeError);
});

test('preview builds XHTML dialog and SVG preview, sanitizes untrusted text, and resolves true on accept', async () => {
  const { win, doc, xulRoot, initialFocusEl } = createMockDom();
  const report = {
    pages: [
      { width: 612, height: 792 },
      { width: 600, height: 800 },
    ],
    marks: [
      {
        pageIndex: 1,
        paths: [[50, 700, 150, 600]],
        width: 2.5,
        color: '#e11d48',
        author: '<img src=x onerror=alert(1)>',
        comment: 'Check proof',
      },
      {
        pageIndex: 1,
        paths: [[10, 10]],
        width: 0,
        color: 'red; background:url(https://evil.invalid)',
        author: '',
        comment: '',
      },
    ],
    skipped: [
      { pageIndex: 0, reason: 'Transparent ink' },
      { pageIndex: 1, reason: 'Transparent ink' },
      { pageIndex: 1, reason: '<script>evil()</script>' },
    ],
  };

  const promise = preview(win, '<b>Paper</b>.pdf', report);

  assert.equal(doc.createdNonNamespaced, false);
  const dialog = xulRoot.childNodes.find((n) => n.tagName === 'dialog');
  assert.ok(dialog, 'dialog should be appended to documentElement');
  assert.equal(dialog.namespaceURI, XHTML_NS);
  assert.equal(dialog.open, true);

  // Self-contained scoped styles including dark mode.
  const style = findAll(dialog, (n) => n.tagName === 'style')[0];
  assert.ok(style);
  assert.match(style.textContent, /\.ink-rescue-dialog/);
  assert.match(style.textContent, /prefers-color-scheme:\s*dark/);
  assert.doesNotMatch(style.textContent, /https?:\/\//);

  // All non-SVG elements use XHTML_NS; all SVG elements use SVG_NS.
  const svgs = findAll(dialog, (n) => n.tagName === 'svg');
  assert.ok(svgs.length >= 1);
  for (const node of findAll(dialog, () => true)) {
    assert.ok(
      node.namespaceURI === XHTML_NS || node.namespaceURI === SVG_NS,
      `Unexpected namespace ${node.namespaceURI} on ${node.tagName}`,
    );
  }

  // Starts on pageIndex 1 (page 2 of 2) where recoverable marks begin.
  const mainSvg = svgs.find((s) => s.getAttribute('class') === 'ir-svg');
  assert.ok(mainSvg);
  assert.equal(mainSvg.namespaceURI, SVG_NS);
  assert.equal(mainSvg.getAttribute('viewBox'), '0 0 600 800');
  assert.match(mainSvg.getAttribute('aria-label'), /Page 2 of 2: 2 editable marks/);

  const strokePaths = findAll(mainSvg, (n) => n.tagName === 'path');
  assert.equal(strokePaths.length, 2);
  assert.equal(strokePaths[0].getAttribute('d'), 'M 50 100 L 150 200');
  assert.equal(strokePaths[0].getAttribute('stroke'), '#e11d48');
  assert.equal(strokePaths[0].getAttribute('stroke-width'), '2.5');
  assert.equal(strokePaths[1].getAttribute('d'), 'M 10 790 L 10 790');
  assert.equal(strokePaths[1].getAttribute('stroke'), '#1d4ed8');
  assert.equal(strokePaths[1].getAttribute('stroke-width'), '1');

  // Verify copy & counts & untrusted text stored safely as textContent.
  const fullText = dialog.textContent;
  assert.match(fullText, /<b>Paper<\/b>\.pdf/);
  assert.match(fullText, /2 marks you can edit/);
  assert.match(fullText, /original PDF stays as it is/);
  assert.match(fullText, /Transparent ink/);
  assert.match(fullText, /<script>evil\(\)<\/script>/);

  const acceptBtn = findButtonByText(dialog, 'Create editable copy');
  assert.ok(acceptBtn);
  assert.equal(acceptBtn.disabled, false);
  assert.equal(doc.activeElement, acceptBtn);

  acceptBtn.click();
  const result = await promise;
  assert.equal(result, true);
  assert.equal(xulRoot.childNodes.includes(dialog), false);
  assert.equal(win.listenerCount(), 0);
  assert.equal(doc.activeElement, initialFocusEl);
});

test('preview disables import on zero marks and handles Cancel, Escape, and unload cleanup', async () => {
  // 1. Zero marks + Cancel click
  {
    const { win, xulRoot } = createMockDom();
    const promise = preview(win, 'empty.pdf', {
      pages: [{ width: 612, height: 792 }],
      marks: [],
      skipped: [{ pageIndex: 0, reason: 'Flattened scan' }],
    });

    const dialog = xulRoot.childNodes.find((n) => n.tagName === 'dialog');
    const acceptBtn = findButtonByText(dialog, 'Create editable copy');
    assert.equal(acceptBtn.hidden, true);
    assert.match(dialog.textContent, /No editable ink found/);
    assert.match(dialog.textContent, /Flattened scan/);

    const cancelBtn = findButtonByText(dialog, 'Close');
    assert.equal(win.document.activeElement, cancelBtn);
    cancelBtn.click();
    assert.equal(await promise, false);
    assert.equal(xulRoot.childNodes.includes(dialog), false);
    assert.equal(win.listenerCount(), 0);
  }

  // 2. Escape key on dialog
  {
    const { win, xulRoot, createEvent } = createMockDom();
    const promise = preview(win, 'esc.pdf', {
      pages: [{ width: 612, height: 792 }],
      marks: [{ pageIndex: 0, paths: [[10, 10, 20, 20]], width: 2, color: '#000000', author: '', comment: '' }],
      skipped: [],
    });
    const dialog = xulRoot.childNodes.find((n) => n.tagName === 'dialog');
    const evt = createEvent('keydown', { key: 'Escape' });
    win.dispatchEvent(evt);
    assert.equal(evt.defaultPrevented, true);
    assert.equal(await promise, false);
    assert.equal(xulRoot.childNodes.includes(dialog), false);
    assert.equal(win.listenerCount(), 0);
  }

  // 3. Native dialog cancel event
  {
    const { win, xulRoot, createEvent } = createMockDom();
    const promise = preview(win, 'cancel-event.pdf', {
      pages: [{ width: 612, height: 792 }],
      marks: [{ pageIndex: 0, paths: [[10, 10, 20, 20]], width: 2, color: '#000000', author: '', comment: '' }],
      skipped: [],
    });
    const dialog = xulRoot.childNodes.find((n) => n.tagName === 'dialog');
    dialog.dispatchEvent(createEvent('cancel'));
    assert.equal(await promise, false);
    assert.equal(xulRoot.childNodes.includes(dialog), false);
    assert.equal(win.listenerCount(), 0);
  }

  // 4. Window unload event
  {
    const { win, xulRoot, createEvent } = createMockDom();
    const promise = preview(win, 'unload.pdf', {
      pages: [{ width: 612, height: 792 }],
      marks: [{ pageIndex: 0, paths: [[10, 10, 20, 20]], width: 2, color: '#000000', author: '', comment: '' }],
      skipped: [],
    });
    const dialog = xulRoot.childNodes.find((n) => n.tagName === 'dialog');
    win.dispatchEvent(createEvent('unload'));
    assert.equal(await promise, false);
    assert.equal(xulRoot.childNodes.includes(dialog), false);
    assert.equal(win.listenerCount(), 0);
  }
});

test('preview supports page navigation buttons, keyboard arrows, and Tab focus wrapping', async () => {
  const { win, doc, xulRoot, createEvent } = createMockDom();
  const promise = preview(win, 'multipage.pdf', {
    pages: [
      { width: 500, height: 500 },
      { width: 500, height: 500 },
      { width: 500, height: 500 },
    ],
    marks: [
      { pageIndex: 0, paths: [[10, 10, 50, 50]], width: 2, color: '#111111', author: '', comment: '' },
      { pageIndex: 2, paths: [[20, 20, 60, 60]], width: 3, color: '#22c55e', author: '', comment: '' },
    ],
    skipped: [],
  });

  const dialog = xulRoot.childNodes.find((n) => n.tagName === 'dialog');
  const mainSvg = findAll(dialog, (n) => n.tagName === 'svg' && n.getAttribute('class') === 'ir-svg')[0];
  const labeled = label => findAll(dialog, (n) => n.getAttribute('aria-label') === label)[0];
  const [prevBtn, nextBtn, page3] = ['Previous page', 'Next page', 'Page 3, 1 mark'].map(labeled);
  const acceptBtn = findButtonByText(dialog, 'Create editable copy');

  // Starts on page 1 (index 0)
  assert.equal(prevBtn.disabled, true);
  assert.equal(nextBtn.disabled, false);
  assert.equal(labeled('Page 1, 1 mark').getAttribute('aria-current'), 'page');
  assert.match(mainSvg.getAttribute('aria-label'), /Page 1 of 3: 1 editable mark/);

  // Click Next -> empty page 2 (index 1)
  nextBtn.click();
  assert.equal(prevBtn.disabled, false);
  assert.equal(nextBtn.disabled, false);
  assert.match(mainSvg.getAttribute('aria-label'), /Page 2 of 3: 0 editable marks/);
  assert.equal(findAll(mainSvg, (n) => n.tagName === 'path').length, 0);

  // Click the chip of page 3 (index 2)
  page3.click();
  assert.equal(page3.getAttribute('aria-current'), 'page');
  assert.equal(nextBtn.disabled, true);
  assert.match(mainSvg.getAttribute('aria-label'), /Page 3 of 3: 1 editable mark/);
  assert.equal(findAll(mainSvg, (n) => n.tagName === 'path')[0].getAttribute('stroke'), '#22c55e');

  // ArrowLeft returns to page 2
  dialog.dispatchEvent(createEvent('keydown', { key: 'ArrowLeft' }));
  assert.match(mainSvg.getAttribute('aria-label'), /Page 2 of 3/);

  // Clicking Previous while focused moves to page 1 and preserves focus on an enabled control
  prevBtn.focus();
  prevBtn.click();
  assert.match(mainSvg.getAttribute('aria-label'), /Page 1 of 3/);
  assert.equal(prevBtn.disabled, true);
  assert.equal(doc.activeElement, nextBtn);

  // PageDown advances page
  dialog.dispatchEvent(createEvent('keydown', { key: 'PageDown' }));
  assert.match(mainSvg.getAttribute('aria-label'), /Page 2 of 3/);

  // Tab wraps around the enabled controls
  acceptBtn.focus();
  const tabEvt = createEvent('keydown', { key: 'Tab', shiftKey: false });
  dialog.dispatchEvent(tabEvt);
  assert.equal(tabEvt.defaultPrevented, true);
  assert.equal(doc.activeElement, prevBtn);
  dialog.dispatchEvent(createEvent('keydown', { key: 'Tab', shiftKey: true }));
  assert.equal(doc.activeElement, acceptBtn);

  labeled('Close preview').click();
  assert.equal(await promise, false);
  assert.equal(win.listenerCount(), 0);
});

test('preview handles window-level Escape, outside close, and single-page UI cleanly', async () => {
  // Window capture Escape cancels even when focus escaped dialog
  {
    const { win, xulRoot, createEvent } = createMockDom();
    const promise = preview(win, 'single.pdf', {
      pages: [{ width: 612, height: 792 }],
      marks: [{ pageIndex: 0, paths: [[10, 10, 20, 20]], width: 2, color: '#000000', author: '', comment: '' }],
      skipped: [],
    });
    const dialog = xulRoot.childNodes.find((n) => n.tagName === 'dialog');
    assert.equal(findAll(dialog, n => n.tagName === 'nav')[0].hidden, true);

    win.dispatchEvent(createEvent('keydown', { key: 'Escape' }));
    assert.equal(await promise, false);
    assert.equal(xulRoot.childNodes.includes(dialog), false);
    assert.equal(win.listenerCount(), 0);
  }

  // Closing the dialog from outside cancels
  {
    const { win, xulRoot } = createMockDom();
    const pDismiss = preview(win, 'close-dismiss.pdf', {
      pages: [{ width: 612, height: 792 }],
      marks: [{ pageIndex: 0, paths: [[10, 10, 20, 20]], width: 2, color: '#000000', author: '', comment: '' }],
      skipped: [],
    });
    const dialog = xulRoot.childNodes.find((n) => n.tagName === 'dialog');
    dialog.close('');
    assert.equal(await pDismiss, false);
    assert.equal(xulRoot.childNodes.includes(dialog), false);
  }
});

test('preview cleans up dialog and listeners if showModal throws', async () => {
  const { win, xulRoot } = createMockDom();
  const origCreateElementNS = win.document.createElementNS.bind(win.document);
  win.document.createElementNS = (ns, tag) => {
    const el = origCreateElementNS(ns, tag);
    if (tag === 'dialog') {
      el.showModal = () => {
        throw new Error('Modal blocked');
      };
    }
    return el;
  };

  await assert.rejects(() => preview(win, 'broken.pdf', { pages: [], marks: [], skipped: [] }), /Modal blocked/);
  assert.equal(xulRoot.childNodes.filter((n) => n.tagName === 'dialog').length, 0);
  assert.equal(win.listenerCount(), 0);
});

test('Zoom to ink shows a small note and Whole page restores its position', async () => {
  const { win, xulRoot } = createMockDom();
  const pending = preview(win, 'notes.pdf', {
    pages: [{ width: 600, height: 800 }],
    marks: [{ pageIndex: 0, paths: [[20, 750, 100, 700]], color: '#000000', width: 2 }],
    skipped: [], hasNativeNotes: true,
  });
  const dialog = xulRoot.childNodes.find(n => n.tagName === 'dialog');
  const svg = findAll(dialog, n => n.getAttribute('class') === 'ir-svg')[0];
  assert.match(dialog.textContent, /Zotero notes on it are not copied/);
  findButtonByText(dialog, 'Zoom to ink').click();
  assert.equal(svg.getAttribute('viewBox'), '7 37 106 76');
  findButtonByText(dialog, 'Whole page').click();
  assert.equal(svg.getAttribute('viewBox'), '0 0 600 800');
  findButtonByText(dialog, 'Cancel').click();
  assert.equal(await pending, false);
});

test('rotated and cropped pages are drawn as Zotero shows them', () => {
  const { pages, marks } = normalizeReport({
    pages: [{ width: 300, height: 200, toView: [0, -1, 1, 0, 0, 200] }],
    marks: [{ pageIndex: 0, paths: [[0, 0, 200, 300]], color: '#000000', width: 2 }],
  });
  assert.deepEqual(pages, [{ width: 300, height: 200 }]);
  assert.deepEqual(marks[0].paths, [[0, 200, 300, 0]]);
});

test('the real page appears behind the ink, and late pictures of other pages are ignored', async () => {
  const { win, xulRoot } = createMockDom();
  const waiting = [];
  const pending = preview(win, 'notes.pdf', {
    pages: [{ width: 600, height: 800 }, { width: 600, height: 800 }],
    marks: [{ pageIndex: 0, paths: [[20, 750, 100, 700]], color: '#000000', width: 2, evenWidth: true }],
    skipped: [{ pageIndex: 0, reason: 'unsupported annotation type: Line' }, { pageIndex: 0, reason: 'unsupported annotation type: Circle' }],
  }, pageIndex => new Promise((resolve, reject) => waiting.push({ pageIndex, resolve, reject })));
  const dialog = xulRoot.childNodes.find(n => n.tagName === 'dialog');
  const images = () => findAll(dialog, n => n.tagName === 'image').map(n => n.getAttribute('href'));
  const svg = findAll(dialog, n => n.getAttribute('class')?.startsWith('ir-svg'))[0];
  assert.match(dialog.textContent, /1 mark will have an even line/);
  assert.match(dialog.textContent, /Shapes2/);
  assert.equal(svg.getAttribute('class'), 'ir-svg ir-highlight');
  findButtonByText(dialog, 'Highlight ink').click();
  assert.equal(svg.getAttribute('class'), 'ir-svg');
  findAll(dialog, n => n.getAttribute('aria-label') === 'Next page')[0].click();
  waiting[0].resolve('blob:first');
  waiting[1].resolve('blob:second');
  await new Promise(setImmediate);
  assert.deepEqual(images(), ['blob:second']);
  findAll(dialog, n => n.getAttribute('aria-label') === 'Previous page')[0].click();
  waiting[2].reject(new Error('Broken page'));
  await new Promise(setImmediate);
  assert.deepEqual(images(), []);
  findButtonByText(dialog, 'Cancel').click();
  assert.equal(await pending, false);
});

import test from 'node:test';
import assert from 'node:assert/strict';

import { describe, lightColors, openSheet, pathData } from '../src/sheet.js';
const XHTML_NS = 'http://www.w3.org/1999/xhtml';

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
      this.classList = { toggle() {}, remove() {} };
      this.style = { removeProperty() {}, setProperty() {} };
      this.disabled = false;
      this.open = false;
      this.returnValue = '';
      this._textContent = '';
    }

    append(...items) {
      for (let item of items) {
        if (typeof item === 'string') item = Object.assign(new MockNode(3), { textContent: item });
        this.appendChild(item);
      }
    }
    prepend(node) { this.childNodes.unshift(node); node.parentNode = this; }
    replaceChildren(...items) { this.childNodes = []; this.append(...items); }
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
      this.onclick?.();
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
    document: doc, setTimeout, matchMedia: () => ({ matches: true }),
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

const page = { width: 100, height: 200, toView: [1, 0, 0, 1, 0, 0] };
const mark = { pageIndex: 0, color: '#ff0000', paths: [[1, 2, 3, 4]], width: 2 };
const report = { pages: [page], marks: [mark], skipped: [] };
const draw = async i => 'page-' + i;

test('preview transforms PDF coordinates and rounds SVG positions', () => {
  assert.equal(pathData([1.123, 2, 3, 4], page), 'M1.12 198L3 196');
});
test('preview respects rotated pages', () => {
  assert.equal(pathData([1, 2], { ...page, toView: [0, -1, 1, 0, 0, 200] }), 'M2 1');
});
test('neutral ink uses fallback lighting', () => {
  assert.deepEqual(lightColors([{ color: '#111111' }]), ['#4d627d']);
});
test('lighting picks distinct ink colors', () => {
  assert.deepEqual(lightColors([mark, mark, { color: '#00ff00' }]).slice(0, 2), ['#ff0000', '#00ff00']);
});
test('empty scans and unsupported marks get different explanations', () => {
  assert.match(describe({ marks: [], skipped: [] })[0], /No separate/);
  assert.match(describe({ marks: [], skipped: [{ reason: 'white ink' }] })[0], /No editable/);
});
test('preview explains pressure and highlighter treatment', () => {
  const words = describe({ marks: [{ ...mark, evenWidth: true }], skipped: [{ reason: 'transparent ink' }] });
  assert.match(words[2], /pressure.*1 highlighter stroke stays/);
});
test('preview says that a copy of a linked file is stored in Zotero', () => {
  assert.match(describe({ marks: [mark], skipped: [], linked: true })[2], /linked file.*may sync/);
  assert.equal(describe({ marks: [mark], skipped: [], linked: false })[2], '');
});
test('closing during loading suppresses late previews', async () => {
  const { win, xulRoot } = createMockDom();
  const sheet = openSheet(win);
  findAll(xulRoot, n => n.getAttribute('aria-label') === 'Close')[0].click();
  assert.equal(await sheet.ready(report, draw), false);
});
test('Escape cancels and restores focus', async () => {
  const { win, doc, initialFocusEl, createEvent } = createMockDom();
  const sheet = openSheet(win);
  const answer = sheet.ready(report, draw);
  win.dispatchEvent(createEvent('keydown', { key: 'Escape' }));
  assert.equal(await answer, false);
  await sheet.close();
  assert.equal(doc.activeElement, initialFocusEl);
  assert.equal(win.listenerCount(), 0);
});
test('only explicit confirmation starts work', async () => {
  const { win, xulRoot } = createMockDom();
  const sheet = openSheet(win);
  const answer = sheet.ready(report, draw);
  findButtonByText(xulRoot, 'Make editable copy').click();
  assert.equal(await answer, true);
  sheet.working();
  assert.match(xulRoot.textContent, /Making your editable copy/);
  await sheet.landed();
  await sheet.close();
});
test('empty results offer only close', async () => {
  const { win, xulRoot } = createMockDom();
  const sheet = openSheet(win);
  const result = sheet.ready({ ...report, marks: [] }, draw);
  assert.equal(findButtonByText(xulRoot, 'Make editable copy'), null);
  findButtonByText(xulRoot, 'Close').click();
  assert.equal(await result, false);
  await sheet.close();
});
test('errors are rendered as text', async () => {
  const { win, xulRoot } = createMockDom();
  const sheet = openSheet(win);
  const result = sheet.fail('<img src=x>');
  assert.ok(xulRoot.textContent.includes('<img src=x>'));
  findButtonByText(xulRoot, 'Close').click();
  await result;
  await sheet.close();
});
test('arrows skip empty pages and ignore late images', async () => {
  const { win, xulRoot, createEvent } = createMockDom();
  const sheet = openSheet(win);
  let resolve;
  const first = new Promise(done => { resolve = done; });
  sheet.ready({ ...report, marks: [mark, { ...mark, pageIndex: 2 }], pages: [page, page, page] },
    i => i === 0 ? first : draw(i));
  const dialog = findAll(xulRoot, n => n.tagName === 'dialog')[0];
  dialog.dispatchEvent(createEvent('keydown', { key: 'ArrowRight' }));
  resolve('old');
  await first;
  assert.match(dialog.textContent, /Page 3 of 3/);
  assert.deepEqual(findAll(dialog, n => n.tagName === 'img').map(n => n.getAttribute('src')), ['page-2']);
  await sheet.close();
});
test('failed modal startup removes listeners', () => {
  const { win, doc } = createMockDom();
  const create = doc.createElementNS;
  doc.createElementNS = (...args) => Object.assign(create(...args), { showModal() { throw Error('failed'); } });
  assert.throws(() => openSheet(win), /failed/);
  assert.equal(win.listenerCount(), 0);
});

test('keyboard zoom respects modifiers, repeats and explicit zoom direction', async () => {
  const { win, xulRoot, createEvent } = createMockDom();
  const sheet = openSheet(win);
  sheet.ready(report, draw);
  const dialog = findAll(xulRoot, n => n.tagName === 'dialog')[0];
  const paper = findAll(dialog, n => n.getAttribute('class') === 'ir-page')[0];
  const props = new Map();
  paper.style.setProperty = (key, value) => props.set(key, value);
  paper.offsetWidth = 80;
  paper.offsetHeight = 160;
  paper.querySelector = () => ({ getBBox: () => ({ x: 0, y: 0, width: 10, height: 10 }) });
  const press = (key, extra) => dialog.dispatchEvent(createEvent('keydown', { key, ...extra }));
  const zoomed = () => paper.getAttribute('aria-pressed') === 'true';
  press('+', { metaKey: true });
  assert.equal(zoomed(), false);
  press('=');
  press('+');
  assert.equal(zoomed(), true);
  assert.equal(props.get('--zoom'), '3.40');
  press('-');
  assert.equal(zoomed(), false);
  press('z');
  press('z', { repeat: true });
  assert.equal(zoomed(), true);
  press('Z');
  assert.equal(zoomed(), false);
  await sheet.close();
});

test('missing page pictures still leave editable ink and a working confirmation', async () => {
  const { win, xulRoot } = createMockDom();
  const sheet = openSheet(win);
  const result = sheet.ready(report, async () => '');
  await Promise.resolve();
  assert.equal(findAll(xulRoot, n => n.tagName === 'img').length, 0);
  assert.equal(findAll(xulRoot, n => n.getAttribute('class') === 'ir-ink').length, 1);
  findButtonByText(xulRoot, 'Make editable copy').click();
  assert.equal(await result, true);
  await sheet.close();
});

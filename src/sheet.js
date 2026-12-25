import { transform } from './pdf.js';
import { builders, openLayer, inkLight, CROSS } from './glass.js';

const ZOOM = 2.2;

// Words for a reader instead of PDF terms.
const NOUNS = {
  'transparent ink': 'highlighter stroke',
  'blended ink': 'highlighter stroke',
  'hidden or locked ink': 'locked mark',
  'white ink': 'white correction',
  Stamp: 'stamp',
  FreeText: 'text note',
  Line: 'shape',
  Square: 'shape',
  Circle: 'shape',
  Polygon: 'shape',
  PolyLine: 'shape',
};

const count = (n, noun) => `${n.toLocaleString('en')} ${noun}${n === 1 ? '' : 's'}`;

/** What the sheet says about a report: a headline, one line, and one line in small print. */
export function describe({ marks, skipped, linked }) {
  if (!marks.length) {
    if (skipped.length) return ['No editable pen marks',
      'The marks on this PDF cannot be converted. Your original stays unchanged.', ''];
    return ['No separate ink found',
      'Handwriting on a scan or a merged page is part of the picture itself, so it cannot be edited.', ''];
  }
  const kinds = new Set(skipped.map(({ reason }) =>
    NOUNS[reason.replace('unsupported annotation type: ', '')] ?? 'other mark'));
  const small = [];
  if (marks.some(mark => mark.evenWidth)) small.push('Pen pressure becomes an even line.');
  if (skipped.length) {
    const [noun] = kinds.size === 1 ? kinds : ['other mark'];
    small.push(`${count(skipped.length, noun)} ${skipped.length === 1 ? 'stays' : 'stay'} in the PDF.`);
  }
  if (linked) small.push('This PDF is a linked file. The copy is stored in Zotero and may sync.');
  return [`${count(marks.length, 'pen mark')} ready to edit`, 'Your original file stays exactly as it is.', small.join(' ')];
}

/** The path of a pen line in the page as displayed, counted from its top left corner. */
export function pathData(path, page) {
  let d = '';
  for (let i = 0; i < path.length; i += 2) {
    const [x, y] = transform(page.toView, path[i], path[i + 1]);
    d += `${i ? 'L' : 'M'}${+x.toFixed(2)} ${+(page.height - y).toFixed(2)}`;
  }
  return d;
}

/** Up to three colors for the light: only those of the ink, using quiet slate when only black/gray ink is present. */
export function lightColors(marks) {
  const vivid = [...new Set(marks.map(mark => mark.color))].filter((color) => {
    const parts = [1, 3, 5].map(i => parseInt(color.slice(i, i + 2), 16));
    return Math.max(...parts) - Math.min(...parts) > 60;
  });
  return vivid.length ? vivid.slice(0, 3) : ['#4d627d'];
}

/**
 * The one screen of Ink Rescue: the page as it will be in the copy, one sentence and one button.
 * It opens at once and shows that the file is being read.
 */
export function openSheet(win) {
  const doc = win.document;
  const { h, s, iconButton } = builders(doc);
  const pause = ms => new Promise(resolve => win.setTimeout(resolve, ms));
  const still = win.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const headline = h('h2', { id: 'ink-rescue-headline' }, 'Looking for handwriting…');
  const line = h('p', { id: 'ink-rescue-line' });
  const small = h('p', { class: 'ir-small' });
  const main = h('button', { type: 'button', class: 'ir-main', hidden: true });
  const bar = h('section', { class: 'ir-bar ir-glass', 'aria-live': 'polite' }, h('div', {}, headline, line, small), main);
  const closeButton = iconButton('Close', CROSS, 'ir-close ir-glass');
  const stage = h('div', { class: 'ir-stage' });
  const previous = iconButton('Previous page with ink', 'M10 3L5 8l5 5');
  const next = iconButton('Next page with ink', 'M6 3l5 5-5 5');
  const position = h('span', { 'aria-live': 'polite' });
  const pages = h('nav', { class: 'ir-pages ir-glass', 'aria-label': 'Pages with ink', hidden: true }, previous, position, next);

  let answer = () => {};
  let state;
  const { dialog, close: remove } = openLayer(win, SHEET_CSS, {
    onEscape: leave, 'aria-labelledby': headline.id, 'aria-describedby': line.id,
  });
  show('looking');
  dialog.append(stage, pages, bar, closeButton);
  closeButton.addEventListener('click', leave);
  closeButton.focus();

  function show(name) {
    state = name;
    dialog.setAttribute('data-state', name);
  }

  // The copy is being written: closing now would leave the user wondering what happened.
  function leave() {
    if (state === 'looking') return close();
    if (state !== 'working' && state !== 'landed') answer(false);
  }

  async function close() {
    if (state === 'closing') return;
    show('closing');
    answer(false);
    await pause(still ? 0 : 220);
    remove();
  }

  function say(texts, button, onClick, secondary = false) {
    [headline, line, small].forEach((node, i) => { node.textContent = texts[i] ?? ''; });
    main.hidden = !button;
    main.classList.toggle('is-secondary', secondary);
    main.textContent = button ?? '';
    main.onclick = onClick;
    if (button) main.focus();
  }

  const ask = () => new Promise((resolve) => { answer = resolve; });

  return {
    /** Show the result. True if the user wants the copy. */
    ready(report, drawPage) {
      if (state === 'closing') return false;
      const answered = ask();
      const { marks } = report;
      if (!marks.length) {
        show('message');
        say(describe(report), 'Close', leave, true);
        return answered;
      }
      const inked = [...new Set(marks.map(mark => mark.pageIndex))].sort((a, b) => a - b);
      dialog.prepend(inkLight({ h }, lightColors(marks)));
      show('ready');
      say(describe(report), 'Make editable copy', () => answer(true));
      let current = 0;
      const turn = (step) => {
        const target = current + step;
        if (state !== 'ready' || target < 0 || target >= inked.length) return;
        current = target;
        const pageIndex = inked[current];
        position.textContent = `Page ${pageIndex + 1} of ${report.pages.length}`;
        previous.disabled = current === 0;
        next.disabled = current === inked.length - 1;
        // A button that just became disabled would drop the keyboard focus.
        if (doc.activeElement?.disabled) (current ? previous : next).focus();
        showPage(report.pages[pageIndex], marks.filter(mark => mark.pageIndex === pageIndex), drawPage(pageIndex), step);
      };
      pages.hidden = inked.length === 1;
      previous.addEventListener('click', () => turn(-1));
      next.addEventListener('click', () => turn(1));
      dialog.addEventListener('keydown', (event) => {
        if (event.ctrlKey || event.metaKey || event.altKey || event.defaultPrevented) return;
        const step = { ArrowLeft: -1, PageUp: -1, ArrowRight: 1, PageDown: 1 }[event.key];
        if (step) {
          event.preventDefault();
          turn(step);
          stage.firstChild?.setAttribute('data-instant', '');
          return;
        }
        if (state !== 'ready') return;
        const pageNode = stage.firstChild;
        if (!pageNode) return;
        if (event.key === 'z' || event.key === 'Z' || event.key === '+' || event.key === '=') {
          event.preventDefault();
          if (event.repeat) return;
          pageNode.setAttribute('data-instant', '');
          if (event.key.toLowerCase() === 'z' || pageNode.getAttribute('aria-pressed') !== 'true') pageNode.zoomInk();
        } else if (event.key === '-' && pageNode.getAttribute('aria-pressed') === 'true') {
          event.preventDefault();
          pageNode.setAttribute('data-instant', '');
          pageNode.unzoom();
        }
      });
      turn(0);
      return answered;
    },

    /** The copy is being made. */
    working() {
      show('working');
      stage.firstChild?.unzoom();
      say(['Making your editable copy…']);
    },

    /** The copy is open behind the sheet. */
    async landed() {
      show('landed');
      await pause(still ? 0 : 520);
    },

    /** Explain a problem. Resolves when the user has read it. */
    fail(message) {
      if (state === 'closing') return;
      show('message');
      pages.hidden = true;
      say(['This did not work', message || 'Your original file is unchanged.'], 'Close', leave, true);
      return ask();
    },

    close,
  };

  function showPage(page, marks, picture, step) {
    const lines = () => marks.flatMap(mark => mark.paths.map(path => s('path', {
      d: pathData(path, page), stroke: mark.color, 'stroke-width': mark.width,
    })));
    const layer = (name, ...children) => s('svg', {
      class: name, viewBox: `0 0 ${page.width} ${page.height}`, 'aria-hidden': 'true',
    }, ...children);
    const paper = h('div', { class: 'ir-paper is-loading' });
    const node = h('div', {
      'data-first': step === 0, class: 'ir-page', role: 'button', tabindex: 0, 'aria-pressed': 'false',
      'aria-label': `${count(marks.length, 'pen mark')} on page ${marks[0].pageIndex + 1}. Toggle zoom`,
      'aria-keyshortcuts': 'Z + -',
      style: `--ratio: ${page.width / page.height}; --from: ${step * 44}px`,
    }, paper,
    // Blurring thousands of lines would stutter.
    marks.length > 300 ? '' : layer('ir-shadow', ...lines()),
    layer('ir-ink', ...lines()));

    node.unzoom = () => {
      node.setAttribute('aria-pressed', 'false');
      node.style.removeProperty('--zoom');
    };
    // The clicked spot stays under the pointer, clamped so narrow/wide pages stay framed.
    const zoom = (x, y) => {
      if (state !== 'ready') return;
      if (node.getAttribute('aria-pressed') === 'true') return node.unzoom();
      const w = node.offsetWidth;
      const height = node.offsetHeight;
      const z = Math.max(ZOOM, Math.min(3.4, 340 / Math.max(1, w)));
      const maxX = w * (z - 1) * 0.48;
      const maxY = height * (z - 1) * 0.48;
      const tx = Math.max(-maxX, Math.min(maxX, (w / 2 - x) * (z - 1)));
      const ty = Math.max(-maxY, Math.min(maxY, (height / 2 - y) * (z - 1)));
      node.setAttribute('aria-pressed', 'true');
      node.style.setProperty('--zoom', z.toFixed(2));
      node.style.setProperty('--x', `${tx.toFixed(1)}px`);
      node.style.setProperty('--y', `${ty.toFixed(1)}px`);
    };
    node.zoomInk = () => {
      const box = node.querySelector('.ir-ink').getBBox();
      const scale = node.offsetWidth / page.width;
      zoom((box.x + box.width / 2) * scale, (box.y + box.height / 2) * scale);
    };
    node.addEventListener('click', (event) => {
      node.removeAttribute('data-instant');
      const rect = node.getBoundingClientRect();
      zoom(event.clientX - rect.left, event.clientY - rect.top);
    });
    node.addEventListener('keydown', (event) => {
      if (event.key !== 'Enter' && event.key !== ' ') return;
      event.preventDefault();
      node.setAttribute('data-instant', '');
      node.zoomInk();
    });
    stage.replaceChildren(node);
    // Without the picture, the ink on white paper is still a useful preview.
    picture.then((src) => {
      if (!src) return paper.classList.remove('is-loading');
      const img = h('img', { src, alt: '' });
      const done = () => paper.classList.remove('is-loading');
      img.addEventListener('load', done, { once: true });
      img.addEventListener('error', () => { img.remove(); done(); }, { once: true });
      paper.append(img);
      if (img.complete) done();
    }, () => paper.classList.remove('is-loading'));
  }
}

const SHEET_CSS = `
.ir-layer .ir-stage {
  position: absolute;
  inset: 24px 56px 124px;
  display: grid;
  place-items: center;
  container-type: size;
}

.ir-layer .ir-pages ~ .ir-bar { z-index: 1; }
.ir-layer:has(.ir-pages:not([hidden])) .ir-stage { top: 70px; }

.ir-layer .ir-page {
  position: relative;
  width: min(100cqw, 100cqh * var(--ratio));
  aspect-ratio: var(--ratio);
  outline-offset: 8px !important;
  cursor: zoom-in;
  transition: transform 480ms var(--glide), opacity 140ms ease;
}

.ir-layer .ir-page[aria-pressed="true"] {
  cursor: zoom-out;
  transform: translate(var(--x), var(--y)) scale(var(--zoom));
}

.ir-layer .ir-page > * { position: absolute; inset: 0; width: 100%; height: 100%; }

.ir-layer .ir-paper {
  overflow: clip;
  border-radius: 5px;
  background: #fff;
  box-shadow: 0 1px 2px rgb(20 40 70 / 0.14), 0 28px 66px -22px rgb(20 40 70 / 0.42);
  transition: transform 440ms var(--glide);
}

.ir-layer .ir-paper.is-loading::after {
  content: "";
  position: absolute;
  inset: 0;
  background: linear-gradient(112deg, transparent 28%, rgb(20 40 70 / 0.035) 50%, transparent 72%);
  animation: ir-sheen 1400ms ease-in-out infinite;
}

.ir-layer .ir-paper img { position: relative; width: 100%; height: 100%; animation: ir-appear 180ms ease; }

.ir-layer .ir-page svg {
  overflow: visible;
  fill: none;
  stroke-linecap: round;
  stroke-linejoin: round;
  transition: transform 460ms var(--spring), opacity 300ms ease;
}

.ir-layer .ir-shadow { opacity: 0; filter: blur(4px); }
.ir-layer .ir-shadow path { stroke: rgb(11 20 34 / 0.72); stroke-width: 2.6; }

/* Keep the ink aligned while the page image loads. */
.ir-layer[data-state="ready"] .ir-page { animation: ir-turn-x 320ms var(--glide), ir-turn-fade 90ms ease; }
.ir-layer[data-state="ready"] .ir-page[data-first] { animation: ir-rise-x 420ms var(--glide), ir-turn-fade 90ms ease; }

@keyframes ir-turn-fade { from { opacity: 0.7; } }
@keyframes ir-turn-x { from { transform: translateX(var(--from)); } }
@keyframes ir-rise-x { from { transform: translate3d(0, 22px, 0) scale(0.96); } }

/* Signature working state: paper steps back while ink visibly lifts off as a second layer. */
.ir-layer[data-state="working"] .ir-page { cursor: default; }
.ir-layer[data-state="working"] .ir-paper { transform: scale(0.955); }

.ir-layer[data-state="working"] .ir-ink {
  transform: translate3d(-4px, -13px, 0) scale(1.06);
  transition-timing-function: var(--glide);
}

.ir-layer[data-state="working"] .ir-shadow {
  opacity: 0.46;
  transform: translate3d(7px, 15px, 0);
}

.ir-layer[data-state="ready"] .ir-page[data-instant] { animation: none !important; transition: none !important; }

/* One piece of glass: steady bar under the page, centered pill while looking, card for a message. */
.ir-layer .ir-bar {
  position: absolute;
  left: 50%;
  bottom: 24px;
  display: flex;
  align-items: center;
  gap: 24px;
  width: min(560px, 100vw - 32px);
  min-height: 78px;
  padding: 14px 16px 15px 24px;
  overflow: clip;
  translate: -50% 0;
  transition: opacity 200ms ease;
}

.ir-layer[data-state="ready"] .ir-bar { animation: ir-bar-in 340ms var(--glide), ir-bar-fade 140ms ease; }
@keyframes ir-bar-in { from { transform: translateY(14px) scale(0.975); } }
@keyframes ir-bar-fade { from { opacity: 0.2; } }

.ir-layer .ir-bar > div:first-child { flex: 1; min-width: 0; animation: ir-appear 180ms ease; }
.ir-layer h2 { font-size: 15px; font-weight: 600; line-height: 1.32; letter-spacing: -0.014em; text-wrap: balance; }
.ir-layer .ir-bar p { color: var(--soft); text-wrap: pretty; }
.ir-layer .ir-bar p:empty { display: none; }
.ir-layer .ir-bar .ir-small { font-size: 11.5px; margin-top: 2px; }

.ir-layer[data-state="looking"] .ir-bar {
  translate: -50% calc(24px - 50vh + 50%);
  width: max-content;
  gap: 14px;
  min-height: 0;
  padding: 15px 22px 15px 24px;
  animation: ir-appear 200ms 120ms ease backwards;
}

.ir-layer[data-state="message"] .ir-bar {
  translate: -50% calc(24px - 50vh + 50%);
  flex-direction: column;
  gap: 18px;
  width: min(432px, 100vw - 32px);
  min-height: 0;
  padding: 28px 28px 22px;
  text-align: center;
  animation: ir-appear 220ms ease;
}

.ir-layer[data-state="message"] .ir-bar p { margin-top: 6px; }
.ir-layer[data-state="message"] .ir-main { width: 100%; }

/* Delicate bottom-edge light sweep while copying — never washes across headline text */
.ir-layer[data-state="working"] .ir-bar::after {
  content: "";
  position: absolute;
  left: 26px;
  right: 26px;
  bottom: 0;
  height: 2px;
  opacity: 0.85;
  background: linear-gradient(90deg, transparent 0%, var(--accent) 50%, transparent 100%);
  animation: ir-sheen 1350ms ease-in-out infinite;
}

@keyframes ir-sheen { from { transform: translateX(-85%); } to { transform: translateX(85%); } }

.ir-layer .ir-pages {
  position: absolute;
  top: 18px;
  left: 50%;
  display: flex;
  align-items: center;
  border-radius: 99px;
  translate: -50% 0;
  transition: opacity 220ms ease;
}

.ir-layer .ir-pages span { min-width: 92px; padding: 0 8px; font-size: 12.5px; text-align: center; font-weight: 550; font-variant-numeric: tabular-nums; }

.ir-layer[data-state="working"] :is(.ir-close, .ir-pages), .ir-layer[data-state="landed"] :is(.ir-close, .ir-pages) { opacity: 0; pointer-events: none; }
.ir-layer[data-state="message"] :is(.ir-stage, .ir-light, .ir-close) { visibility: hidden; }
.ir-layer[data-state="closing"] :is(.ir-page, .ir-bar, .ir-close, .ir-pages, .ir-light), .ir-layer[data-state="closing"]::backdrop { opacity: 0; }
.ir-layer[data-state="closing"] { pointer-events: none; }

@media (max-height: 620px) {
  .ir-layer .ir-stage { inset: 16px 40px 104px; }
  .ir-layer:has(.ir-pages:not([hidden])) .ir-stage { top: 62px; }
  .ir-layer .ir-pages, .ir-layer .ir-close { top: 12px; }
  .ir-layer .ir-bar { bottom: 14px; min-height: 70px; padding: 12px 14px 12px 20px; }
}

@media (max-width: 600px) {
  .ir-layer .ir-stage { inset: 66px 20px 176px; }
  .ir-layer .ir-bar { bottom: 16px; flex-direction: column; align-items: stretch; gap: 12px; padding: 16px; text-align: center; }
}

@media (prefers-color-scheme: dark) {
  .ir-layer .ir-paper { box-shadow: 0 30px 70px -20px rgb(0 0 0 / 0.88); }
  .ir-layer .ir-paper.is-loading::after { opacity: 0.5; }
}

@media (prefers-reduced-motion: reduce) {
  .ir-layer .ir-paper.is-loading::after { display: none; }
  .ir-layer[data-state="working"] .ir-paper { transform: none; }
  .ir-layer[data-state="working"] .ir-ink { transform: none; }
  .ir-layer[data-state="working"] .ir-shadow { opacity: 0.36; transform: translate(3px, 6px); }
}
`;

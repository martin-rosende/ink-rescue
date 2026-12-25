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
export function describe({ marks, skipped }) {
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

/** Up to three colors for the light: those of the ink, except black and gray, which would look like dirt. */
export function lightColors(marks) {
  const vivid = [...new Set(marks.map(mark => mark.color))].filter((color) => {
    const parts = [1, 3, 5].map(i => parseInt(color.slice(i, i + 2), 16));
    return Math.max(...parts) - Math.min(...parts) > 60;
  });
  return [...vivid, '#2346e0', '#2ea8e5', '#19b39b'].slice(0, 3);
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

  function say(texts, button, onClick) {
    [headline, line, small].forEach((node, i) => { node.textContent = texts[i] ?? ''; });
    main.hidden = !button;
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
        say(describe(report), 'Close', leave);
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
        const step = { ArrowLeft: -1, PageUp: -1, ArrowRight: 1, PageDown: 1 }[event.key];
        if (step) turn(step);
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
      say(['This did not work', message || 'Something went wrong. Your original file is unchanged.'], 'Close', leave);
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
    const paper = h('div', { class: 'ir-paper' });
    const node = h('div', {
      class: 'ir-page', role: 'button', tabindex: 0, 'aria-pressed': 'false',
      'aria-label': `${count(marks.length, 'pen mark')} on page ${marks[0].pageIndex + 1}. Zoom in`,
      style: `--ratio: ${page.width / page.height}; --from: ${step * 60}px`,
    }, paper,
    // Blurring thousands of lines would stutter.
    marks.length > 300 ? '' : layer('ir-shadow', ...lines()),
    layer('ir-ink', s('g', { class: 'ir-glow' }, ...marks.length > 300 ? [] : lines()), ...lines()));

    node.unzoom = () => {
      node.setAttribute('aria-pressed', 'false');
      node.style.removeProperty('--zoom');
    };
    // The clicked spot stays under the pointer. The keyboard zooms around the ink.
    const zoom = (x, y) => {
      if (state !== 'ready') return;
      if (node.getAttribute('aria-pressed') === 'true') return node.unzoom();
      node.setAttribute('aria-pressed', 'true');
      node.style.setProperty('--zoom', ZOOM);
      node.style.setProperty('--x', `${(node.offsetWidth / 2 - x) * (ZOOM - 1)}px`);
      node.style.setProperty('--y', `${(node.offsetHeight / 2 - y) * (ZOOM - 1)}px`);
    };
    node.addEventListener('click', (event) => {
      const rect = node.getBoundingClientRect();
      zoom(event.clientX - rect.left, event.clientY - rect.top);
    });
    node.addEventListener('keydown', (event) => {
      if (event.key !== 'Enter' && event.key !== ' ') return;
      event.preventDefault();
      const box = node.querySelector('.ir-ink').getBBox();
      const scale = node.offsetWidth / page.width;
      zoom((box.x + box.width / 2) * scale, (box.y + box.height / 2) * scale);
    });
    stage.replaceChildren(node);
    // Without the picture, the ink on white paper is still a useful preview.
    picture.then(src => paper.append(h('img', { src, alt: '' })), () => {});
  }
}

const SHEET_CSS = `
.ir-layer .ir-stage {
  position: absolute;
  inset: 26px 64px 128px;
  display: grid;
  place-items: center;
  container-type: size;
  perspective: 1500px;
}

.ir-layer .ir-pages ~ .ir-bar { z-index: 1; }
.ir-layer:has(.ir-pages:not([hidden])) .ir-stage { top: 74px; }

.ir-layer .ir-page {
  position: relative;
  width: min(100cqw, 100cqh * var(--ratio));
  aspect-ratio: var(--ratio);
  outline-offset: 8px !important;
  cursor: zoom-in;
  transform-style: preserve-3d;
  transition: transform 620ms var(--glide), opacity 220ms ease;
}

.ir-layer .ir-page[aria-pressed="true"] {
  cursor: zoom-out;
  transform: translate(var(--x), var(--y)) scale(var(--zoom));
}

.ir-layer .ir-page > * { position: absolute; inset: 0; width: 100%; height: 100%; }

.ir-layer .ir-paper {
  overflow: clip;
  border-radius: 3px;
  background: #fff;
  box-shadow: 0 1px 2px rgb(20 40 70 / 0.18), 0 30px 70px -24px rgb(20 40 70 / 0.5);
}

.ir-layer .ir-paper img { width: 100%; height: 100%; animation: ir-appear 240ms ease; }

.ir-layer .ir-page svg {
  overflow: visible;
  fill: none;
  stroke-linecap: round;
  stroke-linejoin: round;
  transition: transform 520ms var(--spring), opacity 300ms ease;
}

.ir-layer .ir-ink { transform: translateZ(1px); }
.ir-layer .ir-glow { opacity: 0.14; }
.ir-layer .ir-glow path { stroke-width: 6.5; }
.ir-layer .ir-shadow { opacity: 0; filter: blur(3px); }
.ir-layer .ir-shadow path { stroke: #0b1a30; }

/* The page arrives, its ink comes loose, and lands again: two layers from now on. */
.ir-layer[data-state="ready"] .ir-page { animation: ir-turn 420ms var(--glide); }
.ir-layer[data-state="ready"] .ir-page[style*="--from: 0px"] { animation: ir-rise 620ms var(--glide); }
.ir-layer[data-state="ready"] .ir-page[style*="--from: 0px"] .ir-ink { animation: ir-loose 1000ms; }
.ir-layer[data-state="ready"] .ir-page[style*="--from: 0px"] .ir-shadow { animation: ir-loose-shadow 1000ms; }

@keyframes ir-turn { from { opacity: 0; transform: translateX(var(--from)); } }
@keyframes ir-rise { from { opacity: 0; transform: translateY(9vh) rotateX(22deg) scale(0.92); } }

@keyframes ir-loose {
  0%, 18% { transform: translateZ(1px); animation-timing-function: var(--glide); }
  52% { transform: translateZ(80px); animation-timing-function: cubic-bezier(0.5, 0, 0.3, 1.25); }
  100% { transform: translateZ(1px); }
}

@keyframes ir-loose-shadow {
  0%, 18% { opacity: 0; transform: none; animation-timing-function: var(--glide); }
  52% { opacity: 0.35; transform: translate(8px, 16px); animation-timing-function: cubic-bezier(0.5, 0, 0.3, 1.25); }
  100% { opacity: 0; transform: none; }
}

.ir-layer[data-state="working"] .ir-page {
  cursor: default;
  transform: rotateX(34deg) rotateZ(-9deg) scale(0.86);
}

.ir-layer[data-state="working"] .ir-ink {
  transform: translateZ(76px);
  animation: ir-hover 1100ms 420ms ease-in-out infinite alternate;
}

.ir-layer[data-state="working"] .ir-shadow { opacity: 0.32; transform: translate(12px, 18px); }
@keyframes ir-hover { to { transform: translateZ(100px); } }

/* One piece of glass: a small pill while reading, the bar under the page, a card for a message. */
.ir-layer .ir-bar {
  position: absolute;
  left: 50%;
  bottom: 24px;
  display: flex;
  align-items: center;
  gap: 28px;
  width: max-content;
  max-width: min(560px, 100vw - 32px);
  min-height: 78px;
  padding: 14px 16px 14px 24px;
  overflow: clip;
  translate: -50% 0;
  transition: translate 560ms var(--glide), opacity 220ms ease;
}

.ir-layer .ir-bar > div { flex: 1; min-width: 0; animation: ir-appear 260ms ease; }
.ir-layer h2 { font-size: 17px; font-weight: 650; line-height: 1.3; letter-spacing: -0.012em; text-wrap: balance; }
.ir-layer .ir-bar p { color: var(--soft); text-wrap: pretty; }
.ir-layer .ir-bar p:empty { display: none; }
.ir-layer .ir-bar .ir-small { font-size: 12px; }

.ir-layer[data-state="looking"] .ir-bar, .ir-layer[data-state="message"] .ir-bar { translate: -50% calc(24px - 50vh + 50%); }
.ir-layer[data-state="looking"] .ir-bar { min-height: 0; padding: 16px 26px; animation: ir-appear 200ms 160ms ease backwards; }

.ir-layer[data-state="message"] .ir-bar {
  flex-direction: column;
  gap: 20px;
  width: min(400px, 100vw - 32px);
  padding: 30px 30px 24px;
  text-align: center;
}

.ir-layer[data-state="message"] .ir-bar p { margin-top: 6px; }
.ir-layer[data-state="message"] .ir-main { width: 100%; }

.ir-layer[data-state="looking"] .ir-bar::after, .ir-layer[data-state="working"] .ir-bar::after {
  content: "";
  position: absolute;
  inset: 0;
  pointer-events: none;
  background: linear-gradient(105deg, transparent 34%, rgb(255 255 255 / 0.36) 50%, transparent 66%);
  animation: ir-sheen 1500ms ease-in-out infinite;
}

@keyframes ir-sheen { from { transform: translateX(-100%); } to { transform: translateX(100%); } }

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

.ir-layer .ir-pages span { min-width: 104px; text-align: center; font-weight: 550; font-variant-numeric: tabular-nums; }

.ir-layer[data-state="working"] :is(.ir-close, .ir-pages), .ir-layer[data-state="landed"] :is(.ir-close, .ir-pages) { opacity: 0; pointer-events: none; }
.ir-layer[data-state="message"] :is(.ir-stage, .ir-light, .ir-close) { visibility: hidden; }
.ir-layer[data-state="closing"] :is(.ir-page, .ir-bar, .ir-close, .ir-pages, .ir-light), .ir-layer[data-state="closing"]::backdrop { opacity: 0; }
.ir-layer[data-state="closing"] { pointer-events: none; }

@media (max-width: 560px) {
  .ir-layer .ir-stage { inset: 70px 20px 190px; }
  .ir-layer .ir-bar { flex-direction: column; align-items: stretch; gap: 12px; padding: 16px; width: 100vw; text-align: center; }
}

@media (prefers-color-scheme: dark) {
  .ir-layer .ir-paper { box-shadow: 0 30px 70px -20px rgb(0 0 0 / 0.9); }
  .ir-layer .ir-bar::after { opacity: 0.25; }
}
`;

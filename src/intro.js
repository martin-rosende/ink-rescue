import { builders, openLayer, inkLight, CROSS } from './glass.js';
import { LETTERING } from './lettering.js';
import { pathData, lightColors } from './sheet.js';

const ZOTERO_COLORS = [
  { hex: '#ffd400', label: 'Yellow' },
  { hex: '#ff6666', label: 'Red' },
  { hex: '#5fb236', label: 'Green' },
  { hex: '#2ea8e5', label: 'Blue' },
  { hex: '#a28ae5', label: 'Purple' },
  { hex: '#e56eee', label: 'Magenta' },
  { hex: '#f19837', label: 'Orange' },
];

const COPY = {
  1: ['This ink is stuck.', "You wrote it in another app. Zotero can show it, but you can't touch it."],
  2: ['Now you can edit it.', 'Click the ink. Pick a color, or erase it.'],
  3: ["That's all there is.", 'Open a PDF with handwriting and press Make editable. You get a copy. Your original never changes.'],
};

const TRASH = 'M5.5 2.5h5M2.5 4.5h11M4.5 4.5l.6 8.2a1 1 0 0 0 1 .9h3.8a1 1 0 0 0 1-.9l.6-8.2M6.8 7.2v3.8M9.2 7.2v3.8';

/** Build the hand-written "Ink Rescue" fountain-pen word as an SVG. */
function inkWord({ s }, bolder = 0) {
  const paths = [];
  for (const { d } of LETTERING.strokes) {
    for (const [x, y, w] of LETTERING.nib) {
      paths.push(s('path', {
        d, pathLength: 1, transform: `translate(${x} ${y})`, 'stroke-width': w + bolder,
      }));
    }
  }
  return s('svg', { class: 'ir-word', viewBox: LETTERING.viewBox, role: 'img', 'aria-label': 'Ink Rescue' }, ...paths);
}

/**
 * First-run interactive intro built on the same glass-and-paper surface as the sheet.
 * Resolves to 'sample', 'done', or 'skip'.
 */
export function openIntro(win, { report, drawPage, startScene = 0 }) {
  const doc = win.document;
  const { h, s, iconButton } = builders(doc);
  const still = win.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const timers = new Set();
  const anims = new Set();
  let closed = false;
  let scene = startScene;
  let selected = null;
  let resolve;
  const result = new Promise((res) => { resolve = res; });

  const later = (fn, ms) => {
    const id = win.setTimeout(() => { timers.delete(id); if (!closed) fn(); }, ms);
    timers.add(id);
    return id;
  };

  const page = report.pages[0] ?? { width: 540, height: 666, toView: [1, 0, 0, 1, 0, 0] };
  const marks = report.marks.filter(mark => mark.pageIndex === 0).map(mark => ({
    ...mark, erased: false,
  }));

  const dots = [1, 2, 3].map(() => h('span', { class: 'ir-dot' }));
  const skip = h('button', { type: 'button', class: 'ir-skip ir-glass' }, 'Skip');
  const topbar = h('div', { class: 'ir-topbar' }, h('div', { class: 'ir-dots', 'aria-hidden': 'true' }, ...dots), skip);

  const title = h('h2', { id: 'ink-rescue-intro-title' });
  const sub = h('p', { id: 'ink-rescue-intro-sub' });
  const header = h('div', { class: 'ir-intro-head ir-glass', 'aria-live': 'polite' }, title, sub);

  const word = inkWord({ s }, 0.8);
  const opening = h('div', { class: 'ir-opening' }, word);

  const paper = h('div', { class: 'ir-paper' });
  const shadowGroups = [];
  const markGroups = [];
  const strokeNodes = [];
  const haloNodes = [];

  for (let i = 0; i < marks.length; i++) {
    const mark = marks[i];
    const ds = mark.paths.map(path => pathData(path, page));
    const shadowG = s('g', { class: 'ir-shadow-mark' },
      ...ds.map(d => s('path', { d, 'stroke-width': mark.width + 0.8 })));
    const halos = ds.map(d => s('path', { class: 'ir-mark-halo', d, 'stroke-width': mark.width + 5.5 }));
    const hits = ds.map(d => s('path', { class: 'ir-mark-hit', d }));
    const strokes = ds.map(d => s('path', { class: 'ir-mark-stroke', d, stroke: mark.color, 'stroke-width': mark.width }));
    const markG = s('g', {
      class: 'ir-mark', role: 'button', tabindex: '-1',
      'aria-label': mark.comment || `Handwritten mark ${i + 1}`,
    }, ...halos, ...hits, ...strokes);
    shadowGroups.push(shadowG);
    markGroups.push(markG);
    haloNodes.push(halos);
    strokeNodes.push(strokes);
  }

  const shadowSvg = s('svg', { class: 'ir-shadow', viewBox: `0 0 ${page.width} ${page.height}`, 'aria-hidden': 'true' }, ...shadowGroups);
  const inkSvg = s('svg', { class: 'ir-ink', viewBox: `0 0 ${page.width} ${page.height}` }, ...markGroups);
  const sheet = h('div', { class: 'ir-page', style: `--ratio: ${page.width / page.height}` }, paper, shadowSvg, inkSvg);
  const stage = h('div', { class: 'ir-intro-stage' }, header, h('div', { class: 'ir-intro-wrap' }, opening, sheet));

  // Scene 1: real glass pill
  const makeBtn = h('button', { type: 'button', class: 'ir-main' }, 'Make editable');
  const pillClose = iconButton('Not now', CROSS, 'ir-pill-x');
  const pill = h('div', { class: 'ir-intro-pill ir-glass', hidden: true },
    h('span', { class: 'ir-pill-text' }, 'Handwriting from another app'), makeBtn, pillClose);

  // Scene 2: Next button
  const nextBtn = h('button', { type: 'button', class: 'ir-main ir-next', hidden: true }, 'Next');

  // Scene 3: Try a sample + Done
  const sampleBtn = h('button', { type: 'button', class: 'ir-main' }, 'Try a sample');
  const doneBtn = h('button', { type: 'button', class: 'ir-secondary' }, 'Done');
  const endBar = h('div', { class: 'ir-end ir-glass', hidden: true }, sampleBtn, doneBtn);

  const footer = h('div', { class: 'ir-intro-foot' }, pill, nextBtn, endBar);

  // Scene 2 floating color/erase popover
  const swatches = ZOTERO_COLORS.map(({ hex, label }) => {
    const btn = h('button', { type: 'button', class: 'ir-swatch', 'aria-label': label, title: label });
    btn.style.backgroundColor = hex;
    return btn;
  });
  const erase = iconButton('Erase', TRASH, 'ir-erase');
  const popover = h('div', {
    class: 'ir-popover ir-glass', role: 'toolbar', 'aria-label': 'Ink color and erase', hidden: true,
  }, h('div', { class: 'ir-swatches' }, ...swatches), h('span', { class: 'ir-sep', 'aria-hidden': 'true' }), erase);

  const { dialog, close: remove } = openLayer(win, INTRO_CSS, {
    onEscape: () => finish('skip'),
    'aria-labelledby': title.id,
    'aria-describedby': sub.id,
  });
  dialog.append(inkLight({ h }, lightColors(marks)), topbar, stage, footer, popover);

  // Load the real PDF page picture as soon as the intro opens (ready long before scene 1 ends opening).
  drawPage(0).then((src) => {
    if (!closed) paper.append(h('img', { src, alt: '', draggable: 'false' }));
  }, () => {});

  function clearAnims() {
    for (const id of timers) win.clearTimeout(id);
    timers.clear();
    for (const a of anims) a.cancel();
    anims.clear();
  }

  function finish(choice) {
    if (closed) return;
    closed = true;
    win.removeEventListener('resize', reposition);
    clearAnims();
    dialog.setAttribute('data-state', 'closing');
    win.setTimeout(() => {
      remove();
      resolve(choice);
    }, still ? 0 : 240);
  }

  function closePopover() {
    selected = null;
    popover.hidden = true;
    markGroups.forEach(g => g.classList.remove('is-selected'));
  }

  function positionPopover(idx) {
    const rect = markGroups[idx].getBoundingClientRect();
    const popW = popover.offsetWidth || 268;
    const popH = popover.offsetHeight || 46;
    const left = Math.max(14, Math.min(win.innerWidth - popW - 14, rect.left + rect.width / 2 - popW / 2));
    let top = rect.top - popH - 12;
    if (top < 64) top = Math.min(win.innerHeight - popH - 86, rect.bottom + 12);
    popover.style.left = `${Math.round(left)}px`;
    popover.style.top = `${Math.round(top)}px`;
  }

  function selectMark(idx, focusSwatch) {
    if (scene !== 2 || marks[idx].erased) return;
    selected = idx;
    markGroups.forEach((g, i) => g.classList.toggle('is-selected', i === idx));
    const current = marks[idx].color.toLowerCase();
    swatches.forEach((btn, i) => btn.classList.toggle('is-current', ZOTERO_COLORS[i].hex === current));
    popover.hidden = false;
    positionPopover(idx);
    if (focusSwatch) (swatches.find(b => b.classList.contains('is-current')) ?? swatches[0]).focus();
  }

  function updateFocusability(editable) {
    markGroups.forEach((g, i) => {
      const live = editable && !marks[i].erased;
      g.setAttribute('tabindex', live ? '0' : '-1');
      g.setAttribute('aria-hidden', live ? 'false' : 'true');
    });
  }

  function go(nextScene, moveFocus = true) {
    scene = nextScene;
    dialog.setAttribute('data-scene', String(scene));
    dialog.classList.remove('ir-lifting');
    closePopover();
    dots.forEach((dot, i) => {
      dot.classList.toggle('is-active', scene === i + 1);
      dot.classList.toggle('is-done', scene > i + 1);
    });
    const text = COPY[scene];
    header.hidden = !text;
    if (text) [title.textContent, sub.textContent] = text;
    pill.hidden = scene !== 1;
    nextBtn.hidden = scene !== 2;
    endBar.hidden = scene !== 3;
    updateFocusability(scene === 2);

    if (!moveFocus) return;
    if (scene === 1) makeBtn.focus();
    else if (scene === 2) {
      const live = markGroups.find((_, i) => !marks[i].erased);
      (live ?? nextBtn).focus();
    } else if (scene === 3) sampleBtn.focus();
  }

  function playOpening() {
    go(0, false);
    const paths = [...word.querySelectorAll('path')];
    if (still) {
      word.animate({ opacity: [0, 1] }, 280);
      later(() => go(1), 1600);
      return;
    }
    const n = LETTERING.nib.length;
    paths.forEach((path, i) => {
      const { at, ms } = LETTERING.strokes[Math.floor(i / n)];
      path.style.strokeDasharray = '1 2';
      anims.add(path.animate({ visibility: ['hidden', 'visible'] }, { duration: at, fill: 'backwards' }));
      anims.add(path.animate({ strokeDashoffset: [1, 0] }, {
        delay: at, duration: ms, fill: 'backwards', easing: 'cubic-bezier(.35,.1,.45,1)',
      }));
    });
    later(() => go(1), 2150);
  }

  function liftOff() {
    if (scene !== 1) return;
    if (still) return go(2);
    dialog.classList.add('ir-lifting');
    markGroups.forEach((g, i) => {
      g.style.transitionDelay = `${i * 45}ms`;
      shadowGroups[i].style.transitionDelay = `${i * 45}ms`;
    });
    later(() => {
      markGroups.forEach((g, i) => {
        g.style.transitionDelay = '';
        shadowGroups[i].style.transitionDelay = '';
      });
      go(2);
    }, 780);
  }

  skip.addEventListener('click', () => finish('skip'));
  pillClose.addEventListener('click', () => finish('skip'));
  makeBtn.addEventListener('click', liftOff);
  nextBtn.addEventListener('click', () => go(3));
  sampleBtn.addEventListener('click', () => finish('sample'));
  doneBtn.addEventListener('click', () => finish('done'));

  markGroups.forEach((g, idx) => {
    g.addEventListener('click', (event) => {
      event.stopPropagation();
      if (scene === 1) {
        g.classList.remove('is-stuck');
        void g.getBoundingClientRect();
        g.classList.add('is-stuck');
        makeBtn.classList.add('is-nudge');
        later(() => { g.classList.remove('is-stuck'); makeBtn.classList.remove('is-nudge'); }, 340);
        return;
      }
      if (scene === 2) selectMark(idx, false);
    });
    g.addEventListener('keydown', (event) => {
      if (scene !== 2 || (event.key !== 'Enter' && event.key !== ' ')) return;
      event.preventDefault();
      selectMark(idx, true);
    });
  });

  swatches.forEach((btn, idx) => {
    btn.addEventListener('click', (event) => {
      event.stopPropagation();
      if (selected === null) return;
      const color = ZOTERO_COLORS[idx].hex;
      marks[selected].color = color;
      strokeNodes[selected].forEach(path => path.setAttribute('stroke', color));
      swatches.forEach((b, i) => b.classList.toggle('is-current', i === idx));
      if (!still) {
        anims.add(markGroups[selected].animate(
          [{ scale: '1' }, { scale: '1.05' }, { scale: '1' }],
          { duration: 240, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' },
        ));
      }
    });
  });

  erase.addEventListener('click', (event) => {
    event.stopPropagation();
    if (selected === null) return;
    const idx = selected;
    marks[idx].erased = true;
    markGroups[idx].classList.add('is-erased');
    shadowGroups[idx].classList.add('is-erased');
    closePopover();
    updateFocusability(true);
    const live = markGroups.find((_, i) => !marks[i].erased);
    (live ?? nextBtn).focus();
  });

  popover.addEventListener('keydown', (event) => {
    const items = [...swatches, erase];
    const pos = items.indexOf(doc.activeElement);
    if (pos === -1) return;
    if (event.key === 'ArrowRight') { event.preventDefault(); items[(pos + 1) % items.length].focus(); }
    else if (event.key === 'ArrowLeft') { event.preventDefault(); items[(pos - 1 + items.length) % items.length].focus(); }
  });

  dialog.addEventListener('click', (event) => {
    if (scene === 2 && selected !== null && !popover.contains(event.target) && !event.target.closest?.('.ir-mark')) {
      closePopover();
    }
  });

  function reposition() {
    if (scene === 2 && selected !== null) positionPopover(selected);
  }
  win.addEventListener('resize', reposition);

  if (scene === 0) playOpening();
  else go(scene);

  return result;
}

const INTRO_CSS = `
.ir-layer .ir-topbar {
  position: absolute;
  top: 16px;
  left: 20px;
  right: 20px;
  z-index: 4;
  display: flex;
  align-items: center;
  justify-content: center;
  pointer-events: none;
}

.ir-layer .ir-dots { display: flex; gap: 8px; transition: opacity 220ms ease; }
.ir-layer[data-scene="0"] .ir-dots { opacity: 0; }
.ir-layer .ir-dot { width: 7px; height: 7px; border-radius: 99px; background: rgb(11 15 20 / 0.22); transition: width 280ms var(--spring), background-color 220ms ease; }
.ir-layer .ir-dot.is-done { background: rgb(35 70 224 / 0.45); }
.ir-layer .ir-dot.is-active { width: 18px; background: var(--accent); }

.ir-layer .ir-skip {
  position: absolute;
  inset-inline-end: 0;
  pointer-events: auto;
  min-height: 34px;
  padding: 0 14px;
  border-radius: 99px;
  font-size: 13px;
  color: var(--soft);
}
.ir-layer .ir-skip:hover { color: var(--ink); }

.ir-layer .ir-intro-stage {
  position: absolute;
  inset: 44px 24px 86px;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 14px;
  perspective: 1400px;
}

.ir-layer .ir-intro-head {
  flex: none;
  max-width: min(560px, 100vw - 48px);
  padding: 12px 24px;
  text-align: center;
  animation: ir-appear 280ms ease;
}
.ir-layer .ir-intro-head h2 { font-size: 18px; font-weight: 650; letter-spacing: -0.015em; line-height: 1.25; }
.ir-layer .ir-intro-head p { margin-top: 3px; color: var(--soft); font-size: 13px; text-wrap: balance; }

.ir-layer .ir-intro-wrap {
  position: relative;
  flex: 1 1 0;
  min-height: 0;
  width: 100%;
  display: grid;
  place-items: center;
  container-type: size;
  perspective: 1400px;
}

.ir-layer .ir-opening {
  position: absolute;
  inset: 0;
  display: grid;
  place-items: center;
  padding: 0 8vw;
  opacity: 0;
  pointer-events: none;
  transition: opacity 280ms ease, transform 360ms var(--glide);
}
.ir-layer[data-scene="0"] .ir-opening { opacity: 1; }
.ir-layer .ir-word {
  width: min(620px, 82vw);
  height: auto;
  overflow: visible;
  fill: none;
  stroke: var(--accent);
  stroke-linecap: round;
  stroke-linejoin: round;
  filter: drop-shadow(0 12px 26px rgb(35 70 224 / 0.22));
}

.ir-layer .ir-page {
  position: relative;
  width: min(100cqw, 100cqh * var(--ratio));
  aspect-ratio: var(--ratio);
  transform-style: preserve-3d;
  transition: opacity 380ms ease, transform 640ms var(--glide);
}
.ir-layer[data-scene="0"] .ir-page { opacity: 0; transform: translateY(5vh) scale(0.94); pointer-events: none; }
.ir-layer.ir-lifting .ir-page { transform: rotateX(18deg) rotateZ(-3deg) scale(0.94); }

.ir-layer .ir-page > * { position: absolute; inset: 0; width: 100%; height: 100%; }
.ir-layer .ir-paper {
  overflow: clip;
  border-radius: 6px;
  background: #fff;
  box-shadow: 0 2px 6px rgb(20 40 70 / 0.14), 0 28px 64px -22px rgb(20 40 70 / 0.42);
}
.ir-layer .ir-paper img { width: 100%; height: 100%; display: block; animation: ir-appear 260ms ease; }

.ir-layer .ir-shadow, .ir-layer .ir-ink { overflow: visible; fill: none; stroke-linecap: round; stroke-linejoin: round; }
.ir-layer .ir-shadow { filter: blur(3.5px); opacity: 0; transition: opacity 340ms ease; pointer-events: none; }
.ir-layer .ir-shadow path { stroke: #0b1a30; }
.ir-layer .ir-shadow-mark { transform: translate(0, 0); transition: transform 520ms var(--spring), opacity 220ms ease; }
.ir-layer.ir-lifting .ir-shadow { opacity: 0.34; }
.ir-layer.ir-lifting .ir-shadow-mark { transform: translate(7px, 14px); }

.ir-layer .ir-ink { transform: translateZ(2px); }
.ir-layer .ir-mark {
  cursor: pointer;
  transform-box: fill-box;
  transform-origin: center;
  transition: transform 520ms var(--spring), opacity 200ms ease;
}
.ir-layer .ir-mark-hit { stroke: transparent; stroke-width: 24; pointer-events: stroke; }
.ir-layer .ir-mark-halo { opacity: 0; stroke: var(--accent); transition: opacity 180ms ease; pointer-events: none; }
.ir-layer[data-scene="2"] .ir-mark-halo { opacity: 0.13; }
.ir-layer[data-scene="2"] .ir-mark:hover .ir-mark-halo,
.ir-layer[data-scene="2"] .ir-mark.is-selected .ir-mark-halo,
.ir-layer[data-scene="2"] .ir-mark:focus-visible .ir-mark-halo { opacity: 0.32; }
.ir-layer[data-scene="2"] .ir-mark:focus-visible { outline: none; }
.ir-layer.ir-lifting .ir-mark { transform: translateY(-22px) scale(1.03); }
.ir-layer .ir-mark.is-erased, .ir-layer .ir-shadow-mark.is-erased { opacity: 0; pointer-events: none; }
.ir-layer .ir-mark.is-stuck { animation: ir-shake 280ms ease; }

@keyframes ir-shake { 0%, 100% { transform: translateX(0); } 25% { transform: translateX(-3px); } 75% { transform: translateX(3px); } }

.ir-layer .ir-intro-foot {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 20px;
  z-index: 4;
  display: flex;
  justify-content: center;
  padding: 0 16px;
}

.ir-layer .ir-intro-pill {
  display: inline-flex;
  align-items: center;
  gap: 12px;
  padding: 7px 8px 7px 18px;
  border-radius: 99px;
  animation: ir-appear 260ms ease;
}
.ir-layer .ir-pill-text { font-weight: 560; white-space: nowrap; }
.ir-layer .ir-intro-pill .ir-main { min-height: 36px; padding: 0 16px; font-size: 13px; }
.ir-layer .ir-pill-x { min-width: 32px; min-height: 32px; color: var(--soft); }
.ir-layer .ir-main.is-nudge { animation: ir-nudge 320ms var(--spring); }
@keyframes ir-nudge { 0%, 100% { scale: 1; } 45% { scale: 1.08; } }

.ir-layer .ir-next { min-width: 112px; min-height: 44px; padding: 0 28px; }

.ir-layer .ir-end {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 7px;
  border-radius: 99px;
}
.ir-layer .ir-end .ir-main { min-height: 38px; padding: 0 20px; }
.ir-layer .ir-secondary { min-height: 38px; padding: 0 20px; font-size: 14px; font-weight: 580; }

.ir-layer .ir-popover {
  position: fixed;
  z-index: 6;
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 7px 10px;
  border-radius: 99px;
  animation: ir-appear 160ms ease;
}
.ir-layer .ir-swatches { display: flex; align-items: center; gap: 6px; }
.ir-layer .ir-swatch {
  min-width: 24px;
  width: 24px;
  min-height: 24px;
  height: 24px;
  border-radius: 99px;
  box-shadow: inset 0 0 0 1px rgb(0 0 0 / 0.14);
}
.ir-layer .ir-swatch.is-current { box-shadow: 0 0 0 2px var(--glass), 0 0 0 4px var(--accent); }
.ir-layer .ir-sep { width: 1px; height: 20px; background: rgb(11 15 20 / 0.16); }
.ir-layer .ir-erase { min-width: 32px; min-height: 32px; color: var(--soft); }
.ir-layer .ir-erase:hover { color: #c3492a; }

.ir-layer[data-state="closing"] { opacity: 0; transition: opacity 220ms ease; pointer-events: none; }

@media (max-width: 560px) {
  .ir-layer .ir-pill-text { white-space: normal; font-size: 12px; }
  .ir-layer .ir-intro-head { padding: 10px 16px; }
}

@media (prefers-color-scheme: dark) {
  .ir-layer .ir-dot { background: rgb(255 255 255 / 0.24); }
  .ir-layer .ir-dot.is-done { background: rgb(63 99 255 / 0.55); }
  .ir-layer .ir-sep { background: rgb(255 255 255 / 0.18); }
  .ir-layer .ir-paper { box-shadow: 0 28px 64px -20px rgb(0 0 0 / 0.88); }
  .ir-layer .ir-word { stroke: #6b89ff; filter: drop-shadow(0 12px 28px rgb(63 99 255 / 0.35)); }
  .ir-layer .ir-erase:hover { color: #ff7b66; }
}
`;

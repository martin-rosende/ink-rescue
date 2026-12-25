// The look and the behavior shared by everything Ink Rescue shows. Paper stays white and sharp;
// whatever floats above it is glass, lit from behind by drops of the ink on the page.

export const GLASS_CSS = `
.ink-rescue {
  --ink: #0b0f14;
  --soft: #3d4753;
  --accent: #2346e0;
  --accent-top: #3758ee;
  --mist: rgb(236 241 247 / 0.74);
  --glass: rgb(255 255 255 / 0.74);
  --glass-top: rgb(255 255 255 / 0.48);
  --edge: rgb(255 255 255 / 0.88);
  --edge-low: rgb(20 40 70 / 0.09);
  --shine: rgb(255 255 255 / 0.95);
  --hover: rgb(11 15 20 / 0.07);
  --secondary: rgb(11 15 20 / 0.065);
  --secondary-hover: rgb(11 15 20 / 0.115);
  --shade: rgb(20 40 70 / 0.22);
  --light: 0.22;
  --spring: linear(0, .016 1.3%, .063 2.8%, .25 6.3%, .68 13.5%, .87 17.9%, .98 22.3%, 1.04 27%, 1.06 32%, 1.05 40%, 1.01 55%, 1 70%, 1);
  --glide: cubic-bezier(0.2, 0.8, 0.2, 1);

  color: var(--ink);
  font: 13px/1.45 -apple-system, BlinkMacSystemFont, "Segoe UI", system-ui, sans-serif;
  text-align: start;
  -moz-window-dragging: no-drag;
}

@media (prefers-color-scheme: dark) {
  .ink-rescue {
    --ink: #f5f7fa;
    --soft: #d4dce5;
    --accent: #3f63ff;
    --accent-top: #5878ff;
    --mist: rgb(10 14 20 / 0.74);
    --glass: rgb(18 24 33 / 0.80);
    --glass-top: rgb(255 255 255 / 0.11);
    --edge: rgb(255 255 255 / 0.20);
    --edge-low: rgb(255 255 255 / 0.10);
    --shine: rgb(255 255 255 / 0.28);
    --hover: rgb(255 255 255 / 0.1);
    --secondary: rgb(255 255 255 / 0.11);
    --secondary-hover: rgb(255 255 255 / 0.17);
    --shade: rgb(0 0 0 / 0.62);
    --light: 0.34;
  }
}

.ink-rescue, .ink-rescue * { box-sizing: border-box; }
.ink-rescue [hidden] { display: none !important; }
.ink-rescue p, .ink-rescue h2 { margin: 0; }

.ink-rescue .ir-glass {
  border: 1px solid var(--edge-low);
  border-top-color: var(--edge);
  border-radius: 24px;
  background: linear-gradient(var(--glass-top), transparent 58%), var(--glass);
  box-shadow: inset 0 1px 0 var(--shine), inset 0 0 16px -6px var(--shine),
    0 1px 3px var(--shade), 0 22px 46px -18px var(--shade);
  backdrop-filter: blur(26px) saturate(1.85);
}

.ink-rescue button {
  appearance: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: none;
  min-width: 36px;
  min-height: 36px;
  margin: 0;
  padding: 0;
  border: 0;
  border-radius: 99px;
  background: transparent;
  color: inherit;
  font: inherit;
  font-weight: 550;
  white-space: nowrap;
  transition: background-color 140ms ease, scale 260ms var(--spring), opacity 140ms ease;
}

.ink-rescue button:hover { background-color: var(--hover); }
.ink-rescue button:active { scale: 0.96; }
.ink-rescue button:disabled { opacity: 0.35; }

.ink-rescue button.ir-main {
  padding: 0 20px;
  min-height: 42px;
  border-radius: 14px;
  background: linear-gradient(var(--accent-top), var(--accent) 72%);
  box-shadow: inset 0 1px 0 rgb(255 255 255 / 0.35), 0 8px 18px -8px var(--accent);
  color: #fff;
  font-size: 13.5px;
  font-weight: 600;
}

.ink-rescue button.ir-main:hover { filter: brightness(1.07); }
.ink-rescue button.ir-main.is-secondary {
  border-radius: 14px;
  border: 1px solid var(--edge-low);
  background: var(--secondary);
  box-shadow: inset 0 1px 0 rgb(255 255 255 / 0.28);
  color: var(--ink);
}
.ink-rescue button.ir-main.is-secondary:hover { filter: none; background-color: var(--secondary-hover); }
.ink-rescue :focus-visible { outline: 2.5px solid var(--accent); outline-offset: 2.5px; }

@media (prefers-reduced-transparency: reduce) {
  .ink-rescue { --glass: #fff; --mist: #e8eef4; --edge-low: rgb(20 40 70 / 0.18); --secondary: #e6ebf1; --secondary-hover: #dae2eb; }
  .ink-rescue .ir-glass { backdrop-filter: none; }
}

@media (prefers-reduced-transparency: reduce) and (prefers-color-scheme: dark) {
  .ink-rescue { --glass: #18202a; --mist: #0a0e14; --edge-low: rgb(255 255 255 / 0.22); --secondary: #263140; --secondary-hover: #313f52; }
}

@media (forced-colors: active) {
  .ink-rescue .ir-glass { background: Canvas; color: CanvasText; border: 2px solid CanvasText; backdrop-filter: none; }
  .ink-rescue button { border: 1px solid ButtonText; color: ButtonText; }
  .ink-rescue button.ir-main { background: Highlight; color: HighlightText; }
  .ink-rescue button.ir-main.is-secondary { background: ButtonFace; color: ButtonText; }
}
`;

/** Element builders for one document. Attributes that are null, undefined or false are left out. */
export function builders(doc) {
  const create = namespace => (tag, attributes, ...children) => {
    const node = doc.createElementNS(namespace, tag);
    for (const [name, value] of Object.entries(attributes ?? {})) {
      if (value != null && value !== false) node.setAttribute(name, value === true ? '' : value);
    }
    node.append(...children);
    return node;
  };
  const h = create('http://www.w3.org/1999/xhtml');
  const s = create('http://www.w3.org/2000/svg');
  const icon = d => s('svg', { width: 16, height: 16, viewBox: '0 0 16 16', 'aria-hidden': 'true' },
    s('path', { d, fill: 'none', stroke: 'currentColor', 'stroke-width': 1.7, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }));
  const iconButton = (label, d, className) => h('button', {
    type: 'button', class: className, title: label, 'aria-label': label,
  }, icon(d));
  return { h, s, iconButton };
}

export const CROSS = 'M4 4l8 8M12 4l-8 8';

/**
 * A layer of glass over a whole Zotero window. Escape calls onEscape. The keyboard stays inside,
 * and goes back to where it was when the layer closes.
 */
export function openLayer(win, css, { onEscape, ...attributes }) {
  const doc = win.document;
  const { h } = builders(doc);
  const before = doc.activeElement;
  const dialog = h('dialog', { class: 'ink-rescue ir-layer', ...attributes }, h('style', {}, GLASS_CSS + LAYER_CSS + css));
  let closed = false;

  // On the window, because Zotero handles some keys before the dialog sees them.
  function onKeyDown(event) {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      onEscape();
    } else if (event.key === 'Tab') {
      const stops = [...dialog.querySelectorAll('button, [tabindex="0"]')]
        .filter(node => !node.disabled && node.checkVisibility({ visibilityProperty: true }));
      const edge = event.shiftKey ? stops[0] : stops.at(-1);
      if (doc.activeElement === edge || !stops.includes(doc.activeElement)) {
        event.preventDefault();
        (event.shiftKey ? stops.at(-1) : stops[0])?.focus();
      }
    }
  }

  function close() {
    if (closed) return;
    closed = true;
    win.removeEventListener('keydown', onKeyDown, true);
    dialog.remove();
    if (before?.isConnected) before.focus();
  }

  dialog.addEventListener('cancel', event => event.preventDefault());
  win.addEventListener('keydown', onKeyDown, true);
  doc.documentElement.append(dialog);
  try {
    dialog.showModal();
  } catch (error) {
    close();
    throw error;
  }
  return { dialog, close };
}

/** Drops of ink that spread behind the glass, in up to three colors. */
export function inkLight({ h }, colors) {
  return h('div', { class: 'ir-light', 'aria-hidden': 'true' },
    ...colors.slice(0, 3).map(color => h('i', { style: `background: ${color}` })));
}

const LAYER_CSS = `
.ir-layer {
  position: fixed;
  inset: 0;
  width: 100vw;
  height: 100vh;
  max-width: none;
  max-height: none;
  margin: 0;
  padding: 0;
  border: 0;
  outline: 0;
  overflow: clip;
  background: none;
  user-select: none;
}

.ir-layer::backdrop {
  background: var(--mist);
  backdrop-filter: blur(34px) saturate(1.5);
  animation: ir-appear 180ms ease;
  transition: opacity 220ms ease;
}

@media (prefers-reduced-transparency: reduce), (forced-colors: active) {
  .ir-layer::backdrop { backdrop-filter: none; }
  .ink-rescue .ir-light { display: none; }
}

.ink-rescue .ir-light { position: absolute; inset: 0; animation: ir-appear 600ms ease; transition: opacity 260ms ease; pointer-events: none; }

.ink-rescue .ir-light i {
  position: absolute;
  width: 32vmax;
  height: 22vmax;
  border-radius: 50%;
  filter: blur(70px);
  opacity: var(--light);
}

.ink-rescue .ir-light i:nth-child(1) { left: 22vw; bottom: -10vmax; }
.ink-rescue .ir-light i:nth-child(2) { left: 37vw; bottom: -12vmax; }
.ink-rescue .ir-light i:nth-child(3) { right: 22vw; bottom: -9vmax; }

.ir-layer .ir-close { position: absolute; top: 18px; inset-inline-end: 18px; border-radius: 99px; }

@keyframes ir-appear { from { opacity: 0; } }

@media (prefers-reduced-motion: reduce) {
  .ir-layer, .ir-layer *, .ir-layer *::after, .ir-layer *::before, .ir-layer::backdrop { animation: none !important; transition-duration: 0ms !important; }
}
`;

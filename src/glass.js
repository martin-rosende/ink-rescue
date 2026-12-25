// The look and the behavior shared by everything Ink Rescue shows. Paper stays white and sharp;
// whatever floats above it is glass, lit from behind by drops of the ink on the page.

export const GLASS_CSS = `
.ink-rescue {
  --ink: #0b0f14;
  --soft: #434d58;
  --accent: #2346e0;
  --accent-top: #3b5cf0;
  --mist: rgb(232 238 244 / 0.74);
  --glass: rgb(255 255 255 / 0.62);
  --glass-top: rgb(255 255 255 / 0.4);
  --edge: rgb(255 255 255 / 0.85);
  --shine: rgb(255 255 255 / 0.95);
  --hover: rgb(11 15 20 / 0.07);
  --shade: rgb(20 40 70 / 0.28);
  --light: 0.5;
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
    --soft: #b9c3ce;
    --accent: #3f63ff;
    --accent-top: #5b7bff;
    --mist: rgb(10 14 20 / 0.72);
    --glass: rgb(24 32 42 / 0.66);
    --glass-top: rgb(255 255 255 / 0.1);
    --edge: rgb(255 255 255 / 0.16);
    --shine: rgb(255 255 255 / 0.34);
    --hover: rgb(255 255 255 / 0.1);
    --shade: rgb(0 0 0 / 0.6);
    --light: 0.42;
  }
}

.ink-rescue, .ink-rescue * { box-sizing: border-box; }
.ink-rescue [hidden] { display: none !important; }
.ink-rescue p, .ink-rescue h2 { margin: 0; }

.ink-rescue .ir-glass {
  border: 1px solid var(--edge);
  border-radius: 26px;
  background: linear-gradient(var(--glass-top), transparent 60%), var(--glass);
  box-shadow: inset 0 1px 0 var(--shine), inset 0 0 18px -6px var(--shine),
    0 1px 3px var(--shade), 0 24px 48px -20px var(--shade);
  backdrop-filter: blur(26px) saturate(1.9);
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
  cursor: pointer;
  transition: background-color 140ms ease, scale 260ms var(--spring), opacity 140ms ease;
}

.ink-rescue button:hover { background-color: var(--hover); }
.ink-rescue button:active { scale: 0.96; }
.ink-rescue button:disabled { opacity: 0.35; }

.ink-rescue button.ir-main {
  padding: 0 20px;
  min-height: 42px;
  background: linear-gradient(var(--accent-top), var(--accent) 70%);
  box-shadow: inset 0 1px 0 rgb(255 255 255 / 0.35), 0 8px 18px -8px var(--accent);
  color: #fff;
  font-size: 14px;
  font-weight: 600;
}

.ink-rescue button.ir-main:hover { filter: brightness(1.08); }
.ink-rescue :focus-visible { outline: 2.5px solid var(--accent); outline-offset: 2.5px; }

@media (prefers-reduced-transparency: reduce) {
  .ink-rescue { --glass: #fff; --mist: #e8eef4; }
  .ink-rescue .ir-glass { backdrop-filter: none; }
}

@media (prefers-reduced-transparency: reduce) and (prefers-color-scheme: dark) {
  .ink-rescue { --glass: #18202a; --mist: #0a0e14; }
}

@media (forced-colors: active) {
  .ink-rescue .ir-glass, .ink-rescue button { border: 1px solid ButtonText; }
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
  animation: ir-appear 280ms ease;
  transition: opacity 260ms ease;
}

.ir-layer .ir-light { position: absolute; inset: 0; animation: ir-appear 900ms ease; transition: opacity 260ms ease; }

.ir-layer .ir-light i {
  position: absolute;
  width: 46vmax;
  height: 34vmax;
  border-radius: 50%;
  filter: blur(80px);
  opacity: var(--light);
  animation: ir-drift 26s ease-in-out infinite alternate;
}

.ir-layer .ir-light i:nth-child(1) { left: 4vw; bottom: -16vmax; }
.ir-layer .ir-light i:nth-child(2) { right: 2vw; bottom: -20vmax; animation-duration: 33s; animation-direction: alternate-reverse; }
.ir-layer .ir-light i:nth-child(3) { left: 32vw; bottom: -24vmax; animation-duration: 41s; }

.ir-layer .ir-close { position: absolute; top: 18px; inset-inline-end: 18px; border-radius: 99px; }

@keyframes ir-appear { from { opacity: 0; } }
@keyframes ir-drift { from { transform: translate(-3vw, 2vh) scale(0.94); } to { transform: translate(4vw, -4vh) scale(1.1); } }

@media (prefers-reduced-motion: reduce) {
  .ir-layer *, .ir-layer::backdrop { animation: none !important; transition: none !important; }
}
`;

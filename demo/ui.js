import { ICONS } from './icons.js';

export const icon = (name) => `<svg class="i" viewBox="0 0 24 24" aria-hidden="true">${ICONS[name] ?? ''}</svg>`;
/** Photos and files lie next to the scripts, whichever page asks for them. */
export const asset = (path) => new URL(path, import.meta.url).href;
export const REPO = 'https://github.com/soheab-com/flickroll';
export const github =
  '<svg class="i" viewBox="0 0 16 16" style="fill:currentColor;stroke:none" aria-hidden="true"><path d="M8 0c4.42 0 8 3.58 8 8a8.013 8.013 0 0 1-5.45 7.59c-.4.08-.55-.17-.55-.38 0-.27.01-1.13.01-2.2 0-.75-.25-1.23-.54-1.48 1.78-.2 3.65-.88 3.65-3.95 0-.88-.31-1.59-.82-2.15.08-.2.36-1.02-.08-2.12 0 0-.67-.22-2.2.82-.64-.18-1.32-.27-2-.27-.68 0-1.36.09-2 .27-1.53-1.03-2.2-.82-2.2-.82-.44 1.1-.16 1.92-.08 2.12-.51.56-.82 1.28-.82 2.15 0 3.06 1.86 3.75 3.64 3.95-.23.2-.44.55-.51 1.07-.46.21-1.61.55-2.33-.66-.15-.24-.6-.83-1.23-.82-.67.01-.27.38.01.53.34.19.73.9.82 1.13.16.45.68 1.31 2.69.94 0 .67.01 1.3.01 1.49 0 .21-.15.45-.55.38A7.995 7.995 0 0 1 0 8c0-4.42 3.58-8 8-8Z"/></svg>';
/** For names people type, inside HTML. */
export const esc = (text) => String(text).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
export function el(html) {
  const t = document.createElement('template');
  t.innerHTML = html.trim();
  return t.content.firstElementChild;
}
export const wide = () => matchMedia('(min-width: 900px)').matches;
export const paper = (f) => el(`<span class="paper"><b>${f.paper.toUpperCase()}</b>${f.name}</span>`);
export function toast(text, undo) {
  const host = document.getElementById('toasts');
  const box = el(`<div class="toast glass"><span></span>${undo ? '<button>Undo</button>' : ''}</div>`);
  box.querySelector('span').textContent = text;
  box.querySelector('button')?.addEventListener('click', () => {
    undo();
    box.remove();
  });
  host.replaceChildren(box);
  setTimeout(() => box.remove(), 4500);
}
/** Something that must not happen twice when its button is tapped twice. */
export function once(act) {
  let busy = false;
  return async (...given) => {
    if (busy) return;
    busy = true;
    try {
      await act(...given);
    } finally {
      busy = false;
    }
  };
}
/** Stretch each line of a title to the full width by changing the letter width, never the letter height. */
export function fitTitle(node, text) {
  const words = text.split(' ');
  const room = node.clientWidth;
  if (!room) return;
  const family = getComputedStyle(node).fontFamily,
    narrow = family.includes('Google') ? 40 : 50,
    broad = 150;
  const probe = el('<span style="position:absolute;visibility:hidden;white-space:nowrap;width:max-content"></span>');
  node.append(probe);
  probe.style.fontSize = '100px';
  const measure = (line, width) => {
    probe.style.fontStretch = width + '%';
    probe.textContent = line;
    return probe.offsetWidth / 100;
  };
  const splits = (list) =>
    list.length === 1
      ? [[list]]
      : list.flatMap((_, i) =>
          i === list.length - 1 ? [[list]] : splits(list.slice(i + 1)).map((rest) => [list.slice(0, i + 1), ...rest]),
        );
  let best = null;
  const tallest = Math.min(innerHeight * (wide() ? 0.3 : 0.27), 420);
  for (const split of splits(words)) {
    const lines = split.map((w) => w.join(' '));
    if (lines.length > (wide() ? 1 : 3)) continue;
    const range = lines.map((l) => [measure(l, narrow), measure(l, broad)]);
    // One letter height for all lines: small enough for the longest line at its narrowest.
    const size = Math.min(...range.map(([least]) => room / least), tallest / lines.length / 0.86);
    const loose = range.reduce((sum, [, most]) => sum + Math.max(0, room - most * size), 0) / room;
    const score = size * lines.length - loose * 400 - (lines.length - 1) * 6;
    if (!best || score > best.score) best = { lines, size, score };
  }
  const spans = best.lines.map((line) => {
    let low = narrow,
      high = broad;
    for (let i = 0; i < 9; i++) {
      const mid = (low + high) / 2;
      if (measure(line, mid) * best.size > room) high = mid;
      else low = mid;
    }
    const span = document.createElement('span');
    span.textContent = line;
    span.style.cssText = `font-size:${best.size}px;font-stretch:${low}%`;
    return span;
  });
  node.replaceChildren(...spans);
  node.setAttribute('aria-label', text);
}

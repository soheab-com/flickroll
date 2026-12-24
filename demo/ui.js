import { ICONS } from './icons.js';

export const icon = (name) => `<svg class="i" viewBox="0 0 24 24" aria-hidden="true">${ICONS[name] ?? ''}</svg>`;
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

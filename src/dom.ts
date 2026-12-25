export function make<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className = '',
  html = '',
): HTMLElementTagNameMap[K] {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (html) element.innerHTML = html;
  return element;
}

const drawing = (path: string) =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${path}</svg>`;

export const icons = {
  close: drawing('<path d="M18 6 6 18M6 6l12 12"/>'),
  lock: drawing('<rect x="5" y="11" width="14" height="9" rx="2.500"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>'),
  key: drawing(
    '<circle cx="8.500" cy="15.500" r="4"/><path d="m11.500 12.500 8-8M16.500 7.500l2.500 2.500M14 10l1.800 1.800"/>',
  ),
  people: drawing(
    '<circle cx="9" cy="8.500" r="3.500"/><path d="M3 20v-1.500A4.500 4.500 0 0 1 7.500 14h3a4.500 4.500 0 0 1 4.500 4.500V20M16 5.200a3.500 3.500 0 0 1 0 6.600M18 14.300a4.500 4.500 0 0 1 3 4.200V20"/>',
  ),
  server: drawing(
    '<rect x="3" y="4" width="18" height="7" rx="2"/><rect x="3" y="13" width="18" height="7" rx="2"/><path d="M7 7.500v.1M7 16.500v.1"/>',
  ),
  shield: drawing(
    '<path d="M12 3.500c2 1.700 4.500 2.700 7 2.700V12c0 4.500-3 7.300-7 8.600-4-1.300-7-4.100-7-8.600V6.200c2.500 0 5-1 7-2.700z"/>',
  ),
  back: drawing('<path d="m15 18-6-6 6-6"/>'),
  next: drawing('<path d="m9 18 6-6-6-6"/>'),
  arrow: drawing('<path d="M19 12H5m7-7-7 7 7 7"/>'),
  check: drawing('<path d="m5 12.5 4.5 4.5L19 7.5"/>'),
  /** A bin whose lid opens while something falls into it. */
  bin: drawing(
    '<g class="flk-lid"><path d="M4 6.500h16"/><path d="M9 6.500V5a1.500 1.500 0 0 1 1.500-1.500h3A1.500 1.500 0 0 1 15 5v1.500"/></g><path d="m6 6.500.8 12a2 2 0 0 0 2 1.900h6.400a2 2 0 0 0 2-1.900l.8-12M10 11v5M14 11v5"/>',
  ),
  heart: drawing(
    '<path d="M12 20s-7.500-4.600-7.500-10.200A4.300 4.300 0 0 1 12 7.200a4.300 4.300 0 0 1 7.500 2.600C19.500 15.400 12 20 12 20z"/>',
  ),
  star: drawing('<path d="m12 4 2.500 5.100 5.600.8-4 4 .9 5.600-5-2.700-5 2.700.9-5.600-4-4 5.600-.8z"/>'),
  info: drawing('<circle cx="12" cy="12" r="9.5"/><path d="M12 11.5v5M12 7.6v.1"/>'),
  pause:
    '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect x="6" y="5" width="4.4" height="14" rx="1.2"/><rect x="13.6" y="5" width="4.4" height="14" rx="1.2"/></svg>',
  frameBack: drawing('<path d="m14 7-5 5 5 5"/><path d="M18 6.5v11"/>'),
  frameOn: drawing('<path d="m10 7 5 5-5 5"/><path d="M6 6.5v11"/>'),
  loop: drawing(
    '<path d="M17 3.5 20.5 7 17 10.5"/><path d="M4 11V9.5A2.5 2.5 0 0 1 6.5 7h14M7 20.5 3.5 17 7 13.5"/><path d="M20 13v1.5a2.5 2.5 0 0 1-2.5 2.5h-14"/>',
  ),
  sound: drawing('<path d="M11 5 6.5 9H3.5v6h3L11 19z"/><path d="M15 9.2a4 4 0 0 1 0 5.6M17.8 6.5a8 8 0 0 1 0 11"/>'),
  muted: drawing('<path d="M11 5 6.5 9H3.5v6h3L11 19z"/><path d="m15.5 9.5 5 5m0-5-5 5"/>'),
  float: drawing(
    '<path d="M20.5 10V6.5a2 2 0 0 0-2-2h-13a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2H9"/><rect x="12.5" y="13" width="8" height="6.5" rx="1.5"/>',
  ),
  capture: drawing(
    '<path d="M4 8.5V6a2 2 0 0 1 2-2h2.5M15.5 4H18a2 2 0 0 1 2 2v2.500M20 15.500V18a2 2 0 0 1-2 2h-2.500M8.500 20H6a2 2 0 0 1-2-2v-2.500"/><circle cx="12" cy="12" r="3"/>',
  ),
  more: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="5.5" cy="12" r="1.9"/><circle cx="12" cy="12" r="1.9"/><circle cx="18.5" cy="12" r="1.9"/></svg>',
  updown: drawing('<path d="m8.500 9.500 3.500-3.500 3.500 3.500M8.500 14.500l3.500 3.500 3.500-3.500"/>'),
  search: drawing('<circle cx="11" cy="11" r="6.500"/><path d="m20 20-4.300-4.300"/>'),
  all: drawing(
    '<rect x="4" y="4" width="6.500" height="6.500" rx="1.200"/><rect x="13.500" y="4" width="6.500" height="6.500" rx="1.200"/><rect x="4" y="13.500" width="6.500" height="6.500" rx="1.200"/><rect x="13.500" y="13.500" width="6.500" height="6.500" rx="1.200"/>',
  ),
  clear: drawing('<path d="m7 7 10 10M17 7 7 17"/>'),
  play: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5.1v13.8a.8.8 0 0 0 1.2.7l11-6.9a.8.8 0 0 0 0-1.4l-11-6.9a.8.8 0 0 0-1.2.7z"/></svg>',
};

/** The element that scrolls `element`. */
export function scrollerOf(element: HTMLElement): HTMLElement {
  for (let parent = element.parentElement; parent; parent = parent.parentElement) {
    if (parent === document.body || parent === document.documentElement) break;
    if (/auto|scroll/.test(getComputedStyle(parent).overflowY)) return parent;
  }
  return (document.scrollingElement ?? document.documentElement) as HTMLElement;
}

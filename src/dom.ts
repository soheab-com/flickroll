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
  back: drawing('<path d="m15 18-6-6 6-6"/>'),
  next: drawing('<path d="m9 18 6-6-6-6"/>'),
  arrow: drawing('<path d="M19 12H5m7-7-7 7 7 7"/>'),
  check: drawing('<path d="m5 12.5 4.5 4.5L19 7.5"/>'),
  info: drawing('<circle cx="12" cy="12" r="9.5"/><path d="M12 11.5v5M12 7.6v.1"/>'),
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

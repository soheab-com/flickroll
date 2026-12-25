// Which pictures lie under something that floats over the grid, such as a glass bar. Safari can't bend the live page, so
// glass there bends copies of what is under it. The grid adds and drops tiles while it scrolls, and this keeps up.
import { make } from './dom.js';

/** This far around it counts as under it, so a copy is there before it's needed. */
const AROUND = 80;
/** With more pictures than this they are so small that nobody sees them bend. */
const MOST = 40;

export interface Under {
  /** The tiles under it now. The first time this is asked, it starts to watch. */
  tiles(): HTMLElement[];
  /** A light copy of a tile, without its buttons and marks, that looks the same outside the grid. */
  copy(tile: Element): HTMLElement;
  destroy(): void;
}

/** Follow the tiles under what `target` returns. `changed` is called whenever there are others. */
export function watchUnder(target: () => Element | null, changed: () => void): Under {
  const away = new AbortController();
  let last: HTMLElement[] = [];
  let checkedAt = 0;
  let timer = 0;
  let seen: MutationObserver | null = null;

  function find(): HTMLElement[] {
    const area = target()?.getBoundingClientRect();
    checkedAt = place();
    if (!area?.width) return [];
    const found = [...document.querySelectorAll<HTMLElement>('.flk-grid .flk-tile')].filter((tile) => {
      const box = tile.getBoundingClientRect();
      return (
        box.bottom > area.top - AROUND &&
        box.top < area.bottom + AROUND &&
        box.right > area.left &&
        box.left < area.right
      );
    });
    return found.length > MOST ? [] : found;
  }
  /** Where the grid is, whatever it is that scrolls. */
  const place = () => document.querySelector('.flk-grid')?.getBoundingClientRect().top ?? 0;
  function check() {
    const now = find();
    if (now.length === last.length && now.every((tile, index) => tile === last[index])) return;
    last = now;
    changed();
  }
  function start() {
    addEventListener(
      'scroll',
      () => {
        if (Math.abs(place() - checkedAt) > AROUND / 2) check();
      },
      { capture: true, passive: true, signal: away.signal },
    );
    addEventListener('resize', check, { signal: away.signal });
    seen = new MutationObserver((changes) => {
      if (!changes.some(({ target }) => target instanceof Element && target.closest('.flk-grid, :has(> .flk-grid)')))
        return;
      // Tiles that change places take a moment to get there.
      clearTimeout(timer);
      timer = window.setTimeout(() => {
        last = find();
        changed();
      }, 450);
    });
    seen.observe(document.body, { childList: true, subtree: true });
  }

  return {
    tiles() {
      if (!seen) start();
      last = find();
      return last;
    },
    copy(tile) {
      const box = make('span');
      const { backgroundColor, backgroundImage } = getComputedStyle(tile);
      Object.assign(box.style, {
        display: 'block',
        overflow: 'hidden',
        backgroundColor,
        backgroundImage,
        backgroundSize: 'cover',
        backgroundPosition: 'center',
      });
      const face = tile.querySelector('.flk-face');
      if (!face) return box;
      let made: HTMLElement;
      if (face instanceof HTMLImageElement) {
        const image = make('img');
        image.alt = '';
        // It has been shown already, so it's there at once.
        image.decoding = 'sync';
        image.src = face.currentSrc || face.src;
        made = image;
      } else made = face.cloneNode(true) as HTMLElement;
      Object.assign(made.style, { display: 'block', width: '100%', height: '100%', objectFit: 'cover' });
      box.append(made);
      return box;
    },
    destroy() {
      away.abort();
      seen?.disconnect();
      clearTimeout(timer);
    },
  };
}

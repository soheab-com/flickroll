import { scrollerOf } from './dom.js';
import type { FilterState } from './filters.js';
import type { Grid } from './grid.js';
import type { Header } from './header.js';
import type { Photo, Shape } from './types.js';

/** Where someone was in a library. */
export interface Place {
  /** The picture at the top of the screen and how far it had scrolled past, or the plain scroll position above the grid. */
  at: { id: string; past: number } | { y: number };
  step: number;
  shape: Shape;
  filters?: FilterState;
  sort?: string;
  /** The picture that was open. */
  open?: string;
  /** Anything else you want back, such as the text in a search field. */
  more?: unknown;
}

/**
 * The place that was kept under a name, to give its parts to `mountHeader` and `mountGrid`. It lasts as long as the tab,
 * also when a phone throws the page away to save memory.
 */
export function recallPlace(name: string): Place | null {
  try {
    const place = JSON.parse(sessionStorage.getItem(name) ?? 'null') as Place | null;
    return place && typeof place === 'object' && place.at ? place : null;
  } catch {
    return null; // Storage can be turned off, or hold something else.
  }
}

export interface KeepOptions<T extends Photo> {
  name: string;
  grid: Grid<T>;
  header?: Header<T>;
  more?: () => unknown;
}

/** Keep the place up to date under a name. Give it a recalled place to go back there first. */
export function keepPlace<T extends Photo>({ name, grid, header, more }: KeepOptions<T>, from: Place | null = null) {
  const scroller = scrollerOf(grid.element);
  const away = new AbortController();
  const { signal } = away;
  let open: string | undefined;
  // The browser has a place of its own in mind after a reload, and would sometimes win.
  const restoration = history.scrollRestoration;
  history.scrollRestoration = 'manual';
  let timer = 0;

  function go({ at }: Place) {
    if ('y' in at) scroller.scrollTop = at.y;
    else grid.scrollTo(at.id, at.past);
  }
  /** Going back to the place: what the scroll position is now doesn't count yet. */
  let holding = false;
  function save() {
    if (holding) return;
    clearTimeout(timer);
    timer = 0;
    const place: Place = {
      at: grid.place ?? { y: scroller.scrollTop },
      step: grid.step,
      shape: grid.shape,
      ...(header && { filters: header.filters.state }),
      ...(header?.sort && { sort: header.sort }),
      ...(open !== undefined && { open }),
      ...(more && { more: more() }),
    };
    try {
      sessionStorage.setItem(name, JSON.stringify(place));
    } catch {
      // Full or turned off: then it just isn't remembered.
    }
  }
  const later = () => {
    timer ||= window.setTimeout(save, 250);
  };

  if (from) {
    open = from.open;
    go(from);
    // While a page is still loading, late fonts move everything a little and browsers may put it back at the top. Hold on
    // to the place until someone does something, or it has had the time to settle.
    holding = true;
    const release = () => {
      holding = false;
      later();
    };
    for (const type of ['touchstart', 'wheel', 'keydown', 'pointerdown'])
      addEventListener(type, release, { once: true, capture: true, passive: true, signal });
    const y = () => Math.round(scroller.scrollTop);
    let wanted = y();
    const again = () => {
      if (!holding || signal.aborted) return;
      go(from);
      wanted = y();
    };
    // Only a jump to the very top is the browser's. Anything else is meant.
    const jumped = () => holding && (y() < 2 && wanted > 2 ? again() : y() !== wanted && release());
    document.addEventListener('scroll', jumped, { capture: true, passive: true, signal });
    void document.fonts.ready.then(again);
    const settled = window.setTimeout(release, 900);
    signal.addEventListener('abort', () => clearTimeout(settled));
  }
  document.addEventListener('scroll', later, { capture: true, passive: true, signal });
  addEventListener('pagehide', save, { signal });
  document.addEventListener('visibilitychange', () => document.hidden && save(), { signal });
  return {
    /** Tell it which picture is open: call it from the viewer's `onIndex`, and with null from `onClose`. */
    opened(id: string | null) {
      open = id ?? undefined;
      later();
    },
    /** Something changed that isn't scrolling. */
    save: later,
    destroy() {
      if (timer) save();
      history.scrollRestoration = restoration;
      away.abort();
    },
  };
}

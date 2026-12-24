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
  let timer = 0;

  function go({ at }: Place) {
    if ('y' in at) scroller.scrollTop = at.y;
    else grid.scrollTo(at.id, at.past);
  }
  function save() {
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
    // Fonts can still move everything a little. Correct for that, unless someone has started scrolling.
    let touched = false;
    for (const type of ['touchstart', 'wheel', 'keydown', 'pointerdown'])
      addEventListener(
        type,
        () => {
          touched = true;
        },
        { once: true, passive: true, signal },
      );
    void document.fonts.ready.then(() => touched || signal.aborted || go(from));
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
      away.abort();
    },
  };
}

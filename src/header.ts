import { describeDates } from './dates.js';
import { icons, make, scrollerOf } from './dom.js';
import { createEdge, type EdgeStyle, mixColors, pageColor, setThemeColor, veil } from './edges.js';
import { createFilterBar, type Filter, type FilterState, type Sort } from './filters.js';
import { tick } from './haptics.js';
import { closeMenu, type MenuSection, openMenu } from './menu.js';
import { reducedMotion } from './spring.js';
import type { Look, Photo } from './types.js';

export interface HeaderOptions<T extends Photo> {
  title: string;
  items: readonly T[];
  filters?: readonly Filter<T>[];
  sorts?: readonly Sort<T>[];
  /** The filters and the sort to start with. */
  state?: FilterState;
  sort?: string;
  /**
   * What the phone's status bar shows while pictures scroll under it: the pictures themselves, blurred by the browser,
   * their colour, or nothing. Defaults to `blur`.
   */
  edges?: EdgeStyle;
  look?: Look;
  allLabel?: string;
  /** What the items are called: `(n) => n === 1 ? '1 item' : `${n} items``. */
  count?: (total: number) => string;
  /** How the dates on screen are written while scrolling. Defaults to a day, week, month or years, whichever fits. */
  date?: (from: Date, to: Date) => string;
  /** The language for dates, such as `nl`. Defaults to the browser's. */
  locale?: string;
  /** More choices for the sort menu, such as squares or whole pictures. */
  menu?: () => MenuSection[];
  /** Your own buttons, at the end of the first line. */
  actions?: readonly Element[];
  /** The filtered and sorted items, to give to the grid. */
  onChange: (items: T[], state: FilterState) => void;
}

/**
 * The top of a library. It floats over the pictures, says how many there are or from when they are, and has the
 * filters, which step aside while you scroll down and come back when you scroll up.
 */
export function mountHeader<T extends Photo>(host: HTMLElement, options: HeaderOptions<T>) {
  const sorts = options.sorts ?? [];
  const count = options.count ?? ((total) => `${total.toLocaleString()} ${total === 1 ? 'item' : 'items'}`);
  const write = options.date ?? ((from, to) => describeDates(from, to, undefined, options.locale));
  let look = options.look ?? 'glass';
  let sort = sorts.find((choice) => choice.id === options.sort) ?? sorts[0];
  let total = 0;
  let status: string | null = null;
  let seen: readonly T[] = [];

  const element = make('header', 'flk-header');
  element.dataset.flickrollFixed = 'sticky';
  element.dataset.look = look;
  const line = make('div', 'flk-header-line');
  const names = make('div', 'flk-header-names');
  // A tap on the title goes back to the top, like on a phone.
  names.addEventListener('click', () => {
    const past = passed();
    if (past > 1) tick();
    scroller.scrollTo({
      // The header can keep some space above itself, which belongs to the top as well.
      top: Math.max(0, scroller.scrollTop - Math.max(0, past) - Number.parseFloat(getComputedStyle(element).marginTop)),
      behavior: reducedMotion() ? 'instant' : 'smooth',
    });
  });
  const title = Object.assign(make('h1'), { textContent: options.title });
  const detail = make('p');
  detail.setAttribute('role', 'status');
  names.append(title, detail);
  line.append(names);
  const below = make('div', 'flk-header-below');

  const sorted = (items: T[]) => (sort ? items.toSorted(sort.compare) : items);
  const bar = createFilterBar({
    items: options.items,
    filters: options.filters ?? [],
    look,
    ...(options.state && { state: options.state }),
    ...(options.allLabel && { allLabel: options.allLabel }),
    onChange(items, state) {
      total = items.length;
      say();
      options.onChange(sorted(items), state);
    },
  });
  total = bar.result.length;
  if (sorts.length || options.menu) {
    // It's about how the pictures lie rather than which ones, so it comes before the filters, without a label.
    const order = make('button', 'flk-chip flk-chip-sort', icons.updown);
    order.type = 'button';
    order.setAttribute('aria-label', 'Sort and view');
    order.setAttribute('aria-haspopup', 'menu');
    order.addEventListener('click', () =>
      openMenu(order, 'Sort and view', look, () => [
        ...(options.menu?.() ?? []),
        {
          title: 'Sort by',
          many: false,
          choices: sorts.map((choice) => ({
            label: choice.label,
            on: choice === sort,
            pick: () => {
              sort = choice;
              options.onChange(sorted(bar.result), bar.state);
            },
          })),
        },
      ]),
    );
    bar.element.prepend(order);
  }
  line.append(...(options.actions ?? []));
  element.append(line, below);
  if (options.filters?.length || sorts.length) element.append(bar.element);
  host.prepend(element);

  // The browser's bars -------------------------------------------------------------------------------------------------
  let style = options.edges ?? 'blur';
  let strip: ReturnType<typeof createEdge> | null = null;
  let painted: string | null | undefined;
  function setEdges(next: EdgeStyle) {
    style = next;
    element.dataset.edges = next;
    strip?.destroy();
    strip = next === 'color' ? createEdge() : null;
    painted = undefined;
    paintEdges();
  }
  function paintEdges() {
    const over = element.classList.contains('flk-over');
    const colors = seen.flatMap(({ color }) => (color ? [color] : []));
    const mean = over && style !== 'plain' ? mixColors(colors.slice(0, 4)) : null;
    // With the same veil as the blur below it, so one goes on in the other.
    const top = mean && veil(mean, element.classList.contains('flk-light') ? 0 : 255);
    if (top === painted) return;
    painted = top;
    strip?.set(top);
    setThemeColor(top ?? pageColor());
  }

  // Scrolling ----------------------------------------------------------------------------------------------------------
  const away = new AbortController();
  const scroller = scrollerOf(element);
  /** How far the start of the library has scrolled away. There may be something else above it on the page. */
  function passed() {
    const top = scroller === document.scrollingElement ? 0 : scroller.getBoundingClientRect().top;
    return top - host.getBoundingClientRect().top;
  }
  let last = Math.max(0, passed());
  let turned = last;
  let down = false;
  function follow() {
    const y = Math.max(0, passed());
    if (y > last !== down) {
      down = y > last;
      turned = last;
    }
    last = y;
    const over = y > 8;
    element.classList.toggle('flk-over', over);
    if (!over) element.classList.remove('flk-tucked');
    else if (down && y - turned > 24) {
      if (!element.classList.contains('flk-tucked')) closeMenu();
      element.classList.add('flk-tucked');
    } else if (!down && turned - y > 24) element.classList.remove('flk-tucked');
    say();
    shade();
  }
  function say() {
    const dates = element.classList.contains('flk-over')
      ? seen.flatMap(({ date }) => (date ? [date.getTime()] : []))
      : [];
    const text =
      status ?? (dates.length ? write(new Date(Math.min(...dates)), new Date(Math.max(...dates))) : count(total));
    if (detail.textContent !== text) detail.textContent = text;
  }
  /** Light letters over dark pictures. The colours of the pictures are known, so nothing has to be measured. */
  function shade() {
    let light = false;
    const colors = seen.slice(0, 5).flatMap(({ color }) => (/^#[0-9a-f]{6}$/i.test(color ?? '') ? [color!] : []));
    if (element.classList.contains('flk-over') && colors.length) {
      const bright = colors.reduce((sum, hex) => {
        const [r, g, b] = [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16));
        return sum + (0.299 * r! + 0.587 * g! + 0.114 * b!) / 255;
      }, 0);
      // Changing takes more than staying, so it doesn't flicker around the middle.
      light = bright / colors.length < (element.classList.contains('flk-light') ? 0.62 : 0.54);
    }
    element.classList.toggle('flk-light', light);
    paintEdges();
  }
  (scroller === document.scrollingElement ? document : scroller).addEventListener('scroll', follow, {
    passive: true,
    signal: away.signal,
  });
  setEdges(style);
  follow();

  return {
    element,
    /** An empty line between the title and the filters, for a search field. */
    below,
    filters: bar,
    /** The items as they are filtered and sorted now. */
    get items() {
      return sorted(bar.result);
    },
    get sort() {
      return sort?.id;
    },
    /** Tell it which items are on screen: pass the grid's `onView` on to it. */
    view(items: readonly T[]) {
      seen = items;
      // A place that was restored doesn't always come with a scroll event.
      follow();
    },
    /** Show something else than the count or date, such as "3 selected". */
    setStatus(text: string | null) {
      status = text;
      say();
    },
    setLook(next: Look) {
      look = next;
      element.dataset.look = next;
      bar.setLook(next);
      painted = '';
      paintEdges();
    },
    setEdges,
    destroy() {
      strip?.destroy();
      away.abort();
      bar.destroy();
      element.remove();
    },
  };
}
export type Header<T extends Photo> = ReturnType<typeof mountHeader<T>>;

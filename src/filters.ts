import { icons, make } from './dom.js';
import { listenForTaps, tick } from './haptics.js';
import { closeMenu, openMenu } from './menu.js';
import type { Look, Photo } from './types.js';

export interface FilterOption<T extends Photo> {
  id: string;
  label: string;
  icon?: string;
  /** A swatch, for filtering by colour. */
  color?: string;
  test: (item: T) => boolean;
  /** Other words people may search for, besides the label. */
  words?: readonly string[];
}
export interface Filter<T extends Photo> {
  id: string;
  label: string;
  icon?: string;
  /** For a filter that is only on or off. */
  test?: (item: T) => boolean;
  words?: readonly string[];
  /** For a filter with choices. An item passes when it fits any of the chosen ones. */
  options?: readonly FilterOption<T>[];
  /** Whether several options can be on at once. Defaults to true. */
  many?: boolean;
}
export interface Sort<T extends Photo> {
  id: string;
  label: string;
  compare: (a: T, b: T) => number;
}
/** What is on: the ids of the chosen options per filter. A filter without options has its own id. */
export type FilterState = Readonly<Record<string, readonly string[]>>;

const chosen = (state: FilterState, id: string) => state[id] ?? [];

/** Whether an item passes every filter that is on, leaving one out if asked. */
export function passes<T extends Photo>(item: T, filters: readonly Filter<T>[], state: FilterState, except?: string) {
  return filters.every((filter) => {
    const on = chosen(state, filter.id);
    if (!on.length || filter.id === except) return true;
    if (!filter.options) return filter.test?.(item) ?? true;
    return filter.options.some((option) => on.includes(option.id) && option.test(item));
  });
}

/** The state after a tap on a filter or one of its options. */
export function toggled<T extends Photo>(state: FilterState, filter: Filter<T>, option = filter.id): FilterState {
  const on = chosen(state, filter.id);
  const next = on.includes(option)
    ? on.filter((id) => id !== option)
    : filter.many === false
      ? [option]
      : [...on, option];
  const { [filter.id]: _, ...rest } = state;
  return next.length ? { ...rest, [filter.id]: next } : rest;
}

export interface FilterBarOptions<T extends Photo> {
  items: readonly T[];
  filters: readonly Filter<T>[];
  look?: Look;
  /** The chip that turns everything off. */
  allLabel?: string;
  state?: FilterState;
  onChange: (items: T[], state: FilterState) => void;
}

export function createFilterBar<T extends Photo>(options: FilterBarOptions<T>) {
  const { filters } = options;
  let { items } = options;
  let look = options.look ?? 'glass';
  let state = options.state ?? {};
  let extra: ((item: T) => boolean) | null = null;
  listenForTaps();
  const element = make('div', 'sbx-filters');
  element.dataset.look = look;
  element.setAttribute('role', 'group');
  element.setAttribute('aria-label', 'Filters');

  const chip = (label: string, icon: string | undefined, act: (button: HTMLButtonElement) => void) => {
    const button = make('button', 'sbx-chip');
    button.type = 'button';
    if (icon) button.append(make('span', 'sbx-chip-icon', icon));
    button.append(Object.assign(make('span', 'sbx-chip-label'), { textContent: label }));
    button.addEventListener('click', () => {
      tick();
      act(button);
    });
    element.append(button);
    return button;
  };
  const all = chip(options.allLabel ?? 'All items', icons.all, () => {
    set({});
    element.scrollTo({ left: 0, behavior: 'smooth' });
  });
  const chips = new Map(
    filters.map((filter) => {
      const button = chip(filter.label, filter.icon, (target) => {
        if (!filter.options) return set(toggled(state, filter), target);
        openMenu(target, filter.label, look, () => [
          {
            many: filter.many !== false,
            choices: filter.options!.map((option) => {
              const count = items.filter(
                (item) => (!extra || extra(item)) && passes(item, filters, state, filter.id) && option.test(item),
              ).length;
              const on = chosen(state, filter.id).includes(option.id);
              return {
                label: option.label,
                ...(option.icon && { icon: option.icon }),
                ...(option.color && { color: option.color }),
                detail: String(count),
                on,
                disabled: !count && !on,
                pick: () => set(toggled(state, filter, option.id), target),
              };
            }),
          },
        ]);
      });
      if (filter.options) {
        button.append(make('span', 'sbx-chip-more', icons.updown));
        button.setAttribute('aria-haspopup', 'menu');
      }
      return [filter.id, button] as const;
    }),
  );

  const result = () => items.filter((item) => (!extra || extra(item)) && passes(item, filters, state));
  function restyle() {
    const any = Object.keys(state).length > 0;
    all.setAttribute('aria-pressed', String(!any));
    for (const filter of filters) {
      const button = chips.get(filter.id)!;
      const on = chosen(state, filter.id);
      button.setAttribute('aria-pressed', String(on.length > 0));
      if (!filter.options) continue;
      const names = filter.options.filter((option) => on.includes(option.id)).map((option) => option.label);
      button.querySelector('.sbx-chip-label')!.textContent =
        names.length > 2 ? `${filter.label}: ${names.length}` : names.join(', ') || filter.label;
    }
  }
  function set(next: FilterState, target?: HTMLElement) {
    state = next;
    restyle();
    target?.scrollIntoView({ inline: 'nearest', block: 'nearest', behavior: 'smooth' });
    options.onChange(result(), state);
  }
  restyle();
  return {
    element,
    get state() {
      return state;
    },
    get result() {
      return result();
    },
    set: (next: FilterState) => set(next),
    /** Narrow down further with something that isn't a filter, like the words of a search. */
    narrow(test: ((item: T) => boolean) | null, next: FilterState = state) {
      extra = test;
      set(next);
    },
    setItems(next: readonly T[]) {
      items = next;
      set(state);
    },
    setLook(next: Look) {
      look = next;
      element.dataset.look = next;
    },
    destroy() {
      closeMenu();
      element.remove();
    },
  };
}
export type FilterBar<T extends Photo> = ReturnType<typeof createFilterBar<T>>;

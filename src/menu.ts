import { icons, make } from './dom.js';
import { listenForTaps, tick } from './haptics.js';
import { clamp } from './spring.js';

export interface MenuChoice {
  label: string;
  /** An `<svg>` as text, or a CSS colour for a swatch. */
  icon?: string;
  color?: string;
  /** Shown at the end, such as how many there are. */
  detail?: string;
  /** Leave out for something that happens instead of being on or off. */
  on?: boolean;
  /** Something that takes a thing away. */
  danger?: boolean;
  disabled?: boolean;
  /** Close the menu once it's picked, for things that happen rather than stay on. */
  closes?: boolean;
  /** Return a promise when it takes a moment, so the menu shows how it turned out. */
  pick: () => unknown;
}
export interface MenuSection {
  title?: string;
  /** A sentence above the choices, such as what will happen. */
  note?: string;
  /** One of these, or any of them. */
  many: boolean;
  choices: MenuChoice[];
}

interface Open {
  anchor: Element;
  element: HTMLElement;
  close(): void;
  draw(): void;
  /** Where a finger that was already down started, and whether it has moved on from there. */
  from?: { x: number; y: number } | undefined;
  slid?: boolean;
}
let open: Open | null = null;

/** A menu that stays open while you choose, so you can see what each choice does. */
export function openMenu(
  anchor: HTMLElement,
  label: string,
  look: string,
  sections: () => MenuSection[],
  closed?: () => void,
  /** Where it opens: over its button, next to a picture, or at the pointer. */
  spot: 'over' | 'beside' | { x: number; y: number } = 'over',
) {
  listenForTaps();
  const again = open?.anchor === anchor;
  open?.close();
  if (again) return;
  const menu = make('div', 'flk-menu');
  menu.dataset.look = look;
  menu.setAttribute('role', 'menu');
  menu.setAttribute('aria-label', label);
  const away = new AbortController();
  const { signal } = away;

  function draw() {
    const focused = [...menu.querySelectorAll('button')].indexOf(document.activeElement as HTMLButtonElement);
    const { scrollTop } = menu;
    menu.replaceChildren(
      ...sections().map(({ title, note, many, choices }) => {
        const group = make('div', 'flk-menu-group');
        group.setAttribute('role', 'group');
        if (title) {
          group.setAttribute('aria-label', title);
          group.append(Object.assign(make('div', 'flk-menu-title'), { textContent: title }));
        }
        if (note) group.append(Object.assign(make('p', 'flk-menu-note'), { textContent: note }));
        const marked = choices.some((choice) => choice.on !== undefined);
        for (const choice of choices) {
          const item = make('button', 'flk-menu-item');
          item.type = 'button';
          item.disabled = Boolean(choice.disabled);
          if (choice.on === undefined) item.setAttribute('role', 'menuitem');
          else {
            item.setAttribute('role', many ? 'menuitemcheckbox' : 'menuitemradio');
            item.setAttribute('aria-checked', String(choice.on));
          }
          if (choice.danger) item.classList.add('flk-danger');
          if (marked) item.append(make('span', 'flk-menu-check', icons.check));
          if (choice.color) {
            const swatch = make('span', 'flk-swatch');
            swatch.style.background = choice.color;
            item.append(swatch);
          }
          if (choice.icon) item.append(make('span', 'flk-menu-icon', choice.icon));
          item.append(Object.assign(make('span', 'flk-menu-label'), { textContent: choice.label }));
          if (choice.detail)
            item.append(Object.assign(make('span', 'flk-menu-detail'), { textContent: choice.detail }));
          item.addEventListener('click', () => {
            tick(choice.danger ? 'medium' : 'light');
            const done = choice.pick();
            if (choice.closes) return close();
            draw();
            if (done instanceof Promise) void done.finally(redrawMenu);
          });
          group.append(item);
        }
        return group;
      }),
    );
    menu.scrollTop = scrollTop;
    if (focused >= 0) menu.querySelectorAll('button')[focused]?.focus();
  }
  function place() {
    const rect = typeof spot === 'object' ? new DOMRect(spot.x, spot.y, 0, 0) : anchor.getBoundingClientRect();
    const { offsetWidth: width, offsetHeight: height } = menu;
    const left = clamp(rect.right - width / 2 - rect.width / 2, 12, innerWidth - width - 12);
    const below = rect.bottom + 8 + height < innerHeight - 12 || rect.top < innerHeight / 2;
    let top = below ? rect.top - 4 : Math.max(12, rect.bottom + 4 - height);
    if (typeof spot === 'object') {
      const right = spot.x + width + 12 < innerWidth;
      top = clamp(spot.y, 12, Math.max(12, innerHeight - height - 12));
      const x = right ? spot.x : Math.max(12, spot.x - width);
      Object.assign(menu.style, { left: `${x}px`, top: `${top}px`, maxHeight: `${innerHeight - top - 12}px` });
      menu.style.transformOrigin = `${right ? 0 : width}px ${spot.y - top}px`;
      return;
    }
    if (spot === 'beside') {
      // Below the picture, or above it when there's more room there.
      const under = innerHeight - rect.bottom - 24;
      const over = rect.top - 24;
      top = height <= under || under >= over ? rect.bottom + 12 : Math.max(12, rect.top - 12 - height);
      top = Math.min(top, Math.max(12, innerHeight - 12 - height));
      const up = top < rect.top;
      const x = clamp(rect.left + rect.width / 2 - width / 2, 12, innerWidth - width - 12);
      Object.assign(menu.style, { left: `${x}px`, top: `${top}px`, maxHeight: `${innerHeight - top - 12}px` });
      menu.style.transformOrigin = `${rect.left + rect.width / 2 - x}px ${up ? height : 0}px`;
      return;
    }
    Object.assign(menu.style, { left: `${left}px`, top: `${top}px`, maxHeight: `${innerHeight - top - 16}px` });
    menu.style.transformOrigin = `${rect.left + rect.width / 2 - left}px ${below ? 20 : height - 20}px`;
  }
  function close(focus = false) {
    if (signal.aborted) return;
    away.abort();
    // What was picked may have opened another menu already, such as a question.
    if (open?.element === menu) open = null;
    anchor.setAttribute('aria-expanded', 'false');
    menu.classList.remove('flk-shown');
    menu.inert = true;
    setTimeout(() => menu.remove(), 240);
    if (focus) anchor.focus();
    closed?.();
  }
  draw();
  document.body.append(menu);
  place();
  requestAnimationFrame(() => menu.classList.add('flk-shown'));
  anchor.setAttribute('aria-expanded', 'true');
  open = { anchor, element: menu, close, draw };

  // A tap outside only closes the menu. It shouldn't also open the picture that happens to be there.
  addEventListener(
    'pointerdown',
    (event) => {
      if (menu.contains(event.target as Node)) return;
      event.preventDefault();
      event.stopPropagation();
      const eat = (click: Event) => {
        click.preventDefault();
        click.stopPropagation();
      };
      addEventListener('click', eat, { capture: true, once: true });
      setTimeout(() => removeEventListener('click', eat, { capture: true }), 500);
      close();
    },
    { capture: true, signal },
  );
  addEventListener('resize', () => close(), { signal });
  menu.addEventListener('keydown', (event) => {
    const all = [...menu.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')];
    const at = all.indexOf(document.activeElement as HTMLButtonElement);
    const to = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: all.length - 1 }[event.key];
    if (to !== undefined) all[(to + all.length) % all.length]?.focus();
    else if (event.key === 'Escape' || event.key === 'Tab') close(true);
    else return;
    event.preventDefault();
    event.stopPropagation();
  });
  if (anchor.matches(':focus-visible')) menu.querySelector('button')?.focus();
}

export const closeMenu = () => open?.close();
/** Draw an open menu again, when something it shows has changed by itself. */
export const redrawMenu = () => open?.draw();

/**
 * Ask before doing something that can't be taken back lightly. The question comes out of the button that was pressed.
 * Tapping anywhere else, or Escape, means no.
 */
export function confirmFrom(
  anchor: HTMLElement,
  {
    message,
    action,
    cancel = 'Cancel',
    look,
    spot = 'over',
  }: { message: string; action: string; cancel?: string; look: string; spot?: Parameters<typeof openMenu>[5] },
): Promise<boolean> {
  // It may be asked from the menu of the same thing, and opening a menu twice would close it.
  closeMenu();
  return new Promise((answer) => {
    let yes = false;
    openMenu(
      anchor,
      message,
      look,
      () => [
        {
          note: message,
          many: false,
          choices: [
            {
              label: action,
              danger: true,
              closes: true,
              pick: () => {
                yes = true;
              },
            },
            { label: cancel, closes: true, pick: () => {} },
          ],
        },
      ],
      () => answer(yes),
      spot,
    );
  });
}

/** How far a finger that is already down has to move before it points at things, so opening a menu under it picks nothing. */
const SLIDE = 10;

/**
 * Point at a choice with a finger that is already down, like after holding something to open the menu. Returns whether
 * it's on one.
 */
export function aimMenu(x: number, y: number, play: () => unknown = tick): boolean {
  if (!open) return false;
  open.from ??= { x, y };
  if (!open.slid && Math.hypot(x - open.from.x, y - open.from.y) < SLIDE) return false;
  open.slid = true;
  const under = document.elementFromPoint(x, y)?.closest<HTMLButtonElement>('.flk-menu-item:not(:disabled)');
  const item = under && open.element.contains(under) ? under : null;
  const before = open.element.querySelector('.flk-aimed');
  if (item === before) return Boolean(item);
  before?.classList.remove('flk-aimed');
  item?.classList.add('flk-aimed');
  if (item) play();
  return Boolean(item);
}
/** Lifting the finger is also a click on whatever is under it by then, which may be a choice nobody pointed at. */
function ignoreLift() {
  const done = new AbortController();
  const { signal } = done;
  addEventListener(
    'click',
    (event) => {
      if (!event.isTrusted) return;
      event.preventDefault();
      event.stopPropagation();
    },
    { capture: true, signal },
  );
  addEventListener('pointerdown', () => done.abort(), { capture: true, signal });
  setTimeout(() => done.abort(), 350);
}
/** Whether the finger points at a choice now. */
export const aiming = () => Boolean(open?.slid && open.element.querySelector('.flk-aimed'));
/**
 * The finger lets go: pick what it points at. If it slid somewhere that isn't a choice, the menu closes. If it never
 * moved, the menu stays, to tap a choice instead.
 */
export function pickAimed(): boolean {
  if (!open) return false;
  ignoreLift();
  if (!open.slid) return false;
  const item = open.element.querySelector<HTMLElement>('.flk-aimed');
  // The next finger starts over, in a menu that stays open.
  open.slid = false;
  open.from = undefined;
  if (!item) {
    open.close();
    return false;
  }
  item.classList.remove('flk-aimed');
  item.click();
  return true;
}

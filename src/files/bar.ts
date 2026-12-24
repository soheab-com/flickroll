import { icons, make } from '../dom.js';
import { type MenuSection, openMenu } from '../menu.js';
import type { Look } from '../types.js';

const more = (path: string) =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${path}</svg>`;
export const signs = {
  copy: more(
    '<rect x="8.5" y="8.5" width="11" height="11" rx="2.5"/><path d="M15.500 5.500a2 2 0 0 0-2-1.500h-7A2.500 2.500 0 0 0 4 6.500v7a2 2 0 0 0 1.500 2"/>',
  ),
  wrap: more('<path d="M4 6h16M4 12h13a3 3 0 0 1 0 6h-4m2-2-2 2 2 2M4 18h5"/>'),
  larger: more('<path d="m3.500 18 5-12 5 12M5.300 14h6.400M18.500 8v6m-3-3h6"/>'),
  smaller: more('<path d="m3.500 18 5-12 5 12M5.300 14h6.400M15.500 11h6"/>'),
  numbers: more(
    '<path d="M10 6h10M10 12h10M10 18h10M4.500 5l1-.500V8M4 11.500c1.500-1 2.500.500 1.500 1.500L4 14.500h2"/>',
  ),
  braces: more(
    '<path d="M8.500 4c-3 0-1.500 5-1.500 6s-1 2-2.500 2C6 12 7 13 7 14s-1.500 6 1.500 6M15.500 4c3 0 1.500 5 1.500 6s1 2 2.500 2C18 12 17 13 17 14s1.500 6-1.500 6"/>',
  ),
  table: more('<rect x="3.500" y="5" width="17" height="14" rx="2.500"/><path d="M3.500 10h17M9.500 5v14"/>'),
};

export interface FindResult {
  total: number;
  /** Which one is current, from 1. */
  at: number;
}

/** The controls of a document: what it is, finding something in it, and a menu. */
export function createBar(options: {
  look: Look;
  find: (text: string, step: number) => FindResult | Promise<FindResult>;
  copy?: () => string | null;
  menu: () => MenuSection[];
}) {
  const element = make('div', 'sbx-reader');
  const about = make('span', 'sbx-reader-about');
  about.setAttribute('role', 'status');
  const button = (icon: string, label: string, act: () => void) => {
    const made = make('button', 'sbx-button', icon);
    made.type = 'button';
    made.setAttribute('aria-label', label);
    made.addEventListener('click', act);
    return made;
  };
  const field = make('div', 'sbx-reader-find');
  const input = make('input');
  Object.assign(input, { type: 'search', placeholder: 'Find in this file', autocomplete: 'off', spellcheck: false });
  input.setAttribute('aria-label', 'Find in this file');
  const count = make('span', 'sbx-reader-count');
  count.setAttribute('role', 'status');
  let asked = 0;
  async function find(step: number) {
    const mine = ++asked;
    const { total, at } = await options.find(input.value, step);
    if (mine === asked) count.textContent = input.value ? (total ? `${at} of ${total}` : 'None') : '';
  }
  const show = (on: boolean) => {
    element.classList.toggle('sbx-finding', on);
    if (on) {
      input.focus();
      input.select();
    } else {
      input.value = '';
      void find(0);
    }
  };
  field.append(
    input,
    count,
    button(icons.back, 'Previous', () => void find(-1)),
    button(icons.next, 'Next', () => void find(1)),
    button(icons.clear, 'Stop finding', () => show(false)),
  );
  input.addEventListener('input', () => void find(0));
  input.addEventListener('keydown', (event) => {
    event.stopPropagation();
    if (event.key === 'Enter') void find(event.shiftKey ? -1 : 1);
    else if (event.key === 'Escape') show(false);
    else return;
    event.preventDefault();
  });
  const row = make('div', 'sbx-reader-row');
  row.append(
    about,
    button(icons.search, 'Find', () => show(true)),
  );
  const { copy } = options;
  if (copy) {
    const copier = button(signs.copy, 'Copy everything', async () => {
      const text = copy();
      if (text === null) return;
      try {
        await navigator.clipboard.writeText(text);
        copier.innerHTML = icons.check;
      } catch {
        copier.innerHTML = icons.clear;
      }
      setTimeout(() => {
        copier.innerHTML = signs.copy;
      }, 1200);
    });
    row.append(copier);
  }
  const extra = button(icons.more, 'More', () => openMenu(extra, 'More', options.look, options.menu));
  row.append(extra);
  element.append(row, field);
  return {
    element,
    find: () => show(true),
    say(text: string) {
      about.textContent = text;
    },
  };
}

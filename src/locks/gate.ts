import { icons, make } from '../dom.js';
import { listenForTaps } from '../haptics.js';
import type { Look } from '../types.js';

export interface GateWay {
  label: string;
  /** An `<svg>` as text. */
  icon?: string;
  /** Where it goes, such as a page to log in. */
  href?: string;
  onClick?: () => void;
}
export interface GateOptions {
  /** `This album is locked`. */
  title: string;
  text?: string;
  look?: Look;
  /** An `<svg>` as text. Defaults to a lock. */
  icon?: string;
  /**
   * Shows a field for the password. Ask your server, and return true when it's right or what to say when it isn't. When
   * it's right, take the gate away or show what comes next.
   */
  onPassword?: (password: string) => Promise<true | string>;
  /** Other ways in, such as logging in. */
  ways?: readonly GateWay[];
}
export interface Gate {
  readonly element: HTMLElement;
  destroy(): void;
}

/** What someone sees who isn't let in yet. */
export function mountGate(host: HTMLElement, options: GateOptions): Gate {
  listenForTaps();
  const element = make('div', 'flk-gate', options.icon ?? icons.lock);
  element.dataset.look = options.look ?? 'glass';
  element.append(Object.assign(make('h1'), { textContent: options.title }));
  if (options.text) element.append(Object.assign(make('p'), { textContent: options.text }));
  const { onPassword } = options;
  if (onPassword) {
    const form = make('form', 'flk-gate-form');
    const input = make('input', 'flk-lock-field');
    Object.assign(input, {
      type: 'password',
      placeholder: 'Password',
      autocomplete: 'current-password',
      required: true,
    });
    input.setAttribute('aria-label', 'Password');
    const button = Object.assign(make('button', 'flk-lock-main'), { textContent: 'Open' });
    const error = make('p', 'flk-lock-error');
    error.setAttribute('role', 'alert');
    form.append(input, button);
    form.onsubmit = async (event) => {
      event.preventDefault();
      button.disabled = true;
      error.textContent = '';
      let answer: true | string;
      try {
        answer = await onPassword(input.value);
      } catch {
        answer = 'That didn’t work. Try again.';
      }
      button.disabled = false;
      if (answer === true) return;
      error.textContent = answer;
      input.select();
    };
    element.append(form, error);
  }
  for (const { label, icon = '', href, onClick } of options.ways ?? []) {
    const way = href === undefined ? make('button', 'flk-gate-way', icon) : make('a', 'flk-gate-way', icon);
    if (way instanceof HTMLAnchorElement) way.href = href!;
    else way.type = 'button';
    way.append(label);
    if (onClick) way.addEventListener('click', onClick);
    element.append(way);
  }
  host.append(element);
  return { element, destroy: () => element.remove() };
}

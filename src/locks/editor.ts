import { icons, make } from '../dom.js';
import { listenForTaps, tick } from '../haptics.js';
import type { Look } from '../types.js';
import {
  type Lock,
  type LockChoice,
  type LockField,
  type LockKind,
  type LockRule,
  lockName,
  type SavedLock,
} from './kinds.js';

export interface LockEditorOptions {
  /** What can be asked for, in this order. */
  kinds: readonly LockKind[];
  /** The lock it has now. Give `{ saved }` when that is a saved one. */
  value?: LockChoice;
  /** Locks with a name to choose from instead. */
  saved?: readonly SavedLock[];
  look?: Look;
  /** Called after every change, with the choice in words. Null: it asks for nothing. */
  onChange?: (choice: LockChoice, name: string | null) => void;
}
export interface LockEditor {
  readonly element: HTMLElement;
  readonly value: LockChoice;
  /** The choice in words. */
  readonly name: string | null;
  /** Whether it can be saved. If not, it says what is missing where that is. */
  check(): boolean;
  destroy(): void;
}

interface Part {
  kind: LockKind;
  on: boolean;
  kept: boolean;
  values: Record<string, string>;
  lists: Record<string, string[]>;
  more: HTMLElement | null;
  /** Shows what is wrong. */
  complain: (text: string) => void;
}
let sequence = 0;

/** The form for what a lock asks for. Put it in a sheet or a page of your own, with your own Save button. */
export function mountLockEditor(host: HTMLElement, options: LockEditorOptions): LockEditor {
  listenForTaps();
  const { kinds, saved = [] } = options;
  const group = ++sequence;
  const element = make('div', 'flk-lock');
  element.dataset.look = options.look ?? 'glass';
  const start = options.value ?? null;
  let chosen = start && 'saved' in start ? start.saved : null;
  const own: Lock | null = start && 'rules' in start ? start : null;
  let all = Boolean(own?.all);

  const parts: Part[] = kinds.map((kind) => {
    const rule = own?.rules.find((other) => other.kind === kind.id);
    const given = (field: LockField) => rule?.values?.[field.name];
    const fields = kind.fields ?? [];
    return {
      kind,
      on: Boolean(rule),
      kept: Boolean(rule?.kept),
      values: Object.fromEntries(
        fields.map((field) => [field.name, field.type === 'list' ? '' : String(given(field) ?? '')]),
      ),
      lists: Object.fromEntries(
        fields
          .filter(({ type }) => type === 'list')
          .map((field) => [field.name, [...((given(field) ?? []) as string[])]]),
      ),
      more: null,
      complain: () => {},
    };
  });

  const value = (): LockChoice => {
    if (chosen !== null) return { saved: chosen };
    const rules = parts.filter(({ on }) => on).map(toRule);
    return rules.length ? { rules, all: all && rules.length > 1 } : null;
  };
  function toRule({ kind, values, lists, kept }: Part): LockRule {
    const filled = Object.entries(values).filter(([name, text]) => text.trim() && !(name in lists));
    const secret = kind.fields?.some(({ name, type }) => type === 'password' && values[name]);
    return {
      kind: kind.id,
      ...((filled.length || Object.keys(lists).length) && {
        values: { ...Object.fromEntries(filled.map(([name, text]) => [name, text.trim()])), ...lists },
      }),
      ...(kept && !secret && { kept: true }),
    };
  }
  const name = () => {
    const now = value();
    if (now && 'saved' in now) return saved.find(({ id }) => id === now.saved)?.name ?? null;
    return lockName(now, kinds);
  };

  /** Folds a part in or out. */
  const fold = (part: HTMLElement, open: boolean) => {
    part.classList.toggle('flk-folded', !open);
    part.inert = !open;
  };
  function changed() {
    for (const chip of chips) chip.setAttribute('aria-pressed', String((chip.dataset.id ?? null) === chosen));
    fold(rules, chosen === null);
    for (const part of parts) if (part.more) fold(part.more, part.on);
    for (const [question, box] of helps)
      fold(
        box,
        parts.some(({ on, kind }) => on && kind.help?.question === question),
      );
    fold(combine, parts.filter(({ on }) => on).length > 1);
    for (const button of combine.querySelectorAll('button'))
      button.setAttribute('aria-pressed', String((button.dataset.all === 'yes') === all));
    options.onChange?.(value(), name());
  }

  // Saved locks --------------------------------------------------------------------------------------------------------
  const chips: HTMLButtonElement[] = [];
  if (saved.length) {
    const row = make('div', 'flk-lock-chips');
    row.setAttribute('role', 'group');
    row.setAttribute('aria-label', 'Saved locks');
    for (const lock of [null, ...saved]) {
      const chip = make('button', 'flk-lock-chip');
      chip.type = 'button';
      chip.textContent = lock?.name ?? 'Its own rules';
      if (lock) chip.dataset.id = lock.id;
      chip.onclick = () => {
        chosen = lock?.id ?? null;
        tick();
        changed();
      };
      chips.push(chip);
      row.append(chip);
    }
    element.append(Object.assign(make('h3'), { textContent: 'Use a saved lock' }), row);
  }

  // Its own rules ------------------------------------------------------------------------------------------------------
  const foldable = (className = '') => {
    const outer = make('div', `flk-fold ${className}`);
    const inner = make('div');
    outer.append(inner);
    return { outer, inner };
  };
  const { outer: rules, inner: body } = foldable();
  const list = make('div', 'flk-lock-list');
  body.append(Object.assign(make('h3'), { textContent: 'Ask for' }), list);

  function fieldOf(part: Part, field: LockField): HTMLElement {
    const input = make('input', 'flk-lock-field');
    Object.assign(input, {
      type: field.type === 'password' ? 'password' : 'text',
      value: part.values[field.name] ?? '',
      placeholder:
        part.kept && field.type === 'password' ? 'Empty keeps the current one' : (field.placeholder ?? field.label),
      autocomplete: field.type === 'password' ? 'new-password' : 'off',
      spellcheck: false,
    });
    if (field.numeric) input.inputMode = 'numeric';
    input.setAttribute('aria-label', field.label);
    input.oninput = () => {
      part.values[field.name] = input.value;
      part.complain('');
      changed();
    };
    if (field.type !== 'list') return input;

    const box = make('div', 'flk-lock-many');
    const tags = make('div', 'flk-lock-tags');
    const form = make('form', 'flk-lock-add');
    const add = Object.assign(make('button', 'flk-lock-small'), { textContent: 'Add' });
    input.enterKeyHint = 'done';
    form.append(input, add);
    box.append(tags, form);
    const draw = () =>
      tags.replaceChildren(
        ...part.lists[field.name]!.map((entry) => {
          const tag = make('span', 'flk-lock-tag');
          const remove = make('button', '', icons.close);
          remove.type = 'button';
          remove.setAttribute('aria-label', `Remove ${entry}`);
          remove.onclick = () => {
            part.lists[field.name] = part.lists[field.name]!.filter((other) => other !== entry);
            draw();
            changed();
          };
          tag.append(entry, remove);
          return tag;
        }),
      );
    form.onsubmit = (event) => {
      event.preventDefault();
      take(part, field);
    };
    adders.set(field, () => {
      input.value = part.values[field.name]!;
      draw();
    });
    draw();
    return box;
  }
  /** Moves what was typed into the list. What isn't right stays in the field. */
  function take(part: Part, field: LockField): boolean {
    const typed = part.values[field.name]!;
    const words = (field.clean?.(typed) ?? typed).split(/[\s,;]+/).filter(Boolean);
    const wrong = words.filter((word) => field.check?.(word));
    const right = words.filter((word) => !wrong.includes(word));
    part.lists[field.name] = [...new Set([...part.lists[field.name]!, ...right])];
    part.values[field.name] = wrong.join(' ');
    adders.get(field)?.();
    part.complain(wrong.length ? field.check!(wrong[0]!)! : '');
    changed();
    return !wrong.length;
  }
  const adders = new Map<LockField, () => void>();
  const helps = new Map<string, HTMLElement>();

  parts.forEach((part, i) => {
    const { kind } = part;
    const row = make('label', 'flk-lock-row', kind.icon);
    const words = make('span', 'flk-lock-words');
    words.append(kind.label);
    if (kind.detail) words.append(Object.assign(make('small'), { textContent: kind.detail }));
    const input = make('input', 'flk-switch');
    Object.assign(input, { type: 'checkbox', checked: part.on });
    // On iPhones this is a real switch, with the tick that belongs to it.
    input.setAttribute('switch', '');
    input.setAttribute('role', 'switch');
    input.setAttribute('aria-label', kind.label);
    input.onchange = () => {
      part.on = input.checked;
      part.complain('');
      changed();
    };
    row.append(words, input);
    list.append(row);
    if (!kind.fields?.length) return;
    const { outer, inner } = foldable('flk-lock-more');
    const error = make('p', 'flk-lock-error');
    error.id = `flk-lock-${group}-${i}`;
    error.setAttribute('role', 'alert');
    part.complain = (text) => {
      error.textContent = text;
    };
    inner.append(...kind.fields.map((field) => fieldOf(part, field)), error);
    part.more = outer;
    list.append(outer);
  });
  for (const { help } of kinds) {
    if (!help || helps.has(help.question)) continue;
    const { outer, inner } = foldable('flk-lock-more');
    const details = make('details', 'flk-lock-help');
    details.append(
      Object.assign(make('summary'), { textContent: help.question }),
      Object.assign(make('p'), { textContent: help.answer }),
    );
    inner.append(details);
    helps.set(help.question, outer);
    list.append(outer);
  }
  const { outer: combine, inner: both } = foldable();
  const seg = make('div', 'flk-lock-seg');
  seg.setAttribute('role', 'group');
  seg.setAttribute('aria-label', 'How these combine');
  for (const [id, label] of [
    ['no', 'Any is enough'],
    ['yes', 'All are needed'],
  ] as const) {
    const button = Object.assign(make('button'), { type: 'button', textContent: label });
    button.dataset.all = id;
    button.onclick = () => {
      all = id === 'yes';
      tick();
      changed();
    };
    seg.append(button);
  }
  both.append(seg);
  body.append(combine);
  element.append(rules);
  host.append(element);

  function check(): boolean {
    for (const part of parts) part.complain('');
    if (chosen !== null) return true;
    for (const part of parts) {
      if (!part.on) continue;
      for (const field of part.kind.fields ?? []) {
        if (field.type === 'list') {
          if (part.values[field.name]!.trim() && !take(part, field)) return false;
          if (part.lists[field.name]!.length || field.optional) continue;
        } else {
          const text = part.values[field.name]!.trim();
          const wrong = text && field.check?.(text);
          if (wrong) {
            part.complain(wrong);
            return false;
          }
          if (text || field.optional || (part.kept && field.type === 'password')) continue;
        }
        part.complain(field.missing ?? `Fill in ${field.label}, or turn this off.`);
        return false;
      }
    }
    return true;
  }
  changed();
  return {
    element,
    get value() {
      return value();
    },
    get name() {
      return name();
    },
    check,
    destroy: () => element.remove(),
  };
}

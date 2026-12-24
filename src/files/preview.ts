import { make } from '../dom.js';
import { type Kind, languageOf, tokens } from './highlight.js';

/** The start of a text file as a small page, for its place in the grid. */
export function filePreview(name: string, start = ''): HTMLElement {
  const element = make('span', 'flk-paper');
  const text = start.slice(0, 900).split('\n').slice(0, 14).join('\n');
  const code = make('span', 'flk-paper-code');
  let at = 0;
  for (const [from, to, kind] of tokens(text, languageOf(name, text)) as Iterable<[number, number, Kind]>) {
    code.append(
      text.slice(at, from),
      Object.assign(make('span', `flk-${kind}`), { textContent: text.slice(from, to) }),
    );
    at = to;
  }
  code.append(text.slice(at));
  element.append(code, Object.assign(make('span', 'flk-paper-name'), { textContent: name }));
  return element;
}

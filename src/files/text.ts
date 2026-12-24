import { make } from '../dom.js';
import { clamp } from '../spring.js';
import type { DocumentView, Look } from '../types.js';
import { createBar, signs } from './bar.js';
import { decode, type Kind, languageName, languageOf, layoutJson, readTable, type Token, tokens } from './highlight.js';
import { pinchable } from './pinch.js';

export interface TextFileOptions {
  url: string;
  /** Its name decides the language, unless you give one. */
  name: string;
  language?: string;
  /** Read at most this much, in bytes. Defaults to 5 MB. */
  limit?: number;
  /** For fetching something that needs headers or cookies. */
  request?: RequestInit;
}

const CHUNK = 200;
/** Colouring a very large file isn't worth the wait. */
const PLAIN = 1_500_000;
/** Lines longer than this are cut on screen. Copying still gives all of it. */
const LONG = 20_000;
const SIZES = [11, 12, 13, 14, 16, 18, 21, 25];
const USUAL = 2;

/** Choices that hold for every file, for as long as the page is open. */
const taste = { size: USUAL, wrap: true, numbers: true };

const supported = () => typeof Highlight !== 'undefined' && 'highlights' in CSS;

/**
 * A text file, with colours where the language is known. The file is fetched as bytes and put on the page as plain
 * text nodes. It is never parsed as HTML and never run.
 */
export function textFile(options: TextFileOptions): (look: Look) => DocumentView {
  return (look) => {
    const element = make('div', 'flk-doc flk-text');
    element.dataset.look = look;
    element.tabIndex = 0;
    element.setAttribute('role', 'document');
    element.setAttribute('aria-label', options.name);
    const page = make('div', 'flk-code');
    page.append(Object.assign(make('p', 'flk-doc-note'), { textContent: 'Opening…' }));
    element.append(page);
    const aborter = new AbortController();

    let original = '';
    let text = '';
    let language = 'txt';
    let encoding = '';
    let cut = false;
    let mode: 'text' | 'laid' | 'table' = 'text';
    let starts: number[] = [];
    let chunks: { element: HTMLElement; drawn: boolean }[] = [];
    let colours: Iterator<Token> | null = null;
    let known: Token[] = [];
    let finished = false;
    let watcher: IntersectionObserver | null = null;

    // Drawing ----------------------------------------------------------------------------------------------------------
    const lineEnd = (line: number) => (line + 1 < starts.length ? starts[line + 1]! - 1 : text.length);

    /** Colour up to a place in the text. Work that is done stays done. */
    function colourTo(offset: number) {
      while (!finished && (known.at(-1)?.[1] ?? 0) < offset) {
        const next = colours?.next();
        if (!next || next.done) finished = true;
        else known.push(next.value);
      }
    }
    function firstToken(offset: number) {
      let low = 0;
      let high = known.length;
      while (low < high) {
        const middle = (low + high) >> 1;
        if (known[middle]![1] > offset) high = middle;
        else low = middle + 1;
      }
      return low;
    }
    function draw(index: number) {
      const chunk = chunks[index];
      if (!chunk || chunk.drawn) return;
      chunk.drawn = true;
      const last = Math.min(starts.length, (index + 1) * CHUNK);
      colourTo(lineEnd(last - 1));
      const lines: HTMLElement[] = [];
      let token = firstToken(starts[index * CHUNK]!);
      for (let line = index * CHUNK; line < last; line++) {
        const row = make('div', 'flk-line');
        row.dataset.n = String(line + 1);
        let at = starts[line]!;
        const end = Math.min(lineEnd(line), at + LONG);
        while (token < known.length && known[token]![1] <= at) token++;
        for (let i = token; i < known.length && known[i]![0] < end; i++) {
          const [from, to, kind] = known[i] as [number, number, Kind];
          if (from > at) row.append(text.slice(at, from));
          const part = make('span', `flk-${kind}`);
          part.textContent = text.slice(Math.max(at, from), Math.min(end, to));
          row.append(part);
          at = Math.min(end, to);
        }
        if (at < end) row.append(text.slice(at, end));
        if (end < lineEnd(line)) row.append('…');
        if (!row.firstChild) row.append('\n');
        lines.push(row);
      }
      chunk.element.replaceChildren(...lines);
      chunk.element.style.removeProperty('height');
      mark(index);
    }
    function showTable() {
      const rows = readTable(text, language === 'tsv' ? '\t' : ',');
      const table = make('table');
      rows.forEach((cells, i) => {
        const row = table.insertRow();
        for (const cell of cells) {
          const made = document.createElement(i ? 'td' : 'th');
          made.textContent = cell;
          row.append(made);
        }
      });
      const holder = make('div', 'flk-table');
      holder.append(table);
      page.replaceChildren(holder);
      if (rows.length >= 2000) page.append(note('Only the first 2,000 rows are shown as a table.'));
      bar.say(`${languageName(language)}, ${rows.length.toLocaleString()} rows`);
    }
    const note = (words: string) => Object.assign(make('p', 'flk-doc-note'), { textContent: words });

    function restyle() {
      element.style.setProperty('--flk-size', `${SIZES[taste.size]}px`);
      element.classList.toggle('flk-wrap', taste.wrap);
      element.classList.toggle('flk-numbered', taste.numbers);
      element.style.setProperty('--flk-digits', String(String(starts.length).length));
    }
    function lay() {
      text = mode === 'laid' ? (layoutJson(original) ?? original) : original;
      watcher?.disconnect();
      chunks = [];
      known = [];
      found = [];
      current = -1;
      finished = text.length > PLAIN;
      colours = finished ? null : tokens(text, language);
      starts = [0];
      for (let i = text.indexOf('\n'); i >= 0; i = text.indexOf('\n', i + 1)) starts.push(i + 1);
      // The newline that ends a file isn't another line.
      if (starts.length > 1 && starts.at(-1) === text.length) starts.pop();
      restyle();
      if (mode === 'table') return showTable();
      const parts: HTMLElement[] = [];
      for (let i = 0; i * CHUNK < starts.length; i++) {
        const part = make('div', 'flk-chunk');
        part.dataset.i = String(i);
        part.style.height = `calc(${Math.min(CHUNK, starts.length - i * CHUNK)} * 1.55 * var(--flk-size))`;
        chunks.push({ element: part, drawn: false });
        parts.push(part);
      }
      page.replaceChildren(...parts);
      if (cut) page.append(note(`This file is large, so only the first part is shown. Download it to see all of it.`));
      watcher = new IntersectionObserver(
        (entries) => {
          for (const entry of entries) if (entry.isIntersecting) draw(Number((entry.target as HTMLElement).dataset.i));
        },
        { root: element, rootMargin: '900px 0px' },
      );
      for (const part of parts) watcher.observe(part);
      draw(0);
      const lines = `${starts.length.toLocaleString()} ${starts.length === 1 ? 'line' : 'lines'}`;
      bar.say(
        [languageName(language), cut ? `first ${lines}` : lines, encoding === 'UTF-8' ? '' : encoding]
          .filter(Boolean)
          .join(', '),
      );
    }

    // Finding ----------------------------------------------------------------------------------------------------------
    let found: [number, number][] = [];
    let current = -1;
    let sought = '';
    const place = (offset: number) => {
      let low = 0;
      let high = starts.length;
      while (low + 1 < high) {
        const middle = (low + high) >> 1;
        if (starts[middle]! <= offset) low = middle;
        else high = middle;
      }
      return low;
    };
    /** The part of a drawn line that a piece of the text is in. */
    function range(from: number, to: number): Range | null {
      const line = place(from);
      const row = chunks[Math.floor(line / CHUNK)]?.element.children[line % CHUNK];
      if (!row) return null;
      const made = document.createRange();
      let at = starts[line]!;
      let begun = false;
      const walker = document.createTreeWalker(row, NodeFilter.SHOW_TEXT);
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        const { length } = node as Text;
        if (!begun && from < at + length) {
          made.setStart(node, from - at);
          begun = true;
        }
        if (begun && to <= at + length) {
          made.setEnd(node, to - at);
          return made;
        }
        at += length;
      }
      return null;
    }
    const painted = supported() ? { all: new Highlight(), now: new Highlight() } : null;
    function mark(index: number) {
      if (!painted || !found.length) return;
      const from = starts[index * CHUNK]!;
      const to = (index + 1) * CHUNK < starts.length ? starts[(index + 1) * CHUNK]! : text.length + 1;
      for (const [a, b] of found)
        if (a >= from && a < to) {
          const made = range(a, b);
          if (made) painted.all.add(made);
        }
    }
    function find(words: string, step: number) {
      if (words !== sought) {
        sought = words;
        found = [];
        current = -1;
        painted?.all.clear();
        painted?.now.clear();
        if (words && mode !== 'table') {
          const pattern = new RegExp(words.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'giu');
          for (let match = pattern.exec(text); match && found.length < 10_000; match = pattern.exec(text))
            found.push([match.index, match.index + match[0].length]);
        }
        chunks.forEach((chunk, i) => chunk.drawn && mark(i));
        // Start from what is on screen, not from the top.
        const top = element.getBoundingClientRect().top;
        const seen = chunks.findIndex(({ element: part }) => part.getBoundingClientRect().bottom > top);
        const from = starts[Math.max(0, seen) * CHUNK] ?? 0;
        current = Math.max(
          0,
          found.findIndex(([a]) => a >= from),
        );
      } else if (found.length) current = (current + step + found.length) % found.length;
      const match = found[current];
      if (!match) return { total: 0, at: 0 };
      const line = place(match[0]);
      draw(Math.floor(line / CHUNK));
      const row = chunks[Math.floor(line / CHUNK)]!.element.children[line % CHUNK] as HTMLElement;
      for (const old of page.querySelectorAll('.flk-line-now')) old.classList.remove('flk-line-now');
      row.classList.add('flk-line-now');
      const made = range(...match);
      if (painted && made) {
        painted.now.clear();
        painted.now.add(made);
      }
      (made?.startContainer.parentElement ?? row).scrollIntoView({ block: 'center', inline: 'nearest' });
      return { total: found.length, at: current + 1 };
    }

    // Controls ---------------------------------------------------------------------------------------------------------
    const bar = createBar({
      look,
      find,
      copy: () => text || null,
      menu: () => [
        {
          many: true,
          choices: [
            {
              label: 'Wrap long lines',
              icon: signs.wrap,
              on: taste.wrap,
              pick: () => flip('wrap'),
            },
            {
              label: 'Line numbers',
              icon: signs.numbers,
              on: taste.numbers,
              pick: () => flip('numbers'),
            },
            ...(language === 'json' && !cut
              ? [
                  {
                    label: 'Tidy layout',
                    icon: signs.braces,
                    on: mode === 'laid',
                    pick: () => switchTo('laid'),
                  },
                ]
              : []),
            ...(/^[ct]sv$/.test(language)
              ? [
                  {
                    label: 'As a table',
                    icon: signs.table,
                    on: mode === 'table',
                    pick: () => switchTo('table'),
                  },
                ]
              : []),
          ],
        },
        {
          many: true,
          choices: [
            {
              label: 'Larger text',
              icon: signs.larger,
              disabled: taste.size === SIZES.length - 1,
              pick: () => resize(1),
            },
            {
              label: 'Smaller text',
              icon: signs.smaller,
              disabled: taste.size === 0,
              pick: () => resize(-1),
            },
          ],
        },
      ],
    });
    const flip = (what: 'wrap' | 'numbers') => {
      taste[what] = !taste[what];
      restyle();
    };
    const switchTo = (next: 'laid' | 'table') => {
      mode = mode === next ? 'text' : next;
      lay();
    };
    const resize = (step: number) => {
      taste.size = clamp(taste.size + step, 0, SIZES.length - 1);
      restyle();
    };
    element.addEventListener('keydown', (event) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'f') {
        event.preventDefault();
        bar.find();
      }
    });
    // Two fingers change the size of the letters.
    pinchable(
      element,
      {
        get size() {
          return SIZES[taste.size]! / SIZES[USUAL]!;
        },
        to(size) {
          // Past the middle between two sizes, so it doesn't go back and forth between them.
          const wanted = size * SIZES[USUAL]!;
          const beyond = (step: 1 | -1) => {
            const [now, next] = [SIZES[taste.size]!, SIZES[taste.size + step]];
            return next !== undefined && Math.log(wanted / now) / Math.log(next / now) > 0.6;
          };
          while (beyond(1)) resize(1);
          while (beyond(-1)) resize(-1);
        },
      },
      (scale, at) => view.squeeze?.(scale, at),
      aborter.signal,
    );

    // Reading ----------------------------------------------------------------------------------------------------------
    async function load() {
      const limit = options.limit ?? 5 * 1024 ** 2;
      const response = await fetch(options.url, { ...options.request, signal: aborter.signal });
      if (!response.ok || !response.body) throw new Error(String(response.status));
      const reader = response.body.getReader();
      const parts: Uint8Array[] = [];
      let size = 0;
      for (let part = await reader.read(); !part.done; part = await reader.read()) {
        parts.push(part.value);
        size += part.value.length;
        if (size > limit) {
          cut = true;
          void reader.cancel();
          break;
        }
      }
      const bytes = new Uint8Array(Math.min(size, limit));
      let at = 0;
      for (const part of parts) {
        bytes.set(part.subarray(0, bytes.length - at), at);
        at += part.length;
        if (at >= bytes.length) break;
      }
      const read = decode(bytes);
      if (!read) {
        page.replaceChildren(
          note("This isn't a text file, so there is nothing to read here. You can still download it."),
        );
        bar.say('Not text');
        return;
      }
      original = read.text.replace(/\r\n?/g, '\n').replace(/^\uFEFF/, '');
      encoding = read.encoding;
      language = options.language ?? languageOf(options.name, original.slice(0, 200));
      lay();
    }
    let asked = false;
    const start = () => {
      if (asked) return;
      asked = true;
      load().catch((error) => {
        if (aborter.signal.aborted) return;
        page.replaceChildren(
          note(`The file couldn't be opened (${error instanceof Error ? error.message : 'unknown'}). Try again later.`),
        );
        asked = false;
      });
    };
    restyle();
    const view: DocumentView = {
      element,
      controls: bar.element,
      show() {
        start();
        if (!painted) return;
        CSS.highlights.set('flk-found', painted.all);
        CSS.highlights.set('flk-found-now', painted.now);
      },
      destroy() {
        aborter.abort();
        watcher?.disconnect();
        if (painted && CSS.highlights.get('flk-found') === painted.all) {
          CSS.highlights.delete('flk-found');
          CSS.highlights.delete('flk-found-now');
        }
      },
    };
    return view;
  };
}

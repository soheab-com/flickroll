import type * as PdfJs from 'pdfjs-dist';
import { make } from '../dom.js';
import { clamp } from '../spring.js';
import type { DocumentView, Look } from '../types.js';
import { createBar, signs } from './bar.js';

export interface PdfFileOptions {
  url: string;
  name: string;
  /** Mozilla's PDF reader, loaded when the first PDF is opened: `() => import('pdfjs-dist')`. */
  load: () => Promise<typeof PdfJs>;
  /** Where its worker is: `pdfjs-dist/build/pdf.worker.min.mjs`. */
  worker: string;
  /** For a file that needs cookies. */
  withCredentials?: boolean;
}

const MOST_PIXELS = 16_000_000;

/**
 * A PDF, drawn page by page as pictures with selectable text on top. Scripts, forms, links and attachments inside the
 * file are never loaded, so none of them can do anything.
 */
export function pdfFile(options: PdfFileOptions): (look: Look) => DocumentView {
  return (look) => {
    const element = make('div', 'sbx-doc sbx-pdf');
    element.dataset.look = look;
    element.tabIndex = 0;
    element.setAttribute('role', 'document');
    element.setAttribute('aria-label', options.name);
    const paper = make('div', 'sbx-pages');
    const note = (words: string) => Object.assign(make('p', 'sbx-doc-note'), { textContent: words });
    paper.append(note('Opening…'));
    element.append(paper);

    interface Page {
      number: number;
      element: HTMLElement;
      size: { width: number; height: number };
      drawn: number;
      task: PdfJs.RenderTask | null;
      layer: HTMLElement | null;
      strings: string[] | null;
    }
    let pdfjs: typeof PdfJs | null = null;
    let file: PdfJs.PDFDocumentProxy | null = null;
    let loading: PdfJs.PDFDocumentLoadingTask | null = null;
    let pages: Page[] = [];
    let zoom = 1;
    let gone = false;
    let watcher: IntersectionObserver | null = null;

    const room = () => element.clientWidth - 20;
    const scaleOf = (page: Page) => (room() / page.size.width) * zoom;

    async function draw(page: Page) {
      const scale = scaleOf(page);
      if (!file || !pdfjs || page.drawn === scale) return;
      page.drawn = scale;
      page.task?.cancel();
      const source = await file.getPage(page.number);
      if (gone || page.drawn !== scale) return;
      const viewport = source.getViewport({ scale });
      const sharp = Math.min(devicePixelRatio || 1, Math.sqrt(MOST_PIXELS / (viewport.width * viewport.height)));
      const canvas = make('canvas');
      canvas.width = Math.floor(viewport.width * sharp);
      canvas.height = Math.floor(viewport.height * sharp);
      page.task = source.render({
        canvas,
        viewport,
        transform: sharp === 1 ? undefined : [sharp, 0, 0, sharp, 0, 0],
        // Notes and form fields are drawn as they look. They don't become real links or fields.
        annotationMode: pdfjs.AnnotationMode.ENABLE,
      } as Parameters<typeof source.render>[0]);
      try {
        await page.task.promise;
      } catch {
        return; // Another size was asked for in the meantime.
      }
      const layer = make('div', 'sbx-pdf-text');
      layer.style.setProperty('--total-scale-factor', String(scale));
      layer.style.setProperty('--scale-factor', String(scale));
      page.element.replaceChildren(canvas, layer);
      page.layer = layer;
      await new pdfjs.TextLayer({ textContentSource: source.streamTextContent(), container: layer, viewport }).render();
      mark();
    }
    /** Pages that are far away give their memory back. */
    function clear(page: Page) {
      page.task?.cancel();
      page.task = null;
      page.drawn = 0;
      page.layer = null;
      page.element.replaceChildren();
    }
    function measure() {
      for (const page of pages) {
        const scale = scaleOf(page);
        page.element.style.width = `${page.size.width * scale}px`;
        page.element.style.height = `${page.size.height * scale}px`;
        if (page.drawn) void draw(page);
      }
    }
    function resize(next: number) {
      const to = clamp(next, 0.5, 5);
      if (to === zoom) return;
      const middle = (element.scrollTop + element.clientHeight / 2) / paper.offsetHeight;
      const across = (element.scrollLeft + element.clientWidth / 2) / Math.max(1, element.scrollWidth);
      zoom = to;
      measure();
      element.scrollTop = middle * paper.offsetHeight - element.clientHeight / 2;
      element.scrollLeft = across * element.scrollWidth - element.clientWidth / 2;
    }
    function say() {
      const top = element.getBoundingClientRect().top + element.clientHeight / 2;
      const at = pages.find((page) => page.element.getBoundingClientRect().bottom > top) ?? pages.at(-1);
      if (at) bar.say(`Page ${at.number} of ${pages.length}`);
    }

    // Finding ----------------------------------------------------------------------------------------------------------
    let sought = '';
    let found: { page: Page; index: number }[] = [];
    let current = -1;
    const painted =
      typeof Highlight !== 'undefined' && 'highlights' in CSS ? { all: new Highlight(), now: new Highlight() } : null;
    async function read(page: Page) {
      if (!page.strings) {
        const content = await (await file!.getPage(page.number)).getTextContent();
        page.strings = content.items.flatMap((item) => ('str' in item ? [item.str] : []));
      }
      return page.strings;
    }
    const pattern = () => new RegExp(sought.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'giu');
    function mark() {
      if (!painted) return;
      painted.all.clear();
      painted.now.clear();
      if (!sought) return;
      for (const page of pages) {
        if (!page.layer) continue;
        let n = 0;
        const walker = document.createTreeWalker(page.layer, NodeFilter.SHOW_TEXT);
        for (let node = walker.nextNode(); node; node = walker.nextNode())
          for (const match of (node as Text).data.matchAll(pattern())) {
            const range = document.createRange();
            range.setStart(node, match.index);
            range.setEnd(node, match.index + match[0].length);
            const now = found[current]?.page === page && found[current]?.index === n++;
            painted[now ? 'now' : 'all'].add(range);
            if (now) range.startContainer.parentElement?.scrollIntoView({ block: 'center', inline: 'nearest' });
          }
      }
    }
    async function find(words: string, step: number) {
      if (words !== sought) {
        sought = words;
        found = [];
        current = 0;
        if (words && file)
          for (const page of pages) {
            const strings = await read(page);
            if (sought !== words) return { total: 0, at: 0 };
            let index = 0;
            for (const string of strings)
              for (const _ of string.matchAll(pattern())) found.push({ page, index: index++ });
          }
      } else if (found.length) current = (current + step + found.length) % found.length;
      const match = found[current];
      if (match && !match.page.layer) match.page.element.scrollIntoView({ block: 'center' });
      mark();
      return { total: found.length, at: match ? current + 1 : 0 };
    }

    const bar = createBar({
      look,
      find,
      menu: () => [
        {
          many: true,
          choices: [
            { label: 'Zoom in', icon: signs.larger, on: false, disabled: zoom >= 5, pick: () => resize(zoom * 1.25) },
            {
              label: 'Zoom out',
              icon: signs.smaller,
              on: false,
              disabled: zoom <= 0.5,
              pick: () => resize(zoom / 1.25),
            },
            { label: 'Fit the width', on: zoom === 1, pick: () => resize(1) },
          ],
        },
      ],
    });

    async function open() {
      pdfjs = await options.load();
      if (gone) return;
      pdfjs.GlobalWorkerOptions.workerSrc = options.worker;
      loading = pdfjs.getDocument({
        url: options.url,
        withCredentials: options.withCredentials ?? false,
        // Nothing in the file may become code, and only its own fonts and pictures are used.
        isEvalSupported: false,
        enableXfa: false,
        useSystemFonts: true,
      } as Parameters<typeof pdfjs.getDocument>[0]);
      loading.onPassword = () => {
        paper.replaceChildren(note('This PDF has a password of its own. Download it to open it.'));
        void loading?.destroy();
      };
      file = await loading.promise;
      if (gone) return;
      // The first page tells how big the others probably are. Each is corrected when it's drawn.
      const first = (await file.getPage(1)).getViewport({ scale: 1 });
      pages = Array.from({ length: file.numPages }, (_, i) => ({
        number: i + 1,
        element: make('div', 'sbx-page'),
        size: { width: first.width, height: first.height },
        drawn: 0,
        task: null,
        layer: null,
        strings: null,
      }));
      paper.replaceChildren(...pages.map((page) => page.element));
      measure();
      watcher = new IntersectionObserver(
        async (entries) => {
          for (const { target, isIntersecting } of entries) {
            const page = pages.find((one) => one.element === target)!;
            if (!isIntersecting) clear(page);
            else {
              const { width, height } = (await file!.getPage(page.number)).getViewport({ scale: 1 });
              if (gone) return;
              page.size = { width, height };
              page.element.style.width = `${width * scaleOf(page)}px`;
              page.element.style.height = `${height * scaleOf(page)}px`;
              void draw(page);
            }
          }
        },
        { root: element, rootMargin: '700px 0px' },
      );
      for (const page of pages) watcher.observe(page.element);
      say();
    }

    element.addEventListener('scroll', say, { passive: true });
    element.addEventListener('keydown', (event) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'f') {
        event.preventDefault();
        bar.find();
      }
    });
    // While two fingers are down the pages only stretch. They're drawn sharp again when the fingers lift.
    let spread = 0;
    let pinch = 1;
    const apart = ({ touches: [a, b] }: TouchEvent) => Math.hypot(a!.clientX - b!.clientX, a!.clientY - b!.clientY);
    element.addEventListener(
      'touchstart',
      (event) => {
        if (event.touches.length !== 2) return;
        spread = apart(event);
        const [a, b] = [event.touches[0]!, event.touches[1]!];
        const frame = paper.getBoundingClientRect();
        paper.style.transformOrigin = `${(a.clientX + b.clientX) / 2 - frame.left}px ${(a.clientY + b.clientY) / 2 - frame.top}px`;
      },
      { passive: true },
    );
    element.addEventListener(
      'touchmove',
      (event) => {
        if (event.touches.length !== 2 || !spread) return;
        event.preventDefault();
        pinch = clamp(apart(event) / spread, 0.5 / zoom, 5 / zoom);
        paper.style.transform = `scale(${pinch})`;
      },
      { passive: false },
    );
    element.addEventListener(
      'touchend',
      (event) => {
        if (!spread || event.touches.length > 1) return;
        spread = 0;
        paper.style.transform = '';
        resize(zoom * pinch);
        pinch = 1;
      },
      { passive: true },
    );
    element.addEventListener(
      'wheel',
      (event) => {
        if (!event.ctrlKey) return;
        event.preventDefault();
        resize(zoom * Math.exp(-event.deltaY / 260));
      },
      { passive: false },
    );
    const sized = new ResizeObserver(() => pages.length && measure());
    sized.observe(element);

    let asked = false;
    return {
      element,
      controls: bar.element,
      show() {
        if (painted) {
          CSS.highlights.set('sbx-found', painted.all);
          CSS.highlights.set('sbx-found-now', painted.now);
        }
        if (asked) return;
        asked = true;
        open().catch(() => {
          if (!gone)
            paper.replaceChildren(note("This PDF couldn't be opened. It may be damaged. You can still download it."));
        });
      },
      destroy() {
        gone = true;
        watcher?.disconnect();
        sized.disconnect();
        for (const page of pages) page.task?.cancel();
        void loading?.destroy();
        if (painted && CSS.highlights.get('sbx-found') === painted.all) {
          CSS.highlights.delete('sbx-found');
          CSS.highlights.delete('sbx-found-now');
        }
      },
    };
  };
}

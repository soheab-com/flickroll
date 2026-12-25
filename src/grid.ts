import { dateMarks, nameOf } from './dates.js';
import { icons, make, scrollerOf } from './dom.js';
import { listenForTaps, pressTicks, tick } from './haptics.js';
import { between, type Layout, nearest, neighbour, rows, squares } from './layout.js';
import { aiming, aimMenu, openMenu, pickAimed } from './menu.js';
import { clamp, createSprings, mix, reducedMotion, rubberBand, type SpringOptions, springEasing } from './spring.js';
import { toss } from './toss.js';
import type { GridOptions, Photo, Shape } from './types.js';

const HOLD_MS = 420;
const SLOP = 8;
/** How far a picture has to have grown towards filling the grid before letting go opens it. */
const ENOUGH = 0.4;

const defaultSteps = {
  square: (width: number) => (width < 560 ? [2, 3, 5, 8] : width < 1000 ? [3, 4, 6, 9] : [4, 6, 9, 14]),
  whole: (width: number) => (width < 560 ? [250, 150, 84] : [420, 290, 170, 96]),
};

/** One arrangement of the pictures. While pinching there are two, blending into each other. */
interface Layer {
  readonly element: HTMLElement;
  readonly tiles: Map<number, HTMLElement>;
  readonly layout: Layout;
  /** Labels where a new day, week, month or year begins. */
  readonly marks: ReadonlyMap<number, string>;
  readonly labels: Map<number, HTMLElement>;
}

export interface Grid<T extends Photo> {
  readonly element: HTMLElement;
  readonly items: readonly T[];
  readonly selecting: boolean;
  readonly selected: T[];
  readonly shape: Shape;
  /** The zoom step it's at, to give back as `step` another time. */
  readonly step: number;
  /** The picture at the top of the screen and how far it has scrolled past. Null above the grid. */
  readonly place: { id: string; past: number } | null;
  /** Go to a place without movement. */
  scrollTo(id: string, past?: number): void;
  /** One step closer (-1) or further away (1). */
  zoom(direction: -1 | 1): void;
  setShape(shape: Shape): void;
  setItems(items: readonly T[]): void;
  setLook(options: Pick<GridOptions<T>, 'look' | 'gap' | 'spring'>): void;
  select(on: boolean): void;
  setSelected(ids: Iterable<string>): void;
  /** Where a picture is on screen, or null when it's out of view. */
  rectOf(index: number): DOMRect | null;
  /** Leave a hole where a picture was, while the viewer shows it. */
  hide(index: number | null): void;
  /** Draw items again after something about them changed, such as their badge. */
  redraw(ids: Iterable<string>): void;
  /** Throw pictures into a button, such as the bin. Give the grid its new items when this is done. */
  toss(ids: Iterable<string>, into: HTMLElement): Promise<void>;
  /** Scroll just enough to have a picture in view. */
  reveal(index: number): void;
  focus(index: number): void;
  destroy(): void;
}

export function mountGrid<T extends Photo>(host: HTMLElement, options: GridOptions<T>): Grid<T> {
  listenForTaps();
  const root = make('div', 'flk-grid');
  root.setAttribute('role', 'group');
  root.setAttribute('aria-label', options.label ?? 'Pictures');
  host.append(root);
  const scroller = scrollerOf(root);
  const away = new AbortController();
  const { signal } = away;
  const press = pressTicks(root, signal);

  let items = options.items;
  let shape: Shape = options.shape ?? 'square';
  let look = options.look ?? 'glass';
  let gap = options.gap;
  let spring: SpringOptions = options.spring ?? {};
  let width = 0;
  let step = options.step ?? 1;
  let layer!: Layer;
  let hidden: number | null = null;
  let current = 0;
  let selecting = false;
  let selected = new Set<string>();
  let anchor: number | null = null;

  const steps = () => (options.steps?.[shape] ?? defaultSteps[shape])(width);
  const space = () => gap ?? (look === 'material' ? 4 : 2);
  const viewport = () => (scroller === document.scrollingElement ? innerHeight : scroller.clientHeight);
  const viewportTop = () => (scroller === document.scrollingElement ? 0 : scroller.getBoundingClientRect().top);

  function arrange(at: number): Layout {
    const list = steps();
    const size = list[clamp(at, 0, list.length - 1)] ?? 3;
    return shape === 'square'
      ? squares(items.length, width, size, space())
      : rows(
          items.map((item) => item.width / item.height),
          width,
          size,
          space(),
        );
  }

  // Tiles ------------------------------------------------------------------------------------------------------------

  function decorate(tile: HTMLElement, index: number) {
    const item = items[index]!;
    tile.classList.toggle('flk-away', index === hidden);
    tile.tabIndex = index === current ? 0 : -1;
    if (selecting) tile.setAttribute('aria-pressed', String(selected.has(item.id)));
    else tile.removeAttribute('aria-pressed');
  }

  function createTile(index: number, urgent: boolean): HTMLElement {
    const item = items[index]!;
    const tile = make('button', 'flk-tile');
    tile.type = 'button';
    tile.dataset.index = String(index);
    tile.setAttribute('aria-label', [item.alt ?? item.id, item.duration].filter(Boolean).join(', '));
    if (item.color) tile.style.backgroundColor = item.color;
    if (item.render) {
      const face = item.render('grid');
      face.classList.add('flk-face');
      tile.append(face);
    } else {
      if (item.placeholder) tile.style.backgroundImage = `url("${item.placeholder}")`;
      const image = make('img', 'flk-face');
      image.alt = '';
      image.draggable = false;
      image.decoding = urgent ? 'sync' : 'async';
      if (item.srcset) image.srcset = item.srcset;
      image.src = item.thumb ?? item.src;
      tile.append(image);
    }
    if (item.duration) {
      const time = make('span', 'flk-time');
      time.textContent = item.duration;
      tile.append(time);
    }
    const mark = item.badge?.();
    if (mark) {
      const badge = make('span', 'flk-badge');
      badge.append(mark);
      tile.append(badge);
    }
    const cover = options.selectable || options.menu ? press.cover() : null;
    if (cover) tile.append(cover);
    if (options.selectable) tile.append(make('span', 'flk-check', icons.check));
    decorate(tile, index);
    return tile;
  }

  function put(tile: HTMLElement, index: number, layout: Layout) {
    const box = layout.boxes[index]!;
    tile.style.transform = `translate(${box.x}px,${box.y}px)`;
    tile.style.width = `${box.w}px`;
    tile.style.height = `${box.h}px`;
    const item = items[index]!;
    const image = tile.querySelector('img');
    // A square shows part of the picture, so it needs one that is wider than the square.
    if (image && item.srcset) image.sizes = `${Math.ceil(Math.max(box.w, (box.h * item.width) / item.height))}px`;
  }

  /** Have exactly the tiles between two heights in the page. Everything else doesn't exist. */
  function fill(target: Layer, top: number, bottom: number, urgent = false) {
    const [start, end] = between(target.layout, top, bottom);
    for (const [index, tile] of target.tiles) {
      if ((index < start || index >= end) && tile !== document.activeElement && index !== drag?.from) {
        tile.remove();
        target.tiles.delete(index);
      }
    }
    for (const [index, label] of target.labels)
      if (index < start || index >= end) {
        label.remove();
        target.labels.delete(index);
      }
    if (target.marks.size)
      for (let index = start; index < end; index++) {
        const text = target.marks.get(index);
        if (!text || target.labels.has(index)) continue;
        const label = make('span', 'flk-date');
        label.textContent = text;
        const { x, y } = target.layout.boxes[index]!;
        // Near the right edge it grows to the left.
        const flipped = x > width - 140;
        label.style.transform = flipped
          ? `translate(${width - 12}px,${y}px) translateX(-100%)`
          : `translate(${x}px,${y}px)`;
        target.labels.set(index, label);
        target.element.append(label);
      }
    let after: Element | null = target.element.querySelector('.flk-date');
    for (let index = end - 1; index >= start; index--) {
      let tile = target.tiles.get(index);
      if (!tile) {
        tile = createTile(index, urgent);
        put(tile, index, target.layout);
        target.tiles.set(index, tile);
        target.element.insertBefore(tile, after);
      }
      after = tile;
    }
  }

  function datesFor(layout: Layout): ReadonlyMap<number, string> {
    const wanted = options.dates;
    if (!wanted || !layout.height) return new Map();
    const perScreen = (layout.boxes.length / layout.height) * viewport();
    const marks = dateMarks(
      items.map((item) => item.date),
      perScreen,
    );
    const locale = typeof wanted === 'object' ? wanted.locale : undefined;
    const named = new Map<number, string>();
    let last: { x: number; y: number } | null = null;
    for (const index of marks?.at ?? []) {
      const box = layout.boxes[index]!;
      // Labels that would touch each other say nothing, so the later one gives way.
      if (last && box.y - last.y < 30 && Math.abs(box.x - last.x) < 150) continue;
      named.set(index, nameOf(marks!.unit, items[index]!.date!, undefined, locale));
      last = box;
    }
    return named;
  }

  function createLayer(layout: Layout): Layer {
    const element = make('div', 'flk-layer');
    root.append(element);
    return { element, tiles: new Map(), layout, marks: datesFor(layout), labels: new Map() };
  }

  function visible(): [number, number] {
    const top = viewportTop() - root.getBoundingClientRect().top;
    return [top, top + viewport()];
  }

  function render() {
    if (!layer || pinch) return;
    const [top, bottom] = visible();
    const more = viewport() * 0.8;
    fill(layer, top - more, bottom + more);
    if (options.onView) {
      const [start, end] = between(layer.layout, top + 1, bottom - 1);
      options.onView(items.slice(start, end));
    }
  }

  function rebuild() {
    cancelPinch();
    step = clamp(step, 0, steps().length - 1);
    layer?.element.remove();
    layer = createLayer(arrange(step));
    root.style.height = `${layer.layout.height}px`;
    current = clamp(current, 0, Math.max(0, items.length - 1));
    render();
  }

  /** Rebuild, then move every picture on screen from where it was to where it is now. */
  function rearrange(change: () => void) {
    if (!layer) return change();
    settleNow();
    const before = new Map<string, DOMRect>();
    const [top, bottom] = visible();
    for (const [index, tile] of layer.tiles) before.set(items[index]!.id, tile.getBoundingClientRect());
    const middle = items[nearest(layer.layout, width / 2, (Math.max(0, top) + bottom) / 2)]?.id;
    change();
    rebuild();
    // Keep the picture in the middle where it is, as far as the page allows.
    const kept = items.findIndex((item) => item.id === middle);
    const was = middle ? before.get(middle) : undefined;
    if (was && kept >= 0 && top > 0) {
      const box = layer.layout.boxes[kept]!;
      scroller.scrollTop += root.getBoundingClientRect().top + box.y - was.top;
      render();
    }
    if (reducedMotion()) return;
    const frame = root.getBoundingClientRect();
    const timing = springEasing(spring);
    for (const [index, tile] of layer.tiles) {
      const from = before.get(items[index]!.id);
      if (!from) {
        tile.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 220 });
        continue;
      }
      const box = layer.layout.boxes[index]!;
      if (box.y + frame.top > innerHeight * 1.5 && from.top > innerHeight * 1.5) continue;
      const state = (x: number, y: number, w: number, h: number) => ({
        transform: `translate(${x}px,${y}px)`,
        width: `${w}px`,
        height: `${h}px`,
      });
      tile.animate(
        [
          state(from.left - frame.left, from.top - frame.top, from.width, from.height),
          state(box.x, box.y, box.w, box.h),
        ],
        timing,
      );
    }
  }

  // Zooming ----------------------------------------------------------------------------------------------------------
  // The picture under the fingers stays there. The grid scales with them while the next size blends in on top of it, so
  // only transforms and opacity change.

  interface Pinch {
    from: Layer;
    to: Layer | null;
    toStep: number;
    /** The picture under the fingers, and where on it they are. */
    index: number;
    u: number;
    v: number;
    /** The scale of the fingers at which `from` has its own size. */
    base: number;
    y: number;
    /** Beyond the largest size there is only the picture itself: the scale at which it fills the grid. Otherwise 0. */
    full: number;
    /** Letting go now opens it. */
    ready: boolean;
  }
  let pinch: Pinch | null = null;
  const settle = createSprings({ z: 0, y: 0 }, ({ z, y }) => paintPinch(Math.exp(z), y), {}, ['z']);

  const ratio = (p: Pinch) => (p.to ? p.to.layout.unit / p.from.layout.unit : 1);
  function spot(p: Pinch, layout: Layout) {
    const box = layout.boxes[p.index]!;
    return { x: box.x + box.w * p.u, y: box.y + box.h * p.v };
  }

  function paintPinch(scale: number, y: number) {
    const p = pinch;
    if (!p) return;
    const amount = p.to ? clamp(Math.log(scale) / Math.log(ratio(p)), 0, 1) : 0;
    const a = spot(p, p.from.layout);
    const b = p.to ? spot(p, p.to.layout) : a;
    // On its way to being the only one, it goes to the middle and the others fade.
    const alone = p.full && !p.to ? clamp(Math.log(scale) / Math.log(p.full), 0, 1) : 0;
    const x = mix(mix(a.x, b.x, amount), width / 2 + (p.u - 0.5) * p.from.layout.boxes[p.index]!.w * scale, alone);
    const [top, bottom] = visible();
    const show = (target: Layer, at: { x: number; y: number }, size: number) => {
      const dy = y - at.y * size;
      target.element.style.transform = `translate(${x - at.x * size}px,${dy}px) scale(${size})`;
      fill(target, (top - dy) / size - 60, (bottom - dy) / size + 60, true);
    };
    show(p.from, a, scale);
    if (p.to) {
      show(p.to, b, scale / ratio(p));
      p.to.element.style.opacity = String(amount * amount * (3 - 2 * amount));
    }
    p.from.element.style.setProperty('--flk-alone', String(alone));
    p.from.tiles.get(p.index)?.classList.toggle('flk-chosen', alone > 0);
    p.y = y;
  }

  function startPinch(clientX: number, clientY: number) {
    settleNow();
    if (!items.length) return;
    const frame = root.getBoundingClientRect();
    const x = clientX - frame.left;
    const y = clientY - frame.top;
    const index = nearest(layer.layout, x, y);
    const box = layer.layout.boxes[index]!;
    pinch = {
      from: layer,
      to: null,
      toStep: step,
      index,
      u: clamp((x - box.x) / box.w, 0, 1),
      v: clamp((y - box.y) / box.h, 0, 1),
      base: 1,
      y,
      full: 0,
      ready: false,
    };
    root.classList.add('flk-pinching');
  }

  function aim(p: Pinch, toStep: number) {
    if (p.to && p.toStep === toStep) return;
    p.to?.element.remove();
    p.toStep = toStep;
    p.to = createLayer(arrange(toStep));
    p.to.element.style.opacity = '0';
    root.style.height = `${Math.max(p.from.layout.height, p.to.layout.height)}px`;
  }

  function movePinch(fingers: number, clientY: number) {
    const p = pinch;
    if (!p) return;
    const y = clientY - root.getBoundingClientRect().top;
    for (;;) {
      const scale = fingers / p.base;
      const next = step + (scale > 1 ? -1 : 1);
      if (scale === 1 || next < 0 || next >= steps().length) {
        p.to?.element.remove();
        p.to = null;
        if (next < 0 && options.onOpen && !selecting && options.zoomToOpen !== false) {
          const box = p.from.layout.boxes[p.index]!;
          p.full = Math.max(1.5, Math.min(width / box.w, viewport() / box.h));
          const ready = Math.log(scale) / Math.log(p.full) > ENOUGH;
          if (ready !== p.ready) tick();
          p.ready = ready;
          return paintPinch(scale > p.full ? p.full + rubberBand(scale - p.full, p.full) * 0.5 : scale, y);
        }
        p.ready = false;
        const past = scale > 1 ? 1 + rubberBand(scale - 1, 1) * 0.5 : 1 - rubberBand(1 - scale, 1) * 0.5;
        paintPinch(past, y);
        return;
      }
      aim(p, next);
      const size = ratio(p);
      if (Math.log(scale) / Math.log(size) < 1) return paintPinch(scale, y);
      // A whole step further: the next size is now the one that scales.
      tick();
      p.from.element.remove();
      p.from = p.to!;
      p.from.element.style.opacity = '';
      p.to = null;
      p.base *= size;
      step = next;
      layer = p.from;
    }
  }

  /** Let go: finish the step, or go back to where it was. */
  function endPinch(fingers: number, push = 0) {
    const p = pinch;
    if (!p) return;
    const scale = fingers / p.base;
    if (p.full && !p.to && scale > 1) {
      const grown = Math.log(scale) / Math.log(p.full);
      if (grown > 0.12 && grown + push * 0.25 > ENOUGH) return enter(p);
    }
    const amount = p.to ? Math.log(scale) / Math.log(ratio(p)) : 0;
    const go = Boolean(p.to) && amount + push * 0.25 > 0.35;
    const target = go ? p.to! : p.from;
    const end = spot(p, target.layout);
    // The page can't always scroll far enough to keep the picture in place, so aim for where it can be.
    const room = scroller.scrollHeight - root.offsetHeight + target.layout.height - viewport();
    const scroll = clamp(scroller.scrollTop + end.y - p.y, 0, Math.max(0, room));
    finishPinch = () => {
      finishPinch = null;
      pinch = null;
      if (go) step = p.toStep;
      layer = target;
      (go ? p.from : p.to)?.element.remove();
      restLayer(p, scroll);
    };
    settle.tune({ response: 0.3, dampingRatio: 1 });
    const shown = p.to ? scale : Number(/scale\(([\d.]+)\)/.exec(p.from.element.style.transform)?.[1] ?? 1);
    settle.set({ z: Math.log(shown), y: p.y });
    settle.to({ z: go ? Math.log(ratio(p)) : 0, y: end.y - (scroll - scroller.scrollTop) }, {}, () => finishPinch?.());
  }
  function restLayer(p: Pinch, scroll: number) {
    layer.element.style.transform = '';
    layer.element.style.opacity = '';
    layer.element.style.removeProperty('--flk-alone');
    layer.tiles.get(p.index)?.classList.remove('flk-chosen');
    root.style.height = `${layer.layout.height}px`;
    scroller.scrollTop = scroll;
    root.classList.remove('flk-pinching');
    render();
  }

  /** Where the picture that is being opened by a pinch is now, for the viewer to take over from. */
  let entering: { index: number; rect: DOMRect } | null = null;
  let entered = 0;
  /** Zoomed in until there is one picture left: open it from where the fingers left it. */
  function enter(p: Pinch) {
    const { index } = p;
    const tile = p.from.tiles.get(index);
    const box = p.from.layout.boxes[index]!;
    const y = spot(p, p.from.layout).y;
    const scroll = Math.max(0, scroller.scrollTop + y - p.y);
    const shown = Number(/scale\(([\d.]+)\)/.exec(p.from.element.style.transform)?.[1] ?? 1);
    finishPinch = () => {
      finishPinch = null;
      clearTimeout(entered);
      entered = 0;
      pinch = null;
      restLayer(p, scroll);
      reveal(index);
    };
    current = index;
    entering = { index, rect: tile?.getBoundingClientRect() ?? new DOMRect(0, 0, box.w, box.h) };
    options.onOpen?.(index, items[index]!);
    entering = null;
    // Opening it may have taken the grid away, or given it other pictures.
    if (signal.aborted || pinch !== p) return;
    // The grid stays as it is under the viewer, and is back at its own size before it's seen again.
    if (hidden === index) entered = window.setTimeout(settleNow, 480);
    else {
      settle.tune({ response: 0.3, dampingRatio: 1 });
      settle.set({ z: Math.log(shown), y: p.y });
      settle.to({ z: 0, y: y - (scroll - scroller.scrollTop) }, {}, () => finishPinch?.());
    }
  }
  let finishPinch: (() => void) | null = null;
  function settleNow() {
    if (!finishPinch) return;
    settle.stop();
    finishPinch();
  }
  function cancelPinch() {
    settle.stop();
    finishPinch = null;
    clearTimeout(entered);
    entered = 0;
    if (!pinch) return;
    pinch.to?.element.remove();
    pinch = null;
    root.classList.remove('flk-pinching');
  }

  const apart = (touches: TouchList) =>
    Math.hypot(touches[0]!.clientX - touches[1]!.clientX, touches[0]!.clientY - touches[1]!.clientY);
  const middle = (touches: TouchList) =>
    [(touches[0]!.clientX + touches[1]!.clientX) / 2, (touches[0]!.clientY + touches[1]!.clientY) / 2] as const;
  let opened = 0;
  let last = { scale: 1, t: 0, speed: 0 };
  // A touch keeps reporting to the element it started on, and once that element leaves the page nothing else hears it.
  // Tiles come and go during a pinch, so the touched ones are listened to directly.
  let touching: AbortController | null = null;
  root.addEventListener(
    'touchstart',
    (event) => {
      if (event.touches.length !== 2 || !event.cancelable || options.pinch === false) return;
      event.preventDefault();
      stopDrag();
      opened = apart(event.touches);
      last = { scale: 1, t: event.timeStamp, speed: 0 };
      startPinch(...middle(event.touches));
      touching?.abort();
      touching = new AbortController();
      const heard = { passive: false, signal: AbortSignal.any([signal, touching.signal]) };
      for (const target of new Set([...event.touches].map((touch) => touch.target))) {
        target.addEventListener('touchmove', pinchTo as EventListener, heard);
        target.addEventListener('touchend', lift as EventListener, heard);
        target.addEventListener('touchcancel', lift as EventListener, heard);
      }
    },
    { passive: false, signal },
  );
  root.addEventListener('touchmove', (event) => (drag?.live || drag?.menu) && event.preventDefault(), {
    passive: false,
    signal,
  });
  function pinchTo(event: TouchEvent) {
    if (event.touches.length !== 2 || !opened) return;
    event.preventDefault();
    const scale = apart(event.touches) / opened;
    const time = Math.max(1, event.timeStamp - last.t);
    last = { scale, t: event.timeStamp, speed: mix(last.speed, (Math.log(scale / last.scale) / time) * 1000, 0.5) };
    movePinch(scale, middle(event.touches)[1]);
  }
  function lift(event: TouchEvent) {
    if (!opened || event.touches.length > 1) return;
    opened = 0;
    touching?.abort();
    const towards = pinch?.to ? Math.sign(Math.log(ratio(pinch))) : pinch?.full ? 1 : 0;
    endPinch(last.scale, last.speed * towards);
  }
  // Safari zooms the page on a pinch unless its own event is stopped.
  for (const type of ['gesturestart', 'gesturechange'])
    root.addEventListener(type, (event) => event.preventDefault(), { passive: false, signal });

  // A trackpad pinch arrives as the wheel with Ctrl.
  let wheel = { scale: 1, timer: 0 };
  root.addEventListener(
    'wheel',
    (event) => {
      if (!event.ctrlKey || options.pinch === false) return settleNow();
      event.preventDefault();
      if (!pinch || finishPinch) {
        startPinch(event.clientX, event.clientY);
        wheel.scale = 1;
      }
      wheel.scale *= Math.exp(-clamp(event.deltaY, -40, 40) / 110);
      movePinch(wheel.scale, event.clientY);
      clearTimeout(wheel.timer);
      wheel = { ...wheel, timer: window.setTimeout(() => endPinch(wheel.scale), 140) };
    },
    { passive: false, signal },
  );

  // A pointer resting on a video plays a small, silent piece of it.
  let playing: HTMLVideoElement | null = null;
  const stopPreview = () => {
    playing?.remove();
    playing = null;
  };
  root.addEventListener(
    'pointerover',
    (event) => {
      const index = indexOf(event.target);
      if (event.pointerType !== 'mouse' || playing?.parentElement === (event.target as Element).closest('.flk-tile'))
        return;
      stopPreview();
      const { preview } = items[index] ?? {};
      if (!preview || selecting || pinch || reducedMotion()) return;
      playing = make('video', 'flk-face flk-preview');
      Object.assign(playing, { src: preview, muted: true, loop: true, playsInline: true });
      const video = playing;
      video.addEventListener('playing', () => video.classList.add('flk-shown'), { once: true });
      layer.tiles.get(index)?.querySelector('.flk-face')?.after(video);
      video.play().catch(stopPreview);
    },
    { signal },
  );
  root.addEventListener('pointerleave', stopPreview, { signal });

  // Selecting --------------------------------------------------------------------------------------------------------

  const tell = () => options.onSelect?.({ selecting, items: items.filter((item) => selected.has(item.id)) });
  const restyle = () => {
    for (const [index, tile] of layer.tiles) decorate(tile, index);
  };
  function select(on: boolean) {
    selecting = on;
    if (!on) selected = new Set();
    root.classList.toggle('flk-selecting', on);
    restyle();
    tell();
  }
  /** Everything from one index to another gets `on`, the rest keeps what it had in `base`. */
  function paintRange(from: number, to: number, on: boolean, base: ReadonlySet<string>) {
    const next = new Set(base);
    for (let i = Math.min(from, to); i <= Math.max(from, to); i++) next[on ? 'add' : 'delete'](items[i]!.id);
    change(next);
  }
  function change(next: Set<string>) {
    if (next.size === selected.size && [...next].every((id) => selected.has(id))) return;
    selected = next;
    tick();
    restyle();
    tell();
  }

  function startPainting() {
    if (!drag) return;
    select(true);
    Object.assign(drag, { live: true, on: true, base: new Set() });
    paintRange(drag.from, drag.from, true, new Set());
  }
  /** Lift a picture out of the grid and show what can be done with it. */
  function offer(index: number, spot: 'beside' | { x: number; y: number } = 'beside') {
    const item = items[index];
    const tile = layer.tiles.get(index);
    if (!item || !tile || !options.menu) return;
    const many = selecting && selected.has(item.id);
    const chosen = many ? items.filter(({ id }) => selected.has(id)) : [item];
    const { menu } = options;
    const { transform } = tile.style;
    if (spot === 'beside') {
      tile.classList.add('flk-lifted');
      // After its place, so it grows where it is. At the edge of the screen it leans inwards.
      const box = layer.layout.boxes[index]!;
      const lean = box.x < 2 ? 1 : box.x + box.w > width - 2 ? -1 : 0;
      tile.style.transform = `${transform} translateX(${lean * box.w * 0.035 + lean * 6}px) scale(1.07)`;
      root.classList.add('flk-lifting');
    }
    openMenu(
      tile,
      many ? `${chosen.length} selected` : (item.alt ?? item.id),
      look,
      () => menu(chosen, tile),
      () => {
        tile.classList.remove('flk-lifted');
        tile.style.transform = transform;
        root.classList.remove('flk-lifting');
      },
      spot,
    );
  }

  interface Drag {
    x: number;
    y: number;
    scroll: number;
    id: number;
    from: number;
    touch: boolean;
    on: boolean;
    base: ReadonlySet<string>;
    live: boolean;
    /** The menu is open under this finger. */
    menu?: boolean;
    box?: HTMLElement;
  }
  let drag: Drag | null = null;
  let holding = 0;
  let creeping = 0;
  let swallow = false;
  /** New items that came while a finger was on a picture. Replacing that one would lose the finger. */
  let waiting: readonly T[] | null = null;
  function setItems(next: readonly T[]) {
    if (drag?.touch) {
      waiting = next;
      return;
    }
    waiting = null;
    rearrange(() => {
      items = next;
      const ids = new Set(next.map((item) => item.id));
      selected = new Set([...selected].filter((id) => ids.has(id)));
    });
  }
  function stopDrag() {
    clearTimeout(holding);
    cancelAnimationFrame(creeping);
    drag?.box?.remove();
    drag = null;
    if (!waiting) return;
    // After what letting go does, which is still about the pictures as they were.
    const next = waiting;
    waiting = null;
    setTimeout(() => signal.aborted || setItems(next));
  }
  const indexOf = (target: EventTarget | null) => {
    const tile = target instanceof Element ? target.closest<HTMLElement>('.flk-tile') : null;
    return tile && root.contains(tile) ? Number(tile.dataset.index) : -1;
  };

  root.addEventListener(
    'pointerdown',
    (event) => {
      swallow = false;
      const from = indexOf(event.target);
      if (!(options.selectable || options.menu) || event.button || from < 0 || !event.isPrimary) return;
      if (!options.selectable && event.pointerType === 'mouse') return;
      drag = {
        x: event.clientX,
        y: event.clientY,
        scroll: scroller.scrollTop,
        id: event.pointerId,
        from,
        touch: event.pointerType !== 'mouse',
        on: !selected.has(items[from]!.id),
        base: new Set(selected),
        live: false,
      };
      if (!drag.touch || selecting) return;
      holding = window.setTimeout(() => {
        if (!drag) return;
        tick('medium');
        swallow = true;
        if (options.menu) {
          drag.menu = true;
          offer(from);
        } else startPainting();
      }, HOLD_MS);
    },
    { signal },
  );
  function follow(clientX: number, clientY: number) {
    if (!drag) return;
    const frame = root.getBoundingClientRect();
    if (drag.touch) {
      const index = nearest(layer.layout, clientX - frame.left, clientY - frame.top);
      return paintRange(drag.from, index, drag.on, drag.base);
    }
    const y = drag.y + drag.scroll - scroller.scrollTop;
    const [left, right] = [Math.min(drag.x, clientX) - frame.left, Math.max(drag.x, clientX) - frame.left];
    const [top, bottom] = [Math.min(y, clientY) - frame.top, Math.max(y, clientY) - frame.top];
    Object.assign(drag.box!.style, {
      transform: `translate(${left}px,${top}px)`,
      width: `${right - left}px`,
      height: `${bottom - top}px`,
    });
    const next = new Set(drag.base);
    const [start, end] = between(layer.layout, top, bottom);
    for (let i = start; i < end; i++) {
      const box = layer.layout.boxes[i]!;
      if (box.x < right && box.x + box.w > left) next.add(items[i]!.id);
    }
    change(next);
  }
  function slide(clientX: number, clientY: number) {
    // Hold, slide to a choice, let go.
    if (drag?.menu) return void aimMenu(clientX, clientY);
    follow(clientX, clientY);
    cancelAnimationFrame(creeping);
    const edge = 90;
    const speed = clientY > innerHeight - edge ? 9 : clientY < edge + 20 ? -9 : 0;
    if (!speed) return;
    const creep = () => {
      if (!drag?.live) return;
      scroller.scrollTop += speed;
      follow(clientX, clientY);
      creeping = requestAnimationFrame(creep);
    };
    creeping = requestAnimationFrame(creep);
  }
  function letGo(event: PointerEvent) {
    const menu = drag?.menu;
    stopDrag();
    if (!menu) return;
    // Where it lifts counts, also when the last bit of the way there was too quick to be told about.
    aimMenu(event.clientX, event.clientY);
    // Choosing may take the picture away, and with it what ticks.
    if (press.release(aiming())) setTimeout(pickAimed);
    else pickAimed();
  }
  addEventListener(
    'pointermove',
    (event) => {
      if (!drag || event.pointerId !== drag.id) return;
      const dx = event.clientX - drag.x;
      const dy = event.clientY - drag.y;
      if (drag.menu) {
        slide(event.clientX, event.clientY);
        return;
      }
      if (!drag.live) {
        if (Math.hypot(dx, dy) < SLOP) return;
        clearTimeout(holding);
        // A finger moving up or down scrolls. Sideways, it selects.
        if (drag.touch && (!selecting || Math.abs(dy) > Math.abs(dx))) return stopDrag();
        drag.live = true;
        swallow = true;
        if (!drag.touch) {
          drag.box = make('div', 'flk-marquee');
          root.append(drag.box);
          if (!(event.shiftKey || event.metaKey || event.ctrlKey)) drag.base = new Set();
        }
        if (!selecting) select(true);
      }
      slide(event.clientX, event.clientY);
    },
    { signal },
  );
  addEventListener(
    'pointerup',
    (event) => {
      if (event.pointerId === drag?.id) letGo(event);
      else stopDrag();
    },
    { signal },
  );
  addEventListener('pointercancel', stopDrag, { signal });
  root.addEventListener(
    'contextmenu',
    (event) => {
      const index = indexOf(event.target);
      if (index < 0 || !(options.selectable || options.menu)) return;
      const mouse = (event as PointerEvent).pointerType === 'mouse';
      if (!options.menu) {
        if (!mouse) event.preventDefault();
        return;
      }
      event.preventDefault();
      // A finger has already got the menu by holding. The menu key has no place of its own.
      if (mouse) offer(index, { x: event.clientX, y: event.clientY });
      else if (!drag && !document.querySelector('.flk-menu.flk-shown')) offer(index);
    },
    { signal },
  );

  function activate(index: number, event: MouseEvent | KeyboardEvent, mark: boolean) {
    const item = items[index]!;
    current = index;
    if (options.selectable && (selecting || mark || event.shiftKey || event.metaKey || event.ctrlKey)) {
      if (!selecting) select(true);
      if (event.shiftKey && anchor !== null) return paintRange(anchor, index, true, selected);
      anchor = index;
      return paintRange(index, index, !selected.has(item.id), selected);
    }
    restyle();
    tick();
    options.onOpen?.(index, item);
  }
  root.addEventListener(
    'click',
    (event) => {
      const index = indexOf(event.target);
      if (swallow || index < 0 || pinch) {
        swallow = false;
        return;
      }
      activate(index, event, Boolean((event.target as Element).closest('.flk-check')));
    },
    { signal },
  );

  // Keyboard ---------------------------------------------------------------------------------------------------------

  function reveal(index: number) {
    if (entering) return;
    if (entered) settleNow();
    const box = layer.layout.boxes[index];
    if (!box) return;
    const top = root.getBoundingClientRect().top - viewportTop() + box.y;
    const margin = Math.min(96, (viewport() - box.h) / 2);
    if (top < margin) scroller.scrollTop += top - margin;
    else if (top + box.h > viewport() - margin) scroller.scrollTop += top + box.h - viewport() + margin;
    render();
  }
  function focus(index: number) {
    current = clamp(index, 0, items.length - 1);
    reveal(current);
    restyle();
    layer.tiles.get(current)?.focus({ preventScroll: true });
  }
  root.addEventListener(
    'keydown',
    (event) => {
      const index = indexOf(event.target);
      if (index < 0) return;
      const { key } = event;
      if (key.startsWith('Arrow') || key === 'Home' || key === 'End') {
        const to = key === 'Home' ? 0 : key === 'End' ? items.length - 1 : neighbour(layer.layout, index, key);
        if (selecting && event.shiftKey) paintRange(index, to, true, selected);
        focus(to);
      } else if (key === 'Escape' && selecting) select(false);
      else if (key.toLowerCase() === 'a' && (event.ctrlKey || event.metaKey) && options.selectable) {
        if (!selecting) select(true);
        change(new Set(items.map((item) => item.id)));
      } else if ((key === '+' || key === '=') && !event.ctrlKey && !event.metaKey) zoom(-1);
      else if (key === '-' && !event.ctrlKey && !event.metaKey) zoom(1);
      else return;
      event.preventDefault();
    },
    { signal },
  );

  // ------------------------------------------------------------------------------------------------------------------

  function zoom(direction: -1 | 1) {
    settleNow();
    if (step + direction < 0 || step + direction >= steps().length) return;
    tick();
    const [top, bottom] = visible();
    const frame = root.getBoundingClientRect();
    const y = (Math.max(0, top) + Math.min(layer.layout.height, bottom)) / 2;
    startPinch(frame.left + frame.width / 2, frame.top + y);
    if (!pinch) return;
    aim(pinch, step + direction);
    endPinch(1, 9);
  }

  function placeNow() {
    const [top] = visible();
    if (top <= 0 || !items.length) return null;
    const [index] = between(layer.layout, top, top + 1);
    const at = Math.min(index, items.length - 1);
    const box = layer.layout.boxes[at]!;
    // As a share of its height, so it still fits when the pictures have another size.
    return { id: items[at]!.id, past: (top - box.y) / box.h };
  }
  function goTo(id: string, past = 0) {
    const box = layer.layout.boxes[items.findIndex((item) => item.id === id)];
    if (!box) return;
    const [top] = visible();
    scroller.scrollTop += box.y + box.h * past - top;
    render();
  }

  let queued = 0;
  const later = () => {
    queued ||= requestAnimationFrame(() => {
      queued = 0;
      // A turned phone reports scrolling before the grid has its new width. That isn't a new place.
      if (Math.abs(root.clientWidth - width) < 0.5) held = placeNow();
      render();
    });
  };
  document.addEventListener('scroll', later, { capture: true, passive: true, signal });
  addEventListener('resize', later, { signal });
  /** The place to go back to when the width changes. */
  let held: { id: string; past: number } | null = null;
  const observer = new ResizeObserver(() => {
    if (Math.abs(root.clientWidth - width) < 0.5) return;
    const place = held;
    width = root.clientWidth;
    rebuild();
    if (place) goTo(place.id, place.past);
  });
  observer.observe(root);
  width = root.clientWidth;
  root.dataset.look = look;
  rebuild();

  return {
    element: root,
    get items() {
      return items;
    },
    get selecting() {
      return selecting;
    },
    get selected() {
      return items.filter((item) => selected.has(item.id));
    },
    get shape() {
      return shape;
    },
    get step() {
      return step;
    },
    get place() {
      return placeNow();
    },
    scrollTo: goTo,
    zoom,
    setShape(next) {
      if (next === shape) return;
      rearrange(() => {
        shape = next;
        step = Math.min(step, steps().length - 1);
      });
    },
    setItems,
    setLook(next) {
      look = next.look ?? look;
      gap = next.gap ?? gap;
      spring = next.spring ?? spring;
      root.dataset.look = look;
      rebuild();
    },
    select,
    setSelected(ids) {
      if (!selecting) select(true);
      change(new Set(ids));
    },
    rectOf(index) {
      if (entering?.index === index) return entering.rect;
      if (entered) settleNow();
      const box = layer.layout.boxes[index];
      if (!box) return null;
      const frame = root.getBoundingClientRect();
      const rect = new DOMRect(frame.left + box.x, frame.top + box.y, box.w, box.h);
      return rect.bottom < viewportTop() || rect.top > viewportTop() + viewport() ? null : rect;
    },
    async toss(ids, into) {
      const gone = new Set(ids);
      const things: { element: HTMLElement; from: DOMRect }[] = [];
      for (const [index, tile] of layer.tiles) {
        if (!gone.has(items[index]!.id)) continue;
        const from = tile.getBoundingClientRect();
        if (from.bottom < 0 || from.top > innerHeight) continue;
        const copy = make('div', 'flk-grid');
        copy.dataset.look = look;
        const face = tile.querySelector('.flk-face')!.cloneNode(true) as HTMLElement;
        copy.append(face);
        // More than this many can't be told apart anyway.
        if (things.length < 18) things.push({ element: copy, from });
        tile.classList.add('flk-away');
      }
      await toss(things, into);
    },
    redraw(ids) {
      const changed = new Set(ids);
      for (const [index, tile] of layer.tiles) {
        if (!changed.has(items[index]!.id)) continue;
        const fresh = createTile(index, true);
        put(fresh, index, layer.layout);
        tile.replaceWith(fresh);
        layer.tiles.set(index, fresh);
      }
    },
    hide(index) {
      hidden = index;
      restyle();
    },
    reveal,
    focus,
    destroy() {
      away.abort();
      observer.disconnect();
      cancelPinch();
      stopDrag();
      cancelAnimationFrame(queued);
      root.remove();
    },
  };
}

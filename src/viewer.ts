import { createArrow } from './back.js';
import { icons, make } from './dom.js';
import type { Grid } from './grid.js';
import {
  clamp,
  createSprings,
  createTracker,
  mix,
  type Point,
  rubberBand,
  type SpringOptions,
  soften,
  springEasing,
} from './spring.js';
import type { Photo, ViewerOptions } from './types.js';

const SLOP = 7;
const GAP = 28;
const WIDE = 900;
const SIDE = 342;
const PITCH = 30;
const MAX_ZOOM = 4;

interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Viewer {
  readonly element: HTMLElement;
  readonly index: number;
  readonly isOpen: boolean;
  go(direction: -1 | 1): void;
  /** Show or hide the details. */
  toggleInfo(open?: boolean): void;
  /** Draw the details of the current picture again. */
  refresh(): void;
  close(): void;
  /** Remove it at once, without movement. */
  destroy(): void;
}

/** Open a picture of `grid` full screen. It grows out of its place and shrinks back into it. */
export function openViewer<T extends Photo>(grid: Grid<T>, options: ViewerOptions<T>): Viewer {
  const { items } = grid;
  const material = options.look === 'material';
  const spring: SpringOptions =
    options.spring ?? (material ? { response: 0.32, dampingRatio: 0.8 } : { response: 0.36 });
  const away = new AbortController();
  const { signal } = away;

  // The page of the viewer ---------------------------------------------------------------------------------------------
  const root = make('div', 'sbx-viewer sbx-moving');
  root.dataset.look = options.look ?? 'glass';
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-modal', 'true');
  root.setAttribute('aria-label', 'Viewer');
  const button = (name: string, label: string, icon: string, act: () => void) => {
    const element = make('button', `sbx-button ${name}`, icon);
    element.type = 'button';
    element.setAttribute('aria-label', label);
    element.addEventListener('click', act, { signal });
    return element;
  };
  const veil = make('div', 'sbx-veil');
  const stage = make('div', 'sbx-stage');
  const heading = make('div', 'sbx-title');
  const top = make('div', 'sbx-top');
  const closer = button('sbx-close', 'Back', icons.back, () => close());
  top.append(closer, heading);
  if (options.info) top.append(button('sbx-info-button', 'Details', icons.info, () => toggleInfo()));
  else top.append(make('span'));
  const previous = button('sbx-step sbx-previous', 'Previous', icons.back, () => go(-1));
  const next = button('sbx-step sbx-next', 'Next', icons.next, () => go(1));
  const strip = make('div', 'sbx-strip');
  strip.setAttribute('aria-hidden', 'true');
  const film = make('div', 'sbx-film');
  strip.append(film);
  const tools = make('div', 'sbx-tools');
  for (const place of ['start', 'middle', 'end'] as const) {
    const actions = (options.actions ?? []).filter((action) => (action.place ?? 'middle') === place);
    if (!actions.length) continue;
    const group = make('div', `sbx-group sbx-${place}`);
    for (const action of actions)
      group.append(
        button('', action.label, action.icon, () => {
          const item = items[at];
          if (item) action.run(item, { close });
        }),
      );
    tools.append(group);
  }
  const bottom = make('div', 'sbx-bottom');
  if (items.length > 1) bottom.append(strip);
  bottom.append(tools);
  const panel = make('div', 'sbx-info');
  const details = make('div', 'sbx-info-body');
  panel.append(make('div', 'sbx-grabber'), details);
  root.append(veil, stage, previous, next, top, bottom);
  if (options.info) root.append(panel);
  document.body.append(root);

  const scrollbar = innerWidth - document.documentElement.clientWidth;
  const bodyStyle = { overflow: document.body.style.overflow, paddingRight: document.body.style.paddingRight };
  document.body.style.overflow = 'hidden';
  if (scrollbar) document.body.style.paddingRight = `${scrollbar}px`;

  // Where things go ----------------------------------------------------------------------------------------------------
  let at = clamp(options.index, 0, items.length - 1);
  let slides = new Map<number, { element: HTMLElement; rect: Rect }>();
  let W = 0;
  let H = 0;
  let panelHeight = 0;
  let sided = false;
  let closing = false;
  let gone = false;
  let pending = 0;
  const wide = () => innerWidth >= WIDE;

  function seat(item: T): Rect {
    W = innerWidth - (sided ? SIDE : 0);
    H = innerHeight;
    const above = wide() ? 76 : 70;
    const below = (wide() ? 146 : 142) - (items.length > 1 ? 0 : 56);
    const beside = wide() ? 76 : 0;
    const room = { w: W - beside * 2, h: H - above - below };
    const ratio = item.width / item.height;
    const w = Math.min(room.w * (item.render ? 0.72 : 1), room.h * ratio);
    return { x: beside + (room.w - w) / 2, y: above + (room.h - w / ratio) / 2, w, h: w / ratio };
  }

  function createSlide(item: T): HTMLElement {
    const element = make('div', 'sbx-slide');
    if (item.render) {
      const face = item.render('viewer');
      face.classList.add('sbx-face');
      element.append(face);
      return element;
    }
    const thumb = item.thumb ?? item.src;
    if (item.video) {
      const video = make('video', 'sbx-face');
      Object.assign(video, { src: item.video, poster: item.src, playsInline: true, preload: 'metadata' });
      const play = button('sbx-play', 'Play', icons.play, () => void (video.paused ? video.play() : video.pause()));
      for (const type of ['play', 'pause', 'ended'])
        video.addEventListener(type, () => element.classList.toggle('sbx-playing', !video.paused && !video.ended), {
          signal,
        });
      video.addEventListener('click', () => void (video.paused || video.pause()), { signal });
      element.append(video, play);
      return element;
    }
    const image = make('img', 'sbx-face');
    image.alt = item.alt ?? '';
    image.draggable = false;
    image.style.backgroundImage = `url("${thumb}")`;
    image.src = item.src;
    element.append(image);
    if (item.duration) element.append(button('sbx-play', 'Play', icons.play, () => {}));
    return element;
  }

  /** Have the current picture and its neighbours, keeping the ones that are already there. */
  function build() {
    const wanted = new Map<number, { element: HTMLElement; rect: Rect }>();
    for (const index of [at - 1, at + 1, at]) {
      const item = items[index];
      if (!item) continue;
      const rect = seat(item);
      const element = slides.get(index)?.element ?? createSlide(item);
      Object.assign(element.style, {
        left: `${rect.x}px`,
        top: `${rect.y}px`,
        width: `${rect.w}px`,
        height: `${rect.h}px`,
      });
      element.classList.toggle('sbx-current', index === at);
      if (index !== at) element.querySelector('video')?.pause();
      if (!element.isConnected) stage.append(element);
      wanted.set(index, { element, rect });
    }
    for (const [index, { element }] of slides) if (!wanted.has(index)) element.remove();
    slides = wanted;
  }
  const rect = () => slides.get(at)!.rect;

  // Movement -----------------------------------------------------------------------------------------------------------
  // tx: the row of pictures. x, y, s: the current one. m: how much it is cut to its place in the grid. o: the
  // background. i: the details.
  const home = { tx: 0, x: 0, y: 0, s: 1, m: 0, o: 1 };
  const cut = { x: 0, y: 0, r: 0 };
  const corner = material ? 24 : 0;

  function paint(v: Record<'tx' | 'x' | 'y' | 's' | 'm' | 'o' | 'i', number>) {
    const slide = slides.get(at);
    if (!slide) return;
    const info = wide() ? 0 : clamp(v.i, -0.2, 1.2);
    const place = (r: Rect) => {
      // With the details open the picture sits above them, smaller if it has to be.
      const room = H - panelHeight - 24;
      const scale = Math.min(1, (room - 56) / r.h);
      return { y: (56 + room) / 2 - (r.y + r.h / 2), s: scale };
    };
    const lifted = place(slide.rect);
    slide.element.style.transform = `translate(${v.tx + v.x}px,${v.y + lifted.y * info}px) scale(${v.s * mix(1, lifted.s, info)})`;
    const m = clamp(v.m, 0, 1);
    const round = v.s > 1.02 ? 0 : wide() ? corner : 0;
    slide.element.style.clipPath =
      m || round ? `inset(${cut.y * m}px ${cut.x * m}px round ${cut.r * m + round * (1 - m)}px)` : '';
    for (const side of [-1, 1]) {
      const other = slides.get(at + side);
      if (!other) continue;
      const spot = place(other.rect);
      other.element.style.transform = `translate(${v.tx + side * (W + GAP)}px,${spot.y * info}px) scale(${mix(1, spot.s, info)})`;
      other.element.style.clipPath = round ? `inset(0 round ${round}px)` : '';
    }
    veil.style.opacity = String(clamp(v.o, 0, 1));
    if (!wide()) {
      panel.style.transform = `translateY(${(1 - v.i) * panelHeight}px)`;
      bottom.style.opacity = String(clamp(1 - v.i * 2.5, 0, 1));
      bottom.style.visibility = v.i > 0.4 ? 'hidden' : '';
      panel.style.visibility = v.i > 0.001 ? 'visible' : 'hidden';
    }
  }
  const move = createSprings({ ...home, o: 0, i: 0 }, paint, spring, ['s', 'm', 'o', 'i']);

  function fromGrid() {
    const tile = grid.rectOf(at);
    if (!tile) return null;
    const r = rect();
    const s = Math.max(tile.width / r.w, tile.height / r.h);
    cut.x = (r.w - tile.width / s) / 2;
    cut.y = (r.h - tile.height / s) / 2;
    cut.r = (material ? 6 : 0) / s;
    return { x: tile.left + tile.width / 2 - r.x - r.w / 2, y: tile.top + tile.height / 2 - r.y - r.h / 2, s, m: 1 };
  }

  // The filmstrip ------------------------------------------------------------------------------------------------------
  // Only the pictures near the middle exist. The current one is wider and has some room around it.
  const frames = new Map<number, HTMLElement>();
  const full = (index: number) => clamp((items[index]!.width / items[index]!.height) * 42, 28, 84);
  let ownScroll = 0;
  function layoutStrip() {
    const half = strip.clientWidth / 2;
    const extra = full(at) - 28;
    film.style.width = `${items.length * PITCH - 2 + 18 + extra + half * 2}px`;
    const middle = Math.round((strip.scrollLeft - 9) / PITCH);
    const reach = Math.ceil(half / PITCH) + 6;
    for (const [index, frame] of frames)
      if (Math.abs(index - middle) > reach && Math.abs(index - at) > reach) {
        frame.remove();
        frames.delete(index);
      }
    for (const centre of [middle, at])
      for (let i = Math.max(0, centre - reach); i <= Math.min(items.length - 1, centre + reach); i++) {
        let frame = frames.get(i);
        if (!frame) {
          const item = items[i]!;
          frame = make('div', 'sbx-frame');
          frame.dataset.index = String(i);
          if (item.color) frame.style.backgroundColor = item.color;
          if (!item.render) {
            const image = make('img');
            image.alt = '';
            image.draggable = false;
            image.decoding = 'async';
            image.src = item.thumb ?? item.src;
            frame.append(image);
          }
          film.append(frame);
          frames.set(i, frame);
        }
        frame.classList.toggle('sbx-current', i === at);
        frame.style.width = `${i === at ? full(i) : 28}px`;
        frame.style.transform = `translateX(${half + i * PITCH + (i === at ? 9 : i > at ? 18 + extra : 0)}px)`;
      }
  }
  function centreStrip(instant: boolean) {
    layoutStrip();
    ownScroll = performance.now() + (instant ? 80 : 450);
    strip.scrollTo({ left: at * PITCH + 9 + full(at) / 2, behavior: instant ? 'instant' : 'smooth' });
  }
  strip.addEventListener(
    'scroll',
    () => {
      layoutStrip();
      if (performance.now() < ownScroll || closing) return;
      const index = clamp(Math.round((strip.scrollLeft - 9 - full(at) / 2) / PITCH), 0, items.length - 1);
      if (index !== at) land(index, false);
    },
    { passive: true, signal },
  );
  strip.addEventListener('scrollend', () => performance.now() > ownScroll && centreStrip(false), { signal });
  strip.addEventListener(
    'click',
    (event) => {
      const frame = (event.target as Element).closest<HTMLElement>('.sbx-frame');
      if (frame) land(Number(frame.dataset.index), true);
    },
    { signal },
  );

  // Going from one to the next -----------------------------------------------------------------------------------------
  function describe() {
    const item = items[at]!;
    const text = options.title?.(item, at, items.length) ?? { title: `${at + 1} of ${items.length}` };
    heading.replaceChildren(Object.assign(make('span'), { textContent: text.title }));
    if (text.detail) heading.append(Object.assign(make('small'), { textContent: text.detail }));
    previous.hidden = at === 0;
    next.hidden = at === items.length - 1;
    grid.hide(at);
    grid.reveal(at);
    refresh();
    options.onIndex?.(at, item);
  }
  function refresh() {
    if (!options.info) return;
    details.replaceChildren(options.info(items[at]!));
    panelHeight = wide() ? 0 : panel.offsetHeight;
  }
  /** Finish a swipe that is still moving, so the next one starts from a picture. */
  function settle() {
    if (!pending) return;
    const { tx, i } = move.now;
    at += pending;
    const shifted = tx + pending * (W + GAP);
    pending = 0;
    build();
    move.set({ ...home, tx: shifted, i });
    describe();
    centreStrip(false);
  }
  function go(direction: number, speed = 0) {
    settle();
    if (closing) return;
    if (!items[at + direction]) return void move.to(home, { tx: speed });
    pending = direction;
    move.to({ ...home, tx: -direction * (W + GAP) }, { tx: speed }, () => {
      settle();
      move.set(home);
    });
  }
  function land(index: number, centre: boolean) {
    if (index === at || !items[index] || closing) return;
    pending = 0;
    at = index;
    build();
    move.set({ ...home, i: move.now.i });
    describe();
    if (centre) centreStrip(false);
    else layoutStrip();
  }

  function toggleInfo(open?: boolean) {
    if (!options.info || closing) return;
    if (wide()) {
      const on = open ?? !sided;
      if (on === sided) return;
      const before = rect();
      sided = on;
      root.classList.toggle('sbx-sided', sided);
      build();
      const after = rect();
      move.set({
        ...home,
        x: before.x + before.w / 2 - after.x - after.w / 2,
        y: before.y + before.h / 2 - after.y - after.h / 2,
        s: before.w / after.w,
      });
      move.to(home);
      layoutStrip();
      centreStrip(true);
      return;
    }
    const on = open ?? move.now.i < 0.5;
    root.classList.remove('sbx-bare');
    root.classList.toggle('sbx-informed', on);
    move.to({ ...home, i: on ? 1 : 0 });
  }

  function close(speeds: Partial<Record<'x' | 'y', number>> = {}) {
    if (closing) return;
    settle();
    closing = true;
    root.classList.add('sbx-moving');
    const target = fromGrid();
    if (!target) stage.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 200, fill: 'forwards' });
    const index = at;
    const end = target ? { ...target, tx: 0, o: 0, i: 0 } : { ...home, y: H * 0.35, s: 0.7, o: 0, i: 0 };
    move.to(end, speeds, () => {
      destroy();
      grid.focus(index);
    });
  }
  function destroy() {
    if (gone) return;
    gone = closing = true;
    move.stop();
    away.abort();
    clearTimeout(tap);
    arrow?.hide();
    grid.hide(null);
    root.remove();
    Object.assign(document.body.style, bodyStyle);
    options.onClose?.();
  }

  // Hands --------------------------------------------------------------------------------------------------------------
  // The whole screen listens, so a swipe can start anywhere: on the picture, beside it, or on a button.
  type Axis = 'pinch' | 'pan' | 'swipe' | 'leave' | 'pull' | 'info';
  interface Gesture extends Point {
    v: ReturnType<typeof grab>;
    axis: Axis | null;
    spread: number;
    tracker: ReturnType<typeof createTracker>;
    moved: boolean;
    target: Element;
  }
  const fingers = new Map<number, Point>();
  let g: Gesture | null = null;
  let tap = 0;
  let swallow = false;
  let arrow: ReturnType<typeof createArrow> | null = null;
  const centre = (): Point => {
    const all = [...fingers.values()];
    return {
      x: all.reduce((sum, p) => sum + p.x, 0) / all.length,
      y: all.reduce((sum, p) => sum + p.y, 0) / all.length,
    };
  };
  const spread = () => {
    const [a, b] = [...fingers.values()] as [Point, Point];
    return Math.hypot(a.x - b.x, a.y - b.y);
  };
  function grab() {
    const now = move.now;
    move.set(now);
    return now;
  }
  const reach = (s: number) => ({ x: Math.max(0, (rect().w * s - W) / 2), y: Math.max(0, (rect().h * s - H) / 2) });
  function begin(target: Element, moved = false) {
    const v = grab();
    const two = fingers.size > 1;
    const axis: Axis | null = two ? 'pinch' : v.s > 1.02 ? 'pan' : null;
    g = { ...centre(), v, axis, spread: two ? spread() : 0, tracker: createTracker(), moved, target };
  }
  root.addEventListener(
    'pointerdown',
    (event) => {
      swallow = false;
      const target = event.target as Element;
      if (closing || event.button || strip.contains(target)) return;
      if (wide() && panel.contains(target)) return;
      if (details.contains(target) && details.scrollHeight > details.clientHeight + 1) return;
      settle();
      fingers.set(event.pointerId, { x: event.clientX, y: event.clientY });
      begin(target, g?.moved);
    },
    { signal },
  );
  root.addEventListener(
    'pointermove',
    (event) => {
      if (!fingers.has(event.pointerId) || !g) return;
      fingers.set(event.pointerId, { x: event.clientX, y: event.clientY });
      const c = centre();
      let dx = c.x - g.x;
      let dy = c.y - g.y;
      g.tracker.add(c.x, c.y);
      if (!g.moved) {
        if (Math.hypot(dx, dy) < SLOP && g.axis !== 'pinch') return;
        // From here on it's a gesture, so whatever is under the finger shouldn't also be pressed.
        g.moved = swallow = true;
        for (const id of fingers.keys()) if (!root.hasPointerCapture(id)) root.setPointerCapture(id);
      }
      if (!g.axis) {
        const sideways = Math.abs(dx) > Math.abs(dy);
        const last = (dx > 0 && at === 0) || (dx < 0 && at === items.length - 1);
        if (sideways) g.axis = last && g.v.i < 0.5 ? 'leave' : 'swipe';
        else g.axis = !wide() && options.info && (dy < 0 || g.v.i > 0.02) ? 'info' : 'pull';
        g.x = c.x;
        g.y = c.y;
        dx = dy = 0;
        if (g.axis === 'leave' && material) arrow = createArrow(root);
      }
      const { v } = g;
      if (g.axis === 'pinch') {
        const raw = (v.s * spread()) / g.spread;
        const s =
          raw > MAX_ZOOM ? MAX_ZOOM + rubberBand(raw - MAX_ZOOM, MAX_ZOOM) : raw < 1 ? 1 - rubberBand(1 - raw, 1) : raw;
        const r = rect();
        const ox = g.x - r.x - r.w / 2;
        const oy = g.y - r.y - r.h / 2;
        const k = s / v.s;
        move.set({
          ...v,
          s,
          x: ox + dx - (ox - v.x) * k,
          y: oy + dy - (oy - v.y) * k,
          o: s < 1 ? Math.max(0.3, s) : 1,
        });
      } else if (g.axis === 'pan') {
        const limit = reach(v.s);
        move.set({ ...v, x: soften(v.x + dx, -limit.x, limit.x, W), y: soften(v.y + dy, -limit.y, limit.y, H) });
      } else if (g.axis === 'swipe') {
        const end = (v.tx + dx > 0 && at === 0) || (v.tx + dx < 0 && at === items.length - 1);
        move.set({ ...v, tx: end ? rubberBand(v.tx + dx, W) : v.tx + dx });
      } else if (g.axis === 'leave') {
        // Past the last picture there is only the way back: it lets go of the screen and shows the grid behind it.
        const amount = Math.min(1, Math.abs(dx) / W);
        root.classList.add('sbx-moving');
        move.set({
          ...v,
          x: material ? dx * 0.35 : dx,
          y: dy * 0.5,
          s: 1 - amount * (material ? 0.22 : 0.3),
          o: 1 - amount * 1.1,
        });
        arrow?.show(dx > 0 ? 'left' : 'right', c.y, Math.abs(dx), Math.abs(dx) > 64);
      } else if (g.axis === 'info') {
        move.set({ ...v, i: soften(v.i - dy / panelHeight, 0, 1, 1) });
      } else {
        const down = Math.max(0, dy);
        root.classList.toggle('sbx-moving', down > 12);
        move.set({
          ...v,
          y: dy > 0 ? dy : rubberBand(dy, H * 0.4),
          x: down ? dx : 0,
          s: 1 - Math.min(0.4, down / H / 1.3),
          o: 1 - Math.min(0.9, down / H / 0.55),
        });
      }
    },
    { signal },
  );
  function lift(event: PointerEvent) {
    if (!fingers.delete(event.pointerId) || !g) return;
    if (fingers.size) return begin(g.target, g.moved);
    const { axis, moved, tracker, target } = g;
    const speed = tracker.speed();
    const v = move.now;
    g = null;
    arrow?.hide();
    arrow = null;
    if (!moved) return tapped(event, target);
    const stay = () => root.classList.remove('sbx-moving');
    if (event.type === 'pointercancel') {
      stay();
      return void move.to({ ...home, i: v.i > 0.5 ? 1 : 0 });
    }
    if (axis === 'swipe') {
      const ahead = v.tx + speed.x * 0.15;
      if (Math.abs(ahead) > W * 0.3) go(ahead < 0 ? 1 : -1, speed.x);
      else move.to(home, { tx: speed.x });
    } else if (axis === 'leave') {
      const pulled = Math.abs(v.x) / (material ? 0.35 : 1);
      const onward = Math.sign(speed.x) === Math.sign(v.x) ? Math.abs(speed.x) : -Math.abs(speed.x);
      if (material ? pulled > 64 && onward > -250 : pulled + onward * 0.15 > W * 0.28)
        return close({ x: speed.x, y: speed.y });
      stay();
      move.to(home, { x: speed.x });
    } else if (axis === 'pull') {
      if (v.y + speed.y * 0.12 > 110) return close({ x: speed.x, y: speed.y });
      stay();
      move.to(home, { y: speed.y });
      if (wide() && (v.y < -30 || speed.y < -600)) toggleInfo(true);
    } else if (axis === 'info') {
      const open = v.i - (speed.y * 0.18) / panelHeight > 0.5;
      root.classList.remove('sbx-bare');
      root.classList.toggle('sbx-informed', open);
      move.to({ ...home, i: open ? 1 : 0 }, { i: -speed.y / panelHeight });
    } else {
      if (v.s < 0.82) return close();
      const s = clamp(v.s, 1, MAX_ZOOM);
      const limit = reach(s);
      const k = s / v.s;
      const rest = (value: number, push: number, most: number) =>
        s === 1 ? 0 : clamp(value * k + push * 0.12, -most, most);
      move.to(
        { ...home, s, x: rest(v.x, speed.x, limit.x), y: rest(v.y, speed.y, limit.y) },
        axis === 'pan' ? { x: speed.x, y: speed.y } : {},
      );
      root.classList.toggle('sbx-bare', s > 1.02);
    }
  }
  root.addEventListener('pointerup', lift, { signal });
  root.addEventListener('pointercancel', lift, { signal });
  root.addEventListener(
    'click',
    (event) => {
      if (!swallow) return;
      swallow = false;
      event.stopPropagation();
      event.preventDefault();
    },
    { capture: true, signal },
  );

  function zoomAt(x: number, y: number, s: number) {
    if (items[at]!.render) return;
    const r = rect();
    const v = move.now;
    const ox = x - r.x - r.w / 2;
    const oy = y - r.y - r.h / 2;
    const k = s / v.s;
    const limit = reach(s);
    move.to(
      s <= 1
        ? home
        : {
            ...home,
            s,
            i: 0,
            x: clamp(ox - (ox - v.x) * k, -limit.x, limit.x),
            y: clamp(oy - (oy - v.y) * k, -limit.y, limit.y),
          },
    );
    root.classList.toggle('sbx-bare', s > 1.02);
  }
  function tapped(event: PointerEvent, target: Element) {
    if (target.closest('button, a, input, .sbx-info')) return;
    if (move.now.i > 0.5) return toggleInfo(false);
    if (tap) {
      clearTimeout(tap);
      tap = 0;
      return zoomAt(event.clientX, event.clientY, move.now.s > 1.02 ? 1 : 2.6);
    }
    tap = window.setTimeout(() => {
      tap = 0;
      root.classList.toggle('sbx-bare');
    }, 230);
  }
  for (const type of ['gesturestart', 'gesturechange'])
    root.addEventListener(type, (event) => event.preventDefault(), { passive: false, signal });
  let turned = 0;
  root.addEventListener(
    'wheel',
    (event) => {
      if (panel.contains(event.target as Node) || strip.contains(event.target as Node)) return;
      event.preventDefault();
      const { s } = move.now;
      if (event.ctrlKey || s > 1.02)
        return zoomAt(event.clientX, event.clientY, clamp(s * Math.exp(-event.deltaY / 220), 1, MAX_ZOOM));
      if (Math.abs(event.deltaX) > 24 && performance.now() - turned > 450) {
        turned = performance.now();
        go(Math.sign(event.deltaX));
      }
    },
    { passive: false, signal },
  );

  // Keyboard -----------------------------------------------------------------------------------------------------------
  addEventListener(
    'keydown',
    (event) => {
      if (
        event.defaultPrevented ||
        !(root.contains(document.activeElement) || document.activeElement === document.body)
      )
        return;
      const act: Record<string, () => void> = {
        ArrowLeft: () => go(-1),
        ArrowRight: () => go(1),
        Escape: () => (move.now.i > 0.5 ? toggleInfo(false) : close()),
        i: () => toggleInfo(),
      };
      if (act[event.key] && !event.metaKey && !event.ctrlKey) {
        event.preventDefault();
        act[event.key]!();
      } else if (event.key === 'Tab') {
        const stops = [...root.querySelectorAll<HTMLElement>('button, a, input')].filter((element) =>
          element.checkVisibility({ visibilityProperty: true }),
        );
        const index = stops.indexOf(document.activeElement as HTMLElement);
        if (event.shiftKey ? index <= 0 : index === stops.length - 1) {
          event.preventDefault();
          stops.at(event.shiftKey ? -1 : 0)?.focus();
        }
      }
    },
    { signal },
  );
  addEventListener(
    'resize',
    () => {
      if (!wide()) {
        sided = false;
        root.classList.remove('sbx-sided');
      }
      build();
      refresh();
      move.set({ ...home, i: wide() ? 0 : move.now.i });
      layoutStrip();
      centreStrip(true);
    },
    { signal },
  );

  // Open ---------------------------------------------------------------------------------------------------------------
  const curve = springEasing(spring);
  root.style.setProperty('--sbx-move', `${Math.round(curve.duration)}ms ${curve.easing}`);
  if (options.infoOpen && wide() && options.info) {
    sided = true;
    root.classList.add('sbx-sided');
  }
  build();
  describe();
  const from = fromGrid();
  move.set({ ...home, ...(from ?? { s: 0.9 }), o: 0 });
  centreStrip(true);
  move.to(home, {}, () => root.classList.remove('sbx-moving'));
  setTimeout(() => closing || g || root.classList.remove('sbx-moving'), 220);
  closer.focus({ preventScroll: true });

  return {
    element: root,
    get index() {
      return at;
    },
    get isOpen() {
      return !closing;
    },
    go,
    toggleInfo,
    refresh,
    close: () => close(),
    destroy,
  };
}

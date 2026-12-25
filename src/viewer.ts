import { createArrow } from './back.js';
import { icons, make } from './dom.js';
import { createFilm } from './film.js';
import { canFloat, createFloater, type Source } from './float.js';
import type { Grid } from './grid.js';
import { dragTicks, listenForTaps, tick } from './haptics.js';
import { aimMenu, openMenu, pickAimed } from './menu.js';
import { createControls, createPlayer, type Player, playable } from './player.js';
import {
  clamp,
  createSprings,
  createTracker,
  mix,
  type Point,
  reducedMotion,
  rubberBand,
  type SpringOptions,
  soften,
  springEasing,
} from './spring.js';
import { toss } from './toss.js';
import type { DocumentView, Photo, ViewerAction, ViewerOptions } from './types.js';

const SLOP = 7;
const GAP = 28;
const WIDE = 900;
const SIDE = 342;
const PLAYER = 100;
/** Zoomed out to less than this, letting go puts the picture back in the grid. */
const LEAVE = 0.8;

interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

interface Slide {
  element: HTMLElement;
  rect: Rect;
  player: Player | null;
  document: DocumentView | null;
}

export interface Viewer {
  readonly element: HTMLElement;
  readonly index: number;
  readonly isOpen: boolean;
  go(direction: -1 | 1): void;
  /** Show or hide the details. */
  toggleInfo(open?: boolean): void;
  /** Let the current picture, GIF, video or document float over other apps. Call it straight from a tap. */
  float(): Promise<boolean>;
  /** Take the current item away, into a button. The same as `remove` for an action. */
  remove(commit: () => void, into: HTMLElement): Promise<void>;
  /** Take over changes to the grid's items, and go to one of them if you give its id. */
  sync(id?: string): void;
  /** Draw the details of the current picture again. */
  refresh(): void;
  close(): void;
  /** Remove it at once, without movement. */
  destroy(): void;
}

/** Open a picture of `grid` full screen. It grows out of its place and shrinks back into it. */
export function openViewer<T extends Photo>(grid: Grid<T>, options: ViewerOptions<T>): Viewer {
  let items = grid.items;
  const material = options.look === 'material';
  const shrinks = options.zoomToClose !== false;
  const pulls = options.pullToClose !== false;
  const leavesAtEnd = options.swipeToClose !== false;
  const most = Math.max(1, options.maxZoom ?? 4);
  const plays = options.autoplay !== false;
  const hasStrip = () => options.filmstrip !== false && items.length > 1;
  const spring: SpringOptions =
    options.spring ?? (material ? { response: 0.32, dampingRatio: 0.8 } : { response: 0.36 });
  const away = new AbortController();
  const { signal } = away;

  // The page of the viewer ---------------------------------------------------------------------------------------------
  listenForTaps();
  const root = make('div', 'flk-viewer flk-moving');
  root.dataset.look = options.look ?? 'glass';
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-modal', 'true');
  root.setAttribute('aria-label', 'Viewer');
  const button = (name: string, label: string, icon: string, act: () => void) => {
    const element = make('button', `flk-button ${name}`, icon);
    element.type = 'button';
    element.setAttribute('aria-label', label);
    element.addEventListener(
      'click',
      () => {
        tick();
        act();
      },
      { signal },
    );
    return element;
  };
  const veil = make('div', 'flk-veil');
  const stage = make('div', 'flk-stage');
  const heading = make('div', 'flk-title');
  const top = make('div', 'flk-top');
  const closer = button('flk-close', 'Back', icons.back, () => close());
  top.append(closer, heading);
  if (options.info) top.append(button('flk-info-button', 'Details', icons.info, () => toggleInfo()));
  else top.append(make('span'));
  const previous = button('flk-step flk-previous', 'Previous', icons.back, () => go(-1));
  const next = button('flk-step flk-next', 'Next', icons.next, () => go(1));
  const film = createFilm(items, (index, scrubbing) => land(index, scrubbing));
  const strip = film.element;
  const { onCapture } = options;
  const controls = createControls({
    look: options.look ?? 'glass',
    ...(onCapture && { onCapture: (blob: Blob) => onCapture(blob, items[at]!) }),
  });
  const tools = make('div', 'flk-tools');
  const buttons = new Map<ViewerAction<T>, HTMLElement>();
  /** Show which actions are on for this item. One that turns on gives a little jump. */
  function restate(jump = false) {
    const item = items[at];
    for (const [action, made] of buttons) {
      if (item && action.shown) made.hidden = !action.shown(item);
      if (!action.on || !item) continue;
      const on = action.on(item);
      if (jump && on && made.getAttribute('aria-pressed') === 'false' && !reducedMotion())
        made.firstElementChild?.animate(
          [{ scale: 1 }, { scale: 1.45, offset: 0.35 }, { scale: 0.9, offset: 0.7 }, { scale: 1 }],
          380,
        );
      made.setAttribute('aria-pressed', String(on));
    }
  }
  for (const place of ['start', 'middle', 'end'] as const) {
    const actions = (options.actions ?? []).filter((action) => (action.place ?? 'middle') === place);
    if (!actions.length) continue;
    const group = make('div', `flk-group flk-${place}`);
    for (const action of actions) {
      const made = button('', action.label, action.icon, () => {
        const item = items[at];
        if (!item) return;
        if (action.on) tick('success');
        action.run(
          item,
          { close: () => close(), float, canFloat: Boolean(floater), remove: (commit) => remove(commit, made) },
          made,
        );
        restate(true);
      });
      if (action.on) made.classList.add('flk-toggle');
      buttons.set(action, made);
      group.append(made);
    }
    tools.append(group);
  }
  const bottom = make('div', 'flk-bottom');
  const shelf = make('div', 'flk-shelf');
  bottom.append(controls.element, shelf);
  if (hasStrip()) bottom.append(strip);
  bottom.append(tools);
  const panel = make('div', 'flk-info');
  const details = make('div', 'flk-info-body');
  panel.append(make('div', 'flk-grabber'), details);
  root.append(veil, stage, previous, next, top, bottom);
  const scrim = make('div', 'flk-scrim');
  if (options.info) root.append(scrim, panel);
  document.body.append(root);

  const scrollbar = innerWidth - document.documentElement.clientWidth;
  const bodyStyle = { overflow: document.body.style.overflow, paddingRight: document.body.style.paddingRight };
  document.body.style.overflow = 'hidden';
  if (scrollbar) document.body.style.paddingRight = `${scrollbar}px`;

  // Picture in picture for everything that isn't a video.
  const floater = options.float && canFloat() ? createFloater(() => {}) : null;
  const floatable = (): Source | null => {
    const slide = slides.get(at);
    if (!slide || slide.player?.kind === 'video') return null;
    return slide.document?.element ?? slide.element.querySelector<HTMLElement>('canvas, img');
  };
  async function float(): Promise<boolean> {
    const video = slides.get(at)?.player?.element;
    if (video instanceof HTMLVideoElement)
      return video.requestPictureInPicture().then(
        () => true,
        () => false,
      );
    const source = floatable();
    return floater && source ? floater.show(source) : false;
  }
  // A tap on the title goes to the top of a document.
  heading.addEventListener('click', () => slides.get(at)?.document?.element.scrollTo({ top: 0, behavior: 'smooth' }), {
    signal,
  });

  // Where things go ----------------------------------------------------------------------------------------------------
  let at = clamp(options.index, 0, items.length - 1);
  let slides = new Map<number, Slide>();
  let W = 0;
  let H = 0;
  let panelHeight = 0;
  let sided = false;
  let closing = false;
  let gone = false;
  let pending = 0;
  const wide = () => innerWidth >= WIDE;
  const reading = items.some((item) => item.document);

  function seat(item: T): Rect {
    W = innerWidth - (sided ? SIDE : 0);
    H = innerHeight;
    const above = wide() ? 76 : 70;
    const below = (wide() ? 146 : 142) - (hasStrip() ? 0 : 56) + (playable(item) ? PLAYER : 0);
    const beside = wide() ? 76 : 0;
    const room = { w: W - beside * 2, h: H - above - below };
    // Something to read gets all the room there is, up to a comfortable width.
    if (item.document) {
      const reach = Math.min(W - (wide() ? 152 : 0), 1000);
      return { x: (W - reach) / 2, y: above - 6, w: reach, h: H - above - below - (reading ? 58 : 0) + 6 };
    }
    const ratio = item.width / item.height;
    const w = Math.min(room.w * (item.render ? 0.72 : 1), room.h * ratio);
    return { x: beside + (room.w - w) / 2, y: above + (room.h - w / ratio) / 2, w, h: w / ratio };
  }

  function createSlide(item: T): Omit<Slide, 'rect'> {
    const element = make('div', 'flk-slide');
    if (item.document) {
      const view = item.document(options.look ?? 'glass');
      if (shrinks) view.squeeze = squeeze;
      element.classList.add('flk-reading');
      element.append(view.element);
      return { element, player: null, document: view };
    }
    if (item.render) {
      const face = item.render('viewer');
      face.classList.add('flk-face');
      element.append(face);
      return { element, player: null, document: null };
    }
    if (playable(item)) {
      const player: Player = createPlayer(item, () => {
        if (slides.get(at)?.player !== player) return;
        controls.update();
        element.classList.toggle('flk-playing', player.playing);
      });
      const play = button('flk-play', 'Play', icons.play, () => player.play());
      element.append(player.element, play);
      return { element, player, document: null };
    }
    const image = make('img', 'flk-face');
    image.alt = item.alt ?? '';
    image.draggable = false;
    image.style.backgroundImage = `url("${item.thumb ?? item.src}")`;
    image.src = item.src;
    element.append(image);
    return { element, player: null, document: null };
  }

  /** Have the current picture and its neighbours, keeping the ones that are already there. */
  function build() {
    const wanted = new Map<number, Slide>();
    for (const index of [at - 1, at + 1, at]) {
      const item = items[index];
      if (!item) continue;
      const rect = seat(item);
      const { element, player, document: view } = slides.get(index) ?? createSlide(item);
      Object.assign(element.style, {
        left: `${rect.x}px`,
        top: `${rect.y}px`,
        width: `${rect.w}px`,
        height: `${rect.h}px`,
      });
      element.classList.toggle('flk-current', index === at);
      if (index !== at) player?.pause();
      if (!element.isConnected) stage.append(element);
      wanted.set(index, { element, rect, player, document: view });
    }
    for (const [index, { element, player, document: view }] of slides)
      if (!wanted.has(index)) {
        player?.destroy();
        view?.destroy();
        element.remove();
      }
    slides = wanted;
  }
  const rect = () => slides.get(at)!.rect;

  // Movement -----------------------------------------------------------------------------------------------------------
  // tx: the row of pictures. x, y, s: the current one. m: how much it is cut to its place in the grid. o: the
  // background. i: the details.
  const home = { tx: 0, x: 0, y: 0, s: 1, m: 0, o: 1 };
  const cut = { x: 0, y: 0, r: 0 };
  const corner = material ? 24 : 0;

  let shown = 0;
  let opened = false;
  function paint(v: Record<'tx' | 'x' | 'y' | 's' | 'm' | 'o' | 'i', number>) {
    const slide = slides.get(at);
    if (!slide) return;
    const info = wide() ? 0 : clamp(v.i, -0.2, 1.2);
    const place = (r: Rect) => {
      // With the details open the picture sits above them, smaller if it has to be.
      const under = options.infoUnder ?? 0;
      const room = H - panelHeight + (under || -24);
      const scale = Math.min(1, (room - 56) / r.h);
      const middle = under ? room - (r.h * scale) / 2 : (56 + room) / 2;
      return { y: middle - (r.y + r.h / 2), s: scale };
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
    if (v.tx !== shown && !removing) {
      shown = v.tx;
      film.follow(at - v.tx / (W + GAP));
    }
    veil.style.opacity = String(clamp(v.o, 0, 1));
    if (!wide()) {
      panel.style.transform = `translateY(${(1 - v.i) * panelHeight}px)`;
      bottom.style.opacity = String(clamp(1 - v.i * 2.5, 0, 1));
      bottom.style.visibility = v.i > 0.4 ? 'hidden' : '';
      panel.style.visibility = v.i > 0.001 ? 'visible' : 'hidden';
      scrim.style.opacity = String(clamp(v.i, 0, 1) * clamp(v.o, 0, 1));
      const is = v.i > 0.001;
      if (is || opened) options.onInfo?.(panel, is ? Math.min(v.i, 1) : 0);
      opened = is;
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

  // Going from one to the next -----------------------------------------------------------------------------------------
  function describe(scrubbing = false) {
    const item = items[at]!;
    const text = options.title?.(item, at, items.length) ?? { title: `${at + 1} of ${items.length}` };
    heading.replaceChildren(Object.assign(make('span'), { textContent: text.title }));
    if (text.detail) heading.append(Object.assign(make('small'), { textContent: text.detail }));
    previous.hidden = at === 0;
    next.hidden = at === items.length - 1;
    grid.hide(at);
    grid.reveal(at);
    refresh();
    restate();
    const player = slides.get(at)?.player ?? null;
    controls.show(player, item);
    const view = slides.get(at)?.document;
    // Files scroll and can be selected, so they need their own touches. So may whatever an app draws itself.
    feel.enable(!view && !items[at]?.render);
    shelf.replaceChildren(...(view?.controls ? [view.controls] : []));
    if (!scrubbing) {
      if (plays) player?.play();
      view?.show?.();
    }
    if (floater?.active) {
      const source = floatable();
      if (source instanceof HTMLImageElement && !source.complete)
        source.addEventListener('load', () => source === floatable() && floater.update(source), { once: true });
      else floater.update(source);
    }
    options.onIndex?.(at, item);
  }
  function refresh() {
    restate(true);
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
  /** Take over the grid's items after they changed, keeping the slides that are still there. */
  function sync(id?: string) {
    if (closing) return;
    const kept = new Map([...slides].map(([index, slide]) => [items[index]!.id, slide]));
    const now = items[at]?.id;
    items = grid.items;
    if (!items.length) return destroy();
    const found = items.findIndex((item) => item.id === (id ?? now));
    at = found >= 0 ? found : clamp(at, 0, items.length - 1);
    pending = 0;
    slides = new Map(
      items.flatMap((item, index) => {
        const slide = kept.get(item.id);
        kept.delete(item.id);
        return slide ? [[index, slide] as const] : [];
      }),
    );
    for (const { element, player, document: view } of kept.values()) {
      player?.destroy();
      view?.destroy();
      element.remove();
    }
    strip.hidden = items.length < 2;
    build();
    film.setItems(items, at);
    shown = Number.NaN;
    move.set({ ...home, i: move.now.i });
    describe();
  }
  let removing = false;
  async function remove(commit: () => void, into: HTMLElement) {
    settle();
    const slide = slides.get(at);
    if (removing || closing || !slide) return;
    removing = true;
    slide.player?.pause();
    const from = slide.element.getBoundingClientRect();
    const last = at === items.length - 1;
    const only = items.length === 1;
    // What falls is a copy, so the real one can go right away and the next can come in while it's still falling.
    const copy = slide.element.cloneNode(true) as HTMLElement;
    const drawn = slide.element.querySelectorAll('canvas');
    copy.querySelectorAll('canvas').forEach((canvas, i) => canvas.getContext('2d')?.drawImage(drawn[i]!, 0, 0));
    for (const extra of copy.querySelectorAll('.flk-play')) extra.remove();
    copy.classList.add('flk-viewer');
    copy.dataset.look = root.dataset.look ?? '';
    const falling = toss([{ element: copy, from }], into);
    slide.element.style.visibility = 'hidden';
    if (only) {
      await falling;
      removing = false;
      veil.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 200 });
      commit();
      return destroy();
    }
    grid.hide(null);
    commit();
    sync(items[last ? at - 1 : at + 1]!.id);
    // The next one was waiting on the right, or on the left after the last.
    move.set({ ...home, tx: (last ? -1 : 1) * (W + GAP) });
    move.to(home, {}, () => {
      removing = false;
    });
    film.follow(at);
    await falling;
  }

  let resting = 0;
  /** Go straight to a picture. While scrubbing along the strip, videos wait until it stops. */
  function land(index: number, scrubbing: boolean) {
    if (index === at || !items[index] || closing) return;
    pending = 0;
    at = index;
    if (scrubbing) tick();
    build();
    shown = 0;
    move.set({ ...home, i: move.now.i });
    describe(scrubbing);
    if (!scrubbing) film.glide(at);
    clearTimeout(resting);
    if (scrubbing)
      resting = window.setTimeout(() => {
        if (closing) return;
        if (plays) slides.get(at)?.player?.play();
        slides.get(at)?.document?.show?.();
      }, 260);
  }

  function toggleInfo(open?: boolean) {
    if (!options.info || closing) return;
    if (wide()) {
      const on = open ?? !sided;
      if (on === sided) return;
      const before = rect();
      sided = on;
      root.classList.toggle('flk-sided', sided);
      build();
      const after = rect();
      move.set({
        ...home,
        x: before.x + before.w / 2 - after.x - after.w / 2,
        y: before.y + before.h / 2 - after.y - after.h / 2,
        s: before.w / after.w,
      });
      move.to(home);
      film.measure();
      return;
    }
    const on = open ?? move.now.i < 0.5;
    root.classList.remove('flk-bare');
    root.classList.toggle('flk-informed', on);
    move.to({ ...home, i: on ? 1 : 0 });
  }

  function close(speeds: Partial<Record<'x' | 'y', number>> = {}) {
    if (closing) return;
    settle();
    closing = true;
    slides.get(at)?.player?.pause();
    root.classList.add('flk-moving');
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
    clearTimeout(resting);
    clearTimeout(holding);
    clearTimeout(squeezed);
    for (const { player, document: view } of slides.values()) {
      player?.destroy();
      view?.destroy();
    }
    controls.destroy();
    feel.destroy();
    floater?.close();
    film.destroy();
    arrow?.hide();
    grid.hide(null);
    if (opened) options.onInfo?.(panel, 0);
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
    /** Follows the size, in thousandths. */
    sizes: ReturnType<typeof createTracker>;
    tracker: ReturnType<typeof createTracker>;
    moved: boolean;
    target: Element;
    /** Letting go now would do something. */
    ready: boolean;
  }
  // A tick at the point where letting go starts to mean something, and another when it stops.
  const feel = dragTicks(stage);
  function turn(ready: boolean) {
    if (!g || g.ready === ready) return;
    g.ready = ready;
    feel.tick(ready ? 'medium' : 'light');
  }
  const fingers = new Map<number, Point>();
  let g: Gesture | null = null;
  /** More than one finger took part, so it can't be a tap. */
  let several = false;
  let tap = 0;
  let swallow = false;
  let holding = 0;
  /** The finger that opened a menu by holding, and can slide on to a choice. */
  let sliding = 0;
  let fast: { player: Player; rate: number } | null = null;
  const slow = () => {
    clearTimeout(holding);
    if (!fast) return false;
    fast.player.rate = fast.rate;
    fast = null;
    root.classList.remove('flk-fast');
    return true;
  };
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
  /** How much of the background there still is for a picture zoomed out to `s`. */
  const seen = (s: number) => 1 - clamp((1 - s) / 0.55, 0, 0.9);
  /** Give the picture the size `s`, with what was under the fingers at `from` still under them. */
  function stretch(v: ReturnType<typeof grab>, from: Point, now: Point, s: number) {
    const r = rect();
    const ox = from.x - r.x - r.w / 2;
    const oy = from.y - r.y - r.h / 2;
    const k = s / v.s;
    move.set({
      ...v,
      s,
      x: ox + now.x - from.x - (ox - v.x) * k,
      y: oy + now.y - from.y - (oy - v.y) * k,
      o: shrinks ? seen(s) : 1,
    });
    root.classList.toggle('flk-moving', shrinks && s < 0.97);
  }
  /** Whether letting go of something this small, at this speed, puts it back in the grid. */
  const leaves = (s: number, sizes: ReturnType<typeof createTracker>) =>
    shrinks && s < 1 && s + (sizes.speed().x / 1000) * 0.12 < LEAVE;
  /** The fingers that make a file smaller than it usually is. */
  let squeezing: { v: ReturnType<typeof grab>; from: Point; sizes: ReturnType<typeof createTracker> } | null = null;
  function squeeze(scale: number | null, at?: Point) {
    if (closing) return;
    if (scale !== null && at) {
      if (!squeezing) {
        settle();
        clearTimeout(holding);
        fingers.clear();
        g = null;
        swallow = true;
        squeezing = { v: { ...grab(), ...home }, from: at, sizes: createTracker() };
      }
      const s = soften(scale, 0.3, 1, 0.3);
      if (s < LEAVE !== move.now.s < LEAVE) tick();
      squeezing.sizes.add(s * 1000, 0);
      return stretch(squeezing.v, squeezing.from, at, s);
    }
    if (!squeezing) return;
    const { sizes } = squeezing;
    squeezing = null;
    if (leaves(move.now.s, sizes)) return close();
    root.classList.remove('flk-moving');
    move.to(home);
  }
  const reach = (s: number) => ({ x: Math.max(0, (rect().w * s - W) / 2), y: Math.max(0, (rect().h * s - H) / 2) });
  function begin(target: Element, moved = false) {
    const v = grab();
    const two = fingers.size > 1;
    const axis: Axis | null = two && !items[at]!.document ? 'pinch' : v.s > 1.02 ? 'pan' : null;
    g = {
      ...centre(),
      v,
      axis,
      spread: two ? spread() : 0,
      sizes: createTracker(),
      tracker: createTracker(),
      moved,
      target,
      ready: v.i > 0.5,
    };
  }
  root.addEventListener(
    'pointerdown',
    (event) => {
      swallow = false;
      const target = event.target as Element;
      if (closing || event.button || strip.contains(target) || target.closest('.flk-track, .flk-shelf')) return;
      // With a mouse, dragging over text selects it.
      if (event.pointerType === 'mouse' && target.closest('.flk-doc')) return;
      if (wide() && panel.contains(target)) return;
      if (details.contains(target) && details.scrollHeight > details.clientHeight + 1) return;
      settle();
      fingers.set(event.pointerId, { x: event.clientX, y: event.clientY });
      several = fingers.size > 1;
      begin(target, g?.moved);
      // Holding a video plays it at double speed.
      slow();
      const player = slides.get(at)?.player;
      if (player?.playing && fingers.size === 1 && !target.closest('button'))
        holding = window.setTimeout(() => {
          fast = { player, rate: player.rate };
          player.rate = 2;
          root.classList.add('flk-fast');
          feel.tick('medium');
        }, 380);
      else if (event.pointerType !== 'mouse' && fingers.size === 1 && g?.v.s === 1)
        holding = window.setTimeout(() => {
          if (!fingers.size || g?.moved || !offer(target, event)) return;
          feel.tick('medium');
          swallow = true;
          fingers.clear();
          g = null;
          sliding = event.pointerId;
        }, 420);
    },
    { signal },
  );
  root.addEventListener(
    'pointermove',
    (event) => {
      if (event.pointerId === sliding) return void aimMenu(event.clientX, event.clientY, feel.tick);
      if (!fingers.has(event.pointerId) || !g) return;
      // A file does its own pinching.
      if (several && items[at]!.document) return;
      fingers.set(event.pointerId, { x: event.clientX, y: event.clientY });
      const c = centre();
      let dx = c.x - g.x;
      let dy = c.y - g.y;
      g.tracker.add(c.x, c.y);
      if (!g.moved) {
        if (fast || (Math.hypot(dx, dy) < SLOP && g.axis !== 'pinch')) return;
        clearTimeout(holding);
        // From here on it's a gesture, so whatever is under the finger shouldn't also be pressed.
        g.moved = swallow = true;
        for (const id of fingers.keys()) if (!root.hasPointerCapture(id)) root.setPointerCapture(id);
      }
      if (!g.axis) {
        const sideways = Math.abs(dx) > Math.abs(dy);
        const last = (dx > 0 && at === 0) || (dx < 0 && at === items.length - 1);
        if (sideways) g.axis = last && leavesAtEnd && g.v.i < 0.5 ? 'leave' : 'swipe';
        else g.axis = !wide() && options.info && (dy < 0 || g.v.i > 0.02) ? 'info' : 'pull';
        g.x = c.x;
        g.y = c.y;
        dx = dy = 0;
        if (g.axis === 'leave' && material) arrow = createArrow(root);
      }
      const { v } = g;
      if (g.axis === 'pinch') {
        const raw = (v.s * spread()) / g.spread;
        // Smaller than the screen it stays in the fingers, on its way back to the grid.
        const least = shrinks ? 0.3 : 1;
        const s = raw > most ? most + rubberBand(raw - most, most) : soften(raw, least, most, 0.3);
        stretch(v, g, c, s);
        g.sizes.add(s * 1000, 0);
        // The end of the zoom, or small enough to go back.
        turn(raw > most || (shrinks && s < LEAVE));
      } else if (g.axis === 'pan') {
        const limit = reach(v.s);
        move.set({ ...v, x: soften(v.x + dx, -limit.x, limit.x, W), y: soften(v.y + dy, -limit.y, limit.y, H) });
      } else if (g.axis === 'swipe') {
        const end = (v.tx + dx > 0 && at === 0) || (v.tx + dx < 0 && at === items.length - 1);
        move.set({ ...v, tx: end ? rubberBand(v.tx + dx, W) : v.tx + dx });
        turn(!end && Math.abs(v.tx + dx) > W * 0.3);
      } else if (g.axis === 'leave') {
        // Past the last picture there is only the way back: it lets go of the screen and shows the grid behind it.
        const amount = Math.min(1, Math.abs(dx) / W);
        root.classList.add('flk-moving');
        move.set({
          ...v,
          x: material ? dx * 0.35 : dx,
          y: dy * 0.5,
          s: 1 - amount * (material ? 0.22 : 0.3),
          o: 1 - amount * 1.1,
        });
        // The arrow ticks by itself.
        if (arrow) arrow.show(dx > 0 ? 'left' : 'right', c.y, Math.abs(dx), Math.abs(dx) > 64);
        else turn(Math.abs(dx) > W * 0.28);
      } else if (g.axis === 'info') {
        const i = v.i - dy / panelHeight;
        move.set({ ...v, i: soften(i, 0, 1, 1) });
        turn(i > 0.5);
      } else {
        const down = pulls ? Math.max(0, dy) : 0;
        root.classList.toggle('flk-moving', down > 12);
        move.set({
          ...v,
          y: down || rubberBand(dy, H * 0.4),
          x: down ? dx : 0,
          s: 1 - Math.min(0.4, down / H / 1.3),
          o: 1 - Math.min(0.9, down / H / 0.55),
        });
        turn(down > 110);
      }
    },
    { signal },
  );
  function lift(event: PointerEvent) {
    if (event.pointerId === sliding) {
      sliding = 0;
      if (event.type !== 'pointerup') return;
      aimMenu(event.clientX, event.clientY, feel.tick);
      pickAimed();
      return;
    }
    if (!fingers.delete(event.pointerId) || !g) return;
    // Fingers never leave at the same moment. With the picture zoomed out, the first one to go decides.
    if (g.axis === 'pinch' && move.now.s < 1) fingers.clear();
    if (fingers.size) return begin(g.target, g.moved);
    const { axis, moved, tracker, sizes, target, ready } = g;
    const speed = tracker.speed();
    const v = move.now;
    g = null;
    arrow?.hide();
    arrow = null;
    if (slow()) return;
    // The browser took over, to scroll a document.
    if (!moved && event.type === 'pointercancel') return;
    if (!moved) return several ? undefined : tapped(event, target);
    // A quick flick does it without ever reaching that point, so it ticks as it leaves.
    const flick = () => ready || feel.release('medium');
    const stay = () => root.classList.remove('flk-moving');
    if (event.type === 'pointercancel') {
      stay();
      return void move.to({ ...home, i: v.i > 0.5 ? 1 : 0 });
    }
    if (axis === 'swipe') {
      const ahead = v.tx + speed.x * 0.15;
      if (Math.abs(ahead) > W * 0.3) {
        if (items[at + (ahead < 0 ? 1 : -1)]) flick();
        go(ahead < 0 ? 1 : -1, speed.x);
      } else move.to(home, { tx: speed.x });
    } else if (axis === 'leave') {
      const pulled = Math.abs(v.x) / (material ? 0.35 : 1);
      const onward = Math.sign(speed.x) === Math.sign(v.x) ? Math.abs(speed.x) : -Math.abs(speed.x);
      if (material ? pulled > 64 && onward > -250 : pulled + onward * 0.15 > W * 0.28) {
        if (!material) flick();
        return close({ x: speed.x, y: speed.y });
      }
      stay();
      move.to(home, { x: speed.x });
    } else if (axis === 'pull') {
      if (pulls && v.y + speed.y * 0.12 > 110) {
        flick();
        return close({ x: speed.x, y: speed.y });
      }
      stay();
      move.to(home, { y: speed.y });
      if (wide() && (v.y < -30 || speed.y < -600)) toggleInfo(true);
    } else if (axis === 'info') {
      const open = v.i - (speed.y * 0.18) / panelHeight > 0.5;
      if (open !== ready) feel.release('medium');
      root.classList.remove('flk-bare');
      root.classList.toggle('flk-informed', open);
      move.to({ ...home, i: open ? 1 : 0 }, { i: -speed.y / panelHeight });
    } else {
      if (leaves(v.s, sizes)) {
        flick();
        return close({ x: speed.x, y: speed.y });
      }
      stay();
      const s = clamp(v.s, 1, most);
      const limit = reach(s);
      const k = s / v.s;
      const rest = (value: number, push: number, most: number) =>
        s === 1 ? 0 : clamp(value * k + push * 0.12, -most, most);
      move.to(
        { ...home, s, x: rest(v.x, speed.x, limit.x), y: rest(v.y, speed.y, limit.y) },
        axis === 'pan' ? { x: speed.x, y: speed.y } : {},
      );
      root.classList.toggle('flk-bare', s > 1.02);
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
    if (items[at]!.render || items[at]!.document) return;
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
    root.classList.toggle('flk-bare', s > 1.02);
  }
  function tapped(event: PointerEvent, target: Element) {
    // On an iPhone the switch for the ticks lies over the play button.
    const play = slides.get(at)?.element.querySelector('.flk-play')?.getBoundingClientRect();
    const { clientX: x, clientY: y } = event;
    const paused = slides.get(at)?.player?.playing === false;
    if (paused && play && stage.contains(target) && !target.closest('button')) {
      if (x > play.left && x < play.right && y > play.top && y < play.bottom) {
        feel.release();
        return void slides.get(at)?.player?.play();
      }
    }
    const covered = stage.contains(target) && target instanceof HTMLInputElement;
    if ((!covered && target.closest('button, a, input, .flk-info')) || getSelection()?.type === 'Range') return;
    if (move.now.i > 0.5) return toggleInfo(false);
    if (tap) {
      clearTimeout(tap);
      tap = 0;
      feel.release('light');
      return zoomAt(event.clientX, event.clientY, move.now.s > 1.02 ? 1 : Math.min(2.6, most));
    }
    tap = window.setTimeout(() => {
      tap = 0;
      root.classList.toggle('flk-bare');
    }, 230);
  }
  for (const type of ['gesturestart', 'gesturechange'])
    root.addEventListener(type, (event) => event.preventDefault(), { passive: false, signal });
  /** The menu for the picture itself. */
  function offer(target: Element, { clientX: x, clientY: y }: MouseEvent): boolean {
    const item = items[at];
    if (!options.menu || !item || closing || target.closest('.flk-doc, button, .flk-info, .flk-bottom, .flk-top'))
      return false;
    const { menu } = options;
    openMenu(stage, item.alt ?? item.id, root.dataset.look ?? 'glass', () => menu(item), undefined, { x, y });
    return true;
  }
  root.addEventListener(
    'contextmenu',
    (event) => {
      const target = event.target as Element;
      if (
        (event as PointerEvent).pointerType === 'mouse'
          ? offer(target, event)
          : !target.closest(stage.contains(target) ? '.flk-doc' : '.flk-doc, input')
      )
        event.preventDefault();
    },
    { signal },
  );
  let turned = 0;
  let squeezed = 0;
  root.addEventListener(
    'wheel',
    (event) => {
      if ((event.target as Element).closest('.flk-info, .flk-strip, .flk-shelf, .flk-doc')) return;
      event.preventDefault();
      if (closing) return;
      const { s } = move.now;
      // Zooming out of a whole picture leads back to the grid, once the wheel or the trackpad stops.
      const smaller = s * Math.exp(-clamp(event.deltaY, -40, 40) / 160);
      if (shrinks && event.ctrlKey && (squeezed ? smaller < 1 : s <= 1.001 && event.deltaY > 0)) {
        settle();
        const to = Math.max(0.3, smaller);
        root.classList.add('flk-moving');
        move.set({ ...move.now, s: to, o: seen(to) });
        clearTimeout(squeezed);
        squeezed = window.setTimeout(() => {
          squeezed = 0;
          if (move.now.s < LEAVE) return close();
          root.classList.remove('flk-moving');
          move.to(home);
        }, 160);
        return;
      }
      if (event.ctrlKey || s > 1.02)
        return zoomAt(event.clientX, event.clientY, clamp(s * Math.exp(-event.deltaY / 220), 1, most));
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
      for (const [action, made] of buttons) if (action.key && !made.hidden) act[action.key] = () => made.click();
      const player = slides.get(at)?.player;
      if (
        player &&
        !(document.activeElement instanceof HTMLButtonElement && event.key === ' ' && document.activeElement !== closer)
      )
        Object.assign(act, {
          ' ': controls.toggle,
          k: controls.toggle,
          ',': () => player.step(-1),
          '.': () => player.step(1),
          j: () => player.seek(player.time - 10),
          l: () => player.seek(player.time + 10),
          m: () => {
            player.muted = !player.muted;
            controls.update();
          },
        });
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
        root.classList.remove('flk-sided');
      }
      build();
      refresh();
      move.set({ ...home, i: wide() ? 0 : move.now.i });
      film.measure();
    },
    { signal },
  );

  // Open ---------------------------------------------------------------------------------------------------------------
  const curve = springEasing(spring);
  root.style.setProperty('--flk-move', `${Math.round(curve.duration)}ms ${curve.easing}`);
  if (options.infoOpen && wide() && options.info) {
    sided = true;
    root.classList.add('flk-sided');
  }
  build();
  describe();
  const from = options.instant ? home : fromGrid();
  move.set({ ...home, ...(from ?? { s: 0.9 }), o: options.instant ? 1 : 0 });
  if (options.instant) root.classList.remove('flk-moving');
  film.measure();
  film.follow(at);
  move.to(home, {}, () => root.classList.remove('flk-moving'));
  setTimeout(() => closing || g || root.classList.remove('flk-moving'), 220);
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
    float,
    remove,
    sync,
    refresh,
    close: () => close(),
    destroy,
  };
}

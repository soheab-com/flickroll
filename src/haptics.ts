// Small ticks under the finger.
//
// Android has an API for it. iPhones don't: the only tick a page can cause there is the one Safari plays when a real tap
// flips a switch. So while a finger lifts from a button, an invisible label goes under it, inside that button. If what
// the tap does asks for a tick, the label gets a hidden switch, and the same tap flips it. The idea is described at
// https://github.com/ilyassesalama/vibration. It means one tick per tap, and none while holding or scrolling.
//
// Dragging over something that is only for dragging can tick more often. There a real, wide switch lies under the finger,
// and moving it so that the finger is suddenly on its other half flips it. That is how https://github.com/tijnjh/ios-haptics
// (MIT) does it, including the short wait Safari needs before it takes the touch for a drag.

export type Tick = 'light' | 'medium' | 'heavy' | 'success';

const PATTERNS: Record<Tick, number | number[]> = { light: 6, medium: 12, heavy: 22, success: [8, 60, 18] };
/** Things the browser itself acts on. A label inside them takes that over, so they are left alone. Links are handled. */
const NATIVE = 'summary, [popovertarget], [commandfor], form button:not([type="button"])';
const PRESS = 'flk-press';
const TAPPABLE = 'button, [role="button"], [role="checkbox"], [role="switch"], a[href], .flk-header-names';

let allowed = true;
let label: HTMLLabelElement | null = null;
let listening = false;
/** True while the click of a tap is being handled: the only moment an iPhone allows a tick. */
let tapping = false;

const hasSwitch = () => typeof HTMLInputElement !== 'undefined' && 'switch' in HTMLInputElement.prototype;
const canVibrate = () => typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function';

/** Turn all ticks on or off, for a setting. */
export function setHaptics(on: boolean) {
  allowed = on;
}

function drop() {
  label?.remove();
  label = null;
}

function relay(event: TouchEvent) {
  drop();
  const touch = event.changedTouches[0];
  if (!allowed || !touch || event.touches.length || event.defaultPrevented) return;
  const under = document.elementFromPoint(touch.clientX, touch.clientY);
  // It has a switch of its own, which the tap flips by itself.
  if (under?.classList.contains(PRESS)) return;
  const target = under?.closest<HTMLElement>(TAPPABLE);
  if (!target || target.matches(NATIVE) || target.closest('[data-flickroll-no-haptics]')) return;
  const made = document.createElement('label');
  made.setAttribute('aria-hidden', 'true');
  const [x, y] = [touch.clientX - 24, touch.clientY - 24];
  made.style.cssText = `position:fixed;left:${x}px;top:${y}px;width:48px;height:48px;z-index:2147483647;opacity:0;-webkit-tap-highlight-color:transparent`;
  target.append(made);
  // Inside something that is moved or contained, "fixed" is relative to that instead of the screen.
  const got = made.getBoundingClientRect();
  if (Math.abs(got.left - x) > 0.5 || Math.abs(got.top - y) > 0.5) {
    made.style.left = `${x - (got.left - x)}px`;
    made.style.top = `${y - (got.top - y)}px`;
  }
  label = made;
  setTimeout(() => made === label && drop(), 500);
}

/** Get ready for ticks. Everything in Flickroll that is mounted does this by itself. */
export function listenForTaps() {
  if (listening || typeof document === 'undefined' || canVibrate() || !hasSwitch()) return;
  listening = true;
  document.addEventListener('touchend', relay, { capture: true, passive: true });
  document.addEventListener(
    'click',
    (event) => {
      tapping = event.isTrusted;
      // After everything that listens to this click has run.
      setTimeout(() => {
        tapping = false;
        const link = label?.firstChild && !event.defaultPrevented ? label.closest('a') : null;
        drop();
        // The switch got the tap, so the browser didn't follow the link. A copy does, without the click counting twice.
        (link?.cloneNode() as HTMLAnchorElement | undefined)?.click();
      });
    },
    { capture: true },
  );
}

/** Play a tick. Returns whether one can play right now. */
export function tick(kind: Tick = 'light'): boolean {
  if (!allowed) return false;
  if (canVibrate()) return navigator.vibrate(PATTERNS[kind]);
  if (!tapping || !label || label.firstChild) return false;
  const flip = document.createElement('input');
  flip.type = 'checkbox';
  flip.setAttribute('switch', '');
  flip.tabIndex = -1;
  flip.style.cssText = 'position:absolute;opacity:0;pointer-events:none';
  // Flipping it is a click too, and that one isn't meant for the button.
  flip.addEventListener('click', (event) => event.stopPropagation());
  label.append(flip);
  return true;
}

export interface DragTicks {
  /** Tick now, while the finger is down. */
  tick(kind?: Tick): void;
  /** Tick as the finger lifts: call it from `pointerup`, for a tap or a flick too quick to tick on the way. */
  release(kind?: Tick): void;
  /** Step aside, for something under it that needs its own touches. */
  enable(on: boolean): void;
  destroy(): void;
}

const SETTLE_MS = 225;

/**
 * Ticks during a drag over an element. On iPhones it lies on top of the element and takes its touches, so use it only on
 * something that is just for dragging, like a scrubber. Pointer events still reach the element, because they bubble.
 */
export function dragTicks(element: HTMLElement): DragTicks {
  if (canVibrate() || !hasSwitch()) {
    const play = (kind?: Tick) => void tick(kind);
    return { tick: play, release: play, enable: () => {}, destroy: () => {} };
  }
  const cover = document.createElement('div');
  cover.setAttribute('aria-hidden', 'true');
  cover.style.cssText = 'position:absolute;z-index:2;inset:-6px 0;overflow:clip;opacity:.01;pointer-events:none';
  const flip = document.createElement('input');
  flip.type = 'checkbox';
  flip.tabIndex = -1;
  flip.setAttribute('switch', '');
  // Four times as wide as the element, so a whole half of it fits under the finger wherever that is.
  flip.style.cssText =
    'position:absolute;margin:0;top:0;width:400%;height:100%;direction:ltr;pointer-events:auto;touch-action:none';
  cover.append(flip);
  element.append(cover);
  let right = false;
  let down = 0;
  let flipped = false;
  let timer = 0;
  /** It has moved, but the finger hasn't since, and only that makes it tick. Moving it back now would undo it. */
  let due = false;
  const lie = (on: boolean) => {
    right = on;
    flip.style.left = on ? '-286%' : '-14%';
  };
  const move = () => {
    timer = 0;
    if (!down) return;
    lie(!right);
    // Safari has to notice that it moved.
    flip.getBoundingClientRect();
    flipped = due = true;
  };
  const away = new AbortController();
  const { signal } = away;
  flip.addEventListener('click', (event) => event.stopPropagation(), { signal });
  flip.addEventListener(
    'touchstart',
    (event) => {
      clearTimeout(timer);
      timer = 0;
      down = event.touches.length === 1 && allowed ? performance.now() : 0;
      flipped = due = false;
      lie(flip.checked);
    },
    { passive: true, signal },
  );
  flip.addEventListener(
    'touchmove',
    () => {
      due = false;
    },
    { passive: true, signal },
  );
  const lift = (event: TouchEvent) => {
    // Too quick for the tick that was waiting: letting go plays it instead.
    if (timer && event.type === 'touchend') flipped = true;
    clearTimeout(timer);
    timer = 0;
    // Without this, letting go would flip it once more, and tick for nothing.
    if (!flipped && event.cancelable) event.preventDefault();
    down = 0;
    requestAnimationFrame(() => lie(flip.checked));
  };
  flip.addEventListener('touchend', lift, { passive: false, signal });
  flip.addEventListener('touchcancel', lift, { passive: false, signal });
  lie(false);
  return {
    release() {
      // Letting the touch go through flips the switch, which is a tick.
      if (down && allowed) flipped = true;
    },
    enable(on) {
      cover.style.display = on ? '' : 'none';
    },
    tick() {
      if (!down || timer || due || !allowed) return;
      const wait = SETTLE_MS - (performance.now() - down);
      if (wait > 0) timer = window.setTimeout(move, wait);
      else move();
    },
    destroy() {
      away.abort();
      clearTimeout(timer);
      cover.remove();
    },
  };
}

export interface PressTicks {
  /** The switch for one thing that can be held, to put inside it. Null where none is needed. */
  cover(): HTMLElement | null;
  /** Tick now. While a finger holds something with a switch in it, this works on iPhones too. */
  tick(kind?: Tick): void;
  /** Whether a finger's moves have to reach the switch, so they can't be cancelled to stop the page from scrolling. */
  readonly listening: boolean;
}

const WIDE = 4000;
/** Set when switches turn out to stop the page from scrolling. Scrolling matters more than ticks. */
let blocked = false;

/**
 * Ticks while something in a scrolling page is held and the finger slides on. On iPhones everything that can be held has
 * an invisible switch in it from the start, because a touch belongs to what was under it when it began. Safari gives a
 * switch the finger after 200 ms, so a normal swipe still scrolls. It ticks on the first move after `tick()`.
 */
export function pressTicks(root: HTMLElement, scroller: () => Element, signal: AbortSignal): PressTicks {
  let held: HTMLInputElement | null = null;
  let since = 0;
  let start = { x: 0, y: 0, scroll: 0 };
  /** It moved right away, so it was meant to scroll. */
  let swipe = false;
  let at = { x: 0, y: 0 };
  let right = false;
  let due = false;
  let timer = 0;
  const lie = (on: boolean) => {
    if (!held) return;
    right = on;
    const { left } = held.parentElement!.getBoundingClientRect();
    held.style.left = `${at.x - left - WIDE * (on ? 0.85 : 0.15)}px`;
    held.getBoundingClientRect();
  };
  const flip = () => {
    timer = 0;
    lie(!right);
    due = true;
  };
  if (!canVibrate() && hasSwitch()) {
    root.addEventListener(
      'touchstart',
      (event) => {
        clearTimeout(timer);
        timer = 0;
        const target = event.target as Element;
        held = null;
        if (!allowed || event.touches.length !== 1 || !target.classList.contains(PRESS)) return;
        held = target as HTMLInputElement;
        since = performance.now();
        at = { x: event.touches[0]!.clientX, y: event.touches[0]!.clientY };
        start = { ...at, scroll: scroller().scrollTop };
        due = swipe = false;
        lie(held.checked);
      },
      { capture: true, passive: true, signal },
    );
    root.addEventListener(
      'touchmove',
      (event) => {
        due = false;
        at = { x: event.touches[0]!.clientX, y: event.touches[0]!.clientY };
        if (Math.abs(at.y - start.y) > 8 && performance.now() - since < SETTLE_MS) swipe = true;
      },
      { capture: true, passive: true, signal },
    );
    const lift = (event: TouchEvent) => {
      clearTimeout(timer);
      timer = 0;
      if (!held) return;
      held = null;
      // A quick swipe up or down that moved nothing, though there was somewhere to go.
      const moved = start.y - at.y;
      const box = scroller();
      const room = moved > 0 ? box.scrollHeight - box.clientHeight - start.scroll : start.scroll;
      if (
        !swipe ||
        event.type !== 'touchend' ||
        Math.abs(moved) < 40 ||
        room < 40 ||
        Math.abs(at.x - start.x) > Math.abs(moved)
      )
        return;
      requestAnimationFrame(() => {
        if (Math.abs(box.scrollTop - start.scroll) > 1) return;
        blocked = true;
        for (const cover of document.querySelectorAll(`.${PRESS}`)) cover.remove();
      });
    };
    root.addEventListener('touchend', lift, { capture: true, passive: true, signal });
    root.addEventListener('touchcancel', lift, { capture: true, passive: true, signal });
  }
  return {
    cover() {
      if (blocked || canVibrate() || !hasSwitch()) return null;
      const cover = document.createElement('input');
      cover.type = 'checkbox';
      cover.className = PRESS;
      cover.tabIndex = -1;
      cover.setAttribute('switch', '');
      cover.setAttribute('aria-hidden', 'true');
      cover.style.cssText = `position:absolute;margin:0;top:0;left:${-WIDE * 0.15}px;width:${WIDE}px;height:100%;opacity:.01;direction:ltr;touch-action:inherit;-webkit-touch-callout:none`;
      return cover;
    },
    tick(kind) {
      if (!held) return void tick(kind);
      if (timer || due || !allowed) return;
      const wait = SETTLE_MS - (performance.now() - since);
      if (wait > 0) timer = window.setTimeout(flip, wait);
      else flip();
    },
    get listening() {
      return held !== null && performance.now() - since > SETTLE_MS;
    },
  };
}

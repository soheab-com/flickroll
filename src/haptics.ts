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

let pressed = { x: 0, y: 0, at: 0 };
let scrolled = 0;
let clicked = 0;
/** A tap: short, in one place, and not to stop the page from scrolling. */
function tapped(touch: Touch) {
  const { x, y, at } = pressed;
  const near = Math.hypot(touch.clientX - x, touch.clientY - y) < 10;
  return near && performance.now() - at < 400 && at - scrolled > 200;
}
/**
 * An iPhone drops a tap when what is under the finger isn't what it was at the start. Nothing here should cause that,
 * but if a clean tap brings no click, press the thing anyway rather than have someone tap twice.
 */
function insist(event: TouchEvent, touch: Touch, target: HTMLElement) {
  if (!tapped(touch)) return;
  const { at } = pressed;
  const lifted = performance.now();
  setTimeout(() => {
    if (clicked >= lifted || scrolled > at || event.defaultPrevented || !target.isConnected) return;
    drop();
    target.click();
  }, 320);
}

function relay(event: TouchEvent) {
  drop();
  const touch = event.changedTouches[0];
  if (!allowed || !touch || event.touches.length || event.defaultPrevented) return;
  const under = document.elementFromPoint(touch.clientX, touch.clientY);
  // It takes care of its own taps. Putting something over it now would make an iPhone drop the tap.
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
  insist(event, touch, target);
  setTimeout(() => made === label && drop(), 500);
}

/** Get ready for ticks. Everything in Flickroll that is mounted does this by itself. */
export function listenForTaps() {
  if (listening || typeof document === 'undefined' || canVibrate() || !hasSwitch()) return;
  listening = true;
  const quiet = { capture: true, passive: true };
  document.addEventListener(
    'touchstart',
    ({ touches }) => {
      pressed = { x: touches[0]!.clientX, y: touches[0]!.clientY, at: performance.now() };
    },
    quiet,
  );
  document.addEventListener(
    'scroll',
    () => {
      scrolled = performance.now();
    },
    quiet,
  );
  document.addEventListener('touchend', relay, quiet);
  document.addEventListener(
    'click',
    (event) => {
      clicked = performance.now();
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
  // Before anyone has touched the page there's nothing to answer, and browsers refuse it with a warning.
  if (canVibrate()) return navigator.userActivation?.hasBeenActive !== false && navigator.vibrate(PATTERNS[kind]);
  if (!tapping || !label || label.firstChild) return false;
  const flip = document.createElement('input');
  flip.type = 'checkbox';
  flip.setAttribute('switch', '');
  flip.tabIndex = -1;
  flip.style.cssText = 'position:absolute;opacity:0;pointer-events:none';
  // Flipping it is a click too, and that one isn't meant for the button.
  flip.addEventListener('click', (event) => event.stopPropagation());
  // A label hands the focus to its input, after the button may have put it in a field. Give it straight back.
  flip.addEventListener('focus', ({ relatedTarget }) => {
    if (relatedTarget instanceof HTMLElement) relatedTarget.focus({ preventScroll: true });
    else flip.blur();
  });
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
      // Forget what Safari still knows about the last touch.
      flip.removeAttribute('switch');
      flip.setAttribute('switch', '');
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
    if (!flipped) {
      if (event.cancelable) event.preventDefault();
      flip.removeAttribute('switch');
    }
    down = 0;
    requestAnimationFrame(() => {
      flip.setAttribute('switch', '');
      lie(flip.checked);
    });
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
  /** What to put inside one thing that can be held. Null where nothing is needed. */
  cover(): HTMLElement | null;
  /**
   * The finger lets go after holding. With `on`, letting go ticks. Returns whether that is up to the browser, which
   * needs the element to stay on the page until its `touchend` is over.
   */
  release(on: boolean): boolean;
}

/**
 * One tick as a finger lets go after holding something in a page that scrolls. A switch under the finger keeps an iPhone
 * from scrolling, so nothing there can tick while it is down. A plain checkbox doesn't, and Safari only looks at whether
 * it is a switch again when the finger lifts. So it becomes one just before that.
 */
export function pressTicks(root: HTMLElement, signal: AbortSignal): PressTicks {
  let held: HTMLInputElement | null = null;
  const needed = !canVibrate() && hasSwitch();
  if (needed) {
    root.addEventListener(
      'touchstart',
      (event) => {
        const target = event.target as Element;
        held = event.touches.length === 1 && target.classList.contains(PRESS) ? (target as HTMLInputElement) : null;
      },
      { capture: true, passive: true, signal },
    );
    // A tap ticks in the same way. The switch may also press the picture by itself, before the browser's own click.
    let first = 0;
    root.addEventListener(
      'touchend',
      (event) => {
        const touch = event.changedTouches[0];
        if (!held || !touch || event.touches.length || !allowed || !tapped(touch)) return;
        first = 0;
        become(held, 400);
      },
      { capture: true, passive: true, signal },
    );
    root.addEventListener(
      'click',
      (event) => {
        const input = event.target as HTMLInputElement;
        if (!event.isTrusted || !input.classList.contains(PRESS)) return;
        input.removeAttribute('switch');
        if (first && performance.now() - first < 400) event.stopPropagation();
        else first = performance.now();
      },
      { capture: true, signal },
    );
  }
  /** Be a switch for a moment. */
  function become(input: HTMLInputElement, time: number) {
    input.style.appearance = input.style.webkitAppearance = 'auto';
    input.setAttribute('switch', '');
    setTimeout(() => {
      input.removeAttribute('switch');
      input.style.appearance = input.style.webkitAppearance = 'none';
    }, time);
  }
  return {
    cover() {
      if (!needed) return null;
      const cover = document.createElement('input');
      cover.type = 'checkbox';
      cover.className = PRESS;
      cover.tabIndex = -1;
      cover.setAttribute('aria-hidden', 'true');
      cover.style.cssText =
        'position:absolute;margin:0;inset:0;width:100%;height:100%;opacity:0;appearance:none;-webkit-appearance:none;touch-action:inherit;-webkit-touch-callout:none';
      return cover;
    },
    release(on) {
      const input = held;
      held = null;
      if (!on || !input || !allowed) return false;
      become(input, 100);
      return true;
    },
  };
}

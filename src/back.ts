import { icons, make } from './dom.js';
import { tick } from './haptics.js';
import { clamp, createSprings, createTracker, type SpringOptions } from './spring.js';

export interface BackOptions {
  /** The page to move. It needs a background, since the previous page shows behind it. */
  page: HTMLElement;
  /** What the previous page looks like, for example from `snapshot()`. Return null when there is nothing to go back to. */
  preview: () => HTMLElement | null;
  /** Go back. The preview stays up until this has finished. */
  onBack: () => void | Promise<void>;
  /**
   * `slide` is how iPhones do it: the page follows your finger over the previous one. `predictive` is Android's: the
   * page shrinks to show where you're going, with an arrow at the edge.
   */
  style?: 'slide' | 'predictive';
  /** Touches this close to the edge are left to the browser's own gesture, in px. Defaults to 20. */
  edgeGuard?: number;
  /** Return false to leave a touch alone. */
  enabled?: (target: Element) => boolean;
  spring?: SpringOptions;
}

export interface BackGesture {
  setStyle(style: 'slide' | 'predictive'): void;
  destroy(): void;
}

/** Android's back arrow: a bubble that grows from the edge and pops when letting go would go back. */
export function createArrow(host: HTMLElement = document.body) {
  const element = make('div', 'flk-arrow', icons.arrow);
  element.setAttribute('aria-hidden', 'true');
  let armed = false;
  return {
    show(side: 'left' | 'right', y: number, pulled: number, ready: boolean) {
      if (!element.isConnected) host.append(element);
      element.dataset.side = side;
      element.style.setProperty('--flk-arrow-y', `${y}px`);
      element.style.setProperty('--flk-arrow-pull', String(clamp(pulled / 72, 0, 1)));
      element.classList.add('flk-shown');
      if (ready !== armed) {
        armed = ready;
        element.classList.toggle('flk-armed', ready);
        if (ready) tick('medium');
      }
    },
    hide() {
      armed = false;
      element.classList.remove('flk-shown', 'flk-armed');
      setTimeout(() => {
        if (!element.classList.contains('flk-shown')) element.remove();
      }, 200);
    },
  };
}

/** A still copy of a page as it is on screen now, to show behind the next one. */
export function snapshot(page: HTMLElement): HTMLElement {
  const frame = page.getBoundingClientRect();
  const copy = page.cloneNode(true) as HTMLElement;
  for (const element of [copy, ...copy.querySelectorAll('[id]')]) element.removeAttribute('id');
  const from = page.querySelectorAll<HTMLElement>('*');
  const to = copy.querySelectorAll<HTMLElement>('*');
  // Copies start at the left; put sideways scrollers back where they were once this is in the page.
  const scrolled = [...from].flatMap((element, i) =>
    element.scrollLeft ? [[to[i]!, element.scrollLeft] as const] : [],
  );
  copy.style.cssText += `;position:absolute;left:${frame.left}px;top:${frame.top}px;width:${frame.width}px;margin:0;transform:none`;
  const holder = make('div', 'flk-snapshot');
  holder.inert = true;
  holder.append(copy);
  // Fixed and sticky parts lose their hold in a copy, so they are put back where they were on screen.
  const held = [...from].flatMap((element, i) => {
    if (!element.matches('[data-flickroll-fixed]')) return [];
    const { left, top } = element.getBoundingClientRect();
    return [{ element: to[i]!, left, top }];
  });
  holder.addEventListener('flickroll:shown', () => {
    for (const { element, left, top } of held) {
      element.style.translate = '';
      const now = element.getBoundingClientRect();
      element.style.translate = `${left - now.left}px ${top - now.top}px`;
    }
    for (const [element, left] of scrolled) element.scrollLeft = left;
  });
  return holder;
}

/** Whether something under the finger could still scroll that way, such as a row of cards. */
function scrollsSideways(target: Element, stop: Element, direction: number): boolean {
  for (let element: Element | null = target; element && element !== stop; element = element.parentElement) {
    if (element.scrollWidth <= element.clientWidth + 1) continue;
    if (!/auto|scroll/.test(getComputedStyle(element).overflowX)) continue;
    const left = Math.abs(element.scrollLeft);
    if (direction > 0 ? left > 1 : left < element.scrollWidth - element.clientWidth - 1) return true;
  }
  return false;
}

export function mountBackGesture(options: BackOptions): BackGesture {
  const { page } = options;
  const away = new AbortController();
  const { signal } = away;
  const guard = options.edgeGuard ?? 20;
  let style = options.style ?? 'slide';
  let start: { x: number; y: number; target: Element } | null = null;
  let layer: HTMLElement | null = null;
  let shade: HTMLElement | null = null;
  let side: 'left' | 'right' = 'left';
  let tracker = createTracker();
  let busy = false;
  let arrow: ReturnType<typeof createArrow> | null = null;
  let finger = 0;
  let top = 0;
  let height = 0;

  /** `p` is how far back, from 0 to 1. `gone` is Android's second half, after letting go. */
  const move = createSprings({ p: 0, gone: 0 }, paint, options.spring ?? {}, ['p', 'gone']);

  function paint({ p, gone }: { p: number; gone: number }) {
    if (!layer || !shade) return;
    const width = innerWidth;
    const sign = side === 'left' ? 1 : -1;
    const clip = (inset: number, radius: number) => {
      page.style.clipPath = `inset(${top + inset}px 0 ${Math.max(0, height - top - innerHeight + inset)}px round ${radius}px)`;
    };
    if (style === 'slide') {
      page.style.transform = `translateX(${p * width}px)`;
      page.style.opacity = String(NEARLY);
      clip(0, p > 0.001 ? 38 * Math.min(1, p * 8) : 0);
      layer.style.transform = `translateX(${(p - 1) * width * 0.28}px)`;
      shade.style.opacity = String((1 - p) * 0.22);
    } else {
      const shrink = 1 - 0.1 * Math.min(1, p) - 0.05 * gone;
      const shift = sign * (width * 0.05 * Math.min(1, p) - 8 * p) + sign * gone * width * 0.35;
      page.style.transform = `translate(${shift}px,${clamp(finger * 0.05, -24, 24) * p}px) scale(${shrink})`;
      page.style.opacity = String(Math.min(NEARLY, 1 - Math.min(1, gone * 1.4)));
      clip(0, 36 * Math.min(1, p * 3));
      layer.style.transform = `translateX(${-sign * (1 - gone) * 48 * Math.min(1, 1.6 - p)}px) scale(${0.94 + 0.06 * gone})`;
      shade.style.opacity = String((1 - gone) * 0.28);
    }
  }

  // Chromium takes a page with blurred glass on it for fully opaque and leaves its rounded corners black. A page that is
  // a hair short of opaque is drawn properly.
  const NEARLY = 0.999;

  function begin(): boolean {
    const preview = options.preview();
    if (!preview) return false;
    const frame = page.getBoundingClientRect();
    top = -frame.top;
    height = frame.height;
    layer = make('div', 'flk-behind');
    shade = make('div', 'flk-shade');
    layer.append(preview);
    document.body.append(layer);
    layer.after(shade);
    preview.dispatchEvent(new Event('flickroll:shown'));
    page.classList.add('flk-leaving');
    // A page that sticks out sideways would make phones zoom out to fit it.
    document.documentElement.classList.add('flk-going-back');
    // Things that are fixed to the screen would jump once their page moves, so they get the scroll position.
    page.style.setProperty('--flk-scrolled', `${top}px`);
    page.style.transformOrigin = `50% ${top + innerHeight / 2}px`;
    if (style === 'predictive') arrow = createArrow();
    return true;
  }

  function release() {
    page.classList.remove('flk-leaving');
    for (const name of ['transform', 'clip-path', 'opacity', 'transform-origin', '--flk-scrolled'])
      page.style.removeProperty(name);
  }
  function clean() {
    release();
    document.documentElement.classList.remove('flk-going-back');
    layer?.remove();
    shade?.remove();
    layer = shade = null;
    busy = false;
  }

  function finish(back: boolean, speed: number) {
    busy = true;
    arrow?.hide();
    arrow = null;
    if (!back) return move.to({ p: 0, gone: 0 }, { p: speed }, clean);
    const slide = style === 'slide';
    move.to({ p: 1, gone: slide ? 0 : 1 }, slide ? { p: speed } : {}, async () => {
      // The picture of the previous page covers the screen while the real one takes its place underneath.
      layer?.classList.add('flk-covering');
      release();
      try {
        await options.onBack();
      } finally {
        requestAnimationFrame(() => requestAnimationFrame(clean));
      }
    });
  }

  let live = false;
  page.addEventListener(
    'touchstart',
    (event) => {
      const touch = event.touches[0]!;
      start = null;
      if (busy || live || event.touches.length > 1) return;
      if (touch.clientX < guard || touch.clientX > innerWidth - guard) return;
      const target = event.target as Element;
      if (options.enabled?.(target) === false) return;
      if (target.closest('input:not(.flk-press), textarea, select, [contenteditable], [data-flickroll-no-back]'))
        return;
      start = { x: touch.clientX, y: touch.clientY, target };
      tracker = createTracker();
    },
    { passive: true, signal },
  );
  page.addEventListener(
    'touchmove',
    (event) => {
      if (!start) return;
      const touch = event.touches[0]!;
      const dx = touch.clientX - start.x;
      const dy = touch.clientY - start.y;
      if (!live) {
        // Something on the page is already using this finger, such as selecting pictures.
        if (event.defaultPrevented || options.enabled?.(start.target) === false) {
          start = null;
          return;
        }
        if (event.touches.length > 1 || (Math.abs(dy) > 8 && Math.abs(dy) >= Math.abs(dx))) {
          start = null;
          return;
        }
        if (Math.abs(dx) < 8) return;
        // From the left it works anywhere. From the right only near the edge, and only the Android way.
        const right = dx < 0;
        const allowed = !right || (style === 'predictive' && start.x > innerWidth - 72);
        if (!allowed || !event.cancelable || scrollsSideways(start.target, page, dx) || !begin()) {
          start = null;
          return;
        }
        side = right ? 'right' : 'left';
        live = true;
        start.x = touch.clientX;
        start.y = touch.clientY;
      }
      event.preventDefault();
      tracker.add(touch.clientX, touch.clientY);
      const pulled = Math.max(0, (touch.clientX - start.x) * (side === 'left' ? 1 : -1));
      finger = touch.clientY - start.y;
      if (style === 'slide') move.set({ p: pulled / innerWidth });
      else {
        // It answers quickly at first and then less and less.
        move.set({ p: 1 - Math.exp(-pulled / (innerWidth * 0.28)) });
        arrow?.show(side, touch.clientY, pulled, pulled > 64);
      }
    },
    { passive: false, signal },
  );
  const lift = (event: TouchEvent) => {
    if (!live || !start) {
      start = null;
      return;
    }
    live = false;
    const sign = side === 'left' ? 1 : -1;
    const speed = tracker.speed().x * sign;
    const pulled = (event.changedTouches[0]!.clientX - start.x) * sign;
    start = null;
    const back =
      event.type !== 'touchcancel' &&
      (style === 'slide' ? pulled + speed * 0.18 > innerWidth * 0.42 : pulled > 64 && speed > -250);
    finish(back, speed / innerWidth);
  };
  page.addEventListener('touchend', lift, { signal });
  page.addEventListener('touchcancel', lift, { signal });
  return {
    setStyle(next) {
      style = next;
    },
    destroy() {
      away.abort();
      move.stop();
      arrow?.hide();
      clean();
    },
  };
}

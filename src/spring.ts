// Springs, the rubber band and finger speed. Everything that moves can be caught midway.

export const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

export interface SpringOptions {
  /** Roughly how long it takes, in seconds. */
  response?: number;
  /** 1 settles without overshoot, lower bounces. */
  dampingRatio?: number;
}

/** UIKit's rubber band: how far something moves when pulled `pull` past its end. */
export function rubberBand(pull: number, size: number, coefficient = 0.55): number {
  if (size <= 0 || pull === 0) return 0;
  const moved = (1 - 1 / ((coefficient * Math.abs(pull)) / size + 1)) * size;
  return pull < 0 ? -moved : moved;
}

/** `value` as it is inside the limits, rubber-banded beyond them. */
export function soften(value: number, low: number, high: number, size: number): number {
  if (value > high) return high + rubberBand(value - high, size);
  if (value < low) return low + rubberBand(value - low, size);
  return value;
}

export const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));
export const mix = (from: number, to: number, amount: number) => from + (to - from) * amount;

export interface Springs<K extends string> {
  /** Head for new values, keeping the current speed unless `speeds` sets it. */
  to(targets: Partial<Record<K, number>>, speeds?: Partial<Record<K, number>>, done?: () => void): void;
  /** Jump, without movement. */
  set(values: Partial<Record<K, number>>): void;
  readonly now: Record<K, number>;
  readonly moving: boolean;
  tune(options: SpringOptions): void;
  stop(): void;
}

/** Several values on one clock. Channels in `fine` are ratios, so they settle at a smaller distance. */
export function createSprings<K extends string>(
  initial: Record<K, number>,
  paint: (values: Record<K, number>) => void,
  options: SpringOptions = {},
  fine: readonly NoInfer<K>[] = [],
): Springs<K> {
  const keys = Object.keys(initial) as K[];
  const value = { ...initial };
  const target = { ...initial };
  const speed = Object.fromEntries(keys.map((key) => [key, 0])) as Record<K, number>;
  let { response = 0.36, dampingRatio = 1 } = options;
  let frame = 0;
  let last = 0;
  let done: (() => void) | undefined;

  const finish = () => {
    frame = 0;
    const callback = done;
    done = undefined;
    callback?.();
  };
  const step = (now: number) => {
    const elapsed = clamp((now - last) / 1000, 0, 1 / 30);
    last = now;
    const stiffness = ((2 * Math.PI) / response) ** 2;
    const friction = (4 * Math.PI * dampingRatio) / response;
    let moving = false;
    for (const key of keys) {
      for (let i = 0; i < 4; i++) {
        speed[key] += (-stiffness * (value[key] - target[key]) - friction * speed[key]) * (elapsed / 4);
        value[key] += speed[key] * (elapsed / 4);
      }
      const near = fine.includes(key) ? 0.0005 : 0.1;
      if (Math.abs(speed[key]) < near * 10 && Math.abs(value[key] - target[key]) < near) {
        value[key] = target[key];
        speed[key] = 0;
      } else moving = true;
    }
    paint({ ...value });
    if (moving) frame = requestAnimationFrame(step);
    else finish();
  };
  const halt = () => {
    cancelAnimationFrame(frame);
    frame = 0;
  };
  return {
    to(targets, speeds = {}, callback) {
      done = callback;
      Object.assign(target, targets);
      Object.assign(speed, speeds);
      if (reducedMotion()) {
        halt();
        Object.assign(value, target);
        paint({ ...value });
        finish();
      } else if (!frame) {
        last = performance.now();
        frame = requestAnimationFrame(step);
      }
    },
    set(values) {
      halt();
      done = undefined;
      Object.assign(value, values);
      Object.assign(target, value);
      for (const key of keys) speed[key] = 0;
      paint({ ...value });
    },
    get now() {
      return { ...value };
    },
    get moving() {
      return frame !== 0;
    },
    tune(next) {
      response = next.response ?? response;
      dampingRatio = next.dampingRatio ?? dampingRatio;
    },
    stop() {
      halt();
      done = undefined;
    },
  };
}

export interface Point {
  x: number;
  y: number;
}

/** The speed of a finger in pixels per second, from its last tenth of a second. */
export function createTracker() {
  let samples: (Point & { t: number })[] = [];
  return {
    add(x: number, y: number) {
      const t = performance.now();
      samples = [...samples.filter((sample) => t - sample.t < 100), { x, y, t }];
    },
    speed(): Point {
      const first = samples[0];
      const last = samples.at(-1);
      if (!first || !last || last.t - first.t < 8 || performance.now() - last.t > 80) return { x: 0, y: 0 };
      const seconds = (last.t - first.t) / 1000;
      return { x: (last.x - first.x) / seconds, y: (last.y - first.y) / seconds };
    },
  };
}

/** The same spring as a CSS easing, for animations nobody can grab. */
export function springEasing({ response = 0.36, dampingRatio = 1 }: SpringOptions = {}): {
  easing: string;
  duration: number;
} {
  const w = (2 * Math.PI) / response;
  const d = Math.min(1, dampingRatio);
  const end = 7 / (d * w);
  const at = (t: number) => {
    if (d === 1) return 1 - Math.exp(-w * t) * (1 + w * t);
    const damped = w * Math.sqrt(1 - d * d);
    return 1 - Math.exp(-d * w * t) * (Math.cos(damped * t) + ((d * w) / damped) * Math.sin(damped * t));
  };
  const points = Array.from({ length: 25 }, (_, i) => (i === 24 ? 1 : Number(at((end * i) / 24).toFixed(4))));
  return { easing: `linear(${points.join(',')})`, duration: end * 1000 };
}

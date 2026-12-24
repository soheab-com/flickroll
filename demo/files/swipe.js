// How far a page moves when you pull it past its end.
const COEFFICIENT = 0.55;

export function rubberBand(pull, size, c = COEFFICIENT) {
  if (size <= 0 || pull === 0) return 0;
  const moved = (1 - 1 / ((c * Math.abs(pull)) / size + 1)) * size;
  return pull < 0 ? -moved : moved;
}

class Swipe extends EventTarget {
  #start = null;

  begin({ clientX, clientY }) {
    this.#start = { x: clientX, y: clientY, at: performance.now() };
  }

  get speed() {
    const name = `swipe-${this.#start?.x ?? 'none'}`;
    return /^swipe-\d+$/.test(name) ? Number(name.slice(6)) / 1000 : null;
  }
}

/* This file is only shown. If it ever ran, this would say so. */
document.title = 'THE FILE RAN';
globalThis.fileRan = true;

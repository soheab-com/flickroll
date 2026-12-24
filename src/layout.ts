// Where every picture goes. Pure maths: nothing here touches the page.

export interface Box {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

export interface Layout {
  readonly boxes: readonly Box[];
  readonly height: number;
  /** The size that changes between zoom steps: a square's side, or the height rows aim for. */
  readonly unit: number;
}

/** Equal squares. */
export function squares(count: number, width: number, columns: number, gap: number): Layout {
  const size = (width - gap * (columns - 1)) / columns;
  const boxes = Array.from({ length: count }, (_, i) => ({
    x: (i % columns) * (size + gap),
    y: Math.floor(i / columns) * (size + gap),
    w: size,
    h: size,
  }));
  return { boxes, height: Math.max(0, Math.ceil(count / columns) * (size + gap) - gap), unit: size };
}

/** Whole pictures in rows that fill the width. Row heights breathe with `rhythm`. */
export function rows(
  ratios: readonly number[],
  width: number,
  target: number,
  gap: number,
  rhythm: readonly number[] = [1.35, 0.85, 1],
): Layout {
  const boxes: Box[] = [];
  let y = 0;
  let row: number[] = [];
  let sum = 0;
  let index = 0;
  const wanted = () => target * (rhythm[index % rhythm.length] ?? 1);
  const flush = (last: boolean) => {
    const full = (width - gap * (row.length - 1)) / sum;
    // A last row that isn't full keeps its height instead of blowing up.
    const height = last ? Math.min(full, wanted()) : full;
    let x = 0;
    for (const ratio of row) {
      boxes.push({ x, y, w: ratio * height, h: height });
      x += ratio * height + gap;
    }
    y += height + gap;
    row = [];
    sum = 0;
    index++;
  };
  for (const ratio of ratios) {
    row.push(ratio);
    sum += ratio;
    if (sum * wanted() + gap * (row.length - 1) >= width) flush(false);
  }
  if (row.length) flush(true);
  return { boxes, height: Math.max(0, y - gap), unit: target };
}

/** The first index and the one after the last whose boxes touch `top` to `bottom`. */
export function between({ boxes }: Layout, top: number, bottom: number): [number, number] {
  const search = (test: (box: Box) => boolean) => {
    let low = 0;
    let high = boxes.length;
    while (low < high) {
      const middle = (low + high) >> 1;
      if (test(boxes[middle]!)) high = middle;
      else low = middle + 1;
    }
    return low;
  };
  const start = search((box) => box.y + box.h > top);
  return [
    start,
    Math.max(
      start,
      search((box) => box.y >= bottom),
    ),
  ];
}

/** The picture at a point, or the nearest one. -1 only when there are none. */
export function nearest(layout: Layout, x: number, y: number): number {
  const { boxes } = layout;
  if (!boxes.length) return -1;
  const distance = (box: Box) =>
    Math.hypot(Math.max(box.x - x, 0, x - box.x - box.w), Math.max(box.y - y, 0, y - box.y - box.h));
  const [start, end] = between(layout, y - layout.unit * 2, y + layout.unit * 2);
  let best = start === end ? (y < 0 ? 0 : boxes.length - 1) : start;
  for (let i = start; i < end; i++) if (distance(boxes[i]!) < distance(boxes[best]!)) best = i;
  return best;
}

/** The picture to move to from `index` with an arrow key. */
export function neighbour({ boxes }: Layout, index: number, key: string): number {
  const from = boxes[index];
  if (!from) return index;
  if (key === 'ArrowLeft') return Math.max(0, index - 1);
  if (key === 'ArrowRight') return Math.min(boxes.length - 1, index + 1);
  const step = key === 'ArrowDown' ? 1 : -1;
  const centre = from.x + from.w / 2;
  let best = index;
  let row: number | undefined;
  for (let i = index + step; boxes[i]; i += step) {
    const box = boxes[i]!;
    if (box.y === from.y) continue;
    row ??= box.y;
    if (box.y !== row) break;
    const off = (b: Box) => Math.abs(b.x + b.w / 2 - centre);
    if (best === index || off(box) < off(boxes[best]!)) best = i;
  }
  return best;
}

// Reads GIF files frame by frame, since browsers only offer them as a picture that plays by itself.

export interface GifFrame {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  /** How long it stays, in ms. */
  readonly delay: number;
  readonly disposal: number;
  readonly transparent: number;
  readonly palette: Uint8Array;
  readonly interlaced: boolean;
  readonly codeSize: number;
  readonly data: Uint8Array;
}

export interface Gif {
  readonly width: number;
  readonly height: number;
  readonly frames: readonly GifFrame[];
  readonly duration: number;
}

/** Read the structure of a GIF. The pictures inside stay compressed until they're needed. */
export function parseGif(bytes: Uint8Array): Gif {
  let at = 0;
  const byte = () => bytes[at++] ?? 0;
  const short = () => byte() | (byte() << 8);
  const take = (length: number) => {
    at += length;
    return bytes.subarray(at - length, at);
  };
  const blocks = () => {
    const parts: Uint8Array[] = [];
    for (let size = byte(); size && at < bytes.length; size = byte()) parts.push(take(size));
    return parts;
  };
  if (!/^GIF8[79]a$/.test(String.fromCharCode(...take(6)))) throw new Error('Not a GIF');
  const width = short();
  const height = short();
  const flags = byte();
  at += 2;
  const shared = flags & 0x80 ? take(3 * 2 ** ((flags & 7) + 1)) : new Uint8Array(0);
  const frames: GifFrame[] = [];
  let control = { delay: 100, disposal: 0, transparent: -1 };
  while (at < bytes.length) {
    const kind = byte();
    if (kind === 0x3b) break;
    if (kind === 0x21) {
      const label = byte();
      const [first] = blocks();
      if (label === 0xf9 && first && first.length >= 4) {
        const delay = (first[1]! | (first[2]! << 8)) * 10;
        control = {
          // Browsers slow down frames that ask for no time at all, and files count on it.
          delay: delay <= 10 ? 100 : delay,
          disposal: (first[0]! >> 2) & 7,
          transparent: first[0]! & 1 ? first[3]! : -1,
        };
      }
    } else if (kind === 0x2c) {
      const [x, y, w, h] = [short(), short(), short(), short()];
      const local = byte();
      const palette = local & 0x80 ? take(3 * 2 ** ((local & 7) + 1)) : shared;
      const codeSize = byte();
      const parts = blocks();
      const data = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
      let offset = 0;
      for (const part of parts) {
        data.set(part, offset);
        offset += part.length;
      }
      if (w && h && codeSize >= 1 && codeSize <= 11)
        frames.push({
          x,
          y,
          width: w,
          height: h,
          ...control,
          palette,
          interlaced: Boolean(local & 0x40),
          codeSize,
          data,
        });
      control = { delay: 100, disposal: 0, transparent: -1 };
    }
    // Anything else is padding between blocks.
  }
  return { width, height, frames, duration: frames.reduce((sum, frame) => sum + frame.delay, 0) };
}

/** Undo the compression (LZW): one palette index per pixel. */
export function unpack({ width, height, codeSize, data }: GifFrame): Uint8Array {
  const total = width * height;
  const out = new Uint8Array(total);
  const clear = 1 << codeSize;
  const prefix = new Uint16Array(4096);
  const suffix = new Uint8Array(4097);
  const stack = new Uint8Array(4097);
  for (let i = 0; i < clear; i++) suffix[i] = i;
  let size = codeSize + 1;
  let next = clear + 2;
  let previous = -1;
  let first = 0;
  let bits = 0;
  let held = 0;
  let written = 0;
  for (let i = 0; i < data.length && written < total; ) {
    while (held < size && i < data.length) {
      bits |= data[i++]! << held;
      held += 8;
    }
    while (held >= size && written < total) {
      const code = bits & ((1 << size) - 1);
      bits >>>= size;
      held -= size;
      if (code === clear) {
        size = codeSize + 1;
        next = clear + 2;
        previous = -1;
        continue;
      }
      if (code === clear + 1 || code > next || (previous < 0 && code >= clear)) return out;
      let depth = 0;
      let walk = code;
      if (code === next) {
        stack[depth++] = first;
        walk = previous;
      }
      while (walk >= clear) {
        stack[depth++] = suffix[walk]!;
        walk = prefix[walk]!;
      }
      first = suffix[walk]!;
      stack[depth++] = first;
      while (depth && written < total) out[written++] = stack[--depth]!;
      if (previous >= 0 && next < 4096) {
        prefix[next] = previous;
        suffix[next] = first;
        next++;
        if (next === 1 << size && size < 12) size++;
      }
      previous = code;
    }
  }
  return out;
}

const SNAPSHOT_BYTES = 48 * 1024 * 1024;

/** Draws any frame of a GIF. Frames build on each other, so it keeps some finished ones to start from. */
export function createGifPainter(gif: Gif) {
  const { width, height, frames } = gif;
  const size = width * height * 4;
  const every = Math.max(8, Math.ceil((frames.length * size) / SNAPSHOT_BYTES));
  const kept = new Map<number, Uint8ClampedArray>();
  /** What is on the canvas after a frame, before it is cleared away for the next one. */
  const pixels = new Uint8ClampedArray(size);
  let backup: Uint8ClampedArray | null = null;
  let current = -1;

  function clear(frame: GifFrame) {
    for (let y = frame.y; y < Math.min(height, frame.y + frame.height); y++)
      pixels.fill(0, (y * width + frame.x) * 4, (y * width + Math.min(width, frame.x + frame.width)) * 4);
  }
  function apply(index: number) {
    const before = frames[index - 1];
    if (before?.disposal === 2) clear(before);
    else if (before?.disposal === 3 && backup) pixels.set(backup);
    const frame = frames[index]!;
    backup = frame.disposal === 3 ? pixels.slice() : null;
    const indices = unpack(frame);
    let from = 0;
    const row = (y: number) => {
      const line = frame.y + y;
      for (let x = 0; x < frame.width; x++, from++) {
        const color = indices[from]!;
        if (color === frame.transparent || line >= height || frame.x + x >= width) continue;
        const to = (line * width + frame.x + x) * 4;
        pixels[to] = frame.palette[color * 3]!;
        pixels[to + 1] = frame.palette[color * 3 + 1]!;
        pixels[to + 2] = frame.palette[color * 3 + 2]!;
        pixels[to + 3] = 255;
      }
    };
    if (frame.interlaced) {
      for (const [start, step] of [
        [0, 8],
        [4, 8],
        [2, 4],
        [1, 2],
      ] as const)
        for (let y = start; y < frame.height; y += step) row(y);
    } else for (let y = 0; y < frame.height; y++) row(y);
    current = index;
    // A frame that needs the one before it to be restored can't be started from.
    if (index % every === 0 && frame.disposal !== 3 && !kept.has(index)) kept.set(index, pixels.slice());
  }
  return {
    /** The pixels of a frame. The same array each time, so copy it to keep it. */
    frame(index: number): Uint8ClampedArray {
      if (index === current) return pixels;
      let from = index > current ? current : -1;
      for (const start of kept.keys()) if (start <= index && start > from) from = start;
      if (from !== current) {
        if (from < 0) pixels.fill(0);
        else pixels.set(kept.get(from)!);
        backup = null;
        current = from;
      }
      while (current < index) apply(current + 1);
      return pixels;
    },
  };
}

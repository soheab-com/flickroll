import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { createGifPainter, parseGif } from '../src/gif.js';

// The expected frames come from Pillow, another GIF reader.
const folder = new URL('./fixtures/', import.meta.url);
const read = (name: string) => new Uint8Array(readFileSync(new URL(name, folder)));
const expected: Record<string, { size: [number, number]; delays: number[]; hashes: string[] }> = JSON.parse(
  readFileSync(new URL('expected.json', folder), 'utf8'),
);
const hash = (pixels: Uint8ClampedArray) => createHash('sha256').update(pixels).digest('hex').slice(0, 16);

describe.each(Object.entries(expected))('%s', (name, { size, delays, hashes }) => {
  const gif = parseGif(read(name));
  it('has the right size, frames and timing', () => {
    expect([gif.width, gif.height]).toEqual(size);
    expect(gif.frames.map((frame) => frame.delay)).toEqual(delays.map((delay) => (delay <= 10 ? 100 : delay)));
  });
  it('draws every frame exactly, in any order', () => {
    const painter = createGifPainter(gif);
    const order = hashes.map((_, i) => i);
    for (const i of [...order, ...order.toReversed(), order.at(-1)!, 0, Math.floor(order.length / 2)])
      expect(hash(painter.frame(i)), `frame ${i}`).toBe(hashes[i]);
  });
});

it('refuses other files and survives a cut-off one', () => {
  expect(() => parseGif(new Uint8Array([1, 2, 3, 4, 5, 6, 7]))).toThrow('Not a GIF');
  const whole = read('plain.gif');
  const cut = parseGif(whole.subarray(0, whole.length * 0.6));
  expect(cut.frames.length).toBeGreaterThan(0);
  expect(() => createGifPainter(cut).frame(cut.frames.length - 1)).not.toThrow();
});

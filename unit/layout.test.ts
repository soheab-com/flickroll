import { describe, expect, it } from 'vitest';
import { between, nearest, neighbour, rows, squares } from '../src/layout.js';

describe('squares', () => {
  it('fills the width', () => {
    const { boxes, height, unit } = squares(7, 304, 3, 2);
    expect(unit).toBe(100);
    expect(boxes[4]).toEqual({ x: 102, y: 102, w: 100, h: 100 });
    expect(height).toBe(304);
  });
  it('has no height without pictures', () => expect(squares(0, 300, 3, 2).height).toBe(0));
});

describe('rows', () => {
  const ratios = [1.5, 0.7, 1, 1.8, 1.5, 0.6, 1.2, 1.5, 1, 1];
  it('fills every full row to the edge and keeps the shapes', () => {
    const { boxes } = rows(ratios, 390, 150, 4);
    expect(boxes).toHaveLength(ratios.length);
    boxes.forEach((box, i) => {
      expect(box.w / box.h).toBeCloseTo(ratios[i]!, 5);
      const next = boxes[i + 1];
      if (next && next.y > box.y) expect(box.x + box.w).toBeCloseTo(390, 5);
    });
  });
  it("doesn't blow up a last row with one picture", () => {
    expect(rows([1.5, 1.5, 0.5], 390, 100, 4, [1]).boxes[2]!.h).toBeLessThanOrEqual(100);
  });
});

describe('finding pictures', () => {
  const layout = squares(30, 304, 3, 2);
  it('finds what is between two heights', () => {
    expect(between(layout, 0, 101)).toEqual([0, 3]);
    expect(between(layout, 150, 260)).toEqual([3, 9]);
    expect(between(layout, -500, -100)).toEqual([0, 0]);
    expect(between(layout, 5000, 6000)).toEqual([30, 30]);
  });
  it('finds the nearest, also in a gap or outside', () => {
    expect(nearest(layout, 150, 150)).toBe(4);
    expect(nearest(layout, 100.6, 50)).toBe(0);
    expect(nearest(layout, -50, -900)).toBe(0);
    expect(nearest(layout, 100, 9000)).toBe(29);
    expect(nearest(squares(0, 300, 3, 2), 1, 1)).toBe(-1);
  });
  it('moves with the arrow keys', () => {
    expect(neighbour(layout, 4, 'ArrowDown')).toBe(7);
    expect(neighbour(layout, 4, 'ArrowUp')).toBe(1);
    expect(neighbour(layout, 0, 'ArrowLeft')).toBe(0);
    expect(neighbour(layout, 1, 'ArrowUp')).toBe(1);
    expect(neighbour(layout, 29, 'ArrowRight')).toBe(29);
  });
});

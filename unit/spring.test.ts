import { expect, it } from 'vitest';
import { rubberBand, soften, springEasing } from '../src/spring.js';

it('rubber band gives less the further you pull and never passes its size', () => {
  expect(rubberBand(0, 800)).toBe(0);
  expect(Math.round(rubberBand(100, 800))).toBe(51);
  expect(rubberBand(-100, 800)).toBe(-rubberBand(100, 800));
  expect(rubberBand(200, 800) - rubberBand(100, 800)).toBeLessThan(rubberBand(100, 800));
  expect(rubberBand(1e6, 800)).toBeLessThan(800);
});
it('soften leaves values inside the limits alone', () => {
  expect(soften(5, 0, 10, 100)).toBe(5);
  expect(soften(20, 0, 10, 100)).toBeGreaterThan(10);
  expect(soften(20, 0, 10, 100)).toBeLessThan(20);
});
it('spring easing ends where it should and only bounces when asked', () => {
  const values = (d: number) =>
    springEasing({ response: 0.4, dampingRatio: d }).easing.slice(7, -1).split(',').map(Number);
  expect(values(1).at(-1)).toBe(1);
  expect(Math.max(...values(1))).toBeLessThanOrEqual(1);
  expect(Math.max(...values(0.6))).toBeGreaterThan(1.05);
});

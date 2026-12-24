import type { Page } from '@playwright/test';

type Spot = readonly [x: number, y: number];

/** Real touch input, through the browser's own debugging protocol. */
export async function touch(page: Page) {
  const session = await page.context().newCDPSession(page);
  const send = (type: 'touchStart' | 'touchMove' | 'touchEnd', spots: readonly Spot[]) =>
    session.send('Input.dispatchTouchEvent', { type, touchPoints: spots.map(([x, y], id) => ({ x, y, id })) });
  const between = (a: Spot, b: Spot, t: number): Spot => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  return {
    down: (...spots: Spot[]) => send('touchStart', spots),
    up: () => send('touchEnd', []),
    async move(from: readonly Spot[], to: readonly Spot[], steps = 10, wait = 12) {
      for (let i = 1; i <= steps; i++) {
        await send(
          'touchMove',
          from.map((spot, n) => between(spot, to[n]!, i / steps)),
        );
        await page.waitForTimeout(wait);
      }
    },
    async swipe(from: Spot, to: Spot, steps = 10, wait = 12) {
      await send('touchStart', [from]);
      await this.move([from], [to], steps, wait);
      await send('touchEnd', []);
    },
  };
}

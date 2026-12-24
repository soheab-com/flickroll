import { tick } from './haptics.js';
import { reducedMotion } from './spring.js';

/**
 * Throw things into a button, usually the bin. They shrink along a curve and the button opens up for them and closes
 * with a small bounce. The elements are taken over and removed.
 */
export async function toss(
  things: readonly { element: HTMLElement; from: DOMRect }[],
  into: HTMLElement,
): Promise<void> {
  const target = into.getBoundingClientRect();
  if (reducedMotion() || !target.width || !things.length) {
    for (const { element } of things) element.remove();
    return;
  }
  into.classList.add('flk-open');
  const gap = Math.min(45, 260 / things.length);
  await Promise.all(
    things.map(async ({ element, from }, i) => {
      const { borderRadius } = getComputedStyle(element);
      element.classList.add('flk-tossed');
      Object.assign(element.style, {
        left: `${from.left}px`,
        top: `${from.top}px`,
        width: `${from.width}px`,
        height: `${from.height}px`,
        clipPath: '',
        transform: '',
      });
      document.body.append(element);
      const dx = target.left + target.width / 2 - from.left - from.width / 2;
      const dy = target.top + target.height / 2 - from.top - from.height / 2;
      const small = Math.min(0.5, 16 / Math.max(from.width, from.height));
      // Up a little first, then over the edge and down.
      const lift = Math.min(70, Math.abs(dy) * 0.16) + 14;
      const tilt = Math.max(-14, Math.min(14, dx / 12));
      const step = (x: number, y: number, scale: number, angle: number, round: string, offset: number) => ({
        transform: `translate(${x}px,${y}px) rotate(${angle}deg) scale(${scale})`,
        borderRadius: round,
        offset,
        easing: offset < 0.4 ? 'cubic-bezier(.3,.1,.5,1)' : 'cubic-bezier(.5,0,.85,.5)',
      });
      const timing = { duration: 460, delay: i * gap, fill: 'both' } as const;
      // Solid until it's over the edge.
      element.animate([{ opacity: 1 }, { opacity: 1, offset: 0.86 }, { opacity: 0 }], timing);
      const fall = element.animate(
        [
          step(0, 0, 1, 0, borderRadius, 0),
          step(dx * 0.12, -lift, Math.max(small, 0.52), tilt * 0.4, '28px', 0.38),
          step(dx, dy, small, tilt, '45%', 1),
        ],
        timing,
      );
      await fall.finished.catch(() => {});
      element.remove();
    }),
  );
  into.classList.remove('flk-open');
  into.animate([{ scale: 1 }, { scale: 1.22, offset: 0.3 }, { scale: 0.93, offset: 0.65 }, { scale: 1 }], {
    duration: 320,
    easing: 'ease-out',
  });
  tick('heavy');
}

import type { Point } from '../spring.js';

/** Something whose size two fingers can change. 1 is its usual size. */
export interface Stretchy {
  readonly size: number;
  start?(at: Point): void;
  to(size: number): void;
  end?(): void;
}

/**
 * Two fingers, or Ctrl and the wheel, change the size of a file. Smaller than usual is on its way back to the grid,
 * which is for the viewer to show: `squeeze` gets how much smaller, and null once the fingers lift.
 */
export function pinchable(
  element: HTMLElement,
  file: Stretchy,
  squeeze: (scale: number | null, at?: Point) => void,
  signal: AbortSignal,
) {
  let least = 1;
  let squeezed = false;
  const start = (at: Point) => {
    // Made smaller with the menu, that is where it starts from.
    least = Math.min(1, file.size);
    squeezed = false;
    file.start?.(at);
  };
  const move = (size: number, at: Point) => {
    file.to(Math.max(least, size));
    squeezed ||= size < least;
    if (squeezed) squeeze(Math.min(1, size / least), at);
  };
  const end = () => {
    file.end?.();
    if (squeezed) squeeze(null);
    squeezed = false;
  };

  let spread = 0;
  let from = 1;
  const apart = ({ touches: [a, b] }: TouchEvent) => Math.hypot(a!.clientX - b!.clientX, a!.clientY - b!.clientY);
  const middle = ({ touches: [a, b] }: TouchEvent): Point => ({
    x: (a!.clientX + b!.clientX) / 2,
    y: (a!.clientY + b!.clientY) / 2,
  });
  element.addEventListener(
    'touchstart',
    (event) => {
      if (event.touches.length !== 2) return;
      spread = apart(event);
      from = file.size;
      start(middle(event));
    },
    { passive: true, signal },
  );
  element.addEventListener(
    'touchmove',
    (event) => {
      if (event.touches.length !== 2 || !spread) return;
      if (event.cancelable) event.preventDefault();
      move((from * apart(event)) / spread, middle(event));
    },
    { passive: false, signal },
  );
  const lift = (event: TouchEvent) => {
    if (!spread || event.touches.length > 1) return;
    spread = 0;
    end();
  };
  element.addEventListener('touchend', lift, { passive: true, signal });
  element.addEventListener('touchcancel', lift, { passive: true, signal });

  // A trackpad pinch arrives as the wheel with Ctrl, and doesn't say when it ends.
  let wheel = 0;
  let turned = 1;
  element.addEventListener(
    'wheel',
    (event) => {
      if (!event.ctrlKey) return;
      event.preventDefault();
      const at = { x: event.clientX, y: event.clientY };
      if (!wheel) {
        turned = file.size;
        start(at);
      }
      turned *= Math.exp(-Math.min(40, Math.max(-40, event.deltaY)) / 160);
      move(turned, at);
      clearTimeout(wheel);
      wheel = window.setTimeout(() => {
        wheel = 0;
        end();
      }, 160);
    },
    { passive: false, signal },
  );
  signal.addEventListener('abort', () => clearTimeout(wheel));
}

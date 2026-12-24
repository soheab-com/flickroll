// Picture in picture for things that aren't videos. The browser can only float a video, so the picture is drawn on a
// canvas and the canvas is played as one. It works the same in Safari, Chrome and Edge.

export interface Floater {
  readonly active: boolean;
  /** Float this. Call it straight from a tap, or the browser refuses. */
  show(source: Source): Promise<boolean>;
  /** Change what is floating, if something is. */
  update(source: Source | null): void;
  close(): void;
}
export type Source = HTMLImageElement | HTMLCanvasElement | HTMLElement;

const MOST = 1600;

/** Draw the part of a document that is on screen: every piece of text where it is, in its own colour. */
function drawText(element: HTMLElement, context: CanvasRenderingContext2D, scale: number) {
  const frame = element.getBoundingClientRect();
  context.fillStyle =
    getComputedStyle(element).getPropertyValue('--sbx-float-surface').trim() ||
    getComputedStyle(element.closest('.sbx-viewer') ?? element).backgroundColor;
  context.fillRect(0, 0, frame.width * scale, frame.height * scale);
  context.textBaseline = 'middle';
  const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const text = (node as Text).data;
    range.selectNodeContents(node);
    const box = range.getBoundingClientRect();
    if (!text.trim() || box.bottom < frame.top || box.top > frame.bottom) continue;
    const style = getComputedStyle(node.parentElement!);
    context.fillStyle = style.color;
    context.font = `${style.fontWeight} ${Number.parseFloat(style.fontSize) * scale}px ${style.fontFamily}`;
    // Text that wraps is on several lines, so it's drawn letter group by letter group.
    let from = 0;
    let line = Number.NaN;
    let left = 0;
    let middle = 0;
    const flush = (to: number) => {
      if (to > from) context.fillText(text.slice(from, to), (left - frame.left) * scale, (middle - frame.top) * scale);
      from = to;
    };
    for (let i = 0; i < text.length; i++) {
      range.setStart(node, i);
      range.setEnd(node, i + 1);
      const letter = range.getClientRects()[0];
      if (!letter) continue;
      if (Math.abs(letter.top - line) > 2 || Number.isNaN(line)) {
        flush(i);
        line = letter.top;
        left = letter.left;
        middle = letter.top + letter.height / 2;
      }
    }
    flush(text.length);
  }
}

export const canFloat = () =>
  typeof HTMLCanvasElement !== 'undefined' &&
  'captureStream' in HTMLCanvasElement.prototype &&
  Boolean(document.pictureInPictureEnabled);

export function createFloater(changed: () => void): Floater {
  const canvas = document.createElement('canvas');
  const context = canvas.getContext('2d')!;
  let video: HTMLVideoElement | null = null;
  let source: Source | null = null;
  let timer = 0;

  function draw() {
    if (!source) return;
    if (source instanceof HTMLImageElement || source instanceof HTMLCanvasElement) {
      const width = source instanceof HTMLImageElement ? source.naturalWidth : source.width;
      const height = source instanceof HTMLImageElement ? source.naturalHeight : source.height;
      if (!width || !height) return;
      const scale = Math.min(1, MOST / Math.max(width, height));
      // Videos need even sizes.
      const [w, h] = [
        Math.max(2, Math.round((width * scale) / 2) * 2),
        Math.max(2, Math.round((height * scale) / 2) * 2),
      ];
      if (canvas.width !== w || canvas.height !== h) Object.assign(canvas, { width: w, height: h });
      context.drawImage(source, 0, 0, w, h);
      return;
    }
    const pdf = source.querySelector('canvas');
    if (source.classList.contains('sbx-pdf') && pdf) {
      // The page in the middle of the screen.
      const middle = source.getBoundingClientRect().top + source.clientHeight / 2;
      const pages = [...source.querySelectorAll('canvas')];
      const now = pages.find((page) => page.getBoundingClientRect().bottom > middle) ?? pdf;
      const held = source;
      source = now;
      draw();
      source = held;
      return;
    }
    const scale = Math.min(2, MOST / Math.max(source.clientWidth, source.clientHeight));
    const [w, h] = [
      Math.round((source.clientWidth * scale) / 2) * 2,
      Math.round((source.clientHeight * scale) / 2) * 2,
    ];
    if (!w || !h) return;
    if (canvas.width !== w || canvas.height !== h) Object.assign(canvas, { width: w, height: h });
    drawText(source, context, scale);
  }
  function stop() {
    clearInterval(timer);
    for (const track of (video?.srcObject as MediaStream | null)?.getTracks() ?? []) track.stop();
    video?.remove();
    video = null;
    source = null;
    changed();
  }
  const active = () => Boolean(video && document.pictureInPictureElement === video);
  return {
    get active() {
      return active();
    },
    async show(next) {
      source = next;
      if (active()) {
        draw();
        return true;
      }
      try {
        draw();
        video = document.createElement('video');
        Object.assign(video, { muted: true, playsInline: true, srcObject: canvas.captureStream() });
        // Safari only floats a video that is in the page.
        video.style.cssText = 'position:fixed;right:0;bottom:0;width:2px;height:2px;opacity:.01;pointer-events:none';
        document.body.append(video);
        video.addEventListener('leavepictureinpicture', stop, { once: true });
        // A canvas only gives a frame when it's drawn, and a new video needs some to begin with.
        timer = window.setInterval(draw, 500);
        draw();
        await video.play();
        await video.requestPictureInPicture();
        changed();
        return true;
      } catch {
        stop();
        return false;
      }
    },
    update(next) {
      if (!active() || !next) return;
      source = next;
      draw();
    },
    close() {
      if (active()) void document.exitPictureInPicture().catch(() => {});
      else if (video) stop();
    },
  };
}

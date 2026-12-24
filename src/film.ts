import { make } from './dom.js';
import { clamp, createSprings, mix } from './spring.js';
import type { Photo } from './types.js';

const SMALL = 28;
const PITCH = 30;
const ROOM = 9;

/**
 * The strip of small pictures. Its position is a number that can lie between two pictures, so while one is swiped to
 * the next the strip moves with it. Only the frames near the middle exist.
 */
export function createFilm(all: readonly Photo[], pick: (index: number, scrubbing: boolean) => void) {
  const element = make('div', 'sbx-strip');
  element.setAttribute('aria-hidden', 'true');
  const film = make('div', 'sbx-film');
  element.append(film);
  const frames = new Map<number, HTMLElement>();
  let items = all;
  const widths = () => items.map((item) => clamp((item.width / item.height) * 42, SMALL, 84) - SMALL);
  let wide = widths();

  let position = 0;
  /** 1 when the current picture is wide with room around it, 0 while scrubbing, when all are equally small. */
  let open = 1;
  let half = 0;
  let mine = -1;
  let scrubbing = false;
  let rest = 0;
  const move = createSprings({ p: 0, o: 1 }, (v) => paint(v.p, v.o), { response: 0.32 }, ['p', 'o']);

  /** How much of its extra width a frame has. */
  const share = (index: number) => Math.max(0, 1 - Math.abs(index - position)) * open;
  /** Where a frame starts, given the ones that are wider before it. */
  function start(index: number) {
    let x = index * PITCH + share(index) * ROOM;
    for (const near of [Math.floor(position), Math.ceil(position)])
      if (near < index) {
        x += share(near) * (wide[near]! + ROOM * 2);
        if (Math.floor(position) === Math.ceil(position)) break;
      }
    return x;
  }
  const centre = (index: number) => start(index) + (SMALL + share(index) * wide[index]!) / 2;

  function draw() {
    const from = Math.floor((element.scrollLeft - half) / PITCH) - 6;
    const to = Math.ceil((element.scrollLeft + half) / PITCH) + 6;
    for (const [index, frame] of frames)
      if (index < from || index > to) {
        frame.remove();
        frames.delete(index);
      }
    for (let index = Math.max(0, from); index <= Math.min(items.length - 1, to); index++) {
      let frame = frames.get(index);
      if (!frame) {
        const item = items[index]!;
        frame = make('div', 'sbx-frame');
        frame.dataset.index = String(index);
        if (item.color) frame.style.backgroundColor = item.color;
        if (!item.render) {
          const image = make('img');
          Object.assign(image, { alt: '', draggable: false, decoding: 'async', src: item.thumb ?? item.src });
          frame.append(image);
        }
        film.append(frame);
        frames.set(index, frame);
      }
      frame.style.transform = `translateX(${half + start(index)}px)`;
      frame.style.width = `${SMALL + share(index) * wide[index]!}px`;
    }
  }

  function paint(p: number, o: number) {
    position = clamp(p, 0, items.length - 1);
    open = o;
    const low = Math.floor(position);
    const high = Math.ceil(position);
    if (!scrubbing) {
      mine = mix(centre(low), centre(high), position - low);
      element.scrollLeft = mine;
    }
    draw();
  }

  element.addEventListener(
    'scroll',
    () => {
      if (!scrubbing) return;
      draw();
      const index = clamp(Math.round((element.scrollLeft - SMALL / 2) / PITCH), 0, items.length - 1);
      if (index !== Math.round(position)) {
        position = index;
        pick(index, true);
      }
      clearTimeout(rest);
      rest = window.setTimeout(land, 140);
    },
    { passive: true },
  );
  /** Scrolling has stopped: open up around the picture in the middle. */
  function land() {
    if (!scrubbing || held) return;
    scrubbing = false;
    // Start from what is on screen now: small frames, a little off centre.
    move.set({ p: clamp((element.scrollLeft - SMALL / 2) / PITCH, 0, items.length - 1), o: 0 });
    move.to({ p: Math.round(position), o: 1 });
  }
  let held = false;
  let moved = 0;
  const grab = () => {
    held = true;
    moved = element.scrollLeft;
  };
  const release = () => {
    held = false;
    clearTimeout(rest);
    rest = window.setTimeout(land, 140);
  };
  // The strip only gives up its own position once a finger or the wheel really moves it.
  const begin = () => {
    if (scrubbing) return;
    scrubbing = true;
    move.stop();
    const at = Math.round(position);
    const shift = start(at) - at * PITCH;
    position = at;
    open = 0;
    element.scrollLeft -= shift + wide[at]! / 2;
    draw();
  };
  element.addEventListener('touchstart', grab, { passive: true });
  element.addEventListener('touchmove', () => Math.abs(element.scrollLeft - moved) > 3 && begin(), { passive: true });
  element.addEventListener('touchend', release, { passive: true });
  element.addEventListener('touchcancel', release, { passive: true });
  element.addEventListener(
    'wheel',
    (event) => {
      begin();
      if (!event.deltaX) element.scrollLeft += event.deltaY;
    },
    { passive: true },
  );
  element.addEventListener('click', (event) => {
    const frame = (event.target as Element).closest<HTMLElement>('.sbx-frame');
    if (frame) pick(Number(frame.dataset.index), false);
  });

  return {
    element,
    /** Follow a swipe: 3.5 is halfway between the fourth and fifth picture. */
    follow(at: number) {
      if (!scrubbing) move.set({ p: at, o: 1 });
    },
    /** Glide to a picture that was picked some other way. */
    glide(at: number) {
      if (!scrubbing) move.to({ p: at, o: 1 });
    },
    /** One was taken out or put back. */
    setItems(next: readonly Photo[], at: number) {
      items = next;
      wide = widths();
      for (const frame of frames.values()) frame.remove();
      frames.clear();
      scrubbing = false;
      position = at;
      this.measure();
    },
    measure() {
      half = element.clientWidth / 2;
      film.style.width = `${items.length * PITCH + Math.max(0, ...wide) + ROOM * 2 + half * 2 - SMALL}px`;
      paint(position, open);
    },
    destroy() {
      move.stop();
      clearTimeout(rest);
    },
  };
}

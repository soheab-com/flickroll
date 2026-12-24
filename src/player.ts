import { icons, make } from './dom.js';
import { createGifPainter, parseGif } from './gif.js';
import { dragTicks, tick } from './haptics.js';
import { openMenu, redrawMenu } from './menu.js';
import { clamp } from './spring.js';
import type { Photo } from './types.js';

/** What the controls need from something that plays. Times are in seconds. */
export interface Player {
  readonly element: HTMLElement;
  readonly kind: 'video' | 'gif';
  readonly duration: number;
  readonly time: number;
  readonly playing: boolean;
  /** How far it has loaded, from 0 to 1. */
  readonly loaded: number;
  rate: number;
  loop: boolean;
  muted: boolean;
  readonly hasSound: boolean;
  /** "Frame 4 of 90", for things that have countable frames. */
  readonly position: string | null;
  play(): void;
  pause(): void;
  seek(time: number): void;
  /** One frame back (-1) or on (1). */
  step(direction: -1 | 1): void;
  /** The frame on screen, at full size. */
  capture(): Promise<Blob | null>;
  destroy(): void;
}

/** Whether sound is on is one choice for all videos, like on a phone. */
let quiet = true;

const toBlob = (canvas: HTMLCanvasElement) => new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/png'));

function videoPlayer(photo: Photo, changed: () => void): Player {
  const video = make('video', 'sbx-face');
  Object.assign(video, { src: photo.video, poster: photo.src, playsInline: true, preload: 'metadata', loop: true });
  video.muted = quiet;
  video.setAttribute('aria-label', photo.alt ?? '');
  // Frame rates aren't written down anywhere a page can read, so they're measured while it plays.
  let frame = 1 / 30;
  let last = -1;
  const measure = (_: number, { mediaTime }: { mediaTime: number }) => {
    const gap = mediaTime - last;
    if (last >= 0 && gap > 0.004 && gap < 0.1 && video.playbackRate === 1) frame = Math.min(frame * 1.02, gap);
    last = mediaTime;
    video.requestVideoFrameCallback?.(measure);
  };
  video.requestVideoFrameCallback?.(measure);
  let wanted: number | null = null;
  const seek = (time: number) => {
    // One at a time: asking for the next place while one is loading would only make both later.
    if (video.seeking) {
      wanted = time;
      return;
    }
    video.currentTime = clamp(time, 0, Math.max(0, (video.duration || 0) - 0.001));
  };
  video.addEventListener('seeked', () => {
    if (wanted === null) return;
    const time = wanted;
    wanted = null;
    seek(time);
  });
  for (const type of [
    'play',
    'pause',
    'ended',
    'timeupdate',
    'seeked',
    'loadedmetadata',
    'progress',
    'ratechange',
    'volumechange',
    'waiting',
    'playing',
  ])
    video.addEventListener(type, changed);
  // The browser has its own buttons for this too.
  for (const type of ['enterpictureinpicture', 'leavepictureinpicture']) video.addEventListener(type, redrawMenu);
  return {
    element: video,
    kind: 'video',
    get duration() {
      return Number.isFinite(video.duration) ? video.duration : 0;
    },
    get time() {
      return wanted ?? video.currentTime;
    },
    get playing() {
      return !video.paused && !video.ended;
    },
    get loaded() {
      const { buffered, currentTime, duration } = video;
      for (let i = 0; i < buffered.length; i++)
        if (buffered.start(i) <= currentTime + 0.1 && buffered.end(i) >= currentTime) return buffered.end(i) / duration;
      return 0;
    },
    get rate() {
      return video.playbackRate;
    },
    set rate(rate) {
      video.playbackRate = rate;
    },
    get loop() {
      return video.loop;
    },
    set loop(loop) {
      video.loop = loop;
      changed();
    },
    get muted() {
      return video.muted;
    },
    set muted(muted) {
      video.muted = quiet = muted;
    },
    hasSound: true,
    position: null,
    play() {
      // Browsers refuse sound until the page has been touched. Playing quietly beats not playing.
      video.play().catch(() => {
        video.muted = true;
        video.play().catch(() => {});
      });
    },
    pause: () => video.pause(),
    seek,
    step(direction) {
      video.pause();
      seek((wanted ?? video.currentTime) + direction * frame);
    },
    async capture() {
      const canvas = make('canvas');
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      canvas.getContext('2d')?.drawImage(video, 0, 0);
      try {
        return await toBlob(canvas);
      } catch {
        return null; // A video from another site can't be copied.
      }
    },
    destroy() {
      video.pause();
      video.removeAttribute('src');
      video.load();
    },
  };
}

function gifPlayer(photo: Photo, changed: () => void): Player {
  const element = make('div', 'sbx-face sbx-gif');
  const canvas = make('canvas');
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', photo.alt ?? '');
  const still = make('img');
  still.src = photo.src;
  still.alt = '';
  element.append(still, canvas);
  const context = canvas.getContext('2d')!;
  let gif: ReturnType<typeof parseGif> | null = null;
  let painter: ReturnType<typeof createGifPainter> | null = null;
  let starts: number[] = [];
  let now = 0;
  let shown = -1;
  let playing = false;
  let rate = 1;
  let loop = true;
  let frame = 0;
  let last = 0;
  let gone = false;

  const indexAt = (ms: number) => {
    let index = starts.findIndex((start) => start > ms) - 1;
    if (index < 0) index = starts.length - 1;
    return index;
  };
  function show(index: number) {
    if (!gif || !painter || index === shown) return;
    shown = index;
    context.putImageData(new ImageData(new Uint8ClampedArray(painter.frame(index)), gif.width, gif.height), 0, 0);
    changed();
  }
  function tick(time: number) {
    frame = 0;
    if (!playing || !gif) return;
    now += Math.min(250, time - last) * rate;
    last = time;
    if (now >= gif.duration) {
      if (loop) now %= gif.duration;
      else {
        now = gif.duration - 1;
        playing = false;
      }
    }
    show(indexAt(now));
    if (playing) frame = requestAnimationFrame(tick);
    else changed();
  }
  function play() {
    playing = true;
    if (gif && now >= gif.duration - 1) now = 0;
    last = performance.now();
    if (!frame) frame = requestAnimationFrame(tick);
    changed();
  }
  const aborter = new AbortController();
  fetch(photo.gif!, { signal: aborter.signal })
    .then((response) => (response.ok ? response.arrayBuffer() : Promise.reject(new Error(String(response.status)))))
    .then((buffer) => {
      const read = parseGif(new Uint8Array(buffer));
      if (gone || !read.frames.length) return;
      gif = read;
      painter = createGifPainter(read);
      let sum = 0;
      starts = read.frames.map(({ delay }) => {
        sum += delay;
        return sum - delay;
      });
      canvas.width = read.width;
      canvas.height = read.height;
      show(0);
      still.remove();
      // It may have been told to play while it was still loading.
      if (playing) play();
      else changed();
    })
    // Without its frames it can still be the picture the browser makes of it.
    .catch(() => {
      if (!gone) still.src = photo.gif!;
    });
  return {
    element,
    kind: 'gif',
    get duration() {
      return (gif?.duration ?? 0) / 1000;
    },
    get time() {
      return now / 1000;
    },
    get playing() {
      return playing;
    },
    get loaded() {
      return gif ? 1 : 0;
    },
    get rate() {
      return rate;
    },
    set rate(next) {
      rate = next;
      changed();
    },
    get loop() {
      return loop;
    },
    set loop(next) {
      loop = next;
      changed();
    },
    muted: true,
    hasSound: false,
    get position() {
      return gif ? `${shown + 1} of ${gif.frames.length}` : null;
    },
    play,
    pause() {
      playing = false;
      changed();
    },
    seek(time) {
      if (!gif) return;
      now = clamp(time * 1000, 0, gif.duration - 1);
      show(indexAt(now));
      changed();
    },
    step(direction) {
      if (!gif) return;
      playing = false;
      const index = (shown + direction + gif.frames.length) % gif.frames.length;
      now = starts[index]!;
      show(index);
    },
    capture: () => toBlob(canvas),
    destroy() {
      gone = true;
      playing = false;
      aborter.abort();
      cancelAnimationFrame(frame);
    },
  };
}

export const playable = (photo: Photo) => Boolean(photo.video ?? photo.gif);

export const createPlayer = (photo: Photo, changed: () => void): Player =>
  photo.gif ? gifPlayer(photo, changed) : videoPlayer(photo, changed);

const clock = (seconds: number, precise: boolean) => {
  const whole = Math.floor(seconds);
  const minutes = `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`;
  return precise ? `${minutes}.${Math.floor((seconds % 1) * 10)}` : minutes;
};
const RATES = [0.25, 0.5, 1, 1.5, 2];

/** Play, scrub, step, speed, loop, sound and more, for the video or GIF on screen. */
export function createControls(options: { look: string; onCapture?: (blob: Blob, photo: Photo) => void }) {
  const element = make('div', 'sbx-player');
  const track = make('div', 'sbx-track');
  track.tabIndex = 0;
  track.setAttribute('role', 'slider');
  track.setAttribute('aria-label', 'Position');
  track.setAttribute('aria-valuemin', '0');
  const strip = make('div', 'sbx-track-frames');
  const loaded = make('div', 'sbx-track-loaded');
  const done = make('div', 'sbx-track-done');
  const head = make('div', 'sbx-track-head');
  const bubble = make('div', 'sbx-track-bubble');
  track.append(strip, loaded, done, head, bubble);
  const row = make('div', 'sbx-player-row');
  const time = make('span', 'sbx-player-time');
  let player: Player | null = null;
  let photo: Photo | null = null;
  let frame = 0;
  let scrubbing = false;

  const button = (icon: string, label: string, act: () => void) => {
    const made = make('button', 'sbx-button', icon);
    made.type = 'button';
    made.setAttribute('aria-label', label);
    made.addEventListener('click', () => {
      tick();
      act();
    });
    return made;
  };
  const toggle = () => player && (player.playing ? player.pause() : player.play());
  const main = button(icons.play, 'Play', toggle);
  const back = button(icons.frameBack, 'Previous frame', () => player?.step(-1));
  const on = button(icons.frameOn, 'Next frame', () => player?.step(1));
  const speed = button('', 'Speed', () =>
    openMenu(speed, 'Speed', options.look, () => [
      {
        title: 'Speed',
        many: false,
        choices: RATES.map((rate) => ({
          label: `${rate}×`,
          on: player?.rate === rate,
          pick: () => {
            if (player) player.rate = rate;
            update();
          },
        })),
      },
    ]),
  );
  const sound = button(icons.muted, 'Sound', () => {
    if (player) player.muted = !player.muted;
    update();
  });
  const more = button(icons.more, 'More', () =>
    openMenu(more, 'More', options.look, () => {
      const video = player?.element;
      const actions = [];
      if (video instanceof HTMLVideoElement && document.pictureInPictureEnabled)
        actions.push({
          label: 'Picture in picture',
          icon: icons.float,
          on: document.pictureInPictureElement === video,
          closes: true,
          pick: () => {
            const inside = document.pictureInPictureElement === video;
            void (inside ? document.exitPictureInPicture() : video.requestPictureInPicture()).catch(() => {});
          },
        });
      if (options.onCapture)
        actions.push({
          label: 'Save this frame',
          icon: icons.capture,
          closes: true,
          pick: async () => {
            const blob = await player?.capture();
            if (blob && photo) options.onCapture?.(blob, photo);
          },
        });
      return [
        {
          many: true,
          choices: [
            {
              label: 'Repeat',
              icon: icons.loop,
              on: Boolean(player?.loop),
              pick: () => {
                if (player) player.loop = !player.loop;
              },
            },
            ...actions,
          ],
        },
      ];
    }),
  );
  row.append(main, time, back, on, sound, speed, more);
  element.append(track, row);

  const set = (target: HTMLElement, icon: string, label: string) => {
    if (target.getAttribute('aria-label') === label) return;
    target.innerHTML = icon;
    target.setAttribute('aria-label', label);
  };
  function place() {
    if (!player) return;
    const { duration } = player;
    const amount = duration ? clamp(player.time / duration, 0, 1) : 0;
    track.style.setProperty('--sbx-at', String(amount));
    track.style.setProperty('--sbx-loaded', String(clamp(player.loaded || 0, 0, 1)));
    const precise = !player.playing || duration < 10;
    const text = player.position ?? `${clock(player.time, precise)} / ${clock(duration, false)}`;
    if (time.textContent !== text) time.textContent = text;
    if (scrubbing) bubble.textContent = player.position ?? clock(player.time, true);
  }
  function update() {
    if (!player) return;
    element.classList.toggle('sbx-playing-now', player.playing);
    set(main, player.playing ? icons.pause : icons.play, player.playing ? 'Pause' : 'Play');
    set(sound, player.muted ? icons.muted : icons.sound, player.muted ? 'Turn sound on' : 'Turn sound off');
    speed.textContent = `${player.rate}×`;
    speed.setAttribute('aria-label', `Speed, ${player.rate} times`);
    sound.hidden = !player.hasSound;
    track.setAttribute('aria-valuemax', player.duration.toFixed(1));
    track.setAttribute('aria-valuenow', player.time.toFixed(1));
    track.setAttribute('aria-valuetext', player.position ?? clock(player.time, true));
    place();
    // The events of a video come four times a second. The head should glide.
    if (player.playing && !frame) frame = requestAnimationFrame(glide);
  }
  function glide() {
    frame = 0;
    place();
    if (player?.playing) frame = requestAnimationFrame(glide);
  }

  let resume = false;
  // A tick for every frame of a GIF, or 24 over the length of a video.
  const ticks = dragTicks(track);
  let felt = -1;
  const feel = () => {
    if (!player?.duration) return;
    const now = player.position ?? Math.round((player.time / player.duration) * 24);
    const mark = typeof now === 'string' ? Number.parseInt(now, 10) : now;
    if (mark === felt) return;
    felt = mark;
    ticks.tick();
  };
  const scrub = (event: PointerEvent) => {
    if (!player) return;
    const { left, width } = track.getBoundingClientRect();
    player.seek(clamp((event.clientX - left) / width, 0, 1) * player.duration);
    place();
    feel();
  };
  track.addEventListener('pointerdown', (event) => {
    if (!player || event.button) return;
    event.stopPropagation();
    track.setPointerCapture(event.pointerId);
    resume = player.playing;
    player.pause();
    scrubbing = true;
    element.classList.add('sbx-scrubbing');
    scrub(event);
  });
  track.addEventListener('pointermove', (event) => scrubbing && scrub(event));
  const lift = () => {
    if (!scrubbing) return;
    scrubbing = false;
    element.classList.remove('sbx-scrubbing');
    if (resume) player?.play();
  };
  track.addEventListener('pointerup', lift);
  track.addEventListener('pointercancel', lift);
  track.addEventListener('keydown', (event) => {
    if (!player) return;
    const { duration, time: now } = player;
    const to = { ArrowLeft: now - duration / 20, ArrowRight: now + duration / 20, Home: 0, End: duration }[event.key];
    if (to === undefined) return;
    event.preventDefault();
    event.stopPropagation();
    player.seek(to);
    update();
  });
  return {
    element,
    update,
    toggle,
    show(next: Player | null, item: Photo | null) {
      player = next;
      photo = item;
      element.hidden = !next;
      strip.style.backgroundImage = item?.frames ? `url("${item.frames.src}")` : '';
      element.classList.toggle('sbx-with-frames', Boolean(item?.frames));
      update();
    },
    destroy() {
      cancelAnimationFrame(frame);
      ticks.destroy();
    },
  };
}

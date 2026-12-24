// The first page: a roll of pictures to flick through, and the ways into the app.
import { change, look, onLook } from '../demo/look.js';
import photos from '../demo/photos.json';
import { asset, el, github, icon, REPO } from '../demo/ui.js';
import { listenForTaps, reducedMotion, setThemeColor, tick } from '../src/index.js';

// Where the roll was, for a reload. index.html reads it too, to have the colour before anything else is there.
const ROLL = 'flickroll-demo:roll';
function recall() {
  try {
    return JSON.parse(sessionStorage.getItem(ROLL)) ?? {};
  } catch {
    return {};
  }
}

const SHOWN = [
  'coast-01',
  'autumn-07',
  'night-02',
  'coast-05',
  'autumn-11',
  'coast-02',
  'night-04',
  'coast-17',
  'autumn-01',
  'night-07',
  'coast-08',
  'autumn-06',
  'coast-03',
  'night-01',
];
/** Dark enough or light enough to read on. */
function shade(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16));
  const pale = (0.299 * r + 0.587 * g + 0.114 * b) / 255 > 0.62;
  const mix = (n) => Math.round(n * 0.76 + (pale ? 255 : 0) * 0.24);
  return { pale, color: `rgb(${mix(r)} ${mix(g)} ${mix(b)})` };
}

const page = document.querySelector('#page');
listenForTaps();
document.addEventListener('click', (event) => {
  if (event.target.closest('a, button')) tick();
});
/** The phone's own bar takes the colour of the page behind everything. */
function paint(color) {
  for (const element of [document.documentElement, document.body]) element.style.backgroundColor = color;
  setThemeColor(color);
}

{
  const go = (href, name, text, detail) =>
    `<a class="row" href="${href}">${icon(name)}<span class="grow">${text}<small>${detail}</small></span>${icon('chevron-right').replace('"i"', '"i go"')}</a>`;
  const touch = matchMedia('(pointer: coarse)').matches;
  const tips = touch
    ? [
        [
          'Pinch the grid',
          'From hundreds of small ones to a single picture, which opens. Pinch it smaller to go back.',
        ],
        ['Hold a picture', 'Keep your finger down and slide to what you want to do.'],
        ['Swipe from anywhere', 'In an open picture: sideways, up for details, down to put it back.'],
        ['Search in a sentence', 'Try “favourites from last month” or “videos over 2 mb”.'],
      ]
    : [
        ['Ctrl and the wheel', 'Zooms the grid. Drag a box to select, or right-click for the menu.'],
        ['Put the mouse away', 'Arrow keys, Enter, Space and Escape do everything. F is a favourite.'],
        ['Press /', 'And search in a sentence, like “blue pictures in autumn”.'],
        ['Open a video or GIF', 'Scrub, step through the frames, or save the one you see.'],
      ];
  const people = [...new Set(photos.filter(({ id }) => !/^[vg]-/.test(id)).map(({ by }) => by))].sort();
  const root = el(`<main class="start">
    <header class="start-top">
      <h1>Flickroll</h1>
      <div class="start-roll" role="group" aria-label="A few of the pictures" data-flickroll-no-back></div>
      <div class="start-words">
        <div><p class="start-tag">Flick through your camera roll.</p><p>A photo library for the web that works like the one on your phone.</p><p class="start-family"><a href="https://soheab.com/liquid-glass/">Part of Slide, pull, flick</a></p></div>
        <div class="start-ways"><a class="start-go" href="demo/#/manage">Open the demo</a><a class="start-also" href="docs/">Read the docs</a></div>
        <div class="start-pick" role="group" aria-label="Look"><button type="button" data-look="glass">Liquid Glass</button><button type="button" data-look="material">Material</button></div>
      </div>
    </header>
    <section class="block"><h2>Look around</h2><div class="list">
      ${go('#/manage', 'images', 'Library', 'Everything, with filters, search and a menu on every picture')}
      ${go('#/manage/collections', 'folder', 'Collections', 'Albums, locks, share links, stats, trash and settings')}
      ${go('#/albums', 'eye', 'Public albums', 'What visitors see')}
      ${go('#/albums/night', 'lock', 'A locked album', 'Any password works, and “wrong” shows the error')}
      ${go('demo/#/manage/settings', 'settings', 'Settings', 'Colours, glass, movement, light and dark')}
      ${go('docs/', 'scroll-text', 'Docs', 'How to use it in your own site')}
      ${go('builder/', 'folder', 'Builder', 'Put your own library together and copy the code')}
      <a class="row" href="${REPO}" target="_blank" rel="noopener">${github}<span class="grow">GitHub<small>The code of Flickroll and of this demo</small></span>${icon('chevron-right').replace('"i"', '"i go"')}</a>
    </div></section>
    <section class="block"><h2>Things to try</h2><dl class="start-tips">${tips.map(([what, how]) => `<div><dt>${what}</dt><dd>${how}</dd></div>`).join('')}</dl></section>
    <section class="block start-credits"><h2>Pictures</h2><p></p></section></main>`);
  root.querySelector('.start-credits p').textContent =
    `This is a demo with sample files, and what you change stays in your browser. Photos from Unsplash by ${new Intl.ListFormat('en').format(people)}. Clips from Big Buck Bunny and Sintel, © Blender Foundation, CC BY 3.0, shortened.`;

  const top = root.querySelector('.start-top');
  const word = top.querySelector('h1');
  const roll = top.querySelector('.start-roll');
  const pick = () => {
    for (const button of root.querySelectorAll('[data-look]'))
      button.setAttribute('aria-pressed', String(button.dataset.look === look.look));
  };
  root.querySelector('.start-pick').onclick = (event) => {
    const chosen = event.target.closest('button')?.dataset.look;
    if (chosen) change({ look: chosen });
  };
  pick();
  onLook(() => root.isConnected && pick());

  function wear(hex) {
    const { pale, color } = shade(hex);
    top.style.setProperty('--shade', color);
    top.classList.toggle('pale', pale);
    return color;
  }
  const frames = SHOWN.map((id) => photos.find((photo) => photo.id === id));
  let dragged = false;
  const prints = frames.map((photo) => {
    const button = el('<button type="button"><img alt="" draggable="false"></button>');
    button.style.aspectRatio = `${photo.width} / ${photo.height}`;
    button.style.backgroundColor = photo.color;
    button.setAttribute('aria-label', `Open ${photo.seen}`);
    button.firstChild.src = asset(`photos/${photo.id}-s.webp`);
    button.onclick = () => {
      if (!dragged) location.href = `demo/#/manage/file/${photo.id}`;
    };
    return button;
  });
  roll.append(...prints);
  const was = recall();
  const start = Math.max(
    0,
    frames.findIndex(({ id }) => id === was.id),
  );
  // Before it's on the page, or it would fade in from another colour.
  if (frames.length) wear(frames[start].color);
  page.replaceChildren(root);
  document.querySelector('#first-paint')?.remove();
  if (was.id === frames[start].id) {
    const print = prints[start];
    const centred = print.offsetLeft - roll.offsetLeft + (print.offsetWidth - roll.clientWidth) / 2;
    // The same place, unless the screen has another size now.
    roll.scrollLeft = Math.abs(was.left - centred) < (print.offsetWidth + roll.clientWidth) / 2 ? was.left : centred;
  }

  let middle = -1;
  function tint() {
    const centre = roll.scrollLeft + roll.clientWidth / 2;
    const at = prints.findIndex((print) => print.offsetLeft - roll.offsetLeft + print.offsetWidth + 4 >= centre);
    if (at < 0 || at === middle) return;
    if (middle >= 0) tick();
    middle = at;
    const color = wear(frames[at].color);
    keep();
    // Only while it reaches the top of the screen, where the phone's own bar takes its colour.
    if (scrollY < top.offsetHeight) paint(color);
  }
  function keep() {
    if (middle < 0) return;
    const color = top.style.getPropertyValue('--shade');
    const place = { id: frames[middle].id, left: roll.scrollLeft, color, height: top.offsetHeight };
    try {
      sessionStorage.setItem(ROLL, JSON.stringify(place));
    } catch {
      // Then it starts at the beginning again.
    }
  }
  addEventListener('pagehide', keep);
  // The word is squeezed by the speed of the roll, and springs back.
  let seen = roll.scrollLeft;
  let speed = 0;
  let rush = 0;
  let pull = 0;
  let frame = 0;
  let glide = 0;
  let held = null;
  function run() {
    frame = 0;
    const now = roll.scrollLeft;
    speed += (now - seen - speed) * 0.35;
    seen = now;
    pull = (pull + (Math.max(-42, -Math.abs(speed) * 1.3) - rush) * 0.16) * 0.72;
    rush += pull;
    word.style.setProperty('--rush', rush.toFixed(1));
    if (glide && !held) {
      roll.scrollLeft += glide;
      glide = Math.abs(glide) < 0.6 ? 0 : glide * 0.95;
    }
    tint();
    if (held || glide || Math.abs(speed) > 0.1 || Math.abs(rush) > 0.1 || Math.abs(pull) > 0.05) wake();
    else word.style.setProperty('--rush', '0');
  }
  function wake() {
    if (reducedMotion()) return tint();
    if (!frame) frame = requestAnimationFrame(run);
  }
  roll.addEventListener('scroll', wake, { passive: true });
  // Fingers and trackpads already scroll it. A mouse gets to drag.
  roll.addEventListener('pointerdown', (event) => {
    dragged = false;
    glide = 0;
    if (event.pointerType === 'mouse' && !event.button) held = { x: event.clientX, from: roll.scrollLeft };
  });
  addEventListener('pointermove', (event) => {
    if (!held || (!dragged && Math.abs(event.clientX - held.x) < 5)) return;
    dragged = true;
    roll.classList.add('held');
    roll.scrollLeft = held.from - (event.clientX - held.x);
    wake();
  });
  addEventListener('pointerup', () => {
    if (!held) return;
    held = null;
    roll.classList.remove('held');
    if (dragged && !reducedMotion()) glide = Math.max(-70, Math.min(70, speed));
    wake();
  });
  tint();
}

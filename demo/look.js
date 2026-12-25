// The two looks, their palettes and settings. Everything is a CSS variable, so switching never re-renders.
import { setHaptics } from '../src/index.js';

/** Works out Material's colours. It's big, so it only loads for that look. */
let scheme = null;
const root = document.documentElement,
  KEY = 'flickroll-demo:look';
const dark = matchMedia('(prefers-color-scheme: dark)');
export const palettes = {
  glass: {
    photos: 'From the photos',
    blue: ['#0071e3', '#3b9bff'],
    indigo: ['#5553d0', '#9694ff'],
    pink: ['#cf1f68', '#ff74a9'],
    orange: ['#b84a00', '#ffa04d'],
    green: ['#1c7a3a', '#4cd673'],
    graphite: ['#55555c', '#bcbcc4'],
  },
  material: {
    photos: 'From the photos',
    iris: '#6045ba',
    lagoon: '#00897b',
    berry: '#b3266e',
    citrus: '#e06c00',
    ocean: '#1a73e8',
    forest: '#3d8b2f',
  },
};
export const look = {
  look: 'glass',
  mode: 'system',
  glass: 'photos',
  material: 'photos',
  clarity: 35,
  round: 70,
  variant: 'expressive',
  motion: 'lively',
  shapes: true,
  edges: 'blur',
  bendText: false,
  clearGlass: false,
  haptics: true,
};
try {
  Object.assign(look, JSON.parse(localStorage.getItem(KEY)));
} catch {
  /* storage may be off */
}
const listeners = new Set();
export const onLook = (f) => listeners.add(f);
let photo = '#47898b';
export const usePhoto = (hex) => {
  if (hex !== photo) {
    photo = hex;
    apply();
  }
};
/** Rows on clear glass are nearly solid. */
const CARD = 'light-dark(rgb(255 255 255 / .8), rgb(30 30 34 / .74))';
const WELL = 'light-dark(rgb(222 225 229 / .86), rgb(48 48 54 / .8))';
/** What sheets and the panel beside a picture are made of. The choice for the status bar counts for them as well. */
export function sheetLook() {
  if (look.look === 'material') return { face: 'var(--m-surface-container-low)', clear: 0, blur: 0 };
  // Without frost the picture behind stays sharp, so a little more tint keeps words apart from it.
  const clear = Math.round((82 - look.clarity * 0.74) * (look.clearGlass ? 0.75 : 1));
  const blur = look.clearGlass ? 0 : Math.round(12 + look.clarity * 0.14);
  if (look.edges === 'plain') return { face: 'var(--raised)', clear: 0, blur: 0 };
  if (look.edges === 'color')
    return {
      face: 'color-mix(in srgb, var(--accent) 34%, light-dark(#fff, #2b2b30))',
      clear: Math.round(clear * 0.6),
      blur,
    };
  return { face: 'var(--glass-face)', clear, blur };
}
export const isDark = () => (look.mode === 'system' ? dark.matches : look.mode === 'dark');

/** A real spring as a CSS easing, so CSS and gestures move alike. */
export function curve(damping, stiffness) {
  const w = Math.sqrt(stiffness),
    end = Math.log(1000) / (damping * w),
    points = [];
  for (let i = 0; i <= 28; i++) {
    const t = (end * i) / 28;
    let v;
    if (damping < 1) {
      const d = w * Math.sqrt(1 - damping ** 2);
      v = 1 - Math.exp(-damping * w * t) * (Math.cos(d * t) + ((damping * w) / d) * Math.sin(d * t));
    } else v = 1 - Math.exp(-w * t) * (1 + w * t);
    points.push(i === 28 ? 1 : +v.toFixed(4));
  }
  return { easing: `linear(${points.join(',')})`, ms: Math.round(end * 1000) };
}
// Material values are Android's ExpressiveMotionTokens. Glass is critically damped, like SwiftUI's .smooth.
const springs = {
  glass: {
    lively: [
      [1, 300],
      [1, 700],
    ],
    calm: [
      [1, 480],
      [1, 900],
    ],
  },
  material: {
    lively: [
      [0.8, 380],
      [0.6, 800],
    ],
    calm: [
      [0.9, 700],
      [0.9, 1400],
    ],
  },
};
export const spring = () => {
  const [d, k] = springs[look.look][look.motion][0];
  return { damping: d, response: (2 * Math.PI) / Math.sqrt(k) };
};

// Material shapes, all with the same number of points so one can turn into another.
const polygon = (r) => {
  const p = [];
  for (let i = 0; i < 90; i++) {
    const a = (i / 90) * 2 * Math.PI,
      d = r(a) * 50;
    p.push(`${(50 + d * Math.sin(a)).toFixed(1)}% ${(50 - d * Math.cos(a)).toFixed(1)}%`);
  }
  return `polygon(${p.join(',')})`;
};
const wave = (n, depth) => (a) => 1 - depth + depth * Math.cos(n * a);
const squircle = (n) => (a) => Math.min(1.42, 1 / (Math.abs(Math.sin(a)) ** n + Math.abs(Math.cos(a)) ** n) ** (1 / n));
export const shapes = {
  cookie: polygon(wave(9, 0.045)),
  clover: polygon(wave(4, 0.1)),
  sunny: polygon(wave(8, 0.07)),
  circle: polygon(() => 1),
  square: polygon(squircle(6)),
  flower: polygon(wave(6, 0.075)),
};
for (const [name, value] of Object.entries(shapes)) root.style.setProperty(`--shape-${name}`, value);

const kebab = (s) => s.replace(/[A-Z]/g, (c) => '-' + c.toLowerCase());
export function schemeVars(hex, isDarkNow = isDark()) {
  if (!scheme) return '';
  return Object.entries(scheme(hex, isDarkNow, look.variant))
    .map(([k, v]) => `--m-${kebab(k)}:${v}`)
    .join(';');
}
export const seed = () => (look.material === 'photos' ? photo : palettes.material[look.material]);

export function apply() {
  setHaptics(look.haptics);
  const now = isDark() ? 'dark' : 'light';
  root.style.colorScheme = now;
  Object.assign(root.dataset, { look: look.look, theme: now, shapes: look.shapes ? 'on' : 'off' });
  const [main, fast] = springs[look.look][look.motion].map((s) => curve(...s));
  const set = {
    '--move': `${main.ms}ms ${main.easing}`,
    '--quick': `${fast.ms}ms ${fast.easing}`,
    '--round': look.round,
  };
  const { face, clear, blur } = sheetLook();
  set['--sheet-face'] = face;
  set['--sheet-fill'] = `${100 - clear}%`;
  set['--sheet-blur'] = `${blur}px`;
  set['--sheet-top'] = clear ? '34px' : '8px';
  set['--lg-sheet-saturation'] = blur ? 1.7 : 1;
  set['--bar-halo'] = look.clearGlass ? 'var(--glass-face)' : 'light-dark(rgb(255 255 255 / .2), rgb(0 0 0 / .2))';
  const solid = clear && !blur;
  for (const [name, value] of Object.entries({ '--sheet-card': CARD, '--sheet-well': WELL, '--sheet-nudge': '6px' }))
    if (solid) set[name] = value;
    else root.style.removeProperty(name);
  if (look.look === 'material' && !scheme) {
    // The first frame has the colours from last time. These come right after.
    void import('./vendor/material-colours.js').then((made) => {
      ({ scheme } = made);
      apply();
    });
  } else if (look.look === 'material') {
    for (const [k, v] of Object.entries(scheme(seed(), now === 'dark', look.variant))) set[`--m-${kebab(k)}`] = v;
    root.style.removeProperty('--accent');
    root.style.removeProperty('--on-accent');
  } else {
    const pick = palettes.glass[look.glass];
    set['--accent'] =
      look.glass === 'photos'
        ? `oklch(from ${photo} ${now === 'dark' ? '.78 clamp(.09, c, .16)' : '.5 clamp(.09, c, .16)'} h)`
        : pick[now === 'dark' ? 1 : 0];
    set['--on-accent'] = now === 'dark' ? '#0a0f14' : '#fff';
    // The iOS 27 slider: clear at one end, tinted at the other.
    set['--glass-fill'] = `${Math.round(18 + look.clarity * 0.74)}%`;
    set['--glass-blur'] = `${(3 + look.clarity * 0.2).toFixed(1)}px`;
    // The blur behind the header has a veil of white or black, for its letters.
    set['--flk-veil'] = (0.42 + look.clarity * 0.0035).toFixed(3);
    // How much of the accent is in it.
    set['--glass-tint'] = `${(3 + look.clarity * 0.11).toFixed(1)}%`;
  }
  for (const [k, v] of Object.entries(set)) root.style.setProperty(k, v);
  // What the next page load needs to paint its very first frame right. index.html reads it before anything is drawn.
  try {
    localStorage.setItem(
      'flickroll-demo:paint',
      JSON.stringify({
        mode: look.mode,
        theme: now,
        look: look.look,
        shapes: root.dataset.shapes,
        css: root.style.cssText,
      }),
    );
  } catch {
    /* it only flashes then */
  }
  for (const f of listeners) f();
}
export function change(next) {
  const swap = 'look' in next && next.look !== look.look;
  Object.assign(look, next);
  localStorage.setItem(KEY, JSON.stringify(look));
  if (
    (swap || 'mode' in next) &&
    document.startViewTransition &&
    !matchMedia('(prefers-reduced-motion: reduce)').matches
  )
    document.startViewTransition(apply);
  else apply();
}
dark.addEventListener('change', apply);
apply();

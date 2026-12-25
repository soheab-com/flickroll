// The colour of the browser's own bars.
//
// Android takes it from <meta name="theme-color">. Safari ignores that since iOS 26. It looks at what the page has at its
// edges: something fixed that touches the edge gives its colour to the bar, and when nothing does the page itself shows
// through, blurred.

export type EdgeStyle = 'blur' | 'color' | 'plain';

let meta: HTMLMetaElement | null = null;
/** Set the colour of the bars on Android. Any CSS colour. */
export function setThemeColor(color: string) {
  const context = document.createElement('canvas').getContext('2d')!;
  context.fillStyle = color;
  context.fillRect(0, 0, 1, 1);
  const [r, g, b] = context.getImageData(0, 0, 1, 1).data;
  for (const old of document.querySelectorAll('meta[name="theme-color"]')) if (old !== meta) old.remove();
  if (!meta?.isConnected) {
    meta = document.createElement('meta');
    meta.name = 'theme-color';
    document.head.append(meta);
  }
  meta.content = `rgb(${r},${g},${b})`;
}

/** The background of the page itself. The root comes first: a body's may still be fading to another theme. */
export function pageColor(): string {
  const root = getComputedStyle(document.documentElement).backgroundColor;
  return /, 0\)$|^transparent$|\/ 0\)$/.test(root) ? getComputedStyle(document.body).backgroundColor : root;
}

/** The mean of some `#rrggbb` colours. */
export function mixColors(colors: readonly string[]): string | null {
  const known = colors.filter((color) => /^#[0-9a-f]{6}$/i.test(color));
  if (!known.length) return null;
  const mean = [1, 3, 5].map((i) =>
    Math.round(
      Math.sqrt(known.reduce((sum, hex) => sum + Number.parseInt(hex.slice(i, i + 2), 16) ** 2, 0) / known.length),
    ),
  );
  return `#${mean.map((value) => value.toString(16).padStart(2, '0')).join('')}`;
}

/** A `#rrggbb` colour half covered by black (0) or white (255), like the letters of the header need it. */
export function veil(color: string, over: 0 | 255): string {
  return `#${[1, 3, 5]
    .map((i) =>
      Math.round((Number.parseInt(color.slice(i, i + 2), 16) + over) / 2)
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')}`;
}

/** The colour along one edge of a picture, once `image.decode()` is done. Null when it can't be read. */
export function edgeColor(image: HTMLImageElement, edge: 'top' | 'bottom' = 'top'): string | null {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 1;
  const context = canvas.getContext('2d', { willReadFrequently: true })!;
  const { naturalWidth: width, naturalHeight: height } = image;
  if (!width) return null;
  const part = Math.max(1, height * 0.05);
  try {
    context.imageSmoothingQuality = 'high';
    context.drawImage(image, 0, edge === 'top' ? 0 : height - part, width, part, 0, 0, 1, 1);
    const [r, g, b, a] = context.getImageData(0, 0, 1, 1).data;
    // Nothing drawn means it isn't decoded yet, or see-through there.
    if (!a) return null;
    return `#${[r!, g!, b!].map((value) => value.toString(16).padStart(2, '0')).join('')}`;
  } catch {
    return null; // From another site.
  }
}

/**
 * A thin strip at the top that gives its colour to the status bar. There is none at the bottom: Safari would paint its
 * whole toolbar with it, and without one the pictures show through.
 */
export function createEdge() {
  const strip = document.createElement('div');
  strip.className = 'flk-edge';
  strip.setAttribute('aria-hidden', 'true');
  document.body.append(strip);
  return {
    set(color: string | null) {
      // Safari keeps the colour of something that is only see-through, so without a colour it has to be gone.
      strip.style.display = color ? '' : 'none';
      if (color && strip.style.backgroundColor !== color) strip.style.backgroundColor = color;
    },
    destroy: () => strip.remove(),
  };
}

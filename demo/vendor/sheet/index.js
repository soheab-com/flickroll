// src/adapt.ts
var COLUMNS = 26;
var MOST = 700;
var CONTRAST = 4.5;
var paper = null;
var pictures = /* @__PURE__ */ new Map();
var linear = (channel) => {
  const c = channel / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
};
var brightness = (r, g, b) => 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
function cut(width, height, box, fit, position) {
  if (fit !== "cover" && fit !== "none") return { x: 0, y: 0, w: width, h: height };
  const scale = Math.max(box.width / width, box.height / height);
  const [w, h] = [box.width / scale, box.height / scale];
  const [px = 50, py = 50] = position.split(" ").map((part) => part.endsWith("%") ? Number.parseFloat(part) : 50);
  return { x: (width - w) * px / 100, y: (height - h) * py / 100, w, h };
}
function inOrder(element) {
  const layers2 = [...element.children].map((child) => {
    const { position, zIndex } = getComputedStyle(child);
    const z = Number.parseInt(zIndex, 10);
    return { child, at: Number.isNaN(z) ? position === "static" ? 0 : 0.5 : z < 0 ? z : z + 0.5 };
  });
  return layers2.sort((a, b) => a.at - b.at).map(({ child }) => child);
}
function picture(url, loaded) {
  let image = pictures.get(url);
  if (!image) {
    image = new Image();
    pictures.set(url, image);
    image.addEventListener("load", loaded, { once: true });
    image.src = url;
  }
  return image.complete && image.naturalWidth ? image : null;
}
function lookBehind(area, skip, dim, again) {
  if (area.width < 1 || area.height < 1) return null;
  const rows = Math.max(1, Math.round(COLUMNS * area.height / area.width));
  paper ??= document.createElement("canvas").getContext("2d", { willReadFrequently: true });
  if (!paper) return null;
  const { canvas } = paper;
  canvas.width = COLUMNS;
  canvas.height = rows;
  const [sx, sy] = [COLUMNS / area.width, rows / area.height];
  const put = (box) => [(box.left - area.left) * sx, (box.top - area.top) * sy, box.width * sx, box.height * sy];
  paper.imageSmoothingQuality = "medium";
  paper.fillStyle = getComputedStyle(document.documentElement).colorScheme.includes("dark") && matchMedia("(prefers-color-scheme: dark)").matches ? "#121212" : "#fff";
  paper.fillRect(0, 0, COLUMNS, rows);
  let looked = 0;
  const paint = (element) => {
    if (element === skip || looked > MOST || element.classList.contains("lg-sheet-layer")) return;
    looked++;
    const style = getComputedStyle(element);
    const alpha = Number(style.opacity);
    if (style.display === "none" || !alpha) return;
    const box = element.getBoundingClientRect();
    const near = box.right > area.left && box.left < area.right && box.bottom > area.top && box.top < area.bottom;
    if (near && style.visibility !== "hidden") {
      const context = paper;
      context.globalAlpha = alpha;
      const { backgroundColor, backgroundImage } = style;
      if (backgroundColor !== "rgba(0, 0, 0, 0)" && backgroundColor !== "transparent") {
        context.fillStyle = backgroundColor;
        context.fillRect(...put(box));
      }
      const url = backgroundImage.match(/url\("(.+?)"\)/)?.[1];
      const source = element instanceof HTMLImageElement ? element.complete && element.naturalWidth ? element : null : element instanceof HTMLVideoElement ? element.readyState > 1 ? element : null : element instanceof HTMLCanvasElement ? element : url ? picture(url, again) : null;
      if (element instanceof HTMLImageElement && !source) element.addEventListener("load", again, { once: true });
      if (source) {
        const width = source instanceof HTMLImageElement ? source.naturalWidth : source instanceof HTMLVideoElement ? source.videoWidth : source.width;
        const height = source instanceof HTMLImageElement ? source.naturalHeight : source instanceof HTMLVideoElement ? source.videoHeight : source.height;
        const part = url && source !== element ? cut(width, height, box, style.backgroundSize, style.backgroundPosition) : cut(width, height, box, style.objectFit, style.objectPosition);
        if (width && height) context.drawImage(source, part.x, part.y, part.w, part.h, ...put(box));
      }
      context.globalAlpha = 1;
    }
    if (near || style.overflow === "visible") for (const child of inOrder(element)) paint(child);
  };
  paint(document.documentElement);
  if (dim > 0) {
    paper.fillStyle = `rgb(0 0 0 / ${dim})`;
    paper.fillRect(0, 0, COLUMNS, rows);
  }
  try {
    const { data } = paper.getImageData(0, 0, COLUMNS, rows);
    const spots = [];
    for (let i = 0; i < data.length; i += 4) spots.push(brightness(data[i], data[i + 1], data[i + 2]));
    return { spots: spots.sort((a, b) => a - b) };
  } catch {
    paper = null;
    return null;
  }
}
function brightnessOf(color) {
  const probe = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
  if (!probe) return 0;
  probe.canvas.width = probe.canvas.height = 1;
  probe.fillStyle = color;
  probe.fillRect(0, 0, 1, 1);
  const [r, g, b] = probe.getImageData(0, 0, 1, 1).data;
  return brightness(r, g, b);
}
var contrast = (a, b) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
function judge(behind, inks, wanted, now) {
  const { spots } = behind;
  const dark = spots[Math.floor(spots.length * 0.06)] ?? 0;
  const light = spots[Math.floor(spots.length * 0.94)] ?? 1;
  const needs = ({ text, surface }) => {
    const hard = text > surface ? light : dark;
    for (let tint = wanted; tint < 1; tint += 0.03)
      if (contrast(text, hard + (surface - hard) * tint) >= CONTRAST) return tint;
    return 1;
  };
  let best = null;
  for (const scheme of [now, now === "light" ? "dark" : "light"]) {
    const ink = inks[scheme];
    if (!ink) continue;
    const tint = needs(ink);
    if (!best || tint < best.tint - 0.09) best = { scheme, tint };
  }
  return best ?? { scheme: now, tint: wanted };
}

// src/frost.ts
var SMALL = 4;
function soften({ data, width, height }, sigma) {
  const reach = Math.round(Math.sqrt(sigma * sigma + 0.25) - 0.5);
  if (reach < 1) return;
  const line = new Float32Array(Math.max(width, height));
  const pass = (from, step, length) => {
    const at = (i) => data[from + Math.min(length - 1, Math.max(0, i)) * step];
    let sum = 0;
    for (let i = -reach; i <= reach; i++) sum += at(i);
    for (let i = 0; i < length; i++) {
      line[i] = sum / (reach * 2 + 1);
      sum += at(i + reach + 1) - at(i - reach);
    }
    for (let i = 0; i < length; i++) data[from + i * step] = line[i];
  };
  for (let channel = 0; channel < 3; channel++)
    for (let round = 0; round < 3; round++) {
      for (let y = 0; y < height; y++) pass(y * width * 4 + channel, 4, width);
      for (let x = 0; x < width; x++) pass(x * 4 + channel, width * 4, height);
    }
}
function saturate({ data }, amount) {
  if (amount === 1) return;
  for (let i = 0; i < data.length; i += 4) {
    const [r, g, b] = [data[i], data[i + 1], data[i + 2]];
    const grey = (0.213 * r + 0.715 * g + 0.072 * b) * (1 - amount);
    data[i] = grey + r * amount;
    data[i + 1] = grey + g * amount;
    data[i + 2] = grey + b * amount;
  }
}
function lensOf(columns, rows, width, height, depth, pull, whole, round) {
  const bend = (into) => (1 - Math.sqrt(1 - Math.min(1, into / depth) ** 2)) * pull;
  const shift = new Float32Array(columns * rows * 2);
  for (let row = 0; row < rows; row++) {
    const y = (row + 0.5) / rows * height;
    const low = whole && y > height / 2;
    const ny = Math.max(0, depth - (low ? height - y : y));
    for (let column = 0; column < columns; column++) {
      const x = (column + 0.5) / columns * width;
      const right = x > width / 2;
      const nx = Math.max(0, depth - (right ? width - x : x));
      const length = Math.hypot(nx, ny);
      if (!length) continue;
      const i = (row * columns + column) * 2;
      const [dx, dy] = round ? [nx / length * bend(length), ny / length * bend(length)] : [bend(nx), bend(ny)];
      shift[i] = right ? -dx : dx;
      shift[i + 1] = low ? -dy : dy;
    }
  }
  return shift;
}
function look(from, to, shift, width, height, { x: left, y: top, scale }) {
  const { data, width: across, height: down } = from;
  const per = 1 / (scale * SMALL);
  for (let row = 0; row < to.height; row++)
    for (let column = 0; column < to.width; column++) {
      const i = row * to.width + column;
      const x = ((column + 0.5) / to.width * width + shift[i * 2] - left) * per - 0.5;
      const y = ((row + 0.5) / to.height * height + shift[i * 2 + 1] - top) * per - 0.5;
      const px = Math.min(across - 1, Math.max(0, x));
      const py = Math.min(down - 1, Math.max(0, y));
      const x0 = Math.floor(px);
      const y0 = Math.floor(py);
      const x1 = Math.min(across - 1, x0 + 1);
      const y1 = Math.min(down - 1, y0 + 1);
      const fx = px - x0;
      const fy = py - y0;
      const a = (y0 * across + x0) * 4;
      const b = (y0 * across + x1) * 4;
      const c = (y1 * across + x0) * 4;
      const d = (y1 * across + x1) * 4;
      const o = i * 4;
      for (let channel = 0; channel < 3; channel++) {
        const upper = data[a + channel] * (1 - fx) + data[b + channel] * fx;
        const lower = data[c + channel] * (1 - fx) + data[d + channel] * fx;
        to.data[o + channel] = upper * (1 - fy) + lower * fy;
      }
      to.data[o + 3] = 255;
    }
}

// src/layer.ts
var stack = [];
var layers = /* @__PURE__ */ new Map();
function layerIn(container) {
  let layer = layers.get(container);
  if (!layer?.isConnected) {
    layer = document.createElement("div");
    layer.className = "lg-sheet-layer";
    container.append(layer);
    layers.set(container, layer);
  }
  return layer;
}
function dropEmptyLayers() {
  for (const [container, layer] of layers) {
    if (layer.childElementCount) continue;
    layer.remove();
    layers.delete(container);
  }
}
var topSheet = () => stack.at(-1);
var below = (sheet) => stack[stack.indexOf(sheet) - 1];
function push(sheet) {
  if (!stack.includes(sheet)) stack.push(sheet);
  refresh();
}
function remove(sheet) {
  const index = stack.indexOf(sheet);
  if (index >= 0) stack.splice(index, 1);
  sheet.element.inert = false;
  if (!stack.length) paintPage(0, null);
  refresh();
  for (const other of stack) other.repaint();
  dropEmptyLayers();
}
function refresh() {
  const blocking = stack.filter((sheet) => sheet.blocking);
  const top = blocking.at(-1);
  for (const sheet of stack) {
    const covered = top !== void 0 && stack.indexOf(sheet) < stack.indexOf(top);
    sheet.element.inert = covered;
    if (sheet === top) sheet.element.setAttribute("aria-modal", "true");
    else sheet.element.removeAttribute("aria-modal");
  }
  setPageInert(top !== void 0, top?.scope ?? null);
  if (top && stack.some((sheet) => sheet.blocking && lockWanted.has(sheet))) lockScroll();
  else unlockScroll();
}
var inerted = /* @__PURE__ */ new Set();
function setPageInert(on, scope) {
  for (const element of inerted) element.inert = false;
  inerted.clear();
  if (!on) return;
  const keep = new Set(layers.values());
  for (const element of Array.from((scope ?? document.body).children)) {
    if (keep.has(element) || [...keep].some((layer) => element.contains(layer))) continue;
    if (element.inert || element instanceof HTMLScriptElement || element instanceof HTMLStyleElement) continue;
    element.inert = true;
    inerted.add(element);
  }
}
var lockWanted = /* @__PURE__ */ new WeakSet();
function wantsScrollLock(sheet, on) {
  if (on) lockWanted.add(sheet);
  else lockWanted.delete(sheet);
}
var lockedAt = -1;
var saved = "";
function lockScroll() {
  if (lockedAt >= 0) return;
  lockedAt = window.scrollY;
  const body = document.body.style;
  saved = body.cssText;
  body.position = "fixed";
  body.top = `-${lockedAt}px`;
  body.left = "0";
  body.right = "0";
  body.overflow = "hidden";
}
function unlockScroll() {
  if (lockedAt < 0) return;
  const y = lockedAt;
  lockedAt = -1;
  document.body.style.cssText = saved;
  window.scrollTo({ top: y, behavior: "instant" });
}
var painted = /* @__PURE__ */ new Map();
var lastLift = 0;
function resetPage() {
  paintPage(0, null);
}
function paintPage(lift, options) {
  if (lift === lastLift && (lift === 0 || options)) return;
  lastLift = lift;
  const root = document.documentElement;
  if (lift <= 1e-3 || !options) {
    for (const [element, style] of painted) element.style.cssText = style;
    painted.clear();
    moved = { scale: 1, y: 0 };
    root.classList.remove("lg-sheet-stepped-back");
    return;
  }
  const { scale = 0.065, offset = 12, radius = 12, dim = 0, tilt = 0 } = options;
  if (!painted.size) {
    for (const element of stepBackTargets(options)) {
      painted.set(element, element.style.cssText);
      const scrolled = lockedAt >= 0 ? lockedAt : window.scrollY;
      const top = element.getBoundingClientRect().top + scrolled;
      element.style.transformOrigin = getComputedStyle(element).position === "fixed" ? "50% 50%" : `50% ${scrolled + window.innerHeight / 2 - top}px`;
      element.style.willChange = "transform";
      if (radius) {
        element.style.borderRadius = `${radius}px`;
        element.style.overflow = "clip";
      }
    }
    root.classList.add("lg-sheet-stepped-back");
  }
  moved = { scale: 1 - lift * scale, y: lift * offset };
  const lean = tilt ? `perspective(${Math.round(window.innerHeight * 1.4)}px) ` : "";
  const transform = `${lean}translate3d(0, ${lift * offset}px, 0) scale(${1 - lift * scale})${tilt ? ` rotateX(${lift * tilt}deg)` : ""}`;
  for (const element of painted.keys()) {
    element.style.transform = transform;
    if (dim) element.style.filter = `brightness(${1 - lift * dim})`;
  }
}
var pageMove = () => moved;
var moved = { scale: 1, y: 0 };
function stepBackTargets(options) {
  const { targets } = options;
  if (typeof targets === "function") return [...targets()];
  if (typeof targets === "string") return Array.from(document.querySelectorAll(targets));
  const marked = Array.from(document.querySelectorAll("[data-sheet-page]"));
  if (marked.length) return marked;
  const keep = new Set(layers.values());
  return Array.from(document.body.children).filter(
    (element) => !keep.has(element) && !(element instanceof HTMLScriptElement || element instanceof HTMLStyleElement) && getComputedStyle(element).position !== "fixed"
  );
}

// src/refraction.ts
var svgNamespace = "http://www.w3.org/2000/svg";
var filterSequence = 0;
function svgElement(name, attributes) {
  const element = document.createElementNS(svgNamespace, name);
  for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, String(value));
  return element;
}
var GLASS_INDEX = 1.5;
var RIM_HEIGHT = 1;
var SLAB = 0.5;
var PROFILE_STEPS = 128;
var squircle = (x) => (1 - (1 - x) ** 4) ** 0.25;
function rimProfile() {
  const table = new Float64Array(PROFILE_STEPS + 1);
  const step = 1 / PROFILE_STEPS;
  for (let i = 0; i <= PROFILE_STEPS; i++) {
    const x = Math.min(1, Math.max(step / 4, i * step));
    const a = Math.max(0, x - step / 4);
    const b = Math.min(1, x + step / 4);
    const slope = (squircle(b) - squircle(a)) / (b - a) * RIM_HEIGHT;
    const incidence = Math.atan(slope);
    const refracted = Math.asin(Math.sin(incidence) / GLASS_INDEX);
    table[i] = Math.tan(incidence - refracted) * (squircle(x) * RIM_HEIGHT + SLAB);
  }
  table[PROFILE_STEPS] = 0;
  return table;
}
var profile;
function rimBend(x) {
  profile ??= rimProfile();
  const at = Math.min(1, Math.max(0, x)) * PROFILE_STEPS;
  const i = Math.min(PROFILE_STEPS - 1, Math.floor(at));
  return profile[i] + (profile[i + 1] - profile[i]) * (at - i);
}
function rimShape(radius, kind) {
  if (kind === "clear") {
    const rim2 = Math.max(6, Math.min(48, radius * 0.95));
    return { rim: rim2, scale: Math.ceil(rim2 * 1.05), kind };
  }
  if (kind === "edge") return { rim: Math.max(6, radius * 0.95), scale: Math.round(radius * 3), kind };
  if (kind === "fold") return { rim: Math.max(6, radius * 0.7), scale: Math.round(radius * 3), kind };
  const rim = Math.max(6, radius * 0.8);
  return { rim, scale: Math.ceil(2 * rim * rimBend(0)) + 1, kind };
}
function rimPixels(width, height, corner, kind) {
  const data = new Uint8ClampedArray(width * height * 4);
  const radius = Math.max(4, Math.min(corner, width / 2, height / 2));
  const { rim, scale } = rimShape(radius, kind);
  const half = (offset, flat) => Math.sign(offset) * Math.max(0, Math.abs(offset) - flat);
  const flatX = width / 2 - radius;
  const flatY = height / 2 - radius;
  const middleStart = Math.max(0, Math.ceil(radius - 0.5));
  const put = (x, y, r, g) => {
    const index = (y * width + x) * 4;
    data[index] = r;
    data[index + 1] = g;
    data[index + 2] = 128;
    data[index + 3] = 255;
  };
  for (let y = 0; y < Math.ceil(height / 2); y++) {
    const dy = y + 0.5 - height / 2;
    const ny = half(dy, flatY);
    const mirrorY = height - 1 - y;
    for (let x = 0; x < Math.ceil(width / 2); x++) {
      if (x > middleStart) {
        const from = (y * width + middleStart) * 4;
        const fromMirror = (mirrorY * width + middleStart) * 4;
        put(x, y, data[from], data[from + 1]);
        put(width - 1 - x, y, data[from], data[from + 1]);
        put(x, mirrorY, data[fromMirror], data[fromMirror + 1]);
        put(width - 1 - x, mirrorY, data[fromMirror], data[fromMirror + 1]);
        continue;
      }
      const dx = x + 0.5 - width / 2;
      const nx = half(dx, flatX);
      const length = Math.hypot(nx, ny);
      let outward;
      if (kind === "clear") {
        const depth = Math.min(rim, Math.max(0, radius - length));
        outward = depth - rim * (depth / rim) ** 4;
      } else if (kind === "fold" || kind === "edge") {
        const edge = Math.min(1, Math.max(0, (length - radius + rim) / rim));
        outward = -(1 - Math.sqrt(1 - edge * edge)) * scale / 2;
      } else {
        outward = -rimBend((radius - length) / rim) * rim;
      }
      const unit = outward * 255 / scale / (length || 1);
      const px = nx * unit;
      const py = ny * unit;
      const clamp2 = (value) => Math.min(255, Math.max(0, value));
      put(x, y, clamp2(128 + px), clamp2(128 + py));
      put(width - 1 - x, y, clamp2(128 - px), clamp2(128 + py));
      put(x, mirrorY, clamp2(128 + px), clamp2(128 - py));
      put(width - 1 - x, mirrorY, clamp2(128 - px), clamp2(128 - py));
    }
  }
  return data;
}
var rimMaps = /* @__PURE__ */ new Map();
var RIM_MAP_CACHE_SIZE = 24;
function rimMap(width, height, corner, kind) {
  const key = `${width}x${height}r${corner}${kind}`;
  const cached = rimMaps.get(key);
  if (cached) {
    rimMaps.delete(key);
    rimMaps.set(key, cached);
    return cached;
  }
  const url = drawRimMap(width, height, corner, kind);
  if (url) {
    rimMaps.set(key, url);
    if (rimMaps.size > RIM_MAP_CACHE_SIZE) rimMaps.delete(rimMaps.keys().next().value);
  }
  return url;
}
var drawRimMap = (width, height, corner, kind) => drawPixels(width, height, rimPixels(width, height, corner, kind));
function drawPixels(width, height, pixels) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (!context) return null;
  const image = context.createImageData(width, height);
  image.data.set(pixels);
  context.putImageData(image, 0, 0);
  return canvas.toDataURL();
}
function dispersed(scale, clear) {
  const bend = (amount, result) => svgElement("feDisplacementMap", {
    in: "SourceGraphic",
    in2: "rim",
    xChannelSelector: "R",
    yChannelSelector: "G",
    scale: amount,
    result
  });
  if (clear) return [bend(scale, "bent")];
  const only = (channel, from, result) => svgElement("feColorMatrix", {
    in: from,
    type: "matrix",
    result,
    values: [0, 1, 2].map((row) => [0, 1, 2, 3, 4].map((column) => row === channel && column === row ? 1 : 0).join(" ")).concat("0 0 0 1 0").join(" ")
  });
  return [
    bend(scale * (1 - DISPERSION), "red"),
    only(0, "red", "r"),
    bend(scale, "green"),
    only(1, "green", "g"),
    bend(scale * (1 + DISPERSION), "blue"),
    only(2, "blue", "b"),
    svgElement("feBlend", { in: "r", in2: "g", mode: "screen", result: "rg" }),
    svgElement("feBlend", { in: "rg", in2: "b", mode: "screen" })
  ];
}
var DISPERSION = 0.06;
function fillBend(filter, map, width, height, scale) {
  const short = Math.min(width, height);
  const kx = short / width;
  const ky = short / height;
  for (const [name, value] of Object.entries({ x: 0, y: 0, width: 1, height: 1 }))
    filter.setAttribute(name, String(value));
  filter.replaceChildren(
    svgElement("feImage", { href: map, x: 0, y: 0, width: 1, height: 1, preserveAspectRatio: "none", result: "raw" }),
    svgElement("feColorMatrix", {
      in: "raw",
      type: "matrix",
      result: "rim",
      values: `${kx} 0 0 0 ${(1 - kx) / 2} 0 ${ky} 0 0 ${(1 - ky) / 2} 0 0 1 0 0 0 0 0 1 0`
    }),
    svgElement("feDisplacementMap", {
      in: "SourceGraphic",
      in2: "rim",
      xChannelSelector: "R",
      yChannelSelector: "G",
      scale: scale / short
    })
  );
}
var filterProperty = "--lg-sheet-refraction-filter";
var blurProperty = "--lg-sheet-blur";
function rendersBackdropSvgFilters() {
  const data = navigator.userAgentData;
  if (data?.brands?.some(({ brand }) => brand === "Chromium")) return true;
  return /Chrome\//.test(navigator.userAgent);
}
function refractionMode() {
  if (CSS.supports("backdrop-filter", "url(#lg-sheet-test)") && rendersBackdropSvgFilters()) return "backdrop";
  if (CSS.supports("filter", "url(#lg-sheet-test)")) return "copy";
  return void 0;
}
function mountRefraction(nav, mode, chosen) {
  const sources = chosen ?? "[data-sheet-refract]";
  const assets = svgElement("svg", { "aria-hidden": "true", class: "lg-sheet__refraction-assets" });
  const layers2 = /* @__PURE__ */ new Map();
  const reduced = matchMedia("(prefers-reduced-transparency: reduce)");
  const listeners = new AbortController();
  let transparency;
  let pending = 0;
  function createLayer(target) {
    const id = `lg-sheet-refraction-${++filterSequence}`;
    const units = mode === "copy" ? "objectBoundingBox" : "userSpaceOnUse";
    const filter = svgElement("filter", {
      id,
      filterUnits: units,
      primitiveUnits: units,
      "color-interpolation-filters": "sRGB"
    });
    assets.append(filter);
    observer.observe(target);
    const layer = { filter, version: 0, width: 0, height: 0, radius: 0, clear: false };
    if (mode === "copy") {
      layer.copy = document.createElement("span");
      layer.copy.className = "lg-sheet__refraction-copy";
      layer.copy.setAttribute("aria-hidden", "true");
      const lens = document.createElement("span");
      lens.className = "lg-sheet__refraction-lens";
      const frame = document.createElement("span");
      frame.className = "lg-sheet__refraction-frame";
      lens.append(frame);
      layer.copy.append(lens);
      target.prepend(layer.copy);
      fillCopy(layer.copy);
    }
    return layer;
  }
  const opaque = (color) => Boolean(color) && color !== "transparent" && !/^rgba\(.*,\s*0\)$/.test(color);
  function backgroundBehind(element) {
    for (let node = element; node; node = node.parentElement) {
      const color = getComputedStyle(node).backgroundColor;
      if (opaque(color)) return color;
    }
    return "canvas";
  }
  function pinnedToViewport(element) {
    for (let node = element; node; node = node.parentElement) {
      const position = getComputedStyle(node).position;
      if (position === "fixed") return true;
      if (position === "sticky") return false;
    }
    return false;
  }
  function sourceElements() {
    const found = typeof sources === "string" ? document.querySelectorAll(sources) : sources();
    return [...found].filter(
      (element) => !nav.contains(element) && (chosen !== void 0 || element.getAttribute("data-sheet-refract") === "scroll" || pinnedToViewport(element))
    );
  }
  const lensOf2 = (copy) => copy.firstElementChild;
  const frameOf = (copy) => lensOf2(copy).firstElementChild;
  function pointLens(layer) {
    if (!layer.copy || !layer.version) return;
    const filter = layer.flipped && layer.twin ? layer.twin : layer.filter;
    lensOf2(layer.copy).style.filter = `url(#${filter.id})`;
  }
  const clones = /* @__PURE__ */ new Map();
  function fillCopy(copy) {
    const pairs = [];
    for (const source of sourceElements()) {
      const clone = source.cloneNode(true);
      clone.removeAttribute("id");
      for (const element of clone.querySelectorAll("[id]")) element.removeAttribute("id");
      clone.inert = true;
      if (!opaque(getComputedStyle(source).backgroundColor)) clone.style.backgroundColor = backgroundBehind(source);
      pairs.push([source, clone]);
    }
    frameOf(copy).replaceChildren(...pairs.map(([, clone]) => clone));
    clones.set(copy, pairs);
  }
  function align() {
    aligning = 0;
    for (const [target, layer] of layers2) {
      if (!layer.copy) continue;
      const box = target.getBoundingClientRect();
      layer.flipped = !layer.flipped;
      pointLens(layer);
      for (const [source, clone] of clones.get(layer.copy) ?? []) {
        const rect = source.getBoundingClientRect();
        const style = clone.style;
        style.setProperty("position", "absolute", "important");
        style.setProperty("inset", "auto", "important");
        style.setProperty("margin", "0", "important");
        style.setProperty("box-sizing", "border-box", "important");
        style.left = "0";
        style.top = "0";
        style.width = `${rect.width}px`;
        style.height = `${rect.height}px`;
        let x = rect.left - box.left;
        let y = rect.top - box.top;
        style.translate = `${x}px ${y}px`;
        const first = source.firstElementChild;
        const copied = clone.firstElementChild;
        if (first && copied) {
          const want = first.getBoundingClientRect();
          const got = copied.getBoundingClientRect();
          x += want.left - got.left;
          y += want.top - got.top;
          if (x !== rect.left - box.left || y !== rect.top - box.top) style.translate = `${x}px ${y}px`;
        }
      }
    }
  }
  let aligning = 0;
  function scheduleAlign() {
    if (!aligning) aligning = requestAnimationFrame(align);
  }
  function paint() {
    pending = 0;
    const active = transparency === void 0 ? !reduced.matches : transparency > 0;
    const clear = transparency === 100;
    for (const [target, layer] of layers2) {
      if (!active || layer.copy && !clones.get(layer.copy)?.length) {
        target.style.removeProperty(filterProperty);
        target.style.removeProperty(blurProperty);
        if (layer.copy) lensOf2(layer.copy).style.removeProperty("filter");
        continue;
      }
      const rect = target.getBoundingClientRect();
      const width = Math.round(rect.width);
      const height = Math.round(rect.height);
      if (width < 8 || height < 8) continue;
      const radius = Math.round(
        Math.min(parseFloat(getComputedStyle(target).borderTopLeftRadius) || Infinity, width / 2, height / 2)
      );
      if (width !== layer.width || height !== layer.height || radius !== layer.radius || clear !== layer.clear) {
        const kind = clear ? "clear" : layer.copy ? "fold" : "lens";
        const map = rimMap(width, height, radius, kind);
        if (!map) continue;
        layer.width = width;
        layer.height = height;
        layer.radius = radius;
        layer.clear = clear;
        const scale = rimShape(radius, kind).scale;
        if (layer.copy) void buildCopyFilter(layer, map, width, height, scale);
        else {
          const pad = Math.ceil(radius * 1.7);
          for (const [name, value] of Object.entries({
            x: -pad,
            y: -pad,
            width: width + 2 * pad,
            height: height + 2 * pad
          })) {
            layer.filter.setAttribute(name, String(value));
          }
          layer.filter.replaceChildren(
            svgElement("feImage", { href: map, x: 0, y: 0, width, height, preserveAspectRatio: "none", result: "rim" }),
            ...dispersed(scale, clear)
          );
        }
      }
      if (!layer.copy) target.style.setProperty(filterProperty, `url(#${layer.filter.id})`);
      else pointLens(layer);
      target.style.setProperty(blurProperty, "0px");
    }
  }
  function hasOwnContent(element) {
    if (element instanceof HTMLImageElement || element instanceof HTMLVideoElement || element instanceof HTMLCanvasElement || element instanceof SVGSVGElement || element instanceof HTMLIFrameElement)
      return true;
    for (const node of element.childNodes) {
      if (node.nodeType === Node.TEXT_NODE && node.textContent?.trim()) return true;
    }
    return getComputedStyle(element).backgroundImage !== "none";
  }
  const imageColors = /* @__PURE__ */ new Map();
  function imageColor(url) {
    const known = imageColors.get(url);
    if (known === void 0) {
      const image = new Image();
      if (new URL(url, location.href).origin !== location.origin) image.crossOrigin = "anonymous";
      image.src = url;
      imageColors.set(
        url,
        image.decode().then(() => {
          const canvas = document.createElement("canvas");
          canvas.width = canvas.height = 8;
          const context = canvas.getContext("2d", { willReadFrequently: true });
          if (!context) throw new Error("no canvas");
          context.drawImage(image, 0, 0, 8, 8);
          const data = context.getImageData(0, 0, 8, 8).data;
          let r = 0, g = 0, b = 0, weight = 0;
          for (let k = 0; k < data.length; k += 4) {
            const a = data[k + 3] / 255;
            r += data[k] * a;
            g += data[k + 1] * a;
            b += data[k + 2] * a;
            weight += a;
          }
          imageColors.set(url, weight ? [r / weight, g / weight, b / weight] : null);
          scheduleCheck();
        }).catch(() => {
          imageColors.set(url, null);
        })
      );
      return void 0;
    }
    return known instanceof Promise ? void 0 : known;
  }
  function imageOf(element) {
    if (element instanceof HTMLImageElement) return element.currentSrc || element.src || void 0;
    const match = /url\(["']?([^"')]+)["']?\)/.exec(getComputedStyle(element).backgroundImage);
    return match?.[1];
  }
  function behind(target) {
    const box = target.getBoundingClientRect();
    if (!box.width || !box.height) return { busy: false };
    let busy = false;
    let r = 0, g = 0, b = 0, hits = 0;
    for (const fy of [0.2, 0.5, 0.8]) {
      for (let i = 0; i < 7; i++) {
        const x = box.left + box.width * (i + 0.5) / 7;
        const y = box.top + box.height * fy;
        for (const element of document.elementsFromPoint(x, y)) {
          if (nav.contains(element) || element === document.documentElement || element === document.body) continue;
          if (!hasOwnContent(element)) continue;
          busy = true;
          const url = imageOf(element);
          const color = url ? imageColor(url) : void 0;
          if (color) {
            r += color[0];
            g += color[1];
            b += color[2];
            hits++;
          }
          break;
        }
      }
    }
    return hits >= 5 ? { busy, color: [r / hits, g / hits, b / hits] } : { busy };
  }
  const mix = (color, toward, amount) => color.map((c) => Math.round(c + (toward - c) * amount)).join(" ");
  let checking = 0;
  function checkBehind() {
    checking = 0;
    for (const target of layers2.keys()) {
      const { busy, color } = behind(target);
      target.classList.toggle("lg-sheet__glass--busy", busy);
      if (color) {
        target.style.setProperty("--lg-sheet-rim", `rgb(${mix(color, 255, 0.45)} / .8)`);
        target.style.setProperty("--lg-sheet-highlight", `rgb(${mix(color, 255, 0.7)} / .95)`);
        target.style.setProperty("--lg-sheet-shadow", `rgb(${mix(color, 0, 0.35)} / .38)`);
      } else {
        for (const name of ["--lg-sheet-rim", "--lg-sheet-highlight", "--lg-sheet-shadow"])
          target.style.removeProperty(name);
      }
    }
  }
  function scheduleCheck() {
    if (!checking) checking = requestAnimationFrame(checkBehind);
  }
  let stale = false;
  function schedule() {
    if (document.hidden) {
      stale = true;
      return;
    }
    if (!pending) pending = requestAnimationFrame(paint);
    scheduleAlign();
    scheduleCheck();
  }
  document.addEventListener(
    "visibilitychange",
    () => {
      if (document.hidden) {
        cancelAnimationFrame(pending);
        cancelAnimationFrame(aligning);
        cancelAnimationFrame(checking);
        if (pending || aligning || checking) stale = true;
        pending = aligning = checking = 0;
      } else if (stale) {
        stale = false;
        schedule();
      }
    },
    { signal: listeners.signal }
  );
  async function buildCopyFilter(layer, map, width, height, scale) {
    const image = new Image();
    image.src = map;
    try {
      await image.decode();
    } catch {
      return;
    }
    if (layer.width !== width || layer.height !== height || !layer.copy) return;
    fillBend(layer.filter, map, width, height, scale);
    layer.filter.id = `${layer.filter.id.replace(/-v\d+$/, "")}-v${++layer.version}`;
    layer.twin?.remove();
    layer.twin = layer.filter.cloneNode(true);
    layer.twin.id = `${layer.filter.id}-b`;
    layer.filter.after(layer.twin);
    const apply = () => pointLens(layer);
    apply();
    setTimeout(apply, 60);
    setTimeout(apply, 250);
  }
  const observer = new ResizeObserver(schedule);
  reduced.addEventListener("change", schedule, { signal: listeners.signal });
  addEventListener("scroll", scheduleCheck, { capture: true, passive: true, signal: listeners.signal });
  if (mode === "copy") {
    addEventListener("scroll", align, { capture: true, passive: true, signal: listeners.signal });
    observer.observe(document.documentElement);
    addEventListener("resize", scheduleAlign, { passive: true, signal: listeners.signal });
  }
  nav.after(assets);
  function removeLayer(target, layer) {
    observer.unobserve(target);
    layer.filter.remove();
    layer.twin?.remove();
    target.style.removeProperty(filterProperty);
    target.style.removeProperty(blurProperty);
    target.classList.remove("lg-sheet__glass--busy");
    for (const name of ["--lg-sheet-rim", "--lg-sheet-highlight", "--lg-sheet-shadow"])
      target.style.removeProperty(name);
    if (layer.copy) {
      clones.delete(layer.copy);
      layer.copy.remove();
    }
    layers2.delete(target);
  }
  return {
    sync(targets) {
      for (const [target, layer] of layers2) {
        if (!targets.includes(target)) removeLayer(target, layer);
      }
      for (const target of targets) {
        if (!layers2.has(target)) layers2.set(target, createLayer(target));
      }
      schedule();
    },
    /** Copy the source elements again, after their content changed. */
    refreshSources() {
      for (const layer of layers2.values()) if (layer.copy) fillCopy(layer.copy);
      schedule();
    },
    setTransparency(value) {
      transparency = value;
      schedule();
    },
    destroy() {
      listeners.abort();
      observer.disconnect();
      cancelAnimationFrame(pending);
      cancelAnimationFrame(aligning);
      cancelAnimationFrame(checking);
      for (const [target, layer] of layers2) removeLayer(target, layer);
      assets.remove();
    }
  };
}

// src/bend.ts
var STRIP = 132;
var MOST2 = 1600;
var PAUSE = 300;
var BUDGET = 4;
var SHARE = 0.3;
var sequence = 0;
function edgePixels(width, height, corner, fade) {
  const data = new Uint8ClampedArray(width * height * 4);
  const whole = fade ? height * 2 : height;
  const radius = Math.max(4, Math.min(corner, width / 2, whole / 2));
  const { rim } = rimShape(radius, "edge");
  const smooth = (at) => {
    const t = Math.min(1, Math.max(0, at));
    return t * t * (3 - 2 * t);
  };
  for (let y = 0; y < height; y++) {
    const ny = Math.max(0, Math.abs(y + 0.5 - whole / 2) - (whole / 2 - radius));
    const down = fade ? smooth((height - y - 0.5) / (height * 0.6)) : 1;
    for (let x = 0; x < width; x++) {
      const nx = Math.max(0, Math.abs(x + 0.5 - width / 2) - (width / 2 - radius));
      const inward = (radius - Math.hypot(nx, ny)) / rim;
      data[(y * width + x) * 4 + 3] = Math.round(255 * down * smooth((0.85 - inward) / 0.55));
    }
  }
  return data;
}
function* paintBehind(canvas, above, { words, sharp }, again) {
  const context = canvas.getContext("2d");
  if (!context) return false;
  const pen = context;
  canvas.width = Math.round(innerWidth * sharp);
  canvas.height = Math.round(innerHeight * sharp);
  canvas.style.width = `${innerWidth}px`;
  canvas.style.height = `${innerHeight}px`;
  pen.scale(sharp, sharp);
  const root = getComputedStyle(document.documentElement);
  pen.fillStyle = root.colorScheme.includes("dark") && (!root.colorScheme.includes("light") || matchMedia("(prefers-color-scheme: dark)").matches) ? "#121212" : "#fff";
  pen.fillRect(0, 0, innerWidth, innerHeight);
  let looked = 0;
  const shape = (box, style) => {
    const given = Number.parseFloat(style.borderTopLeftRadius) || 0;
    const radius = style.borderTopLeftRadius.includes("%") ? Math.min(box.width, box.height) * given / 100 : given;
    pen.beginPath();
    pen.roundRect(box.left, box.top, box.width, box.height, Math.min(radius, box.width / 2, box.height / 2));
  };
  const range = document.createRange();
  function* write(node, style, alpha) {
    const letters = node.data;
    if (!letters.trim()) return;
    const { scale } = pageMove();
    const put = (from, to) => {
      range.setStart(node, from);
      range.setEnd(node, to);
      const box = range.getBoundingClientRect();
      if (!box.width || box.right < 0 || box.left > innerWidth || box.bottom < 0 || box.top > innerHeight) return;
      let text = letters.slice(from, to).replace(/\s+/g, " ");
      if (style.textTransform === "uppercase") text = text.toUpperCase();
      else if (style.textTransform === "lowercase") text = text.toLowerCase();
      pen.save();
      pen.globalAlpha = alpha;
      pen.fillStyle = style.color;
      pen.font = `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
      if ("letterSpacing" in pen && style.letterSpacing !== "normal") pen.letterSpacing = style.letterSpacing;
      pen.direction = style.direction === "rtl" ? "rtl" : "ltr";
      pen.textAlign = "left";
      pen.translate(box.left, box.top);
      pen.scale(scale, scale);
      const { fontBoundingBoxAscent: up, fontBoundingBoxDescent: down } = pen.measureText(text);
      pen.fillText(text, 0, (box.height / scale - up - down) / 2 + up);
      pen.restore();
    };
    const start = letters.search(/\S/);
    const end = letters.trimEnd().length;
    range.setStart(node, start);
    range.setEnd(node, end);
    if (range.getClientRects().length < 2) {
      put(start, end);
      return;
    }
    let count = 0;
    for (const word of letters.matchAll(/\S+/g)) {
      put(word.index, word.index + word[0].length);
      if (++count > MOST2) return;
      if (count % 20 === 0) yield;
    }
  }
  function* paint(element, alpha) {
    if (++looked > MOST2 || element === above || element.classList.contains("lg-sheet-layer")) return;
    const style = getComputedStyle(element);
    const own = alpha * Number(style.opacity);
    if (style.display === "none" || !own) return;
    const box = element.getBoundingClientRect();
    const near = box.right > 0 && box.left < innerWidth && box.bottom > 0 && box.top < innerHeight;
    const clips = style.overflow !== "visible";
    if (!near && clips) return;
    if (near && style.visibility !== "hidden") {
      pen.globalAlpha = own;
      const { backgroundColor, backgroundImage } = style;
      if (backgroundColor !== "rgba(0, 0, 0, 0)" && backgroundColor !== "transparent") {
        pen.fillStyle = backgroundColor;
        shape(box, style);
        pen.fill();
      }
      const url = backgroundImage.match(/url\("(.+?)"\)/)?.[1];
      const draw = (source, width, height, fit, position) => {
        if (!width || !height) return;
        const part = cut(width, height, box, fit, position);
        pen.save();
        shape(box, style);
        pen.clip();
        pen.drawImage(source, part.x, part.y, part.w, part.h, box.left, box.top, box.width, box.height);
        pen.restore();
      };
      const back = url ? picture(url, again) : null;
      if (back) draw(back, back.naturalWidth, back.naturalHeight, style.backgroundSize, style.backgroundPosition);
      if (element instanceof HTMLImageElement) {
        if (element.complete)
          draw(element, element.naturalWidth, element.naturalHeight, style.objectFit, style.objectPosition);
      } else if (element instanceof HTMLVideoElement) {
        if (element.readyState > 1)
          draw(element, element.videoWidth, element.videoHeight, style.objectFit, style.objectPosition);
      } else if (element instanceof HTMLCanvasElement)
        draw(element, element.width, element.height, style.objectFit, style.objectPosition);
    }
    if (element instanceof SVGElement) return;
    if (clips) {
      pen.save();
      shape(box, style);
      pen.clip();
    }
    yield;
    if (words && near && style.visibility !== "hidden") {
      for (const node of element.childNodes) if (node instanceof Text) yield* write(node, style, own);
    }
    for (const child of inOrder(element)) yield* paint(child, own);
    if (clips) pen.restore();
  }
  try {
    yield* paint(document.documentElement, 1);
  } catch {
    return false;
  }
  return true;
}
async function still(canvas) {
  let url = "";
  try {
    const blob = await new Promise((done) => canvas.toBlob(done, "image/jpeg", 0.92));
    if (!blob) return canvas;
    url = URL.createObjectURL(blob);
    const image = new Image();
    image.alt = "";
    image.src = url;
    image.style.width = canvas.style.width;
    image.style.height = canvas.style.height;
    await image.decode();
    return image;
  } catch {
    if (url) URL.revokeObjectURL(url);
    return canvas;
  }
}
function blurred(canvas, blur) {
  try {
    const image = canvas.getContext("2d")?.getImageData(0, 0, canvas.width, canvas.height);
    if (!image) return null;
    soften(image, blur / SMALL);
    saturate(
      image,
      Number(getComputedStyle(document.documentElement).getPropertyValue("--lg-sheet-saturation")) || 1.7
    );
    return image;
  } catch {
    return null;
  }
}
var release = (surface) => {
  if (surface instanceof HTMLImageElement) URL.revokeObjectURL(surface.src);
};
function mountBend(sheet, whole, wanted) {
  const span = (name) => Object.assign(document.createElement("span"), { className: name });
  const box = span("lg-sheet__bend");
  box.setAttribute("aria-hidden", "true");
  const lens = span("lg-sheet__refraction-lens");
  const frame = span("lg-sheet__refraction-frame");
  let surface = document.createElement("canvas");
  const shade = span("lg-sheet__bend-shade");
  frame.append(surface, shade);
  lens.append(frame);
  box.append(lens, span("lg-sheet__bend-tint"));
  const assets = svgElement("svg", { "aria-hidden": "true", class: "lg-sheet__refraction-assets" });
  box.append(assets);
  box.style.visibility = "hidden";
  box.style.opacity = "0";
  sheet.prepend(box);
  const id = `lg-sheet-bend-${++sequence}`;
  let size = "";
  let made = "rim";
  let version = 0;
  let ready = false;
  let drawn = false;
  let flipped = false;
  let gone = false;
  let paintedAt = -Infinity;
  let hidden = false;
  let stale = false;
  let timer;
  let frameId = 0;
  let behind = null;
  let frost = null;
  let last = { dim: 0, color: "#000" };
  let placed = "";
  let then = pageMove();
  async function shape() {
    const all = whole();
    const { style, depth } = wanted();
    const width = sheet.offsetWidth;
    const height = all || style === "lens" ? sheet.offsetHeight : Math.min(sheet.offsetHeight, STRIP);
    if (width < 8 || height < 8) return;
    const radius = Math.round(Number.parseFloat(getComputedStyle(sheet).borderTopLeftRadius) || 0);
    const next = `${width} ${height} ${radius} ${all} ${style} ${depth}`;
    if (next === size) return;
    if (style !== made) drawn = false;
    made = style;
    size = next;
    const corner = Math.max(4, radius);
    const cover = (mask2) => {
      for (const name of ["-webkit-mask", "mask"])
        if (mask2) box.style.setProperty(name, `url(${mask2}) 0 0 / 100% 100% no-repeat`);
        else box.style.removeProperty(name);
      box.style.height = `${height}px`;
    };
    if (style !== "rim") {
      const deep = Math.min(depth ?? 240, width / 2, all ? height / 2 : height);
      const size2 = Math.max(style === "lens" ? 6 : SMALL, Math.sqrt(width * height / 4e4));
      const canvas = document.createElement("canvas");
      canvas.width = Math.ceil(width / size2);
      canvas.height = Math.ceil(height / size2);
      canvas.style.width = "100%";
      canvas.style.height = "100%";
      const pen = canvas.getContext("2d");
      const { rim, scale } = rimShape(corner, "edge");
      const [reach, pull] = style === "lens" ? [deep, deep * 0.76] : [rim, scale / 2];
      if (!pen) return;
      const shift = lensOf(canvas.width, canvas.height, width, height, reach, pull, all, style !== "lens");
      frost = { width, height, shift, pen, to: pen.createImageData(canvas.width, canvas.height) };
      cover(style === "lens" ? null : drawPixels(width, height, edgePixels(width, height, corner, !all)));
      lens.style.filter = "";
      change(canvas);
      ready = true;
      show();
      return;
    }
    frost = null;
    const map = drawPixels(
      width,
      height,
      rimPixels(width, all ? height : height * 2, corner, "edge").subarray(0, width * height * 4)
    );
    const mask = drawPixels(width, height, edgePixels(width, height, corner, !all));
    if (!map || !mask) return;
    const image = new Image();
    image.src = map;
    await image.decode().catch(() => {
    });
    if (gone || size !== next) return;
    version++;
    const filters = ["a", "b"].map((side) => {
      const filter = svgElement("filter", {
        id: `${id}-${version}${side}`,
        filterUnits: "objectBoundingBox",
        primitiveUnits: "objectBoundingBox",
        "color-interpolation-filters": "sRGB"
      });
      fillBend(filter, map, width, height, rimShape(corner, "edge").scale);
      return filter;
    });
    assets.replaceChildren(...filters);
    cover(mask);
    ready = true;
    show();
    for (const wait of [60, 250]) setTimeout(show, wait);
  }
  function change(next) {
    const old = surface;
    if (old === next) return;
    surface.replaceWith(next);
    surface = next;
    release(old);
  }
  function show() {
    if (gone) return;
    placed = "";
    place(last.dim, last.color);
    const seen = ready && drawn && !hidden;
    box.style.visibility = seen ? "" : "hidden";
    box.style.opacity = seen ? "1" : "0";
  }
  function place(dim, color) {
    last = { dim, color };
    if (!ready || !drawn) return;
    const { left, top } = sheet.getBoundingClientRect();
    const now = pageMove();
    const scale = now.scale / then.scale;
    const [cx, cy] = [innerWidth / 2, innerHeight / 2];
    const x = cx - cx * scale - left;
    const y = cy + now.y - (cy + then.y) * scale - top;
    const next = `translate(${x.toFixed(2)}px, ${y.toFixed(2)}px) scale(${scale.toFixed(4)})`;
    const state = `${next} ${dim.toFixed(3)} ${color}`;
    if (state === placed) return;
    placed = state;
    shade.style.background = color;
    shade.style.opacity = String(dim);
    if (frost) {
      if (!behind) return;
      look(behind, frost.to, frost.shift, frost.width, frost.height, { x, y, scale });
      frost.pen.putImageData(frost.to, 0, 0);
      return;
    }
    surface.style.transform = next;
    flipped = !flipped;
    lens.style.filter = `url(#${id}-${version}${flipped ? "b" : "a"})`;
  }
  function draw() {
    timer = void 0;
    if (gone || !sheet.isConnected) return;
    stale = false;
    let from = pageMove();
    const { style, text, blur } = wanted();
    const blurry = style !== "rim";
    let next;
    let painting = null;
    void shape();
    let before = performance.now();
    const go = () => {
      const start = performance.now();
      const budget = Math.min(40, Math.max(BUDGET, (start - before) * SHARE));
      before = start;
      const now = pageMove();
      if (now.scale !== from.scale || now.y !== from.y) {
        from = now;
        painting = null;
        frameId = requestAnimationFrame(go);
        return;
      }
      if (!painting) {
        next = document.createElement("canvas");
        painting = paintBehind(
          next,
          sheet,
          blurry ? { words: true, sharp: 1 / SMALL } : { words: text, sharp: Math.min(2, devicePixelRatio || 1) },
          refresh2
        );
      }
      while (performance.now() - start < budget) {
        const { done, value } = painting.next();
        if (!done) continue;
        const picture2 = blurry ? Promise.resolve(null) : still(next);
        void picture2.then((shown) => {
          frameId = 0;
          if (gone) return;
          if (!stale) hidden = false;
          paintedAt = performance.now();
          drawn = value;
          then = from;
          if (shown) change(shown);
          else {
            behind = drawn ? blurred(next, blur) : null;
            drawn = behind !== null;
          }
          show();
          if (stale) refresh2();
        });
        return;
      }
      frameId = requestAnimationFrame(go);
    };
    frameId = requestAnimationFrame(go);
  }
  function refresh2() {
    if (timer !== void 0 || gone) return;
    if (frameId) {
      stale = true;
      return;
    }
    const wait = paintedAt + PAUSE - performance.now();
    if (wait > 0) timer = setTimeout(draw, wait);
    else draw();
  }
  return {
    refresh: refresh2,
    place,
    hide() {
      hidden = true;
      if (frameId) stale = true;
      show();
    },
    destroy() {
      gone = true;
      clearTimeout(timer);
      cancelAnimationFrame(frameId);
      box.remove();
      release(surface);
    }
  };
}
function bendEdge(element, options = {}) {
  const { refresh: refresh2, hide, destroy } = mountBend(
    element,
    () => options.whole === true,
    () => ({
      style: options.style ?? "rim",
      text: options.text === true,
      blur: options.blur ?? 20,
      depth: options.depth
    })
  );
  refresh2();
  return { refresh: refresh2, hide, destroy };
}

// src/bar.ts
function createBar(options, close) {
  const bar = document.createElement("header");
  bar.className = "lg-sheet__bar";
  const leading = document.createElement("div");
  leading.className = "lg-sheet__bar-leading";
  leading.append(...options.leading ?? []);
  const title = document.createElement("h2");
  title.className = "lg-sheet__title";
  title.textContent = options.title ?? "";
  const trailing = document.createElement("div");
  trailing.className = "lg-sheet__bar-trailing";
  trailing.append(...options.trailing ?? []);
  if (options.close) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "lg-sheet__close";
    button.setAttribute("aria-label", typeof options.close === "string" ? options.close : "Close");
    button.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" fill="none"/></svg>';
    button.addEventListener("click", close);
    trailing.append(button);
  }
  bar.append(leading, title, trailing);
  return bar;
}

// src/spring.ts
var reducedMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
var moving = /* @__PURE__ */ new Set();
var watchingVisibility = false;
function settleWhenHidden(settle) {
  moving.add(settle);
  if (watchingVisibility || typeof document === "undefined") return;
  watchingVisibility = true;
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) return;
    for (const settleSpring of [...moving]) settleSpring();
  });
}
function createSpring(initial, onUpdate, { response = 0.35, dampingRatio = 1, precision = 0.1, onRest } = {}) {
  let stiffness = (2 * Math.PI / response) ** 2;
  let damping = 4 * Math.PI * dampingRatio / response;
  let value = initial, velocity = 0, target = initial, frame = 0, last = 0;
  const settle = () => {
    cancelAnimationFrame(frame);
    rest();
  };
  const rest = () => {
    moving.delete(settle);
    value = target;
    velocity = 0;
    frame = 0;
    onUpdate(value);
    onRest?.(value);
  };
  const step = (now) => {
    const dt = Math.min((now - last) / 1e3, 0.1);
    last = now;
    const substeps = Math.max(4, Math.ceil(dt * 240));
    for (let i = 0; i < substeps; i++) {
      const h = dt / substeps;
      velocity += (-stiffness * (value - target) - damping * velocity) * h;
      value += velocity * h;
    }
    if (Math.abs(velocity) < precision * 10 && Math.abs(value - target) < precision) {
      rest();
      return;
    }
    onUpdate(value);
    frame = requestAnimationFrame(step);
  };
  return {
    to(next, releaseVelocity) {
      target = next;
      if (reducedMotion()) {
        cancelAnimationFrame(frame);
        rest();
        return;
      }
      if (releaseVelocity !== void 0) velocity = releaseVelocity;
      if (!frame) {
        last = performance.now();
        frame = requestAnimationFrame(step);
        settleWhenHidden(settle);
      }
    },
    set(next) {
      moving.delete(settle);
      cancelAnimationFrame(frame);
      frame = 0;
      value = target = next;
      velocity = 0;
      onUpdate(value);
    },
    stop() {
      moving.delete(settle);
      cancelAnimationFrame(frame);
      frame = 0;
      velocity = 0;
    },
    finish() {
      if (frame) settle();
    },
    tune(options) {
      const r = options.response ?? response;
      const d = options.dampingRatio ?? dampingRatio;
      stiffness = (2 * Math.PI / r) ** 2;
      damping = 4 * Math.PI * d / r;
    },
    get value() {
      return value;
    },
    get target() {
      return target;
    },
    get moving() {
      return frame !== 0;
    }
  };
}
var RUBBER_BAND_COEFFICIENT = 0.55;
function rubberBand(pull, dimension, coefficient = RUBBER_BAND_COEFFICIENT) {
  if (dimension <= 0 || pull === 0) return 0;
  const offset = (1 - 1 / (coefficient * Math.abs(pull) / dimension + 1)) * dimension;
  return pull < 0 ? -offset : offset;
}
function rubberBanded(value, min, max, dimension) {
  if (value > max) return max + rubberBand(value - max, dimension);
  if (value < min) return min - rubberBand(min - value, dimension);
  return value;
}
var VelocityTracker = class {
  samples = [];
  add(v, t = performance.now()) {
    this.samples.push({ v, t });
    while (this.samples.length > 2 && t - this.samples[0].t > 100) this.samples.shift();
  }
  get velocity() {
    if (this.samples.length < 2) return 0;
    const first = this.samples[0];
    const last = this.samples[this.samples.length - 1];
    if (performance.now() - last.t > 100) return 0;
    const dt = (last.t - first.t) / 1e3;
    return dt > 0 ? (last.v - first.v) / dt : 0;
  }
  reset() {
    this.samples = [];
  }
};
var project = (velocity) => velocity / 1e3 * 0.998 / (1 - 0.998);

// src/gestures.ts
var IGNORE = "input, textarea, select, [contenteditable], [data-sheet-no-drag]";
var IGNORE_TOUCH = 'textarea, select, [contenteditable], [data-sheet-no-drag], input[type="range"], input[type="color"]';
var HANDLE = ".lg-sheet__grabber, .lg-sheet__bar";
var SLOP = 7;
function attachGestures(host) {
  const { element, body } = host;
  const tracker = new VelocityTracker();
  const sideways = new VelocityTracker();
  const listeners = new AbortController();
  const { signal } = listeners;
  let pointer = -1;
  let startX = 0;
  let startY = 0;
  let startValue = 0;
  let mode = "none";
  const upright = new VelocityTracker();
  let fromHandle = false;
  let began = 0;
  const along = (event) => host.axis === "x" ? (startX - event.clientX) * host.sideSign : startY - event.clientY;
  const across = (event) => host.axis === "x" ? event.clientY - startY : event.clientX - startX;
  const carries = (main, cross) => {
    if (!host.movable) return false;
    const level = Math.abs(cross) > Math.abs(main);
    if (host.axis === "x") return level ? fromHandle : main > 0;
    return fromHandle && (host.centred || level);
  };
  const move = (event) => {
    if (event.pointerId !== pointer) return;
    if (!host.isOpen) {
      stop();
      return;
    }
    if (mode === "pending") {
      const main = along(event);
      const cross = across(event);
      if (Math.abs(main) < SLOP && Math.abs(cross) < SLOP) return;
      if (carries(main, cross)) {
        mode = "move";
        host.suppressClick = true;
        host.hold();
        try {
          element.setPointerCapture(event.pointerId);
        } catch {
        }
        window.getSelection()?.removeAllRanges();
        startX = event.clientX;
        startY = event.clientY;
        sideways.reset();
        upright.reset();
      } else if (Math.abs(cross) > Math.abs(main)) {
        if (host.axis === "y" && host.peekSwipe?.canStart()) {
          mode = "peek";
          try {
            element.setPointerCapture(event.pointerId);
          } catch {
          }
          startX = event.clientX;
          sideways.reset();
          host.peekSwipe.begin();
          window.getSelection()?.removeAllRanges();
          host.suppressClick = true;
        } else {
          stop();
          return;
        }
      } else {
        const scrolled = body.scrollTop > 0;
        const scrolls = body.scrollHeight > body.clientHeight + 1;
        if (!fromHandle && host.atTop && scrolls && (main > 0 || scrolled)) {
          stop();
          return;
        }
        if (!host.canDrag) {
          stop();
          return;
        }
        mode = "sheet";
        host.suppressClick = true;
        host.hold();
        began = event.timeStamp;
        try {
          element.setPointerCapture(event.pointerId);
        } catch {
        }
        window.getSelection()?.removeAllRanges();
        startX = event.clientX;
        startY = event.clientY;
        startValue = host.value;
      }
    }
    if (mode === "sheet") {
      event.preventDefault();
      tracker.add(along(event) + startValue);
      host.drag(startValue + along(event));
    } else if (mode === "peek") {
      event.preventDefault();
      sideways.add(event.clientX);
      host.peekSwipe?.drag(event.clientX - startX);
    } else if (mode === "move") {
      event.preventDefault();
      sideways.add(event.clientX);
      upright.add(event.clientY);
      host.carry(event.clientX - startX, event.clientY - startY);
    }
  };
  const end = (event) => {
    if (event.pointerId !== pointer) return;
    const was = mode;
    stop();
    if (was === "sheet") {
      host.release(event.type === "pointercancel" ? 0 : tracker.velocity, project, event.timeStamp - began);
    } else if (was === "peek") host.peekSwipe?.release(event.clientX - startX, sideways.velocity);
    else if (was === "move") {
      if (event.type === "pointercancel") host.put(0, 0, 0, 0);
      else host.put(event.clientX - startX, event.clientY - startY, sideways.velocity, upright.velocity);
    }
  };
  const stop = () => {
    pointer = -1;
    mode = "none";
    window.removeEventListener("pointermove", move);
    window.removeEventListener("pointerup", end);
    window.removeEventListener("pointercancel", end);
  };
  element.addEventListener(
    "pointerdown",
    (event) => {
      if (event.button !== 0 || !host.isOpen) return;
      if (pointer !== -1) {
        const was = mode;
        stop();
        if (was === "sheet") host.release(0, () => 0);
        else if (was === "peek") host.peekSwipe?.release(0, 0);
        else if (was === "move") host.put(0, 0, 0, 0);
      }
      host.suppressClick = false;
      const target = event.target;
      if (target.closest(event.pointerType === "touch" ? IGNORE_TOUCH : IGNORE)) return;
      fromHandle = Boolean(target.closest(host.handle ? `${HANDLE}, ${host.handle}` : HANDLE));
      pointer = event.pointerId;
      startX = event.clientX;
      startY = event.clientY;
      startValue = host.value;
      mode = "pending";
      tracker.reset();
      tracker.add(startValue);
      window.addEventListener("pointermove", move, { passive: false, signal });
      window.addEventListener("pointerup", end, { signal });
      window.addEventListener("pointercancel", end, { signal });
    },
    { signal }
  );
  element.addEventListener(
    "dragstart",
    (event) => {
      if (pointer !== -1) event.preventDefault();
    },
    { signal }
  );
  element.addEventListener(
    "click",
    (event) => {
      if (!host.suppressClick || !event.detail) return;
      host.suppressClick = false;
      event.preventDefault();
      event.stopPropagation();
    },
    { capture: true, signal }
  );
  let lastWheel = 0;
  let used = false;
  element.addEventListener(
    "wheel",
    (event) => {
      if (!host.isOpen || mode !== "none" || event.ctrlKey || Math.abs(event.deltaY) < Math.abs(event.deltaX)) return;
      const fresh = event.timeStamp - lastWheel > 220;
      lastWheel = event.timeStamp;
      if (fresh) used = false;
      const scrolls = body.classList.contains("lg-sheet__body--scrolls");
      if (event.deltaY > 0 && scrolls && host.atTop) return;
      if (event.deltaY < 0 && body.scrollTop > 0) return;
      if (used) {
        if (!scrolls) event.preventDefault();
        return;
      }
      if (host.step(event.deltaY > 0 ? 1 : -1)) {
        used = true;
        event.preventDefault();
        event.stopPropagation();
      } else if (!scrolls) event.preventDefault();
    },
    { passive: false, signal }
  );
  let touchX = 0;
  let touchY = 0;
  element.addEventListener(
    "touchstart",
    (event) => {
      touchX = event.touches[0]?.clientX ?? 0;
      touchY = event.touches[0]?.clientY ?? 0;
    },
    { passive: true, signal }
  );
  element.addEventListener(
    "touchmove",
    (event) => {
      if (mode === "sheet" || mode === "peek" || mode === "move") {
        if (event.cancelable) event.preventDefault();
        return;
      }
      if (mode !== "pending" || !event.cancelable || event.touches.length > 1) return;
      const touch = event.touches[0];
      const dx = touch.clientX - touchX;
      const dy = touch.clientY - touchY;
      const main = host.axis === "x" ? -dx * host.sideSign : -dy;
      const cross = host.axis === "x" ? dy : dx;
      if (Math.abs(main) < SLOP && Math.abs(cross) < SLOP) {
        if (host.axis === "y" && main < 0 && Math.abs(dy) >= Math.abs(dx) && body.scrollTop <= 0 && host.canDrag) {
          event.preventDefault();
        }
        return;
      }
      if (carries(main, cross)) {
        event.preventDefault();
        return;
      }
      if (Math.abs(cross) > Math.abs(main)) {
        if (host.axis === "y" && host.peekSwipe?.canStart()) event.preventDefault();
        return;
      }
      if (!host.canDrag) return;
      const scrolls = body.scrollHeight > body.clientHeight + 1;
      const inContent = body.contains(event.target) && !fromHandle;
      if (inContent && host.atTop && scrolls && (main > 0 || body.scrollTop > 0)) return;
      event.preventDefault();
    },
    { passive: false, signal }
  );
  return () => {
    stop();
    listeners.abort();
  };
}

// src/keyboard.ts
function watchKeyboard(element, active) {
  const viewport = window.visualViewport;
  if (!viewport) return () => {
  };
  let frame = 0;
  const measure = () => {
    frame = 0;
    if (!active()) {
      element.style.removeProperty("--lg-sheet-keyboard");
      return;
    }
    const keyboard = viewport.scale > 1.01 ? 0 : Math.max(0, window.innerHeight - viewport.height - viewport.offsetTop);
    const was = parseFloat(element.style.getPropertyValue("--lg-sheet-keyboard")) || 0;
    if (Math.abs(was - keyboard) < 1) return;
    if (keyboard) element.style.setProperty("--lg-sheet-keyboard", `${Math.round(keyboard)}px`);
    else element.style.removeProperty("--lg-sheet-keyboard");
    const focused = document.activeElement;
    if (keyboard && focused instanceof HTMLElement && element.contains(focused)) {
      focused.scrollIntoView({ block: "nearest", behavior: "instant" });
    }
  };
  const schedule = () => {
    if (!frame) frame = requestAnimationFrame(measure);
  };
  viewport.addEventListener("resize", schedule);
  viewport.addEventListener("scroll", schedule);
  element.addEventListener("focusin", schedule);
  return () => {
    cancelAnimationFrame(frame);
    viewport.removeEventListener("resize", schedule);
    viewport.removeEventListener("scroll", schedule);
    element.removeEventListener("focusin", schedule);
  };
}

// src/peeks.ts
var CHEVRON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" fill="none"/></svg>';
var LOOKS = "background transparency clear blur radius text accent rim highlight shadow grabber grabber-width light-angle padding".split(
  " "
);
async function unpacked(element) {
  const ready = async () => {
    await new Promise((resolve) => requestAnimationFrame(resolve));
    await Promise.allSettled([...element.querySelectorAll("img")].map((image) => image.decode()));
  };
  await Promise.race([ready(), new Promise((resolve) => setTimeout(resolve, 300))]);
}
var Peeks = class {
  constructor(host, options) {
    this.host = host;
    this.options = options;
    for (const side of [-1, 1]) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = `lg-sheet-peek lg-sheet-peek--${side < 0 ? "previous" : "next"}`;
      button.tabIndex = -1;
      button.addEventListener("pointerdown", (event) => event.preventDefault());
      button.addEventListener("click", () => {
        if (!this.wide) this.host.element.focus({ preventScroll: true });
        this.go(side);
      });
      this.sides.set(side, button);
    }
    this.spring = createSpring(0, (x) => this.slide(x), {
      response: 0.3,
      dampingRatio: 1,
      onRest: () => this.landed()
    });
    this.resizeObserver = new ResizeObserver(this.measure);
    host.element.classList.add("lg-sheet--peeks");
  }
  host;
  options;
  sides = /* @__PURE__ */ new Map();
  spring;
  resizeObserver;
  offset = 0;
  x = 0;
  width = 0;
  wide = false;
  committing = 0;
  /** It has slid over, and the neighbour covers the sheet until what the sheet shows now is ready to be seen. */
  landing = 0;
  landings = 0;
  nudged = false;
  nudging = null;
  get swipes() {
    return this.options.swipe !== false && !this.wide;
  }
  get gap() {
    return this.options.gap ?? 8;
  }
  mount(layer) {
    for (const peek of this.sides.values()) layer.insertBefore(peek, this.host.element);
    this.resizeObserver.observe(this.host.element);
    window.addEventListener("resize", this.measure);
    this.refresh();
    this.nudge();
  }
  unmount() {
    this.stopNudge();
    this.resizeObserver.disconnect();
    window.removeEventListener("resize", this.measure);
    this.committing = 0;
    this.landing = 0;
    this.spring.set(0);
    for (const peek of this.sides.values()) peek.remove();
  }
  destroy() {
    this.unmount();
    this.spring.stop();
    this.host.element.classList.remove("lg-sheet--peeks", "lg-sheet--has-peeks");
    this.host.element.style.translate = "";
  }
  setWide(wide) {
    this.wide = wide;
    for (const peek of this.sides.values()) {
      peek.classList.toggle("lg-sheet-peek--button", wide);
      peek.tabIndex = wide ? 0 : -1;
    }
    this.refresh();
  }
  /** Draw the neighbours again, after the shown item changed. */
  refresh() {
    if (this.landing) return;
    let any = false;
    for (const [side, peek] of this.sides) {
      const id = this.options.source.neighbour(side);
      peek.hidden = id === void 0;
      if (id === void 0) continue;
      any = true;
      this.fill(peek, id);
    }
    this.host.element.classList.toggle("lg-sheet--has-peeks", any);
    this.dress();
    this.measure();
  }
  /** The same glass as the sheet, so nothing changes when one takes the other's place. */
  dress() {
    const { element } = this.host;
    const style = getComputedStyle(element);
    const looks = LOOKS.map((look2) => [`--lg-sheet-${look2}`, style.getPropertyValue(`--lg-sheet-${look2}`)]);
    for (const peek of this.sides.values()) {
      for (const [name, value] of looks) {
        if (value) peek.style.setProperty(name, value);
        else peek.style.removeProperty(name);
      }
      peek.style.colorScheme = element.style.colorScheme;
      for (const look2 of ["clear", "no-rim"])
        peek.classList.toggle(`lg-sheet-peek--${look2}`, element.classList.contains(`lg-sheet--${look2}`));
    }
  }
  /** With a preview the neighbours are whole sheets, laid out like this one, so a swipe moves cards, not content. */
  get full() {
    return Boolean(this.options.preview) && !this.wide;
  }
  fill(peek, id) {
    const head = document.createElement("span");
    head.className = "lg-sheet-peek__head";
    head.append(this.options.source.head(id));
    const name = head.textContent?.trim();
    if (name) peek.setAttribute("aria-label", name);
    peek.classList.toggle("lg-sheet-peek--full", this.full);
    if (this.full && this.options.preview) {
      const sheet = this.host.element;
      const extra = [...sheet.classList].filter((name2) => !name2.startsWith("lg-sheet"));
      peek.className = [
        "lg-sheet-peek",
        `lg-sheet-peek--${peek === this.sides.get(-1) ? "previous" : "next"}`,
        "lg-sheet-peek--full",
        ...extra
      ].join(" ");
      const rim = document.createElement("span");
      rim.className = "lg-sheet__rim";
      const parts = [rim];
      const grabber = sheet.querySelector(":scope > .lg-sheet__grabber");
      if (grabber && !grabber.hidden) {
        const space = document.createElement("span");
        space.className = "lg-sheet__grabber lg-sheet-peek__grabber";
        parts.push(space);
      }
      const bar = sheet.querySelector(":scope > .lg-sheet__bar");
      if (bar) {
        const copy = bar.cloneNode(true);
        for (const element of copy.querySelectorAll("[id]")) element.removeAttribute("id");
        parts.push(copy);
      }
      const body = document.createElement("div");
      body.className = "lg-sheet__body lg-sheet-peek__body";
      const content = document.createElement("div");
      content.className = "lg-sheet__content";
      content.append(this.options.preview(id));
      body.append(content);
      parts.push(body);
      peek.replaceChildren(...parts);
      void unpacked(body);
      peek.inert = false;
      for (const child of parts) child.inert = true;
      return;
    }
    const chevron = document.createElement("span");
    chevron.className = "lg-sheet-peek__chevron";
    chevron.innerHTML = CHEVRON;
    peek.replaceChildren(head, chevron);
  }
  measure = () => {
    const sheet = this.host.element;
    if (!sheet.isConnected) return;
    const { offsetWidth: width, offsetHeight: height, offsetLeft: left, offsetTop: top } = sheet;
    this.width = width;
    for (const [side, peek] of this.sides) {
      if (this.wide) {
        peek.style.width = peek.style.height = "";
        peek.style.left = `${side < 0 ? left - 64 : left + width + 16}px`;
        peek.style.top = `${top + height / 2 - 24}px`;
      } else {
        peek.style.width = `${width}px`;
        peek.style.height = `${height}px`;
        peek.style.top = "";
        peek.style.left = `${left + side * (width + this.gap)}px`;
      }
    }
    this.slide(this.spring.value);
  };
  /** Follows the sheet: `offset` is how far the bottom sheet sits below its full height. */
  place(offset, shown) {
    this.offset = offset;
    for (const peek of this.sides.values()) peek.style.opacity = this.wide ? String(Math.min(1, shown)) : "";
    this.slide(this.x);
  }
  slide(x) {
    this.x = x;
    const sheet = this.host.element;
    sheet.style.translate = x ? `${x}px 0` : "";
    const reach = this.width ? Math.min(1, Math.abs(x) / (this.width * 0.5)) : 0;
    const pull = this.gap * reach * reach * Math.sign(x);
    for (const [side, peek] of this.sides) {
      if (peek.hidden) continue;
      const y = this.wide ? 0 : this.offset + (this.full ? 0 : 14 * (1 - reach));
      const toward = Math.sign(x) === -side ? pull : 0;
      peek.style.transform = `translate3d(${this.wide ? 0 : x + toward}px, ${y}px, 0)`;
    }
  }
  // ---------------------------------------------------------------------------------------------- swiping
  canStart() {
    if (this.landing) this.finish(this.landing);
    return this.swipes && [...this.sides.values()].some((peek) => !peek.hidden) && !this.committing;
  }
  begin() {
    this.stopNudge();
    this.spring.stop();
    this.host.element.classList.add("lg-sheet--swiping");
  }
  stopNudge() {
    this.nudging?.stop();
    this.nudging = null;
  }
  drag(dx) {
    const side = dx < 0 ? 1 : -1;
    const peek = this.sides.get(side);
    if (!peek || peek.hidden) {
      const width = this.width || window.innerWidth;
      const pulled = (1 - 1 / (0.55 * Math.abs(dx) / width + 1)) * width;
      this.spring.set(Math.sign(dx) * pulled);
      return;
    }
    this.spring.set(dx);
  }
  release(dx, velocity) {
    this.host.element.classList.remove("lg-sheet--swiping");
    const side = dx < 0 ? 1 : -1;
    const peek = this.sides.get(side);
    const projected = dx + project(velocity) * 0.25;
    const commit = peek && !peek.hidden && Math.abs(projected) > this.width * 0.4 && Math.sign(projected) === -side;
    if (!commit) {
      this.spring.to(0, velocity);
      return;
    }
    this.committing = side;
    this.spring.to(-side * this.width, velocity);
  }
  landed() {
    const side = this.committing;
    if (!side || this.landing) return;
    const id = this.options.source.neighbour(side);
    const landing = ++this.landings;
    this.landing = landing;
    this.host.body.scrollTop = 0;
    if (id !== void 0) this.options.source.go(id, side);
    if (!this.full) this.finish(landing);
    else void unpacked(this.host.body).then(() => this.finish(landing));
  }
  finish(landing) {
    if (this.landing !== landing) return;
    this.landing = 0;
    this.committing = 0;
    this.refresh();
    this.spring.set(0);
  }
  go(side) {
    if (this.landing) this.finish(this.landing);
    if (this.committing) return;
    const id = this.options.source.neighbour(side);
    if (id === void 0 || !this.host.isOpen) return;
    if (this.wide || reducedMotion()) {
      this.options.source.go(id, side);
      this.refresh();
      return;
    }
    this.committing = side;
    this.spring.to(-side * this.width);
  }
  /** The first few times, the sheet slides a little to one side and back, showing what's beside it. */
  nudge() {
    const setting = this.options.nudge;
    if (!setting || this.nudged || this.wide || reducedMotion()) return;
    this.nudged = true;
    const times = typeof setting === "object" ? setting.times ?? 3 : 3;
    const key = `lg-sheet:nudges:${typeof setting === "object" ? setting.key ?? "default" : "default"}`;
    let seen = 0;
    try {
      seen = Number(localStorage.getItem(key) ?? 0);
    } catch {
    }
    if (seen >= times) return;
    window.setTimeout(() => {
      const side = [1, -1].find((s) => !this.sides.get(s)?.hidden);
      if (!side || !this.host.isOpen || this.spring.moving || this.x) return;
      try {
        localStorage.setItem(key, String(seen + 1));
      } catch {
      }
      const nudge = createSpring(0, (x) => this.slide(x), {
        response: 0.32,
        dampingRatio: 0.8,
        onRest: () => {
          if (this.nudging === nudge && nudge.value === 0) this.nudging = null;
        }
      });
      this.nudging = nudge;
      nudge.to(-side * 30);
      window.setTimeout(() => {
        if (this.nudging === nudge) nudge.to(0);
      }, 260);
    }, 650);
  }
};

// src/rim.ts
function createRims() {
  const rims = /* @__PURE__ */ new Map();
  return {
    sync(targets) {
      for (const [target, rim] of rims) {
        if (targets.includes(target)) continue;
        rim.remove();
        rims.delete(target);
      }
      for (const target of targets) {
        let rim = rims.get(target);
        if (!rim) {
          rim = document.createElement("span");
          rim.className = "lg-sheet__rim";
          rim.setAttribute("aria-hidden", "true");
          rims.set(target, rim);
        }
        if (rim.parentElement !== target) target.prepend(rim);
      }
    },
    destroy() {
      for (const rim of rims.values()) rim.remove();
      rims.clear();
    }
  };
}

// src/wide.ts
var DEFAULT_WIDE_FROM = 700;
function isWide(options, width) {
  const from = options?.from ?? DEFAULT_WIDE_FROM;
  return from !== false && width >= from;
}

// src/sheet.ts
var FLICK = 1200;
var QUICK = 600;
var QUICK_MS = 350;
var DEFAULT_DETENTS = ["medium", "large"];
var SPRINGS = {
  open: { response: 0.34, dampingRatio: 1 },
  detent: { response: 0.34, dampingRatio: 1 },
  close: { response: 0.3, dampingRatio: 1 },
  move: { response: 0.42, dampingRatio: 0.86 }
};
var MOVE_LABELS = {
  bottom: "Move to the bottom",
  left: "Move to the left",
  right: "Move to the right",
  center: "Move to the middle"
};
var FOCUSABLE = 'button:not([disabled]), a[href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), summary, [tabindex]:not([tabindex="-1"]), [contenteditable]';
var sequence2 = 0;
var Sheet = class {
  element;
  body;
  backdrop;
  content;
  grabber;
  bar = null;
  spring;
  listeners = new AbortController();
  resizeObserver;
  detachGestures;
  stopKeyboard;
  rims = createRims();
  refraction = null;
  bend = null;
  /** Something else than the sheet moving asked for another look at what's behind it. */
  pageChanged = true;
  peeks = null;
  container;
  contained;
  options;
  heightsPx = [];
  full = 0;
  index = 0;
  /** Where it rests when it stopped between detents (`stops: 'anywhere'`), or null at a detent. */
  free = null;
  mode = "bottom";
  /** Where it was put, by the option, a drag or `moveTo()`. */
  place = "bottom";
  /** It was moved to the bottom, so a wide screen doesn't turn it into a card again. */
  stay = false;
  /** How far it still is from its place while it moves to another one. */
  shift = { x: 0, y: 0, fade: 0 };
  shiftX;
  shiftY;
  shiftFade;
  spot = null;
  /** The shadow of a floating sheet, whose own is cut off together with its edges. */
  shade = null;
  corner = 28;
  /** How far the page had stepped back before it moved to another place. */
  looking = 0;
  /** The theme what's behind it asked for, over the page's own. */
  scheme = null;
  liftBefore = 0;
  lastLift = 0;
  arrived = [];
  /** Where it was when a drag to another place began. */
  caught = null;
  opened = false;
  closing = null;
  resolveClose = null;
  waiters = [];
  held = false;
  stackLift = 0;
  returnFocus = null;
  shown = null;
  extraClasses = [];
  /** The bar and peeks options the DOM was last built from. */
  applied = {};
  constructor(options) {
    this.options = options;
    const id = `lg-sheet-${++sequence2}`;
    this.container = options.container ?? document.body;
    this.contained = this.container !== document.body;
    this.backdrop = document.createElement("div");
    this.backdrop.className = "lg-sheet-backdrop";
    this.backdrop.addEventListener("click", () => {
      if (this.options.backdrop?.closeOnTap ?? this.dismissible) void this.close();
    });
    this.element = document.createElement("section");
    this.element.id = id;
    this.element.setAttribute("role", "dialog");
    this.element.tabIndex = -1;
    this.grabber = document.createElement("button");
    this.body = document.createElement("div");
    this.body.className = "lg-sheet__body";
    this.content = document.createElement("div");
    this.content.className = "lg-sheet__content";
    this.body.append(this.content);
    this.spring = createSpring(0, (value) => this.paint(value), {
      ...SPRINGS.open,
      onRest: (value) => this.rested(value)
    });
    const shifted = (axis, precision) => createSpring(
      0,
      (value) => {
        this.shift[axis] = value;
        if (this.opened) this.paint(this.spring.value);
      },
      { ...SPRINGS.move, precision, onRest: () => this.settled() }
    );
    this.shiftX = shifted("x", 0.1);
    this.shiftY = shifted("y", 0.1);
    this.shiftFade = shifted("fade", 4e-3);
    this.place = options.placement ?? "bottom";
    this.element.addEventListener("keydown", (event) => this.onKey(event), { signal: this.listeners.signal });
    this.detachGestures = attachGestures(this);
    this.stopKeyboard = watchKeyboard(this.element, () => this.options.keyboard !== false && this.opened);
    this.resizeObserver = new ResizeObserver(() => this.remeasure());
    const resized = () => {
      this.remeasure();
      this.lookAgain();
    };
    window.addEventListener("resize", resized, { signal: this.listeners.signal, passive: true });
    window.addEventListener("scroll", ({ target }) => this.lookAgain(target), {
      signal: this.listeners.signal,
      passive: true,
      capture: true
    });
    matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => this.lookAgain(), {
      signal: this.listeners.signal
    });
    this.apply();
    this.update();
    if (options.open !== false) void this.open();
    if (options.open === "instant") this.spring.finish();
  }
  /** The layer is made when the sheet first opens, so a closed sheet leaves nothing on the page. */
  get layer() {
    const layer = layerIn(this.container);
    layer.classList.toggle("lg-sheet-layer--contained", this.contained);
    return layer;
  }
  // ---------------------------------------------------------------------------------------------------- options
  setOptions(options) {
    const contentChanged = "content" in options && options.content !== this.options.content;
    if (options.placement && options.placement !== this.options.placement) {
      this.options = { ...this.options, placement: options.placement };
      void this.moveTo(options.placement);
    }
    const behind = "stepBack" in options && options.stepBack !== this.options.stepBack;
    this.options = { ...this.options, ...options };
    if (behind && topSheet() === this) resetPage();
    this.apply();
    if (contentChanged) this.update();
    this.remeasure(true);
    if (this.opened) refresh();
  }
  get dismissible() {
    return this.options.dismissible !== false;
  }
  get detents() {
    const list = this.options.detents?.length ? this.options.detents : DEFAULT_DETENTS;
    return list;
  }
  /** Puts the options on the DOM: classes, tokens, grabber, bar, peeks, wide layout, refraction. */
  apply() {
    const { options, element } = this;
    const glass = options.glass ?? {};
    const extra = (options.className ?? "").split(/\s+/).filter(Boolean);
    element.classList.remove(...this.extraClasses);
    element.classList.add("lg-sheet", ...extra);
    this.extraClasses = extra;
    element.setAttribute("aria-label", options.label);
    if (glass.adapt === false || glass.theme && glass.theme !== "auto") this.scheme = null;
    element.style.colorScheme = glass.theme && glass.theme !== "auto" ? glass.theme : this.scheme ?? "";
    const tokens = {
      "--lg-sheet-background": glass.background,
      "--lg-sheet-transparency": glass.transparency === void 0 ? void 0 : String(clamp(glass.transparency, 0, 100)),
      "--lg-sheet-blur": glass.blur === void 0 ? void 0 : `${glass.blur}px`,
      "--lg-sheet-radius": glass.radius,
      "--lg-sheet-width": options.size ?? options.wide?.width
    };
    for (const [name, value] of Object.entries(glass.colors ?? {})) tokens[`--lg-sheet-${name}`] = value;
    for (const [name, value] of Object.entries(tokens)) {
      if (value === void 0) element.style.removeProperty(name);
      else element.style.setProperty(name, value);
    }
    const backdrop = options.backdrop ?? {};
    if (backdrop.color) this.backdrop.style.setProperty("--lg-sheet-backdrop-color", backdrop.color);
    else this.backdrop.style.removeProperty("--lg-sheet-backdrop-color");
    element.classList.toggle("lg-sheet--no-rim", glass.rim === false);
    element.classList.toggle("lg-sheet--clear", glass.transparency === 100 && !glass.blur);
    this.pageChanged = true;
    this.lookSoon(0);
    this.rims.sync(glass.rim === false ? [] : [element]);
    this.applyGrabber();
    if (options.bar !== this.applied.bar) {
      this.bar?.remove();
      this.bar = options.bar ? createBar(options.bar, () => void this.close()) : null;
    }
    if (this.body.parentElement !== element) element.append(this.body);
    const before = [element.querySelector(".lg-sheet__rim"), this.grabber, this.bar].filter(isElement);
    for (const child of element.querySelectorAll(":scope > .lg-sheet__bar")) if (child !== this.bar) child.remove();
    for (let i = before.length - 1; i >= 0; i--) {
      const next = before[i + 1] ?? this.body;
      if (before[i].nextElementSibling !== next) element.insertBefore(before[i], next);
    }
    if (options.peeks !== this.applied.peeks) {
      this.peeks?.destroy();
      this.peeks = options.peeks ? new Peeks(this, options.peeks) : null;
      if (this.peeks && this.opened) this.peeks.mount(this.layer);
    }
    this.applied = { bar: options.bar, peeks: options.peeks };
    this.peeks?.dress();
    this.watchWide();
    const wantsRefraction = glass.refraction === true && !reducedTransparency();
    if (wantsRefraction && !this.refraction) {
      const mode = refractionMode();
      if (mode) this.refraction = mountRefraction(element, mode, "[data-sheet-refract]");
    } else if (!wantsRefraction && this.refraction) {
      this.refraction.destroy();
      this.refraction = null;
    }
    this.refraction?.sync([element]);
    this.refraction?.setTransparency(glass.transparency);
  }
  applyGrabber() {
    const setting = this.options.grabber ?? true;
    const grabber = this.grabber;
    grabber.hidden = setting === false;
    grabber.className = "lg-sheet__grabber";
    const config = typeof setting === "object" ? setting : {};
    const moves = this.movable && this.mode !== "bottom";
    const cycles = moves || (config.cycles ?? true) && this.detents.length > 1;
    if (!(grabber instanceof HTMLButtonElement)) return;
    grabber.type = "button";
    grabber.tabIndex = cycles ? 0 : -1;
    grabber.toggleAttribute("aria-hidden", !cycles);
    grabber.onclick = (event) => {
      if (!cycles || event.detail && this.suppressClick) return;
      if (this.movable && this.mode !== "bottom") {
        void this.moveTo(this.nextPlace());
        return;
      }
      const top = this.detents.length - 1;
      void this.setDetent(this.index === top ? 0 : top);
    };
    this.labelGrabber();
  }
  labelGrabber() {
    const setting = this.options.grabber;
    const config = typeof setting === "object" ? setting : {};
    if (this.movable && this.mode !== "bottom") {
      const next = this.nextPlace();
      this.grabber.removeAttribute("aria-expanded");
      this.grabber.setAttribute("aria-label", config.moveLabel?.(next) ?? MOVE_LABELS[next]);
      return;
    }
    const expanded = this.index === this.detents.length - 1;
    this.grabber.setAttribute("aria-expanded", String(expanded));
    this.grabber.setAttribute(
      "aria-label",
      expanded ? config.collapseLabel ?? "Make smaller" : config.expandLabel ?? "Make bigger"
    );
  }
  watchWide() {
    this.setMode();
  }
  /** The area the sheet lives in: the window, or its container. */
  get viewport() {
    if (!this.contained) return { width: window.innerWidth, height: window.innerHeight };
    return { width: this.container.clientWidth, height: this.container.clientHeight };
  }
  setMode() {
    const wide = this.options.wide;
    const { place } = this;
    let mode = "bottom";
    let side = "right";
    let gestures = false;
    if (place === "left" || place === "right") {
      mode = "panel";
      side = place;
    } else if (place === "center") mode = "card";
    else if (!this.stay && isWide(wide, this.viewport.width)) {
      mode = wide?.layout ?? "card";
      gestures = wide?.gestures === true;
      const rtl = getComputedStyle(document.documentElement).direction === "rtl";
      side = wide?.side ?? (rtl ? "left" : "right");
    }
    this.mode = mode;
    const { classList } = this.element;
    classList.toggle("lg-sheet--bottom", mode === "bottom");
    classList.toggle("lg-sheet--card", mode === "card");
    classList.toggle("lg-sheet--panel", mode === "panel");
    classList.toggle("lg-sheet--wide-gestures", gestures);
    classList.toggle("lg-sheet--left", mode === "panel" && side === "left");
    classList.toggle("lg-sheet--placed", place !== "bottom");
    classList.toggle("lg-sheet--movable", this.movable);
    this.backdrop.classList.toggle("lg-sheet-backdrop--wide", mode !== "bottom");
    this.peeks?.setWide(mode === "card");
    this.applyGrabber();
  }
  // ---------------------------------------------------------------------------------------------------- places
  get placement() {
    if (this.mode === "bottom") return "bottom";
    if (this.mode === "card") return "center";
    return this.sideSign < 0 ? "left" : "right";
  }
  /** The places it can be dragged to, with the one it's at. */
  get places() {
    const { movable, placement = "bottom" } = this.options;
    if (!movable) return [];
    if (movable === true)
      return placement === "left" || placement === "right" ? ["left", "right"] : ["left", "center", "right", "bottom"];
    return movable;
  }
  get movable() {
    return this.places.length > 0;
  }
  get centred() {
    return this.mode === "card";
  }
  nextPlace() {
    const { places, placement } = this;
    return places[(places.indexOf(placement) + 1) % places.length] ?? placement;
  }
  /** What's on screen of it, as it looks now. */
  get visible() {
    const box = this.element.getBoundingClientRect();
    const room = this.contained ? this.container.getBoundingClientRect() : new DOMRect(0, 0, window.innerWidth, window.innerHeight);
    const top = Math.max(box.top, room.top);
    const bottom = Math.min(box.bottom, room.bottom);
    return { x: box.left + box.width / 2, y: (top + bottom) / 2, width: box.width, height: bottom - top };
  }
  moveTo(placement, speed = { x: 0, y: 0 }) {
    const from = this.placement;
    const before = this.opened ? this.visible : null;
    this.liftBefore = this.lastLift;
    this.place = placement;
    this.stay = placement === "bottom";
    this.setMode();
    if (!before || this.closing) return Promise.resolve();
    this.held = false;
    this.element.classList.remove("lg-sheet--dragging");
    this.measure();
    this.shift.x = this.shift.y = this.shift.fade = 0;
    this.index = clamp(this.index, 0, Math.max(0, this.heightsPx.length - 1));
    this.free = null;
    this.spring.set(this.simple || this.mode === "panel" ? this.full : this.restingHeight());
    this.body.classList.toggle("lg-sheet__body--scrolls", this.scrolls);
    const after = this.visible;
    const reshaped = Math.abs(after.width - before.width) > 2 || Math.abs(after.height - before.height) > 2;
    const tune = this.options.springs?.move ?? SPRINGS.move;
    for (const [spring, start, velocity] of [
      [this.shiftX, before.x - after.x, speed.x],
      [this.shiftY, before.y - after.y, speed.y],
      [this.shiftFade, reshaped ? 1 : 0, 0]
    ]) {
      spring.tune(tune);
      spring.set(start);
      spring.to(0, velocity);
    }
    this.mark(null);
    refresh();
    if (from !== this.placement) {
      this.element.dispatchEvent(
        new CustomEvent("lg-sheet:placement", { bubbles: true, detail: { placement: this.placement } })
      );
      this.options.onPlacement?.(this.placement, this);
    }
    return new Promise((resolve) => {
      this.arrived.push(resolve);
      this.settled();
    });
  }
  settled() {
    if (this.shiftX.moving || this.shiftY.moving || this.shiftFade.moving) return;
    this.lookSoon(0);
    for (const done of this.arrived.splice(0)) done();
  }
  /** The place a drag of this much would take it to. */
  placeAt(dx, dy) {
    const { places, placement } = this;
    const { width, height } = this.viewport;
    const row = ["left", "center", "right"].filter((other) => places.includes(other) || other === placement);
    const down = places.includes("bottom") && dy > height * 0.22 && dy > Math.abs(dx);
    if (down) return "bottom";
    if (placement === "bottom") {
      if (Math.abs(dx) > width * 0.2 && places.includes(dx < 0 ? "left" : "right")) return dx < 0 ? "left" : "right";
      return dy < -height * 0.3 && places.includes("center") ? "center" : "bottom";
    }
    const at = row.indexOf(placement);
    const steps = Math.abs(dx) > width * 0.5 ? 2 : Math.abs(dx) > width * 0.18 ? 1 : 0;
    return row[clamp(at + Math.sign(dx) * steps, 0, row.length - 1)] ?? placement;
  }
  /** Shows where it would land, or nothing when that's where it already is. */
  mark(placement) {
    if (!placement || placement === this.placement) {
      this.spot?.classList.remove("lg-sheet-spot--on");
      return;
    }
    if (!this.spot) {
      this.spot = document.createElement("div");
      this.spot.setAttribute("aria-hidden", "true");
      this.layer.insertBefore(this.spot, this.element);
      this.spot.className = "lg-sheet-spot";
      void this.spot.offsetWidth;
    }
    this.spot.style.setProperty("--lg-sheet-width", this.options.size ?? "");
    this.spot.className = `lg-sheet-spot lg-sheet-spot--${placement} lg-sheet-spot--on`;
  }
  carry(dx, dy) {
    if (this.closing || !this.opened) return;
    this.caught ??= { x: this.shift.x, y: this.shift.y };
    const side = this.mode === "panel";
    const drop = this.places.includes("bottom") || !side;
    this.shiftX.set(this.caught.x + dx);
    this.shiftY.set(
      this.caught.y + (drop ? dy : Math.sign(dy) * rubber(Math.abs(dy), this.viewport.height, this.rubber) * 0.3)
    );
    this.mark(this.placeAt(dx, dy));
  }
  put(dx, dy, vx, vy) {
    this.held = false;
    this.caught = null;
    this.element.classList.remove("lg-sheet--dragging");
    if (this.closing || !this.opened) return;
    const to = this.placeAt(dx + vx * 0.16, dy + vy * 0.16);
    if (this.centred && to === "center" && this.dismissible && vy > FLICK) {
      void this.close();
      return;
    }
    void this.moveTo(to, { x: vx, y: vy });
  }
  /** Card and panel without gestures have one size and no detents. */
  get simple() {
    return this.mode !== "bottom" && !this.element.classList.contains("lg-sheet--wide-gestures");
  }
  /** The panel moves sideways. */
  get axis() {
    return this.mode === "panel" ? "x" : "y";
  }
  get sideSign() {
    return this.element.classList.contains("lg-sheet--left") ? -1 : 1;
  }
  // ---------------------------------------------------------------------------------------------------- readable
  /** The page behind it changed, for example because `target` scrolled. */
  lookAgain(target) {
    if (target instanceof Node && this.element.contains(target)) return;
    this.pageChanged = true;
    this.lookSoon();
  }
  /** Look again at what's behind it, not more often than needed. */
  lookSoon = (wait = 160) => {
    if (this.looking || !this.opened) return;
    this.looking = window.setTimeout(() => {
      this.looking = 0;
      this.adapt();
    }, wait);
  };
  /** How dark the backdrop will be. */
  get dimAtRest() {
    return this.blocking ? this.options.backdrop?.dim ?? 0.3 : 0;
  }
  get visibleArea() {
    const { x, y, width, height } = this.visible;
    return new DOMRect(x - width / 2, y - height / 2, width, height);
  }
  /** Where it will be once it rests, so what's on it doesn't change colour on the way there. */
  get restingArea() {
    const { element } = this;
    const room = this.contained ? this.container.getBoundingClientRect() : new DOMRect(0, 0, 0, 0);
    const left = room.left + element.offsetLeft;
    if (this.mode !== "bottom")
      return new DOMRect(left, room.top + element.offsetTop, element.offsetWidth, element.offsetHeight);
    const height = this.restingHeight();
    const bottom = this.contained ? room.bottom : window.innerHeight;
    return new DOMRect(left, bottom - height, element.offsetWidth, height);
  }
  /** The colours of text and glass in one theme, as the page's own styles make them. */
  ink(scheme) {
    const probe = document.createElement("span");
    probe.style.cssText = `position:absolute;visibility:hidden;color-scheme:${scheme};color:var(--lg-sheet-text,var(--_lg-text));background-color:var(--lg-sheet-background,var(--_lg-surface))`;
    this.element.append(probe);
    const { color, backgroundColor } = getComputedStyle(probe);
    const ink = { text: brightnessOf(color), surface: brightnessOf(backgroundColor) };
    probe.remove();
    return ink;
  }
  /** The bent edge, for as long as it's open, right above the page and not cut back to float. */
  bendEdge() {
    const glass = this.options.glass ?? {};
    const wanted = typeof glass.refraction === "string" && glass.transparency !== 0 && this.opened && !this.floats && !below(this) && !reducedTransparency();
    if (!wanted) {
      this.bend?.destroy();
      this.bend = null;
      return;
    }
    this.bend ??= mountBend(
      this.element,
      () => this.mode !== "bottom",
      () => {
        const { refraction, refractionText, blur } = this.options.glass ?? {};
        return {
          style: typeof refraction === "string" ? refraction : "rim",
          text: refractionText === true,
          blur: blur ?? 20
        };
      }
    );
    this.bend.refresh();
  }
  adapt() {
    const { element } = this;
    const glass = this.options.glass ?? {};
    if (!this.opened || this.closing) return;
    if (this.pageChanged) this.bendEdge();
    this.pageChanged = false;
    const asked = clamp(
      glass.transparency ?? (Number(getComputedStyle(element).getPropertyValue("--lg-sheet-transparency")) || 14),
      0,
      100
    );
    const wanted = 1 - asked / 100;
    const show = (tint2) => {
      const clear = 1 - tint2;
      if (tint2 > wanted + 0.01) element.style.setProperty("--lg-sheet-transparency", String(Math.round(clear * 100)));
      else if (glass.transparency === void 0) element.style.removeProperty("--lg-sheet-transparency");
      else element.style.setProperty("--lg-sheet-transparency", String(asked));
      element.style.setProperty("--lg-sheet-clear", (asked / 100).toFixed(2));
      this.peeks?.dress();
    };
    if (glass.adapt === false) {
      show(wanted);
      return;
    }
    const area = this.held ? this.visibleArea : this.restingArea;
    const behind = lookBehind(area, this.element, this.dimAtRest, () => this.lookSoon());
    if (!behind) {
      show(Math.max(wanted, 0.55));
      return;
    }
    const own = glass.theme && glass.theme !== "auto" ? glass.theme : null;
    const usual = matchMedia("(prefers-color-scheme: dark)").matches && this.pageIsDark() ? "dark" : "light";
    const now = own ?? this.scheme ?? usual;
    const inks = own ? { [own]: this.ink(own) } : { light: this.ink("light"), dark: this.ink("dark") };
    const { scheme, tint } = judge(behind, inks, wanted, now);
    if (!own) {
      this.scheme = scheme === usual ? null : scheme;
      element.style.colorScheme = this.scheme ?? "";
    }
    show(tint);
  }
  /** Whether the page itself follows the system into the dark. */
  pageIsDark() {
    return getComputedStyle(this.container).colorScheme.includes("dark");
  }
  // ---------------------------------------------------------------------------------------------------- content
  update() {
    const { content } = this.options;
    const next = typeof content === "function" ? content(this) : content;
    if (typeof next === "string") {
      if (this.shown !== null || this.content.textContent !== next) this.content.textContent = next;
      this.shown = null;
    } else if (next !== this.shown || next.parentElement !== this.content) {
      this.content.replaceChildren(next);
      this.shown = next;
    }
    this.peeks?.refresh();
    this.remeasure();
  }
  // ---------------------------------------------------------------------------------------------------- geometry
  /** Heights (or the panel's width) it can rest at, smallest first. */
  heights() {
    return this.heightsPx;
  }
  measure() {
    if (!this.element.isConnected) return;
    const { height: viewport, width } = this.viewport;
    if (this.contained && this.opened) this.layer.style.setProperty("--lg-sheet-vh", `${viewport}px`);
    if (this.place === "bottom" && !this.stay && isWide(this.options.wide, width) !== (this.mode !== "bottom"))
      this.setMode();
    if (this.mode === "panel") {
      const panel = this.element.offsetWidth;
      this.full = panel;
      this.heightsPx = [panel];
      return;
    }
    const full = this.element.offsetHeight || viewport * 0.9;
    this.full = full;
    this.corner = this.floats ? parseFloat(getComputedStyle(this.element).borderTopLeftRadius) || 0 : 0;
    if (this.simple) {
      this.heightsPx = [full];
      return;
    }
    const fitHeight = () => {
      const padding = parseFloat(getComputedStyle(this.body).paddingBottom) || 0;
      return this.body.offsetTop + this.content.offsetHeight + padding;
    };
    const heights = this.detents.map((detent) => {
      let px;
      if (detent === "large") px = full;
      else if (detent === "medium") px = Math.round(viewport * 0.56);
      else if (detent === "fit") px = fitHeight();
      else if (typeof detent === "number") px = detent;
      else if (typeof detent === "function") px = detent(viewport);
      else px = parseFloat(detent) / 100 * viewport;
      return Math.round(clamp(px, 40, full));
    });
    for (let i = 1; i < heights.length; i++) heights[i] = Math.max(heights[i], heights[i - 1]);
    this.heightsPx = heights;
    if (this.index > heights.length - 1) {
      this.index = heights.length - 1;
      this.free = null;
    }
  }
  remeasure(snap = false) {
    if (!this.opened || this.closing) return;
    const before = this.restingHeight();
    this.measure();
    const after = this.restingHeight();
    if (this.held) return;
    if (snap) this.spring.set(after);
    else if (Math.abs(after - before) > 1 || Math.abs(this.spring.target - after) > 1) {
      void this.settle(this.index, 0, "detent", this.free === null ? void 0 : after);
    } else this.paint(this.spring.value);
  }
  nearest(value) {
    let best = 0;
    this.heightsPx.forEach((height, index) => {
      if (Math.abs(height - value) < Math.abs(this.heightsPx[best] - value)) best = index;
    });
    return best;
  }
  get value() {
    return this.spring.value;
  }
  get atTop() {
    return this.index === this.heightsPx.length - 1 && Math.abs(this.spring.value - this.heightsPx[this.index]) < 2;
  }
  // ---------------------------------------------------------------------------------------------------- painting
  paint(value) {
    const { element } = this;
    const top = this.heightsPx.at(-1) ?? this.full;
    const first = this.heightsPx[0] ?? top;
    const lift = this.stackLift;
    const { x: sx, y: sy, fade } = this.shift;
    const small = (1 - 0.05 * lift) * (1 - 0.05 * fade);
    const shrink = small === 1 ? "" : ` scale(${small})`;
    const seen = 1 - 0.45 * clamp(fade, 0, 1);
    if (this.mode === "panel") {
      const off = Math.max(0, this.full - value) * this.sideSign;
      element.style.transform = `translate3d(${off + sx}px, ${sy}px, 0)${shrink}`;
      element.style.opacity = seen === 1 ? "" : String(seen);
    } else if (this.simple) {
      const p = clamp(value / Math.max(1, this.full), 0, 1.2);
      element.style.transform = `translate3d(${sx}px, ${(1 - Math.min(p, 1)) * 28 - 10 * lift + sy}px, 0) scale(${(0.94 + 0.06 * p - 0.05 * lift) * (1 - 0.05 * fade)})`;
      element.style.opacity = String(clamp(p * 1.6, 0, 1) * (1 - 0.25 * lift) * seen);
    } else {
      const offset2 = Math.max(0, this.full - value);
      element.style.transform = `translate3d(${sx}px, ${offset2 - 10 * lift + sy}px, 0)${shrink}`;
      element.style.opacity = lift || fade ? String((1 - 0.25 * lift) * seen) : "";
    }
    let modal = 0;
    if (this.options.modal !== false) modal = clamp(value / Math.max(1, first), 0, 1);
    else if (this.options.modalFrom !== void 0 && !this.simple) {
      const at = clamp(this.options.modalFrom, 0, this.heightsPx.length - 1);
      const from2 = at > 0 ? this.heightsPx[at - 1] : 0;
      modal = clamp((value - from2) / Math.max(1, this.heightsPx[at] - from2), 0, 1);
    } else if (this.options.modalFrom !== void 0) modal = clamp(value / Math.max(1, first), 0, 1);
    this.backdrop.style.opacity = String(modal * (this.options.backdrop?.dim ?? 0.3));
    this.backdrop.classList.toggle("lg-sheet-backdrop--live", modal > 0.01);
    const dimmed = modal * (this.options.backdrop?.dim ?? 0.3);
    let pageLift = 0;
    const from = this.heightsPx.length > 1 ? this.heightsPx[this.heightsPx.length - 2] : 0;
    const reaches = !this.simple && this.mode !== "panel" && top >= this.full - 2;
    const last = reaches ? clamp((value - from) / Math.max(1, top - from), 0, 1) : 0;
    this.paintFloat(value, this.heightsPx.length > 1 ? last : Number(reaches));
    if (topSheet() === this) {
      const stepBack = this.stepBackOptions;
      if (stepBack?.start === "open")
        pageLift = clamp(value / Math.max(1, reaches || this.simple ? this.full : top), 0, 1);
      else if (stepBack) pageLift = last;
      if (stepBack && fade > 0) pageLift += (this.liftBefore - pageLift) * clamp(fade, 0, 1);
      this.lastLift = pageLift;
      const under = below(this);
      if (under) under.stepBack(pageLift);
      else paintPage(pageLift, stepBack);
    }
    this.bend?.place(dimmed, this.options.backdrop?.color ?? "#000");
    this.lookSoon();
    const offset = Math.max(0, this.full - value);
    element.classList.toggle("lg-sheet--at-top", value >= top - 2 && this.heightsPx.length > 0);
    this.peeks?.place(this.mode === "bottom" ? offset : 0, value / Math.max(1, top));
    const progress = value <= first ? value / Math.max(1, first) : 1 + (value - first) / Math.max(1, top - first);
    this.options.onPaint?.({
      height: value,
      offset,
      progress: Number.isFinite(progress) ? progress : 0,
      lift: pageLift,
      element
    });
  }
  get floats() {
    return Boolean(this.options.float) && this.mode === "bottom" && !this.peeks;
  }
  /**
   * Floating: the sheet keeps its width, so nothing on it moves, and its edges are cut back instead. `grown` is 0
   * while it floats and 1 when it reaches the edges.
   */
  paintFloat(value, grown) {
    const { element, floats } = this;
    const rim = element.querySelector(":scope > .lg-sheet__rim");
    element.classList.toggle("lg-sheet--floating", floats);
    if (!floats) {
      if (element.style.clipPath) {
        element.style.clipPath = "";
        if (rim) rim.style.cssText = "";
      }
      this.shade?.remove();
      this.shade = null;
      return;
    }
    const { float } = this.options;
    const { gap = 10, radius = this.corner + 8 } = typeof float === "object" ? float : {};
    element.style.setProperty("--_lg-float-gap", `${gap}px`);
    const space = gap * (1 - grown);
    const top = radius + (this.corner - radius) * grown;
    const bottom = radius * (1 - grown);
    const under = Math.max(0, this.full - value) + space;
    element.style.clipPath = `inset(0 ${space}px ${under}px ${space}px round ${top}px ${top}px ${bottom}px ${bottom}px)`;
    if (rim) {
      rim.style.inset = `0 ${space}px ${under}px ${space}px`;
      rim.style.borderRadius = `${top}px ${top}px ${bottom}px ${bottom}px`;
    }
    if (!this.shade) {
      this.shade = document.createElement("div");
      this.shade.className = "lg-sheet-shade";
      this.layer.insertBefore(this.shade, element);
    }
    const shade = this.shade.style;
    shade.width = `${Math.max(0, element.offsetWidth - space * 2)}px`;
    shade.height = `${Math.max(0, value - space)}px`;
    shade.borderRadius = `${top}px ${top}px ${bottom}px ${bottom}px`;
    shade.transform = `translate3d(${this.shift.x}px, ${this.shift.y - space}px, 0)`;
    shade.opacity = element.style.opacity || "1";
  }
  get stepBackOptions() {
    const setting = this.options.stepBack ?? this.options.modal !== false;
    if (setting === false) return null;
    const options = setting === true ? {} : setting;
    if (this.contained && !options.targets) {
      const layer = this.layer;
      return {
        ...options,
        targets: () => [...this.container.children].filter(
          (child) => child !== layer && child instanceof HTMLElement
        )
      };
    }
    return options;
  }
  /** A sheet in a container blocks only the container, never the page around it. */
  get scope() {
    return this.contained ? this.container : null;
  }
  repaint() {
    this.stackLift = 0;
    this.paint(this.spring.value);
  }
  stepBack(lift) {
    if (lift === this.stackLift) return;
    this.stackLift = lift;
    this.paint(this.spring.value);
  }
  // ---------------------------------------------------------------------------------------------------- state
  get detent() {
    return this.index;
  }
  get isOpen() {
    return this.opened && !this.closing;
  }
  get wide() {
    return this.mode !== "bottom";
  }
  get blocking() {
    if (!this.opened || this.closing) return false;
    if (this.options.modal !== false) return true;
    const from = this.options.modalFrom;
    return from !== void 0 && (this.simple || this.index >= from);
  }
  get canDrag() {
    return !this.simple || this.mode === "panel";
  }
  get handle() {
    return this.options.handle;
  }
  get rubber() {
    return this.options.rubberBand ?? 0.55;
  }
  get canDismiss() {
    return this.dismissible;
  }
  get peekSwipe() {
    return this.peeks?.swipes ? this.peeks : null;
  }
  // ---------------------------------------------------------------------------------------------------- motion
  open(detent) {
    const index = clamp(Math.round(detent ?? this.options.initial ?? 0), 0, this.detents.length - 1);
    if (this.closing) {
      this.closing = null;
      this.resolveClose?.();
      this.resolveClose = null;
      this.backdrop.style.pointerEvents = "";
    }
    if (!this.opened) {
      this.opened = true;
      this.pageChanged = true;
      this.returnFocus = document.activeElement;
      const layer = this.layer;
      layer.append(this.backdrop, this.element);
      this.peeks?.mount(layer);
      this.resizeObserver.observe(this.content);
      this.resizeObserver.observe(this.element);
      if (this.contained) this.resizeObserver.observe(this.container);
      this.measure();
      this.spring.set(0);
      wantsScrollLock(this, this.options.lockScroll !== false && !this.contained);
      push(this);
      this.element.dispatchEvent(new CustomEvent("lg-sheet:open", { bubbles: true }));
      this.options.onOpen?.(this);
      requestAnimationFrame(() => {
        if (!this.isOpen || this.blocking && topSheet() !== this) return;
        if (!this.blocking && this.options.modal === false) return;
        const focus = this.element.querySelector("[autofocus]");
        (focus ?? this.element).focus({ preventScroll: true });
      });
      const done = this.settle(index, 0, "open");
      this.adapt();
      return done;
    }
    return this.settle(index);
  }
  setDetent(index) {
    if (!this.isOpen) return this.open(index);
    return this.settle(clamp(Math.round(index), 0, this.detents.length - 1));
  }
  expand() {
    return this.setDetent(this.detents.length - 1);
  }
  /** The height it rests at now: its detent, or where it was let go. */
  restingHeight() {
    const low = this.heightsPx[0] ?? 0;
    const high = this.heightsPx.at(-1) ?? low;
    return this.free === null ? this.heightsPx[this.index] ?? 0 : clamp(this.free, low, high);
  }
  settle(index, velocity = 0, kind = "detent", at) {
    const changed = index !== this.index;
    this.free = at === void 0 ? null : at;
    this.index = clamp(index, 0, Math.max(0, this.heightsPx.length - 1));
    if (this.simple) this.index = clamp(index, 0, this.detents.length - 1);
    this.labelGrabber();
    this.body.classList.toggle("lg-sheet__body--scrolls", this.scrolls);
    this.spring.tune(this.options.springs?.[kind] ?? SPRINGS[kind]);
    const target = this.simple || this.mode === "panel" ? this.full : this.restingHeight();
    const done = this.waitForRest();
    this.spring.to(target, velocity);
    refresh();
    if (changed) {
      this.element.dispatchEvent(new CustomEvent("lg-sheet:detent", { bubbles: true, detail: { index: this.index } }));
      this.options.onDetent?.(this.index, this);
    }
    return done;
  }
  /** The content scrolls at the tallest detent (or always when there is only one). */
  get scrolls() {
    return this.simple || this.mode === "panel" || this.index === this.heightsPx.length - 1;
  }
  waitForRest() {
    return new Promise((resolve) => this.waiters.push(resolve));
  }
  rested(value) {
    this.lookSoon(0);
    if (this.closing && value <= 0.5) {
      this.finishClose();
      return;
    }
    const waiting = this.waiters;
    this.waiters = [];
    for (const resolve of waiting) resolve();
  }
  close(velocity) {
    if (!this.opened) return Promise.resolve();
    if (this.closing) return this.closing;
    this.closing = new Promise((resolve) => {
      this.resolveClose = resolve;
    });
    const closing = this.closing;
    this.held = false;
    this.element.classList.remove("lg-sheet--dragging");
    this.backdrop.style.pointerEvents = "none";
    refresh();
    this.spring.tune(this.options.springs?.close ?? SPRINGS.close);
    if (reducedMotion()) this.spring.set(0);
    this.spring.to(0, velocity);
    return closing;
  }
  finishClose() {
    this.spring.stop();
    this.detach();
    if (this.returnFocus instanceof HTMLElement && this.returnFocus.isConnected) {
      this.returnFocus.focus({ preventScroll: true });
    }
    const under = topSheet();
    if (under?.blocking && !under.element.contains(document.activeElement))
      under.element.focus({ preventScroll: true });
    this.element.dispatchEvent(new CustomEvent("lg-sheet:close", { bubbles: true }));
    this.options.onClose?.(this);
    const resolve = this.resolveClose;
    this.closing = null;
    this.resolveClose = null;
    resolve?.();
    const waiting = this.waiters;
    this.waiters = [];
    for (const done of waiting) done();
  }
  detach() {
    if (!this.opened) return;
    this.opened = false;
    this.bend?.destroy();
    this.bend = null;
    this.resizeObserver.disconnect();
    this.backdrop.style.pointerEvents = "";
    if (topSheet() === this) {
      const under = below(this);
      if (under) under.stepBack(0);
      else paintPage(0, null);
    }
    this.peeks?.unmount();
    for (const spring of [this.shiftX, this.shiftY, this.shiftFade]) spring.stop();
    this.shift.x = this.shift.y = this.shift.fade = 0;
    this.settled();
    this.spot?.remove();
    this.spot = null;
    this.shade?.remove();
    this.shade = null;
    this.element.remove();
    this.backdrop.remove();
    wantsScrollLock(this, false);
    remove(this);
  }
  destroy() {
    this.spring.stop();
    clearTimeout(this.looking);
    const wasOpen = this.opened;
    this.detach();
    this.listeners.abort();
    this.detachGestures();
    this.stopKeyboard();
    this.peeks?.destroy();
    this.refraction?.destroy();
    this.bend?.destroy();
    this.rims.destroy();
    const resolve = this.resolveClose;
    this.closing = null;
    resolve?.();
    for (const done of this.waiters.splice(0)) done();
    if (wasOpen) this.options.onClose?.(this);
  }
  // ---------------------------------------------------------------------------------------------------- gestures
  suppressClick = false;
  hold() {
    if (this.closing) return;
    this.held = true;
    this.spring.stop();
    this.shiftX.stop();
    this.shiftY.stop();
    this.element.classList.add("lg-sheet--dragging");
  }
  drag(value) {
    if (this.closing || !this.opened) return;
    const top = this.mode === "panel" || this.simple ? this.full : this.heightsPx.at(-1) ?? this.full;
    const bottom = this.dismissible ? 0 : this.heightsPx[0] ?? 0;
    const dimension = this.full || this.viewport.height;
    let next = value;
    if (value > top) next = top + rubber(value - top, dimension, this.rubber);
    else if (value < bottom) next = bottom - rubber(bottom - value, dimension, this.rubber);
    this.spring.set(Math.max(0, next));
  }
  release(velocity, project2, duration = Number.POSITIVE_INFINITY) {
    this.held = false;
    this.element.classList.remove("lg-sheet--dragging");
    if (this.closing || !this.opened) return;
    const value = this.spring.value;
    const projected = value + project2(velocity);
    const smallest = this.heightsPx[0] ?? this.full;
    const top = this.heightsPx.length - 1;
    const way = this.options.flick ?? "ends";
    const flick = way !== "none" && (Math.abs(velocity) > FLICK || Math.abs(velocity) > QUICK && duration < QUICK_MS);
    const single = this.mode === "panel" || this.simple;
    if (flick && way === "next" && !single) {
      const next = velocity > 0 ? this.heightsPx.findIndex((height) => height > value + 2) : this.heightsPx.findLastIndex((height) => height < value - 2);
      if (next >= 0) void this.settle(next, velocity);
      else if (velocity > 0) void this.settle(top, velocity);
      else if (this.dismissible) void this.close(velocity);
      else void this.settle(0, velocity);
      return;
    }
    if (flick && velocity < 0) {
      if (this.dismissible) void this.close(velocity);
      else void this.settle(0, velocity);
      return;
    }
    if (flick && velocity > 0) {
      void this.settle(single ? 0 : top, velocity);
      return;
    }
    if (this.dismissible && projected < smallest * 0.5) {
      void this.close(velocity);
      return;
    }
    if (this.mode === "panel" || this.simple) {
      void this.settle(0, velocity);
      return;
    }
    if (this.options.stops === "detents") {
      void this.settle(this.nearest(projected), velocity);
      return;
    }
    const low = this.heightsPx[0] ?? 0;
    const high = this.heightsPx.at(-1) ?? low;
    const target = clamp(value + project2(velocity) * 0.2, low, high);
    const index = this.nearest(target);
    if (Math.abs(this.heightsPx[index] - target) < 24) void this.settle(index, velocity);
    else void this.settle(index, velocity, "detent", Math.round(target));
  }
  /** A wheel or trackpad step: one detent per gesture. */
  step(direction) {
    if (this.simple || this.mode === "panel") return false;
    const next = this.index + direction;
    if (next < 0 || next >= this.heightsPx.length) return false;
    if (direction < 0 && this.body.scrollTop > 0) return false;
    void this.settle(next);
    return true;
  }
  // ---------------------------------------------------------------------------------------------------- keys
  dismiss() {
    if (this.dismissible) void this.close();
  }
  onKey(event) {
    if (event.key === "Escape" && this.closing && !event.defaultPrevented) {
      event.stopPropagation();
      below(this)?.dismiss();
      return;
    }
    if (event.key === "Escape" && this.dismissible && !event.defaultPrevented) {
      event.stopPropagation();
      void this.close();
      return;
    }
    if (event.target === this.grabber && this.movable) {
      const to = { ArrowLeft: "left", ArrowRight: "right", ArrowDown: "bottom", ArrowUp: "center" }[event.key];
      if (to && to !== this.placement && this.places.includes(to)) {
        event.preventDefault();
        void this.moveTo(to);
        return;
      }
    }
    if (event.key !== "Tab" || !this.blocking) return;
    const focusable = Array.from(this.element.querySelectorAll(FOCUSABLE)).filter(
      (element) => element.offsetParent !== null && !element.closest("[inert]")
    );
    if (!focusable.length) {
      event.preventDefault();
      return;
    }
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    const active = document.activeElement;
    if (event.shiftKey && (active === first || active === this.element)) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && active === last) {
      event.preventDefault();
      first.focus();
    }
  }
};
function rubber(pull, dimension, coefficient) {
  if (coefficient <= 0) return 0;
  return (1 - 1 / (coefficient * pull / dimension + 1)) * dimension;
}
var clamp = (value, min, max) => Math.min(max, Math.max(min, value));
var isElement = (value) => value !== null;
var reducedTransparency = () => matchMedia("(prefers-reduced-transparency: reduce)").matches;
function mountLiquidGlassSheet(options) {
  return new Sheet(options);
}
export {
  bendEdge,
  createSpring,
  mountLiquidGlassSheet,
  rubberBand,
  rubberBanded
};

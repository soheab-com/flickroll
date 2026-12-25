// src/compact.ts
function watchScrollDirection(options, onChange) {
  const resolve = typeof options.source === "function" ? options.source : () => options.source;
  const source = resolve() ?? window;
  const threshold = Math.max(1, options.threshold ?? 16);
  const listeners = new AbortController();
  const read = () => {
    if (source instanceof HTMLElement) {
      return Math.max(0, Math.min(source.scrollTop, source.scrollHeight - source.clientHeight));
    }
    const root = document.scrollingElement ?? document.documentElement;
    return Math.max(0, Math.min(scrollY, root.scrollHeight - innerHeight));
  };
  let compact = false;
  let turn = read();
  let frame = 0;
  source.addEventListener(
    "scroll",
    () => {
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        const top = read();
        if (!compact) {
          turn = Math.min(turn, top);
          if (top - turn < threshold) return;
          compact = true;
        } else {
          turn = Math.max(turn, top);
          if (turn - top < threshold && top > 0) return;
          compact = false;
        }
        turn = top;
        onChange(compact);
      });
    },
    { passive: true, signal: listeners.signal }
  );
  return () => {
    listeners.abort();
    cancelAnimationFrame(frame);
  };
}

// src/contrast.ts
var clipCache = /* @__PURE__ */ new WeakMap();
function forgetClipping() {
  clipCache = /* @__PURE__ */ new WeakMap();
}
function clippersOf(region) {
  let found = clipCache.get(region);
  if (found) return found;
  found = [];
  for (let parent = region.parentElement; parent && parent !== document.body; parent = parent.parentElement) {
    const style = getComputedStyle(parent);
    if (style.overflowX !== "visible" || style.overflowY !== "visible") found.push(parent);
  }
  clipCache.set(region, found);
  return found;
}
function readBackdrop(nav, regions) {
  const box = nav.getBoundingClientRect();
  const area = box.width * box.height;
  let dark = 0;
  let light = 0;
  let busy = false;
  if (!area) return { tone: "light", busy: false };
  for (const region of regions) {
    if (nav.contains(region)) continue;
    const traits = (region.getAttribute("data-navbar-backdrop") ?? "").split(/\s+/);
    const rect = region.getBoundingClientRect();
    let left = Math.max(rect.left, box.left), right = Math.min(rect.right, box.right), top = Math.max(rect.top, box.top), bottom = Math.min(rect.bottom, box.bottom);
    if (right <= left || bottom <= top) continue;
    for (const clip of clippersOf(region)) {
      if (clip.contains(nav)) continue;
      const edge = clip.getBoundingClientRect();
      left = Math.max(left, edge.left);
      right = Math.min(right, edge.right);
      top = Math.max(top, edge.top);
      bottom = Math.min(bottom, edge.bottom);
      if (right <= left || bottom <= top) break;
    }
    if (right <= left || bottom <= top) continue;
    const share = (right - left) * (bottom - top) / area;
    if (traits.includes("dark")) dark += share;
    if (traits.includes("light")) light += share;
    if (traits.includes("busy") && share > 0.18) busy = true;
  }
  return { tone: dark >= 0.5 && dark > light ? "dark" : "light", busy };
}

// src/backdrop-tint.ts
function createBackdropTint(nav, disposer, refraction) {
  let transparency;
  let contrast;
  let backdropSignal;
  let backdrop = { tone: "light", busy: false };
  let appliedTint = null;
  let contrastWatch;
  let contrastFrame = 0;
  function applyTint() {
    const adaptive = contrast?.adaptiveTint;
    const busyTint = typeof adaptive === "object" ? adaptive.busy ?? 34 : 34;
    const value = adaptive && backdrop.busy ? Math.min(transparency ?? 60, busyTint) : transparency;
    if (value === appliedTint) return;
    appliedTint = value;
    nav.classList.toggle("lg-navbar--custom-tint", value !== void 0);
    nav.classList.toggle("lg-navbar--clear", value === 100);
    nav.classList.toggle("lg-navbar--see-through", value !== void 0 && value >= 60);
    refraction?.setTransparency(value);
    if (value === void 0) nav.style.removeProperty("--lg-nav-tint");
    else nav.style.setProperty("--lg-nav-tint", String(1 - value / 100));
  }
  function regions() {
    const source = contrast?.regions ?? "[data-navbar-backdrop]";
    return typeof source === "string" ? document.querySelectorAll(source) : source();
  }
  function update() {
    if (!contrast && !backdropSignal) {
      if (nav.hasAttribute("data-lg-navbar-backdrop")) nav.removeAttribute("data-lg-navbar-backdrop");
      nav.classList.remove("lg-navbar--busy");
      backdrop = { tone: "light", busy: false };
      applyTint();
      return;
    }
    const detected = contrast ? readBackdrop(nav, regions()) : { tone: "light", busy: false };
    backdrop = { tone: backdropSignal?.tone ?? detected.tone, busy: backdropSignal?.busy ?? detected.busy };
    if (nav.getAttribute("data-lg-navbar-backdrop") !== backdrop.tone)
      nav.setAttribute("data-lg-navbar-backdrop", backdrop.tone);
    nav.classList.toggle("lg-navbar--busy", backdrop.busy);
    applyTint();
  }
  function schedule() {
    if (!contrastFrame)
      contrastFrame = disposer.frame(() => {
        contrastFrame = 0;
        update();
      });
  }
  return {
    setTransparency(percentage) {
      if (percentage !== void 0 && (!Number.isFinite(percentage) || percentage < 0 || percentage > 100)) {
        throw new RangeError("Navbar transparency must be between 0 and 100.");
      }
      transparency = percentage;
      applyTint();
    },
    setContrast(value) {
      contrast = value === true ? {} : value || void 0;
      nav.classList.toggle("lg-navbar--no-halo", contrast?.halo === false);
      nav.classList.toggle("lg-navbar--no-glow", contrast?.glow === false);
      contrastWatch?.abort();
      contrastWatch = void 0;
      if (contrast) {
        contrastWatch = new AbortController();
        const watch = { passive: true, capture: true, signal: contrastWatch.signal };
        addEventListener("scroll", schedule, watch);
        addEventListener(
          "resize",
          () => {
            forgetClipping();
            schedule();
          },
          watch
        );
      }
      update();
    },
    setBackdrop(next) {
      backdropSignal = next && (next.tone !== void 0 || next.busy !== void 0) ? { ...next } : void 0;
      update();
    },
    update,
    destroy() {
      contrastWatch?.abort();
    }
  };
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
  const stiffness = (2 * Math.PI / response) ** 2;
  const damping = 4 * Math.PI * dampingRatio / response;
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
    const dt = Math.max(0, Math.min((now - last) / 1e3, 0.1));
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

// src/badges.ts
var badgeSequence = 0;
function createBadges(animate) {
  const entries = /* @__PURE__ */ new Map();
  function pop(node, from, to, onRest) {
    if (!animate()) {
      onRest?.();
      return;
    }
    const spring = createSpring(
      from,
      (value) => {
        node.style.scale = String(Math.max(0, value));
      },
      {
        response: 0.38,
        dampingRatio: 0.5,
        precision: 2e-3,
        onRest: () => {
          node.style.removeProperty("scale");
          onRest?.();
        }
      }
    );
    spring.set(from);
    spring.to(to);
  }
  function set(item, badge) {
    const existing = entries.get(item);
    const shown = badge && !("count" in badge && badge.count <= 0) ? badge : null;
    if (existing) {
      existing.text.remove();
      if (existing.describedBy === null) item.removeAttribute("aria-describedby");
      else item.setAttribute("aria-describedby", existing.describedBy);
      entries.delete(item);
      if (!shown) {
        const node2 = existing.badge;
        pop(node2, 1, 0, () => node2.remove());
      }
    }
    if (!shown) return;
    const node = existing?.badge ?? document.createElement("span");
    const before = node.textContent + (node.dataset.kind ?? "") + (node.dataset.tone ?? "");
    node.className = "lg-navbar__badge";
    node.setAttribute("aria-hidden", "true");
    delete node.dataset.tone;
    const text = document.createElement("span");
    text.className = "lg-navbar__sr";
    text.id = `lg-navbar-badge-${++badgeSequence}`;
    if ("count" in shown) {
      const max = shown.max ?? 99;
      node.dataset.kind = "count";
      node.textContent = shown.count > max ? `${max}+` : String(shown.count);
      text.textContent = shown.label ?? `${shown.count} new`;
    } else if ("dot" in shown) {
      node.dataset.kind = "dot";
      node.textContent = "";
      text.textContent = shown.label ?? "New";
    } else {
      node.dataset.kind = "status";
      node.dataset.tone = shown.status;
      node.textContent = "";
      text.textContent = shown.label;
    }
    const describedBy = item.getAttribute("aria-describedby");
    if (!existing) item.append(node);
    item.append(text);
    item.setAttribute("aria-describedby", [describedBy, text.id].filter(Boolean).join(" "));
    entries.set(item, { badge: node, text, describedBy });
    if (!existing) pop(node, 0, 1);
    else if (before !== node.textContent + (node.dataset.kind ?? "") + (node.dataset.tone ?? "")) pop(node, 1.35, 1);
  }
  return {
    entries,
    set,
    forget: (item) => {
      entries.delete(item);
    },
    destroy() {
      for (const [item, entry] of entries) {
        entry.badge.remove();
        entry.text.remove();
        if (entry.describedBy === null) item.removeAttribute("aria-describedby");
        else item.setAttribute("aria-describedby", entry.describedBy);
      }
      entries.clear();
    }
  };
}

// src/dom.ts
var ITEM_SELECTOR = ":scope > button, :scope > a[href]";
var CONTEXT = "data-navbar-context";
var ELLIPSIS = "M5 12h.01M12 12h.01M19 12h.01";
var VERTICAL_ELLIPSIS = "M12 5h.01M12 12h.01M12 19h.01";
var sectionSelector = ":scope > [data-navbar-section]";
var buttonsIn = (section) => [...section.querySelectorAll(ITEM_SELECTOR)];
var isAction = (button) => button.hasAttribute("data-navbar-action");
var allowsSwipe = (button) => !button.closest("[data-navbar-no-swipe]");
var isAvailable = (button) => !button.hidden && !(button instanceof HTMLButtonElement && button.disabled) && // Hidden by the page's own CSS (display: none), for example an item that moved into a "More" menu.
!button.closest("[inert]") && button.getClientRects().length > 0 && !(button.hasAttribute("data-navbar-hide-icon") && button.hasAttribute("data-navbar-hide-label"));
var rowOf = (element) => {
  const value = Number(element.getAttribute("data-navbar-row"));
  return Number.isFinite(value) && value > 0 ? value : void 0;
};
var px = (value) => parseFloat(value) || 0;
function svgIcon(path) {
  const namespace = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(namespace, "svg");
  for (const [name, value] of Object.entries({
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    "stroke-width": "2.6",
    "stroke-linecap": "round",
    "aria-hidden": "true"
  }))
    svg.setAttribute(name, value);
  svg.setAttribute("data-navbar-icon", "");
  const line = document.createElementNS(namespace, "path");
  line.setAttribute("d", path);
  svg.append(line);
  return svg;
}
function overflowSettings(value) {
  if (!value) return void 0;
  if (value === true) return { style: "menu" };
  if (typeof value === "string") return { style: value };
  return value;
}
var isLowMemoryDevice = () => (navigator.deviceMemory ?? Infinity) <= 2;

// src/context-actions.ts
function createContextActions(nav, colorVariables, deps) {
  let context;
  function show(nodes, contextOptions = {}) {
    if (context) hide(false);
    deps.closePopovers();
    const focusInside = nav.contains(document.activeElement);
    const placement = contextOptions.placement ?? "replace";
    const target = placement instanceof HTMLElement ? placement : void 0;
    if (target && (!nav.contains(target) || target === nav))
      throw new Error("The placement must be a section or item of this navbar.");
    const loose = target !== void 0 && !target.hasAttribute("data-navbar-section");
    const restore = nodes.map((node) => ({ node, className: node.className, style: node.getAttribute("style") }));
    let back;
    if (contextOptions.back) {
      const settings = contextOptions.back === true ? {} : contextOptions.back;
      back = document.createElement("button");
      back.type = "button";
      back.className = "lg-navbar__back";
      for (const name of ["data-navbar-action", "data-navbar-generated", "data-navbar-overflow"])
        back.setAttribute(name, name === "data-navbar-overflow" ? "never" : "");
      const icon = settings.icon ? settings.icon.cloneNode(true) : svgIcon("M15 5l-7 7 7 7");
      icon.setAttribute("data-navbar-icon", "");
      icon.setAttribute("aria-hidden", "true");
      const text = document.createElement("span");
      text.setAttribute("data-navbar-label", "");
      text.textContent = settings.label ?? "Back";
      back.append(icon, text);
    }
    const inserted = [];
    const queue = back ? [back, ...nodes] : [...nodes];
    if (loose) inserted.push(...queue);
    else {
      let run;
      for (const node of queue) {
        if (node.hasAttribute("data-navbar-section")) {
          run = void 0;
          inserted.push(node);
          continue;
        }
        if (!run) {
          run = document.createElement("div");
          run.setAttribute("data-navbar-section", "");
          run.setAttribute("data-navbar-generated", "");
          inserted.push(run);
        }
        run.append(node);
      }
    }
    const look = contextOptions.look;
    for (const node of inserted) {
      node.setAttribute(CONTEXT, "");
      if (contextOptions.className) node.classList.add(...contextOptions.className.split(/\s+/).filter(Boolean));
      if (!look) continue;
      for (const [key, variable] of Object.entries(colorVariables)) {
        const value = look.colors?.[key];
        if (value) node.style.setProperty(variable, value);
      }
      if (look.background !== void 0 && CSS.supports("background", look.background))
        node.style.setProperty("--lg-nav-background", look.background);
      if (look.transparency !== void 0)
        node.style.setProperty("--lg-nav-tint", String(1 - Math.min(100, Math.max(0, look.transparency)) / 100));
    }
    context = {
      inserted,
      restore,
      back,
      replace: placement === "replace",
      hidden: target,
      onBack: contextOptions.onBack,
      current: deps.items().find((button) => button.getAttribute("aria-current") === "page"),
      label: nav.getAttribute("aria-label")
    };
    if (placement === "replace") {
      nav.append(...inserted);
      nav.classList.add("lg-navbar--context");
      nav.classList.remove("lg-navbar--multirow", "lg-navbar--wrap", "lg-navbar--split");
      nav.style.removeProperty("--_lg-rows-width");
    } else if (placement === "start") {
      const first = [...nav.children].find((child) => child.matches("[data-navbar-section], button, a[href]"));
      for (const node of inserted) nav.insertBefore(node, first ?? null);
    } else if (placement === "end") {
      nav.append(...inserted);
    } else if (target) {
      target.after(...inserted);
      target.setAttribute("data-navbar-context-hidden", "");
    }
    if (contextOptions.label) nav.setAttribute("aria-label", contextOptions.label);
    deps.sync();
    if (focusInside)
      (back ?? deps.items().find((item) => inserted.some((node) => node.contains(item)) && isAvailable(item)))?.focus({
        preventScroll: true
      });
  }
  function hide(focus = true) {
    if (!context) return;
    const { inserted, restore, current, label, hidden, back } = context;
    const focusInside = inserted.some((node) => node.contains(document.activeElement));
    for (const node of inserted) {
      for (const marked of node.querySelectorAll('[aria-current="page"]')) marked.removeAttribute("aria-current");
      if (node.getAttribute("aria-current") === "page") node.removeAttribute("aria-current");
      node.remove();
    }
    back?.remove();
    for (const { node, className, style } of restore) {
      node.remove();
      node.removeAttribute(CONTEXT);
      node.className = className;
      if (style === null) node.removeAttribute("style");
      else node.setAttribute("style", style);
    }
    hidden?.removeAttribute("data-navbar-context-hidden");
    context = void 0;
    nav.classList.remove("lg-navbar--context");
    if (label === null) nav.removeAttribute("aria-label");
    else nav.setAttribute("aria-label", label);
    if (current?.isConnected) deps.markCurrent(current);
    deps.sync();
    if (focus && focusInside)
      (current && isAvailable(current) ? current : deps.lastMore() ?? deps.items().find(isAvailable))?.focus({
        preventScroll: true
      });
  }
  return {
    get state() {
      return context;
    },
    show,
    hide
  };
}

// src/hover.ts
var groups = /* @__PURE__ */ new Map();
function bindHoverNavigation(nav, options, itemAt, enabled, signal, hooks) {
  const group = options.group ? groups.get(options.group) ?? /* @__PURE__ */ new Set() : void 0;
  const bar = { itemAt, enabled, hooks };
  if (group && options.group) {
    if (options.swipe !== false) nav.classList.add("lg-navbar--hover-group");
    group.add(bar);
    groups.set(options.group, group);
  }
  function hit(target, dragging) {
    const own = itemAt(target);
    if (own || !dragging || !group) return own;
    for (const other of group) {
      if (other === bar || !other.enabled()) continue;
      const item2 = other.itemAt(target);
      if (item2) return item2;
    }
    return void 0;
  }
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  let start;
  let touchPointer;
  let finger;
  let item;
  let pending;
  let origin;
  let previewing = false;
  let x = 0;
  let y = 0;
  let handedTo;
  function handOff(next) {
    const owner = next && group && !itemAt(next) ? [...group].find((other) => other !== bar && other.enabled() && other.itemAt(next)) : void 0;
    if (handedTo && handedTo !== owner) handedTo.hooks?.handoff(void 0);
    if (owner) owner.hooks?.handoff(next);
    if (Boolean(owner) !== Boolean(handedTo)) hooks?.away(Boolean(owner));
    handedTo = owner;
  }
  function end(restore) {
    handOff(void 0);
    clearTimeout(pending);
    item = void 0;
    const previous = origin;
    origin = void 0;
    if (!previewing) return;
    previewing = false;
    if (restore && !options.keep) {
      for (const { scroller, x: x2, y: y2 } of previous ?? []) {
        scroller.scrollTo({ left: x2, top: y2, behavior: reduced.matches ? "instant" : "smooth" });
      }
      options.onPreviewEnd?.();
    }
  }
  function preview(next, dragging) {
    if (options.onPreview) {
      previewing = true;
      options.onPreview(next);
      return;
    }
    if (!(next instanceof HTMLAnchorElement)) return;
    const destination = new URL(next.href);
    const current = new URL(location.href);
    if (!destination.hash || destination.origin !== current.origin || destination.pathname !== current.pathname || destination.search !== current.search)
      return;
    let id;
    try {
      id = decodeURIComponent(destination.hash.slice(1));
    } catch {
      return;
    }
    const target = document.getElementById(id);
    if (!target) return;
    origin ??= [{ scroller: window, x: scrollX, y: scrollY }];
    for (let parent = target.parentElement; parent && parent !== document.scrollingElement; parent = parent.parentElement) {
      if (!origin.some(({ scroller }) => scroller === parent) && (parent.scrollHeight > parent.clientHeight || parent.scrollWidth > parent.clientWidth)) {
        origin.push({ scroller: parent, x: parent.scrollLeft, y: parent.scrollTop });
      }
    }
    previewing = true;
    target.scrollIntoView({ block: "start", behavior: dragging || reduced.matches ? "instant" : "smooth" });
  }
  function track(event, dragging = false) {
    x = event.clientX;
    y = event.clientY;
    const next = enabled() ? hit(document.elementFromPoint(x, y), dragging) : void 0;
    if (!next) {
      end(true);
      return;
    }
    if (dragging) handOff(next);
    if (item === next) return;
    clearTimeout(pending);
    item = next;
    const delay = Number.isFinite(options.delay) ? Math.max(0, options.delay ?? 0) : 0;
    const dwell = () => {
      if (enabled() && hit(document.elementFromPoint(x, y), dragging) === next) preview(next, dragging);
    };
    if (delay) pending = setTimeout(dwell, delay);
    else dwell();
  }
  const hover = (event) => {
    if (event.pointerType !== "touch" && !event.buttons) track(event);
  };
  nav.addEventListener("pointerover", hover, { signal });
  nav.addEventListener("pointermove", hover, { signal });
  nav.addEventListener(
    "pointerleave",
    () => {
      if (!start && !finger) end(true);
    },
    { signal }
  );
  nav.addEventListener(
    "pointerdown",
    (event) => {
      end(false);
      if (options.swipe !== false && event.pointerType === "touch" && event.isPrimary) touchPointer = event.pointerId;
      if (options.swipe !== false && event.pointerType !== "touch" && event.isPrimary && event.button === 0 && event.target instanceof Element && itemAt(event.target)) {
        start = { id: event.pointerId, x: event.clientX, y: event.clientY };
      }
    },
    { signal }
  );
  window.addEventListener(
    "pointermove",
    (event) => {
      if (start?.id === event.pointerId && Math.hypot(start.x - event.clientX, start.y - event.clientY) >= 8)
        track(event, true);
    },
    { signal, passive: true }
  );
  window.addEventListener(
    "pointerup",
    (event) => {
      if (start?.id !== event.pointerId && !(finger && touchPointer === event.pointerId)) return;
      const point = document.elementFromPoint(event.clientX, event.clientY);
      const own = itemAt(point);
      const target = enabled() ? hit(point, true) : void 0;
      const initial = start ?? finger;
      start = void 0;
      if (target && !own && initial && Math.hypot(event.clientX - initial.x, event.clientY - initial.y) >= 8) {
        finger = void 0;
        event.stopImmediatePropagation();
        window.dispatchEvent(new PointerEvent("pointercancel", { pointerId: event.pointerId }));
        target.click();
        end(false);
      } else if (event.pointerType !== "touch") {
        end(!own);
      }
    },
    { capture: true, signal }
  );
  window.addEventListener(
    "pointercancel",
    (event) => {
      if (start?.id !== event.pointerId) return;
      start = void 0;
      end(true);
    },
    { signal }
  );
  nav.addEventListener(
    "touchstart",
    (event) => {
      if (options.swipe === false || !enabled() || event.touches.length !== 1 || !(event.target instanceof Element) || !itemAt(event.target))
        return;
      const touch = event.touches[0];
      finger = { id: touch.identifier, x: touch.clientX, y: touch.clientY };
    },
    { signal, passive: true }
  );
  nav.addEventListener(
    "touchmove",
    (event) => {
      const touch = event.touches.length === 1 ? event.touches[0] : void 0;
      if (finger && touch?.identifier === finger.id && Math.hypot(touch.clientX - finger.x, touch.clientY - finger.y) >= 8)
        track(touch, true);
    },
    { signal, passive: true }
  );
  nav.addEventListener(
    "touchend",
    (event) => {
      if (!finger) return;
      const touch = [...event.changedTouches].find((entry) => entry.identifier === finger?.id);
      if (!touch) return;
      const startTouch = finger;
      finger = void 0;
      const point = document.elementFromPoint(touch.clientX, touch.clientY);
      const own = itemAt(point);
      const target = enabled() ? hit(point, true) : void 0;
      if (target && !own && Math.hypot(touch.clientX - startTouch.x, touch.clientY - startTouch.y) >= 8) {
        if (touchPointer !== void 0)
          window.dispatchEvent(new PointerEvent("pointercancel", { pointerId: touchPointer }));
        if (event.cancelable) event.preventDefault();
        target.click();
        end(false);
      } else {
        end(!own);
      }
      touchPointer = void 0;
    },
    { signal }
  );
  nav.addEventListener(
    "touchcancel",
    () => {
      if (!finger) return;
      finger = void 0;
      end(true);
    },
    { signal }
  );
  window.addEventListener("wheel", () => end(false), { signal, passive: true });
  nav.addEventListener("click", () => end(false), { signal, capture: true });
  return () => {
    start = finger = void 0;
    end(false);
    if (group && options.group) {
      nav.classList.remove("lg-navbar--hover-group");
      group.delete(bar);
      if (!group.size) groups.delete(options.group);
    }
  };
}

// src/keyboard.ts
function bindKeyboard(nav, signal, disposer, options, deps) {
  function keyboardControls(from) {
    const popover = from.closest(".lg-popover");
    const scope = popover ?? nav;
    return [...scope.querySelectorAll("button, a[href]")].filter((control) => {
      if (control.closest("[inert]") || control.hidden || !control.getClientRects().length) return false;
      if (control instanceof HTMLButtonElement && control.disabled) return false;
      return Boolean(popover) || !control.closest(".lg-popover");
    });
  }
  function readingOrder(controls, rtl) {
    const boxes = controls.map((control) => ({ control, box: control.getBoundingClientRect() }));
    boxes.sort((a, b) => a.box.top - b.box.top);
    const rows = [];
    for (const entry of boxes) {
      const row = rows.at(-1);
      const centre = entry.box.top + entry.box.height / 2;
      if (row && centre < row[0].box.bottom) row.push(entry);
      else rows.push([entry]);
    }
    return rows.map(
      (row) => row.sort((a, b) => rtl ? b.box.left - a.box.left : a.box.left - b.box.left).map(({ control }) => control)
    );
  }
  nav.addEventListener(
    "keydown",
    (event) => {
      if (options.keyboardNavigation === false || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey)
        return;
      if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Home", "End"].includes(event.key)) return;
      const from = event.target instanceof HTMLElement ? event.target.closest("button, a[href]") : null;
      if (!from || !nav.contains(from)) return;
      const controls = keyboardControls(from);
      if (!controls.includes(from)) return;
      const rtl = getComputedStyle(nav).direction === "rtl";
      const inMenu = Boolean(from.closest(".lg-popover"));
      const columnar = inMenu || deps.vertical();
      const rows = columnar ? [controls] : readingOrder(controls, rtl);
      const flat = rows.flat();
      let target;
      if (event.key === "Home") target = flat[0];
      else if (event.key === "End") target = flat.at(-1);
      else if (columnar) {
        const step = event.key === "ArrowDown" ? 1 : event.key === "ArrowUp" ? -1 : 0;
        if (!step) return;
        target = flat[(flat.indexOf(from) + step + flat.length) % flat.length];
      } else if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
        const forward = event.key === "ArrowRight" !== rtl;
        target = flat[(flat.indexOf(from) + (forward ? 1 : -1) + flat.length) % flat.length];
      } else {
        const rowIndex = rows.findIndex((row) => row.includes(from));
        const next = rows[rowIndex + (event.key === "ArrowDown" ? 1 : -1)];
        if (!next) return;
        const box = from.getBoundingClientRect();
        const centre = box.left + box.width / 2;
        target = next.reduce((best, control) => {
          const distance = (control2) => {
            const other = control2.getBoundingClientRect();
            return Math.abs(other.left + other.width / 2 - centre);
          };
          return distance(control) < distance(best) ? control : best;
        });
      }
      if (!target || target === from) return;
      event.preventDefault();
      target.focus();
    },
    { signal }
  );
  let announcer;
  function announce(message) {
    if (!announcer) {
      announcer = document.createElement("span");
      announcer.className = "lg-navbar__sr";
      announcer.setAttribute("role", "status");
      announcer.setAttribute("aria-live", "polite");
      nav.append(announcer);
      disposer.add(() => announcer?.remove());
    }
    announcer.textContent = "";
    disposer.frame(() => {
      if (announcer) announcer.textContent = message;
    });
  }
  nav.addEventListener(
    "keydown",
    (event) => {
      if (!options.reorderable || !event.altKey) return;
      const button = deps.buttonAt(event);
      if (!button) return;
      const rtl = !deps.vertical() && getComputedStyle(nav).direction === "rtl";
      const visual = event.key === (deps.vertical() ? "ArrowUp" : "ArrowLeft") ? -1 : event.key === (deps.vertical() ? "ArrowDown" : "ArrowRight") ? 1 : 0;
      const direction = rtl ? -visual : visual;
      const available = deps.reorderPeers(button);
      const target = available[available.indexOf(button) + direction];
      if (!direction || !target) return;
      event.preventDefault();
      deps.moveTo(button, target);
      const order = deps.reorderPeers(button);
      const position = order.indexOf(button) + 1;
      announce(
        options.reorderAnnouncement?.(button, position, order.length) ?? `Moved ${button.getAttribute("aria-label") || button.textContent?.trim() || "item"} to position ${position} of ${order.length}`
      );
    },
    { signal }
  );
}

// src/lifecycle.ts
function createDisposer(signal) {
  const teardowns = [];
  const frames = /* @__PURE__ */ new Set();
  let disposed = signal.aborted;
  const run = () => {
    disposed = true;
    for (const id of frames) cancelAnimationFrame(id);
    frames.clear();
    for (const teardown of teardowns.splice(0).reverse()) {
      try {
        teardown();
      } catch (error) {
        queueMicrotask(() => {
          throw error;
        });
      }
    }
  };
  if (!disposed) signal.addEventListener("abort", run, { once: true });
  return {
    add(teardown) {
      if (disposed) teardown();
      else teardowns.push(teardown);
      return teardown;
    },
    frame(callback) {
      if (disposed) return 0;
      const id = requestAnimationFrame((time) => {
        frames.delete(id);
        callback(time);
      });
      frames.add(id);
      return id;
    },
    observe(observer) {
      if (disposed) observer.disconnect();
      else teardowns.push(() => observer.disconnect());
      return observer;
    },
    get disposed() {
      return disposed;
    }
  };
}

// src/limits.ts
function resolveVisibleLimit(limit, width) {
  const value = typeof limit === "function" ? limit(width) : typeof limit === "object" ? Object.entries(limit).filter(([breakpoint]) => Number(breakpoint) <= width).sort(([a], [b]) => Number(b) - Number(a))[0]?.[1] : limit;
  return value === void 0 || Number.isNaN(value) ? Infinity : Math.max(0, Math.floor(value));
}
function parseSectionLimit(value, width) {
  const trimmed = value?.trim();
  if (!trimmed) return Infinity;
  if (!trimmed.includes(":")) return resolveVisibleLimit(Number(trimmed), width);
  const limits = {};
  for (const match of trimmed.matchAll(/(?:^|\s)(\d+):(\d+|none)(?=\s|$)/g)) {
    limits[Number(match[1])] = match[2] === "none" ? Infinity : Number(match[2]);
  }
  return resolveVisibleLimit(limits, width);
}

// src/popover.ts
var popoverSequence = 0;
var reducedMotion2 = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
var focusable = 'button:not([disabled]), a[href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
function createAnchoredPopover(trigger, content, options = {}) {
  const listeners = new AbortController();
  const { signal } = listeners;
  const container = options.container ?? trigger.closest(".lg-navbar") ?? document.body;
  const fixed = container === document.body;
  const element = document.createElement("div");
  element.className = `lg-popover${options.className ? ` ${options.className}` : ""}`;
  element.id = `lg-popover-${++popoverSequence}`;
  element.hidden = true;
  element.setAttribute("role", "group");
  const label = options.label ?? trigger.getAttribute("aria-label") ?? trigger.textContent?.trim();
  if (label) element.setAttribute("aria-label", label);
  if (fixed) element.style.position = "fixed";
  const body = document.createElement("div");
  body.className = "lg-popover__body";
  element.append(body);
  if (options.pointer !== false) {
    const pointer = document.createElement("span");
    pointer.className = "lg-popover__pointer";
    pointer.setAttribute("aria-hidden", "true");
    element.append(pointer);
  }
  container.append(element);
  const original = {
    controls: trigger.getAttribute("aria-controls"),
    expanded: trigger.getAttribute("aria-expanded"),
    popup: trigger.getAttribute("aria-haspopup")
  };
  trigger.setAttribute("aria-controls", element.id);
  trigger.setAttribute("aria-expanded", "false");
  let open = false;
  let frame = 0;
  function setContent(next) {
    body.replaceChildren(...next instanceof Node ? [next] : next);
    if (open) position();
  }
  setContent(content);
  function boundsOf() {
    if (options.boundary) return options.boundary.getBoundingClientRect();
    const view = window.visualViewport;
    let left = view?.offsetLeft ?? 0;
    let top = view?.offsetTop ?? 0;
    let right = left + (view?.width ?? document.documentElement.clientWidth);
    let bottom = top + (view?.height ?? innerHeight);
    for (let node = container.parentElement; node && node !== document.body; node = node.parentElement) {
      if (getComputedStyle(node).overflow === "visible") continue;
      const box = node.getBoundingClientRect();
      left = Math.max(left, box.left);
      top = Math.max(top, box.top);
      right = Math.min(right, box.right);
      bottom = Math.min(bottom, box.bottom);
    }
    return new DOMRect(left, top, Math.max(0, right - left), Math.max(0, bottom - top));
  }
  function position() {
    if (!open) return;
    const bounds = boundsOf();
    const triggerBox = trigger.getBoundingClientRect();
    const anchor = typeof options.anchor === "function" ? options.anchor() : options.anchor;
    const anchorBox = (anchor ?? trigger).getBoundingClientRect();
    const gap = options.gap ?? 10;
    const margin = 8;
    const roomAbove = anchorBox.top - bounds.top - margin;
    const roomBelow = bounds.bottom - anchorBox.bottom - margin;
    body.style.maxHeight = `${Math.max(120, Math.max(roomAbove, roomBelow) - gap - 10)}px`;
    element.style.setProperty("--_lg-popover-room", `${Math.max(120, bounds.width - 2 * margin)}px`);
    const width = element.offsetWidth;
    const height = element.offsetHeight;
    let side = options.placement === "below" ? "below" : options.placement === "above" ? "above" : triggerBox.top + triggerBox.height / 2 > bounds.top + bounds.height / 2 ? "above" : "below";
    if (side === "above" && roomAbove < height + gap && roomBelow > roomAbove) side = "below";
    else if (side === "below" && roomBelow < height + gap && roomAbove > roomBelow) side = "above";
    const centre = triggerBox.left + triggerBox.width / 2;
    const left = Math.max(bounds.left + margin, Math.min(centre - width / 2, bounds.right - margin - width));
    const top = side === "above" ? anchorBox.top - gap - height : anchorBox.bottom + gap;
    let originX = 0;
    let originY = 0;
    if (!fixed) {
      const box = container.getBoundingClientRect();
      originX = box.left + container.clientLeft - container.scrollLeft;
      originY = box.top + container.clientTop - container.scrollTop;
    }
    element.style.left = `${Math.round(left - originX)}px`;
    element.style.top = `${Math.round(top - originY)}px`;
    element.dataset.side = side;
    const radius = parseFloat(getComputedStyle(element).borderTopLeftRadius) || 12;
    const inset = Math.min(width / 2, Math.max(10, Math.min(radius, height / 2)));
    element.style.setProperty("--lg-popover-pointer-x", `${Math.max(inset, Math.min(width - inset, centre - left))}px`);
  }
  function schedule() {
    if (open && !frame)
      frame = requestAnimationFrame(() => {
        frame = 0;
        position();
      });
  }
  let openness;
  let bouncy;
  const springy = () => typeof options.spring === "function" ? options.spring() : Boolean(options.spring);
  function animateSpring(show2) {
    const bounce = springy();
    if (!openness || bouncy !== bounce) {
      const from = openness?.value ?? 0;
      openness?.stop();
      bouncy = bounce;
      openness = createSpring(
        from,
        (value) => {
          const shift = element.dataset.side === "below" ? -6 : 6;
          element.style.opacity = String(Math.max(0, Math.min(1, value)));
          element.style.transform = `translateY(${(shift * (1 - value)).toFixed(2)}px) scale(${(0.9 + 0.1 * value).toFixed(4)})`;
        },
        {
          response: bounce ? 0.34 : 0.26,
          dampingRatio: bounce ? 0.72 : 1,
          precision: 2e-3,
          onRest: (value) => {
            if (value < 0.5) return finishClosing();
            element.style.removeProperty("opacity");
            element.style.removeProperty("transform");
          }
        }
      );
    }
    element.hidden = false;
    element.style.pointerEvents = show2 ? "" : "none";
    if (show2) element.removeAttribute("inert");
    else element.setAttribute("inert", "");
    if (!openness.moving) openness.set(openness.value);
    openness.to(show2 ? 1 : 0);
  }
  function finishClosing() {
    openness?.stop();
    for (const property of ["opacity", "transform", "pointer-events"]) element.style.removeProperty(property);
    element.removeAttribute("inert");
    element.hidden = true;
  }
  function animate(show2) {
    if (reducedMotion2()) {
      finishClosing();
      openness = void 0;
      element.hidden = !show2;
      return;
    }
    animateSpring(show2);
  }
  function show({ focus = false } = {}) {
    if (signal.aborted) return;
    if (!open) {
      open = true;
      trigger.setAttribute("aria-expanded", "true");
      element.hidden = false;
      position();
      animate(true);
      options.onOpen?.();
    }
    if (focus) element.querySelector(focusable)?.focus({ preventScroll: true });
  }
  function hide({ restoreFocus, reason = "api" } = {}) {
    if (!open) return;
    const focusInside = element.contains(document.activeElement);
    open = false;
    trigger.setAttribute("aria-expanded", "false");
    animate(false);
    if (restoreFocus ?? focusInside) trigger.focus({ preventScroll: true });
    options.onClose?.(reason);
  }
  function toggle(opts) {
    if (open) hide({ reason: "trigger" });
    else show(opts);
  }
  if (options.bindTrigger !== false) {
    trigger.addEventListener("click", (event) => toggle({ focus: event.detail === 0 }), { signal });
  }
  let outsidePress;
  document.addEventListener(
    "pointerdown",
    (event) => {
      if (!open || !(event.target instanceof Node)) return;
      if (element.contains(event.target) || trigger.contains(event.target)) return;
      if (options.closeOnScroll || event.pointerType === "mouse") hide({ reason: "outside" });
      else outsidePress = { id: event.pointerId, x: event.clientX, y: event.clientY };
    },
    { capture: true, signal }
  );
  document.addEventListener(
    "pointermove",
    (event) => {
      if (outsidePress?.id === event.pointerId && Math.hypot(event.clientX - outsidePress.x, event.clientY - outsidePress.y) > 10)
        outsidePress = void 0;
    },
    { capture: true, passive: true, signal }
  );
  document.addEventListener(
    "pointercancel",
    () => {
      outsidePress = void 0;
    },
    { capture: true, signal }
  );
  document.addEventListener(
    "pointerup",
    (event) => {
      if (outsidePress?.id !== event.pointerId) return;
      outsidePress = void 0;
      if (open) hide({ reason: "outside" });
    },
    { capture: true, signal }
  );
  addEventListener(
    "scroll",
    (event) => {
      if (outsidePress) outsidePress = void 0;
      if (options.closeOnScroll && open && !(event.target instanceof Node && element.contains(event.target)))
        hide({ reason: "scroll" });
    },
    { passive: true, capture: true, signal }
  );
  document.addEventListener(
    "keydown",
    (event) => {
      if (!open || event.key !== "Escape") return;
      const inside = element.contains(document.activeElement) || trigger === document.activeElement;
      hide({ reason: "escape", restoreFocus: inside });
    },
    { signal }
  );
  element.addEventListener(
    "focusout",
    (event) => {
      const next = event.relatedTarget;
      if (open && next instanceof Node && !element.contains(next) && !trigger.contains(next))
        hide({ reason: "outside", restoreFocus: false });
    },
    { signal }
  );
  element.addEventListener(
    "click",
    (event) => {
      if (options.closeOnSelect === false || !(event.target instanceof Element)) return;
      const control = event.target.closest("button, a[href]");
      if (control && element.contains(control)) hide({ reason: "selection", restoreFocus: event.detail === 0 });
    },
    { signal }
  );
  addEventListener("resize", schedule, { passive: true, signal });
  addEventListener("scroll", schedule, { passive: true, capture: true, signal });
  const observer = new ResizeObserver(schedule);
  observer.observe(element);
  observer.observe(trigger);
  return {
    element,
    body,
    trigger,
    get open() {
      return open;
    },
    show,
    hide,
    toggle,
    position,
    setContent,
    destroy() {
      listeners.abort();
      observer.disconnect();
      cancelAnimationFrame(frame);
      openness?.stop();
      element.remove();
      for (const [name, value] of [
        ["aria-controls", original.controls],
        ["aria-expanded", original.expanded],
        ["aria-haspopup", original.popup]
      ]) {
        if (value === null) trigger.removeAttribute(name);
        else trigger.setAttribute(name, value);
      }
    }
  };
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
var REACH = 60;
var reflectedFrom = (depth) => depth + REACH - 12;
function rimShape(radius, kind) {
  if (kind === "clear") {
    const rim2 = Math.max(6, Math.min(48, radius * 0.95));
    return { rim: rim2, scale: Math.ceil(rim2 * 1.05), kind };
  }
  if (kind === "mirror") return { rim: radius, scale: Math.ceil(2 * reflectedFrom(radius)), kind };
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
      } else if (kind === "fold") {
        const edge = Math.min(1, Math.max(0, (length - radius + rim) / rim));
        outward = -(1 - Math.sqrt(1 - edge * edge)) * scale / 2;
      } else if (kind === "mirror") {
        outward = reflectedFrom(Math.max(0, radius - length));
      } else {
        outward = -rimBend((radius - length) / rim) * rim;
      }
      const unit = outward * 255 / scale / (length || 1);
      const px2 = nx * unit;
      const py = ny * unit;
      const clamp = (value) => Math.min(255, Math.max(0, value));
      put(x, y, clamp(128 + px2), clamp(128 + py));
      put(width - 1 - x, y, clamp(128 - px2), clamp(128 + py));
      put(x, mirrorY, clamp(128 + px2), clamp(128 - py));
      put(width - 1 - x, mirrorY, clamp(128 - px2), clamp(128 - py));
    }
  }
  return data;
}
var rimMaps = /* @__PURE__ */ new Map();
var RIM_MAP_CACHE_SIZE = 32;
var rimKey = (width, height, corner, kind) => `${width}x${height}r${corner}${kind}`;
function rimMap(width, height, corner, kind) {
  const key = rimKey(width, height, corner, kind);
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
function dispersed(scale, spread) {
  const bend = (amount, result) => svgElement("feDisplacementMap", {
    in: "SourceGraphic",
    in2: "rim",
    xChannelSelector: "R",
    yChannelSelector: "G",
    scale: amount,
    result
  });
  if (!spread) return [bend(scale, "bent")];
  const only = (channel, from, result) => svgElement("feColorMatrix", {
    in: from,
    type: "matrix",
    result,
    values: [0, 1, 2].map((row) => [0, 1, 2, 3, 4].map((column) => row === channel && column === row ? 1 : 0).join(" ")).concat("0 0 0 1 0").join(" ")
  });
  return [
    bend(scale * (1 - spread), "red"),
    only(0, "red", "r"),
    bend(scale, "green"),
    only(1, "green", "g"),
    bend(scale * (1 + spread), "blue"),
    only(2, "blue", "b"),
    svgElement("feBlend", { in: "r", in2: "g", mode: "screen", result: "rg" }),
    svgElement("feBlend", { in: "rg", in2: "b", mode: "screen" })
  ];
}
var DISPERSION = 0.06;
var DIFFUSION = "var(--_lg-diffuse, calc(5px + 3px * var(--_lg-busy, 0)))";
var CHECK_INTERVAL = 150;
var FRAME_BUDGET = 2;
var LIGHT_DISTANCES = [16, 46];
var LIGHTS = 5;
var budgetFrame = 0;
var budgetSpent = 0;
var RESIZE_SETTLE = 120;
var filterProperty = "--lg-nav-refraction-filter";
var blurProperty = "--lg-nav-blur";
var reflectionProperty = "--_lg-reflect";
function rendersBackdropSvgFilters() {
  const data = navigator.userAgentData;
  if (data?.brands?.some(({ brand }) => brand === "Chromium")) return true;
  return /Chrome\//.test(navigator.userAgent);
}
function refractionMode() {
  if (CSS.supports("backdrop-filter", "url(#lg-navbar-test)") && rendersBackdropSvgFilters()) return "backdrop";
  if (CSS.supports("filter", "url(#lg-navbar-test)")) return "copy";
  return void 0;
}
function ringPixels(width, height, corner) {
  const data = new Uint8ClampedArray(width * height * 4);
  const radius = Math.max(4, Math.min(corner, width / 2, height / 2));
  const { rim } = rimShape(radius, "fold");
  for (let y = 0; y < height; y++) {
    const ny = Math.max(0, Math.abs(y + 0.5 - height / 2) - (height / 2 - radius));
    for (let x = 0; x < width; x++) {
      const nx = Math.max(0, Math.abs(x + 0.5 - width / 2) - (width / 2 - radius));
      const inward = (radius - Math.hypot(nx, ny)) / rim;
      const shown = Math.min(1, Math.max(0, (0.75 - inward) / 0.4));
      data[(y * width + x) * 4 + 3] = Math.round(255 * shown * shown * (3 - 2 * shown));
    }
  }
  return data;
}
function mountRefraction(nav, mode, chosen, reducedQuality = false, { rimOnly = false, copyOf } = {}) {
  const sources = chosen ?? "[data-navbar-refract]";
  const assets = svgElement("svg", { "aria-hidden": "true", class: "lg-navbar__refraction-assets" });
  const layers = /* @__PURE__ */ new Map();
  const reduced = matchMedia("(prefers-reduced-transparency: reduce)");
  const listeners = new AbortController();
  let transparency;
  let bending = 1;
  let dispersion = 1;
  let pending = 0;
  function createLayer(target) {
    const id = `lg-navbar-refraction-${++filterSequence}`;
    const units = mode === "copy" ? "objectBoundingBox" : "userSpaceOnUse";
    const filter = svgElement("filter", {
      id,
      filterUnits: units,
      primitiveUnits: units,
      "color-interpolation-filters": "sRGB"
    });
    assets.append(filter);
    observer.observe(target);
    const layer = {
      filter,
      version: 0,
      width: 0,
      height: 0,
      radius: 0,
      clear: false,
      resizedAt: -Infinity,
      stretched: false,
      look: ""
    };
    if (mode === "backdrop" && !reducedQuality) {
      layer.mirror = filter.cloneNode();
      layer.mirror.id = `${id}-mirror`;
      assets.append(layer.mirror);
    }
    if (mode === "copy") {
      layer.copy = document.createElement("span");
      layer.copy.className = "lg-navbar__refraction-copy";
      layer.copy.setAttribute("aria-hidden", "true");
      layer.copy.style.visibility = "hidden";
      const lens = document.createElement("span");
      lens.className = "lg-navbar__refraction-lens";
      const frame = document.createElement("span");
      frame.className = "lg-navbar__refraction-frame";
      const frost = document.createElement("span");
      frost.className = "lg-navbar__refraction-frost";
      frame.append(frost);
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
      (element) => !nav.contains(element) && (chosen !== void 0 || element.getAttribute("data-navbar-refract") === "scroll" || pinnedToViewport(element))
    );
  }
  const lensOf = (copy) => copy.firstElementChild;
  const frameOf = (copy) => lensOf(copy).firstElementChild.firstElementChild;
  function pointLens(layer) {
    if (!layer.copy || !layer.version) return;
    const filter = layer.flipped && layer.twin ? layer.twin : layer.filter;
    lensOf(layer.copy).style.filter = `url(#${filter.id})`;
  }
  const clones = /* @__PURE__ */ new Map();
  function fillCopy(copy, keep = false) {
    const pairs = [];
    const known = new Map(keep ? clones.get(copy)?.pairs : void 0);
    for (const source of sourceElements()) {
      const kept = known.get(source);
      if (kept) {
        pairs.push([source, kept]);
        known.delete(source);
        continue;
      }
      if (copyOf) {
        const made = copyOf(source);
        made.inert = true;
        pairs.push([source, made]);
        continue;
      }
      const clone = source.cloneNode(true);
      clone.removeAttribute("id");
      for (const element of clone.querySelectorAll("[id]")) element.removeAttribute("id");
      clone.inert = true;
      if (!opaque(getComputedStyle(source).backgroundColor)) clone.style.backgroundColor = backgroundBehind(source);
      pairs.push([source, clone]);
    }
    if (keep) {
      for (const clone of known.values()) clone.remove();
      for (const [, clone] of pairs) if (clone.parentNode !== frameOf(copy)) frameOf(copy).append(clone);
    } else frameOf(copy).replaceChildren(...pairs.map(([, clone]) => clone));
    clones.set(copy, { pairs, placed: "" });
  }
  const onScreen = (box) => box.bottom > 0 && box.right > 0 && box.top < innerHeight && box.left < innerWidth;
  function align() {
    cancelAnimationFrame(aligning);
    aligning = 0;
    for (const [target, layer] of layers) {
      const copied = layer.copy && clones.get(layer.copy);
      if (!copied?.pairs.length) continue;
      const box = (copyOf && layer.copy ? layer.copy : target).getBoundingClientRect();
      if (!onScreen(box)) continue;
      const places = copied.pairs.map(([source]) => {
        const rect = source.getBoundingClientRect();
        const first = copyOf ? void 0 : source.firstElementChild?.getBoundingClientRect();
        return { rect, first, x: rect.left - box.left, y: rect.top - box.top };
      });
      const placed = places.map(
        ({ rect, first, x, y }) => [x, y, rect.width, rect.height, first ? first.left - rect.left : 0, first ? first.top - rect.top : 0].map((value) => value.toFixed(2)).join()
      ).join(";");
      if (placed === copied.placed) continue;
      copied.placed = placed;
      layer.flipped = !layer.flipped;
      pointLens(layer);
      copied.pairs.forEach(([, clone], index) => {
        const { rect, first, x, y } = places[index];
        const style = clone.style;
        style.setProperty("position", "absolute", "important");
        style.setProperty("inset", "auto", "important");
        style.setProperty("margin", "0", "important");
        style.setProperty("box-sizing", "border-box", "important");
        style.left = "0";
        style.top = "0";
        style.width = `${rect.width}px`;
        style.height = `${rect.height}px`;
        style.translate = `${x}px ${y}px`;
        const got = first && clone.firstElementChild?.getBoundingClientRect();
        if (!first || !got) return;
        const dx = first.left - got.left;
        const dy = first.top - got.top;
        if (dx || dy) style.translate = `${x + dx}px ${y + dy}px`;
      });
    }
  }
  let aligning = 0;
  function scheduleAlign() {
    if (!aligning) aligning = requestAnimationFrame(align);
  }
  function fitRegion(filter, start, width, height) {
    for (const [name, value] of Object.entries({ x: start, y: start, width, height }))
      filter.setAttribute(name, String(value));
  }
  function fitFilter({ filter, mirror }, width, height, radius) {
    if (mirror) {
      fitRegion(mirror, 0, width + 2 * REACH, height + 2 * REACH);
      mirror.querySelector("feImage")?.setAttribute("width", String(width));
      mirror.querySelector("feImage")?.setAttribute("height", String(height));
    }
    const pad = Math.ceil(radius * 1.7);
    fitRegion(filter, -pad, width + 2 * pad, height + 2 * pad);
    filter.firstElementChild?.setAttribute("width", String(width));
    filter.firstElementChild?.setAttribute("height", String(height));
  }
  function shape(layer, width, height, radius, clear) {
    const resized = width !== layer.width || height !== layer.height || radius !== layer.radius;
    if (!resized && clear === layer.clear && !layer.stretched) return;
    const kind = clear ? "clear" : layer.copy ? "fold" : "lens";
    const now = performance.now();
    const animating = layer.width > 0 && clear === layer.clear && now - layer.resizedAt < RESIZE_SETTLE;
    layer.resizedAt = now;
    if (animating && !rimMaps.has(rimKey(width, height, radius, kind))) {
      layer.stretched = true;
      if (!layer.copy) fitFilter(layer, width, height, radius);
      clearTimeout(settling);
      settling = setTimeout(schedule, RESIZE_SETTLE + 10);
      return;
    }
    const map = rimMap(width, height, radius, kind);
    if (!map) return;
    Object.assign(layer, { width, height, radius, clear, stretched: false });
    const { scale } = rimShape(radius, kind);
    if (layer.copy) {
      const ring = rimOnly && drawPixels(width, height, ringPixels(width, height, radius));
      if (ring) {
        const mask = `url(${ring}) 0 0 / 100% 100% no-repeat`;
        layer.copy.style.setProperty("-webkit-mask", mask);
        layer.copy.style.setProperty("mask", mask);
      }
      void buildCopyFilter(layer, map, width, height, scale * bending);
      return;
    }
    layer.filter.replaceChildren(
      svgElement("feImage", { href: map, x: 0, y: 0, preserveAspectRatio: "none", result: "rim" }),
      ...dispersed(scale * bending, clear || reducedQuality ? 0 : DISPERSION * dispersion)
    );
    const reflection = layer.mirror && rimMap(width, height, radius, "mirror");
    if (reflection) {
      layer.mirror?.replaceChildren(
        svgElement("feFlood", { "flood-color": "rgb(128 128 128)", result: "still" }),
        svgElement("feImage", { href: reflection, x: REACH, y: REACH, preserveAspectRatio: "none", result: "glass" }),
        svgElement("feComposite", { in: "glass", in2: "still", operator: "over", result: "rim" }),
        dispersed(rimShape(radius, "mirror").scale, 0)[0]
      );
    }
    fitFilter(layer, width, height, radius);
  }
  function paint() {
    pending = 0;
    const active = transparency === void 0 ? !reduced.matches : transparency > 0;
    const clear = transparency === 100;
    const sizes = [...layers].map(([target, layer]) => {
      const bends = active && !(layer.copy && !clones.get(layer.copy)?.pairs.length);
      const width = target.offsetWidth;
      const height = target.offsetHeight;
      const corner = bends ? parseFloat(getComputedStyle(target).borderTopLeftRadius) || Infinity : 0;
      return { target, layer, bends, width, height, radius: Math.round(Math.min(corner, width / 2, height / 2)) };
    });
    for (const { target, layer, bends, width, height, radius } of sizes) {
      if (!bends) {
        target.style.removeProperty(filterProperty);
        target.style.removeProperty(blurProperty);
        target.style.removeProperty(reflectionProperty);
        if (layer.copy) lensOf(layer.copy).style.removeProperty("filter");
        continue;
      }
      if (width < 8 || height < 8) continue;
      shape(layer, width, height, radius, clear);
      if (!layer.width) continue;
      if (!layer.copy) target.style.setProperty(filterProperty, `url(#${layer.filter.id})`);
      else pointLens(layer);
      if (layer.mirror)
        target.style.setProperty(
          reflectionProperty,
          `url(#${layer.mirror.id}) blur(10px) saturate(1.15) brightness(1.25)`
        );
      if (layer.copy && rimOnly) target.style.removeProperty(blurProperty);
      else target.style.setProperty(blurProperty, layer.copy ? "0px" : DIFFUSION);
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
  const GRID = 8;
  const thumbnails = /* @__PURE__ */ new Map();
  function thumbnail(url) {
    const known = thumbnails.get(url);
    if (known !== void 0) return known instanceof Promise ? void 0 : known;
    const image = new Image();
    if (new URL(url, location.href).origin !== location.origin) image.crossOrigin = "anonymous";
    image.src = url;
    thumbnails.set(
      url,
      image.decode().then(() => {
        const canvas = document.createElement("canvas");
        canvas.width = canvas.height = GRID;
        const context = canvas.getContext("2d", { willReadFrequently: true });
        if (!context) throw new Error("no canvas");
        context.drawImage(image, 0, 0, GRID, GRID);
        const pixels = context.getImageData(0, 0, GRID, GRID).data;
        let r = 0, g = 0, b = 0, weight = 0;
        for (let k = 0; k < pixels.length; k += 4) {
          const a = pixels[k + 3] / 255;
          r += pixels[k] * a;
          g += pixels[k + 1] * a;
          b += pixels[k + 2] * a;
          weight += a;
        }
        thumbnails.set(url, weight ? { pixels, mean: [r / weight, g / weight, b / weight] } : null);
        scheduleCheck();
      }).catch(() => {
        thumbnails.set(url, null);
      })
    );
    return void 0;
  }
  function imageOf(element) {
    if (element instanceof HTMLImageElement) return element.currentSrc || element.src || void 0;
    const match = /url\(["']?([^"')]+)["']?\)/.exec(getComputedStyle(element).backgroundImage);
    return match?.[1];
  }
  function* behind(box, seen) {
    let busy = false;
    let r = 0, g = 0, b = 0, hits = 0;
    for (const fy of [0.2, 0.5, 0.8]) {
      for (let i = 0; i < 7; i++) {
        const x = box.left + box.width * (i + 0.5) / 7;
        const y = box.top + box.height * fy;
        for (const element of document.elementsFromPoint(x, y)) {
          let content = seen.get(element);
          if (!content) {
            const own = !nav.contains(element) && element !== document.documentElement && element !== document.body && hasOwnContent(element);
            content = { own, url: own ? imageOf(element) : void 0 };
            seen.set(element, content);
          }
          if (!content.own) continue;
          busy = true;
          const color = content.url ? thumbnail(content.url)?.mean : void 0;
          if (color) {
            r += color[0];
            g += color[1];
            b += color[2];
            hits++;
          }
          break;
        }
        yield;
      }
    }
    return hits >= 5 ? { busy, color: [r / hits, g / hits, b / hits] } : { busy };
  }
  function colorAt(element, x, y) {
    const url = imageOf(element);
    if (url) {
      const image = thumbnail(url);
      if (!image) return void 0;
      const box = element.getBoundingClientRect();
      const cell = (at, size) => Math.min(GRID - 1, Math.max(0, Math.floor(at / size * GRID)));
      const k = (cell(y - box.top, box.height) * GRID + cell(x - box.left, box.width)) * 4;
      return [image.pixels[k], image.pixels[k + 1], image.pixels[k + 2]];
    }
    const style = getComputedStyle(element);
    const paint2 = style.backgroundImage === "none" ? style.backgroundColor : style.backgroundImage;
    const colors = [...paint2.matchAll(/rgba?\((\d+), (\d+), (\d+)(?:, ([\d.]+))?\)/g)].filter(
      ([, , , , a]) => a !== "0"
    );
    if (!colors.length) return void 0;
    const mean = (index) => colors.reduce((sum, match) => sum + Number(match[index]), 0) / colors.length;
    return [mean(1), mean(2), mean(3)];
  }
  function* around(box) {
    const lights = [];
    for (const edge of ["top", "bottom"]) {
      for (let i = 0; i < LIGHTS; i++) {
        const x = box.left + box.width * (i + 0.5) / LIGHTS;
        let light;
        for (const distance of LIGHT_DISTANCES) {
          const y = box[edge] + (edge === "top" ? -distance : distance);
          for (const element of document.elementsFromPoint(x, y)) {
            if (element === document.body || element === document.documentElement) break;
            light = nav.contains(element) ? void 0 : colorAt(element, x, y);
            if (light) break;
          }
          yield;
          if (light && Math.max(...light) > 24) break;
        }
        lights.push(
          light ? `rgb(${light.map(Math.round).join(" ")} / ${(Math.max(...light) / 255 * 0.6).toFixed(2)})` : "transparent"
        );
      }
    }
    return lights;
  }
  const mix = (color, toward, amount) => color.map((c) => Math.round(c + (toward - c) * amount)).join(" ");
  let checking = 0;
  let checkTimer;
  let checkedAt = -Infinity;
  let settling;
  let looking;
  function checkBehind(time) {
    checking = 0;
    if (time !== budgetFrame) {
      budgetFrame = time;
      budgetSpent = 0;
    }
    looking ??= look();
    while (budgetSpent < FRAME_BUDGET) {
      const start = performance.now();
      const { done } = looking.next();
      budgetSpent += performance.now() - start;
      if (!done) continue;
      looking = void 0;
      checkedAt = performance.now();
      return;
    }
    scheduleCheck();
  }
  function* look() {
    const seen = /* @__PURE__ */ new Map();
    const found = [];
    for (const [target, layer] of layers) {
      const box = target.getBoundingClientRect();
      if (box.width && box.height && onScreen(box)) {
        const lights = layer.mirror || reducedQuality ? [] : yield* around(box);
        found.push({ target, layer, lights, ...yield* behind(box, seen) });
      }
    }
    for (const { target, layer, busy, color, lights } of found) {
      const state = `${busy} ${color?.map(Math.round) ?? ""} ${lights}`;
      if (layers.get(target) !== layer || state === layer.look) continue;
      layer.look = state;
      const rim = target.querySelector(":scope > .lg-navbar__rim");
      lights.forEach((light, index) => rim?.style.setProperty(`--_lg-light-${index}`, light));
      target.classList.toggle("lg-navbar__glass--busy", busy);
      if (color) {
        target.style.setProperty("--lg-nav-rim", `rgb(${mix(color, 255, 0.45)} / .8)`);
        target.style.setProperty("--lg-nav-highlight", `rgb(${mix(color, 255, 0.7)} / .95)`);
        target.style.setProperty("--lg-nav-shadow", `rgb(${mix(color, 0, 0.35)} / .3)`);
      } else {
        for (const name of ["--lg-nav-rim", "--lg-nav-highlight", "--lg-nav-shadow"]) target.style.removeProperty(name);
      }
    }
  }
  function scheduleCheck() {
    if (!checking) checking = requestAnimationFrame(checkBehind);
  }
  function checkSoon() {
    if (checking || checkTimer !== void 0) return;
    const wait = checkedAt + CHECK_INTERVAL * (reducedQuality ? 2 : 1) - performance.now();
    if (wait <= 0) scheduleCheck();
    else
      checkTimer = setTimeout(() => {
        checkTimer = void 0;
        scheduleCheck();
      }, wait);
  }
  let stale = false;
  function schedule() {
    if (document.hidden) {
      stale = true;
      return;
    }
    if (!pending) pending = requestAnimationFrame(paint);
    scheduleAlign();
    checkSoon();
  }
  document.addEventListener(
    "visibilitychange",
    () => {
      if (document.hidden) {
        cancelAnimationFrame(pending);
        cancelAnimationFrame(aligning);
        cancelAnimationFrame(checking);
        clearTimeout(checkTimer);
        if (pending || aligning || checking || checkTimer !== void 0) stale = true;
        checkTimer = looking = void 0;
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
    const short = Math.min(width, height);
    const kx = short / width;
    const ky = short / height;
    for (const [name, value] of Object.entries({ x: 0, y: 0, width: 1, height: 1 }))
      layer.filter.setAttribute(name, String(value));
    layer.filter.replaceChildren(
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
    layer.filter.id = `${layer.filter.id.replace(/-v\d+$/, "")}-v${++layer.version}`;
    layer.twin?.remove();
    layer.twin = layer.filter.cloneNode(true);
    layer.twin.id = `${layer.filter.id}-b`;
    layer.filter.after(layer.twin);
    const apply = () => pointLens(layer);
    apply();
    align();
    layer.copy.style.removeProperty("visibility");
    setTimeout(apply, 60);
    setTimeout(apply, 250);
  }
  const observer = new ResizeObserver(schedule);
  reduced.addEventListener("change", schedule, { signal: listeners.signal });
  addEventListener("scroll", checkSoon, { capture: true, passive: true, signal: listeners.signal });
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
    layer.mirror?.remove();
    target.style.removeProperty(reflectionProperty);
    target.style.removeProperty(filterProperty);
    target.style.removeProperty(blurProperty);
    target.classList.remove("lg-navbar__glass--busy");
    for (const name of ["--lg-nav-rim", "--lg-nav-highlight", "--lg-nav-shadow"]) target.style.removeProperty(name);
    if (layer.copy) {
      clones.delete(layer.copy);
      layer.copy.remove();
    }
    layers.delete(target);
  }
  return {
    sync(targets) {
      for (const [target, layer] of layers) {
        if (!targets.includes(target)) removeLayer(target, layer);
      }
      for (const target of targets) {
        if (!layers.has(target)) layers.set(target, createLayer(target));
      }
      schedule();
    },
    /** Copy the source elements again, after their content changed. */
    refreshSources(keep = false) {
      for (const layer of layers.values()) if (layer.copy) fillCopy(layer.copy, keep);
      if (keep) align();
      schedule();
    },
    setTransparency(value) {
      transparency = value;
      schedule();
    },
    /** How far the rim bends and how much it splits colours, as shares of the usual amounts. */
    setBend(bend = 1, spread = 1) {
      if (bend === bending && spread === dispersion) return;
      bending = bend;
      dispersion = spread;
      for (const layer of layers.values()) layer.stretched = true;
      schedule();
    },
    destroy() {
      listeners.abort();
      observer.disconnect();
      cancelAnimationFrame(pending);
      cancelAnimationFrame(aligning);
      cancelAnimationFrame(checking);
      clearTimeout(checkTimer);
      clearTimeout(settling);
      for (const [target, layer] of layers) removeLayer(target, layer);
      assets.remove();
    }
  };
}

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
          rim.className = "lg-navbar__rim";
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

// src/update.ts
function defaultKey(element) {
  if (element.dataset.navbarKey !== void 0) return `key:${element.dataset.navbarKey}`;
  if (element.id) return `id:${element.id}`;
  const row = element.getAttribute("data-navbar-row");
  if (element.hasAttribute("data-navbar-section") && row) return `row:${row}`;
  const href = element.getAttribute("href");
  if (href !== null) return `href:${href}`;
  return void 0;
}
function findKeyedMatch(nodes, incoming, identify, authored) {
  const same = [...nodes].filter((node) => node.tagName === incoming.tagName);
  const identity = identify(incoming);
  return same.find((node) => node === incoming) ?? (identity === void 0 ? same.find((node) => identify(node) === void 0 && authored(node, incoming)) : same.find((node) => identify(node) === identity));
}

// src/view-transition.ts
function mountViewTransition(nav, name) {
  if (!name || name === "none" || name === "auto" || name === "match-element" || !CSS.supports("view-transition-name", name))
    return;
  const properties = ["view-transition-name", "view-transition-class"];
  const previous = properties.map(
    (property) => [nav.style.getPropertyValue(property), nav.style.getPropertyPriority(property)]
  );
  nav.style.setProperty("view-transition-name", name);
  nav.style.setProperty("view-transition-class", "lg-navbar-live");
  const styles = document.createElement("style");
  {
    const selector = CSS.escape(name);
    styles.textContent = `
      ::view-transition-group(${selector}) { animation: none; }
      ::view-transition-image-pair(${selector}) { isolation: auto; }
      ::view-transition-old(${selector}) { display: none; }
      ::view-transition-new(${selector}) { animation: none; mix-blend-mode: normal; opacity: 1; }
    `;
    document.head.append(styles);
  }
  return () => {
    styles.remove();
    properties.forEach((property, index) => nav.style.setProperty(property, ...previous[index]));
  };
}

// src/navbar.ts
var ITEM_SWIPE = { distance: 30, ratio: 1.5, duration: 0, delay: 0 };
var SWIPE_DIRECTIONS = ["up", "down", "left", "right"];
var axisOf = (direction) => direction === "left" || direction === "right" ? "x" : "y";
var HINT_ANGLE = { up: 0, right: 90, down: 180, left: -90 };
function mountLiquidGlassNavbar(nav, options) {
  const listeners = new AbortController();
  const { signal } = listeners;
  const disposer = createDisposer(signal);
  const authoredAttributes = /* @__PURE__ */ new WeakMap();
  for (const element of [nav, ...nav.querySelectorAll("*")]) {
    authoredAttributes.set(element, { class: element.hasAttribute("class"), style: element.hasAttribute("style") });
  }
  const lens = document.createElement("span");
  lens.className = "lg-navbar__lens";
  lens.setAttribute("aria-hidden", "true");
  nav.classList.add("lg-navbar");
  nav.prepend(lens);
  const removeTransition = mountViewTransition(nav, options.viewTransitionName);
  if (removeTransition) disposer.add(removeTransition);
  const mode = refractionMode();
  const reducedQuality = options.quality === "reduced" || options.quality !== "full" && isLowMemoryDevice();
  nav.classList.toggle("lg-navbar--reduced", reducedQuality);
  nav.classList.toggle("lg-navbar--own-blur", mode !== "backdrop");
  const refraction = mode && (mode !== "copy" || options.refractionSources !== false) ? mountRefraction(nav, mode, options.refractionSources || void 0, reducedQuality, {
    rimOnly: options.refractionArea === "rim",
    copyOf: options.refractionCopy
  }) : void 0;
  const rims = createRims();
  const tint = createBackdropTint(nav, disposer, refraction);
  const badges = createBadges(() => motionOn("badges"));
  let placement = options.position;
  let reorderMode = false;
  let heldCompact;
  let gesture;
  let suppressClick = false;
  let itemSwipeEnded = -Infinity;
  let layout = options.layout ?? "row";
  let maxRows = options.maxRows;
  let overflow = overflowSettings(options.overflow);
  let compact = false;
  const generatedLabels = /* @__PURE__ */ new Set();
  const popovers = /* @__PURE__ */ new Map();
  const enabled = options.enabled ?? (() => true);
  const vertical = () => placement === "left" || placement === "right";
  const inContext = (element) => !contextActions.state?.replace || Boolean(element.closest(`[${CONTEXT}]`));
  const sections = () => [nav, ...nav.querySelectorAll(sectionSelector)].filter(
    (section) => section === nav || inContext(section)
  );
  const items = () => [...sections().flatMap(buttonsIn), ...allMore().flatMap((entry) => buttonsIn(entry.host))].filter(inContext);
  const tabs = () => items().filter((button) => isAvailable(button) && !isAction(button));
  let lensSize = 0;
  const reducedMotion3 = matchMedia("(prefers-reduced-motion: reduce)");
  const spring = createSpring(
    0,
    (offset) => {
      lens.style.translate = vertical() ? `0 ${offset}px` : `${offset}px 0`;
      if (ink) paintInk();
      followSpeed(offset);
    },
    // Barely underdamped: a visible swing past the item reads as the lens being off-centre, above all when scrolling
    // keeps retargeting it.
    { response: 0.38, dampingRatio: 0.92, onRest: settleInk }
  );
  let stretchLimit = 0.12;
  let lastLens;
  let stretchIdle = 0;
  const stretch = createSpring(
    0,
    (amount) => {
      if (Math.abs(amount) < 1e-3) {
        lens.style.removeProperty("transform");
        return;
      }
      const along = 1 + amount;
      const across = 1 - amount * 0.5;
      lens.style.transform = vertical() ? `scale(${across}, ${along})` : `scale(${along}, ${across})`;
    },
    { response: 0.3, dampingRatio: 0.7, precision: 1e-3 }
  );
  disposer.add(() => {
    clearTimeout(stretchIdle);
    stretch.set(0);
  });
  function followSpeed(offset) {
    if (!stretchLimit || reducedMotion3.matches || lens.hidden) return;
    const now = performance.now();
    if (lastLens && now - lastLens.time < 8) return;
    if (lastLens) {
      const speed = Math.abs(offset - lastLens.offset) / ((now - lastLens.time) / 1e3);
      const goal = Math.min(stretchLimit, speed / 1500 * stretchLimit);
      stretch.set(stretch.value + (goal - stretch.value) * 0.4);
    }
    const gap = lastLens ? now - lastLens.time : 0;
    lastLens = { offset, time: now };
    clearTimeout(stretchIdle);
    stretchIdle = window.setTimeout(
      () => {
        lastLens = void 0;
        stretch.to(0);
      },
      Math.max(80, gap * 1.5)
    );
  }
  const zoomStyle = () => {
    const x = zoomX.value, y = zoomY.value;
    if (Math.abs(x - 1) < 1e-3 && Math.abs(y - 1) < 1e-3) lens.style.removeProperty("scale");
    else lens.style.scale = `${x.toFixed(4)} ${y.toFixed(4)}`;
  };
  const zoomX = createSpring(1, zoomStyle, { response: 0.32, dampingRatio: 0.72, precision: 1e-3 });
  const zoomY = createSpring(1, zoomStyle, { response: 0.32, dampingRatio: 0.72, precision: 1e-3 });
  const zoomFrom = (property, fallback) => {
    const parts = getComputedStyle(lens).getPropertyValue(property).trim().split(/\s+/).map(Number);
    if (!parts.length || parts.some((part) => !Number.isFinite(part) || part <= 0)) return fallback;
    return [parts[0], parts[1] ?? parts[0]];
  };
  let zoomState = "";
  const syncZoom = () => {
    const state = nav.classList.contains("lg-navbar--dragging") ? "drag" : nav.classList.contains("lg-navbar--pressed") ? "press" : "rest";
    if (state === zoomState) return;
    zoomState = state;
    const [x, y] = state === "drag" ? zoomFrom("--lg-nav-lens-drag-scale", [1.22, 1.38]) : state === "press" ? zoomFrom("--lg-nav-lens-press-scale", [1.08, 1.05]) : [1, 1];
    if (reducedMotion3.matches) {
      zoomX.set(1);
      zoomY.set(1);
      return;
    }
    zoomX.to(x);
    zoomY.to(y);
  };
  const zoomWatch = new MutationObserver(syncZoom);
  zoomWatch.observe(nav, { attributes: true, attributeFilter: ["class"] });
  disposer.add(() => {
    zoomWatch.disconnect();
    zoomX.set(1);
    zoomY.set(1);
    lens.style.removeProperty("scale");
  });
  let crossReference;
  let crossOffset = 0;
  const navTop = () => nav.getBoundingClientRect().top + nav.clientTop;
  const crossOrigin = () => crossOffset + (crossReference === void 0 ? 0 : navTop() - crossReference);
  const drawCross = (offset) => {
    lens.style.top = `${offset - crossOrigin()}px`;
  };
  const crossSpring = createSpring(
    0,
    (offset) => {
      drawCross(offset);
      if (ink && !spring.moving) paintInk();
    },
    { response: 0.38, dampingRatio: 0.9, onRest: settleInk }
  );
  function settleInk() {
    if (!gesture?.dragging && !spring.moving && !crossSpring.moving) clearInk();
  }
  let ink;
  const hiddenClip = "inset(0 100% 0 0)";
  const colourOf = (element) => element ? getComputedStyle(element).color : "";
  const coloursOf = (item) => ({
    label: colourOf(item?.querySelector("[data-navbar-label]")),
    icon: colourOf(item?.querySelector("[data-navbar-icon]"))
  });
  const plainTab = (item) => item.getAttribute("aria-current") !== "page" && !item.classList.contains("lg-navbar__preview");
  function inkable() {
    return items().filter((item) => isAvailable(item) && !inMoreMenu(item));
  }
  function placeOf(item, element) {
    if (!element.getClientRects().length) return void 0;
    const saved = [element.style.translate, element.style.scale, item.style.scale];
    element.style.translate = "none";
    element.style.scale = "none";
    item.style.scale = "none";
    const box = element.getBoundingClientRect();
    const outer = item.getBoundingClientRect();
    [element.style.translate, element.style.scale, item.style.scale] = saved;
    for (const node of [element, item]) if (!node.getAttribute("style")) node.removeAttribute("style");
    const k = item.offsetWidth && Math.abs(outer.width - item.offsetWidth) > 1 ? outer.width / item.offsetWidth : 1;
    return {
      left: (box.left - outer.left) / k - item.clientLeft,
      top: (box.top - outer.top) / k - item.clientTop,
      width: box.width / k,
      height: box.height / k
    };
  }
  function inkTabs(tabsToPaint, accent, unselected, haveReference) {
    const found = tabsToPaint.map((item) => {
      const label = item === collapseToggle ? void 0 : item.querySelector("[data-navbar-label]") ?? void 0;
      const icon = item.querySelector("[data-navbar-icon]") ?? void 0;
      return { item, label, icon, labelPlace: label && placeOf(item, label), iconPlace: icon && placeOf(item, icon) };
    });
    const part = (item, element, place, colour) => {
      if (!element) return void 0;
      let copy;
      if (place) {
        copy = element.cloneNode(true);
        copy.removeAttribute("id");
        copy.querySelectorAll("[id]").forEach((child) => child.removeAttribute("id"));
        copy.setAttribute("aria-hidden", "true");
        copy.classList.add("lg-navbar__ink");
        copy.style.left = `${place.left}px`;
        copy.style.top = `${place.top}px`;
        copy.style.width = `${place.width}px`;
        copy.style.height = `${place.height}px`;
        copy.style.color = colour;
        copy.style.clipPath = hiddenClip;
        item.append(copy);
      }
      return { element, copy, painted: "" };
    };
    return found.map(
      ({ item, label, icon, labelPlace, iconPlace }) => ({
        item,
        label: part(item, label, labelPlace, accent.label),
        icon: part(item, icon, iconPlace, accent.icon),
        base: haveReference && !plainTab(item) ? unselected : coloursOf(item)
      })
    );
  }
  function startInk() {
    if (ink || lens.hidden) return;
    const tabsToPaint = inkable();
    const reference = tabsToPaint.find(plainTab);
    const unselected = coloursOf(reference);
    let accent = unselected;
    if (reference) {
      const hadClass = reference.hasAttribute("class");
      reference.classList.add("lg-navbar__preview");
      accent = coloursOf(reference);
      reference.classList.remove("lg-navbar__preview");
      if (!hadClass) reference.removeAttribute("class");
    }
    ink = { tabs: inkTabs(tabsToPaint, accent, unselected, Boolean(reference)), accent, unselected };
    nav.classList.add("lg-navbar--inking");
  }
  function coverage(lensBox, box, alongY) {
    const crossOverlap = alongY ? Math.min(lensBox.right, box.right) - Math.max(lensBox.left, box.left) : Math.min(lensBox.bottom, box.bottom) - Math.max(lensBox.top, box.top);
    if (crossOverlap <= 0) return void 0;
    const start = alongY ? box.top : box.left;
    const size = alongY ? box.height : box.width;
    if (!size) return void 0;
    const from = ((alongY ? lensBox.top : lensBox.left) - start) / size;
    const to = ((alongY ? lensBox.bottom : lensBox.right) - start) / size;
    const a = Math.max(0, Math.min(1, from));
    const b = Math.max(0, Math.min(1, to));
    return b > a ? [a, b] : void 0;
  }
  function paintInk() {
    if (!ink) return;
    if (lens.hidden || nav.classList.contains("lg-navbar--lens-away")) {
      for (const tab of ink.tabs) paintTab(tab, void 0, void 0);
      return;
    }
    const lensBox = lens.getBoundingClientRect();
    const alongY = vertical();
    const boxes = ink.tabs.map((tab) => ({
      label: tab.label?.element.getBoundingClientRect(),
      icon: tab.icon?.element.getBoundingClientRect()
    }));
    ink.tabs.forEach((tab, index) => {
      const box = boxes[index];
      paintTab(tab, box.label && coverage(lensBox, box.label, alongY), box.icon && coverage(lensBox, box.icon, alongY));
    });
  }
  function paintTab(tab, label, icon) {
    paintPart(tab.label, tab.base.label, label);
    paintPart(tab.icon, tab.base.icon, icon);
  }
  function paintPart(part, base, covered) {
    if (!part) return;
    if (part.element.style.color !== base) part.element.style.setProperty("color", base);
    if (!part.copy) return;
    const [a, b] = covered ?? [0, 0];
    const percent = (value) => `${(value * 100).toFixed(2)}%`;
    const clip = b <= a ? hiddenClip : vertical() ? `inset(${percent(a)} 0 ${percent(1 - b)} 0)` : `inset(0 ${percent(1 - b)} 0 ${percent(a)})`;
    if (clip === part.painted) return;
    part.painted = clip;
    part.copy.style.clipPath = clip;
  }
  function unstyle(element, ...properties) {
    if (!(element instanceof HTMLElement || element instanceof SVGElement)) return;
    for (const property of properties) element.style.removeProperty(property);
    if (element.getAttribute("style") === "") element.removeAttribute("style");
  }
  function reink() {
    if (!ink) return;
    const wanted = inkable();
    const kept = ink.tabs.filter((tab) => wanted.includes(tab.item));
    for (const tab of ink.tabs) if (!kept.includes(tab)) dropTab(tab);
    const added = wanted.filter((item) => !kept.some((tab) => tab.item === item));
    ink.tabs = [...kept, ...inkTabs(added, ink.accent, ink.unselected, true)];
    paintInk();
  }
  function dropTab(tab) {
    for (const part of [tab.label, tab.icon]) {
      if (!part) continue;
      unstyle(part.element, "color");
      part.copy?.remove();
    }
  }
  function clearInk() {
    if (!ink) return;
    for (const tab of ink.tabs) dropTab(tab);
    ink = void 0;
    nav.classList.remove("lg-navbar--inking");
  }
  let releaseVelocity;
  let samples = [];
  function boxOf(button) {
    const outer = nav.getBoundingClientRect();
    const inner = button.getBoundingClientRect();
    const glide2 = glides.get(button);
    const progress = glide2?.spring.value ?? 0;
    return {
      left: inner.left - outer.left - nav.clientLeft + nav.scrollLeft - (glide2?.dx ?? 0) * progress,
      top: inner.top - outer.top - nav.clientTop + nav.scrollTop - (glide2?.dy ?? 0) * progress,
      width: inner.width,
      height: inner.height
    };
  }
  function measure(button) {
    const box = boxOf(button);
    return vertical() ? { start: box.top, size: box.height } : { start: box.left, size: box.width };
  }
  function placeLens(button, size, animateRow = false) {
    const box = boxOf(button);
    const width = vertical() ? box.width : size ?? box.width;
    const height = vertical() ? size ?? box.height : box.height;
    lens.style.width = `${width}px`;
    lens.style.height = `${height}px`;
    lens.style.left = vertical() ? `${box.left}px` : "0";
    const lensTop = (vertical() ? 0 : box.top) + crossOrigin();
    if (animateRow && !lens.hidden) {
      if (Math.abs(crossSpring.target - lensTop) > 0.05) crossSpring.to(lensTop);
      drawCross(crossSpring.value);
    } else crossSpring.set(lensTop);
    lensSize = vertical() ? height : width;
    lens.hidden = false;
  }
  function labelItems() {
    for (const button of items()) {
      if (button.hasAttribute("aria-label") || button.hasAttribute("aria-labelledby")) continue;
      const label = button.querySelector("[data-navbar-label]")?.textContent?.trim();
      if (!label) continue;
      button.setAttribute("aria-label", label);
      generatedLabels.add(button);
    }
  }
  const moreByRow = /* @__PURE__ */ new Map();
  const allMore = () => [...moreByRow.values()];
  const moreFor = (button) => button && allMore().find((entry) => entry.button === button || entry.host.contains(button));
  const inMoreMenu = (button) => Boolean(moreFor(button)?.host.matches(".lg-navbar__overflow--menu") && moreFor(button)?.host.contains(button));
  const isMore = (button) => moreFor(button)?.button === button;
  const openMore = () => allMore().find((entry) => entry.popover.open);
  const hideMore = () => allMore().forEach((entry) => entry.popover.hide());
  const rowOfItem = (button) => {
    const home = homeOf(button);
    return rowOf(home === nav ? button : home) ?? 1;
  };
  const homeOf = (button) => homes.get(button) ?? button.parentElement ?? nav;
  const homes = /* @__PURE__ */ new Map();
  const anchors = /* @__PURE__ */ new Map();
  const parkedItems = /* @__PURE__ */ new Map();
  const widths = /* @__PURE__ */ new WeakMap();
  let lastOverflow = [];
  function ensureMore(row) {
    const existing = moreByRow.get(row);
    if (existing) return existing;
    const settings = overflow ?? {};
    const style = settings.style ?? "menu";
    const button = document.createElement("button");
    button.type = "button";
    button.className = "lg-navbar__more";
    button.hidden = true;
    for (const name of ["data-navbar-action", "data-navbar-generated"]) button.setAttribute(name, "");
    button.setAttribute("data-navbar-overflow", "never");
    const dots = settings.trigger === "dots";
    const icon = settings.icon ? settings.icon.cloneNode(true) : svgIcon(dots ? VERTICAL_ELLIPSIS : ELLIPSIS);
    if (dots || settings.moreLabel === false) {
      button.setAttribute("data-navbar-hide-label", "");
      button.setAttribute("aria-label", settings.label ?? "More");
    }
    icon.setAttribute("data-navbar-icon", "");
    icon.setAttribute("aria-hidden", "true");
    const label = document.createElement("span");
    label.setAttribute("data-navbar-label", "");
    label.textContent = settings.label ?? "More";
    const dot = document.createElement("span");
    dot.className = "lg-navbar__badge";
    dot.dataset.kind = "dot";
    dot.setAttribute("aria-hidden", "true");
    dot.hidden = true;
    button.append(icon, label, dot);
    const host = document.createElement("div");
    host.className = `lg-navbar__overflow lg-navbar__overflow--${style}`;
    if (style === "expand") host.classList.add(`lg-navbar__overflow--${settings.surface ?? "shared"}`);
    const popover = createAnchoredPopover(button, host, {
      container: nav,
      label: settings.label ?? "More",
      className: `lg-navbar__popover lg-navbar__popover--${style}`,
      bindTrigger: false,
      // The navbar delegates activation to real menu items. Let it select before the menu becomes inert.
      closeOnSelect: false,
      // Clear the pill around More rather than More itself.
      anchor: () => button.parentElement,
      gap: style === "expand" ? 12 : 10,
      ...settings.boundary ? { boundary: settings.boundary } : {},
      spring: () => motionOn("popovers"),
      // Read each time, so setOverflow changes it without rebuilding More.
      get closeOnScroll() {
        return overflow?.closeOnScroll ?? false;
      },
      onOpen: () => sync(),
      onClose: () => sync()
    });
    const entry = { button, dot, host, popover };
    moreByRow.set(row, entry);
    return entry;
  }
  function removeMore(row) {
    for (const [key, entry] of moreByRow) {
      if (row !== void 0 && row !== key) continue;
      for (const item of buttonsIn(entry.host)) restore(item);
      moreByRow.delete(key);
      entry.popover.destroy();
      releaseCollapseUnit(entry.button);
      entry.button.remove();
    }
  }
  function flowItems() {
    const read = (home) => {
      const local = new Set(buttonsIn(home).filter((button) => !isMore(button) && inContext(button)));
      return [...home.childNodes].flatMap((node) => {
        const away = parkedItems.get(node);
        if (away && inContext(away)) return [away];
        if (local.has(node)) return [node];
        return home === nav && node instanceof HTMLElement && node.hasAttribute("data-navbar-section") ? read(node) : [];
      });
    };
    return read(nav);
  }
  function restore(button) {
    const anchor = anchors.get(button);
    if (anchor?.parentNode) anchor.replaceWith(button);
    else (homes.get(button) ?? nav).append(button);
    if (anchor) parkedItems.delete(anchor);
    anchors.delete(button);
    homes.delete(button);
  }
  function restoreAll() {
    for (const entry of allMore()) for (const button of buttonsIn(entry.host)) restore(button);
  }
  function naturalWidth(button) {
    const style = getComputedStyle(button);
    const collapseScale = button.closest(".lg-navbar__collapse-unit") ? 0.25 + 0.75 * Math.min(1, Math.max(0, collapseSpring.value)) : 1;
    let content = 0;
    for (const child of button.children) {
      if (child.matches(".lg-navbar__badge, .lg-navbar__sr, .lg-navbar__ink")) continue;
      const width2 = child.getBoundingClientRect().width / collapseScale;
      content = Math.max(content, width2, child instanceof HTMLElement ? child.scrollWidth : 0);
    }
    const width = content + px(style.paddingLeft) + px(style.paddingRight) + px(style.borderLeftWidth) + px(style.borderRightWidth);
    return Math.ceil(Math.max(px(style.minWidth), width) * 100) / 100;
  }
  const widthKey = (button) => [
    nav.classList.contains("lg-navbar--no-labels"),
    button.hasAttribute("data-navbar-hide-icon"),
    button.hasAttribute("data-navbar-hide-label"),
    button.hidden,
    button.querySelector("[data-navbar-label]")?.textContent
  ].join("|");
  function widthOf(button) {
    if (!isAvailableForLayout(button)) return 0;
    const cached = widths.get(button);
    const known = cached && cached.key === widthKey(button) ? cached.width : void 0;
    if (button.parentElement && !moreFor(button)?.host.contains(button)) {
      if (compact) return known ?? naturalWidth(button);
      const width = naturalWidth(button);
      widths.set(button, { key: widthKey(button), width });
      return width;
    }
    return known;
  }
  function isAvailableForLayout(button) {
    if (button.hidden || !homes.has(button) && button.closest("[hidden]")) return false;
    const home = homes.get(button);
    if (home?.hidden) return false;
    if (button.hasAttribute("data-navbar-hide-icon") && button.hasAttribute("data-navbar-hide-label")) return false;
    return moreFor(button)?.host.contains(button) || button.getClientRects().length > 0;
  }
  function availableWidth() {
    if (placement === "top" || placement === "bottom") {
      const style2 = getComputedStyle(nav);
      const offset = px(style2.getPropertyValue("--lg-nav-offset")) || 12;
      return containingBlock(style2.position).clientWidth - 2 * offset;
    }
    const parent = nav.parentElement;
    if (!parent) return Infinity;
    const style = getComputedStyle(parent);
    return parent.clientWidth - px(style.paddingLeft) - px(style.paddingRight);
  }
  function containingBlock(position) {
    if (position !== "fixed") return nav.offsetParent ?? document.documentElement;
    for (let node = nav.parentElement; node && node !== document.body; node = node.parentElement) {
      const style = getComputedStyle(node);
      if (style.transform !== "none" || style.filter !== "none" || style.backdropFilter !== "none" || /paint|layout|strict|content/.test(style.contain) || style.containerType !== "normal")
        return node;
    }
    return document.documentElement;
  }
  const horizontalSpace = (element) => {
    const style = getComputedStyle(element);
    return {
      pad: px(style.paddingLeft) + px(style.paddingRight) + px(style.borderLeftWidth) + px(style.borderRightWidth),
      gap: px(style.columnGap)
    };
  };
  function breakLines(units, room, gap, pad, single, authoredRows = false) {
    if (single) return units.length ? [units] : [];
    const lines = [];
    let line = [];
    let used = pad;
    let row = units[0]?.row;
    for (const unit of units) {
      const add = (line.length ? gap : 0) + unit.width;
      const manualBreak = line.length > 0 && unit.row !== void 0 && unit.row !== row;
      if (line.length && (manualBreak || !authoredRows && used + add > room + 0.5)) {
        lines.push(line);
        line = [];
        used = pad;
      }
      if (unit.row !== void 0) row = unit.row;
      used += (line.length ? gap : 0) + unit.width;
      line.push(unit);
    }
    if (line.length) lines.push(line);
    return lines;
  }
  const lineWidth = (line, gap, pad) => pad + line.reduce((sum, unit) => sum + unit.width, 0) + gap * Math.max(0, line.length - 1);
  const multiRowActive = () => !vertical() && layout !== "row";
  const scrollOverflow = () => overflow?.style === "scroll" && !multiRowActive();
  const overflowActive = () => !vertical() && overflow !== void 0 && overflow.style !== "scroll";
  const sectioned = () => sections().length > 1;
  let orderedUnits = /* @__PURE__ */ new Set();
  const breaks = [];
  const surfaces = [];
  function clearRows() {
    for (const unit of orderedUnits) unit.style.removeProperty("order");
    orderedUnits = /* @__PURE__ */ new Set();
    breaks.splice(0).forEach((node) => node.remove());
    for (const surface of surfaces.filter((node) => node.parentElement === nav)) {
      surface.remove();
      surfaces.splice(surfaces.indexOf(surface), 1);
    }
    nav.style.removeProperty("--_lg-rows-width");
    nav.style.removeProperty("--_lg-equal-width");
  }
  const equalSections = /* @__PURE__ */ new Set();
  function clearSectionWidths() {
    for (const section of equalSections) section.style.removeProperty("--_lg-section-equal-width");
    equalSections.clear();
  }
  function layoutPass() {
    nav.classList.toggle("lg-navbar--scroll-overflow", scrollOverflow());
    if (contextActions.state) return;
    const multi = multiRowActive();
    const authoredRows = multi && layout === "rows" && collapseElements().some((element) => rowOf(element) !== void 0);
    const isSectioned = sectioned();
    const split = authoredRows && !isSectioned;
    const usesOverflow = overflowActive();
    const lockRows = usesOverflow && authoredRows;
    const perRow = usesOverflow && multi && layout === "rows" && overflow?.perRow === true;
    nav.classList.toggle("lg-navbar--multirow", multi);
    nav.classList.toggle("lg-navbar--wrap", multi && layout === "wrap");
    nav.classList.toggle("lg-navbar--split", split);
    placeCollapseToggle();
    clearSectionWidths();
    const hiddenUnits = [...collapseUnits.keys()].filter(
      (unit) => unit.classList.contains("lg-navbar__collapse-hidden")
    );
    hiddenUnits.forEach((unit) => unit.classList.remove("lg-navbar__collapse-hidden"));
    let flow = flowItems();
    let measured = flow.map(widthOf);
    if (measured.some((width) => width === void 0)) {
      restoreAll();
      flow = flowItems();
      measured = flow.map(widthOf);
    }
    let widthsForLayout = measured.map((width) => width ?? 0);
    const equal = nav.classList.contains("lg-navbar--equal") || equalWidth;
    const widest = equal ? Math.max(0, ...widthsForLayout) : 0;
    if (equal && multi) {
      widthsForLayout = widthsForLayout.map((width) => width ? widest : 0);
      nav.style.setProperty("--_lg-equal-width", `${widest}px`);
    } else nav.style.removeProperty("--_lg-equal-width");
    const widthFor = new Map(flow.map((button, index) => [button, widthsForLayout[index] ?? 0]));
    const active = flow.filter((button) => (widthFor.get(button) ?? 0) > 0);
    const rowKeys = perRow ? [...new Set(active.map(rowOfItem))].sort((a, b) => a - b) : usesOverflow ? [0] : [];
    for (const row of moreByRow.keys()) if (!rowKeys.includes(row)) removeMore(row);
    const room = availableWidth();
    const space = horizontalSpace(nav);
    const rowLimit = usesOverflow ? maxRows ?? (multi ? Infinity : 1) : Infinity;
    function onRow(button) {
      return authoredRows ? rowOfItem(button) : multi ? rowOf(homeOf(button) === nav ? button : homeOf(button)) : void 0;
    }
    function unitsFor(visible, entry, moreHome, triggerWidth = 0, row = 0) {
      const units = [];
      const byHome = /* @__PURE__ */ new Map();
      for (const button of visible) {
        const home = homeOf(button);
        const width = widthFor.get(button) ?? 0;
        if (home === nav) units.push({ element: button, width, row: onRow(button) });
        else {
          const widths2 = byHome.get(home) ?? [];
          widths2.push(width);
          byHome.set(home, widths2);
        }
      }
      const last = visible.at(-1);
      const triggerRow = perRow ? row : collapseToggle ? mainRow() : last && onRow(last);
      if (entry && moreHome === nav) units.push({ element: entry.button, width: triggerWidth, row: triggerRow });
      else if (entry && moreHome) byHome.set(moreHome, [...byHome.get(moreHome) ?? [], triggerWidth]);
      const adjustable = /* @__PURE__ */ new Map();
      for (const section of sections().slice(1)) {
        const members = byHome.get(section);
        if (!members?.length) continue;
        const sectionSpace = horizontalSpace(section);
        const overhead = sectionSpace.pad + sectionSpace.gap * (members.length - 1);
        const equalSection = section.hasAttribute("data-navbar-equal") && !vertical();
        const natural = equalSection ? Math.max(...members) : 0;
        if (equalSection) adjustable.set(section, { count: members.length, overhead, natural });
        units.push({
          element: section,
          width: overhead + (equalSection ? natural * members.length : members.reduce((sum, width) => sum + width, 0)),
          row: authoredRows ? rowOf(section) ?? 1 : multi ? rowOf(section) : void 0
        });
      }
      const rows = /* @__PURE__ */ new Map();
      for (const unit of units) {
        const row2 = unit.row ?? 1;
        rows.set(row2, [...rows.get(row2) ?? [], unit]);
      }
      for (const line of rows.values()) {
        const padded = space.pad + space.gap * Math.max(0, line.length - 1);
        let fixed = padded;
        let flexible = 0;
        for (const unit of line) {
          const section = adjustable.get(unit.element);
          if (!section) fixed += unit.width;
          else {
            fixed += section.overhead;
            flexible += section.natural * section.count;
          }
        }
        const ratio = flexible ? Math.min(1, Math.max(0, (room - fixed) / flexible)) : 1;
        for (const unit of line) {
          const section = adjustable.get(unit.element);
          if (!section) continue;
          const width = Math.max(1, section.natural * ratio);
          unit.width = section.overhead + section.count * width;
          unit.equalItemWidth = width;
        }
      }
      return units.sort((a, b) => (a.row ?? 1) - (b.row ?? 1));
    }
    const fits2 = (units) => {
      const lines = breakLines(units, room, space.gap, space.pad, !multi, lockRows);
      return lines.length <= rowLimit && lines.every((line) => lineWidth(line, space.gap, space.pad) <= room + 0.5);
    };
    const plans = [];
    const arranged = [];
    if (!usesOverflow) arranged.push(...unitsFor(active));
    for (const row of rowKeys) {
      const entry = ensureMore(row);
      const members = perRow ? active.filter((button) => rowOfItem(button) === row) : active;
      const home = members.at(-1) ? homeOf(members.at(-1)) : nav;
      if (entry.button.parentElement !== home && !entry.button.parentElement?.isConnected) home.append(entry.button);
      if (perRow && home === nav) entry.button.dataset.navbarRow = String(row);
      else delete entry.button.dataset.navbarRow;
      const moreWidth = Math.max(measureMore(entry), widest);
      const movable = members.filter((button) => button.getAttribute("data-navbar-overflow") !== "never");
      const candidates2 = collapseOptions && authoredRows && !perRow ? [...movable].sort((a, b) => Number(collapsibleItem(a)) - Number(collapsibleItem(b))) : movable;
      const limit = resolveVisibleLimit2(
        perRow ? overflow?.rowLimits?.[row] ?? overflow?.maxVisible : overflow?.maxVisible
      );
      const counts = /* @__PURE__ */ new Map();
      const kept = new Set(
        candidates2.filter((button) => {
          const section = homeOf(button);
          const count = counts.get(section) ?? 0;
          if (count >= sectionLimit(section)) return false;
          counts.set(section, count + 1);
          return true;
        }).slice(0, limit)
      );
      const fixed = new Set(members.filter((button) => !movable.includes(button)));
      const visible = () => members.filter((button) => fixed.has(button) || kept.has(button));
      const collapseHome = collapseToggle?.parentElement ?? void 0;
      const host = !perRow && collapseHome ? collapseHome : home;
      let units;
      let needsMore;
      while (true) {
        needsMore = kept.size < movable.length;
        units = unitsFor(visible(), needsMore ? entry : void 0, host, moreWidth, row);
        if (fits2(units)) break;
        if (!needsMore && kept.size) {
          const withTrigger = unitsFor(visible(), entry, host, moreWidth, row);
          units = withTrigger;
        }
        const overfull = breakLines(units, room, space.gap, space.pad, !multi, lockRows).find(
          (line) => lineWidth(line, space.gap, space.pad) > room + 0.5
        );
        const offendingRow = overfull?.[0]?.row;
        const remove = candidates2.findLast(
          (button) => kept.has(button) && (offendingRow === void 0 || onRow(button) === offendingRow)
        );
        if (!remove) break;
        kept.delete(remove);
      }
      const away = movable.filter((button) => !kept.has(button));
      arranged.push(...unitsFor(visible(), needsMore ? entry : void 0, host, moreWidth, row));
      plans.push(needsMore ? { entry, away, host } : { entry, away });
    }
    for (const [button] of homes) {
      const plan = plans.find(({ away }) => away.includes(button));
      if (!plan?.entry.host.contains(button)) restore(button);
    }
    hiddenUnits.forEach((unit) => unit.classList.add("lg-navbar__collapse-hidden"));
    for (const plan of plans) applyOverflow(plan.entry, plan.away, plan.host);
    const overflowed = flow.filter((button) => homes.has(button));
    if (overflowed.length !== lastOverflow.length || overflowed.some((item, index) => lastOverflow[index] !== item)) {
      lastOverflow = overflowed;
      options.onOverflowChange?.([...overflowed]);
    }
    for (const { element, equalItemWidth } of arranged) {
      if (equalItemWidth === void 0) continue;
      equalSections.add(element);
      element.style.setProperty("--_lg-section-equal-width", `${equalItemWidth}px`);
    }
    const displayed = arranged.filter(
      ({ element, row }) => !(collapseSpring.value === 0 && isCollapsedUnit(element, row))
    );
    if (multi) applyRows(breakLines(displayed, room, space.gap, space.pad, false, lockRows), space, split);
    else clearRows();
    paintCollapse();
  }
  function resolveVisibleLimit2(limit) {
    return resolveVisibleLimit(limit, window.innerWidth);
  }
  function sectionLimit(section) {
    return section === nav ? Infinity : parseSectionLimit(section.dataset.navbarMaxVisible, window.innerWidth);
  }
  function measureMore({ button }) {
    const wasHidden = button.hidden;
    button.hidden = false;
    const cached = widths.get(button);
    const key = widthKey(button);
    const width = compact && cached?.key === key ? cached.width : naturalWidth(button);
    if (!compact) widths.set(button, { key, width });
    button.hidden = wasHidden;
    return width;
  }
  function applyOverflow(entry, away, moreHost) {
    const focused = document.activeElement;
    const { button, host, popover } = entry;
    for (const [index, item] of away.entries()) {
      if (!host.contains(item)) {
        stopGlide(item);
        const anchor = document.createComment("navbar overflow");
        homes.set(item, homeOf(item));
        item.before(anchor);
        anchors.set(item, anchor);
        parkedItems.set(anchor, item);
      }
      if (host.children[index] !== item) host.insertBefore(item, host.children[index] ?? null);
    }
    button.hidden = !moreHost;
    if (moreHost && (button.parentElement !== moreHost || button.nextElementSibling)) moreHost.append(button);
    if ((!moreHost || collapsed && isCollapsedUnit(moreHost)) && popover.open) popover.hide();
    if (focused instanceof HTMLElement && focused !== document.activeElement && focused.isConnected && host.contains(focused)) {
      (popover.open ? focused : button).focus({ preventScroll: true });
    }
    entry.dot.hidden = !away.some((item) => badges.entries.has(item));
  }
  function applyRows(lines, space, split) {
    const widest = Math.max(0, ...lines.map((line) => lineWidth(line, space.gap, space.pad)));
    nav.style.setProperty("--_lg-rows-width", `${Math.ceil(widest + 1)}px`);
    const nextOrdered = /* @__PURE__ */ new Set();
    lines.forEach((line, index) => {
      for (const unit of line) {
        nextOrdered.add(unit.element);
        if (unit.element.style.order !== String(index * 2)) unit.element.style.order = String(index * 2);
      }
    });
    for (const unit of orderedUnits) if (!nextOrdered.has(unit)) unit.style.removeProperty("order");
    orderedUnits = nextOrdered;
    while (breaks.length < lines.length - 1) {
      const line = document.createElement("span");
      line.className = "lg-navbar__break";
      line.setAttribute("aria-hidden", "true");
      nav.append(line);
      breaks.push(line);
    }
    breaks.splice(Math.max(0, lines.length - 1)).forEach((node) => node.remove());
    breaks.forEach((node, index) => {
      node.style.order = String(index * 2 + 1);
    });
    collapseLines = lines;
    paintCollapse();
    paintRowSurfaces(split ? lines : [], space.pad / 2);
  }
  function paintSurfaces(groups2, host, pad) {
    const pool = surfaces.filter((surface) => surface.parentElement === host);
    while (pool.length < groups2.length) {
      const surface = document.createElement("span");
      surface.className = "lg-navbar__surface";
      surface.setAttribute("aria-hidden", "true");
      host.insertBefore(surface, host === nav ? lens.nextSibling : host.firstChild);
      surfaces.push(surface);
      pool.push(surface);
    }
    for (const surface of pool.splice(groups2.length)) {
      surface.remove();
      surfaces.splice(surfaces.indexOf(surface), 1);
    }
    groups2.forEach((group, index) => {
      const surface = pool[index];
      if (!surface) return;
      const boxes = group.map(
        (element) => host === nav ? boxOf(element) : {
          left: element.offsetLeft,
          top: element.offsetTop,
          width: element.offsetWidth,
          height: element.offsetHeight
        }
      );
      const left = Math.min(...boxes.map((box) => box.left)) - pad;
      const top = Math.min(...boxes.map((box) => box.top)) - pad;
      const right = Math.max(...boxes.map((box) => box.left + box.width)) + pad;
      const bottom = Math.max(...boxes.map((box) => box.top + box.height)) + pad;
      Object.assign(surface.style, {
        left: `${left}px`,
        top: `${top}px`,
        width: `${right - left}px`,
        height: `${bottom - top}px`
      });
    });
  }
  function paintMixed(sectioned2) {
    const direct = buttonsIn(nav).filter(isAvailable);
    const mixed = sectioned2 && direct.length > 0 && !nav.classList.contains("lg-navbar--multirow");
    nav.classList.toggle("lg-navbar--mixed", mixed);
    for (const item of buttonsIn(nav)) item.removeAttribute("data-lg-navbar-run");
    if (!mixed) {
      if (!nav.classList.contains("lg-navbar--split")) {
        for (const surface of surfaces.filter((node) => node.parentElement === nav)) {
          surface.remove();
          surfaces.splice(surfaces.indexOf(surface), 1);
        }
      }
      return;
    }
    direct[0]?.setAttribute("data-lg-navbar-run", direct.length === 1 ? "only" : "start");
    if (direct.length > 1) direct[direct.length - 1]?.setAttribute("data-lg-navbar-run", "end");
    paintSurfaces([direct], nav, 4);
  }
  function openOverflow({ focus = false, row } = {}) {
    const more = row === void 0 ? allMore().findLast(({ button }) => isAvailable(button)) : moreByRow.get(row);
    if (more) showMore(more, focus);
  }
  function showMore(more, focus = false) {
    if (!isAvailable(more.button)) return;
    for (const entry of allMore()) if (entry !== more) entry.popover.hide();
    more.popover.show({ focus });
  }
  let animations = { reflow: false, popovers: false, tap: false, badges: false };
  let mounted = false;
  const motionOn = (kind) => animations[kind] && !reducedMotion3.matches;
  function setAnimations(value) {
    const all = value === true;
    const pick = typeof value === "object" ? value : {};
    animations = {
      reflow: all || Boolean(pick.reflow),
      popovers: all || Boolean(pick.popovers),
      tap: all || Boolean(pick.tap),
      badges: all || Boolean(pick.badges)
    };
    nav.classList.toggle("lg-navbar--anim-tap", animations.tap);
  }
  const glides = /* @__PURE__ */ new Map();
  const reflowing = () => mounted && motionOn("reflow") && !gesture?.dragging && !nav.classList.contains("lg-navbar--compacting") && enabled();
  function snapshot() {
    const rects = /* @__PURE__ */ new Map();
    for (const item of items())
      if (!moreFor(item)?.host.contains(item) && isAvailable(item)) rects.set(item, item.getBoundingClientRect());
    return rects;
  }
  function glide(before) {
    for (const item of items()) {
      if (moreFor(item)?.host.contains(item) || !isAvailable(item)) continue;
      const now = item.getBoundingClientRect();
      const state = glides.get(item);
      const progress = state?.spring.value ?? 0;
      const left = now.left - (state ? state.dx * progress : 0);
      const top = now.top - (state ? state.dy * progress : 0);
      const old = before.get(item);
      const dx = old ? old.left - left : 0;
      const dy = old ? old.top - top : 10;
      if (old && Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5) continue;
      const entry = state ?? {
        dx: 0,
        dy: 0,
        entering: !old,
        translate: item.style.translate,
        opacity: item.style.opacity,
        spring: createSpring(
          0,
          (value) => {
            const glideState = glides.get(item);
            if (!glideState) return;
            item.style.translate = `${(glideState.dx * value).toFixed(2)}px ${(glideState.dy * value).toFixed(2)}px`;
            if (glideState.entering) item.style.opacity = String(Math.min(1, Math.max(0, 1 - value)));
          },
          { response: 0.42, dampingRatio: 0.86, precision: 2e-3, onRest: () => stopGlide(item) }
        )
      };
      entry.dx = dx;
      entry.dy = dy;
      glides.set(item, entry);
      entry.spring.set(1);
      entry.spring.to(0);
    }
  }
  const exits = /* @__PURE__ */ new Map();
  function fadeOut(item, rect) {
    if (!rect || reducedMotion3.matches || !enabled()) return;
    clearExit(item);
    const ghost = item.cloneNode(true);
    for (const node of [ghost, ...ghost.querySelectorAll("[id]")]) node.removeAttribute("id");
    for (const { name } of [...ghost.attributes])
      if (name.startsWith("data-") || name === "aria-current") ghost.removeAttribute(name);
    const { left, top } = nav.getBoundingClientRect();
    const style = getComputedStyle(item);
    Object.assign(ghost.style, {
      position: "absolute",
      left: `${rect.left - left - nav.clientLeft}px`,
      top: `${rect.top - top - nav.clientTop}px`,
      width: `${rect.width}px`,
      height: `${rect.height}px`,
      boxSizing: "border-box",
      color: style.color,
      pointerEvents: "none",
      order: "",
      translate: "none",
      display: style.display,
      justifyItems: style.justifyItems,
      alignContent: style.alignContent,
      gap: style.gap,
      padding: style.padding,
      background: "transparent",
      border: "0",
      font: style.font
    });
    ghost.inert = true;
    ghost.setAttribute("aria-hidden", "true");
    ghost.setAttribute("data-navbar-generated", "");
    const overlay = document.createElement("span");
    overlay.style.display = "contents";
    overlay.append(ghost);
    nav.append(overlay);
    const motion = createSpring(
      1,
      (value) => {
        ghost.style.opacity = String(value);
        ghost.style.translate = `0 ${(1 - value) * 8}px`;
      },
      { precision: 2e-3, onRest: () => clearExit(item) }
    );
    exits.set(item, { overlay, motion });
    motion.to(0);
  }
  function clearExit(item) {
    const exit = exits.get(item);
    if (!exit) return;
    exit.motion.stop();
    exit.overlay.remove();
    exits.delete(item);
  }
  function stopGlide(item) {
    const state = glides.get(item);
    if (!state) return;
    state.spring.stop();
    item.style.translate = state.translate;
    item.style.opacity = state.opacity;
    if (item.getAttribute("style") === "") item.removeAttribute("style");
    glides.delete(item);
  }
  function requireItem(item) {
    if (!items().includes(item)) throw new Error("The button does not belong to this navbar.");
  }
  const runtimeVisibility = /* @__PURE__ */ new WeakSet();
  function setItemHidden(item, hidden) {
    requireItem(item);
    runtimeVisibility.add(item);
    if (item.hidden === hidden) return;
    if (!hidden) clearExit(item);
    const before = !reducedMotion3.matches && enabled() && !gesture?.dragging && !collapseSpring.moving ? snapshot() : void 0;
    if (hidden) {
      fadeOut(item, before?.get(item));
      if (item.contains(document.activeElement)) {
        const next = items().find((other) => other !== item && nav.contains(other) && isAvailable(other));
        next?.focus({ preventScroll: true });
      }
      popovers.get(item)?.hide();
      stopGlide(item);
    }
    item.hidden = hidden;
    syncNow(false);
    if (before) glide(before);
  }
  let updating = false;
  function update(replacement, settings = {}) {
    const { key, animate = true } = settings;
    if (signal.aborted || replacement === nav || nav.contains(replacement)) return;
    contextActions.hide(false);
    const focused = document.activeElement;
    const before = animate && !reducedMotion3.matches && enabled() ? snapshot() : void 0;
    const focusWasInside = focused instanceof HTMLElement && nav.contains(focused);
    hideMore();
    restoreAll();
    clearInk();
    updating = true;
    try {
      reconcile(replacement, key, before);
      if (settings.layout !== void 0) layout = settings.layout;
      if (settings.maxRows !== void 0) maxRows = settings.maxRows ?? void 0;
      if (settings.collapsible !== void 0) configureCollapse(settings.collapsible);
    } finally {
      updating = false;
    }
    forgetRemoved();
    syncNow(!before);
    if (before) glide(before);
    if (focusWasInside && focused instanceof HTMLElement) {
      const target = focused.isConnected && !focused.closest("[inert]") && focused.getClientRects().length ? focused : lensTarget() ?? collapseToggle ?? allMore().at(-1)?.button;
      target?.focus({ preventScroll: true });
    }
  }
  function reconcile(replacement, key, before) {
    const old = new Set(items().filter((item) => item !== collapseToggle && !isMore(item)));
    for (const item of old) stopGlide(item);
    const oldSections = sections().slice(1);
    const adopt = replacement.ownerDocument !== document || !replacement.isConnected;
    const identify = (element) => key?.(element) ?? defaultKey(element);
    const match = (nodes, incoming) => findKeyedMatch(nodes, incoming, identify, authored);
    function patch(node, incoming, managed) {
      if (node === incoming) return;
      for (const { name } of [...node.attributes]) {
        if (!managed.has(name) && !incoming.hasAttribute(name)) node.removeAttribute(name);
      }
      for (const { name, value } of incoming.attributes) {
        if (!managed.has(name) && node.getAttribute(name) !== value) node.setAttribute(name, value);
      }
    }
    const sectionStyles = [
      "--lg-nav-refraction-filter",
      "--_lg-reflect",
      "--lg-nav-blur",
      "--lg-nav-rim",
      "--lg-nav-highlight",
      "--lg-nav-shadow"
    ];
    const busyClass = "lg-navbar__glass--busy";
    const authored = (node, incoming) => {
      const clone = node.cloneNode(true);
      clone.style.removeProperty("order");
      clone.removeAttribute("data-lg-navbar-run");
      if (clone.getAttribute("style") === "") clone.removeAttribute("style");
      if (node instanceof HTMLButtonElement || node instanceof HTMLAnchorElement) {
        if (generatedLabels.has(node)) clone.removeAttribute("aria-label");
        for (const generated of clone.querySelectorAll(".lg-navbar__badge, .lg-navbar__sr")) generated.remove();
      }
      if (node.hasAttribute("data-navbar-section")) {
        clone.classList.remove(busyClass);
        if (!clone.className && !incoming.hasAttribute("class")) clone.removeAttribute("class");
        for (const property of sectionStyles) {
          if (!incoming.style.getPropertyValue(property)) clone.style.removeProperty(property);
        }
        if (!clone.getAttribute("style")) clone.removeAttribute("style");
        return clone.cloneNode(false).isEqualNode(incoming.cloneNode(false));
      }
      return clone.isEqualNode(incoming);
    };
    function reconcileItem(incoming) {
      const item = match(old, incoming);
      if (!item) {
        const added = adopt ? incoming : incoming.cloneNode(true);
        if (added.getAttribute("data-navbar-hidden") === "false") added.hidden = false;
        return added;
      }
      old.delete(item);
      releaseCollapseUnit(item);
      if (generatedLabels.delete(item)) item.removeAttribute("aria-label");
      const badge = badges.entries.get(item);
      const managed = /* @__PURE__ */ new Set(["data-lg-navbar-run"]);
      if (badge) managed.add("aria-describedby");
      if (popovers.has(item)) ["aria-controls", "aria-expanded", "aria-haspopup"].forEach((name) => managed.add(name));
      const explicitVisibility = incoming.getAttribute("data-navbar-hidden");
      if (incoming.hidden || explicitVisibility === "false") runtimeVisibility.delete(item);
      if (runtimeVisibility.has(item)) managed.add("hidden");
      patch(item, incoming, managed);
      if (explicitVisibility === "false") item.hidden = false;
      const content = Array.from(item.childNodes).filter((child) => child !== badge?.badge && child !== badge?.text);
      if (content.length !== incoming.childNodes.length || content.some((child, index) => !child.isEqualNode(incoming.childNodes[index]))) {
        for (const child of content) child.parentNode?.removeChild(child);
        item.prepend(...Array.from(incoming.childNodes, (child) => child.cloneNode(true)));
      }
      widths.delete(item);
      return item;
    }
    for (const incoming of replacement.querySelectorAll(`${sectionSelector}, ${ITEM_SELECTOR}`)) {
      if (!incoming.hasAttribute("data-navbar-section")) {
        nav.append(reconcileItem(incoming));
        continue;
      }
      const reused = match(oldSections, incoming);
      const section = reused ?? (adopt ? incoming : incoming.cloneNode(false));
      if (reused) {
        oldSections.splice(oldSections.indexOf(reused), 1);
        releaseCollapseUnit(reused);
        const busy = reused.classList.contains(busyClass);
        const glass = sectionStyles.map((property) => [property, reused.style.getPropertyValue(property)]);
        patch(reused, incoming, /* @__PURE__ */ new Set());
        if (busy) reused.classList.add(busyClass);
        for (const [property, value] of glass) {
          if (value && !reused.style.getPropertyValue(property)) reused.style.setProperty(property, value);
        }
      }
      const controls = section === incoming ? null : section.querySelector(":scope > [data-navbar-generated]");
      for (const item of buttonsIn(incoming)) {
        const next = reconcileItem(item);
        if (section !== incoming) section.insertBefore(next, controls);
        else if (next !== item) item.replaceWith(next);
      }
      nav.append(section);
    }
    for (const item of old) {
      fadeOut(item, before?.get(item));
      popovers.get(item)?.destroy();
      const badge = badges.entries.get(item);
      if (badge) {
        badge.badge.remove();
        badge.text.remove();
        if (badge.describedBy === null) item.removeAttribute("aria-describedby");
        else item.setAttribute("aria-describedby", badge.describedBy);
        badges.forget(item);
      }
      if (generatedLabels.delete(item)) item.removeAttribute("aria-label");
      releaseCollapseUnit(item);
      item.remove();
      homes.delete(item);
      presses.get(item)?.stop();
      presses.delete(item);
      magnifySprings.get(item)?.stop();
      magnifySprings.delete(item);
    }
    oldSections.forEach((section) => {
      releaseCollapseUnit(section);
      section.remove();
    });
  }
  let syncing = false;
  function sync(immediate = false) {
    if (updating || signal.aborted || syncing) return;
    const before = reflowing() && !collapseSpring.moving ? snapshot() : void 0;
    syncNow(before ? false : immediate);
    if (before) glide(before);
  }
  function syncNow(immediate) {
    if (signal.aborted || syncing) return;
    syncing = true;
    try {
      paintLayout(immediate);
    } finally {
      syncing = false;
    }
  }
  function paintLayout(immediate) {
    if (ink && !spring.moving && !crossSpring.moving && !gesture?.dragging) clearInk();
    const isEnabled = enabled();
    nav.classList.toggle("lg-navbar--enabled", isEnabled);
    labelItems();
    const groups2 = sections().slice(1);
    nav.classList.toggle("lg-navbar--sectioned", groups2.length > 0);
    if (!(compact && nav.classList.contains("lg-navbar--compacting"))) layoutPass();
    paintMixed(groups2.length > 0);
    const split = nav.classList.contains("lg-navbar--split");
    const glass = groups2.length ? groups2 : split ? surfaces.filter((surface) => surface.parentElement === nav) : [nav];
    const more = openMore();
    if (more) {
      if (more.host.classList.contains("lg-navbar__overflow--individual")) {
        paintSurfaces(
          buttonsIn(more.host).map((button) => [button]),
          more.host,
          0
        );
      }
      if (more.host.classList.contains("lg-navbar__overflow--shared")) glass.push(more.host);
      else if (more.host.classList.contains("lg-navbar__overflow--individual"))
        glass.push(...surfaces.filter((surface) => surface.parentElement === more.host));
    }
    refraction?.sync(isEnabled ? glass : []);
    rims.sync(isEnabled ? glass : []);
    fitEqualWidth();
    nav.classList.toggle("lg-navbar--free", freeSwipe());
    tint.update();
    if (followCollapsePreview()) return;
    const target = lensTarget();
    if (!target) {
      lens.hidden = true;
      spring.stop();
      crossSpring.stop();
      clearInk();
      return;
    }
    placeLens(target, void 0, !immediate && isEnabled);
    const { start } = measure(target);
    const velocity = releaseVelocity && performance.now() - releaseVelocity.at < 600 ? releaseVelocity.value : void 0;
    releaseVelocity = void 0;
    if (immediate || !isEnabled) {
      if (!gesture?.dragging) clearInk();
      spring.set(start);
    } else {
      if (Math.abs(spring.value - start) > 0.5 || spring.moving || crossSpring.moving) startInk();
      if (Math.abs(spring.target - start) > 0.05 || !spring.moving && Math.abs(spring.value - start) > 0.05 || velocity !== void 0)
        spring.to(start, velocity);
    }
  }
  function freeSwipe() {
    if (vertical() || reorderMode) return false;
    return nav.classList.contains("lg-navbar--multirow") || allMore().some(({ button }) => !button.hidden) || popovers.size > 0;
  }
  function buttonAt(event) {
    const button = event.target instanceof Element ? event.target.closest("button, a[href]") : null;
    return button && items().includes(button) && isAvailable(button) ? button : null;
  }
  function pointOf(event) {
    const rect = nav.getBoundingClientRect();
    return { x: event.clientX - rect.left - nav.clientLeft, y: event.clientY - rect.top - nav.clientTop };
  }
  function eventPosition(event) {
    const point = pointOf(event);
    return vertical() ? point.y : point.x;
  }
  function peers(button) {
    return button.parentElement ? buttonsIn(button.parentElement) : [];
  }
  function reorder(order) {
    if (order.length === 0) return;
    const section = order[0].parentElement;
    const original = peers(order[0]).filter((button) => !isMore(button));
    if (!section || order.length !== original.length || new Set(order).size !== order.length || order.some((button) => !original.includes(button) || !items().includes(button))) {
      throw new Error("Pass every button in one navbar section exactly once.");
    }
    const focused = document.activeElement;
    const slots = original.map((button) => {
      const slot = document.createComment("navbar reorder");
      button.before(slot);
      return slot;
    });
    slots.forEach((slot, index) => slot.replaceWith(order[index]));
    if ((focused instanceof HTMLButtonElement || focused instanceof HTMLAnchorElement) && order.includes(focused))
      focused.focus({ preventScroll: true });
    options.onReorder?.([...order], section);
    sync(true);
  }
  function moveTo(button, target) {
    if (button === target) return;
    const order = peers(button).filter((peer) => !isMore(peer));
    const index = order.indexOf(target);
    if (index < 0) return;
    order.splice(order.indexOf(button), 1);
    order.splice(index, 0, button);
    reorder(order);
  }
  const presses = /* @__PURE__ */ new Map();
  function pressSpring(item) {
    let spring2 = presses.get(item);
    if (!spring2) {
      spring2 = createSpring(
        0,
        (value) => {
          if (Math.abs(value) < 1e-3) item.style.removeProperty("--_lg-press");
          else item.style.setProperty("--_lg-press", value.toFixed(4));
        },
        { response: 0.28, dampingRatio: 0.55, precision: 2e-3 }
      );
      presses.set(item, spring2);
    }
    return spring2;
  }
  function release() {
    for (const spring2 of presses.values()) spring2.to(0);
  }
  const bounces = /* @__PURE__ */ new Map();
  function bounce(item) {
    if (!motionOn("tap")) return;
    const icon = item.querySelector("[data-navbar-icon]");
    if (!icon) return;
    let spring2 = bounces.get(icon);
    if (!spring2) {
      spring2 = createSpring(
        0,
        (value) => {
          if (Math.abs(value) < 1e-3) icon.style.removeProperty("--_lg-bounce");
          else icon.style.setProperty("--_lg-bounce", value.toFixed(4));
        },
        { response: 0.5, dampingRatio: 0.42, precision: 2e-3 }
      );
      bounces.set(icon, spring2);
    }
    spring2.set(1);
    spring2.to(0);
  }
  function forgetRemoved() {
    for (const [icon, spring2] of bounces) {
      if (icon.isConnected) continue;
      spring2.stop();
      bounces.delete(icon);
    }
  }
  function markCurrent(button) {
    if (button.getAttribute("aria-current") !== "page") bounce(button);
    for (const current of nav.querySelectorAll('[aria-current="page"]')) current.removeAttribute("aria-current");
    button.setAttribute("aria-current", "page");
  }
  function select(button) {
    if (options.autoSelect !== false) markCurrent(button);
    options.onSelect?.(button);
  }
  function activate(button, { keyboard = false, swipe = false, keepOpen = false } = {}) {
    if (button === collapseToggle) {
      activateCollapse();
      return;
    }
    const overflowEntry = moreFor(button);
    if (overflowEntry?.button === button) {
      if (!keepOpen && overflowEntry.popover.open) overflowEntry.popover.hide({ reason: "trigger" });
      else showMore(overflowEntry, keyboard);
      return;
    }
    const context = contextActions.state;
    if (context?.back && button === context.back) {
      const { onBack } = context;
      contextActions.hide(keyboard);
      onBack?.();
      return;
    }
    const popover = popovers.get(button);
    if (popover) {
      if (keepOpen) popover.show();
      else popover.toggle({ focus: keyboard });
      return;
    }
    const fromOverflow = overflowEntry?.host.contains(button);
    if (isAction(button)) options.onAction?.(button);
    else if (swipe && button instanceof HTMLAnchorElement) button.click();
    else select(button);
    if (fromOverflow) overflowEntry?.popover.hide({ reason: "selection", restoreFocus: keyboard });
  }
  let lastTap = null;
  function scrollToTop() {
    const setting = typeof options.doubleTap === "object" ? options.doubleTap.scroller : void 0;
    const scroller = (typeof setting === "function" ? setting() : setting) ?? window;
    scroller.scrollTo({ top: 0, behavior: reducedMotion3.matches ? "auto" : "smooth" });
  }
  function doubleTap(item) {
    if (options.doubleTap === false || item === collapseToggle || moreFor(item)?.button === item) return;
    if (popovers.has(item) || contextActions.state?.back === item) return;
    const now = performance.now();
    const interval = typeof options.doubleTap === "object" && options.doubleTap.interval || 350;
    if (lastTap?.item === item && now - lastTap.time <= interval) {
      lastTap = null;
      const own = item.dataset.navbarDoubleTap;
      const action = own || typeof options.doubleTap === "object" && options.doubleTap.action || "top";
      if (action === "top") scrollToTop();
      else if (typeof action === "function") action(item, scrollToTop);
      else if (action !== "none") options.onItemDoubleTap?.(item, scrollToTop);
    } else lastTap = { item, time: now };
  }
  function blendedSize(spans, position) {
    const centres = spans.map(({ start, size }) => start + size / 2);
    if (position <= centres[0]) return spans[0].size;
    for (let i = 1; i < spans.length; i++) {
      if (position <= centres[i]) {
        const t = (position - centres[i - 1]) / (centres[i] - centres[i - 1] || 1);
        return spans[i - 1].size + (spans[i].size - spans[i - 1].size) * t;
      }
    }
    return spans[spans.length - 1].size;
  }
  function velocityOf(points) {
    if (points.length < 2) return 0;
    const first = points[0], last = points[points.length - 1];
    const seconds = (last.time - first.time) / 1e3;
    return seconds > 0 ? (last.position - first.position) / seconds : 0;
  }
  function candidates() {
    if (gesture?.draggedItem)
      return peers(gesture.draggedItem).filter((button) => isAvailable(button) && !isMore(button));
    return items().filter((button) => isAvailable(button) && (allowsSwipe(button) || button === collapseToggle));
  }
  const nearest = (measured, position) => {
    let best;
    let distance = Infinity;
    for (const { button, start, size } of measured) {
      const away = Math.abs(start + size / 2 - position);
      if (away < distance) {
        best = button;
        distance = away;
      }
    }
    return best;
  };
  const closest = (buttons, position) => nearest(
    buttons.map((button) => ({ button, ...measure(button) })),
    position
  );
  function closestTo(buttons, point) {
    let best;
    let distance = Infinity;
    for (const button of buttons) {
      const box = boxOf(button);
      const dx = Math.max(box.left - point.x, 0, point.x - box.left - box.width);
      const dy = Math.max(box.top - point.y, 0, point.y - box.top - box.height);
      const score = dx * dx + dy * dy * 1.4;
      if (score < distance) {
        best = button;
        distance = score;
      }
    }
    return best;
  }
  const inColumn = (button, point) => {
    const box = boxOf(button);
    return vertical() ? point.y >= box.top && point.y <= box.top + box.height : point.x >= box.left && point.x <= box.left + box.width;
  };
  const near = (element, point, margin) => {
    const box = boxOf(element);
    return point.x >= box.left - margin && point.x <= box.left + box.width + margin && point.y >= box.top - margin && point.y <= box.top + box.height + margin;
  };
  function itemSwipeDirections(item) {
    const value = item.getAttribute("data-navbar-item-swipe");
    if (value === null) return [];
    const listed = value.split(/\s+/).filter(Boolean);
    if (!listed.length) return vertical() ? ["left", "right"] : ["up", "down"];
    return SWIPE_DIRECTIONS.filter((direction) => listed.includes(direction));
  }
  function swipeProgress(event, origin, swipe) {
    const { distance, ratio, duration, delay } = { ...ITEM_SWIPE, ...options.itemSwipe };
    const dx = event.clientX - origin.x;
    const dy = event.clientY - origin.y;
    const axis = swipe.axis ?? (Math.abs(dx) > Math.abs(dy) ? "x" : "y");
    const [main, other] = axis === "x" ? [dx, dy] : [dy, dx];
    const direction = axis === "x" ? main < 0 ? "left" : "right" : main < 0 ? "up" : "down";
    const movedAt = swipe.movedAt ?? swipe.pressedAt;
    const ready = movedAt - swipe.pressedAt >= delay && (duration <= 0 || performance.now() - movedAt <= duration) && Math.abs(main) >= distance && Math.abs(main) >= Math.abs(other) * ratio && swipe.directions.includes(direction);
    const travelled = Math.abs(main);
    return { direction, distance: travelled, progress: Math.min(1, travelled / (distance || 1)), ready };
  }
  let swipeHint;
  function showSwipeHint(item, state) {
    if (!options.itemSwipe?.indicator) return;
    if (!state) {
      swipeHint?.classList.remove("lg-navbar__swipe-hint--on", "lg-navbar__swipe-hint--ready");
      return;
    }
    if (!swipeHint) {
      swipeHint = document.createElement("span");
      swipeHint.className = "lg-navbar__swipe-hint";
      swipeHint.setAttribute("aria-hidden", "true");
      nav.append(swipeHint);
    }
    const box = boxOf(item);
    const gap = 6;
    const anchor = {
      up: { x: box.left + box.width / 2, y: box.top - gap },
      down: { x: box.left + box.width / 2, y: box.top + box.height + gap },
      left: { x: box.left - gap, y: box.top + box.height / 2 },
      right: { x: box.left + box.width + gap, y: box.top + box.height / 2 }
    }[state.direction];
    const length = 10 + 22 * state.progress;
    swipeHint.style.setProperty("--_lg-hint-x", `${anchor.x}px`);
    swipeHint.style.setProperty("--_lg-hint-y", `${anchor.y}px`);
    swipeHint.style.setProperty("--_lg-hint-length", `${length}px`);
    swipeHint.style.setProperty("--_lg-hint-angle", `${HINT_ANGLE[state.direction]}deg`);
    swipeHint.classList.add("lg-navbar__swipe-hint--on");
    swipeHint.classList.toggle("lg-navbar__swipe-hint--ready", state.ready);
  }
  function reportSwipeProgress(item, state) {
    showSwipeHint(item, state);
    options.onItemSwipeProgress?.(item, state);
  }
  function finish(event, cancelled = false) {
    if (!gesture || gesture.id !== event.pointerId) return;
    const { dragging, draggedItem, free, openedOverflow, collapseBeforePreview, swipe, origin } = gesture;
    if (swipe?.active) {
      gesture = void 0;
      nav.classList.remove("lg-navbar--pressed");
      if (nav.hasPointerCapture(event.pointerId)) nav.releasePointerCapture(event.pointerId);
      itemSwipeEnded = performance.now();
      const state = cancelled ? void 0 : swipeProgress(event, origin, swipe);
      if (state?.ready) options.onItemSwipe?.(swipe.item, state.direction);
      reportSwipeProgress(swipe.item, null);
      return;
    }
    const point = pointOf(event);
    let target = dragging && !cancelled ? free ? freeTarget(candidates(), point) : closest(candidates(), eventPosition(event)) : void 0;
    if (target && (isMore(target) || target === collapseToggle) && !near(target, point, 4)) target = void 0;
    if (target && moreFor(target)?.host.contains(target) && !near(target, point, 4)) target = void 0;
    gesture = void 0;
    if (dragging) releaseVelocity = { value: velocityOf(samples), at: performance.now() };
    samples = [];
    nav.classList.remove("lg-navbar--pressed", "lg-navbar--dragging", "lg-navbar--lens-away");
    handedOff = false;
    items().forEach((button) => button.classList.remove("lg-navbar__preview"));
    if (nav.hasPointerCapture(event.pointerId)) nav.releasePointerCapture(event.pointerId);
    if (dragging) suppressClick = true;
    const committedPreview = collapseBeforePreview !== void 0 && target !== void 0 && (target === collapseToggle || collapseBeforePreview && collapsibleItem(target) && near(target, point, 4));
    if (collapseBeforePreview !== void 0) {
      if (committedPreview) commitCollapse(collapsed);
      else {
        applyCollapse(collapseBeforePreview);
        if (target && collapsibleItem(target) && collapseBeforePreview) target = void 0;
      }
    }
    if (target && !(committedPreview && target === collapseToggle)) {
      if (draggedItem) moveTo(draggedItem, target);
      else activate(target, { swipe: true, keepOpen: openedOverflow?.button === target });
    }
    if (openedOverflow && target !== openedOverflow.button && !(target && openedOverflow.host.contains(target))) {
      openedOverflow.popover.hide({ reason: "selection" });
    }
    sync();
    if (heldCompact !== void 0) setCompact(heldCompact);
  }
  nav.addEventListener(
    "dragstart",
    (event) => {
      if (enabled() && buttonAt(event)) event.preventDefault();
    },
    { signal }
  );
  nav.addEventListener(
    "pointerdown",
    (event) => {
      if (!event.isPrimary || event.button !== 0) return;
      suppressClick = false;
      itemSwipeEnded = -Infinity;
      const button = buttonAt(event);
      if (!button || !enabled()) return;
      const lens2 = reorderMode || allowsSwipe(button) && !scrollOverflow();
      const directions = reorderMode ? [] : itemSwipeDirections(button);
      if (!lens2 && !directions.length) return;
      gesture = {
        id: event.pointerId,
        start: vertical() ? event.clientY : event.clientX,
        crossStart: vertical() ? event.clientX : event.clientY,
        origin: { x: event.clientX, y: event.clientY },
        free: freeSwipe(),
        dragging: false,
        draggedItem: reorderMode ? button : null,
        lens: lens2,
        ...directions.length ? { swipe: { item: button, directions, active: false, pressedAt: performance.now() } } : {}
      };
      if (lens2) nav.classList.add("lg-navbar--pressed");
    },
    { signal }
  );
  window.addEventListener(
    "pointermove",
    (event) => {
      if (!gesture || gesture.id !== event.pointerId) return;
      const { swipe } = gesture;
      if (swipe && !gesture.dragging) {
        if (swipe.active) {
          reportSwipeProgress(swipe.item, swipeProgress(event, gesture.origin, swipe));
          return;
        }
        const dx = Math.abs(event.clientX - gesture.origin.x);
        const dy = Math.abs(event.clientY - gesture.origin.y);
        const axis = dx > dy ? "x" : "y";
        if (Math.max(dx, dy) >= 6 && swipe.directions.some((direction) => axisOf(direction) === axis)) {
          swipe.active = true;
          swipe.axis = axis;
          swipe.movedAt = performance.now();
          try {
            nav.setPointerCapture(event.pointerId);
          } catch {
          }
          nav.classList.remove("lg-navbar--pressed");
          release();
          reportSwipeProgress(swipe.item, swipeProgress(event, gesture.origin, swipe));
          return;
        }
      }
      if (!gesture.lens) return;
      const buttons = candidates();
      const canReveal = buttons.some(isMore);
      if (buttons.length < 2 && !canReveal) return;
      if (!gesture.dragging) {
        if (gesture.free) {
          if (Math.hypot(event.clientX - gesture.origin.x, event.clientY - gesture.origin.y) < 6) return;
        } else {
          const delta = Math.abs((vertical() ? event.clientY : event.clientX) - gesture.start);
          const crossDelta = Math.abs((vertical() ? event.clientX : event.clientY) - gesture.crossStart);
          if (delta < 6 || delta < crossDelta) return;
        }
        gesture.dragging = true;
        try {
          nav.setPointerCapture(event.pointerId);
        } catch {
        }
        startInk();
        release();
        nav.classList.add("lg-navbar--dragging");
      }
      if (handedOff) return;
      if (gesture.free) return dragFree(event, buttons);
      const position = eventPosition(event);
      const measured = buttons.map((button) => ({ button, ...measure(button) }));
      const target = nearest(measured, position);
      if (!target) return;
      samples = [
        ...samples.filter((sample) => event.timeStamp - sample.time < 100),
        { position, time: event.timeStamp }
      ];
      const spans = measured.filter(({ button }) => !moreFor(button)?.host.contains(button)).sort((a, b) => a.start - b.start);
      const size = blendedSize(spans, position);
      const offset = position - size / 2;
      const min = spans[0].start, max = spans[spans.length - 1].start + spans[spans.length - 1].size - size;
      placeLens(target, size);
      spring.set(rubberBanded(offset, min, max, size));
      items().forEach((button) => button.classList.toggle("lg-navbar__preview", button === target));
    },
    { passive: true, signal }
  );
  function freeTarget(buttons, point) {
    const more = openMore();
    if (more && !near(more.host, point, 12)) {
      const inBar = buttons.filter((button) => !more.host.contains(button));
      if (inBar.length) return closestTo(inBar, point);
    }
    return closestTo(buttons, point);
  }
  function towardRevealedRows(point) {
    if (!collapseToggle) return false;
    const trigger = boxOf(collapseToggle);
    return collapseElements().some((element) => {
      if (!isCollapsedUnit(element) || !element.getClientRects().length) return false;
      const row = boxOf(element);
      if (near(element, point, 12)) return true;
      return row.top < trigger.top && point.y >= row.top && point.y <= trigger.top + trigger.height / 3 && point.x >= Math.min(row.left, trigger.left) - 12 && point.x <= Math.max(row.left + row.width, trigger.left + trigger.width) + 12;
    });
  }
  function dragFree(event, buttons) {
    if (!gesture) return;
    let point = pointOf(event);
    let target = freeTarget(buttons, point);
    if (!target) return;
    const overToggle = collapseToggle && target === collapseToggle && near(collapseToggle, point, 4);
    if (overToggle && gesture.collapseBeforePreview === void 0) {
      gesture.collapseBeforePreview = collapsed;
      applyCollapse(!collapsed);
      buttons = candidates();
      point = pointOf(event);
    } else if (!overToggle && gesture.collapseBeforePreview !== void 0) {
      const intoRevealedRows = gesture.collapseBeforePreview && towardRevealedRows(point);
      if (!intoRevealedRows) {
        const previous = gesture.collapseBeforePreview;
        delete gesture.collapseBeforePreview;
        applyCollapse(previous);
        buttons = candidates();
        point = pointOf(event);
        target = freeTarget(buttons, point);
        if (!target) return;
      }
    }
    const more = moreFor(target);
    const overTrigger = more?.button === target && inColumn(target, point);
    const opened = gesture.openedOverflow;
    const overMenu = opened?.host.contains(target) && near(opened.host, point, 12);
    if (overTrigger && !more.popover.open) {
      showMore(more);
      if (more.popover.open) gesture.openedOverflow = more;
      reink();
    } else if (opened?.popover.open && !overTrigger && !overMenu) {
      opened.popover.hide({ reason: "selection" });
      reink();
    }
    samples = [
      ...samples.filter((sample) => event.timeStamp - sample.time < 100),
      { position: point.x, time: event.timeStamp }
    ];
    items().forEach((button) => button.classList.toggle("lg-navbar__preview", button === target));
    const inMenu = inMoreMenu(target);
    nav.classList.toggle("lg-navbar--lens-away", inMenu);
    if (inMenu) return;
    const box = boxOf(target);
    const spans = buttons.filter((button) => moreFor(button)?.host.contains(button) === more?.host.contains(target)).map(boxOf).filter(({ top }) => Math.abs(top - box.top) < 4).map(({ left, width }) => ({ start: left, size: width })).sort((a, b) => a.start - b.start);
    const size = blendedSize(spans, point.x);
    const min = spans[0].start, max = spans[spans.length - 1].start + spans[spans.length - 1].size - size;
    placeLens(target, size);
    spring.set(rubberBanded(point.x - size / 2, min, max, size));
  }
  nav.addEventListener(
    "pointerdown",
    (event) => {
      if (!event.isPrimary || event.button !== 0 || !motionOn("tap")) return;
      const item = buttonAt(event);
      if (item) pressSpring(item).to(1);
    },
    { signal }
  );
  window.addEventListener("pointerup", release, { signal });
  window.addEventListener("pointercancel", release, { signal });
  window.addEventListener("pointerup", (event) => finish(event), { signal });
  window.addEventListener("pointercancel", (event) => finish(event, true), { signal });
  nav.addEventListener(
    "lostpointercapture",
    (event) => {
      if (event.target === nav) finish(event, true);
    },
    { signal }
  );
  nav.addEventListener(
    "click",
    (event) => {
      if (event.detail === 0 || performance.now() - itemSwipeEnded > 1e3) return;
      itemSwipeEnded = -Infinity;
      event.preventDefault();
      event.stopImmediatePropagation();
    },
    { capture: true, signal }
  );
  nav.addEventListener(
    "click",
    (event) => {
      if (suppressClick && event.detail > 0) {
        suppressClick = false;
        event.stopPropagation();
        return;
      }
      const button = buttonAt(event);
      if (!button || reorderMode) return;
      activate(button, { keyboard: event.detail === 0 });
      if (event.detail > 0) doubleTap(button);
      sync();
    },
    { signal }
  );
  nav.addEventListener(
    "focusin",
    (event) => {
      if (!scrollOverflow() || !(event.target instanceof HTMLElement)) return;
      const item = event.target.getBoundingClientRect();
      const bounds = nav.getBoundingClientRect();
      if (vertical()) nav.scrollTop += Math.min(0, item.top - bounds.top) + Math.max(0, item.bottom - bounds.bottom);
      else nav.scrollLeft += Math.min(0, item.left - bounds.left) + Math.max(0, item.right - bounds.right);
    },
    { signal }
  );
  bindKeyboard(nav, signal, disposer, options, {
    vertical,
    buttonAt,
    reorderPeers: (button) => peers(button).filter((peer) => isAvailable(peer) && !isMore(peer)),
    moveTo
  });
  function setPosition(position) {
    placement = position;
    if (position) nav.dataset.lgNavbarPosition = position;
    else delete nav.dataset.lgNavbarPosition;
    nav.classList.toggle("lg-navbar--vertical", vertical());
    sync(true);
  }
  let equalWidth = false;
  let equalOverflow = "natural";
  function fitEqualWidth() {
    nav.classList.toggle("lg-navbar--equal", equalWidth);
    nav.classList.toggle("lg-navbar--equal-truncate", equalWidth && equalOverflow === "truncate");
    nav.classList.toggle("lg-navbar--equal-grow", equalWidth && equalOverflow === "grow");
    if (equalWidth && equalOverflow === "natural" && !nav.classList.contains("lg-navbar--multirow") && items().some((button) => isAvailable(button) && !moreFor(button)?.host.contains(button) && !fits(button))) {
      nav.classList.remove("lg-navbar--equal");
    }
  }
  function fits(button) {
    const style = getComputedStyle(button);
    const room = button.getBoundingClientRect().width - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
    return [...button.children].every(
      (child) => child.classList.contains("lg-navbar__badge") || child.classList.contains("lg-navbar__sr") || child.getBoundingClientRect().width <= room + 1
    );
  }
  function setEqualWidth(equal, overflowMode = equalOverflow) {
    equalWidth = equal;
    equalOverflow = overflowMode;
    sync(true);
  }
  function setLabels(visible) {
    nav.classList.toggle("lg-navbar--no-labels", !visible);
    sync(true);
  }
  function setBackground(background) {
    if (background !== void 0 && !CSS.supports("background", background))
      throw new Error("Invalid navbar background.");
    if (background === void 0) nav.style.removeProperty("--lg-nav-background");
    else nav.style.setProperty("--lg-nav-background", background);
  }
  function setLens({
    style,
    accent,
    background,
    radius,
    blur,
    pressScale,
    dragScale,
    stretch: gel
  } = {}) {
    function cssScale(scale) {
      if (scale === void 0) return void 0;
      const axes = typeof scale === "number" ? [scale] : scale;
      if (axes.some((axis) => !Number.isFinite(axis) || axis <= 0))
        throw new RangeError("Lens scales must be positive finite numbers.");
      return axes.join(" ");
    }
    if (blur !== void 0 && (!Number.isFinite(blur) || blur < 0))
      throw new RangeError("Lens blur must be a non-negative finite number.");
    if (gel !== void 0 && (!Number.isFinite(gel) || gel < 0 || gel > 0.5))
      throw new RangeError("Lens stretch must be between 0 and 0.5.");
    stretchLimit = gel ?? 0.12;
    if (!stretchLimit) stretch.set(0);
    const pressed = cssScale(pressScale);
    const dragging = cssScale(dragScale);
    if (style) lens.dataset.navbarLens = style;
    else delete lens.dataset.navbarLens;
    for (const [property, value] of [
      ["--lg-nav-lens-accent", accent],
      ["--lg-nav-lens-background", background],
      ["--lg-nav-lens-radius", radius],
      ["--lg-nav-lens-blur", blur === void 0 ? void 0 : `${blur}px`],
      ["--lg-nav-lens-press-scale", pressed],
      ["--lg-nav-lens-drag-scale", dragging]
    ]) {
      if (value === void 0) lens.style.removeProperty(property);
      else lens.style.setProperty(property, value);
    }
  }
  const GLASS_RANGES = { blur: 60, bend: 2, dispersion: 4, reflection: 1, gloss: 1 };
  const GLASS_VARIABLES = ["--_lg-diffuse", "--lg-nav-reflection", "--lg-nav-gloss", "--lg-nav-light-angle"];
  const authoredGlass = GLASS_VARIABLES.map((property) => nav.style.getPropertyValue(property));
  function setGlass(glass = {}) {
    for (const [name, max] of Object.entries(GLASS_RANGES)) {
      const value = glass[name];
      if (value !== void 0 && !(value >= 0 && value <= max))
        throw new RangeError(`Glass ${name} must be between 0 and ${max}.`);
    }
    if (glass.lightAngle !== void 0 && !Number.isFinite(glass.lightAngle))
      throw new RangeError("Glass lightAngle must be a finite number.");
    for (const style of ["clear", "tinted"]) nav.classList.toggle(`lg-navbar--glass-${style}`, glass.style === style);
    nav.classList.toggle("lg-navbar--frosted-rim", glass.frostedRim === true);
    const values = [
      // The stylesheet multiplies the blur by the tint; undo that, so it comes out as asked.
      glass.blur === void 0 ? "" : `calc(${glass.blur}px / var(--lg-nav-tint, .4))`,
      glass.reflection === void 0 ? "" : String(glass.reflection),
      glass.gloss === void 0 ? "" : String(glass.gloss),
      glass.lightAngle === void 0 ? "" : `${glass.lightAngle}deg`
    ];
    GLASS_VARIABLES.forEach((property, index) => {
      const value = values[index] || authoredGlass[index];
      if (value) nav.style.setProperty(property, value);
      else nav.style.removeProperty(property);
    });
    refraction?.setBend(glass.bend, glass.dispersion);
  }
  const COLOR_VARIABLES = {
    selected: "--lg-nav-accent",
    unselected: "--lg-nav-muted",
    selectedIcon: "--lg-nav-icon-accent",
    selectedLabel: "--lg-nav-label-accent",
    unselectedIcon: "--lg-nav-icon-color",
    unselectedLabel: "--lg-nav-label-color"
  };
  const contextActions = createContextActions(nav, COLOR_VARIABLES, {
    items,
    closePopovers: () => {
      hideMore();
      for (const popover of popovers.values()) popover.hide();
    },
    markCurrent,
    sync: () => sync(true),
    lastMore: () => allMore().at(-1)?.button
  });
  const originalColors = new Map(
    Object.values(COLOR_VARIABLES).map((variable) => [
      variable,
      { value: nav.style.getPropertyValue(variable), priority: nav.style.getPropertyPriority(variable) }
    ])
  );
  function setColors(colors = {}) {
    for (const [key, variable] of Object.entries(COLOR_VARIABLES)) {
      const value = colors[key];
      if (value) nav.style.setProperty(variable, value);
      else {
        const original = originalColors.get(variable);
        if (original?.value) nav.style.setProperty(variable, original.value, original.priority);
        else nav.style.removeProperty(variable);
      }
    }
    refreshColors();
  }
  function refreshColors() {
    if (!ink) return;
    clearInk();
    startInk();
    paintInk();
  }
  let collapseOptions = options.collapsible === true ? {} : options.collapsible || void 0;
  let collapsed = collapseOptions?.initial === "collapsed";
  let committedCollapsed = collapsed;
  let collapseEndPending = false;
  let collapsePress = false;
  let pendingOverflow;
  const collapsePressSpring = createSpring(0, () => {
  }, {
    response: 0.48,
    dampingRatio: 1,
    precision: 3e-3,
    onRest: () => {
      collapsePress = false;
      sync();
    }
  });
  let collapseLines = [];
  let collapseToggle;
  let restoreCollapseToggle;
  const collapseUnits = /* @__PURE__ */ new Map();
  let collapseGap = 0;
  let restoringCollapseRows = false;
  const collapseSpring = createSpring(
    collapsed ? 0 : 1,
    () => {
      if (restoringCollapseRows) return;
      paintCollapse();
      if (nav.classList.contains("lg-navbar--split")) paintRowSurfaces(collapseLines, horizontalSpace(nav).pad / 2);
      if (!followCollapsePreview()) followActive(true);
    },
    {
      response: 0.4,
      dampingRatio: 1,
      ...collapseOptions?.spring,
      precision: 1e-3,
      onRest: finishCollapse
    }
  );
  function finishCollapse() {
    crossOffset = crossOrigin();
    crossReference = void 0;
    if (pendingOverflow && gesture?.collapseBeforePreview === void 0) {
      const { value } = pendingOverflow;
      pendingOverflow = void 0;
      replaceOverflow(value);
    } else syncNow(reducedMotion3.matches);
    if (gesture?.collapseBeforePreview !== void 0 || !collapseEndPending) return;
    collapseEndPending = false;
    options.onCollapseEnd?.(committedCollapsed);
  }
  let warnedCurrent = [];
  function currentItem() {
    const current = flowItems().filter((item) => item.getAttribute("aria-current") === "page");
    if (options.warnOnMultipleCurrent && current.length > 1 && (current.length !== warnedCurrent.length || current.some((item, index) => item !== warnedCurrent[index]))) {
      console.warn(
        'Liquid Glass Navbar: multiple items have aria-current="page". The highest row wins, then markup order.',
        nav
      );
    }
    warnedCurrent = current;
    return current.reduce(
      (best, item) => !best || layout === "rows" && rowOfItem(item) > rowOfItem(best) ? item : best,
      void 0
    );
  }
  function lensTarget() {
    const active = currentItem();
    const activeMore = moreFor(active);
    for (const { button } of allMore())
      button.toggleAttribute("data-navbar-overflow-current", activeMore?.button === button);
    const opened = openMore();
    if (opened && isAvailable(opened.button)) return opened.button;
    const toggle = collapseToggle instanceof HTMLButtonElement || collapseToggle instanceof HTMLAnchorElement ? collapseToggle : void 0;
    if (collapsePress && toggle && nav.contains(toggle) && isAvailable(toggle)) return toggle;
    if (active && collapsibleItem(active) && (collapsed || !isAvailable(activeMore?.button ?? active))) {
      const returning = activeMore?.button ?? active;
      if (!collapsed && collapseSpring.value > 0.35 && returning.getClientRects().length && !returning.hidden)
        return returning;
      return flowItems().find(
        (item) => item.hasAttribute("data-navbar-collapsed-current") && !collapsibleItem(item) && isAvailable(item) && !homes.has(item)
      ) ?? (toggle && nav.contains(toggle) && isAvailable(toggle) ? toggle : void 0) ?? (activeMore && isAvailable(activeMore.button) ? activeMore.button : void 0) ?? tabs().find((item) => !collapsibleItem(item) && !homes.has(item));
    }
    const target = activeMore?.button ?? active;
    return target && isAvailable(target) ? target : void 0;
  }
  function followCollapsePreview() {
    if (!gesture?.dragging || gesture.collapseBeforePreview === void 0) return false;
    const preview = items().find((item) => item.classList.contains("lg-navbar__preview") && isAvailable(item));
    if (preview && !moreFor(preview)?.host.contains(preview)) {
      placeLens(preview, lensSize);
      if (preview === collapseToggle) {
        const { start, size } = measure(preview);
        spring.set(start + (size - lensSize) / 2);
      }
    }
    return true;
  }
  function paintRowSurfaces(lines, pad) {
    paintSurfaces(
      lines.map((line) => line.map(({ element }) => element)),
      nav,
      pad
    );
    if (!collapseOptions) return;
    const rowSurfaces = surfaces.filter((surface) => surface.parentElement === nav);
    const last = mainRow();
    lines.forEach((line, index) => {
      const collapsing = line.every(({ element, row }) => isCollapsedUnit(element, row, last));
      rowSurfaces[index]?.style.setProperty("opacity", collapsing ? String(collapseSpring.value) : "1");
    });
  }
  function collapseElements() {
    const away = [...homes.keys()].filter((item) => homes.get(item) === nav);
    return [...nav.querySelectorAll(sectionSelector), ...buttonsIn(nav), ...away].filter(
      (element) => element !== collapseToggle && !isMore(element)
    );
  }
  function mainRow() {
    return Math.max(1, ...collapseElements().map((element) => rowOf(element) ?? 1));
  }
  function isCollapsedUnit(element, row = rowOf(element) ?? 1, last = mainRow()) {
    return Boolean(
      collapseOptions && multiRowActive() && layout === "rows" && element !== collapseToggle && (!isMore(element) || overflow?.perRow === true) && !element.contains(collapseToggle ?? null) && (collapseOptions.rows?.includes(row) ?? row < last)
    );
  }
  function placeCollapseToggle() {
    if (!collapseOptions || !collapseToggle?.hasAttribute("data-navbar-generated")) return;
    const last = mainRow();
    const host = [...nav.querySelectorAll(sectionSelector)].reverse().find((section) => !section.hidden && (rowOf(section) ?? 1) === last) ?? nav;
    const moreButton = allMore().find(({ button }) => button.parentElement === host)?.button ?? null;
    if (collapseToggle.parentElement !== host || host !== nav && collapseToggle.nextElementSibling !== moreButton) {
      host.insertBefore(collapseToggle, moreButton);
    }
    if (host === nav) collapseToggle.dataset.navbarRow = String(last);
    else delete collapseToggle.dataset.navbarRow;
    collapseToggle.hidden = !multiRowActive() || layout !== "rows" || !collapseElements().some((element) => isCollapsedUnit(element, rowOf(element) ?? 1, last));
  }
  function releaseCollapseUnit(element) {
    const previous = collapseUnits.get(element);
    if (!previous) return;
    element.inert = previous.inert;
    element.classList.remove("lg-navbar__collapse-unit", "lg-navbar__collapse-hidden");
    element.style.removeProperty("--_lg-collapse-height");
    element.style.removeProperty("--_lg-collapse-padding");
    element.style.removeProperty("--_lg-collapse-x");
    element.style.removeProperty("--_lg-collapse-y");
    collapseUnits.delete(element);
  }
  function paintCollapse(remeasure = false) {
    const progress = Math.min(1, Math.max(0, collapseSpring.value));
    const animating = progress > 0 && progress < 1;
    const active = Boolean(collapseOptions && multiRowActive() && layout === "rows" && !contextActions.state);
    const last = mainRow();
    const units = active ? [
      ...collapseElements(),
      ...allMore().filter(({ button }) => button.parentElement === nav && !button.hidden).map(({ button }) => button)
    ].filter(
      (element) => !moreFor(element)?.host.contains(element) && isCollapsedUnit(element, rowOf(element) ?? 1, last)
    ) : [];
    for (const element of collapseUnits.keys())
      if (!units.includes(element) || !animating && !collapsed && progress === 1) releaseCollapseUnit(element);
    if (!active) {
      nav.classList.remove("lg-navbar--collapsing");
      return;
    }
    if (animating && !nav.classList.contains("lg-navbar--collapsing")) {
      collapseGap = px(getComputedStyle(nav).rowGap) * 2;
    }
    nav.classList.toggle("lg-navbar--collapsing", animating);
    nav.style.setProperty("--_lg-collapse-progress", String(progress));
    const needsMeasurement = progress > 0 && units.some((element) => remeasure || !element.style.getPropertyValue("--_lg-collapse-height"));
    const anchorOption = collapseOptions?.anchor;
    const anchor = typeof anchorOption === "string" ? nav.querySelector(anchorOption) : anchorOption;
    const anchorBox = needsMeasurement ? (anchor ?? collapseToggle)?.getBoundingClientRect() : void 0;
    for (const element of units) {
      if (!collapsed && progress === 1) continue;
      if (!collapseUnits.has(element)) collapseUnits.set(element, { inert: element.inert });
      if ((remeasure || !element.style.getPropertyValue("--_lg-collapse-height")) && progress > 0) {
        element.classList.remove("lg-navbar__collapse-unit", "lg-navbar__collapse-hidden");
        const style = getComputedStyle(element);
        const box = element.getBoundingClientRect();
        element.style.setProperty("--_lg-collapse-height", `${box.height}px`);
        element.style.removeProperty("--_lg-collapse-x");
        element.style.removeProperty("--_lg-collapse-y");
        if (anchorBox) {
          element.style.setProperty(
            "--_lg-collapse-x",
            `${anchorBox.left + (anchorBox.width - box.width) / 2 - box.left}px`
          );
          const towardToggle = Math.sign(anchorBox.top - box.top) * Math.min(20, Math.abs(anchorBox.top - box.top));
          element.style.setProperty("--_lg-collapse-y", `${towardToggle}px`);
        }
        element.style.setProperty("--_lg-collapse-padding", style.paddingTop);
      }
      element.inert = true;
      element.classList.toggle("lg-navbar__collapse-hidden", progress === 0);
      element.classList.toggle("lg-navbar__collapse-unit", animating);
    }
    breaks.forEach((line, index) => {
      const adjacent = [collapseLines[index], collapseLines[index + 1]];
      const shrinks = adjacent.some((group) => group?.every(({ element, row }) => isCollapsedUnit(element, row, last)));
      if (animating) line.style.height = `${collapseGap * (shrinks ? progress : 1)}px`;
      else line.style.removeProperty("height");
    });
  }
  function collapsibleItem(item) {
    const home = homes.get(item) ?? item.closest("[data-navbar-section]");
    return isCollapsedUnit(home && home !== nav ? home : item);
  }
  function setCollapsed(value) {
    if (!collapseOptions || signal.aborted) return;
    if (gesture) delete gesture.collapseBeforePreview;
    const changed = committedCollapsed !== value;
    if (changed) collapseEndPending = true;
    committedCollapsed = value;
    applyCollapse(value);
    if (changed) options.onCollapse?.(value);
    if (!collapseSpring.moving) finishCollapse();
  }
  function commitCollapse(value) {
    if (committedCollapsed !== value) {
      collapseEndPending = true;
      committedCollapsed = value;
      options.onCollapse?.(value);
    }
    if (!collapseSpring.moving) finishCollapse();
  }
  function activateCollapse() {
    if (!reducedMotion3.matches && enabled()) {
      collapsePress = true;
      collapsePressSpring.set(0);
      collapsePressSpring.to(1);
    }
    setCollapsed(!collapsed);
    sync();
  }
  function applyCollapse(value) {
    if (!collapseOptions || value === collapsed || signal.aborted) return;
    if (value && document.activeElement instanceof HTMLElement) {
      const focused = document.activeElement;
      const home = items().find((item) => item === focused || item.contains(focused));
      const unit = home && (homes.get(home) ?? home.closest("[data-navbar-section]") ?? home);
      if (unit && isCollapsedUnit(unit))
        (collapseToggle ?? tabs().find((tab) => !isCollapsedUnit(tab.closest("[data-navbar-section]") ?? tab)))?.focus({ preventScroll: true });
    }
    collapsed = value;
    hideMore();
    labelCollapseToggle();
    if (reducedMotion3.matches || !enabled() || layout !== "rows" || vertical()) {
      collapseSpring.set(value ? 0 : 1);
      syncNow(true);
    } else {
      crossReference ??= navTop();
      if (!value && collapseSpring.value === 0) {
        for (const element of collapseUnits.keys()) releaseCollapseUnit(element);
        restoringCollapseRows = true;
        collapseSpring.set(1e-4);
        restoringCollapseRows = false;
        syncNow(false);
        paintCollapse(true);
      } else if (!collapseSpring.moving) paintCollapse(true);
      collapseSpring.to(value ? 0 : 1);
    }
  }
  function labelCollapseToggle() {
    if (!collapseToggle || !collapseOptions) return;
    collapseToggle.setAttribute("aria-expanded", String(!collapsed));
    if (!collapseToggle.classList.contains("lg-navbar__collapse-toggle")) return;
    const label = collapsed ? collapseOptions.showLabel ?? "Show" : collapseOptions.hideLabel ?? "Hide";
    collapseToggle.setAttribute("aria-label", label);
    const visible = collapseToggle.querySelector("[data-navbar-label]:not(.lg-navbar__collapse-sizing)");
    if (visible) visible.textContent = label;
    const sizing = collapseToggle.querySelector(".lg-navbar__collapse-sizing");
    if (sizing)
      sizing.dataset.label = collapsed ? collapseOptions.hideLabel ?? "Hide" : collapseOptions.showLabel ?? "Show";
  }
  function mountCollapse() {
    if (!collapseOptions || collapseOptions.toggle === false) return;
    if (collapseOptions.toggle instanceof HTMLElement) {
      collapseToggle = collapseOptions.toggle;
      const toggle = collapseToggle;
      const toggleListeners = new AbortController();
      const attrs = ["data-navbar-action", "data-navbar-overflow", "aria-expanded"];
      const previous = attrs.map((name) => toggle.getAttribute(name));
      restoreCollapseToggle = () => {
        toggleListeners.abort();
        attrs.forEach((name, index) => {
          const value = previous[index];
          if (value === null) toggle.removeAttribute(name);
          else toggle.setAttribute(name, value);
        });
      };
      toggle.addEventListener(
        "click",
        (event) => {
          event.preventDefault();
          event.stopPropagation();
          activateCollapse();
        },
        { signal: toggleListeners.signal }
      );
    } else {
      const button = document.createElement("button");
      collapseToggle = button;
      button.type = "button";
      button.className = "lg-navbar__collapse-toggle";
      button.setAttribute("data-navbar-generated", "");
      button.setAttribute("data-navbar-no-swipe", "");
      const icon = svgIcon("M6 9l6 6 6-6");
      icon.setAttribute("data-navbar-icon", "");
      icon.setAttribute("aria-hidden", "true");
      const label = document.createElement("span");
      label.setAttribute("data-navbar-label", "");
      const sizing = label.cloneNode();
      sizing.className = "lg-navbar__collapse-sizing";
      sizing.setAttribute("aria-hidden", "true");
      button.append(icon, label, sizing);
    }
    collapseToggle.setAttribute("data-navbar-action", "");
    collapseToggle.setAttribute("data-navbar-overflow", "never");
    labelCollapseToggle();
  }
  function unmountCollapseToggle() {
    if (collapseToggle?.hasAttribute("data-navbar-generated")) collapseToggle.remove();
    restoreCollapseToggle?.();
    restoreCollapseToggle = void 0;
    collapseToggle = void 0;
  }
  function configureCollapse(next) {
    const previous = collapseOptions;
    collapseOptions = next === true ? {} : next || void 0;
    if (!previous || !collapseOptions || (previous.toggle ?? "auto") !== (collapseOptions.toggle ?? "auto")) {
      unmountCollapseToggle();
      mountCollapse();
    }
    const state = collapseOptions ? previous ? committedCollapsed : collapseOptions.initial === "collapsed" : false;
    if (!collapseOptions || !previous) {
      collapsed = committedCollapsed = state;
      collapseEndPending = false;
      collapseSpring.set(state ? 0 : 1);
    }
    labelCollapseToggle();
    paintCollapse(true);
  }
  function replaceOverflow(next) {
    const nextOptions = overflowSettings(next);
    if (nextOptions?.style !== overflow?.style || nextOptions?.surface !== overflow?.surface || nextOptions?.trigger !== overflow?.trigger || nextOptions?.label !== overflow?.label || nextOptions?.icon !== overflow?.icon || nextOptions?.moreLabel !== overflow?.moreLabel || nextOptions?.boundary !== overflow?.boundary)
      removeMore();
    overflow = nextOptions;
    sync(false);
  }
  let stopScroll;
  const compactLabels = /* @__PURE__ */ new Set();
  const compactSpring = createSpring(
    0,
    (value) => {
      nav.style.setProperty("--_lg-compact", value.toFixed(4));
      followActive();
    },
    { response: 0.34, dampingRatio: 1, precision: 2e-3, onRest: (value) => finishCompact(value > 0.5) }
  );
  function followActive(collapseFrame = false) {
    const target = lensTarget();
    if (gesture?.dragging) return;
    if (!target?.getClientRects().length) {
      lens.hidden = true;
      return;
    }
    placeLens(target, void 0, collapseFrame && !reducedMotion3.matches);
    const start = measure(target).start;
    if (collapseFrame && !reducedMotion3.matches) {
      if (Math.abs(start - spring.target) > 0.05) {
        startInk();
        spring.to(start);
      }
    } else {
      spring.set(start);
      clearInk();
    }
  }
  function finishCompact(value) {
    nav.classList.toggle("lg-navbar--compact", value);
    nav.classList.remove("lg-navbar--compacting");
    nav.style.removeProperty("--_lg-compact");
    for (const label of compactLabels) {
      label.style.removeProperty("--_lg-label-w");
      label.style.removeProperty("--_lg-label-h");
    }
    compactLabels.clear();
    sync(true);
    if (collapseSpring.moving) paintCollapse(true);
  }
  function setCompact(value) {
    if (gesture?.dragging) {
      heldCompact = value;
      return;
    }
    heldCompact = void 0;
    if (value === compact) return;
    compact = value;
    options.onCompactChange?.(value);
    if (reducedMotion3.matches || !enabled()) {
      compactSpring.set(value ? 1 : 0);
      finishCompact(value);
      return;
    }
    if (!nav.classList.contains("lg-navbar--compacting")) {
      compactSpring.set(value ? 0 : 1);
      nav.style.setProperty("--_lg-compact", value ? "0" : "1");
    }
    nav.classList.add("lg-navbar--compacting");
    nav.classList.remove("lg-navbar--compact");
    for (const label of nav.querySelectorAll("[data-navbar-label]:not(.lg-navbar__ink)")) {
      compactLabels.add(label);
      label.style.setProperty("--_lg-label-w", `${label.scrollWidth + 1}px`);
      label.style.setProperty("--_lg-label-h", `${label.scrollHeight}px`);
    }
    compactSpring.to(value ? 1 : 0);
    if (!value) sync(true);
  }
  function setScrollCompact(value) {
    stopScroll?.();
    stopScroll = void 0;
    nav.classList.toggle("lg-navbar--compactable", Boolean(value));
    if (!value) return;
    stopScroll = watchScrollDirection(value === true ? {} : value, setCompact);
  }
  let magnify;
  const magnifySprings = /* @__PURE__ */ new Map();
  let magnifyPoint;
  let magnifyFrame = 0;
  function magnifySpring(item) {
    let spring2 = magnifySprings.get(item);
    if (!spring2) {
      spring2 = createSpring(
        0,
        (value) => {
          if (value < 1e-3) item.style.removeProperty("--_lg-magnify");
          else item.style.setProperty("--_lg-magnify", value.toFixed(4));
        },
        { response: 0.28, dampingRatio: 1, precision: 1e-3 }
      );
      magnifySprings.set(item, spring2);
    }
    return spring2;
  }
  function applyMagnify() {
    magnifyFrame = 0;
    if (!magnify) return;
    const point = magnifyPoint;
    const range = magnify.range;
    for (const item of items()) {
      let amount = 0;
      const inMenu = inMoreMenu(item);
      if (point && isAvailable(item) && !inMenu) {
        const box = boxOf(item);
        const dx = point.x - (box.left + box.width / 2);
        const dy = point.y - (box.top + box.height / 2);
        const along = vertical() ? Math.abs(dy) : Math.abs(dx);
        const across = Math.max(0, vertical() ? Math.abs(dx) - box.width / 2 : Math.abs(dy) - box.height / 2);
        const distance = Math.hypot(along, across * 1.5);
        const otherRow = Boolean(gesture?.dragging) && across > 0;
        amount = distance < range && !otherRow ? (1 + Math.cos(Math.PI * distance / range)) / 2 : 0;
      }
      const spring2 = magnifySprings.get(item);
      if (amount > 0 || spring2 && spring2.target !== 0) magnifySpring(item).to(amount);
    }
  }
  function magnifyAt(point) {
    if (!magnify || reducedMotion3.matches) return;
    magnifyPoint = point;
    if (!point) {
      applyMagnify();
      return;
    }
    if (!magnifyFrame) magnifyFrame = disposer.frame(applyMagnify);
  }
  function clearMagnify() {
    cancelAnimationFrame(magnifyFrame);
    magnifyFrame = 0;
    for (const [item, spring2] of magnifySprings) {
      spring2.stop();
      item.style.removeProperty("--_lg-magnify");
    }
    magnifySprings.clear();
  }
  function setMagnify(value) {
    const settings = value === true ? {} : value || void 0;
    magnify = settings ? { scale: settings.scale ?? 1.4, lift: settings.lift ?? 10, range: settings.range ?? 110 } : void 0;
    nav.classList.toggle("lg-navbar--magnify", Boolean(magnify));
    if (magnify) {
      nav.style.setProperty("--_lg-magnify-scale", String(magnify.scale));
      nav.style.setProperty("--_lg-magnify-lift", `${magnify.lift}px`);
    } else {
      nav.style.removeProperty("--_lg-magnify-scale");
      nav.style.removeProperty("--_lg-magnify-lift");
      clearMagnify();
    }
  }
  nav.addEventListener(
    "pointermove",
    (event) => {
      if (magnify && event.pointerType === "mouse" && !gesture) magnifyAt(pointOf(event));
    },
    { signal, passive: true }
  );
  nav.addEventListener(
    "pointerleave",
    (event) => {
      if (event.pointerType === "mouse" && !gesture) magnifyAt(void 0);
    },
    { signal }
  );
  window.addEventListener(
    "pointermove",
    (event) => {
      if (!magnify || !gesture || gesture.id !== event.pointerId) return;
      const point = pointOf(event);
      if (gesture.dragging && !lens.hidden && !nav.classList.contains("lg-navbar--lens-away")) {
        const box = boxOf(lens);
        if (vertical()) point.x = box.left + box.width / 2;
        else point.y = box.top + box.height / 2;
      }
      magnifyAt(point);
    },
    { signal, passive: true }
  );
  window.addEventListener(
    "pointerup",
    (event) => {
      if (event.pointerType !== "mouse") magnifyAt(void 0);
    },
    { signal }
  );
  window.addEventListener("pointercancel", () => magnifyAt(void 0), { signal });
  reducedMotion3.addEventListener(
    "change",
    () => {
      if (!reducedMotion3.matches) return;
      clearMagnify();
      if (collapseSpring.moving) {
        collapseSpring.set(collapsed ? 0 : 1);
        finishCollapse();
      }
      if (compactSpring.moving) {
        compactSpring.stop();
        finishCompact(compact);
      }
      if (spring.moving || crossSpring.moving) syncNow(true);
      for (const item of glides.keys()) stopGlide(item);
      for (const item of exits.keys()) clearExit(item);
    },
    { signal }
  );
  let observed = false;
  let resizeFrame = 0;
  let reportedSize;
  const observer = disposer.observe(
    new ResizeObserver(() => {
      if (signal.aborted) return;
      if (resizeFrame) return;
      resizeFrame = disposer.frame(() => {
        resizeFrame = 0;
        if (!gesture?.dragging && !collapseSpring.moving && !nav.classList.contains("lg-navbar--compacting")) {
          if (!observed) syncNow(true);
          else sync(true);
        }
        observed = true;
        const { width, height } = nav.getBoundingClientRect();
        if (!reportedSize || reportedSize.width !== width || reportedSize.height !== height) {
          reportedSize = { width, height };
          options.onResize?.({ width, height });
        }
      });
    })
  );
  observer.observe(nav);
  if (nav.parentElement) observer.observe(nav.parentElement);
  let windowFrame = 0;
  addEventListener(
    "resize",
    () => {
      if (windowFrame) return;
      windowFrame = disposer.frame(() => {
        windowFrame = 0;
        if ((equalWidth || overflow || layout !== "row") && !gesture?.dragging) sync(true);
      });
    },
    { signal, passive: true }
  );
  document.fonts?.addEventListener?.("loadingdone", () => sync(true), { signal });
  equalWidth = options.equalWidth ?? false;
  equalOverflow = options.equalWidthOverflow ?? "natural";
  compact = options.compact ?? false;
  nav.classList.toggle("lg-navbar--compact", compact);
  nav.classList.toggle("lg-navbar--no-labels", !(options.labels ?? true));
  setBackground(options.background);
  tint.setTransparency(options.transparency);
  setColors(options.colors);
  let handedOff = false;
  let remote;
  function showHandoff(item) {
    if (item === remote) return;
    remote?.classList.remove("lg-navbar__preview");
    remote = item;
    if (item) {
      nav.classList.add("lg-navbar--dragging");
      startInk();
      placeLens(item);
      spring.to(measure(item).start);
      item.classList.add("lg-navbar__preview");
    } else {
      nav.classList.remove("lg-navbar--dragging");
      clearInk();
      sync();
    }
  }
  function stepAway(away) {
    handedOff = away;
    nav.classList.toggle("lg-navbar--lens-away", away);
    if (away) {
      for (const item of items()) item.classList.remove("lg-navbar__preview");
      clearInk();
    } else if (gesture?.dragging) startInk();
  }
  const stopHoverNavigation = options.hoverNavigation && bindHoverNavigation(
    nav,
    options.hoverNavigation === true ? {} : options.hoverNavigation,
    (element) => {
      const item = element?.closest("button, a[href]");
      return item && items().includes(item) && isAvailable(item) && !isAction(item) && allowsSwipe(item) && !item.closest("[data-navbar-no-hover]") ? item : void 0;
    },
    () => enabled() && !reorderMode,
    signal,
    { handoff: showHandoff, away: stepAway }
  );
  setLens(options.lens);
  setGlass(options.glass);
  tint.setContrast(options.contrast);
  setScrollCompact(options.scrollCompact);
  setMagnify(options.magnify);
  setAnimations(options.animations);
  const initiallyCollapsed = collapsed;
  if (initiallyCollapsed) {
    collapsed = false;
    collapseSpring.set(1);
  }
  mountCollapse();
  setPosition(placement);
  if (initiallyCollapsed) {
    collapsed = true;
    labelCollapseToggle();
    collapseSpring.set(0);
    syncNow(true);
  }
  mounted = true;
  return {
    sync: () => sync(),
    setPosition,
    setLabels,
    setEqualWidth,
    setBackground,
    setTransparency: tint.setTransparency,
    refreshRefraction: ({ keep = false } = {}) => refraction?.refreshSources(keep),
    setColors,
    refreshColors,
    setLens,
    setGlass,
    setCollapsed,
    get collapsed() {
      return gesture?.collapseBeforePreview ?? collapsed;
    },
    setItemHidden,
    update,
    setItemVisibility(button, { icon, label }) {
      if (!items().includes(button)) throw new Error("The button does not belong to this navbar.");
      if (icon !== void 0) button.toggleAttribute("data-navbar-hide-icon", !icon);
      if (label !== void 0) button.toggleAttribute("data-navbar-hide-label", !label);
      sync(true);
    },
    setReorderMode(active) {
      reorderMode = Boolean(options.reorderable && active);
      nav.classList.toggle("lg-navbar--reordering", reorderMode);
      sync(true);
    },
    reorder,
    select(item) {
      if (!items().includes(item)) throw new Error("The button does not belong to this navbar.");
      markCurrent(item);
      sync();
    },
    setLayout(next, rows) {
      layout = next;
      maxRows = rows;
      sync(true);
    },
    setOverflow(next) {
      if (collapseSpring.moving) pendingOverflow = { value: next };
      else replaceOverflow(next);
    },
    get overflowItems() {
      return [...lastOverflow];
    },
    openOverflow,
    closeOverflow() {
      hideMore();
    },
    setBadge(item, badge) {
      if (!items().includes(item) && !item.closest(".lg-navbar__overflow"))
        throw new Error("The button does not belong to this navbar.");
      badges.set(item, badge);
      sync(true);
    },
    setCompact,
    setScrollCompact,
    get compact() {
      return compact;
    },
    setContrast: tint.setContrast,
    setBackdrop: tint.setBackdrop,
    showContextActions: (nodes, settings) => contextActions.show(nodes, settings),
    hideContextActions: () => contextActions.hide(),
    get contextActive() {
      return contextActions.state !== void 0;
    },
    setMagnify,
    setAnimations,
    createPopover(trigger, content, popoverOptions = {}) {
      if (!items().includes(trigger)) throw new Error("The button does not belong to this navbar.");
      popovers.get(trigger)?.destroy();
      const popover = createAnchoredPopover(trigger, content, {
        container: nav,
        anchor: trigger.parentElement ?? nav,
        spring: () => motionOn("popovers"),
        ...popoverOptions,
        bindTrigger: false,
        className: `lg-navbar__popover${popoverOptions.className ? ` ${popoverOptions.className}` : ""}`
      });
      const destroy = popover.destroy;
      const registered = Object.assign(Object.create(popover), {
        destroy() {
          destroy();
          if (popovers.get(trigger) === registered) popovers.delete(trigger);
          sync(true);
        }
      });
      popovers.set(trigger, registered);
      sync(true);
      return registered;
    },
    destroy() {
      if (stopHoverNavigation) stopHoverNavigation();
      contextActions.hide(false);
      for (const popover of [...popovers.values()]) popover.destroy();
      badges.destroy();
      clearInk();
      for (const item of glides.keys()) stopGlide(item);
      for (const item of exits.keys()) clearExit(item);
      for (const [item, spring2] of presses) {
        spring2.stop();
        item.style.removeProperty("--_lg-press");
      }
      presses.clear();
      for (const [icon, spring2] of bounces) {
        spring2.stop();
        icon.style.removeProperty("--_lg-bounce");
      }
      bounces.clear();
      listeners.abort();
      collapseSpring.stop();
      crossSpring.stop();
      spring.stop();
      for (const element of collapseUnits.keys()) releaseCollapseUnit(element);
      nav.style.removeProperty("--_lg-collapse-progress");
      collapsePressSpring.stop();
      unmountCollapseToggle();
      tint.destroy();
      stopScroll?.();
      compactSpring.stop();
      for (const label of compactLabels) {
        label.style.removeProperty("--_lg-label-w");
        label.style.removeProperty("--_lg-label-h");
      }
      nav.style.removeProperty("--_lg-compact");
      clearMagnify();
      nav.style.removeProperty("--_lg-magnify-scale");
      nav.style.removeProperty("--_lg-magnify-lift");
      removeMore();
      clearRows();
      clearSectionWidths();
      refraction?.destroy();
      rims.destroy();
      spring.stop();
      if (gesture && nav.hasPointerCapture(gesture.id)) nav.releasePointerCapture(gesture.id);
      items().forEach((button) => button.classList.remove("lg-navbar__preview"));
      generatedLabels.forEach((button) => button.removeAttribute("aria-label"));
      delete nav.dataset.lgNavbarPosition;
      nav.removeAttribute("data-lg-navbar-backdrop");
      nav.style.removeProperty("--lg-nav-background");
      nav.style.removeProperty("--lg-nav-tint");
      setColors();
      setGlass();
      for (const name of [...nav.classList])
        if (name === "lg-navbar" || name.startsWith("lg-navbar--")) nav.classList.remove(name);
      lens.remove();
      swipeHint?.remove();
      for (const element of [nav, ...nav.querySelectorAll("*")]) {
        const authored = authoredAttributes.get(element);
        for (const name of ["class", "style"]) {
          if (!authored?.[name] && element.getAttribute(name)?.trim() === "") element.removeAttribute(name);
        }
      }
    }
  };
}
export {
  createAnchoredPopover,
  createSpring,
  mountLiquidGlassNavbar,
  rubberBand,
  rubberBanded,
  watchScrollDirection
};

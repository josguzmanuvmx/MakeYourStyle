import {
  cornerRoundness, initialItems, isStrokePreset, renderItem, strokePadding,
  supportsRoundness, supportsStrokePreset, type Item, type StrokePreset,
} from "./scene";

type Point = [number, number];
type Box = { x: number; y: number; w: number; h: number };
type Corner = "nw" | "ne" | "sw" | "se";
type Style = Pick<Item, "stroke" | "fill" | "strokeWidth" | "opacity"> & {
  dash: string;
  strokePreset: StrokePreset;
  roundness: number;
};
type Drawing = { title: string; items: Item[] };
type Drag =
  | { mode: "pan"; origin: Point; translation: Point }
  | { mode: "erase"; before: string }
  | {
      mode: "marquee";
      origin: Point;
      end: Point;
      previous: Set<string>;
      extend: boolean;
    }
  | {
      mode: "move";
      origin: Point;
      before: string;
      positions: { item: Item; x: number; y: number }[];
    }
  | {
      mode: "resize";
      before: string;
      item: Item;
      corner: Corner;
    }
  | {
      mode: "create";
      origin: Point;
      before: string;
      item: Item;
      trail: Point[];
    };

const SVG_NS = "http://www.w3.org/2000/svg";
const STORAGE_KEY = "trazo-document-v1";
const CLIPBOARD_PREFIX = "Trazo clipboard v1\n";
const tools = [
  "select",
  "hand",
  "rectangle",
  "diamond",
  "ellipse",
  "arrow",
  "line",
  "draw",
  "text",
  "eraser",
];
const kinds = new Set([
  ...initialItems.map((item) => item.kind),
  "rectangle",
  "diamond",
  "ellipse",
  "arrow",
  "line",
  "draw",
  "text",
]);
const variants = new Set(
  initialItems.map((item) => item.variant).filter(Boolean),
);
const defaults: Style = {
  stroke: "#292832",
  fill: "transparent",
  strokeWidth: 2,
  opacity: 1,
  dash: "solid",
  strokePreset: "classic",
  roundness: 0,
};
const corners: Corner[] = ["nw", "ne", "sw", "se"];
const clamp = (n: number, min: number, max: number) =>
  Math.min(max, Math.max(min, n));
const copy = <T>(value: T): T => structuredClone(value);
const uid = () => crypto.randomUUID();
const distance = (a: Point, b: Point) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const rgba =
  /^(?:transparent|none|white|black|#[\da-f]{3,4}|#[\da-f]{6}|#[\da-f]{8}|rgba?\([\d\s,.%]+\))$/i;
const validDash = /^(?:solid|dashed|dotted|none|(?:\d+(?:\.\d+)?[ ,]*){1,8})$/;
const isNumber = (n: unknown, max = 1e7): n is number =>
  typeof n === "number" && Number.isFinite(n) && Math.abs(n) <= max;

function svgElement(
  tag: string,
  attributes: Record<string, string | number> = {},
) {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [key, value] of Object.entries(attributes))
    el.setAttribute(key, String(value));
  return el;
}

function readDrawing(raw: unknown): Drawing {
  const fail = () =>
    new Error("El archivo debe contener un dibujo de Trazo válido.");
  if (
    !raw ||
    typeof raw !== "object" ||
    !("items" in raw) ||
    !Array.isArray(raw.items) ||
    raw.items.length > 5000
  )
    throw fail();
  const title =
    "title" in raw && typeof raw.title === "string"
      ? raw.title.trim().slice(0, 120)
      : "";
  const ids = new Set<string>();
  const items = raw.items.map((value: Partial<Item>) => {
    if (
      !value ||
      !kinds.has(value.kind ?? "") ||
      !isNumber(value.x) ||
      !isNumber(value.y) ||
      !isNumber(value.w) ||
      !isNumber(value.h) ||
      value.w < 0 ||
      value.h < 0
    )
      throw fail();
    const item: Item = {
      kind: value.kind!,
      id:
        typeof value.id === "string" &&
        /^[\w-]{1,90}$/.test(value.id) &&
        !ids.has(value.id)
          ? value.id
          : uid(),
      x: value.x,
      y: value.y,
      w: value.w,
      h: value.h,
      stroke:
        typeof value.stroke === "string" && rgba.test(value.stroke)
          ? value.stroke
          : defaults.stroke,
      fill:
        typeof value.fill === "string" && rgba.test(value.fill)
          ? value.fill
          : defaults.fill,
      strokeWidth: isNumber(value.strokeWidth, 100)
        ? Math.max(0, value.strokeWidth)
        : 2,
      opacity: isNumber(value.opacity, 1) ? Math.max(0, value.opacity) : 1,
    };
    ids.add(item.id);
    if (value.locked === true) item.locked = true;
    if (value.flipX === true) item.flipX = true;
    if (value.flipY === true) item.flipY = true;
    if (isStrokePreset(value.strokePreset)) item.strokePreset = value.strokePreset;
    if (isNumber(value.roundness, 100) && value.roundness >= 0)
      item.roundness = value.roundness;
    if (typeof value.dash === "string" && validDash.test(value.dash))
      item.dash = value.dash;
    if (typeof value.text === "string") item.text = value.text.slice(0, 30000);
    if (value.variant && variants.has(value.variant))
      item.variant = value.variant;
    if (isNumber(value.rotation)) item.rotation = value.rotation % 360;
    if (isNumber(value.fontSize, 10000) && value.fontSize > 0)
      item.fontSize = value.fontSize;
    if (value.points !== undefined) {
      if (!Array.isArray(value.points) || value.points.length > 100000)
        throw fail();
      item.points = value.points.map((p) => {
        if (
          !Array.isArray(p) ||
          p.length !== 2 ||
          !isNumber(p[0]) ||
          !isNumber(p[1])
        )
          throw fail();
        return [p[0], p[1]];
      });
    }
    return item;
  });
  return { title: title || "Sin título", items };
}

function bounds(items: Item[]) {
  if (!items.length) return { x: 0, y: 0, w: 900, h: 540 };
  let left = Infinity,
    top = Infinity,
    right = -Infinity,
    bottom = -Infinity;
  for (const item of items) {
    const a = ((item.rotation ?? 0) * Math.PI) / 180;
    const padding = strokePadding(item);
    const halfW =
      (Math.abs(Math.cos(a)) * item.w + Math.abs(Math.sin(a)) * item.h) / 2 +
      padding;
    const halfH =
      (Math.abs(Math.sin(a)) * item.w + Math.abs(Math.cos(a)) * item.h) / 2 +
      padding;
    const cx = item.x + item.w / 2,
      cy = item.y + item.h / 2;
    left = Math.min(left, cx - halfW);
    top = Math.min(top, cy - halfH);
    right = Math.max(right, cx + halfW);
    bottom = Math.max(bottom, cy + halfH);
  }
  return {
    x: left,
    y: top,
    w: Math.max(1, right - left),
    h: Math.max(1, bottom - top),
  };
}

function itemTransform(item: Item, mirror = false) {
  const transform = `translate(${item.x} ${item.y}) rotate(${item.rotation || 0} ${item.w / 2} ${item.h / 2})`;
  if (!mirror || (!item.flipX && !item.flipY)) return transform;
  return transform + ` translate(${item.flipX ? item.w : 0} ${item.flipY ? item.h : 0}) scale(${item.flipX ? -1 : 1} ${item.flipY ? -1 : 1})`;
}

function itemGroup(item: Item, interactive: boolean) {
  const g = svgElement("g", { transform: itemTransform(item, true), opacity: item.opacity });
  g.innerHTML = renderItem(item, interactive);
  if (interactive) {
    g.setAttribute("data-item", item.id);
    if (item.locked) g.setAttribute("data-locked", "true");
    if (["arrow", "line", "draw", "connector"].includes(item.kind)) {
      const original = g.querySelector("path,polyline,line");
      if (original) {
        const hit = original.cloneNode(true) as SVGElement;
        for (const key of [
          "style",
          "stroke-dasharray",
          "marker-end",
          "marker-start",
          "data-ink-sway",
        ])
          hit.removeAttribute(key);
        hit.setAttribute("stroke", "transparent");
        hit.setAttribute(
          "stroke-width",
          String(Math.max(14, item.strokeWidth)),
        );
        hit.setAttribute("fill", "none");
        hit.setAttribute("pointer-events", "stroke");
        original.parentNode?.insertBefore(hit, original);
      }
    } else {
      g.prepend(
        svgElement("rect", {
          width: item.w,
          height: item.h,
          fill: "transparent",
        }),
      );
    }
  }
  return g;
}

function textSize(value: string, fontSize: number) {
  const context = document.createElement("canvas").getContext("2d");
  if (context) context.font = `${fontSize}px Caveat, cursive`;
  const lines = value.split("\n");
  return {
    w: Math.max(
      22,
      ...lines.map(
        (line) =>
          (context?.measureText(line).width ?? line.length * fontSize * 0.55) +
          8,
      ),
    ),
    h: Math.max(1, lines.length) * fontSize * 1.28,
  };
}

function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 10000);
}

async function fontCSSForExport() {
  const faces = new Set<string>();
  const pending: Promise<void>[] = [];
  for (const sheet of document.styleSheets) {
    let rules: CSSRuleList;
    try {
      rules = sheet.cssRules;
    } catch {
      continue;
    }
    for (const rule of rules) {
      if (!(rule instanceof CSSFontFaceRule)) continue;
      const family = rule.style.getPropertyValue("font-family");
      if (!/Caveat|DM Sans/i.test(family)) continue;
      const src = rule.style
        .getPropertyValue("src")
        .match(/url\(["']?([^"')]+)["']?\)/);
      if (!src) continue;
      const url = new URL(src[1], sheet.href ?? location.href);
      if (url.origin !== location.origin) continue;
      pending.push(
        (async () => {
          try {
            const response = await fetch(url);
            if (!response.ok) return;
            const blob = await response.blob();
            const data = await new Promise<string>((resolve, reject) => {
              const reader = new FileReader();
              reader.onload = () => resolve(String(reader.result));
              reader.onerror = reject;
              reader.readAsDataURL(blob);
            });
            faces.add(rule.cssText.replace(src[0], `url("${data}")`));
          } catch {
            /* An unavailable font falls back to the font stack in the drawing. */
          }
        })(),
      );
    }
  }
  await Promise.all(pending);
  return [...faces].join("\n");
}

export function mountEditor() {
  const svg = document.querySelector<SVGSVGElement>("#canvas")!;
  const workspace = document.querySelector<HTMLElement>("#workspace")!;
  const toolbar = workspace.querySelector<HTMLElement>(".toolbar")!;
  const inspector = document.querySelector<HTMLElement>("#inspector")!;
  let drawing: Drawing = { title: "Mapa de ideas", items: copy(initialItems) };
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved) drawing = readDrawing(JSON.parse(saved));
  } catch {
    /* Start with the editable example if storage is inaccessible or corrupt. */
  }
  let tool = "select";
  let selectedIds = new Set<string>();
  let nextStyle: Style = { ...defaults };
  let scale = 1,
    tx = 0,
    ty = 0,
    frame = 0,
    space = false,
    saveWarning = false;
  let drag: Drag | null = null,
    activePointer: number | null = null;
  let textarea: HTMLTextAreaElement | null = null;
  let fontCSS: Promise<string> | null = null;
  let clipboardItems: Item[] = [];
  let lastTap: { id: string; time: number; at: Point } | null = null;
  const contacts = new Map<number, Point>();
  let pinch: { distance: number; scale: number; anchor: Point } | null = null;
  const undo: string[] = [],
    redo: string[] = [];
  const layer = svgElement("g"),
    artwork = svgElement("g"),
    overlay = svgElement("g");
  layer.append(artwork, overlay);
  svg.replaceChildren(layer);
  svg.style.touchAction = "none";
  const selection = () => drawing.items.filter((item) => selectedIds.has(item.id));
  const selected = () => selectedIds.size === 1 ? selection()[0] : undefined;
  const editableSelection = () => selection().filter((item) => !item.locked);
  const selectOnly = (item?: Item) => {
    selectedIds = new Set(item ? [item.id] : []);
  };
  const snapshot = () => JSON.stringify(drawing);
  const point = (e: { clientX: number; clientY: number }): Point => {
    const rect = svg.getBoundingClientRect();
    return [e.clientX - rect.left, e.clientY - rect.top];
  };
  const world = (p: Point): Point => [(p[0] - tx) / scale, (p[1] - ty) / scale];
  const error = (message: string) =>
    window.dispatchEvent(new CustomEvent("editor:error", { detail: message }));
  function getState() {
    const items = selection();
    const editable = items.filter((item) => !item.locked);
    const item = editable[0] ?? items[0];
    const stroked = editable.find((item) => supportsStrokePreset(item.kind));
    const roundable = editable.find((item) => supportsRoundness(item.kind));
    const style: Style = item
      ? {
          stroke: item.stroke,
          fill: item.fill,
          strokeWidth: item.strokeWidth,
          opacity: item.opacity,
          dash: item.dash || "solid",
          strokePreset: stroked?.strokePreset ?? "classic",
          roundness: roundable ? cornerRoundness(roundable) : 0,
        }
      : { ...nextStyle };
    return {
      tool,
      style,
      zoom: Math.round(scale * 100),
      canUndo: !!undo.length,
      canRedo: !!redo.length,
      title: drawing.title,
      selectedCount: items.length,
      editableCount: editable.length,
      canSetStrokePreset: !items.length || Boolean(stroked),
      canSetRoundness: !items.length || Boolean(roundable),
      editsText: items.length === 1 && item?.text !== undefined,
      saved: !saveWarning,
      count: drawing.items.length,
    };
  }
  function announce() {
    svg.dataset.tool = tool;
    window.dispatchEvent(
      new CustomEvent("editor:change", { detail: getState() }),
    );
  }
  function save() {
    try {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({ version: 1, ...drawing }),
      );
      saveWarning = false;
    } catch {
      const warn = !saveWarning;
      saveWarning = true;
      if (warn)
        error(
          "El navegador no pudo guardar el dibujo. Puedes descargar una copia editable.",
        );
    }
  }
  function record(before: string) {
    if (snapshot() !== before) {
      undo.push(before);
      if (undo.length > 60) undo.shift();
      redo.length = 0;
      save();
    }
    announce();
  }
  function applyCamera() {
    layer.setAttribute("transform", `translate(${tx} ${ty}) scale(${scale})`);
  }
  function marqueeBox(gesture: Extract<Drag, { mode: "marquee" }>): Box | null {
    const [x, y] = gesture.origin;
    const [ex, ey] = gesture.end;
    if (distance(gesture.origin, gesture.end) * scale < 4) return null;
    return {
      x: Math.min(x, ex),
      y: Math.min(y, ey),
      w: Math.abs(ex - x),
      h: Math.abs(ey - y),
    };
  }
  function updateMarquee(gesture: Extract<Drag, { mode: "marquee" }>, end: Point) {
    gesture.end = end;
    const box = marqueeBox(gesture);
    selectedIds = new Set(gesture.extend ? gesture.previous : []);
    if (box) {
      lastTap = null;
      for (const item of drawing.items) {
        if (item.locked) continue;
        const area = bounds([item]);
        if (
          area.x >= box.x && area.y >= box.y &&
          area.x + area.w <= box.x + box.w &&
          area.y + area.h <= box.y + box.h
        ) selectedIds.add(item.id);
      }
    }
    drawSelection();
  }
  function drawSelection() {
    overlay.replaceChildren();
    if (textarea) return;
    const items = selection();
    const m = 5 / scale,
      size = 7 / scale;
    if (items.length > 1) {
      const box = bounds(items);
      overlay.append(svgElement("rect", {
        x: box.x - m, y: box.y - m,
        width: box.w + 2 * m, height: box.h + 2 * m,
        class: "selection-group",
      }));
    }
    for (const item of items) {
      const group = svgElement("g", { transform: itemTransform(item) });
      group.append(svgElement("rect", {
        x: -m, y: -m,
        width: item.w + 2 * m, height: item.h + 2 * m,
        rx: 1.5 / scale,
        class: "selection-outline",
        "data-locked": String(Boolean(item.locked)),
      }));
      if (items.length === 1 && !item.locked) addResizeHandles(group, item, m, size);
      overlay.append(group);
    }
    if (drag?.mode === "marquee") {
      const box = marqueeBox(drag);
      if (box) overlay.append(svgElement("rect", {
        x: box.x, y: box.y, width: box.w, height: box.h, class: "marquee",
      }));
    }
  }
  function addResizeHandles(group: SVGElement, item: Item, m: number, size: number) {
    for (const corner of corners) {
      const x = corner.endsWith("e") ? item.w + m : -m,
        y = corner.startsWith("s") ? item.h + m : -m;
      group.append(
        svgElement("rect", {
          x: x - size / 2,
          y: y - size / 2,
          width: size,
          height: size,
          rx: 1 / scale,
          fill: "#fff",
          stroke: "#8060de",
          "stroke-width": 1.3 / scale,
          "pointer-events": "none",
        }),
      );
      group.append(
        svgElement("rect", {
          x: x - 8 / scale,
          y: y - 8 / scale,
          width: 16 / scale,
          height: 16 / scale,
          fill: "transparent",
          "data-corner": corner,
          cursor:
            corner === "nw" || corner === "se" ? "nwse-resize" : "nesw-resize",
        }),
      );
    }
  }
  function render() {
    if (frame) cancelAnimationFrame(frame);
    frame = 0;
    artwork.replaceChildren(
      ...drawing.items.map((item) => itemGroup(item, true)),
    );
    applyCamera();
    drawSelection();
  }
  function repaint() {
    if (!frame) frame = requestAnimationFrame(render);
  }
  function fit(initial = false) {
    const width = svg.clientWidth,
      height = svg.clientHeight;
    if (!width || !height) return;
    const left = 14;
    const right = width > 880 && !inspector.hidden ? inspector.offsetWidth + 30 : 14;
    const top = toolbar.offsetTop + toolbar.offsetHeight + 16;
    const bottom = 58;
    const area =
      initial &&
      drawing.items.length === initialItems.length &&
      drawing.items.every(
        (item, i) =>
          item.id === initialItems[i].id &&
          item.x === initialItems[i].x &&
          item.y === initialItems[i].y,
      )
        ? { x: 0, y: 0, w: 900, h: 540 }
        : bounds(drawing.items);
    scale = clamp(
      Math.min(
        (width - left - right) / (area.w + (initial ? 0 : 32)),
        (height - top - bottom) / (area.h + (initial ? 0 : 32)),
      ),
      0.01,
      1.1,
    );
    tx = left + (width - left - right) / 2 - (area.x + area.w / 2) * scale;
    ty = top + (height - top - bottom) / 2 - (area.y + area.h / 2) * scale;
    applyCamera();
    drawSelection();
    announce();
  }
  function zoomAt(factor: number, center: Point) {
    const anchor = world(center);
    scale = clamp(factor, 0.01, 8);
    tx = center[0] - anchor[0] * scale;
    ty = center[1] - anchor[1] * scale;
    applyCamera();
    drawSelection();
    announce();
  }
  function setTool(value: string) {
    if (!tools.includes(value)) return;
    textarea?.blur();
    tool = value;
    if (tool !== "select") selectOnly();
    drawSelection();
    announce();
  }
  function selectForContext(itemId?: string | null) {
    if (drag) cancelDrag();
    textarea?.blur();
    if (itemId !== undefined && (!itemId || !selectedIds.has(itemId))) {
      selectOnly(drawing.items.find((item) => item.id === itemId));
    }
    if (selectedIds.size) tool = "select";
    lastTap = null;
    drawSelection();
    announce();
  }
  function setStyle(property: string, value: string | number) {
    const patch: Partial<Style> = {};
    if (
      (property === "stroke" || property === "fill") &&
      typeof value === "string" &&
      rgba.test(value)
    )
      patch[property] = value;
    else if (
      property === "dash" &&
      typeof value === "string" &&
      validDash.test(value)
    )
      patch.dash = value;
    else if (property === "opacity" && Number.isFinite(Number(value)))
      patch.opacity = clamp(Number(value), 0, 1);
    else if (property === "strokeWidth" && Number.isFinite(Number(value)))
      patch.strokeWidth = clamp(Number(value), 0.2, 64);
    else if (property === "strokePreset" && isStrokePreset(value))
      patch.strokePreset = value;
    else if (property === "roundness" && typeof value === "number" && Number.isFinite(value))
      patch.roundness = clamp(value, 0, 100);
    else return;
    const items = editableSelection().filter((item) =>
      (property !== "roundness" || supportsRoundness(item.kind)) &&
      (property !== "strokePreset" || supportsStrokePreset(item.kind)),
    );
    if (selectedIds.size && !items.length) return;
    const before = snapshot();
    nextStyle = { ...nextStyle, ...patch };
    for (const item of items) Object.assign(item, patch);
    render();
    record(before);
  }
  function setTitle(value: string) {
    const before = snapshot();
    drawing.title = value.trim().slice(0, 120) || "Sin título";
    record(before);
  }
  function generate(kind: string, p: Point): Item {
    return { id: uid(), kind, x: p[0], y: p[1], w: 1, h: 1, ...nextStyle };
  }
  function editText(item: Item, fresh: boolean) {
    if (item.locked) return;
    textarea?.blur();
    const before = snapshot(),
      input = document.createElement("textarea"),
      rect = svg.getBoundingClientRect();
    const fontSize = item.fontSize || (item.kind === "title" ? 54 : 29);
    selectOnly(fresh ? undefined : item);
    tool = "select";
    textarea = input;
    input.value = item.text ?? "";
    input.setAttribute("aria-label", "Editar texto del lienzo");
    input.placeholder = "Escribe aquí…";
    input.maxLength = 30000;
    input.spellcheck = true;
    const boxWidth = Math.min(
      window.innerWidth - 24,
      Math.max(190, item.w * scale + 20),
    );
    Object.assign(input.style, {
      position: "fixed",
      zIndex: "100",
      left:
        clamp(
          rect.left + tx + item.x * scale - 5,
          8,
          window.innerWidth - boxWidth - 8,
        ) + "px",
      top:
        clamp(rect.top + ty + item.y * scale - 5, 8, window.innerHeight - 72) +
        "px",
      width: boxWidth + "px",
      minHeight: "55px",
      padding: "5px 8px",
      border: "2px solid #8c71dc",
      borderRadius: "7px",
      outline: "none",
      boxSizing: "border-box",
      fontFamily: "Caveat, cursive",
      fontSize: clamp(fontSize * scale, 20, 60) + "px",
      lineHeight: "1.2",
      color: item.stroke,
      background: "#fffffff7",
      resize: "none",
      boxShadow: "0 3px 16px #30235024",
    });
    let cancelled = false;
    const adjust = () => {
      input.style.height = "auto";
      input.style.height =
        Math.min(
          input.scrollHeight + 6,
          Math.max(
            60,
            window.innerHeight - input.getBoundingClientRect().top - 10,
          ),
        ) + "px";
    };
    input.addEventListener("input", adjust);
    input.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        e.preventDefault();
        cancelled = true;
        input.blur();
      }
      if (e.key === "Enter" && !e.shiftKey && !e.isComposing) {
        e.preventDefault();
        input.blur();
      }
    });
    input.addEventListener(
      "blur",
      () => {
        const value = input.value.trim();
        input.remove();
        textarea = null;
        if (!cancelled && value) {
          item.text = value;
          if (item.kind === "text")
            Object.assign(item, textSize(value, item.fontSize || fontSize));
          if (fresh) drawing.items.push(item);
          selectOnly(item);
        } else if (!cancelled && !fresh && item.kind === "text") {
          drawing.items = drawing.items.filter((el) => el.id !== item.id);
          selectOnly();
        }
        render();
        record(before);
      },
      { once: true },
    );
    document.body.append(input);
    drawSelection();
    announce();
    input.focus();
    input.select();
    adjust();
  }
  function updateShape(d: Extract<Drag, { mode: "create" }>, p: Point) {
    const item = d.item;
    if (item.kind === "draw") {
      const last = d.trail[d.trail.length - 1];
      if (distance(p, last) * scale < 1.5) return;
      const prevX = item.x,
        prevY = item.y,
        right = item.x + item.w,
        bottom = item.y + item.h;
      item.x = Math.min(item.x, p[0]);
      item.y = Math.min(item.y, p[1]);
      item.w = Math.max(1, right - item.x, p[0] - item.x);
      item.h = Math.max(1, bottom - item.y, p[1] - item.y);
      if (prevX !== item.x || prevY !== item.y) {
        for (const pt of item.points!) {
          pt[0] += prevX - item.x;
          pt[1] += prevY - item.y;
        }
      }
      d.trail = [p];
      item.points!.push([p[0] - item.x, p[1] - item.y]);
      return;
    }
    const [x, y] = d.origin;
    item.x = Math.min(x, p[0]);
    item.y = Math.min(y, p[1]);
    item.w = Math.max(1, Math.abs(x - p[0]));
    item.h = Math.max(1, Math.abs(y - p[1]));
    if (item.kind === "line" || item.kind === "arrow")
      item.points = [
        [x - item.x, y - item.y],
        [p[0] - item.x, p[1] - item.y],
      ];
  }
  function resize(
    item: Item,
    old: Item,
    p: Point,
    corner: Corner,
    lock: boolean,
  ) {
    const angle = ((old.rotation || 0) * Math.PI) / 180,
      sin = Math.sin(angle),
      cos = Math.cos(angle);
    const sx = corner.endsWith("e") ? 1 : -1,
      sy = corner.startsWith("s") ? 1 : -1;
    const ax =
      old.x + old.w / 2 - (sx * old.w * cos) / 2 + (sy * old.h * sin) / 2;
    const ay =
      old.y + old.h / 2 - (sx * old.w * sin) / 2 - (sy * old.h * cos) / 2;
    const dx = p[0] - ax,
      dy = p[1] - ay;
    let w = Math.max(3, sx * (dx * cos + dy * sin)),
      h = Math.max(3, sy * (-dx * sin + dy * cos));
    if (lock) {
      const ratio = Math.max(old.w, 0.1) / Math.max(old.h, 0.1);
      if (w / h > ratio) h = w / ratio;
      else w = h * ratio;
    }
    item.w = w;
    item.h = h;
    item.x = ax + (sx * w * cos - sy * h * sin - w) / 2;
    item.y = ay + (sx * w * sin + sy * h * cos - h) / 2;
    if (old.points)
      item.points = old.points.map(([x, y]) => [
        (x * w) / Math.max(1, old.w),
        (y * h) / Math.max(1, old.h),
      ]);
    if (old.kind === "text" && old.fontSize)
      item.fontSize = Math.max(
        3,
        old.fontSize * Math.min(w / Math.max(1, old.w), h / Math.max(1, old.h)),
      );
  }
  function restore(value: string) {
    drawing = JSON.parse(value);
    selectOnly();
    render();
    save();
    announce();
  }
  function cancelDrag() {
    const gesture = drag;
    drag = null;
    activePointer = null;
    if (gesture?.mode === "marquee") {
      selectedIds = gesture.previous;
      drawSelection();
    } else if (gesture && gesture.mode !== "pan") {
      drawing = JSON.parse(gesture.before);
      render();
    }
    announce();
  }
  function erase(id: string | null | undefined) {
    if (!id) return;
    const index = drawing.items.findIndex((item) => item.id === id && !item.locked);
    if (index < 0) return;
    drawing.items.splice(index, 1);
    render();
  }
  function runSelection(name: string) {
    const items = selection();
    if (!items.length) return;
    const before = snapshot();
    if (name === "toggle-lock") {
      const lock = items.some((item) => !item.locked);
      for (const item of items) {
        if (lock) item.locked = true;
        else delete item.locked;
      }
      render();
      record(before);
      return;
    }
    const editable = (item: Item) => selectedIds.has(item.id) && !item.locked;
    if (name === "delete") {
      drawing.items = drawing.items.filter((item) => {
        if (!editable(item)) return true;
        selectedIds.delete(item.id);
        return false;
      });
    } else if (name === "duplicate") {
      const duplicates = new Set<string>();
      drawing.items = drawing.items.flatMap((item) => {
        if (!editable(item)) return [item];
        const other = { ...copy(item), id: uid(), x: item.x + 18, y: item.y + 18 };
        duplicates.add(other.id);
        return [item, other];
      });
      if (duplicates.size) selectedIds = duplicates;
    } else if (name === "flip-x" || name === "flip-y") {
      const moving = items.filter(editable);
      if (!moving.length) return;
      const area = bounds(moving);
      for (const item of moving) {
        if (name === "flip-x") {
          item.x = 2 * area.x + area.w - item.x - item.w;
          if (item.flipX) delete item.flipX;
          else item.flipX = true;
        } else {
          item.y = 2 * area.y + area.h - item.y - item.h;
          if (item.flipY) delete item.flipY;
          else item.flipY = true;
        }
        if (item.rotation) item.rotation = -item.rotation;
      }
    } else if (name === "front" || name === "back") {
      const moving = drawing.items.filter(editable);
      const stationary = drawing.items.filter((item) => !editable(item));
      drawing.items = name === "front" ? [...stationary, ...moving] : [...moving, ...stationary];
    } else if (name === "forward" || name === "backward") {
      const stack = drawing.items;
      const direction = name === "forward" ? 1 : -1;
      for (let i = direction === 1 ? stack.length - 2 : 1; i >= 0 && i < stack.length; i -= direction) {
        const adjacent = i + direction;
        if (editable(stack[i]) && !editable(stack[adjacent])) {
          [stack[i], stack[adjacent]] = [stack[adjacent], stack[i]];
        }
      }
    } else return;
    render();
    record(before);
  }
  function copySelection(cut: boolean) {
    const items = cut ? editableSelection() : selection();
    if (!items.length) return null;
    clipboardItems = copy(items);
    if (cut) runSelection("delete");
    return CLIPBOARD_PREFIX + JSON.stringify({ items: clipboardItems });
  }
  function pasteSelection(text: string, position?: Point) {
    let items = clipboardItems;
    if (text.startsWith(CLIPBOARD_PREFIX)) {
      try {
        if (text.length > 16 * 1024 * 1024) return false;
        items = readDrawing(JSON.parse(text.slice(CLIPBOARD_PREFIX.length))).items;
      } catch {
        return false;
      }
    }
    if (!items.length) return false;
    const before = snapshot();
    const area = bounds(items);
    const dx = position ? position[0] - (area.x + area.w / 2) : 18;
    const dy = position ? position[1] - (area.y + area.h / 2) : 18;
    const pasted = copy(items);
    for (const item of pasted) {
      item.id = uid();
      item.x += dx;
      item.y += dy;
      delete item.locked;
    }
    drawing.items.push(...pasted);
    selectedIds = new Set(pasted.map((item) => item.id));
    tool = "select";
    render();
    record(before);
    return true;
  }
  async function pasteFromClipboard(position?: Point) {
    if (clipboardItems.length) {
      pasteSelection("", position);
      return;
    }
    let text = "";
    try {
      text = await navigator.clipboard?.readText() ?? "";
    } catch {
      // El navegador puede restringir el acceso desde una vista integrada.
    }
    if (!pasteSelection(text, position)) error("Copia elementos de Trazo para pegarlos.");
  }
  async function exportDrawing(format: string) {
    const saved = copy(drawing);
    const filename =
      saved.title.replace(/[<>:"/\\|?*\u0000-\u001f]/g, "-").trim() || "Dibujo";
    if (format === "json") {
      download(
        new Blob([JSON.stringify({ version: 1, ...saved }, null, 2)], {
          type: "application/json",
        }),
        filename + ".trazo.json",
      );
      return;
    }
    const b = bounds(saved.items),
      margin = 32,
      w = b.w + margin * 2,
      h = b.h + margin * 2;
    const out = svgElement("svg", {
      width: Math.ceil(w),
      height: Math.ceil(h),
      viewBox: `${b.x - margin} ${b.y - margin} ${w} ${h}`,
    });
    const css = svgElement("style");
    fontCSS ??= fontCSSForExport();
    css.textContent = await fontCSS;
    out.append(
      css,
      svgElement("rect", {
        x: b.x - margin,
        y: b.y - margin,
        width: w,
        height: h,
        fill: "white",
      }),
      ...saved.items.map((item) => itemGroup(item, false)),
    );
    const blob = new Blob([new XMLSerializer().serializeToString(out)], {
      type: "image/svg+xml;charset=utf-8",
    });
    if (format === "svg") {
      download(blob, filename + ".svg");
      return;
    }
    const url = URL.createObjectURL(blob);
    try {
      const image = new Image();
      image.src = url;
      await image.decode();
      const ratio = Math.min(2, 4096 / Math.max(w, h)),
        canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.ceil(w * ratio));
      canvas.height = Math.max(1, Math.ceil(h * ratio));
      const context = canvas.getContext("2d");
      if (!context) throw new Error("No se pudo preparar la imagen.");
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      const png = await new Promise<Blob>((resolve, reject) =>
        canvas.toBlob(
          (b) => (b ? resolve(b) : reject(new Error("PNG"))),
          "image/png",
        ),
      );
      download(png, filename + ".png");
    } finally {
      URL.revokeObjectURL(url);
    }
  }
  async function importFile(file: File) {
    if (file.size > 16 * 1024 * 1024)
      throw new Error("El archivo supera los 16 MB.");
    let incoming: Drawing;
    try {
      incoming = readDrawing(JSON.parse(await file.text()));
    } catch {
      throw new Error("Selecciona un archivo JSON de Trazo válido.");
    }
    textarea?.blur();
    cancelDrag();
    const before = snapshot();
    drawing = incoming;
    selectOnly();
    tool = "select";
    render();
    fit();
    record(before);
  }
  function addItem(template: Item) {
    textarea?.blur();
    const before = snapshot();
    const center = world([svg.clientWidth / 2, svg.clientHeight / 2]);
    const item = {
      ...copy(template),
      id: uid(),
      x: center[0] - template.w / 2,
      y: center[1] - template.h / 2,
    };
    drawing.items.push(item);
    selectOnly(item);
    tool = "select";
    render();
    record(before);
  }
  function command(name: string, clientPosition?: Point) {
    textarea?.blur();
    if (drag) cancelDrag();
    if (name === "fit") fit();
    else if (name === "zoom-in" || name === "zoom-out") {
      zoomAt(scale * (name === "zoom-in" ? 1.25 : 0.8), [
        svg.clientWidth / 2,
        svg.clientHeight / 2,
      ]);
    } else if (name === "undo" || name === "redo") {
      const from = name === "undo" ? undo : redo,
        to = name === "undo" ? redo : undo;
      const value = from.pop();
      if (value) {
        to.push(snapshot());
        restore(value);
      }
    } else if (name === "new" || name === "restore-example") {
      const before = snapshot();
      drawing =
        name === "new"
          ? { title: "Sin título", items: [] }
          : { title: "Mapa de ideas", items: copy(initialItems) };
      selectOnly();
      tool = "select";
      render();
      fit(true);
      record(before);
    } else if (name === "copy" || name === "cut") {
      const text = copySelection(name === "cut");
      if (text) void navigator.clipboard?.writeText(text).catch(() => {});
    } else if (name === "paste") {
      const position = clientPosition ? world(point({
        clientX: clientPosition[0], clientY: clientPosition[1],
      })) : undefined;
      void pasteFromClipboard(position);
    } else if (["export-json", "export-svg", "export-png"].includes(name)) {
      void exportDrawing(name.slice(7)).catch(() =>
        error("No se pudo exportar el dibujo. Vuelve a intentarlo."),
      );
    } else runSelection(name);
  }
  svg.addEventListener("pointerdown", (e) => {
    if (e.button !== 0 && e.button !== 1) return;
    textarea?.blur();
    const at = point(e),
      p = world(at),
      el = e.target as Element;
    svg.setPointerCapture(e.pointerId);
    contacts.set(e.pointerId, at);
    if (contacts.size === 2) {
      cancelDrag();
      const [a, b] = [...contacts.values()];
      pinch = {
        distance: Math.max(1, distance(a, b)),
        scale,
        anchor: world([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]),
      };
      return;
    }
    if (contacts.size > 2) return;
    activePointer = e.pointerId;
    if (tool === "hand" || space || e.button === 1) {
      e.preventDefault();
      drag = { mode: "pan", origin: at, translation: [tx, ty] };
      svg.style.cursor = "grabbing";
      return;
    }
    const id = el.closest("[data-item]")?.getAttribute("data-item");
    const hit = drawing.items.find((item) => item.id === id);
    const corner = el
      .closest("[data-corner]")
      ?.getAttribute("data-corner") as Corner | null;
    if (tool === "eraser") {
      drag = { mode: "erase", before: snapshot() };
      erase(id);
      return;
    }
    if (tool === "text") {
      const item = generate("text", p);
      item.fontSize = 32;
      e.preventDefault();
      editText(item, true);
      return;
    }
    if (tool === "select") {
      const resizeItem = corner && selected();
      if (resizeItem && !resizeItem.locked && corner) {
        drag = {
          mode: "resize",
          before: snapshot(),
          item: copy(resizeItem),
          corner,
        };
        return;
      }
      if (
        !e.shiftKey &&
        lastTap &&
        lastTap.id === (hit?.id || "") &&
        performance.now() - lastTap.time < 450 &&
        distance(at, lastTap.at) < 12 &&
        (!hit || (!hit.locked && hit.text !== undefined))
      ) {
        e.preventDefault();
        lastTap = null;
        const item = hit || generate("text", p);
        if (!hit) item.fontSize = 32;
        editText(item, !hit);
        return;
      }
      lastTap = e.shiftKey ? null : { id: hit?.id || "", time: performance.now(), at };
      if (!hit) {
        drag = { mode: "marquee", origin: p, end: p, previous: selectedIds, extend: e.shiftKey };
        updateMarquee(drag, p);
      } else if (e.shiftKey) {
        if (selectedIds.has(hit.id)) selectedIds.delete(hit.id);
        else selectedIds.add(hit.id);
      } else {
        if (!selectedIds.has(hit.id)) selectOnly(hit);
        if (!hit.locked) {
          drag = {
            mode: "move", origin: p, before: snapshot(),
            positions: editableSelection().map((item) => ({ item, x: item.x, y: item.y })),
          };
        }
      }
      drawSelection();
      announce();
      return;
    }
    const before = snapshot(),
      item = generate(tool, p);
    if (["line", "arrow", "draw"].includes(tool))
      item.points = [
        [0, 0],
        [0, 0],
      ];
    drawing.items.push(item);
    drag = { mode: "create", origin: p, before, item, trail: [p] };
    repaint();
  });
  svg.addEventListener("pointermove", (e) => {
    if (!contacts.has(e.pointerId)) return;
    const at = point(e);
    contacts.set(e.pointerId, at);
    if (lastTap && distance(at, lastTap.at) > 12) lastTap = null;
    if (pinch && contacts.size >= 2) {
      const [a, b] = [...contacts.values()];
      scale = clamp((pinch.scale * distance(a, b)) / pinch.distance, 0.01, 8);
      tx = (a[0] + b[0]) / 2 - pinch.anchor[0] * scale;
      ty = (a[1] + b[1]) / 2 - pinch.anchor[1] * scale;
      applyCamera();
      drawSelection();
      announce();
      return;
    }
    if (!drag || activePointer !== e.pointerId) return;
    if (drag.mode === "pan") {
      tx = drag.translation[0] + at[0] - drag.origin[0];
      ty = drag.translation[1] + at[1] - drag.origin[1];
      applyCamera();
      return;
    }
    if (drag.mode === "erase") {
      const under = document.elementFromPoint(e.clientX, e.clientY);
      erase(under?.closest("[data-item]")?.getAttribute("data-item"));
      return;
    }
    const p = world(at);
    if (drag.mode === "create") {
      if (
        e.shiftKey &&
        ["rectangle", "diamond", "ellipse"].includes(drag.item.kind)
      ) {
        const dx = p[0] - drag.origin[0],
          dy = p[1] - drag.origin[1],
          extent = Math.max(Math.abs(dx), Math.abs(dy));
        p[0] = drag.origin[0] + Math.sign(dx || 1) * extent;
        p[1] = drag.origin[1] + Math.sign(dy || 1) * extent;
      } else if (e.shiftKey && ["arrow", "line"].includes(drag.item.kind)) {
        const dx = p[0] - drag.origin[0],
          dy = p[1] - drag.origin[1],
          length = Math.hypot(dx, dy);
        const angle =
          (Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) * Math.PI) / 4;
        p[0] = drag.origin[0] + length * Math.cos(angle);
        p[1] = drag.origin[1] + length * Math.sin(angle);
      }
      updateShape(drag, p);
    } else if (drag.mode === "marquee") {
      updateMarquee(drag, p);
      return;
    } else if (drag.mode === "move") {
      const dx = p[0] - drag.origin[0], dy = p[1] - drag.origin[1];
      for (const { item, x, y } of drag.positions) {
        item.x = x + dx;
        item.y = y + dy;
      }
    } else {
      const item = selected();
      if (!item) return;
      resize(item, drag.item, p, drag.corner, e.shiftKey);
    }
    repaint();
  });
  function finishPointer(e: PointerEvent, cancelled: boolean) {
    contacts.delete(e.pointerId);
    if (pinch) {
      if (contacts.size < 2) pinch = null;
      activePointer = null;
      return;
    }
    if (activePointer !== e.pointerId) return;
    if (cancelled) {
      cancelDrag();
      svg.style.cursor = "";
      return;
    }
    const d = drag;
    drag = null;
    activePointer = null;
    if (!d) return;
    if (d.mode === "pan") {
      svg.style.cursor = space ? "grab" : "";
      return;
    }
    if (d.mode === "marquee") {
      updateMarquee(d, world(point(e)));
      announce();
      return;
    }
    if (d.mode === "create") {
      const item = d.item;
      if (item.w < 4 / scale && item.h < 4 / scale) {
        if (item.kind === "draw")
          item.points = [
            [0, 0],
            [1, 1],
          ];
        else if (item.kind === "arrow" || item.kind === "line") {
          item.w = 120;
          item.h = 1;
          item.points = [
            [0, 0],
            [120, 0],
          ];
        } else {
          item.w = 120;
          item.h = 82;
        }
      }
      if (item.kind !== "draw") {
        selectOnly(item);
        tool = "select";
      }
    }
    render();
    record(d.before);
  }
  svg.addEventListener("pointerup", (e) => finishPointer(e, false));
  svg.addEventListener("pointercancel", (e) => finishPointer(e, true));
  svg.addEventListener(
    "wheel",
    (e) => {
      e.preventDefault();
      textarea?.blur();
      const unit =
        e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? svg.clientHeight : 1;
      if (e.ctrlKey || e.metaKey)
        zoomAt(scale * Math.exp(-e.deltaY * unit * 0.008), point(e));
      else {
        tx -= (e.shiftKey && !e.deltaX ? e.deltaY : e.deltaX) * unit;
        ty -= (e.shiftKey && !e.deltaX ? 0 : e.deltaY) * unit;
        applyCamera();
      }
    },
    { passive: false },
  );
  const shortcut: Record<string, string> = {
    "1": "select",
    "2": "rectangle",
    "3": "diamond",
    "4": "ellipse",
    "5": "arrow",
    "6": "line",
    "7": "draw",
    "8": "text",
    "0": "eraser",
    v: "select",
    h: "hand",
    r: "rectangle",
    d: "diamond",
    o: "ellipse",
    a: "arrow",
    l: "line",
    p: "draw",
    t: "text",
    e: "eraser",
  };
  function isTextTarget(target: EventTarget | null) {
    return (target as Element)?.closest?.("input,textarea,select,[contenteditable=true]");
  }
  for (const action of ["copy", "cut", "paste"] as const) {
    window.addEventListener(action, (event) => {
      if (isTextTarget(event.target) || document.querySelector("dialog[open]") || drag || pinch) return;
      const data = event.clipboardData;
      if (!data) return;
      if (action === "paste") {
        if (pasteSelection(data.getData("text/plain"))) event.preventDefault();
      } else {
        const text = copySelection(action === "cut");
        if (!text) return;
        data.setData("text/plain", text);
        event.preventDefault();
      }
    });
  }
  window.addEventListener("keydown", (e) => {
    if (
      (e.target as Element)?.closest?.(
        "input,textarea,select,[contenteditable=true],[role=dialog]",
      ) ||
      document.querySelector("dialog[open]") ||
      e.defaultPrevented
    )
      return;
    const key = e.key.toLowerCase(),
      mod = e.ctrlKey || e.metaKey;
    if (e.key === "Escape") {
      cancelDrag();
      selectOnly();
      setTool("select");
      return;
    }
    if (drag || pinch) return;
    let recognized = true;
    if (mod && key === "z") command(e.shiftKey ? "redo" : "undo");
    else if (mod && key === "y") command("redo");
    else if (mod && key === "d") command("duplicate");
    else if (mod && key === "s") command("export-json");
    else if (mod || e.altKey) recognized = false;
    else if (key === "delete" || key === "backspace") command("delete");
    else if (
      key === "enter" && selected()?.text !== undefined &&
      !(e.target as Element)?.closest?.("button,a")
    ) {
      const item = selected()!;
      if (!item.locked) editText(item, false);
    }
    else if (key === " " && !(e.target as Element)?.closest?.("button,a")) {
      space = true;
      svg.style.cursor = "grab";
    } else if (key === "+" || key === "=") command("zoom-in");
    else if (key === "-") command("zoom-out");
    else if (key === "f") command("fit");
    else if (key in shortcut) setTool(shortcut[key]);
    else if (key.startsWith("arrow") && selectedIds.size) {
      const before = snapshot(),
        step = e.shiftKey ? 10 : 1;
      for (const item of editableSelection()) {
        if (key === "arrowleft") item.x -= step;
        else if (key === "arrowright") item.x += step;
        else if (key === "arrowup") item.y -= step;
        else if (key === "arrowdown") item.y += step;
      }
      render();
      record(before);
    } else recognized = false;
    if (recognized) e.preventDefault();
  });
  window.addEventListener("keyup", (e) => {
    if (e.code === "Space") {
      space = false;
      svg.style.cursor = "";
    }
  });
  window.addEventListener("blur", () => {
    space = false;
    svg.style.cursor = "";
    contacts.clear();
    pinch = null;
    if (drag) cancelDrag();
  });
  let previousSize = [svg.clientWidth, svg.clientHeight];
  new ResizeObserver(() => {
    const w = svg.clientWidth,
      h = svg.clientHeight;
    if (w !== previousSize[0] || h !== previousSize[1]) {
      previousSize = [w, h];
      fit(true);
    }
  }).observe(svg);
  render();
  fit(true);
  announce();
  return {
    setTool,
    selectForContext,
    setStyle,
    command,
    setTitle,
    importFile,
    addItem,
    getState,
  };
}

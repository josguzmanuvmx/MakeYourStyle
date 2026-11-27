import { initialItems, renderItem, type Item } from "./scene";

type Point = [number, number];
type Corner = "nw" | "ne" | "sw" | "se";
type Style = Pick<Item, "stroke" | "fill" | "strokeWidth" | "opacity"> & {
  dash: string;
};
type Drawing = { title: string; items: Item[] };
type Drag =
  | { mode: "pan"; origin: Point; translation: Point }
  | { mode: "erase"; before: string }
  | {
      mode: "move" | "resize";
      origin: Point;
      before: string;
      item: Item;
      corner?: Corner;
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
    const halfW =
      (Math.abs(Math.cos(a)) * item.w + Math.abs(Math.sin(a)) * item.h) / 2 +
      item.strokeWidth;
    const halfH =
      (Math.abs(Math.sin(a)) * item.w + Math.abs(Math.cos(a)) * item.h) / 2 +
      item.strokeWidth;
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

function itemGroup(item: Item, interactive: boolean) {
  const g = svgElement("g", {
    transform: `translate(${item.x} ${item.y}) rotate(${item.rotation || 0} ${item.w / 2} ${item.h / 2})`,
    opacity: item.opacity,
  });
  g.innerHTML = renderItem(item);
  if (interactive) {
    g.setAttribute("data-item", item.id);
    if (["arrow", "line", "draw", "connector"].includes(item.kind)) {
      const original = g.querySelector("path,polyline,line");
      if (original) {
        const hit = original.cloneNode(true) as SVGElement;
        for (const key of [
          "style",
          "stroke-dasharray",
          "marker-end",
          "marker-start",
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
  let drawing: Drawing = { title: "Mapa de ideas", items: copy(initialItems) };
  let grid = true;
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved) {
      const value = JSON.parse(saved);
      drawing = readDrawing(value);
      grid = value.grid !== false;
    }
  } catch {
    /* Start with the editable example if storage is inaccessible or corrupt. */
  }
  let tool = "select",
    selectedId: string | null = null;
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
  const selected = () => drawing.items.find((item) => item.id === selectedId);
  const snapshot = () => JSON.stringify(drawing);
  const point = (e: { clientX: number; clientY: number }): Point => {
    const rect = svg.getBoundingClientRect();
    return [e.clientX - rect.left, e.clientY - rect.top];
  };
  const world = (p: Point): Point => [(p[0] - tx) / scale, (p[1] - ty) / scale];
  const error = (message: string) =>
    window.dispatchEvent(new CustomEvent("editor:error", { detail: message }));
  function getState() {
    const item = selected();
    const style: Style = item
      ? {
          stroke: item.stroke,
          fill: item.fill,
          strokeWidth: item.strokeWidth,
          opacity: item.opacity,
          dash: item.dash || "solid",
        }
      : { ...nextStyle };
    return {
      tool,
      style,
      zoom: Math.round(scale * 100),
      canUndo: !!undo.length,
      canRedo: !!redo.length,
      title: drawing.title,
      selected: item ? copy(item) : null,
      grid,
      saved: !saveWarning,
      count: drawing.items.length,
    };
  }
  function announce() {
    svg.dataset.tool = tool;
    workspace.dataset.grid = String(grid);
    window.dispatchEvent(
      new CustomEvent("editor:change", { detail: getState() }),
    );
  }
  function save() {
    try {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({ version: 1, grid, ...drawing }),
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
    workspace.style.setProperty("--grid-x", `${tx}px`);
    workspace.style.setProperty("--grid-y", `${ty}px`);
  }
  function drawSelection() {
    const item = selected();
    overlay.replaceChildren();
    if (!item || textarea) return;
    const group = svgElement("g", {
      transform: `translate(${item.x} ${item.y}) rotate(${item.rotation || 0} ${item.w / 2} ${item.h / 2})`,
    });
    const m = 5 / scale,
      size = 7 / scale;
    group.append(
      svgElement("rect", {
        x: -m,
        y: -m,
        width: item.w + 2 * m,
        height: item.h + 2 * m,
        rx: 1.5 / scale,
        fill: "none",
        stroke: "#8060de",
        "stroke-width": 1.4 / scale,
        "pointer-events": "none",
      }),
    );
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
    overlay.append(group);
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
    const mobile = width <= 760;
    const left = mobile ? 12 : 264,
      right = mobile ? 12 : 26;
    const top = mobile ? 75 : 85,
      bottom = mobile ? 76 : 62;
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
    if (tool !== "select") selectedId = null;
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
    else return;
    const before = snapshot(),
      item = selected();
    nextStyle = { ...nextStyle, ...patch };
    if (item) Object.assign(item, patch);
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
    textarea?.blur();
    const before = snapshot(),
      input = document.createElement("textarea"),
      rect = svg.getBoundingClientRect();
    const fontSize = item.fontSize || (item.kind === "title" ? 54 : 29);
    selectedId = fresh ? null : item.id;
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
          selectedId = item.id;
        } else if (!cancelled && !fresh && item.kind === "text") {
          drawing.items = drawing.items.filter((el) => el.id !== item.id);
          selectedId = null;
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
    selectedId = null;
    render();
    save();
    announce();
  }
  function cancelDrag() {
    if (drag && drag.mode !== "pan") {
      drawing = JSON.parse(drag.before);
      if (!selected()) selectedId = null;
      render();
    }
    drag = null;
    activePointer = null;
    announce();
  }
  function erase(id: string | null | undefined) {
    if (!id) return;
    const index = drawing.items.findIndex((item) => item.id === id);
    if (index < 0) return;
    drawing.items.splice(index, 1);
    render();
  }
  function runSelection(name: string) {
    const item = selected();
    if (!item) return;
    const before = snapshot(),
      i = drawing.items.indexOf(item);
    if (name === "delete") {
      drawing.items.splice(i, 1);
      selectedId = null;
    } else if (name === "duplicate") {
      const other = {
        ...copy(item),
        id: uid(),
        x: item.x + 18,
        y: item.y + 18,
      };
      drawing.items.splice(i + 1, 0, other);
      selectedId = other.id;
    } else {
      const last = drawing.items.length - 1;
      const destinations: Record<string, number> = {
        front: last,
        back: 0,
        forward: Math.min(last, i + 1),
        backward: Math.max(0, i - 1),
      };
      if (!(name in destinations)) return;
      drawing.items.splice(i, 1);
      drawing.items.splice(destinations[name], 0, item);
    }
    render();
    record(before);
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
    selectedId = null;
    tool = "select";
    render();
    fit();
    record(before);
  }
  function addItem(template: Item) {
    textarea?.blur();
    const before = snapshot();
    const left = svg.clientWidth > 760 ? 245 : 0;
    const center = world([(svg.clientWidth + left) / 2, svg.clientHeight / 2]);
    const item = {
      ...copy(template),
      id: uid(),
      x: center[0] - template.w / 2,
      y: center[1] - template.h / 2,
    };
    drawing.items.push(item);
    selectedId = item.id;
    tool = "select";
    render();
    record(before);
  }
  function command(name: string) {
    textarea?.blur();
    if (name === "grid") {
      grid = !grid;
      save();
      announce();
    } else if (name === "fit") fit();
    else if (name === "zoom-in" || name === "zoom-out") {
      const left = svg.clientWidth > 760 ? 245 : 0;
      zoomAt(scale * (name === "zoom-in" ? 1.25 : 0.8), [
        (svg.clientWidth + left) / 2,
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
      selectedId = null;
      tool = "select";
      render();
      fit(true);
      record(before);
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
      if (resizeItem && corner) {
        drag = {
          mode: "resize",
          origin: p,
          before: snapshot(),
          item: copy(resizeItem),
          corner,
        };
        return;
      }
      selectedId = hit?.id || null;
      if (
        lastTap &&
        lastTap.id === (hit?.id || "") &&
        performance.now() - lastTap.time < 450 &&
        distance(at, lastTap.at) < 12 &&
        (!hit || hit.text !== undefined)
      ) {
        e.preventDefault();
        lastTap = null;
        const item = hit || generate("text", p);
        if (!hit) item.fontSize = 32;
        editText(item, !hit);
        return;
      }
      lastTap = { id: hit?.id || "", time: performance.now(), at };
      if (hit)
        drag = { mode: "move", origin: p, before: snapshot(), item: copy(hit) };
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
    } else {
      const item = selected();
      if (!item) return;
      if (drag.mode === "move") {
        item.x = drag.item.x + p[0] - drag.origin[0];
        item.y = drag.item.y + p[1] - drag.origin[1];
      } else resize(item, drag.item, p, drag.corner!, e.shiftKey);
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
        selectedId = item.id;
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
      selectedId = null;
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
    else if (key === "enter" && selected()?.text !== undefined)
      editText(selected()!, false);
    else if (key === " " && !(e.target as Element)?.closest?.("button,a")) {
      space = true;
      svg.style.cursor = "grab";
    } else if (key === "+" || key === "=") command("zoom-in");
    else if (key === "-") command("zoom-out");
    else if (key === "g") command("grid");
    else if (key === "f") command("fit");
    else if (key in shortcut) setTool(shortcut[key]);
    else if (key.startsWith("arrow") && selected()) {
      const before = snapshot(),
        item = selected()!,
        step = e.shiftKey ? 10 : 1;
      if (key === "arrowleft") item.x -= step;
      else if (key === "arrowright") item.x += step;
      else if (key === "arrowup") item.y -= step;
      else if (key === "arrowdown") item.y += step;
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
    setStyle,
    command,
    setTitle,
    importFile,
    addItem,
    getState,
  };
}

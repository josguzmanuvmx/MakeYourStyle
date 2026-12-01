export const strokePresets = [
  { id: "classic", label: "Clásico" },
  { id: "artist", label: "Artista" },
  { id: "architect", label: "Arquitecto" },
  { id: "cartoon", label: "Caricatura" },
  { id: "pencil", label: "Lápiz" },
  { id: "marker", label: "Marcador" },
] as const;

export type StrokePreset = (typeof strokePresets)[number]["id"];

export type Item = {
  id: string;
  kind: string;
  locked?: boolean;
  flipX?: boolean;
  flipY?: boolean;
  x: number;
  y: number;
  w: number;
  h: number;
  stroke: string;
  fill: string;
  strokeWidth: number;
  strokePreset?: StrokePreset;
  roundness?: number;
  opacity: number;
  dash?: string;
  text?: string;
  points?: [number, number][];
  variant?: string;
  rotation?: number;
  fontSize?: number;
};

const ink = "#292732";
const paper = "none";
const hand = "Caveat, 'Segoe Print', 'Comic Sans MS', cursive";
const maxBend = 7.5;

type StrokeAppearance = {
  width: number;
  cap: "round" | "square" | "butt";
  join: "round" | "bevel" | "miter";
  opacity?: number;
  smooth?: boolean;
  bend?: number;
  accent?: { x: number; y: number; opacity: number; dash?: string };
};

const strokeAppearances: Record<StrokePreset, StrokeAppearance> = {
  classic: { width: 1, cap: "round", join: "round" },
  artist: {
    width: 1.15,
    cap: "round",
    join: "round",
    smooth: true,
    bend: 0.014,
    accent: { x: 1.5, y: -1.2, opacity: 0.42 },
  },
  architect: { width: 0.7, cap: "butt", join: "miter" },
  cartoon: { width: 2.25, cap: "round", join: "round", smooth: true, bend: 0.032 },
  pencil: {
    width: 0.68,
    cap: "round",
    join: "bevel",
    opacity: 0.67,
    bend: -0.008,
    accent: { x: -0.6, y: 0.9, opacity: 0.34, dash: "2 1.5 5 1" },
  },
  marker: { width: 3.5, cap: "square", join: "bevel", opacity: 0.52, smooth: true },
};

export function isStrokePreset(value: unknown): value is StrokePreset {
  return strokePresets.some(({ id }) => id === value);
}

export function supportsStrokePreset(kind: string) {
  return kind !== "title" && kind !== "text";
}

export function supportsRoundness(kind: string) {
  return kind === "rectangle" || kind === "diamond";
}

export function cornerRoundness(item: Item) {
  if (item.roundness !== undefined) return Math.min(100, Math.max(0, item.roundness));
  if (item.kind !== "rectangle") return 0;
  const shortSide = Math.max(0.01, Math.min(item.w, item.h));
  return Math.min(3, shortSide / 8) * 200 / shortSide;
}

export function strokePadding(item: Item) {
  const appearance = strokeAppearances[item.strokePreset ?? "classic"];
  const accent = appearance.accent;
  const bend = Math.min(maxBend, Math.hypot(item.w, item.h) * Math.abs(appearance.bend ?? 0));
  return Math.max(1, appearance.width) * item.strokeWidth +
    (accent ? Math.max(Math.abs(accent.x), Math.abs(accent.y)) : 0) + bend / 2;
}

function makeItem(
  id: string,
  kind: string,
  x: number,
  y: number,
  w: number,
  h: number,
  options: Partial<Item> = {},
): Item {
  return {
    id,
    kind,
    x,
    y,
    w,
    h,
    stroke: ink,
    fill: paper,
    strokeWidth: 2.4,
    opacity: 1,
    ...options,
  };
}

export const initialItems: Item[] = [
  makeItem("map-title", "title", 270, 18, 360, 83, {
    text: "Mapa de ideas",
    fontSize: 67,
    rotation: -2,
    fill: "#d8cbff",
  }),
  makeItem("title-star", "spark", 238, 28, 29, 36, {
    variant: "star",
    fill: "#fcd975",
    strokeWidth: 2.2,
    rotation: -13,
  }),
  makeItem("title-rays", "spark", 628, 17, 36, 32, {
    variant: "rays",
    stroke: "#8570bc",
    strokeWidth: 3,
    rotation: 7,
  }),
  makeItem("branch-left", "connector", 176, 221, 185, 110, { variant: "left" }),
  makeItem("branch-center", "connector", 440, 243, 21, 81, {
    variant: "center",
  }),
  makeItem("branch-right", "connector", 539, 221, 185, 110, {
    variant: "right",
  }),
  makeItem("main-idea", "idea", 314, 139, 272, 107, {
    text: "Mi gran idea",
    fontSize: 46,
    fill: "#d8c9fc",
    rotation: -2,
  }),
  makeItem("yellow-note", "note", 61, 349, 223, 154, {
    text: "Explorar\nBuscar inspiración",
    variant: "explore",
    fill: "#fff0a9",
    rotation: -5,
  }),
  makeItem("mint-note", "note", 339, 337, 223, 154, {
    text: "Conectar\nUnir los puntos",
    variant: "connect",
    fill: "#ccebd9",
    rotation: 2,
  }),
  makeItem("pink-note", "note", 616, 350, 223, 154, {
    text: "Crear\nDarle forma",
    variant: "create",
    fill: "#fad1dc",
    rotation: -3,
  }),
];

function safeText(text: string) {
  return text.replace(/[&<>"']/g, (character) => {
    const entities: Record<string, string> = {
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&apos;",
    };
    return entities[character];
  });
}

function safePaint(value: string, fallback: string) {
  return /^(?:#[\da-f]{3,8}|[a-z]+|(?:rgb|rgba|hsl|hsla)\([\d.,+%\s/-]+\))$/i.test(
    value,
  )
    ? value
    : fallback;
}

function number(value: number | undefined, fallback: number) {
  return value !== undefined && Number.isFinite(value) ? value : fallback;
}

function dashPattern(value: string | undefined) {
  if (value === "dashed" || value === "dash") return "9 6";
  if (value === "dotted" || value === "dot") return "1 6";
  if (value && /^[\d.,\s]+$/.test(value)) return value;
  return "none";
}

function widthFor(text: string, nominal: number, maxWidth: number) {
  return Math.min(nominal, maxWidth / Math.max(1, [...text].length * 0.43));
}

function title(item: Item, color: string, fill: string) {
  const label = item.text ?? "";
  const size = widthFor(label, number(item.fontSize, 67), 354);
  return `<path d="M36 72 C95 64 217 65 287 67 Q319 68 329 72 C244 71 145 75 56 78 Q31 78 36 72Z" fill="${fill}" />
    <path d="M71 80 Q183 70 291 75" stroke="${fill}" stroke-width="2.2" fill="none" />
    <text x="180" y="60" text-anchor="middle" font-family="${hand}" font-size="${size}" font-weight="700" fill="${color}">${safeText(label)}</text>`;
}

type PaintBorder = (path: string) => string;

function idea(item: Item, color: string, fill: string, paintBorder: PaintBorder) {
  const label = item.text ?? "";
  const size = widthFor(label, number(item.fontSize, 46), 237);
  return `<path d="M266 52 C269 78 219 100 151 104 C84 108 14 93 6 64 C-4 35 49 9 112 4 C181 -3 259 12 266 52Z" fill="${fill}" transform="translate(1.5 2)" />
    ${paintBorder("M267 51 C272 80 211 102 145 103 C74 106 11 90 6 62 C0 33 48 10 113 5 C184 0 259 14 267 51Z")}
    <path d="M14 76 C39 102 99 108 154 104 M215 14 Q234 18 249 28" fill="none" stroke="${color}" stroke-width="1.15" opacity=".65" />
    <text x="136" y="67" text-anchor="middle" font-family="${hand}" font-size="${size}" font-weight="700" fill="${color}">${safeText(label)}</text>`;
}

// Each illustration uses a 52 by 47 drawing area and inherits the note's ink.
const illustrations: Record<string, string> = {
  explore: `<path d="M17 27 C7 18 14 6 24 6 C37 4 42 18 34 26 C30 29 30 33 30 35 L20 35 Q21 31 17 27Z" fill="#ffd15c"/>
    <path d="M20 35 Q25 37 30 35 M20 39 L30 39 M23 42 Q26 45 29 41 M23 33 L21 22 Q24 25 26 20 Q27 24 30 20 L27 33" />
    <path d="M24 1 L24 -2 M8 7 L5 4 M5 18 L1 18 M10 29 L6 31 M40 7 L43 4 M44 17 L49 16 M40 28 L44 31" />`,
  connect: `<path d="M25 39 Q27 27 25 20 M25 30 Q19 23 14 21 M26 23 Q31 17 35 14"/>
    <path d="M24 26 C13 29 6 20 6 14 C16 13 26 16 24 26Z" fill="#91c4a3"/>
    <path d="M27 20 C24 11 33 5 43 5 C42 15 36 22 27 20Z" fill="#a5d1a7"/>
    <path d="M13 19 Q19 21 24 26 M27 20 Q31 15 36 12 M14 40 Q25 35 36 40 M19 43 Q26 41 32 42" />`,
  create: `<path d="M19 25 Q18 19 24 13 Q31 5 42 4 Q43 15 35 24 Q30 30 25 31Z" fill="#ffe8e8"/>
    <path d="M20 20 Q12 19 9 28 L18 27 M31 29 Q31 37 22 40 L23 31Z" fill="#ec8da6"/>
    <path d="M18 30 Q13 32 11 38 Q16 37 20 34 M15 35 L8 42 M10 29 L6 32" />
    <path d="M28 14 C31 10 36 12 35 16 C34 20 28 20 28 16Z" fill="#f5acc2"/>
    <path d="M45 24 L46 28 M43.5 26 L47.5 26 M13 8 L14 11 M12 9.5 L15 9.5" stroke-width="1.4" />`,
};

function stickyNote(item: Item, color: string, paintBorder: PaintBorder) {
  const [heading = "", ...lines] = (item.text ?? "").split("\n");
  const description = lines.join(" ");
  const picture = illustrations[item.variant ?? ""] ?? illustrations.explore;
  const headingSize = widthFor(heading, number(item.fontSize, 40), 191);
  // The torn ends and short pencil marks keep the masking tape legible on every pastel.
  return `<path d="M4 5 Q107 2 220 4 L219 149 Q123 153 4 151Z" fill="#30293c" opacity=".09" transform="translate(3 4)"/>
    ${paintBorder("M2 3 C66 1 142 4 219 2 Q220 72 219 149 Q115 152 3 150 Q4 68 2 3Z")}
    <path d="M6 150 Q89 153 153 151 M219 75 Q222 113 220 144" fill="none" stroke="${color}" stroke-width=".9" opacity=".6" />
    <g transform="translate(79 -10) rotate(-3 31 9)">
      <path d="M1 2 L61 1 L59 5 L62 8 L59 10 L61 13 L60 17 L0 18 L2 14 L0 12 L2 9 L0 7 L2 5Z" fill="#f6ecd7" fill-opacity=".9" stroke="#a79b87" stroke-width=".9" />
      <path d="M8 5 L7 14 M14 4 L13 15 M49 4 L48 13 M54 5 L53 13" fill="none" stroke="#c2b6a2" stroke-width=".7" />
    </g>
    <g transform="translate(88 22)" fill="none" stroke="${color}" stroke-width="2.05">${picture}</g>
    <text x="111" y="98" text-anchor="middle" font-family="${hand}" font-weight="700" font-size="${headingSize}" fill="${color}">${safeText(heading)}</text>
    <text x="111" y="126" text-anchor="middle" font-family="${hand}" font-weight="500" font-size="${widthFor(description, 24, 197)}" fill="${color}">${safeText(description)}</text>`;
}

function connector(variant: string | undefined) {
  if (variant === "center") {
    return '<path d="M10 2 C7 24 15 46 11 77 M3 67 Q7 71 11 77 L19 67" />';
  }
  if (variant === "right") {
    return '<path d="M2 2 C23 36 91 23 130 48 C155 62 173 82 180 106 M165 99 L180 106 Q184 98 182 88" />';
  }
  return '<path d="M183 2 C157 35 96 24 55 49 C32 62 12 83 5 106 M3 89 Q2 99 5 106 L20 98" />';
}

type Point = [number, number];

function bendTo(start: Point, end: Point, bend: number, phase = 0) {
  const dx = end[0] - start[0];
  const dy = end[1] - start[1];
  const length = Math.hypot(dx, dy);
  if (!bend || !length) return `L${end.join(" ")}`;
  const offset = Math.sign(bend) * Math.min(maxBend, length * Math.abs(bend)) +
    phase * Math.min(2.6, length * 0.02);
  const cx = (start[0] + end[0]) / 2 - dy / length * offset;
  const cy = (start[1] + end[1]) / 2 + dx / length * offset;
  return `Q${cx} ${cy} ${end.join(" ")}`;
}

function straightIfNearlyStraight(points: Point[]) {
  const start = points[0];
  const end = points.at(-1)!;
  const dx = end[0] - start[0];
  const dy = end[1] - start[1];
  const squareLength = dx * dx + dy * dy;
  if (!squareLength) return points;
  const tolerance = Math.min(3, Math.sqrt(squareLength) * 0.05);
  const nearLine = points.every(([x, y]) => {
    const ratio = ((x - start[0]) * dx + (y - start[1]) * dy) / squareLength;
    const clamped = Math.max(0, Math.min(1, ratio));
    return Math.hypot(x - start[0] - clamped * dx, y - start[1] - clamped * dy) <= tolerance;
  });
  return nearLine ? [start, end] : points;
}

function smoothPath(points: Point[], phase = 0) {
  const [x, y] = points[0];
  const commands = [`M${x} ${y}`];
  for (let index = 1; index < points.length - 1; index++) {
    const [px, py] = points[index];
    const [nx, ny] = points[index + 1];
    const [previousX, previousY] = points[index - 1];
    const dx = nx - previousX;
    const dy = ny - previousY;
    const length = Math.hypot(dx, dy);
    const shift = phase * Math.min(1.15, length * 0.18) / (length || 1);
    const x = px - dy * shift;
    const y = py + dx * shift;
    commands.push(`Q${x} ${y} ${(x + nx) / 2} ${(y + ny) / 2}`);
  }
  commands.push(`L${points.at(-1)!.join(" ")}`);
  return commands.join(" ");
}

function polygonPath(vertices: Point[], radius: number, bend: number, phase: number) {
  const towards = (corner: Point, adjacent: Point): Point => {
    const dx = adjacent[0] - corner[0];
    const dy = adjacent[1] - corner[1];
    const fraction = Math.min(0.5, radius / Math.hypot(dx, dy));
    return [corner[0] + dx * fraction, corner[1] + dy * fraction];
  };
  const corners = vertices.map((vertex, index) => ({
    entry: towards(vertex, vertices[(index + 3) % 4]),
    exit: towards(vertex, vertices[(index + 1) % 4]),
  }));
  return `M${corners[0].entry.join(" ")}` + corners.map(({ entry, exit }, index) => {
    const next = corners[(index + 1) % 4];
    const corner = radius ? `Q${vertices[index].join(" ")} ${exit.join(" ")}` : "";
    const direction = index % 2 ? -1 : 1;
    return corner + bendTo(radius ? exit : entry, next.entry, bend * direction, phase * direction);
  }).join("") + "Z";
}

type PathForPhase = (phase: number) => string;

function pathMotion(path: PathForPhase, animate: boolean) {
  if (!animate) return "";
  return ` data-ink-sway="" style="--ink-left:path('${path(-1)}');--ink-right:path('${path(1)}')"`;
}

function sketchDrawing(item: Item, width: number, height: number, lineWidth: number, appearance: StrokeAppearance, animate: boolean) {
  const points = (item.points ?? []).map(([x, y]): [number, number] => [
    number(x, 0),
    number(y, 0),
  ]);
  if (points.length === 0) points.push([0, 0], [width, height]);
  const [startX, startY] = points[0];
  const [endX, endY] = points[points.length - 1];
  if (
    points.length === 1 ||
    points.every(([x, y]) => x === startX && y === startY)
  ) {
    return `<circle cx="${startX}" cy="${startY}" r="${Math.max(0.5, lineWidth / 2)}" fill="currentColor" stroke="none"/>`;
  }
  const architect = item.strokePreset === "architect";
  const trail = architect ? straightIfNearlyStraight(points) : points;
  if (item.kind === "draw" && trail.length > 2) {
    if (appearance.smooth) {
      const path = (phase: number) => smoothPath(trail, phase);
      return `<path d="${path(0)}"${pathMotion(path, animate)} fill="none"/>`;
    }
    return `<polyline points="${trail.map((point) => point.join(",")).join(" ")}" fill="none"/>`;
  }
  const path: PathForPhase = (phase) =>
    `M${startX} ${startY}${bendTo([startX, startY], [endX, endY], appearance.bend ?? 0, phase)}`;
  const shaft = `<path d="${path(0)}"${pathMotion(path, animate)} fill="none"/>`;
  if (item.kind !== "arrow" && item.kind !== "connector") return shaft;
  const angle = Math.atan2(endY - startY, endX - startX);
  const headLength = Math.min(
    Math.hypot(endX - startX, endY - startY) * 0.5,
    12 + number(item.strokeWidth, 2.4),
  );
  const wing = (direction: number) =>
    `${endX - headLength * Math.cos(angle + direction)},${endY - headLength * Math.sin(angle + direction)}`;
  return (
    shaft +
    `<polyline points="${wing(-0.48)} ${endX},${endY} ${wing(0.48)}" stroke-dasharray="none" fill="none"/>`
  );
}

export function renderItem(item: Item, animate = false): string {
  const w = Math.max(0.01, number(item.w, 100));
  const h = Math.max(0.01, number(item.h, 60));
  const color = safePaint(item.stroke, ink);
  const fill = safePaint(item.fill, paper);
  const appearance = strokeAppearances[item.strokePreset ?? "classic"];
  const cartoon = animate && item.strokePreset === "cartoon";
  const width = Math.max(0, number(item.strokeWidth, 2.4) * appearance.width);
  const dash = dashPattern(item.dash);
  const group = `stroke-linecap="${appearance.cap}" stroke-linejoin="${appearance.join}" stroke-width="${width}" stroke-dasharray="${dash}" stroke-opacity="${appearance.opacity ?? 1}"`;
  const pulse = cartoon && width > 0
    ? ` data-ink-pulse="" style="--ink-thin:${width * 0.94}px;--ink-thick:${width * 1.06}px"`
    : "";
  const accent = (markup: string) => {
    const extra = appearance.accent;
    if (!extra || width === 0) return "";
    return `<g transform="translate(${extra.x} ${extra.y})" stroke-width="${width * 0.68}" stroke-opacity="${extra.opacity}" stroke-dasharray="${extra.dash && dash === "none" ? extra.dash : dash}" pointer-events="none">${markup}</g>`;
  };
  const outline = (tag: string, geometry: string, sway = "") =>
    `<g ${group} stroke="${color}"><${tag} ${geometry}${sway || pulse} fill="${fill}"/>${accent(`<${tag} ${geometry} fill="none"/>`)}</g>`;
  const paintBorder: PaintBorder = (path) => outline("path", `d="${path}"`);
  const polygon = (vertices: Point[], radius: number) => {
    const bend = appearance.bend ?? 0;
    const path: PathForPhase = (phase) => polygonPath(vertices, radius, bend, phase);
    return outline("path", `d="${path(0)}"`, pathMotion(path, cartoon));
  };
  const art = (vw: number, vh: number, inside: string) =>
    `<svg width="${w}" height="${h}" viewBox="0 0 ${vw} ${vh}" preserveAspectRatio="none" overflow="visible" ${group}>${inside}</svg>`;
  switch (item.kind) {
    case "title":
      return art(360, 83, title(item, color, fill));
    case "idea":
      return art(272, 107, idea(item, color, fill, paintBorder));
    case "note":
      return art(223, 154, stickyNote(item, color, paintBorder));
    case "connector": {
      const center = item.variant === "center";
      const endpoints: Point[] = center ? [[10, 2], [11, 77]] :
        item.variant === "right" ? [[2, 2], [180, 106]] : [[183, 2], [5, 106]];
      const markup = item.strokePreset === "architect"
        ? sketchDrawing({ ...item, points: endpoints }, w, h, width, appearance, false)
        : connector(item.variant);
      return art(
        center ? 21 : 185,
        center ? 81 : 110,
        `<g stroke="${color}" fill="none"${pulse}>${markup}${accent(markup)}</g>`,
      );
    }
    case "spark": {
      if (item.variant === "rays") {
        const markup = '<path d="M3 14 L8 2 M12 20 Q19 14 25 11 M17 29 L33 28" fill="none"/>';
        return art(
          36,
          32,
          `<g stroke="${color}"${pulse}>${markup}${accent(markup)}</g>`,
        );
      }
      return art(
        29,
        36,
        paintBorder("M14 1 Q15 13 27 16 Q16 20 14 34 Q12 21 2 18 Q12 14 14 1Z"),
      );
    }
    case "rectangle": {
      const radius = Math.min(w, h) * cornerRoundness(item) / 200;
      return appearance.bend
        ? polygon([[0, 0], [w, 0], [w, h], [0, h]], radius)
        : outline("rect", `width="${w}" height="${h}" rx="${radius}"`);
    }
    case "ellipse":
      return outline("ellipse", `cx="${w / 2}" cy="${h / 2}" rx="${w / 2}" ry="${h / 2}"`);
    case "diamond":
      return polygon(
        [[w / 2, 0], [w, h / 2], [w / 2, h], [0, h / 2]],
        Math.hypot(w / 2, h / 2) * cornerRoundness(item) * 0.0049,
      );
    case "line":
    case "arrow":
    case "draw": {
      const sway = cartoon && (item.kind !== "draw" || (item.points?.length ?? 0) <= 220);
      const markup = sketchDrawing(item, w, h, width, appearance, sway);
      return `<g ${group} color="${color}" stroke="${color}"${sway ? "" : pulse}>${markup}${accent(markup)}</g>`;
    }
    case "text": {
      const fontSize = Math.max(1, number(item.fontSize, 32));
      const lines = (item.text ?? "").split("\n");
      const spans = lines
        .map(
          (line, index) =>
            `<tspan x="0" y="${fontSize * (0.85 + 1.15 * index)}">${safeText(line)}</tspan>`,
        )
        .join("");
      return `<text font-family="${hand}" font-size="${fontSize}" font-weight="600" fill="${color}" xml:space="preserve">${spans}</text>`;
    }
    default:
      return "";
  }
}

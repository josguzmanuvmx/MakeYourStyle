export type Item = {
  id: string;
  kind: string;
  x: number;
  y: number;
  w: number;
  h: number;
  stroke: string;
  fill: string;
  strokeWidth: number;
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

function idea(item: Item, color: string, fill: string) {
  const label = item.text ?? "";
  const size = widthFor(label, number(item.fontSize, 46), 237);
  return `<path d="M266 52 C269 78 219 100 151 104 C84 108 14 93 6 64 C-4 35 49 9 112 4 C181 -3 259 12 266 52Z" fill="${fill}" transform="translate(1.5 2)" />
    <path d="M267 51 C272 80 211 102 145 103 C74 106 11 90 6 62 C0 33 48 10 113 5 C184 0 259 14 267 51Z" fill="${fill}" stroke="${color}" />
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

function stickyNote(item: Item, color: string, fill: string) {
  const [heading = "", ...lines] = (item.text ?? "").split("\n");
  const description = lines.join(" ");
  const picture = illustrations[item.variant ?? ""] ?? illustrations.explore;
  const headingSize = widthFor(heading, number(item.fontSize, 40), 191);
  // The torn ends and short pencil marks keep the masking tape legible on every pastel.
  return `<path d="M4 5 Q107 2 220 4 L219 149 Q123 153 4 151Z" fill="#30293c" opacity=".09" transform="translate(3 4)"/>
    <path d="M2 3 C66 1 142 4 219 2 Q220 72 219 149 Q115 152 3 150 Q4 68 2 3Z" fill="${fill}" stroke="${color}" stroke-width="${number(item.strokeWidth, 2.4)}"/>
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

function sketchDrawing(item: Item, width: number, height: number) {
  const points = (item.points ?? []).map(([x, y]) => [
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
    return `<circle cx="${startX}" cy="${startY}" r="${Math.max(0.5, number(item.strokeWidth, 2.4) / 2)}" fill="currentColor" stroke="none"/>`;
  }
  if (item.kind === "draw")
    return `<polyline points="${points.map((point) => point.join(",")).join(" ")}" fill="none"/>`;
  const shaft = `<path d="M${startX} ${startY} L${endX} ${endY}" fill="none"/>`;
  if (item.kind !== "arrow") return shaft;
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

export function renderItem(item: Item): string {
  const w = Math.max(0.01, number(item.w, 100));
  const h = Math.max(0.01, number(item.h, 60));
  const color = safePaint(item.stroke, ink);
  const fill = safePaint(item.fill, paper);
  const width = Math.max(0, number(item.strokeWidth, 2.4));
  const group = `stroke-linecap="round" stroke-linejoin="round" stroke-width="${width}" stroke-dasharray="${dashPattern(item.dash)}"`;
  const art = (vw: number, vh: number, inside: string) =>
    `<svg width="${w}" height="${h}" viewBox="0 0 ${vw} ${vh}" preserveAspectRatio="none" overflow="visible" ${group}>${inside}</svg>`;
  switch (item.kind) {
    case "title":
      return art(360, 83, title(item, color, fill));
    case "idea":
      return art(272, 107, idea(item, color, fill));
    case "note":
      return art(223, 154, stickyNote(item, color, fill));
    case "connector": {
      const center = item.variant === "center";
      return art(
        center ? 21 : 185,
        center ? 81 : 110,
        `<g stroke="${color}" fill="none">${connector(item.variant)}</g>`,
      );
    }
    case "spark": {
      if (item.variant === "rays") {
        return art(
          36,
          32,
          `<path d="M3 14 L8 2 M12 20 Q19 14 25 11 M17 29 L33 28" stroke="${color}" fill="none"/>`,
        );
      }
      return art(
        29,
        36,
        `<path d="M14 1 Q15 13 27 16 Q16 20 14 34 Q12 21 2 18 Q12 14 14 1Z" fill="${fill}" stroke="${color}"/>`,
      );
    }
    case "rectangle":
      return `<rect width="${w}" height="${h}" rx="${Math.min(3, w / 8, h / 8)}" ${group} stroke="${color}" fill="${fill}"/>`;
    case "ellipse":
      return `<ellipse cx="${w / 2}" cy="${h / 2}" rx="${w / 2}" ry="${h / 2}" ${group} stroke="${color}" fill="${fill}"/>`;
    case "diamond":
      return `<path d="M${w / 2} 0 L${w} ${h / 2} L${w / 2} ${h} L0 ${h / 2}Z" ${group} stroke="${color}" fill="${fill}"/>`;
    case "line":
    case "arrow":
    case "draw":
      return `<g ${group} color="${color}" stroke="${color}">${sketchDrawing(item, w, h)}</g>`;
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

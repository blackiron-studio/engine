// The map of the Hollow: six places around the moon shrine, the paths that link them, the
// stream and the pools. Plain numbers and distance tests, shared by the rules (who wades, where
// embers fall) and the scenery (what is painted where), so the two can never disagree.

export const WORLD = { cols: 104, rows: 60, tile: 32 } as const;
export const WORLD_W = WORLD.cols * WORLD.tile;
export const WORLD_H = WORLD.rows * WORLD.tile;
export const SHRINE = { x: WORLD_W / 2, y: WORLD_H / 2 - 100 } as const;

export type Pt = readonly [number, number];
export interface Place {
  name: string;
  x: number;
  y: number;
  /** Radius kept clear of the wild wood, and the reach of the place's light. */
  r: number;
  /** The place's own light, and the colour of the ground under it. */
  light: number;
  ground: number;
  /** What the eye goes to: the camera leans toward it. */
  focus: Pt;
}

export const CHAPEL = 0, CLEARING = 1, MILL = 2, OAK = 3, RING = 4, MARSH = 5;
export const PLACES: readonly Place[] = [
  { name: "The Ruined Chapel", x: 610, y: 560, r: 270, light: 0x8fa8ff, ground: 0x5d6f8c, focus: [610, 400] },
  { name: "The Moonlit Clearing", x: 1664, y: 340, r: 270, light: 0xcfe4ff, ground: 0x86a9a4, focus: [1664, 290] },
  { name: "The Old Mill", x: 2690, y: 590, r: 270, light: 0xffb868, ground: 0x4f7a48, focus: [2640, 440] },
  { name: "The Hollow Oak", x: 2730, y: 1470, r: 300, light: 0xffa048, ground: 0x7a5a34, focus: [2730, 1290] },
  { name: "The Mushroom Ring", x: 1664, y: 1590, r: 250, light: 0xa07cff, ground: 0x4a4a86, focus: [1664, 1580] },
  { name: "The Firefly Marsh", x: 620, y: 1440, r: 300, light: 0xb4e860, ground: 0x4c5a30, focus: [620, 1430] },
];

/** A smooth line through points, resampled about every `step` units. */
function curve(pts: readonly Pt[], step = 22): Pt[] {
  const out: Pt[] = [];
  for (let i = 0; i + 1 < pts.length; i++) {
    const a = pts[Math.max(0, i - 1)], b = pts[i], c = pts[i + 1], d = pts[Math.min(pts.length - 1, i + 2)];
    const n = Math.max(1, Math.round(Math.hypot(c[0] - b[0], c[1] - b[1]) / step));
    for (let j = 0; j < n; j++) {
      const t = j / n;
      const at = (k: 0 | 1) => 0.5 * (2 * b[k] + (c[k] - a[k]) * t + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t * t + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * t ** 3);
      out.push([at(0), at(1)]);
    }
  }
  out.push(pts[pts.length - 1]);
  return out;
}

const HUB: Pt = [SHRINE.x, SHRINE.y + 118];
/** The way from the shrine to each place, in the order of `PLACES`. */
export const SPOKES: readonly Pt[][] = [
  curve([HUB, [1420, 1000], [1210, 880], [960, 740], [760, 650], [610, 620]]),
  curve([HUB, [1420, 1000], [1210, 880], [1170, 690], [1290, 500], [1480, 420], [1664, 410]]),
  curve([HUB, [2060, 950], [2230, 790], [2370, 660], [2500, 640], [2600, 640], [2700, 640]]),
  curve([HUB, [1990, 1080], [2140, 1180], [2250, 1192], [2360, 1200], [2560, 1370], [2720, 1520]]),
  curve([HUB, [1710, 1180], [1630, 1370], [1664, 1580]]),
  curve([HUB, [1400, 1070], [1080, 1180], [860, 1330], [640, 1440]]),
];
/** The outer way, from each place to the next. */
const LINKS: readonly Pt[][] = [
  curve([[610, 620], [780, 590], [900, 470], [1100, 370], [1380, 440], [1480, 420]]),
  curve([[1664, 410], [1980, 330], [2230, 440], [2370, 660]]),
  curve([[2700, 640], [2800, 860], [2830, 1140], [2960, 1330], [2900, 1490], [2720, 1520]]),
  curve([[2720, 1520], [2460, 1640], [2210, 1598], [2080, 1590], [1950, 1600], [1664, 1580]]),
  curve([[1664, 1580], [1320, 1690], [980, 1610], [640, 1440]]),
  curve([[640, 1440], [390, 1200], [420, 870], [610, 620]]),
];
export const PATHS: readonly Pt[][] = [...SPOKES, ...LINKS];
export const STREAM = curve([[2600, -60], [2560, 140], [2480, 300], [2500, 470], [2500, 640], [2400, 840], [2290, 1010], [2250, 1190], [2150, 1400], [2080, 1590], [2130, 1780], [2090, 1990]]);
/** Where paths cross the stream. */
export const BRIDGES: readonly Pt[] = [[2497, 642], [2251, 1192], [2081, 1590]];

/** Still water: centre and radii. */
export const POOLS: readonly (readonly [number, number, number, number])[] = [
  [SHRINE.x - 238, SHRINE.y + 15, 90, 38], [SHRINE.x + 238, SHRINE.y + 15, 90, 38],
  [1664, 290, 150, 56], [2476, 400, 105, 74],
  [440, 1350, 130, 50], [800, 1268, 105, 40], [520, 1555, 150, 54], [830, 1545, 95, 38],
];
export const STREAM_HALF = 36;

/** Bucketed distance to a set of sampled lines, exact up to `reach`. */
function nearLines(lines: readonly Pt[][], reach: number): (x: number, y: number) => number {
  const cells = new Map<number, Pt[]>();
  const key = (cx: number, cy: number) => cx * 1000 + cy;
  for (const line of lines) for (const p of line) {
    const k = key(Math.floor(p[0] / reach), Math.floor(p[1] / reach));
    const cell = cells.get(k);
    if (cell) cell.push(p);
    else cells.set(k, [p]);
  }
  return (x, y) => {
    let best = reach;
    const cx = Math.floor(x / reach), cy = Math.floor(y / reach);
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const p of cells.get(key(cx + i, cy + j)) ?? []) best = Math.min(best, Math.hypot(p[0] - x, p[1] - y));
    return best;
  };
}
/** Distance to the nearest path or to the stream's middle, never more than the reach given here. */
export const pathDistance = nearLines(PATHS, 160);
export const streamDistance = nearLines([STREAM], 160);

/** How far into water a point is: 0 on land and bridges, 1 well inside. */
export function waterAt(x: number, y: number): number {
  let depth = (STREAM_HALF - streamDistance(x, y)) / 14;
  if (depth > 0 && BRIDGES.some((b) => Math.abs(b[0] - x) < 74 && Math.abs(b[1] - y) < 28)) return 0;
  for (const [px, py, rx, ry] of POOLS) {
    if (Math.abs(x - px) > rx || Math.abs(y - py) > ry) continue;
    depth = Math.max(depth, (1 - Math.hypot((x - px) / rx, (y - py) / ry)) * 5);
  }
  return Math.max(0, Math.min(1, depth));
}

/** The place whose ground a point is on, or -1. */
export function placeAt(x: number, y: number): number {
  return PLACES.findIndex((p) => Math.hypot(x - p.x, (y - p.y) * 1.3) < p.r);
}

/** Lantern posts beside the paths: three on the way to each place. One lights for each ember. */
export const LAMPS: readonly Pt[] = SPOKES.flatMap((line, i) => [0.4, 0.63, 0.86].map((f): Pt => {
  // The first stretch of two ways is shared, so their first lamps stand on opposite sides.
  const k = Math.round(line.length * f), [x, y] = line[k], [nx, ny] = line[Math.min(line.length - 1, k + 1)];
  const d = Math.hypot(nx - x, ny - y) || 1, side = i % 2 ? 44 : -44;
  return [x - ((ny - y) / d) * side, y + ((nx - x) / d) * side];
}));

/** The solid parts of each place: x, y, radius. */
export const SOLIDS: readonly (readonly [number, number, number])[] = [
  [490, 470, 30], [550, 466, 24], [670, 466, 24], [730, 470, 30], [400, 560, 13], [846, 622, 13], [430, 700, 13], [800, 730, 13],
  [2590, 520, 38], [2650, 516, 40], [2720, 516, 40], [2780, 520, 34],
  [2660, 1390, 56], [2730, 1384, 66], [2800, 1392, 56],
  [1420, 300, 15], [1912, 246, 15], [1500, 190, 13], [1836, 196, 13],
];

/** The giant mushrooms of the ring, gaps left where the paths come in. */
export const RING_CAPS: readonly Pt[] = Array.from({ length: 13 }, (_, i): Pt => {
  const a = (i / 13) * Math.PI * 2 + 0.2;
  return [PLACES[RING].x + Math.cos(a) * 208, PLACES[RING].y + Math.sin(a) * 118];
}).filter(([x, y]) => pathDistance(x, y) > 44);

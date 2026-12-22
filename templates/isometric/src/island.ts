// The island as plain data: terrain, coins, plants, buildings, paths and the sun. Nothing here
// draws. The painter (art/ground.ts) bakes the ground from it, the scenes place sprites from it
// and the game walks on it, so all three always agree.
//
// To make your own island, change ISLAND_SEED for new terrain, or edit the hand-placed lists
// (BUILDINGS, FIELDS, PATHS, LAMPS, ...) for a new composition. Positions are in cells; a
// cell is CELL ground units wide. +x runs down-right on screen, +y runs down-left.

import { Rng } from "@blackiron-studio/engine/core";

export const TILE = { w: 64, h: 32, rise: 16 };
export const CELL = TILE.w / 2;
export const COLS = 26;
export const ROWS = 26;
export const ISLAND_SEED = 5;
export const COINS = 30;

export const GRASS = 1;
export const SAND = 2;
export const WATER = 3;
export const STONE = 4;

/**
 * The low afternoon sun. Shadows fall toward (x, y) on the ground, `reach` units for each unit
 * of height: to the right and slightly down on screen. Left faces are lit, right faces are cool.
 */
export const SUN = { x: 0.9, y: -0.436, reach: 1.4 };

export interface Plant { name: string; x: number; y: number; z: number; scale: number; key: number; sway: number }
/** A building with a round footprint the hero walks around. */
export interface Building { kind: "mill" | "cottage.red" | "cottage.blue" | "well" | "stall"; x: number; y: number; z: number; radius: number }
export interface Spot { x: number; y: number; z: number }
export interface Place extends Spot { name: string; reach: number }

/** A stable value in [0, 1) per cell, for decoration that must not disturb gameplay randomness. */
export function cellHash(c: number, r: number, salt = 0): number {
  let h = Math.imul(c + 374761393, 668265263) ^ Math.imul(r + 1442695041, 2246822519) ^ Math.imul(salt + 3266489917, 374761393);
  h = Math.imul(h ^ (h >>> 15), 2246822519);
  h = Math.imul(h ^ (h >>> 13), 3266489917);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Smooth value noise on a coarse grid, for plateaus that read as terraces. */
function valueNoise(rng: Rng, period: number): number[][] {
  const gw = Math.ceil(COLS / period) + 2, gh = Math.ceil(ROWS / period) + 2;
  const g: number[][] = [];
  for (let y = 0; y < gh; y++) g.push(Array.from({ length: gw }, () => rng.next()));
  const smooth = (t: number) => t * t * (3 - 2 * t);
  const out: number[][] = [];
  for (let r = 0; r < ROWS; r++) {
    const row: number[] = [];
    for (let c = 0; c < COLS; c++) {
      const x0 = Math.floor(c / period), y0 = Math.floor(r / period);
      const tx = smooth(c / period - x0), ty = smooth(r / period - y0);
      const a = g[y0][x0] + (g[y0][x0 + 1] - g[y0][x0]) * tx;
      const b = g[y0 + 1][x0] + (g[y0 + 1][x0 + 1] - g[y0 + 1][x0]) * tx;
      row.push(a + (b - a) * ty);
    }
    out.push(row);
  }
  return out;
}

const key = (c: number, r: number) => r * COLS + c;
const NEXT = [[1, 0], [-1, 0], [0, 1], [0, -1]] as const;

function terrain(): { kind: Uint8Array; level: Uint8Array } {
  const height = valueNoise(new Rng(ISLAND_SEED), 5);
  const kind = new Uint8Array(COLS * ROWS), level = new Uint8Array(COLS * ROWS);
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
    const edge = Math.min(c, r, COLS - 1 - c, ROWS - 1 - r);
    const n = height[r][c] - Math.max(0, 3 - edge) * 0.22;
    const e = n < 0.34 ? -1 : n < 0.55 ? 0 : n < 0.72 ? 1 : n < 0.86 ? 2 : 3;
    level[key(c, r)] = Math.max(0, e);
    kind[key(c, r)] = e < 0 ? WATER : e === 0 && n < 0.42 ? SAND : e >= 2 ? STONE : GRASS;
  }
  return { kind, level };
}

export const { kind: KIND, level: LEVEL } = terrain();
export const inIsland = (c: number, r: number) => c >= 0 && r >= 0 && c < COLS && r < ROWS;
export const kindAt = (c: number, r: number) => (inIsland(c, r) ? KIND[key(c, r)] : WATER);
export const levelAt = (c: number, r: number) => (inIsland(c, r) ? LEVEL[key(c, r)] : 0);
/** Ground height at a ground position. */
export const groundAt = (x: number, y: number) => levelAt(Math.floor(x / CELL), Math.floor(y / CELL)) * TILE.rise;
const spot = (c: number, r: number): Spot => ({ x: c * CELL, y: r * CELL, z: groundAt(c * CELL, r * CELL) });

/** The hero starts on the highest cell near the middle. */
export const START = (() => {
  let best = -1, at = { c: 0, r: 0 };
  for (let r = 8; r < ROWS - 8; r++) for (let c = 8; c < COLS - 8; c++) {
    if (kindAt(c, r) !== WATER && levelAt(c, r) > best) { best = levelAt(c, r); at = { c, r }; }
  }
  return at;
})();

/** Every cell the hero can walk or hop to: neighbours at most one level apart. */
export const REACHABLE = (() => {
  const out = new Set([key(START.c, START.r)]), queue = [...out];
  for (let i = 0; i < queue.length; i++) {
    const c = queue[i] % COLS, r = Math.floor(queue[i] / COLS);
    for (const [dc, dr] of NEXT) {
      const n = key(c + dc, r + dr);
      if (!inIsland(c + dc, r + dr) || out.has(n) || kindAt(c + dc, r + dr) === WATER || Math.abs(levelAt(c + dc, r + dr) - levelAt(c, r)) > 1) continue;
      out.add(n);
      queue.push(n);
    }
  }
  return out;
})();

/** Cells that could hold a coin, in this island's own order; the first COINS of them do. */
export const COIN_ORDER: readonly number[] = new Rng(ISLAND_SEED ^ 0xc01).shuffle([...REACHABLE]);
export const COIN_CELLS: ReadonlySet<number> = new Set(COIN_ORDER.slice(0, COINS));

// ------------------------------------------------------------------ the hand-placed composition

export const BUILDINGS: readonly Building[] = [
  { kind: "mill" as const, ...spot(13.1, 8.2), radius: 27 },
  { kind: "cottage.red" as const, ...spot(10.78, 10), radius: 25 },
  { kind: "cottage.blue" as const, ...spot(18.4, 6.45), radius: 25 },
  { kind: "well" as const, ...spot(13, 11), radius: 11 },
  { kind: "stall" as const, ...spot(14.7, 11.4), radius: 17 },
];

/** Wheat, as [col, row, cols, rows]. The hero wades through it. */
export const FIELDS = [[17, 4, 4, 2], [8, 7, 2, 4]] as const;

/** Worn footpaths through grass and sand, as lines of cells. */
export const PATHS: readonly (readonly (readonly [number, number])[])[] = [
  [[14.6, 13.6], [13.4, 13.4], [12.2, 13], [10.6, 13.3], [9.6, 14.8], [9.4, 17], [9, 18.6], [7.6, 18.5], [5.6, 18.2]],
  [[9.4, 17.2], [11.6, 17.6], [13.6, 19.4], [14.4, 21.6]],
  [[16, 10], [17.4, 9.6], [18.1, 8.2], [20.3, 7.2], [21.5, 6.2], [22.4, 5]],
  [[17, 13.6], [18, 14.6], [18.4, 15.6]],
  [[10, 9.2], [7.6, 6.4], [6, 3.6], [3.4, 3.5], [2.7, 6], [2.9, 9], [3.4, 11.8]],
];

/** Sun mosaics laid into the paving: centre and radius. */
export const MOSAICS = [{ ...spot(15, 14), radius: 29 }, { ...spot(15.15, 8.9), radius: 38 }, { ...spot(5, 21), radius: 24 }];

export const LAMPS: readonly Spot[] = [[13.25, 13.2], [16.7, 14.3], [13.3, 16.7], [12.2, 11.8], [16.7, 10.7], [10.3, 5], [16.2, 5.3], [17.7, 9.1], [8.6, 14.2], [12.4, 17.9], [7.6, 20.3], [3.4, 21.6], [21.3, 6.9], [2.4, 4.2]].map(([c, r]) => spot(c, r));

export const BUNTING: readonly Spot[] = [[15.7, 6.9], [11.6, 5.6], [5.4, 19.7]].map(([c, r]) => spot(c, r));

/** Boats ride at anchor in the bays: position, and whether it is the big dhow. */
export const BOATS = [{ ...spot(21.5, 10.5), dhow: true }, { ...spot(5.5, 8), dhow: false }, { ...spot(20.5, 15.8), dhow: false }, { ...spot(11.5, 25), dhow: true }, { ...spot(1, 14.6), dhow: true }];

/** Named places. Walking up to one for the first time is a discovery. */
export const PLACES: readonly Place[] = [
  { name: "Sunmill Plaza", ...spot(14.6, 9.2), reach: 62 },
  { name: "Goldfield", ...spot(19, 5.2), reach: 58 },
  { name: "Lookout Hill", ...spot(5, 21), reach: 56 },
  { name: "Driftwood Cove", ...spot(14.4, 20.4), reach: 58 },
  { name: "Whispering Pines", ...spot(2.8, 7), reach: 70 },
  { name: "Shepherd's Green", ...spot(10.4, 15.4), reach: 58 },
];

export const SHEEP: readonly Spot[] = [[10.5, 15.7], [9.7, 13.9], [10.8, 14.7], [11.2, 16.7]].map(([c, r]) => spot(c, r));

// ------------------------------------------------------------------ plants

/** Distance from a ground point to the nearest footpath. */
export function pathDistance(x: number, y: number): number {
  let best = 1e9;
  for (const line of PATHS) for (let i = 1; i < line.length; i++) {
    const ax = line[i - 1][0] * CELL, ay = line[i - 1][1] * CELL, dx = line[i][0] * CELL - ax, dy = line[i][1] * CELL - ay;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy)));
    best = Math.min(best, Math.hypot(x - ax - dx * t, y - ay - dy * t));
  }
  return best;
}

export const inField = (c: number, r: number) => FIELDS.some(([x, y, w, h]) => c >= x && r >= y && c < x + w && r < y + h);
const near = (list: readonly { x: number; y: number }[], x: number, y: number, d: number) => list.some((s) => Math.hypot(s.x - x, s.y - y) < d);

export const PLANTS: readonly Plant[] = (() => {
  const out: Plant[] = [];
  const put = (name: string, x: number, y: number, scale: number, sway: number) => {
    const c = Math.floor(x / CELL), r = Math.floor(y / CELL);
    out.push({ name, x, y, z: levelAt(c, r) * TILE.rise, scale, key: key(c, r), sway });
  };
  for (let r = 1; r < ROWS - 1; r++) for (let c = 1; c < COLS - 1; c++) {
    const kind = kindAt(c, r), k = key(c, r);
    if (kind === WATER) continue;
    const h = (salt: number) => cellHash(c, r, salt);
    // A point inside the cell, clear of its edges so nothing hangs over a cliff.
    const x = (c + 0.5 + (h(1) - 0.5) * 0.5) * CELL, y = (r + 0.5 + (h(2) - 0.5) * 0.5) * CELL;
    if (inField(c, r)) {
      if (!COIN_CELLS.has(k)) for (let i = 0; i < 6; i++) put(`wheat.${Math.floor(h(20 + i) * 3)}`, (c + 0.18 + (i % 2) * 0.34 + h(30 + i) * 0.12) * CELL, (r + 0.2 + Math.floor(i / 2) * 0.31) * CELL, 0.92 + h(40 + i) * 0.2, 1.5);
      continue;
    }
    const clear = COIN_CELLS.has(k) || near(BUILDINGS, x, y, 48) || near(LAMPS, x, y, 15) || Math.hypot(c - START.c, r - START.r) < 2.3;
    const trail = pathDistance(x, y);
    const west = c <= 4 && r <= 12, north = r === 3 && c > 4, grove = r >= 16 && c >= 11 && c <= 18, islet = c >= 20 && r >= 17;
    if (!clear && trail > 17 && kind !== STONE) {
      const chance = kind === SAND ? (islet ? 0.4 : 0.13) : west || north ? 0.66 : grove ? 0.55 : near(SHEEP, x, y, 60) ? 0.05 : 0.26;
      if (h(3) < chance) {
        const tree = kind === SAND ? "tree.palm" : west || north ? (h(4) < 0.78 ? "tree.pine" : "tree.birch") : h(4) < 0.62 ? `tree.oak.${h(5) < 0.5 ? 0 : 1}` : h(4) < 0.82 ? "tree.birch" : "tree.pine";
        put(tree, x, y, 0.88 + h(6) * 0.3, 1);
        if (h(7) < 0.5) put("bush", x + 13, y + 7, 0.7 + h(8) * 0.3, 0.5);
        continue;
      }
    }
    if (!clear && kind === STONE && h(9) < 0.12 && !near(MOSAICS, x, y, 40)) put(h(10) < 0.5 ? "pots" : "bush", x, y, 0.85, 0.3);
    if (!clear && kind === SAND && h(9) < 0.3) put(h(10) < 0.55 ? "rock" : "driftwood", x, y, 0.75 + h(11) * 0.4, 0);
    if (!clear && kind === GRASS && h(9) < 0.1 && trail > 14) put("rock", x, y, 0.7 + h(11) * 0.4, 0);
    // Small stuff in drifts: grasses everywhere, flowers where a slow wave says so.
    if (kind === GRASS || (kind === STONE && h(12) < 0.35)) {
      const bloom = Math.sin(c * 0.9 + r * 0.35) + Math.sin(r * 0.8 - c * 0.3) > 0.35;
      for (let i = 0; i < 4; i++) {
        const px = (c + 0.14 + 0.72 * h(50 + i)) * CELL, py = (r + 0.14 + 0.72 * h(60 + i)) * CELL;
        if (pathDistance(px, py) < 11 || near(BUILDINGS, px, py, 26) || near(MOSAICS, px, py, 36)) continue;
        put(bloom && h(70 + i) < 0.6 ? `flowers.${Math.floor(h(80 + i) * 3)}` : `tuft.${h(90 + i) < 0.5 ? 0 : 1}`, px, py, 0.75 + h(100 + i) * 0.45, 1.2);
      }
    }
    if (kind === SAND && h(13) < 0.3) put("tuft.2", x + 9, y - 7, 0.8 + h(14) * 0.4, 1.2);
  }
  return out;
})();

// ------------------------------------------------------------------ sunlight

interface Ball { x: number; y: number; z: number; r: number }

/** What casts long shadows, as balls: canopies, the mill, roofs. The painter bakes them. */
const CASTERS: readonly Ball[] = (() => {
  const out: Ball[] = [];
  const stack = (s: Spot, parts: readonly (readonly [number, number])[], k = 1) => { for (const [z, r] of parts) out.push({ x: s.x, y: s.y, z: s.z + z * k, r: r * k }); };
  for (const p of PLANTS) {
    if (p.name.startsWith("tree.oak")) stack(p, [[4, 2.2], [9, 2], [14, 2], [19, 2.2], [32, 14], [42, 13], [51, 8]], p.scale);
    else if (p.name === "tree.pine") stack(p, [[4, 2], [9, 3], [17, 12], [28, 9.5], [38, 7], [48, 4.5], [56, 2.5]], p.scale);
    else if (p.name === "tree.birch") stack(p, [[4, 1.5], [9, 1.5], [14, 1.5], [19, 1.5], [24, 1.6], [34, 9], [44, 9.5], [53, 6]], p.scale);
    else if (p.name === "tree.palm") stack(p, [[4, 1.6], [9, 1.5], [14, 1.5], [19, 1.5], [24, 1.5], [29, 1.5], [34, 1.6], [39, 11]], p.scale);
    else if (p.name === "bush") stack(p, [[5, 7.5]], p.scale);
    else if (p.name === "rock" || p.name === "pots") stack(p, [[4, 6]], p.scale);
  }
  for (const b of BUILDINGS) {
    if (b.kind === "mill") stack(b, [[8, 23], [22, 22], [36, 20], [50, 18.5], [64, 17], [78, 17], [90, 13], [100, 7]]);
    else if (b.kind === "well") stack(b, [[4, 9], [20, 8]]);
    else if (b.kind === "stall") stack(b, [[6, 12], [22, 15]]);
    else for (const [dx, dy] of [[-10, 0], [10, 0], [0, 0]]) stack({ x: b.x + dx, y: b.y + dy, z: b.z }, [[8, 16], [22, 16], [34, 11], [42, 6]]);
  }
  for (const l of LAMPS) stack(l, [[3, 2.4], [8, 1.2], [12, 1.2], [16, 1.2], [20, 1.2], [26, 3.6], [31, 2.6]]);
  return out;
})();

/** Casters by cell of the ground their shadow may touch, so a sample tests only a few. */
const CASTERS_BY_CELL: readonly (readonly Ball[])[] = (() => {
  const grid: Ball[][] = Array.from({ length: COLS * ROWS }, () => []);
  for (const b of CASTERS) {
    const far = b.z * SUN.reach, r = b.r + 6;
    const x0 = b.x - r, x1 = b.x + SUN.x * far + r, y0 = b.y + SUN.y * far - r, y1 = b.y + r;
    for (let row = Math.max(0, Math.floor(y0 / CELL)); row <= Math.min(ROWS - 1, Math.floor(y1 / CELL)); row++)
      for (let col = Math.max(0, Math.floor(x0 / CELL)); col <= Math.min(COLS - 1, Math.floor(x1 / CELL)); col++) grid[key(col, row)].push(b);
  }
  return grid;
})();

const soft = (lo: number, hi: number, v: number) => { const t = Math.max(0, Math.min(1, (v - lo) / (hi - lo))); return t * t * (3 - 2 * t); };

/** How much sun reaches a point, 0 to 1: walks toward the sun over the terraces, then past the casters. */
export function sunlight(x: number, y: number, z: number): number {
  let lit = 1;
  const rise = 1 / SUN.reach, top = 3 * TILE.rise;
  for (let t = 1.5; z + t * rise < top + 2 && lit > 0; t += 2.5) {
    const over = z + t * rise - groundAt(x - SUN.x * t, y - SUN.y * t);
    lit = Math.min(lit, soft(-0.4 - t * 0.03, 0.6 + t * 0.05, over));
  }
  if (lit <= 0) return 0;
  const c = Math.floor(x / CELL), r = Math.floor(y / CELL);
  if (!inIsland(c, r)) return lit;
  // Distance from each ball's centre to the ray toward the sun.
  const n = Math.hypot(1, rise), dx = -SUN.x / n, dy = -SUN.y / n, dz = rise / n;
  for (const b of CASTERS_BY_CELL[key(c, r)]) {
    const ox = b.x - x, oy = b.y - y, oz = b.z - z, along = ox * dx + oy * dy + oz * dz;
    if (along < -b.r * 0.5) continue;
    const miss = Math.sqrt(Math.max(0, ox * ox + oy * oy + oz * oz - along * along));
    const blur = 0.7 + along * 0.035;
    lit = Math.min(lit, 0.06 + soft(b.r - blur, b.r + blur, miss));
  }
  return lit;
}

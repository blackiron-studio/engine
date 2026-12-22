// The ground, painted as one picture. Every texel knows where it is on the island, so grass
// thins into sand, sand darkens where the sea wets it, footpaths wear through and the baked
// afternoon shadows of trees and terraces fall across everything. The picture is then cut up:
//
//   ground.<n>     the sea-level plane, in flat chunks: beaches, low meadows and the shallows
//   top.<c>.<r>    the top of each raised cell, a diamond at its own height
//
// world/ground.ts lays the pieces out. Shared fields (light, shore distance, paths) are worked
// out once on a coarse grid the first time a piece is painted.

import { type Painter, defineSprite } from "@blackiron-studio/engine/art";
import { CELL, COLS, KIND, LEVEL, MOSAICS, ROWS, SAND, STONE, TILE, WATER, kindAt, levelAt, inField, pathDistance, sunlight } from "../island.ts";
import { NoiseTile, clamp01, hash01, rgb, sstep } from "./kit.ts";

/** Texels per unit of the ground. 2 is crisp at the game's zoom; 1.5 halves its share of the atlas. */
const DENSITY = 2;

// ---------------------------------------------------------------------------- shared fields

/** Samples per cell of the light and path fields. Each cell keeps its own edge samples, so light never bleeds over a cliff. */
const N = 9, S = N + 1;

let broadCache: NoiseTile | null = null;
/** The slow noise that varies the whole island; also what makes its coastline wander. */
const broadTile = () => (broadCache ??= new NoiseTile(4, 4, 5, 11));
const wander = (x: number, y: number) => broadTile().at(x * 2.3 + 91, y * 2.3 + 17);

interface Fields { light: Float32Array; path: Float32Array; sand: Float32Array; broad: NoiseTile; fine: NoiseTile; blades: NoiseTile }
let fields: Fields | null = null;
let shoreCache: Float32Array | null = null;
const shoreline = () => (shoreCache ??= shoreField());

/** The shore field covers the map and a margin around it, SH samples to a cell. */
const SH = 6, PAD = 3, SW = (COLS + PAD * 2) * SH + 1, SHH = (ROWS + PAD * 2) * SH + 1;

/**
 * Signed distance to a softened coastline, in ground units; negative inland. Land cells are
 * always dry with a margin; the notches between them fill in, so the grid's zigzag becomes bays.
 */
function shoreField(): Float32Array {
  const land = new Float32Array(SW * SHH), out = new Float32Array(SW * SHH), tmp = new Float32Array(SW * SHH);
  for (let j = 0; j < SHH; j++) for (let i = 0; i < SW; i++) land[j * SW + i] = kindAt(Math.floor((i + 0.01) / SH - PAD), Math.floor((j + 0.01) / SH - PAD)) === WATER ? 0 : 1;
  // Exact distance to the nearest land cell, searched nearby.
  const reach = 3;
  for (let j = 0; j < SHH; j++) for (let i = 0; i < SW; i++) {
    const x = (i / SH - PAD), y = (j / SH - PAD), c = Math.floor(x), r = Math.floor(y);
    let d = reach;
    for (let rr = r - reach; rr <= r + reach; rr++) for (let cc = c - reach; cc <= c + reach; cc++) {
      if (kindAt(cc, rr) === WATER) continue;
      const dx = Math.max(cc - x, 0, x - cc - 1), dy = Math.max(rr - y, 0, y - rr - 1);
      const q = Math.sqrt(dx * dx + dy * dy);
      if (q < d) d = q;
    }
    out[j * SW + i] = d * CELL;
  }
  // A twice box-blurred land mask rounds the coast at the scale of a cell or two.
  const R = Math.round(SH * 0.95);
  const blur = (src: Float32Array, dst: Float32Array, dx: number, dy: number) => {
    for (let j = 0; j < SHH; j++) for (let i = 0; i < SW; i++) {
      let sum = 0;
      for (let k = -R; k <= R; k++) {
        const x = i + k * dx, y = j + k * dy;
        if (x >= 0 && y >= 0 && x < SW && y < SHH) sum += src[y * SW + x];
      }
      dst[j * SW + i] = sum / (2 * R + 1);
    }
  };
  blur(land, tmp, 1, 0); blur(tmp, land, 0, 1); blur(land, tmp, 1, 0); blur(tmp, land, 0, 1);
  for (let i = 0; i < out.length; i++) {
    const blurred = (0.34 - land[i]) * CELL * 2.6, exact = out[i] - 7;
    // Far out the blurred mask says nothing, so the exact distance takes over, gradually.
    out[i] = exact + (Math.min(exact, blurred) - exact) * sstep(0, 0.16, land[i]);
  }
  return out;
}

function shared(): Fields {
  if (fields) return fields;
  const light = new Float32Array(COLS * ROWS * S * S), path = new Float32Array(COLS * ROWS * S * S).fill(99), sand = new Float32Array(COLS * ROWS * S * S);
  const shore = shoreline();
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
    const at = (r * COLS + c) * S * S, z = LEVEL[r * COLS + c] * TILE.rise, wet = KIND[r * COLS + c] === WATER;
    if (wet && shore[((r + PAD) * SH + SH / 2) * SW + (c + PAD) * SH + SH / 2] > 46) { light.fill(1, at, at + S * S); continue; }
    for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) {
      // Nudged inside the cell, so a sample on an edge reads this cell's ground.
      const x = (c + Math.min(0.999, Math.max(0.001, i / N))) * CELL, y = (r + Math.min(0.999, Math.max(0.001, j / N))) * CELL;
      light[at + j * S + i] = sunlight(x, y, z);
      if (wet) continue;
      path[at + j * S + i] = pathDistance(x, y);
      if (z === 0) sand[at + j * S + i] = share(x, y, 0, SAND);
    }
  }
  return (fields = { light, path, sand, broad: broadTile(), fine: new NoiseTile(32, 32, 3, 12), blades: new NoiseTile(72, 26, 2, 13) });
}

/** Distance to the painted waterline from a ground position, negative on land: foam laps along its zero. */
export function coastAt(x: number, y: number): number {
  return wander(x, y) * 5 + sample(shoreline(), SW, (x / CELL + PAD) * SH, (y / CELL + PAD) * SH, SW, SHH);
}

function sample(f: Float32Array, stride: number, x: number, y: number, w: number, h: number, base = 0): number {
  x = x < 0 ? 0 : x > w - 1.001 ? w - 1.001 : x;
  y = y < 0 ? 0 : y > h - 1.001 ? h - 1.001 : y;
  const x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0, i = base + y0 * stride + x0;
  const a = f[i] + (f[i + 1] - f[i]) * fx, b = f[i + stride] + (f[i + stride + 1] - f[i + stride]) * fx;
  return a + (b - a) * fy;
}

// ---------------------------------------------------------------------------- colour

const GRASS_DEEP = rgb("#5d8a35"), GRASS_MID = rgb("#8fb244"), GRASS_SUN = rgb("#c6cf5c"), GRASS_DRY = rgb("#d9c768");
const EARTH = rgb("#c89a63"), EARTH_PALE = rgb("#e4bf88"), EARTH_DARK = rgb("#93683f"), FIELD = rgb("#b98a4a");
const DRY_SAND = rgb("#f4dca6"), SAND_SHADE = rgb("#dfbd80"), WET_SAND = rgb("#b98f61");
const FLAG = rgb("#e6d5b2"), FLAG_WARM = rgb("#f1ddb0"), FLAG_COOL = rgb("#cfc4ad"), JOINT = rgb("#a48c66");
const SHALLOW = rgb("#8fe6d0"), LAGOON = rgb("#3fbdb9"), DEEPER = rgb("#1f8fa0");
const TILE_TEAL = rgb("#2f8a8c"), TILE_GOLD = rgb("#f6c45c"), TILE_CREAM = rgb("#f7e6bd");

// The colour being mixed. One typed array rather than fresh triples: this runs for millions of texels.
const C = new Float64Array(3);
const length = (x: number, y: number) => Math.sqrt(x * x + y * y);
const set = (c: readonly number[]) => { C[0] = c[0]; C[1] = c[1]; C[2] = c[2]; };
const toward = (c: readonly number[], t: number) => { if (t > 0) mix(c[0], c[1], c[2], t); };
const mix = (r: number, g: number, b: number, t: number) => { C[0] += (r - C[0]) * t; C[1] += (g - C[1]) * t; C[2] += (b - C[2]) * t; };
/** Lay the colour mixed since (r, g, b) was saved over it, at opacity t. */
const over = (r: number, g: number, b: number, t: number) => { C[0] = r + (C[0] - r) * t; C[1] = g + (C[1] - g) * t; C[2] = b + (C[2] - b) * t; };
const scale = (k: number) => { C[0] *= k; C[1] *= k; C[2] *= k; };

/** Share of a ground kind around a point, blended between cells of the same level and of dry land. */
function share(x: number, y: number, level: number, kind: number): number {
  const u = x / CELL - 0.5, v = y / CELL - 0.5, c = Math.floor(u), r = Math.floor(v), fu = u - c, fv = v - r;
  let sum = 0, total = 0;
  for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) {
    const k = kindAt(c + i, r + j);
    if (levelAt(c + i, r + j) !== level) continue;
    const w = (i ? fu : 1 - fu) * (j ? fv : 1 - fv);
    total += w;
    // Water counts as sand, so meadows always reach the sea over a strip of beach.
    if (k === kind || (kind === SAND && k === WATER)) sum += w;
  }
  return total > 1e-4 ? sum / total : 0;
}

/** Colour of the ground at (x, y) on a level; (px, py) is the same point in the projected picture. Returns alpha. */
function ground(f: Fields, x: number, y: number, px: number, py: number, c: number, r: number, level: number): number {
  const shore = level === 0 ? sample(shoreline(), SW, (x / CELL + PAD) * SH, (y / CELL + PAD) * SH, SW, SHH) : -99;
  if (shore > 62) return 0;
  const inside = c >= 0 && r >= 0 && c < COLS && r < ROWS;
  const at = inside ? (r * COLS + c) * S * S : 0, su = (x / CELL - c) * N, sv = (y / CELL - r) * N;
  const wobble = wander(x, y);
  const coast = shore + wobble * 5;

  if (coast > 0) {
    // Shallows: pale over the sand, turquoise, then clear into the open sea beneath.
    set(SHALLOW);
    toward(LAGOON, sstep(5, 26, coast));
    toward(DEEPER, sstep(24, 52, coast) * 0.7);
    if (coast < 46) mix(232, 255, 240, sstep(0.1, 0, Math.abs(f.broad.at(x * 3.1, y * 3.1 + 60))) * sstep(46, 6, coast) * 0.3);
    toward(WET_SAND, sstep(10, 0, coast) * 0.42);
    const lit = inside ? sample(f.light, S, su, sv, S, S, at) : 1;
    mix(20, 74, 104, (1 - lit) * 0.42);
    return sstep(54, 14, coast) * 0.96;
  }

  const broad = f.broad.at(x * 0.55, y * 0.55), fine = f.fine.near(x * 2.1, y * 2.1), blade = f.blades.near(px * 1.9, py * 1.9);
  const kind = inside ? KIND[r * COLS + c] : WATER;
  const trail = inside && kind !== WATER ? sample(f.path, S, su, sv, S, S, at) : 99;
  if (level === 0) {
    set(DRY_SAND);
    const ripple = Math.sin(x * 0.42 - y * 0.3 + broad * 7);
    toward(SAND_SHADE, clamp01(0.32 + broad * 0.5 + ripple * 0.18));
    if (hash01(Math.floor(px * 2), Math.floor(py * 2), 23) > 0.95) scale(0.9);
    // The last wave's reach: dark, a little glossy, with a crisp upper line.
    const wet = sstep(-13 + wobble * 3, -10 + wobble * 3, coast);
    toward(WET_SAND, wet * (0.45 + 0.3 * sstep(-9, 0, coast)));
    mix(255, 240, 214, sstep(1.2, 0, Math.abs(coast + 12 - wobble * 3)) * 0.35);
  } else set(FLAG);

  // Meadow: bold dabs of colour in the direction blades grow.
  let meadow = level > 0 ? 1 : kind === WATER ? 0 : 1 - sample(f.sand, S, su, sv, S, S, at);
  if (level === 0) meadow = sstep(0.42, 0.6, meadow + broad * 0.22 + blade * 0.16);
  if (meadow > 0) {
    const r0 = C[0], g0 = C[1], b0 = C[2];
    set(GRASS_MID);
    toward(GRASS_DEEP, clamp01(0.3 - broad * 0.95) * 0.75);
    toward(GRASS_SUN, clamp01(broad * 1.2 + 0.12) * 0.7);
    toward(GRASS_DRY, sstep(0.25, 0.7, f.broad.at(x * 0.8 + 140, y * 0.8 + 33)) * 0.55);
    if (blade > 0.22) toward(GRASS_SUN, (blade - 0.22) * 0.85);
    else if (blade < -0.2) toward(GRASS_DEEP, (-0.2 - blade) * 0.95);
    if (inside && inField(c, r)) { toward(FIELD, 0.62 + fine * 0.2); scale(1 - 0.16 * sstep(0.3, 0.9, Math.sin(y * 0.6))); }
    over(r0, g0, b0, meadow);
  }

  if (kind === STONE) {
    // Old paving: whole around the mosaics, breaking up into grass away from them.
    let paved = -0.12;
    for (const m of MOSAICS) paved = Math.max(paved, 1.25 - length(x - m.x, y - m.y) / (m.radius * 2.6));
    const row = Math.floor(y / 12.8), off = (row & 1) * 9, su2 = (x + off) / 18.3, col = Math.floor(su2);
    const tone = hash01(col, row, 41), eu = (su2 - col) * 18.3, ev = y - row * 12.8;
    const edge = Math.min(eu, 18.3 - eu, ev, 12.8 - ev) + fine * 0.7;
    const keep = sstep(0.18, 0.3, paved + broad * 0.42 + (tone - 0.5) * 0.35);
    const slab = keep * sstep(0.35, 1.25, edge);
    if (keep > 0) toward(JOINT, keep * 0.55 * (1 - sstep(0.35, 1.25, edge)));
    if (slab > 0) {
      const r0 = C[0], g0 = C[1], b0 = C[2];
      set(FLAG);
      toward(tone < 0.5 ? FLAG_COOL : FLAG_WARM, Math.abs(tone - 0.5) * 1.7);
      scale(1 + broad * 0.09 + fine * 0.07);
      if (eu < 2.2 || ev > 10.6) scale(1.07);
      if (eu > 16.2 || ev < 2) scale(0.93);
      if (f.broad.at(x * 4 + 7, y * 4 + 80) > 0.62) toward(GRASS_DEEP, 0.22);
      over(r0, g0, b0, slab);
    }
    for (const m of MOSAICS) {
      const d = length(x - m.x, y - m.y) / m.radius;
      if (d > 1.02) continue;
      const a = Math.atan2(y - m.y, x - m.x), ray = Math.abs(((a / Math.PI) * 8 + 16.5) % 1 - 0.5) * 2;
      const worn = 1 - 0.55 * sstep(0.25, 0.7, broad + fine * 0.5);
      let tile: readonly number[] | null = null;
      if (d > 0.93) tile = TILE_GOLD;
      else if (d > 0.8) tile = TILE_TEAL;
      else if (d > 0.74) tile = TILE_CREAM;
      else if (d > 0.34) tile = ray < (0.78 - d) * 1.9 ? TILE_GOLD : TILE_TEAL;
      else if (d > 0.29) tile = TILE_CREAM;
      else tile = TILE_GOLD;
      toward(tile, 0.86 * worn * sstep(1.01, 0.985, d));
      if (d < 0.29) toward(TILE_CREAM, sstep(0.29, 0, d) * 0.4);
    }
  }

  if (trail < 14 && kind !== STONE) {
    const worn = sstep(9.5, 5.5, trail + broad * 5 + blade * 1.6);
    const r0 = C[0], g0 = C[1], b0 = C[2];
    set(EARTH_PALE);
    toward(EARTH, clamp01(0.35 + broad * 0.6 + sstep(3, 8, trail) * 0.4));
    if (fine > 0.4) mix(250, 226, 180, 0.4);
    else if (fine < -0.45) toward(EARTH_DARK, 0.3);
    // Trodden sand is only a shade darker; through grass the earth shows.
    over(r0, g0, b0, worn * (0.35 + 0.6 * meadow));
  }

  // Height: higher ground is lighter and warmer; edges are drawn so steps read at a glance.
  scale(0.95 + level * 0.03);
  if (inside && kind !== WATER) {
    const u = x / CELL - c, v = y / CELL - r;
    const behind = Math.max(levelAt(c - 1, r) > level ? 1 - u * CELL / 11 : 0, levelAt(c, r - 1) > level ? 1 - v * CELL / 11 : 0, levelAt(c - 1, r - 1) > level ? 1 - length(u, v) * CELL / 11 : 0);
    if (behind > 0) mix(44, 52, 84, behind * behind * 0.42);
    // Sunlit lips on the two edges that face us, a thin shade on the two behind.
    const lip = Math.max(levelAt(c, r + 1) < level ? sstep(3.4, 0.6, (1 - v) * CELL + fine) : 0, (levelAt(c + 1, r) < level ? sstep(3, 0.6, (1 - u) * CELL + fine) : 0) * 0.55);
    if (lip > 0) mix(255, 242, 176, lip * 0.5);
  }

  // Sun and shade. Shadows are blue and keep the texture; sunlight is gold.
  const lit = inside ? sample(f.light, S, su, sv, S, S, at) : 1, shade = 1 - lit;
  C[0] *= 1.05 - shade * 0.57; C[1] *= 1 - shade * 0.44; C[2] *= 0.93 - shade * 0.17;
  return 1;
}

// ---------------------------------------------------------------------------- the pieces

function paintPiece(p: Painter, left: number, top: number, level: number, cell: { c: number; r: number } | null): void {
  const f = shared(), k = p.density, d = p.data;
  let lastC = -99, lastR = -99, raised = false;
  for (let ty = 0; ty < p.height; ty++) for (let tx = 0; tx < p.width; tx++) {
    const px = left + (tx + 0.5) / k, py = top + (ty + 0.5) / k;
    let x = py + px / 2, y = py - px / 2, c = Math.floor(x / CELL), r = Math.floor(y / CELL), alpha = 1;
    if (cell) {
      // The diamond, grown by a texel or two so neighbours overlap instead of seaming.
      const past = Math.max(cell.c * CELL - x, x - (cell.c + 1) * CELL, cell.r * CELL - y, y - (cell.r + 1) * CELL);
      if (past > 2.6) continue;
      // Beyond that only the colour is written, for smooth sampling at the edge.
      alpha = clamp01(1.5 - Math.max(0, past) * 1.5);
      x = Math.max(cell.c * CELL + 0.01, Math.min((cell.c + 1) * CELL - 0.01, x));
      y = Math.max(cell.r * CELL + 0.01, Math.min((cell.r + 1) * CELL - 0.01, y));
      c = cell.c; r = cell.r;
    } else {
      if (c !== lastC || r !== lastR) { lastC = c; lastR = r; raised = levelAt(c, r) > 0; }

      // Hidden under a raised cell; its colour only has to reach a little way in.
      const u = x / CELL - c, v = y / CELL - r;
      if (raised && u > 0.12 && v > 0.12 && u < 0.88 && v < 0.88) continue;
    }
    const a = ground(f, x, y, px, py, c, r, level) * alpha;
    if (a <= 0 && !cell) continue;
    const i = (ty * p.width + tx) * 4;
    d[i] = C[0]; d[i + 1] = C[1]; d[i + 2] = C[2]; d[i + 3] = a * 255;
  }
}

/** The sea-level picture's chunks: where each sits in the projected picture. */
export const CHUNK = { w: 96, h: 64 };
export const CHUNKS: readonly { name: string; left: number; top: number }[] = (() => {
  const out: { name: string; left: number; top: number }[] = [];
  const x0 = -ROWS * CELL - 96, x1 = COLS * CELL + 96, y1 = ((COLS + ROWS) * CELL) / 2 + 64;
  for (let top = -64; top < y1; top += CHUNK.h) for (let left = x0; left < x1; left += CHUNK.w) {
    // Keep chunks with low land, or near enough to land to show its shallows.
    let wanted = false;
    for (let py = top; py <= top + CHUNK.h && !wanted; py += 8) for (let px = left; px <= left + CHUNK.w && !wanted; px += 8) {
      const c = Math.floor((py + px / 2) / CELL), r = Math.floor((py - px / 2) / CELL);
      if (kindAt(c, r) !== WATER) { wanted = levelAt(c, r) === 0; continue; }
      for (let dr = -2; dr <= 2; dr++) for (let dc = -2; dc <= 2; dc++) if (kindAt(c + dc, r + dr) !== WATER) wanted = true;
    }
    if (wanted) out.push({ name: `ground.${out.length}`, left, top });
  }
  return out;
})();
for (const { name, left, top } of CHUNKS) defineSprite(name, { ...CHUNK, origin: [0, 0], density: DENSITY, smooth: false, edge: "extrude" }, (p) => paintPiece(p, left, top, 0, null));

const TOP_W = TILE.w + 4, TOP_H = TILE.h + 2;
for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
  if (levelAt(c, r) === 0) continue;
  const cx = (c - r) * CELL, cy = ((c + r + 1) * CELL) / 2;
  defineSprite(`top.${c}.${r}`, { w: TOP_W, h: TOP_H, origin: [0.5, 0.5], density: DENSITY, smooth: false }, (p) => paintPiece(p, cx - TOP_W / 2, cy - TOP_H / 2, levelAt(c, r), { c, r }));
}

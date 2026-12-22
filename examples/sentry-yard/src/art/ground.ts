// The ground, painted as one picture and cut into chunks, so no slab repeats: worn concrete
// with joints, patches, cracks, stains, painted lines, stencils, drains, tyre marks and cables.
// Puddles and the wet film are transparent. The scene draws mirrored lamps, walls and figures
// under the ground, and they show through as reflections.
//
// The land past the walls is a second, softer picture. The floodlights' pools are a third: a
// light map with the walls' soft shadows in it, drawn into the light pass.

import { type Painter, defineSprite, glyphRows, path, pen } from "@blackiron-studio/engine/art";
import { CELL } from "../units.ts";
import { GRATE, PAD, WALL } from "../yard.ts";
import { GATE, LAMP_Z, MASTS, POSTS, SIZE, WALL_LAMPS, levelAt, tileAt } from "./layout.ts";
import { blotch, cloud, fine, grit, hash, vein } from "./noise.ts";
import { step } from "./kit.ts";

/** Chunk size in pixels, and where each sits: `floor.<i>.<j>` at (x, y) in the projected yard. */
const CW = 128, CH = 64;
export const FLOOR_CHUNKS: readonly { sprite: string; x: number; y: number }[] = (() => {
  const out: { sprite: string; x: number; y: number }[] = [];
  for (let j = 0; j * CH < SIZE; j++) {
    for (let i = 0; i * CW < SIZE * 2; i++) {
      const x = -SIZE + i * CW, y = j * CH;
      // Keep chunks that touch the yard's diamond.
      const near = Math.max(0, Math.max(x, -(x + CW))), top = Math.max(0, Math.max(y - SIZE / 2, SIZE / 2 - (y + CH)));
      if (near / SIZE + top / (SIZE / 2) < 1) out.push({ sprite: `floor.${i}.${j}`, x, y });
    }
  }
  return out;
})();

/** Distance to the nearest wall or pad, in units, up to one cell: for the grime along them. */
let near: Float32Array | null = null;
const NR = 4, NW = SIZE / NR + 1;
function edge(x: number, y: number): number {
  if (!near) {
    near = new Float32Array(NW * NW);
    for (let j = 0; j < NW; j++) for (let i = 0; i < NW; i++) {
      const px = i * NR, py = j * NR, c0 = Math.floor(px / CELL), r0 = Math.floor(py / CELL);
      let best = CELL;
      for (let r = r0 - 1; r <= r0 + 1; r++) for (let c = c0 - 1; c <= c0 + 1; c++) {
        const t = tileAt(c, r);
        if (t !== WALL && t !== PAD) continue;
        const dx = Math.max(c * CELL - px, 0, px - (c + 1) * CELL), dy = Math.max(r * CELL - py, 0, py - (r + 1) * CELL);
        best = Math.min(best, Math.hypot(dx, dy));
      }
      near[j * NW + i] = best;
    }
  }
  const gx = Math.min(NW - 1.001, Math.max(0, x / NR)), gy = Math.min(NW - 1.001, Math.max(0, y / NR));
  const i = Math.floor(gx), j = Math.floor(gy), fx = gx - i, fy = gy - j, o = j * NW + i;
  return (near[o] * (1 - fx) + near[o + 1] * fx) * (1 - fy) + (near[o + NW] * (1 - fx) + near[o + NW + 1] * fx) * fy;
}

/** Stencilled words on the ground: read along +x, or along -y when `turn`. */
interface Stencil { text: string; x: number; y: number; px: number; turn?: boolean; rows: string[][]; w: number; h: number }
const word = (text: string, x: number, y: number, px: number, turn = false): Stencil => ({ text, x, y, px, turn, rows: [...text].map((ch) => (ch === " " ? [] : glyphRows(ch))), w: text.length * 6 * px, h: 7 * px });
let words: Stencil[] | null = null;
const WORDS = (): Stencil[] => (words ??= [
  word("SECTOR 7", 1.5 * CELL, 17.6 * CELL, 3.2),
  word("KEEP CLEAR", 2.1 * CELL, 9.62 * CELL, 2.4),
  word("NO ENTRY", 12.6 * CELL, 18.25 * CELL, 3),
]);
function stencil(x: number, y: number): number {
  for (const s of WORDS()) {
    const u = x - s.x, v = y - s.y;
    if (u < 0 || v < 0 || u >= s.w || v >= s.h) continue;
    const i = Math.floor(u / s.px), k = Math.floor(i / 6), col = i - k * 6, row = Math.floor(v / s.px);
    // A stencil's bridge across the middle of each letter.
    if (Math.abs(u / s.px - k * 6 - 2.5) < 0.16) return 0;
    return col < 5 && s.rows[k]?.[row]?.[col] === "#" ? 1 : 0;
  }
  return 0;
}

const RINGS: [number, number][] = [[19.5, 4.5], [8.5, 8.5], [14.5, 13.5]].map(([c, r]) => [c * CELL, r * CELL]);
const PADS: [number, number, number, number][] = [[2, 2, 4, 4], [19, 1, 21, 3], [19, 17, 21, 19]].map(([a, b, c, d]) => [a * CELL, b * CELL, c * CELL, d * CELL] as [number, number, number, number]);

/** Paint coverage from a signed distance to its edge, half a texel soft. */
const within = (d: number): number => (d < -0.35 ? 1 : d > 0.35 ? 0 : 0.5 - d / 0.7);

const O = new Float32Array(4);
/** The yard's surface at a ground point: albedo and how much of it covers the water beneath. */
function surface(x: number, y: number): void {
  const sx = Math.floor((x + 32) / 64), sy = Math.floor((y + 32) / 64), h = hash(sx, sy, 4);
  const jx = Math.abs(((x + 32) % 64) - 32), jy = Math.abs(((y + 32) % 64) - 32), joint = 32 - Math.max(jx, jy);
  const big = blotch(x * 0.31 + 20, y * 0.31 + 70), mid = cloud(x * 0.9 + 11, y * 0.9 + 5), sand = grit(x * 1.1, y * 1.1), dot = fine(x * 2.1, y * 2.1);
  // Slab tone, a few relaid lighter or patched with tar.
  let k = 0.84 + h * 0.2 + (big - 0.5) * 0.42 + (mid - 0.5) * 0.36 + (sand - 0.5) * 0.24 + (dot - 0.5) * 0.07;
  let r = 0.49, g = 0.5, b = 0.53;
  if (h > 0.9) { r = 0.52; g = 0.535; b = 0.54; }
  const tar = h < 0.045 ? step(8, 11, joint + (mid - 0.5) * 9) : 0;
  if (tar > 0) { r += (0.33 - r) * tar; g += (0.345 - g) * tar; b += (0.37 - b) * tar; k = k * (1 - tar) + (0.86 + (sand - 0.5) * 0.5) * tar; }
  // Joints, chipped, with a lit lip.
  const chip = joint + (sand - 0.5) * 1.1;
  k *= 1 - 0.42 * (1 - step(0.3, 1.0, chip)) + 0.1 * (1 - step(1.4, 2.4, Math.abs(chip - 1.9) + 1.4));
  // Cracks in some slabs.
  if (hash(sx, sy, 9) > 0.45) { const v = vein(x * 0.9 + h * 200, y * 0.9 + h * 90); if (v > 0.88) k *= 1 - step(0.88, 0.95, v) * 0.55; }
  // Rust and oil.
  const oil = step(0.6, 0.78, cloud(x * 0.42 + 90, y * 0.42 + 33)) * step(0.45, 0.7, big);
  r *= 1 - oil * 0.5; g *= 1 - oil * 0.52; b *= 1 - oil * 0.5;
  const rust = step(0.66, 0.84, blotch(x * 0.7 + 130, y * 0.7 + 160));
  r += (0.4 - r) * rust * 0.4; g += (0.27 - g) * rust * 0.4; b += (0.19 - b) * rust * 0.4;

  // Paint, worn through where the sand shows.
  const wear = step(0.36, 0.5, sand * 0.55 + mid * 0.5);
  let paint = 0, pr = 0.86, pg = 0.62, pb = 0.2;
  const road0 = GATE.r0 * CELL, road1 = (GATE.r1 + 1) * CELL;
  if (x < 12 * CELL && x > CELL) {
    const side = Math.min(Math.abs(y - road0 - 2), Math.abs(y - road1 + 2)), mid2 = Math.abs(y - (road0 + road1) / 2), stop = Math.max(Math.abs(x - 11.75 * CELL) - 4.6, road0 - y, y - road1);
    paint = Math.max(within(side - 1.7), within(stop));
    if (!paint && mid2 < 2) { paint = Math.min(within(mid2 - 1.4), within(Math.abs((x % 30) - 9) - 8)); pr = pg = 0.8; pb = 0.78; }
  }
  if (y > 5 * CELL && y < 8 * CELL) for (const c of [16.05, 17.5, 18.95]) if (Math.abs(x - c * CELL) < 2.4) { paint = within(Math.abs(x - c * CELL) - 1.5); pr = pg = 0.78; pb = 0.76; }
  for (const [x0, y0, x1, y1] of PADS) {
    const d = Math.max(x0 - x, x - x1, y0 - y, y - y1);
    if (d > 1 && d < 12) {
      const band = within(Math.abs(d - 6.5) - 4.5), s = within(Math.abs((((x + y) / 11 + 90) % 1) * 11 - 2.75) - 2.6) / 0.95;
      paint = band * (0.6 + 0.35 * s); pr = 0.1 + 0.76 * s; pg = 0.1 + 0.52 * s; pb = 0.11 + 0.09 * s;
    }
  }
  for (const [cx, cy] of RINGS) {
    const d = Math.hypot(x - cx, y - cy);
    if (d > 40) continue;
    const ticks = Math.max(Math.abs(d - 35) - 3, Math.min(Math.abs(x - cx), Math.abs(y - cy)) - 1.3), ring = within(Math.min(Math.abs(d - 30) - 1.5, ticks));
    const turn = (((Math.atan2(y - cy, x - cx) / Math.PI) * 6 + 24.25) % 1) - 0.25, wedge = Math.min(within(Math.abs(d - 22.3) - 5.6), within((Math.abs(turn) - 0.22) * d * 0.52));
    if (ring >= wedge) paint = Math.max(paint, ring);
    else { paint = wedge * 0.62; pr = 0.68; pg = 0.32; pb = 0.18; }
  }
  let hard = wear;
  const ink = paint ? 0 : (stencil(x - 0.2, y - 0.2) + stencil(x + 0.2, y - 0.2) + stencil(x - 0.2, y + 0.2) + stencil(x + 0.2, y + 0.2)) / 4;
  if (ink > 0) { paint = 0.86 * ink; pr = pg = 0.8; pb = 0.78; hard = 0.5 + wear * 0.5; }
  if (paint > 0) { const q = paint * hard * 0.92; r += (pr - r) * q; g += (pg - g) * q; b += (pb - b) * q; k += (0.95 - k) * q * 0.4; }

  // Grime gathers along walls and pads.
  const e = edge(x, y);
  k *= 0.5 + 0.5 * step(-2, 15, e + (mid - 0.5) * 8);

  // Water: a film almost everywhere, puddles in the low spots and over the drains.
  const low = blotch(x * 0.52 + 150, y * 0.52 + 12) * 0.92 + (mid - 0.5) * 0.1 - paint * 0.02 + (1 - step(0, 20, e)) * 0.035;
  const wet = step(0.42, 0.62, low), pool = step(0.63, 0.662, low);
  k *= 1 - wet * 0.3;
  // A thin bright rim where a puddle's skin meets the concrete.
  const rim = step(0.622, 0.634, low) * (1 - step(0.634, 0.655, low));
  k *= 1 - rim * 0.22;
  let cover = 0.95 - wet * 0.13 - pool * 0.62;
  if (pool > 0) { r *= 1 - pool * 0.45; g *= 1 - pool * 0.42; b *= 1 - pool * 0.36; }

  // Drains.
  const c = Math.floor(x / CELL), rr = Math.floor(y / CELL);
  if (tileAt(c, rr) === GRATE) {
    const u = x / CELL - c, v = y / CELL - rr, f = Math.min(u, v, 1 - u, 1 - v);
    if (f > 0.06) {
      if (f < 0.13) { r = 0.42; g = 0.45; b = 0.47; k = 0.85 + (sand - 0.5) * 0.6; cover = 0.97; }
      else {
        // Bars over a dark shaft, their edges soft.
        const t = (u * 9) % 1, bar = Math.max(within((Math.abs(t - 0.24) - 0.2) * 3.5), within((Math.abs(v - 0.5) - 0.028) * 32)), top = 0.62 + (0.24 - t) * 0.7;
        r = 0.03 + (0.36 * top) * bar; g = 0.03 + (0.385 * top) * bar; b = 0.034 + (0.41 * top) * bar; k = 1; cover = 0.84 + 0.13 * bar;
      }
    }
  }
  O[0] = r * k; O[1] = g * k; O[2] = b * k; O[3] = cover;
}

// ----------------------------------------------------------------------------- strokes over it

type Pt = [number, number];
/** Soft tyre arcs and cables, as ground polylines smoothed through their points. */
const TYRES: Pt[][] = [
  [[40, 318], [150, 312], [250, 330], [330, 390], [350, 470], [340, 560]],
  [[40, 330], [180, 330], [300, 316], [400, 300], [500, 280], [540, 210], [536, 150]],
  [[60, 620], [160, 600], [280, 590], [420, 560], [560, 590], [690, 580]],
];
const CABLES: Pt[][] = [
  [[624, 144], [600, 170], [590, 210], [610, 250], [648, 280], [700, 290], [738, 300]],
  [[272, 272], [240, 262], [190, 270], [130, 262], [80, 250], [30, 240]],
  [[464, 432], [470, 400], [450, 380], [420, 372], [400, 340], [390, 280], [380, 200], [372, 110], [360, 40]],
  [[96, 130], [104, 160], [90, 190], [60, 205], [32, 210]],
  [[640, 608], [660, 640], [700, 650], [738, 640]],
];
const project = ([x, y]: Pt): Pt => [x - y, (x + y) / 2];
const smooth = (pts: Pt[]): Pt[] => {
  const out: Pt[] = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[Math.max(0, i - 1)], b = pts[i], c = pts[i + 1], d = pts[Math.min(pts.length - 1, i + 2)];
    for (let j = 0; j < 8; j++) {
      const t = j / 8, q = (k: 0 | 1) => 0.5 * (2 * b[k] + (c[k] - a[k]) * t + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t * t + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * t * t * t);
      out.push([q(0), q(1)]);
    }
  }
  out.push(pts[pts.length - 1]);
  return out;
};
let lines: { pts: Pt[]; w: number; color: string; dy: number; box: [number, number, number, number] }[] | null = null;
function strokes(): NonNullable<typeof lines> {
  if (lines) return lines;
  lines = [];
  const add = (pts: Pt[], w: number, color: string, dy = 0) => {
    const q = pts.map(project), xs = q.map((p) => p[0]), ys = q.map((p) => p[1]);
    lines!.push({ pts: q, w, color, dy, box: [Math.min(...xs) - w, Math.min(...ys) - w, Math.max(...xs) + w, Math.max(...ys) + w + 2] });
  };
  for (const t of TYRES) {
    const s = smooth(t);
    for (const off of [-9, 9]) {
      const side = s.map((p, i): Pt => { const a = s[Math.max(0, i - 1)], b = s[Math.min(s.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [p[0] - ((b[1] - a[1]) / l) * off, p[1] + ((b[0] - a[0]) / l) * off]; });
      add(side, 5, "#0c0e103a"); add(side, 2.4, "#0a0c0e30");
    }
  }
  for (const c of CABLES) {
    const s = smooth(c);
    add(s, 3.6, "#05070a66", 1.1); add(s, 2.4, "#15181bff"); add(s, 0.7, "#5b666fcc", -0.6);
  }
  return lines;
}

/** To a byte in steps of four: under this much texture nobody sees them, and the packed atlas halves. */
const even = (v: number): number => Math.min(252, Math.round(v * 64) * 4);

const FD = 1.75;
for (const chunk of FLOOR_CHUNKS) {
  defineSprite(chunk.sprite, { w: CW, h: CH, origin: [0, 0], density: FD, edge: "extrude" }, (p) => {
    const d = p.data;
    for (let ty = 0; ty < p.height; ty++) {
      const sy = chunk.y + (ty + 0.5) / FD;
      for (let tx = 0; tx < p.width; tx++) {
        const sx = chunk.x + (tx + 0.5) / FD, x = sy + sx / 2, y = sy - sx / 2;
        if (x < 0 || y < 0 || x >= SIZE || y >= SIZE) continue;
        surface(x, y);
        const i = (ty * p.width + tx) * 4;
        d[i] = even(O[0]); d[i + 1] = even(O[1]); d[i + 2] = even(O[2]); d[i + 3] = even(O[3]);
      }
    }
    const v = pen(p);
    v.translate(-chunk.x, -chunk.y);
    for (const l of strokes()) {
      if (l.box[0] > chunk.x + CW || l.box[2] < chunk.x || l.box[1] > chunk.y + CH || l.box[3] < chunk.y) continue;
      // Only the part of the line near this chunk.
      const run: Pt[] = [];
      const flush = () => { if (run.length > 1) { const q = path().moveTo(run[0][0], run[0][1] + l.dy); for (let i = 1; i < run.length; i++) q.lineTo(run[i][0], run[i][1] + l.dy); v.stroke(q, l.w, l.color); } run.length = 0; };
      l.pts.forEach((pt, i) => {
        const inside = (q: Pt | undefined) => !!q && q[0] > chunk.x - 40 && q[0] < chunk.x + CW + 40 && q[1] > chunk.y - 40 && q[1] < chunk.y + CH + 40;
        if (inside(pt) || inside(l.pts[i + 1]) || inside(l.pts[i - 1])) run.push(pt); else flush();
      });
      flush();
    }
  });
}

// ----------------------------------------------------------------------------- the land outside

/** The rectangle of the projected world the land and the light map cover. */
export const LAND = { x: -1240, y: -320, w: 2480, h: 1400 };

/** What the water mirrors where nothing stands: broken cloud lit from below. */
defineSprite("sky.under", { w: SIZE * 2, h: SIZE, origin: [0.5, 0], density: 0.25, smooth: true, style: "none", edge: "extrude" }, (p) => {
  for (let ty = 0; ty < p.height; ty++) for (let tx = 0; tx < p.width; tx++) {
    const sx = (tx + 0.5) * 4 - SIZE, sy = (ty + 0.5) * 4, i = (ty * p.width + tx) * 4;
    const q = 0.55 + blotch((sy + sx / 2) * 0.17 + 40, (sy - sx / 2) * 0.17 + 90) * 0.9;
    p.data[i] = 40 * q; p.data[i + 1] = 54 * q; p.data[i + 2] = 78 * q; p.data[i + 3] = 255;
  }
});
defineSprite("land", { w: LAND.w, h: LAND.h, origin: [0, 0], density: 0.6, smooth: true, style: "none" }, (p) => {
  const d = p.data, k0 = p.density;
  for (let ty = 0; ty < p.height; ty++) {
    const sy = LAND.y + (ty + 0.5) / k0;
    for (let tx = 0; tx < p.width; tx++) {
      const sx = LAND.x + (tx + 0.5) / k0, x = sy + sx / 2, y = sy - sx / 2, i = (ty * p.width + tx) * 4;
      // Open where the yard is, so its water shows.
      if (x > 6 && y > 6 && x < SIZE - 6 && y < SIZE - 6) continue;
      d[i + 3] = 255;
      const out = Math.max(-x, -y, x - SIZE, y - SIZE);
      const big = blotch(x * 0.21 + 3, y * 0.21 + 60), mid = cloud(x * 0.7, y * 0.7), sand = grit(x * 0.8, y * 0.8);
      // Wet grass and mud.
      const mud = step(0.36, 0.72, big + (mid - 0.5) * 0.45 + (sand - 0.5) * 0.3);
      const tuft = 0.55 + sand * 0.6 + mid * 0.3;
      let r = 0.185 * tuft, g = 0.215 * tuft, b = 0.165 * tuft;
      r += (0.235 - r) * mud * 0.8; g += (0.205 - g) * mud * 0.8; b += (0.165 - b) * mud * 0.8;
      // A service road around the wall and another out from the gate.
      const wobble = (mid - 0.5) * 10;
      const gateY = (GATE.r0 + 1) * CELL, away = x < 0 ? Math.abs(y - gateY) : 1e9;
      const ring = Math.abs(out - 84), road = Math.min(ring - 34, away - 36);
      const t = 1 - step(-2, 5, road + wobble * 0.5);
      if (t > 0) {
        const a = 0.25 + (sand - 0.5) * 0.1 + (big - 0.5) * 0.12, wetR = step(0.5, 0.62, blotch(x * 0.4 + 44, y * 0.4));
        r += (a * (1 - wetR * 0.35) - r) * t; g += (a * 1.05 * (1 - wetR * 0.3) - g) * t; b += (a * 1.13 * (1 - wetR * 0.2) - b) * t;
        const dash = ring < 1.6 && ((x - y) / 46 + 90) % 1 < 0.5, side = Math.abs(ring - 29) < 1.2 && away > 40, lane = away < 1.6 && x < -122 && (x / 46 + 90) % 1 < 0.5;
        if ((dash && away > 40) || side || lane) { const w = step(0.4, 0.55, sand) * 0.7; r += (0.62 - r) * w; g += (0.6 - g) * w; b += (0.5 - b) * w; }
      }
      // A concrete apron at the wall's foot, dark where it meets it.
      const ap = 1 - step(20, 26, out + wobble * 0.6);
      if (ap > 0) { const a = 0.36 + (mid - 0.5) * 0.22 + (sand - 0.5) * 0.12; r += (a - r) * ap; g += (a * 1.05 - g) * ap; b += (a * 1.1 - b) * ap; }
      const foot = 0.45 + 0.55 * step(0, 18, out);
      const fade = 1 - step(260, 560, out) * 0.55;
      const s = foot * fade;
      d[i] = even(r * s); d[i + 1] = even(g * s); d[i + 2] = even(b * s);
    }
  }
});

// ----------------------------------------------------------------------------- light map

const rgb = (n: number): [number, number, number] => [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];

/** Whether the straight line from a lamp to a point clears the walls. */
function clear(lx: number, ly: number, lz: number, x: number, y: number, z: number): boolean {
  const d = Math.hypot(x - lx, y - ly), n = Math.ceil(d / 9);
  for (let i = 1; i < n; i++) {
    const t = i / n, h = z + (lz - z) * t;
    if (h > 34) break;
    const px = x + (lx - x) * t, py = y + (ly - y) * t, c = Math.floor(px / CELL), r = Math.floor(py / CELL);
    if (tileAt(c, r) !== PAD && levelAt(c, r) * 16 > h + 0.5 && tileAt(c, r) === WALL) return false;
  }
  return true;
}
/** Static light arriving at a surface point. */
function lightAt(x: number, y: number, z: number, nx: number, ny: number, out: Float32Array): void {
  out[0] = out[1] = out[2] = 0;
  for (const m of MASTS) {
    const ax = m.tx - m.x, ay = m.ty - m.y, al = Math.hypot(ax, ay), dx = x - m.x, dy = y - m.y;
    const along = (dx * ax + dy * ay) / al, side = Math.abs(dx * ay - dy * ax) / al;
    // An ellipse of light around the aim point, brighter toward its middle, with a spill round it.
    const u = (along - al) / (m.reach * 0.86), v = side / (m.reach * 0.72), q = u * u + v * v;
    if (q > 2.6 || along < -24) continue;
    const pool = (1 - step(0.12, 1.02, q)) * 0.92 + 0.16 * (1 - step(0.4, 2.6, q));
    if (pool <= 0) continue;
    const face = nx || ny ? Math.max(0, -(nx * dx + ny * dy) / (Math.hypot(dx, dy) || 1)) * 1.1 : 1;
    let seen = 0;
    for (let i = 0; i < 4; i++) if (clear(m.x + (i & 1 ? 9 : -9), m.y + (i & 2 ? 9 : -9), LAMP_Z + m.foot - (i & 1) * 12, x, y, z + 0.6)) seen++;
    const c = rgb(m.color), k = (0.92 * pool * m.power * face * seen) / 4;
    out[0] += c[0] * k; out[1] += c[1] * k; out[2] += c[2] * k;
  }
  for (const p of POSTS) {
    const dx = x - p.x, dy = y - p.y, d = Math.hypot(dx, dy) / 150;
    if (d >= 1 || (x > 0 && y > 0 && x < SIZE && y < SIZE)) continue;
    const k = (1 - d) ** 1.7 * 0.8;
    out[0] += k; out[1] += k * 0.72; out[2] += k * 0.42;
  }
  for (const l of WALL_LAMPS) {
    const lx = (l.c + 0.5) * CELL + (l.side === "x" ? 22 : 0), ly = (l.r + 0.5) * CELL + (l.side === "y" ? 22 : 0), dx = x - lx, dy = y - ly, dz = z - 14, d = Math.hypot(dx, dy, dz);
    if (d > 92) continue;
    const k = (1 - d / 92) ** 2 * 0.75;
    out[0] += k; out[1] += k * 0.74; out[2] += k * 0.42;
  }
}
defineSprite("lightmap", { w: LAND.w, h: LAND.h, origin: [0, 0], density: 0.2, smooth: true, style: "none", edge: "extrude" }, (p) => {
  const d = p.data, k = p.density, q = new Float32Array(3);
  for (let ty = 0; ty < p.height; ty++) {
    const sy = LAND.y + (ty + 0.5) / k;
    for (let tx = 0; tx < p.width; tx++) {
      const sx = LAND.x + (tx + 0.5) / k, gx = sy + sx / 2, gy = sy - sx / 2, i = (ty * p.width + tx) * 4;
      d[i + 3] = 255;
      if (gx < -330 || gy < -330 || gx > SIZE + 330 || gy > SIZE + 330) continue;
      // The surface seen at this pixel: the tops and near faces of walls and pads come first.
      let x = gx, y = gy, z = 0, nx = 0, ny = 0;
      for (let h = 32; h > 0; h -= 2) {
        const px = gx + h, py = gy + h, c = Math.floor(px / CELL), r = Math.floor(py / CELL), t = tileAt(c, r);
        if ((t !== WALL && t !== PAD) || levelAt(c, r) * 16 < h) continue;
        x = px; y = py; z = h;
        if (h < levelAt(c, r) * 16) { if ((c + 1) * CELL - px < (r + 1) * CELL - py) nx = 1; else ny = 1; }
        break;
      }
      lightAt(x + nx * 3, y + ny * 3, z, nx, ny, q);
      const fade = Math.min(1, Math.max(0, 1 - (Math.max(-gx, -gy, gx - SIZE, gy - SIZE) - 170) / 200));
      d[i] = Math.min(1, q[0] * fade) * 255; d[i + 1] = Math.min(1, q[1] * fade) * 255; d[i + 2] = Math.min(1, q[2] * fade) * 255;
    }
  }
  blurRows(p);
});
/** One light pass of smoothing, so shadow edges are soft at any zoom. */
function blurRows(p: Painter): void {
  const { width: w, height: h, data: d } = p, s = new Uint8ClampedArray(d);
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) for (let k = 0; k < 3; k++) {
    const i = (y * w + x) * 4 + k;
    d[i] = (s[i] * 4 + (s[i - 4] + s[i + 4] + s[i - w * 4] + s[i + w * 4]) * 2 + s[i - w * 4 - 4] + s[i - w * 4 + 4] + s[i + w * 4 - 4] + s[i + w * 4 + 4]) / 16;
  }
}


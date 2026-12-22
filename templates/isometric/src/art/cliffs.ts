// The faces of the terraces, one level high: turf over earth, and old masonry under the paving.
// Left faces look into the low sun and glow; right faces stand in cool shade. Each has a few
// variants so long walls do not repeat.

import { defineSprite, path, pen } from "@blackiron-studio/engine/art";
import { TILE } from "../island.ts";
import { type RGB, clamp01, fbm, hash01, mixc, mul, rgb, sstep, worley } from "./kit.ts";

export const FACE_VARIANTS = 4;
// E is how far a face overlaps its neighbours; PAD keeps clear texels around it for smooth sampling.
const RIM = 1.5, UNDER = 1, E = 0.6, PAD = 1, W = TILE.w / 2, H = TILE.rise + TILE.h / 2 + RIM + UNDER, DENSITY = 2.5;

type Shader = (s: number, t: number, lit: boolean) => RGB;

/** `s` runs 0..1 along the face, `t` is units below the floor edge. */
function face(name: string, side: "left" | "right", shader: Shader): void {
  const left = side === "left";
  defineSprite(name, { w: W + (E + PAD) * 2, h: H + (E + PAD) * 2, origin: [((left ? W : 0) + E + PAD) / (W + (E + PAD) * 2), (RIM + E + PAD) / (H + (E + PAD) * 2)], density: DENSITY }, (p) => {
    const top = (x: number) => (left ? x / 2 : TILE.h / 2 - x / 2);
    const corners: [number, number][] = left
      ? [[-E, -E / 2], [W + E, TILE.h / 2 + E / 2], [W + E, H + E / 2], [-E, H - TILE.h / 2 - E / 2]]
      : [[-E, TILE.h / 2 + E / 2], [W + E, -E / 2], [W + E, H - TILE.h / 2 - E / 2], [-E, H + E / 2]];
    pen(p).fill(path().polygon(corners.map(([x, y]) => [x + E + PAD, y + E + PAD] as [number, number])), "#808080");
    const d = p.data, k = p.density;
    for (let ty = 0; ty < p.height; ty++) for (let tx = 0; tx < p.width; tx++) {
      const i = (ty * p.width + tx) * 4;
      if (!d[i + 3]) continue;
      const x = (tx + 0.5) / k - E - PAD, t = (ty + 0.5) / k - E - PAD - RIM - top(x);
      let c = shader(clamp01(x / W), t, left);
      // The low sun rakes the left faces; the right ones only see the blue of the sky.
      c = left ? [c[0] * 1.1, c[1] * 0.99, c[2] * 0.84] : [c[0] * 0.52, c[1] * 0.56, c[2] * 0.74];
      d[i] = c[0]; d[i + 1] = c[1]; d[i + 2] = c[2];
    }
  });
}

const TURF = rgb("#a9bd4c"), TURF_DEEP = rgb("#587f33"), RIM_SUN = rgb("#eef0a2");
const EARTH_TOP = rgb("#cf955c"), EARTH_LOW = rgb("#a4683f"), EARTH_BAND = rgb("#dfae72"), STONE_IN = rgb("#e9cda0");
const BLOCK = rgb("#e0cba2"), BLOCK_DARK = rgb("#bda27a"), MORTAR = rgb("#86704f"), CAP = rgb("#f7e8c4"), MOSS = rgb("#7f9443");

const turf = (seed: number): Shader => (s, t) => {
  // Tongues of grass hang over the edge at different lengths, but meet at the ends of the face.
  const ends = Math.min(1, Math.min(s, 1 - s) * 7), blade = Math.abs(((s * 13 + hash01(Math.floor(s * 13), seed, 5) * 0.4) % 1) - 0.5) * 2;
  const drip = 2.4 + ends * (2.2 + fbm(s * 4, seed, { octaves: 2, seed: 71 }) * 5 - blade * 1.8);
  if (t < 0.5) return mixc(RIM_SUN, TURF, sstep(-1.2, 0.5, t) * 0.7);
  if (t < drip) return mixc(TURF, TURF_DEEP, clamp01((t - 0.4) / drip) * (0.6 + blade * 0.4));
  // Everything that varies fades toward the ends, so any two variants meet cleanly.
  const warp = fbm(s * 2.4 + seed * 3, t * 0.16, { octaves: 3, seed: 72 }) * ends;
  let c = mixc(EARTH_TOP, EARTH_LOW, clamp01(t / 17 + warp * 0.3));
  c = mixc(c, EARTH_BAND, sstep(0.45, 1, Math.sin((t + warp * 7) * 0.95)) * 0.5);
  const w = worley(s * 5.2 + seed * 11, t * 0.3 + seed, 73);
  if (w.id < 0.42) {
    // Stones bedded in the bank, lit on top.
    const inStone = 1 - sstep(0.24, 0.32, w.f1);
    c = mixc(c, mul(STONE_IN, 0.78 + w.id * 0.5 + (w.f1 < 0.16 ? 0.1 : 0)), inStone * 0.85 * ends);
  }
  const under = 1 - sstep(drip, drip + 3, t), foot = sstep(9, 17, t);
  c = mul(c, 1 - under * 0.36 - foot * 0.2);
  // Grass at the foot climbs a little way up the bank.
  const climb = 15.6 - Math.max(0, fbm(s * 9 + seed * 5, 3, { octaves: 2, seed: 75 })) * 7 * ends - (1 - blade) * 1.2;
  return t > climb ? mixc(c, TURF_DEEP, 0.75) : c;
};

const masonry = (seed: number): Shader => (s, t) => {
  if (t < 0.4) return rgb("#fff6da");
  if (t < 3) return mixc(CAP, BLOCK, (t - 0.4) / 2.6);
  if (t < 3.8) return mul(MORTAR, 0.8);
  const course = Math.floor((t - 3.8) / 4.4), ft = t - 3.8 - course * 4.4;
  const off = (course % 2) * 0.17 + 0.02, len = 0.333, q = (s + off) / len, bi = Math.floor(q), fs = q - bi;
  const tone = hash01(bi + course * 7, course + seed * 13, 81);
  let c = mixc(BLOCK, BLOCK_DARK, tone * 0.85);
  c = mul(c, 1 + fbm(s * 9 + seed * 4, t * 0.4, { octaves: 3, seed: 82 }) * 0.18 + (1 - sstep(0.2, 1.1, ft)) * 0.14 - sstep(2.9, 4, ft) * 0.14);
  const joint = Math.min(fs, 1 - fs) * len * W;
  if (ft > 3.9 || joint < 0.4) c = MORTAR;
  const moss = fbm(s * 3 + seed * 9, t * 0.12, { octaves: 3, seed: 83 }) * Math.min(1, Math.min(s, 1 - s) * 7);
  if (moss > 0.12) c = mixc(c, MOSS, sstep(0.12, 0.4, moss) * 0.7);
  return mul(c, 1 - sstep(9, 17, t) * 0.24);
};

for (let v = 0; v < FACE_VARIANTS; v++) for (const side of ["left", "right"] as const) {
  face(`turf.${side}.${v}`, side, turf(v + (side === "left" ? 0 : 7)));
  face(`wall.${side}.${v}`, side, masonry(v + (side === "left" ? 0 : 7)));
}

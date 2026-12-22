// Noise for the yard's textures, looked up from small tiling tables. The ground alone samples
// noise tens of millions of times, so each table is computed once and read with a blend.

import { noise } from "@blackiron-studio/engine/art";

const N = 256;
type Field = (x: number, y: number) => number;

/** A tiling field, one table texel per unit, built the first time it is read. */
function field(make: (u: number, v: number) => number): Field {
  let t: Float32Array | null = null;
  return (x, y) => {
    if (!t) {
      t = new Float32Array(N * N);
      for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) t[j * N + i] = make(i / N, j / N);
    }
    const xf = Math.floor(x), yf = Math.floor(y), fx = x - xf, fy = y - yf;
    const x0 = xf & 255, y0 = (yf & 255) << 8, x1 = (x0 + 1) & 255, y1 = ((yf + 1) & 255) << 8;
    const a = t[y0 + x0], b = t[y0 + x1], c = t[y1 + x0], d = t[y1 + x1];
    const p = a + (b - a) * fx;
    return p + (c + (d - c) * fx - p) * fy;
  };
}
const unit = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);

/** Clouds, eight across the table: 0..1 around a half. */
export const cloud = field((u, v) => unit(0.5 + noise.fbm(u * 8, v * 8, { period: 8, octaves: 5, seed: 3 }) * 0.9));
/** Broad blotches with detail. */
export const blotch = field((u, v) => unit(0.5 + noise.fbm(u * 4 + 1.7, v * 4, { period: 4, octaves: 6, seed: 9 }) * 1.1));
/** Coarse grains, about four texels each. */
export const grit = field((u, v) => unit(0.5 + noise.fbm(u * 64, v * 64, { period: 64, octaves: 2, seed: 15 }) * 0.9));
/** A new value on every texel. */
export const fine = field((u, v) => noise.hash01(Math.round(u * N), Math.round(v * N), 27));
/** Thin branching lines: near 1 on a crack. */
export const vein = field((u, v) => unit(noise.ridged(u * 5, v * 5, { period: 5, octaves: 3, seed: 21 })));
export const hash = noise.hash01;

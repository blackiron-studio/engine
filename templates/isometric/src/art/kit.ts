// Small helpers the painters share: colours as triples, and fast tileable noise.

import { type Painter, blendInto, noise } from "@blackiron-studio/engine/art";

export const { fbm, worley, hash01 } = noise;

/** Smooth step from 0 at `lo` to 1 at `hi`. The painters call this per texel, so it is branch-light. */
export function sstep(lo: number, hi: number, v: number): number {
  const t = (v - lo) / (hi - lo);
  return t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t);
}

export type RGB = readonly [number, number, number];
export const rgb = (hex: string): RGB => {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
export const mixc = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export const mul = (a: RGB, k: number): RGB => [a[0] * k, a[1] * k, a[2] * k];
export const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);

/** Texels per unit for everything that stands on the ground. */
export const D = 3;

/** Paint an rgba over opaque texels only (alpha kept), `fn` in logical units. */
export function overlay(p: Painter, fn: (x: number, y: number) => readonly [number, number, number, number] | null): void {
  const d = p.data, k = p.density;
  for (let ty = 0; ty < p.height; ty++) for (let tx = 0; tx < p.width; tx++) {
    const i = (ty * p.width + tx) * 4;
    if (d[i + 3] === 0) continue;
    const c = fn((tx + 0.5) / k, (ty + 0.5) / k);
    if (c && c[3] > 0) blendInto(d, i, c[0], c[1], c[2], c[3], "inside");
  }
}

/** Fill a fresh buffer straight from a function returning rgba (0..255, alpha 0..1). */
export function paintAll(p: Painter, fn: (x: number, y: number) => readonly [number, number, number, number] | null): void {
  const d = p.data, k = p.density;
  for (let ty = 0; ty < p.height; ty++) for (let tx = 0; tx < p.width; tx++) {
    const c = fn((tx + 0.5) / k, (ty + 0.5) / k);
    if (!c || c[3] <= 0) continue;
    const i = (ty * p.width + tx) * 4;
    d[i] = c[0]; d[i + 1] = c[1]; d[i + 2] = c[2]; d[i + 3] = clamp01(c[3]) * 255;
  }
}

/** Afternoon light on a standing thing: warm gold from the left, cool blue on the right and below. */
export function sunlit(p: Painter, strength = 1): void {
  const w = p.width / p.density, h = p.height / p.density;
  overlay(p, (x, y) => {
    const t = x / w - 0.42 + (y / h - 0.5) * 0.25;
    return t < 0 ? [255, 214, 120, -t * 0.5 * strength] : [38, 48, 110, t * 0.62 * strength];
  });
}

const SIZE = 256, MASK = SIZE - 1;
/** A 256 x 256 noise tile, -1..1, that repeats: a lookup is far cheaper than computing noise per texel. */
export class NoiseTile {
  private readonly v = new Float32Array(SIZE * SIZE);
  constructor(cellsX: number, cellsY: number, octaves: number, seed: number) {
    // Octaves are sampled from one small lattice each, so the tile wraps in both directions.
    let amp = 1, total = 0;
    for (let o = 0; o < octaves; o++) {
      const nx = cellsX << o, ny = cellsY << o;
      const grid = new Float32Array(nx * ny);
      for (let i = 0; i < grid.length; i++) grid[i] = hash01(i % nx, Math.floor(i / nx), seed + o * 17) * 2 - 1;
      for (let y = 0; y < SIZE; y++) {
        const gy = (y / SIZE) * ny, y0 = Math.floor(gy), fy = gy - y0, ty = fy * fy * (3 - 2 * fy), r0 = (y0 % ny) * nx, r1 = ((y0 + 1) % ny) * nx;
        for (let x = 0; x < SIZE; x++) {
          const gx = (x / SIZE) * nx, x0 = Math.floor(gx), fx = gx - x0, tx = fx * fx * (3 - 2 * fx), x1 = (x0 + 1) % nx;
          const a = grid[r0 + x0] + (grid[r0 + x1] - grid[r0 + x0]) * tx, b = grid[r1 + x0] + (grid[r1 + x1] - grid[r1 + x0]) * tx;
          this.v[y * SIZE + x] += (a + (b - a) * ty) * amp;
        }
      }
      total += amp;
      amp *= 0.55;
    }
    for (let i = 0; i < this.v.length; i++) this.v[i] = Math.max(-1, Math.min(1, (this.v[i] / total) * 1.5));
  }
  /** Nearest lookup, for noise about as fine as the texels. Coordinates must not be hugely negative. */
  near(x: number, y: number): number {
    return this.v[((y + 65536) & MASK) * SIZE + ((x + 65536) & MASK)];
  }
  /** Smooth lookup, for noise magnified over several texels. */
  at(x: number, y: number): number {
    const x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0;
    const i0 = x0 & MASK, i1 = (x0 + 1) & MASK, r0 = (y0 & MASK) * SIZE, r1 = ((y0 + 1) & MASK) * SIZE, v = this.v;
    const a = v[r0 + i0] + (v[r0 + i1] - v[r0 + i0]) * fx, b = v[r1 + i0] + (v[r1 + i1] - v[r1 + i0]) * fx;
    return a + (b - a) * fy;
  }
}

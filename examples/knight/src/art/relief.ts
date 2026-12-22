// A small bake kit for pixel art made in code. Scenery and armour are first built as a relief: a
// height, a material and a tone per pixel. One pass then shades it with a single key light into a
// few flat steps of a colour ramp, and writes the matching normal map, so torches and flashes in
// the game light every stone and plate from their own side.

import { Painter, type PaintFn, defineSprite, parseColor } from "@blackiron-studio/engine/art";

export interface Material {
  /** Dark to light. */
  ramp: readonly string[];
  /** Extra brightness where the surface faces the key light, for metal. */
  gloss?: number;
  /** Added to the tone, to make a material read darker or lighter. */
  bias?: number;
  /** Not shaded at all: `tone` alone picks the step. */
  flat?: boolean;
}

/** 4 x 4 ordered dither, -0.5 to 0.5. */
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((v) => (v + 0.5) / 16 - 0.5);
export const bayer = (x: number, y: number): number => BAYER[(y & 3) * 4 + (x & 3)];

const fract = (v: number) => v - Math.floor(v);
export const hash = (x: number, y: number, s = 0): number => fract(Math.sin(x * 127.1 + y * 311.7 + s * 74.7) * 43758.5453);
const ease = (t: number) => t * t * (3 - 2 * t);
/** Smooth value noise, 0 to 1. */
export function vnoise(x: number, y: number, s = 0): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const u = ease(x - ix);
  const v = ease(y - iy);
  const a = hash(ix, iy, s);
  const b = hash(ix + 1, iy, s);
  const c = hash(ix, iy + 1, s);
  const d = hash(ix + 1, iy + 1, s);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
export const fbm = (x: number, y: number, s = 0): number => vnoise(x, y, s) * 0.55 + vnoise(x * 2.1, y * 2.1, s + 5) * 0.3 + vnoise(x * 4.3, y * 4.3, s + 9) * 0.15;
export const clamp = (v: number, a = 0, b = 1): number => (v < a ? a : v > b ? b : v);
export const smooth = (a: number, b: number, v: number): number => ease(clamp((v - a) / (b - a)));

export interface FinishOptions {
  /** Direction to the key light: x right, y down, z toward the viewer. */
  light?: [number, number, number];
  /** How strongly slopes change the tone. */
  contrast?: number;
  /** Ordered dither between two steps, 0 to 1. */
  dither?: number;
  /** Colour of a one-pixel line around the shape. */
  outline?: string | null;
  /** How steep the height reads. */
  steep?: number;
}

export interface Baked {
  color: Painter;
  normal: Painter;
}

export class Relief {
  readonly z: Float32Array;
  readonly m: Int16Array;
  readonly tone: Float32Array;
  /** Explicit normals (x right, y down, z out), for shapes that know them; NaN means from the height. */
  readonly nx: Float32Array;
  readonly ny: Float32Array;
  constructor(
    readonly w: number,
    readonly h: number,
  ) {
    this.z = new Float32Array(w * h);
    this.m = new Int16Array(w * h).fill(-1);
    this.tone = new Float32Array(w * h);
    this.nx = new Float32Array(w * h).fill(Number.NaN);
    this.ny = new Float32Array(w * h);
  }

  set(x: number, y: number, m: number, z: number, tone = 0): void {
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return;
    const i = y * this.w + x;
    this.m[i] = m;
    this.z[i] = z;
    this.tone[i] = tone;
    this.nx[i] = Number.NaN;
  }

  has(x: number, y: number): boolean {
    return x >= 0 && y >= 0 && x < this.w && y < this.h && this.m[y * this.w + x] >= 0;
  }

  /** Lower a crack, a joint or a chip and darken it. */
  carve(x: number, y: number, depth: number, tone = -0.2): void {
    if (!this.has(x, y)) return;
    const i = y * this.w + x;
    this.z[i] -= depth;
    this.tone[i] += tone;
  }

  finish(mats: readonly Material[], o: FinishOptions = {}): Baked {
    const { w, h, z, m, tone } = this;
    const color = new Painter(w, h);
    const normal = new Painter(w, h);
    const [lx0, ly0, lz0] = o.light ?? [-0.5, -0.7, 0.55];
    const ll = Math.hypot(lx0, ly0, lz0);
    const lx = lx0 / ll;
    const ly = ly0 / ll;
    const lz = lz0 / ll;
    const k = o.contrast ?? 0.55;
    const steep = o.steep ?? 0.6;
    const ramps = mats.map((mt) => mt.ramp.map(parseColor));
    const flatLit = lz;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = y * w + x;
        const mi = m[i];
        if (mi < 0) continue;
        let nx = this.nx[i];
        let ny = this.ny[i];
        let nz: number;
        if (Number.isNaN(nx)) {
          const c = z[i];
          const l = x > 0 && m[i - 1] >= 0 ? z[i - 1] : c;
          const r = x < w - 1 && m[i + 1] >= 0 ? z[i + 1] : c;
          const u = y > 0 && m[i - w] >= 0 ? z[i - w] : c;
          const d = y < h - 1 && m[i + w] >= 0 ? z[i + w] : c;
          nx = (l - r) * steep;
          ny = (u - d) * steep;
          const n = Math.hypot(nx, ny, 1);
          nx /= n;
          ny /= n;
          nz = 1 / n;
        } else nz = Math.sqrt(Math.max(0, 1 - nx * nx - ny * ny));
        const mt = mats[mi];
        let t = 0.5 + tone[i] + (mt.bias ?? 0);
        if (!mt.flat) {
          const dot = nx * lx + ny * ly + nz * lz;
          t += (dot - flatLit) * k;
          if (mt.gloss) t += mt.gloss * smooth(0.9, 0.98, dot);
        }
        const ramp = ramps[mi];
        const step = clamp(Math.floor(t * ramp.length + (o.dither ?? 0) * bayer(x, y)), 0, ramp.length - 1);
        const c = ramp[step];
        const j = i * 4;
        color.data[j] = c.r;
        color.data[j + 1] = c.g;
        color.data[j + 2] = c.b;
        color.data[j + 3] = 255;
        normal.data[j] = Math.round((nx * 0.5 + 0.5) * 255);
        normal.data[j + 1] = Math.round((-ny * 0.5 + 0.5) * 255);
        normal.data[j + 2] = Math.round((nz * 0.5 + 0.5) * 255);
        normal.data[j + 3] = 255;
      }
    }
    if (o.outline) color.outline(o.outline);
    return { color, normal };
  }
}

/** Register a sprite from a relief. It is built once, when the atlas asks for its pixels. */
export function defineRelief(name: string, w: number, h: number, origin: [number, number], build: () => Baked): string {
  let cache: Baked | null = null;
  const get = () => (cache ??= build());
  const normal: PaintFn = (p) => {
    p.data.set(get().normal.data);
    cache = null;
  };
  return defineSprite(name, { w, h, origin, style: "none", normal }, (p) => p.data.set(get().color.data));
}

/** A flat painted sprite outside any palette. */
export function definePixels(name: string, w: number, h: number, origin: [number, number], paint: PaintFn): string {
  return defineSprite(name, { w, h, origin, style: "none" }, paint);
}

export interface MasonryOptions {
  rowH: number;
  minW: number;
  maxW: number;
  seed: number;
  /** Materials: stone, mortar, moss. */
  stone: number;
  mortar: number;
  moss?: number;
  /** 0 to 1: how much moss at a pixel. */
  mossAt?: (x: number, y: number) => number;
  tone?: (x: number, y: number) => number;
}

/** Coursed stone blocks over every pixel `inside` accepts. */
export function masonry(r: Relief, x0: number, y0: number, x1: number, y1: number, inside: (x: number, y: number) => boolean, o: MasonryOptions): void {
  const rows = new Map<number, number[]>();
  const edges = (row: number): number[] => {
    let e = rows.get(row);
    if (e) return e;
    e = [x0 - Math.floor(hash(row, 3, o.seed) * o.maxW)];
    while (e[e.length - 1] < x1 + o.maxW) e.push(e[e.length - 1] + Math.round(o.minW + hash(e.length, row, o.seed + 1) * (o.maxW - o.minW)));
    rows.set(row, e);
    return e;
  };
  for (let y = y0; y < y1; y++) {
    const row = Math.floor(y / o.rowH);
    const e = edges(row);
    const fy = y - row * o.rowH;
    let k = 0;
    for (let x = x0; x < x1; x++) {
      while (e[k + 1] <= x) k++;
      if (!inside(x, y)) continue;
      const dx = Math.min(x - e[k], e[k + 1] - 1 - x);
      const dy = Math.min(fy, o.rowH - 1 - fy);
      const id = hash(k, row, o.seed + 7);
      const corner = dx + dy < 1.5;
      const tone = o.tone?.(x, y) ?? 0;
      if (x === e[k] || fy === 0 || corner) {
        r.set(x, y, o.mortar, -1.2, tone);
        continue;
      }
      const grain = fbm(x * 0.21, y * 0.21, o.seed);
      const pit = fbm(x * 0.5 + 40, y * 0.5, o.seed + 3);
      let zv = Math.min(1, Math.min(dx, dy) * 0.7) + id * 0.9 + grain * 1.1;
      let tn = tone + (id - 0.5) * 0.2 + (grain - 0.5) * 0.18;
      if (pit > 0.72) {
        zv -= 0.9;
        tn -= 0.09;
      }
      const moss = o.mossAt?.(x, y) ?? 0;
      const mossy = o.moss !== undefined && moss > 0 && fbm(x * 0.11 + 9, y * 0.16, o.seed + 11) < moss;
      r.set(x, y, mossy ? (o.moss as number) : o.stone, zv + (mossy ? 0.5 : 0), tn);
    }
  }
}

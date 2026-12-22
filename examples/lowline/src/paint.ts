// Shared painting helpers for Lowline's art modules: a texel cache, tileable noise, soft
// shadows and edge light, all with one light direction (top left).
import {
  defineSprite as registerSprite,
  defineVariants as registerVariants,
  pen,
  noise,
  type Painter,
  type Pen,
  type PaintFn,
  type SpriteSpec,
} from "@blackiron-studio/engine/art";

// Painting the city takes about two seconds, so each sprite keeps its texels after the first
// bake: later bakes in the same process (scene restarts, test apps) copy them back instantly.
const baked = new Map<string, Uint8ClampedArray>();
const cached =
  (paint: PaintFn): PaintFn =>
  (p, ctx) => {
    const hit = baked.get(ctx.name);
    if (hit && hit.length === p.data.length) {
      p.data.set(hit);
      return;
    }
    paint(p, ctx);
    baked.set(ctx.name, p.data.slice());
  };
export const defineSprite = (name: string, spec: SpriteSpec, paint: PaintFn) => registerSprite(name, spec, cached(paint));
export const defineVariants = (name: string, count: number, spec: SpriteSpec, paint: PaintFn) => registerVariants(name, count, spec, cached(paint));

// --- Shared helpers ---------------------------------------------------------------------

export type RGB = [number, number, number];
const OUT: [number, number, number, number] = [0, 0, 0, 255];
export const clamp = (v: number, a = 0, b = 255) => (v < a ? a : v > b ? b : v);
export const hex = (c: string): RGB => {
  const n = parseInt(c.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
export const css = (c: RGB, a = 1) =>
  "#" +
  c.map((v) => Math.round(clamp(v)).toString(16).padStart(2, "0")).join("") +
  (a < 1 ? Math.round(a * 255).toString(16).padStart(2, "0") : "");
export const shadeRGB = (c: RGB, k: number): RGB => [c[0] * k, c[1] * k, c[2] * k];

/** A tileable noise field sampled bilinearly; built lazily and shared between sprites. */
class Grid {
  constructor(
    readonly n: number,
    readonly d: Float32Array,
  ) {}
  at(x: number, y: number): number {
    const n = this.n;
    x = ((x % n) + n) % n;
    y = ((y % n) + n) % n;
    const x0 = x | 0,
      y0 = y | 0,
      fx = x - x0,
      fy = y - y0,
      x1 = (x0 + 1) % n,
      y1 = (y0 + 1) % n,
      d = this.d;
    const a = d[y0 * n + x0],
      b = d[y0 * n + x1],
      c = d[y1 * n + x0],
      e = d[y1 * n + x1];
    return a + (b - a) * fx + (c - a + (e - c - b + a) * fx) * fy;
  }
}
const grids = new Map<string, Grid>();
function grid(key: string, n: number, make: (x: number, y: number) => number): Grid {
  let g = grids.get(key);
  if (!g) {
    const d = new Float32Array(n * n);
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) d[y * n + x] = make(x, y);
    g = new Grid(n, d);
    grids.set(key, g);
  }
  return g;
}
/** fbm in [-1, 1] that tiles every 128 samples, `cells` features across. */
export const fbmG = (cells: number, seed: number, octaves = 4) =>
  grid(`f${cells}:${seed}:${octaves}`, 128, (x, y) =>
    noise.fbm((x / 128) * cells, (y / 128) * cells, { period: cells, seed, octaves }),
  );
export const hash = (x: number, y: number, s = 0) => noise.hash01(Math.floor(x), Math.floor(y), s);

/** Fill every texel of a painter opaquely from a function of logical coordinates. */
export function fillTex(p: Painter, fn: (x: number, y: number, out: number[]) => void) {
  const d = p.data,
    k = 1 / p.density;
  for (let ty = 0; ty < p.height; ty++)
    for (let tx = 0; tx < p.width; tx++) {
      fn((tx + 0.5) * k, (ty + 0.5) * k, OUT);
      const i = (ty * p.width + tx) * 4;
      d[i] = OUT[0];
      d[i + 1] = OUT[1];
      d[i + 2] = OUT[2];
      d[i + 3] = 255;
    }
}
/** A shader paint over logical coordinates that returns an opaque colour. */
export const tex =
  (fn: (x: number, y: number, out: number[]) => void, alpha = 255) =>
  (x: number, y: number) => {
    OUT[3] = alpha;
    fn(x, y, OUT);
    return OUT;
  };
export function setRGB(out: number[], c: RGB, k: number) {
  out[0] = clamp(c[0] * k);
  out[1] = clamp(c[1] * k);
  out[2] = clamp(c[2] * k);
}
/** Paint into a fresh layer, give it a soft drop shadow toward the bottom right, composite. */
// Alpha-only versions of the painter's shadow effects: one channel instead of four, which
// keeps the full-roof passes cheap enough to paint the whole city in about a second.
export function boxBlur(a: Float32Array, w: number, h: number, r: number) {
  if (r < 1) return;
  const tmp = new Float32Array(Math.max(w, h)),
    inv = 1 / (2 * r + 1);
  const line = (start: number, step: number, n: number) => {
    let acc = 0;
    for (let i = -r; i <= r; i++) acc += a[start + Math.min(n - 1, Math.max(0, i)) * step];
    for (let i = 0; i < n; i++) {
      tmp[i] = acc * inv;
      acc += a[start + Math.min(n - 1, i + r + 1) * step] - a[start + Math.max(0, i - r) * step];
    }
    for (let i = 0; i < n; i++) a[start + i * step] = tmp[i];
  };
  for (let pass = 0; pass < 3; pass++) {
    for (let y = 0; y < h; y++) line(y * w, 1, w);
    for (let x = 0; x < w; x++) line(x, w, h);
  }
}
export function alphaOf(p: Painter, invert = false) {
  const n = p.width * p.height,
    a = new Float32Array(n),
    d = p.data;
  for (let i = 0; i < n; i++) a[i] = invert ? 1 - d[i * 4 + 3] / 255 : d[i * 4 + 3] / 255;
  return a;
}
/** A soft shadow of the painter's shape, offset by (dx, dy) units, drawn behind it. */
export function shadowBehind(p: Painter, dx: number, dy: number, blur: number, opacity: number, c: RGB = [7, 11, 24]) {
  const w = p.width,
    h = p.height,
    k = p.density,
    a = alphaOf(p);
  boxBlur(a, w, h, Math.max(1, Math.round((blur * k) / 1.73)));
  const ox = Math.round(dx * k),
    oy = Math.round(dy * k),
    d = p.data;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const sx = x - ox,
        sy = y - oy;
      if (sx < 0 || sy < 0 || sx >= w || sy >= h) continue;
      const sa = a[sy * w + sx] * opacity;
      if (sa <= 0.002) continue;
      const i = (y * w + x) * 4,
        da = d[i + 3] / 255,
        oa = da + sa * (1 - da);
      d[i] = (d[i] * da + c[0] * sa * (1 - da)) / oa;
      d[i + 1] = (d[i + 1] * da + c[1] * sa * (1 - da)) / oa;
      d[i + 2] = (d[i + 2] * da + c[2] * sa * (1 - da)) / oa;
      d[i + 3] = oa * 255;
    }
}
/** A shadow cast inward from the shape's edges, offset by (dx, dy) units. */
export function shadowInside(p: Painter, dx: number, dy: number, blur: number, opacity: number, c: RGB = [10, 14, 26]) {
  const w = p.width,
    h = p.height,
    k = p.density,
    a = alphaOf(p, true);
  boxBlur(a, w, h, Math.max(1, Math.round((blur * k) / 1.73)));
  const ox = Math.round(dx * k),
    oy = Math.round(dy * k),
    d = p.data;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      if (d[i + 3] === 0) continue;
      const sx = x - ox,
        sy = y - oy,
        s = (sx < 0 || sy < 0 || sx >= w || sy >= h ? 1 : a[sy * w + sx]) * opacity;
      d[i] += (c[0] - d[i]) * s;
      d[i + 1] += (c[1] - d[i + 1]) * s;
      d[i + 2] += (c[2] - d[i + 2]) * s;
    }
}
/** Light and shade along the shape's edges, light from the top left. */
export function edgeLight(p: Painter, size: number, strength: number) {
  const w = p.width,
    h = p.height,
    k = p.density,
    a = alphaOf(p),
    d = p.data,
    rad = Math.max(1, size * k);
  boxBlur(a, w, h, Math.max(1, Math.round(rad / 1.73)));
  const lx = -0.6,
    ly = -0.8;
  for (let y = 1; y < h - 1; y++)
    for (let x = 1; x < w - 1; x++) {
      const i = (y * w + x) * 4;
      if (d[i + 3] === 0) continue;
      const j = y * w + x,
        gx = a[j + 1] - a[j - 1],
        gy = a[j + w] - a[j - w];
      const v = Math.max(-1, Math.min(1, -(gx * lx + gy * ly) * rad * 0.5)) * strength;
      if (v > 0) {
        d[i] += (255 - d[i]) * v;
        d[i + 1] += (255 - d[i + 1]) * v;
        d[i + 2] += (255 - d[i + 2]) * v;
      } else {
        d[i] *= 1 + v;
        d[i + 1] *= 1 + v;
        d[i + 2] *= 1 + v;
      }
    }
}
export function raised(p: Painter, fn: (v: Pen) => void, dx = 2.2, dy = 1.8, blur = 1.6, opacity = 0.55) {
  const l = p.blank();
  fn(pen(l));
  shadowBehind(l, dx, dy, blur, opacity);
  p.composite(l);
}


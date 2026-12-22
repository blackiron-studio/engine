// The brushes every painting in the Hollow shares: lumpy blobs, leaves, bark, masonry and
// leafy crowns, lit by one moon from the top left. Registers nothing itself.

import { linear, noise, path, pen, radial, type Painter, type Path, type Pen } from "@blackiron-studio/engine/art";

export type RGB = [number, number, number];
export const TAU = Math.PI * 2;
export const rgb = (hex: string): RGB => [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)];
export const mix = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export const h01 = noise.hash01;
export const ss = noise.smoothstep;

/** A lumpy closed blob: leaves, clumps, stones. */
export function lumpy(cx: number, cy: number, rx: number, ry: number, n: number, seed: number, amount = 0.18): Path {
  const pts: [number, number][] = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU + (h01(i, seed, 3) - 0.5) * 0.4;
    const k = 1 + (h01(i, seed, 5) - 0.5) * 2 * amount;
    pts.push([cx + Math.cos(a) * rx * k, cy + Math.sin(a) * ry * k]);
  }
  return path().smoothPolygon(pts);
}

/** Run `fn` on texels that already have paint, in logical units; return [r,g,b,a] or null. */
export function shadeInside(p: Painter, fn: (x: number, y: number) => readonly [number, number, number, number] | null, mode: "normal" | "multiply" | "screen" | "overlay" | "soft-light" = "normal"): void {
  const d = p.data;
  const k = 1 / p.density;
  p.shade((x, y) => (d[(y * p.width + x) * 4 + 3] === 0 ? null : fn((x + 0.5) * k, (y + 0.5) * k)), { mode });
}

/** A small leaf, a dab of paint, rotated. */
export function leaf(v: Pen, x: number, y: number, len: number, wid: number, a: number, paint: string, opacity = 1): void {
  v.save().translate(x, y).rotate(a);
  v.fill(path().moveTo(-len, 0).quadTo(0, -wid * 1.6, len, 0).quadTo(0, wid * 1.6, -len, 0).close(), paint, { opacity });
  v.restore();
}

export interface Foliage {
  deep: string;
  dark: string;
  mid: string;
  light: string;
  tip: string;
  rim: string;
}

export const FOLIAGE: Foliage[] = [
  { deep: "#0b1f22", dark: "#143633", mid: "#23574a", light: "#3f8462", tip: "#7cbf8a", rim: "#b8f0c8" },
  { deep: "#0b1f24", dark: "#15363a", mid: "#245a52", light: "#3e8a6c", tip: "#7cc4a0", rim: "#b8f0e0" },
  { deep: "#0d2020", dark: "#173a2f", mid: "#2b5e40", light: "#4c8a52", tip: "#8fc282", rim: "#d0f0b0" },
  { deep: "#0c1d22", dark: "#173638", mid: "#2a544c", light: "#47806a", tip: "#8cbca0", rim: "#c8eee0" },
];

export function blade(v: Pen, x: number, y: number, h: number, lean: number, w: number, base: string, tip: string): void {
  const tx = x + lean;
  const ty = y - h;
  v.fill(
    path()
      .moveTo(x - w, y)
      .quadTo(x - w * 0.5 + lean * 0.4, y - h * 0.55, tx, ty)
      .quadTo(x + w * 0.6 + lean * 0.45, y - h * 0.5, x + w, y)
      .close(),
    linear(x, y, tx, ty, [[0, base], [1, tip]]),
  );
}

export function polyline(pts: ReadonlyArray<readonly [number, number]>): Path {
  const pa = path();
  pts.forEach(([x, y], i) => (i === 0 ? pa.moveTo(x, y) : pa.lineTo(x, y)));
  return pa;
}

// --- Foliage masses: trees and bushes ---------------------------------------------------------

export interface CrownSpec {
  cx: number;
  cy: number;
  rx: number;
  ry: number;
  clumps: number;
  seed: number;
  pal: Foliage;
  leaves?: number;
}

/** Volumetric crowns, back to front: dark masses, overlapping lit clumps, painted leaves, one rim of moonlight. */
export function crown(p: Painter, ...specs: CrownSpec[]): void {
  p.layer((l) => {
    const v = pen(l);
    for (const s of specs) {
      const { cx, cy, rx, ry, pal } = s;
      // Each crown darkens what lies behind it, so it reads as nearer.
      if (s !== specs[0]) v.ellipse(cx, cy + 4, rx * 1.12, ry * 1.12, radial(cx, cy + 4, rx * 1.12, [[0, "#06141c"], [0.75, "#06141ccc"], [1, "#06141c00"]], ry * 1.12), { blend: "inside" });
      v.fill(lumpy(cx, cy + ry * 0.05, rx * 0.8, ry * 0.8, 16, s.seed, 0.1), pal.deep);
      const clumps: { x: number; y: number; r: number; k: number }[] = [];
      for (let i = 0; i < s.clumps; i++) {
        const a = h01(i, s.seed, 11) * TAU;
        const rf = 0.34 + h01(i, s.seed, 13) * 0.14;
        const d = Math.sqrt(h01(i, s.seed, 12)) * (0.9 - rf);
        clumps.push({ x: cx + Math.cos(a) * rx * d, y: cy + Math.sin(a) * ry * d * 0.95, r: rx * rf, k: i });
      }
      // A ring of clumps around the rim so the whole silhouette reads as foliage.
      const ring = 9;
      for (let i = 0; i < ring; i++) {
        const a = (i / ring) * TAU + h01(i, s.seed, 14) * 0.4;
        const rr = rx * (0.3 + h01(i, s.seed, 15) * 0.08);
        clumps.push({ x: cx + Math.cos(a) * (rx - rr * 1.15), y: cy + Math.sin(a) * (ry - rr * 1.05), r: rr, k: 100 + i });
      }
      clumps.sort((a, b) => a.y - b.y);
      for (const c of clumps) {
        v.fill(lumpy(c.x + c.r * 0.08, c.y + c.r * 0.22, c.r * 1.02, c.r * 0.86, 10, s.seed + c.k * 7, 0.16), pal.deep, { opacity: 0.7 });
        v.fill(lumpy(c.x, c.y, c.r, c.r * 0.84, 10, s.seed + c.k * 7, 0.16), radial(c.x - c.r * 0.42, c.y - c.r * 0.5, c.r * 1.55, [[0, pal.tip], [0.22, pal.light], [0.5, pal.mid], [0.8, pal.dark], [1, pal.deep]]));
        // Painted leaves: brighter dabs toward the light, darker toward the shade.
        for (let j = 0; j < (s.leaves ?? 16); j++) {
          const a = h01(j, c.k, s.seed + 1) * TAU;
          const d = Math.sqrt(h01(j, c.k, s.seed + 2)) * c.r * 0.85;
          const x = c.x + Math.cos(a) * d, y = c.y + Math.sin(a) * d * 0.84;
          const lit = (x - c.x) * -0.6 + (y - c.y) * -0.8;
          if (lit >= -c.r * 0.15) leaf(v, x, y, c.r * 0.17, c.r * 0.085, a + 0.6, lit > c.r * 0.3 ? pal.tip : pal.light, lit > c.r * 0.3 ? 0.7 : 0.4);
        }
      }
      // Loose leaves break the outline all round, with moonlit glints on the upper left.
      for (let j = 0; j < 110; j++) {
        const a = h01(j, s.seed, 41) * TAU;
        const d = 0.86 + h01(j, s.seed, 42) * 0.2;
        const lit = -Math.cos(a) * 0.6 - Math.sin(a) * 0.8;
        leaf(v, cx + Math.cos(a) * rx * d, cy + Math.sin(a) * ry * d, 3.4 + h01(j, s.seed, 43) * 2.4, 1.5, a + (h01(j, s.seed, 44) - 0.5) * 2.4, lit > 0.7 ? pal.tip : lit > 0.4 ? pal.light : lit > -0.2 ? pal.mid : pal.dark, 0.95);
      }
    }
    // One light over all of it: brighter top left, cool shadow bottom right.
    const x0 = Math.min(...specs.map((s) => s.cx - s.rx)), x1 = Math.max(...specs.map((s) => s.cx + s.rx));
    const mx = (x0 + x1) / 2, my = specs.reduce((sum, s) => sum + s.cy, 0) / specs.length, half = (x1 - x0) / 2;
    shadeInside(l, (x, y) => {
      const t = ((x - mx) * 0.62 + (y - my) * 0.78) / half;
      return t > 0 ? [18, 40, 70, Math.min(1, t) * 0.6 * 255] : null;
    }, "multiply");
    l.innerShadow({ dx: -2, dy: -3, blur: 5, color: "#020b12", opacity: 0.5 });
    l.bevel({ size: 3, lx: -0.62, ly: -0.78, highlight: specs[0].pal.rim, shadow: "#020a10", strength: 0.7 });
  });
}

/** A trunk with flared roots, bark grooves and a moonlit left edge, from `top` down to `base`. */
export function trunk(p: Painter, cx: number, base: number, top: number, tw: number, lean: number, bark: readonly [string, string, string], seed: number, shade = 34): void {
  p.layer((l) => {
    const t = pen(l);
    const h = base - top;
    t.fill(
      path()
        .moveTo(cx - tw * 0.55 + lean, top)
        .cubicTo(cx - tw * 0.5 + lean * 0.5, top + h * 0.6, cx - tw * 0.7, base - 14, cx - tw * 2.1, base)
        .quadTo(cx - tw * 0.9, base - 3.5, cx - tw * 0.3, base + 1)
        .quadTo(cx + tw * 0.1, base - 4, cx + tw * 0.5, base + 1.5)
        .quadTo(cx + tw, base - 2, cx + tw * 2, base)
        .cubicTo(cx + tw * 0.75, base - 14, cx + tw * 0.5 + lean * 0.5, top + h * 0.6, cx + tw * 0.55 + lean, top)
        .close(),
      linear(cx - tw * 1.2, 0, cx + tw * 1.2, 0, [[0, bark[0]], [0.42, bark[1]], [1, bark[2]]]),
    );
    barkGrain(l, seed);
    shadeInside(l, (_x, y) => (y < top + shade ? [6, 14, 24, ss(top + shade, top, y) * 0.8 * 255] : null));
    l.bevel({ size: 2, lx: -0.7, ly: -0.5, highlight: "#a9d2d6", shadow: "#05080e", strength: 0.5 });
  });
}

/** Long dark grooves down whatever wood is painted. */
export function barkGrain(l: Painter, seed: number, fx = 0.7, fy = 0.06): void {
  shadeInside(l, (x, y) => {
    const k = 255 * (0.72 + ss(0.25, 0.55, Math.abs(noise.perlin(x * fx, y * fy, seed))) * 0.34);
    return [k, k, k, 255];
  }, "multiply");
}

/** Courses of old stone over whatever is painted: worn joints, uneven blocks, damp and moss low down. */
export function masonry(l: Painter, seed: number, bw: number, bh: number, base: number, moss = 40): void {
  shadeInside(l, (x, y) => {
    const wx = x + noise.perlin(x / 14, y / 14, seed) * 3, wy = y + noise.perlin(x / 17, y / 17, seed + 1) * 2.4;
    const row = Math.floor(wy / bh), col = wx / bw + (row & 1) * 0.5 + h01(row, seed, 1) * 0.4;
    const fx = col - Math.floor(col), fy = wy / bh - row;
    const joint = Math.min(ss(0, 0.09, fx), ss(1, 0.91, fx), ss(0, 0.16, fy), ss(1, 0.84, fy));
    const k = (0.62 + h01(row, Math.floor(col), seed) * 0.32 + noise.fbm(x / 7, y / 7, { seed, octaves: 3 }) * 0.2) * (0.42 + joint * 0.58) * 255;
    return [Math.min(255, k), Math.min(255, k * 1.02), Math.min(255, k * 1.03), 255];
  }, "multiply");
  shadeInside(l, (x, y) => {
    const a = ss(0.15, 0.6, noise.fbm(x / 11, y / 8, { seed: seed + 5, octaves: 4 }) + 0.75 - (base - y) / moss);
    return a > 0 ? [40, 84, 62, a * 215] : null;
  });
}

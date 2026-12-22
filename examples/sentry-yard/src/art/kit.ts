// A small model renderer for the yard's art. Soldiers, turrets, walls, crates and props are
// built from simple solids (balls, limbs, cylinders, chamfered blocks) in ground units, seen
// through the game's own isometric view, and shaded into sprites once, when the atlas bakes:
// smooth normals, occlusion, a cast shadow, worn edges, metal and a wet sheen. Each sprite
// also gets a normal map from the same surfaces, so the scene's lights shade it as it plays.
//
// Model space: x and y are the ground axes of the game, z is up. A sphere stays round on
// screen, so one unit of model height draws 1.2247 pixels tall; `H` converts from pixels.

import { type Painter, defineSprite } from "@blackiron-studio/engine/art";
import { fine, grit } from "./noise.ts";

export type V3 = readonly [number, number, number];
export type RGB = readonly [number, number, number];

/** Model height of one screen pixel of height. */
export const H = 1 / Math.sqrt(1.5);

export const hex = (s: string): RGB => {
  const n = parseInt(s.slice(1), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
};
export const mix = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export const mul = (a: RGB, k: number): RGB => [a[0] * k, a[1] * k, a[2] * k];
export const sat = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);
export const step = (lo: number, hi: number, v: number): number => {
  const t = sat((v - lo) / (hi - lo));
  return t * t * (3 - 2 * t);
};

export interface Mat {
  color: RGB;
  /** Highlight strength and tightness. */
  spec?: number;
  gloss?: number;
  /** 0 paint or cloth, 1 bare metal: how much it mirrors the sky and ground. */
  metal?: number;
  /** Bright, chipped edges. */
  wear?: number;
  /** Fine surface variation. */
  grain?: number;
  /** Lights up by itself: 1 is its full colour, unshaded. */
  glow?: number;
  /** Colour at a point in the part's own space; returns the albedo. `up` is 1 on a floor, 0 on a wall. */
  tex?: (x: number, y: number, z: number, c: RGB, up: number) => RGB;
}

// ----------------------------------------------------------------------------- transforms

/** Rows of a 3x4 matrix. */
export type Xf = readonly number[];
export const ID: Xf = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0];
export function times(a: Xf, b: Xf): Xf {
  const o: number[] = [];
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 4; c++) o.push(a[r * 4] * b[c] + a[r * 4 + 1] * b[4 + c] + a[r * 4 + 2] * b[8 + c] + (c === 3 ? a[r * 4 + 3] : 0));
  }
  return o;
}
export const move = (x: number, y: number, z: number): Xf => [1, 0, 0, x, 0, 1, 0, y, 0, 0, 1, z];
export const turnZ = (a: number): Xf => [Math.cos(a), -Math.sin(a), 0, 0, Math.sin(a), Math.cos(a), 0, 0, 0, 0, 1, 0];
/** Positive tips +x downward. */
export const turnY = (a: number): Xf => [Math.cos(a), 0, Math.sin(a), 0, 0, 1, 0, 0, -Math.sin(a), 0, Math.cos(a), 0];
export const turnX = (a: number): Xf => [1, 0, 0, 0, 0, Math.cos(a), -Math.sin(a), 0, 0, Math.sin(a), Math.cos(a), 0];
const at = (m: Xf, p: V3): [number, number, number] => [
  m[0] * p[0] + m[1] * p[1] + m[2] * p[2] + m[3],
  m[4] * p[0] + m[5] * p[1] + m[6] * p[2] + m[7],
  m[8] * p[0] + m[9] * p[1] + m[10] * p[2] + m[11],
];
/** Inverse of a rotation and translation. */
function back(m: Xf): Xf {
  const [a, b, c, x, d, e, f, y, g, h, i, z] = m;
  return [a, d, g, -(a * x + d * y + g * z), b, e, h, -(b * x + e * y + h * z), c, f, i, -(c * x + f * y + i * z)];
}

// The camera: right, up and toward the viewer, scaled so a unit is a pixel.
const R2 = Math.SQRT2;
export const VIEW: Xf = [1, -1, 0, 0, -0.5, -0.5, Math.sqrt(1.5), 0, 0.6123724 * R2, 0.6123724 * R2, 0.5 * R2, 0];
const VIEW_BACK: Xf = [0.5, -0.25, 0.4330127, 0, -0.5, -0.25, 0.4330127, 0, 0, 0.6123724, 0.3535534, 0];

const norm = (v: V3): [number, number, number] => {
  const l = Math.sqrt(v[0] * v[0] + v[1] * v[1] + v[2] * v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
};
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

/** The key light, over the viewer's left shoulder, and a fill from the right (camera axes). */
const KEY = norm([-0.62, 0.62, 0.48]);
const FILL = norm([0.85, 0.1, 0.5]);
const HALF = norm([KEY[0], KEY[1], KEY[2] + 1]);

// ----------------------------------------------------------------------------- solids

const HIT = { w: 0, nx: 0, ny: 0, nz: 1, edge: 0 };

interface Solid {
  kind: 0 | 1 | 2;
  mat: Mat;
  /** Model space to the part's own space, for textures. */
  own: Xf;
  /** Data in model space. */
  a: V3;
  b: V3;
  ra: number;
  rb: number;
  m: Xf | null;
  planes: number[][];
  bevel: number;
  corners: V3[];
}
interface Ready {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  hit(x: number, y: number): boolean;
}

/** Compile a solid for a view (rows: right, up, toward). */
function ready(s: Solid, v: Xf, scale: number): Ready {
  if (s.kind === 0) {
    // An ellipsoid: `m` maps the unit ball to it.
    const m = times(v, s.m as Xf);
    const c = [m[3], m[7], m[11]];
    const ex = Math.hypot(m[0], m[1], m[2]), ey = Math.hypot(m[4], m[5], m[6]);
    const det = m[0] * (m[5] * m[10] - m[6] * m[9]) - m[1] * (m[4] * m[10] - m[6] * m[8]) + m[2] * (m[4] * m[9] - m[5] * m[8]);
    const i = [
      (m[5] * m[10] - m[6] * m[9]) / det, (m[2] * m[9] - m[1] * m[10]) / det, (m[1] * m[6] - m[2] * m[5]) / det,
      (m[6] * m[8] - m[4] * m[10]) / det, (m[0] * m[10] - m[2] * m[8]) / det, (m[2] * m[4] - m[0] * m[6]) / det,
      (m[4] * m[9] - m[5] * m[8]) / det, (m[1] * m[8] - m[0] * m[9]) / det, (m[0] * m[5] - m[1] * m[4]) / det,
    ];
    const dx = i[2], dy = i[5], dz = i[8], dd = dx * dx + dy * dy + dz * dz;
    return {
      x0: c[0] - ex, x1: c[0] + ex, y0: c[1] - ey, y1: c[1] + ey,
      hit(x, y) {
        const px = x - c[0], py = y - c[1];
        const ox = i[0] * px + i[1] * py, oy = i[3] * px + i[4] * py, oz = i[6] * px + i[7] * py;
        const b = ox * dx + oy * dy + oz * dz, q = b * b - dd * (ox * ox + oy * oy + oz * oz - 1);
        if (q < 0) return false;
        const t = (-b + Math.sqrt(q)) / dd;
        const qx = ox + dx * t, qy = oy + dy * t, qz = oz + dz * t;
        const nx = i[0] * qx + i[3] * qy + i[6] * qz, ny = i[1] * qx + i[4] * qy + i[7] * qz, nz = i[2] * qx + i[5] * qy + i[8] * qz;
        const l = 1 / Math.sqrt(nx * nx + ny * ny + nz * nz);
        HIT.w = c[2] + t; HIT.nx = nx * l; HIT.ny = ny * l; HIT.nz = nz * l; HIT.edge = 0;
        return true;
      },
    };
  }
  if (s.kind === 1) {
    // A cone between two ends: round ends when bevel is negative (a limb), flat caps otherwise.
    const a = at(v, s.a), b = at(v, s.b), ra = s.ra * scale, rb = s.rb * scale;
    const round = s.bevel < 0, bevel = Math.max(0.3, s.bevel * scale);
    const ax = b[0] - a[0], ay = b[1] - a[1], az = b[2] - a[2], L = Math.hypot(ax, ay, az) || 1e-6;
    const ux = ax / L, uy = ay / L, uz = az / L, k = (rb - ra) / L;
    const r = Math.max(ra, rb);
    const cap = (px: number, py: number, c: number[], rad: number, sign: number): boolean => {
      if (uz * sign < 1e-4) return false;
      const t = (c[0] * ux + c[1] * uy + c[2] * uz - px * ux - py * uy) / uz;
      const dx = px - c[0], dy = py - c[1], dz = t - c[2], d = Math.sqrt(dx * dx + dy * dy + dz * dz);
      if (d > rad) return false;
      if (t <= HIT.w) return true;
      const e = sat((d - rad + bevel) / bevel) * 0.6;
      HIT.w = t; HIT.edge = e;
      const n = norm([ux * sign + (dx / (d || 1)) * e, uy * sign + (dy / (d || 1)) * e, uz * sign + (dz / (d || 1)) * e]);
      HIT.nx = n[0]; HIT.ny = n[1]; HIT.nz = n[2];
      return true;
    };
    const ball = (px: number, py: number, c: number[], rad: number): boolean => {
      const dx = px - c[0], dy = py - c[1], q = rad * rad - dx * dx - dy * dy;
      if (q < 0) return false;
      const dz = Math.sqrt(q);
      if (c[2] + dz <= HIT.w) return true;
      HIT.w = c[2] + dz; HIT.nx = dx / rad; HIT.ny = dy / rad; HIT.nz = dz / rad; HIT.edge = 0;
      return true;
    };
    return {
      x0: Math.min(a[0] - r, b[0] - r), x1: Math.max(a[0] + r, b[0] + r), y0: Math.min(a[1] - r, b[1] - r), y1: Math.max(a[1] + r, b[1] + r),
      hit(x, y) {
        HIT.w = -1e9;
        let ok = false;
        // Side: |p - a|^2 - h^2 = (ra + k h)^2 with h the distance along the axis.
        const px = x - a[0], py = y - a[1];
        const h0 = px * ux + py * uy;
        const A = 1 - uz * uz - k * k * uz * uz;
        const B = -h0 * uz - k * uz * (ra + k * h0);
        const C = px * px + py * py - h0 * h0 - (ra + k * h0) ** 2;
        const q = B * B - A * C;
        if (q >= 0 && Math.abs(A) > 1e-6) {
          const t = (-B + Math.sqrt(q)) / A, h = h0 + t * uz;
          if (h >= 0 && h <= L) {
            const rad = ra + k * h || 1e-6;
            const e = round ? 0 : Math.max(sat((bevel - h) / bevel), sat((h - L + bevel) / bevel)) * 0.6;
            const sgn = h < L / 2 ? -1 : 1;
            const n = norm([(px - ux * h) / rad - ux * k + ux * sgn * e, (py - uy * h) / rad - uy * k + uy * sgn * e, (t - uz * h) / rad - uz * k + uz * sgn * e]);
            HIT.w = a[2] + t; HIT.nx = n[0]; HIT.ny = n[1]; HIT.nz = n[2]; HIT.edge = e;
            ok = true;
          }
        }
        if (round) {
          if (ball(x, y, a, ra)) ok = true;
          if (ball(x, y, b, rb)) ok = true;
        } else {
          if (cap(x, y, a, ra, -1)) ok = true;
          if (cap(x, y, b, rb, 1)) ok = true;
        }
        return ok;
      },
    };
  }
  // A convex block: planes n . p <= d in view space.
  const n = s.planes.length;
  const P = new Float64Array(n * 4);
  const inv = scale * scale;
  s.planes.forEach((p, i) => {
    // Normals turn with the view (rotation and an even scale).
    const nx = (v[0] * p[0] + v[1] * p[1] + v[2] * p[2]) / scale, ny = (v[4] * p[0] + v[5] * p[1] + v[6] * p[2]) / scale, nz = (v[8] * p[0] + v[9] * p[1] + v[10] * p[2]) / scale;
    P[i * 4] = nx; P[i * 4 + 1] = ny; P[i * 4 + 2] = nz;
    P[i * 4 + 3] = p[3] * scale + (nx * v[3] + ny * v[7] + nz * v[11]) * (inv ? 1 : 1);
  });
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const c of s.corners) {
    const q = at(v, c);
    x0 = Math.min(x0, q[0]); x1 = Math.max(x1, q[0]); y0 = Math.min(y0, q[1]); y1 = Math.max(y1, q[1]);
  }
  const bev = Math.max(0.35, s.bevel * scale);
  return {
    x0, y0, x1, y1,
    hit(x, y) {
      let front = Infinity, rear = -Infinity, hitAt = -1;
      for (let i = 0, o = 0; i < n; i++, o += 4) {
        const nz = P[o + 2], room = P[o + 3] - P[o] * x - P[o + 1] * y;
        if (nz > 1e-6) {
          const t = room / nz;
          if (t < front) { front = t; hitAt = i; }
        } else if (nz < -1e-6) {
          const t = room / nz;
          if (t > rear) rear = t;
        } else if (room < 0) return false;
      }
      if (hitAt < 0 || front < rear) return false;
      // Round the edges: nearby planes lean the normal toward them.
      let nx = 0, ny = 0, nz = 0, edge = 0;
      for (let i = 0, o = 0; i < n; i++, o += 4) {
        const gap = P[o + 3] - P[o] * x - P[o + 1] * y - P[o + 2] * front;
        if (gap >= bev) continue;
        const w = 1 - Math.max(0, gap) / bev, k = i === hitAt ? 1 : w * w;
        nx += P[o] * k; ny += P[o + 1] * k; nz += P[o + 2] * k;
        if (i !== hitAt && k > edge) edge = k;
      }
      const l = 1 / (Math.sqrt(nx * nx + ny * ny + nz * nz) || 1);
      HIT.w = front; HIT.nx = nx * l; HIT.ny = ny * l; HIT.nz = nz * l; HIT.edge = edge;
      return true;
    },
  };
}

// ----------------------------------------------------------------------------- models

export class Model {
  readonly solids: Solid[] = [];
  private x: Xf = ID;

  /** Build parts inside a moved and turned frame. */
  in(x: Xf, fn: (m: this) => void): this {
    const saved = this.x;
    this.x = times(saved, x);
    fn(this);
    this.x = saved;
    return this;
  }

  /** A point of the current frame in model space. */
  point(p: V3): [number, number, number] {
    return at(this.x, p);
  }

  private push(s: Partial<Solid> & { kind: 0 | 1 | 2; mat: Mat }): this {
    this.solids.push({ own: back(this.x), a: [0, 0, 0], b: [0, 0, 0], ra: 0, rb: 0, m: null, planes: [], bevel: 0, corners: [], ...s });
    return this;
  }

  ball(c: V3, r: number | V3, mat: Mat): this {
    const [rx, ry, rz] = typeof r === "number" ? [r, r, r] : r;
    return this.push({ kind: 0, mat, m: times(this.x, [rx, 0, 0, c[0], 0, ry, 0, c[1], 0, 0, rz, c[2]]) });
  }

  /** A tapered rod with round ends. */
  limb(a: V3, b: V3, ra: number, rb: number, mat: Mat): this {
    return this.push({ kind: 1, mat, a: at(this.x, a), b: at(this.x, b), ra, rb, bevel: -1 });
  }

  /** A tapered cylinder with flat ends. */
  rod(a: V3, b: V3, ra: number, rb: number, mat: Mat, bevel = 0.4): this {
    return this.push({ kind: 1, mat, a: at(this.x, a), b: at(this.x, b), ra, rb, bevel });
  }

  /**
   * A block centred at `c` with full sizes `s`. `chamfer` cuts its long edges; `top` and `front`
   * shrink the top (x, y) or the +x end (y, z) for wedges and cowls.
   */
  block(c: V3, s: V3, mat: Mat, o: { bevel?: number; chamfer?: number; top?: [number, number]; front?: [number, number]; axis?: "x" | "y" | "z" } = {}): this {
    const [hx, hy, hz] = [s[0] / 2, s[1] / 2, s[2] / 2];
    const tx = o.top?.[0] ?? 1, ty = o.top?.[1] ?? 1, fy = o.front?.[0] ?? 1, fz = o.front?.[1] ?? 1;
    const local: number[][] = [];
    const add = (nx: number, ny: number, nz: number, px: number, py: number, pz: number) => {
      const n = norm([nx, ny, nz]);
      local.push([n[0], n[1], n[2], n[0] * px + n[1] * py + n[2] * pz]);
    };
    const sx = (hx * (1 - tx)) / (2 * hz), sy = (hy * (1 - ty)) / (2 * hz), gy = (hy * (1 - fy)) / (2 * hx), gz = (hz * (1 - fz)) / (2 * hx);
    add(1, 0, sx, hx, 0, -hz); add(-1, 0, sx, -hx, 0, -hz);
    add(gy, 1, sy, -hx, hy, -hz); add(gy, -1, sy, -hx, -hy, -hz);
    add(gz, 0, 1, -hx, 0, hz); add(gz, 0, -1, -hx, 0, -hz);
    const ch = o.chamfer ?? 0;
    if (ch > 0) {
      const ax = o.axis ?? "z";
      for (const i of [-1, 1]) {
        for (const j of [-1, 1]) {
          if (ax === "z") add(i, j, 0, i * hx, j * (hy - ch), 0);
          else if (ax === "x") add(0, i, j, 0, i * hy, j * (hz - ch));
          else add(i, 0, j, i * hx, 0, j * (hz - ch));
        }
      }
    }
    const corners: V3[] = [];
    for (const i of [-1, 1]) for (const j of [-1, 1]) for (const k of [-1, 1]) corners.push(at(this.x, [c[0] + i * hx, c[1] + j * hy, c[2] + k * hz]));
    const m = times(this.x, move(...c));
    const planes = local.map((p) => {
      const nx = m[0] * p[0] + m[1] * p[1] + m[2] * p[2], ny = m[4] * p[0] + m[5] * p[1] + m[6] * p[2], nz = m[8] * p[0] + m[9] * p[1] + m[10] * p[2];
      return [nx, ny, nz, p[3] + nx * m[3] + ny * m[7] + nz * m[11]];
    });
    return this.push({ kind: 2, mat, planes, corners, bevel: o.bevel ?? 0.5 });
  }

  /** Screen bounds in pixels from the origin, y down. */
  bounds(): { x0: number; y0: number; x1: number; y1: number } {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const s of this.solids) {
      const r = ready(s, VIEW, R2);
      x0 = Math.min(x0, r.x0); x1 = Math.max(x1, r.x1); y0 = Math.min(y0, -r.y1); y1 = Math.max(y1, -r.y0);
    }
    return { x0, y0, x1, y1 };
  }
}

/** Where a model point draws, in pixels from the origin (y down). */
export function onScreen(p: V3): [number, number] {
  const q = at(VIEW, p);
  return [q[0], -q[1]];
}

// ----------------------------------------------------------------------------- shading

export interface ShadeOptions {
  /** Darken near the ground, over this many units. */
  ground?: number;
  /** Cast the key light's shadow within the model. */
  shadow?: boolean;
  /** Blacken with soot, 0..1. */
  soot?: number;
  /** Occlusion reach in pixels. */
  reach?: number;
  /** Pixels above the ground the sprite's origin sits: a block's top, for the tile map. */
  lift?: number;
}

interface Buffers { w: number; h: number; depth: Float32Array; N: Float32Array; id: Int16Array; edge: Float32Array }

/** One row of one solid into the buffers, nearest wins. Small, so it compiles well. */
function row(b: Buffers, r: Ready, si: number, y: number, ax: number, bx: number, py: number, x0: number, dx: number): void {
  const { depth, N, id, edge } = b, o = y * b.w;
  let inside = false;
  for (let x = ax; x <= bx; x++) {
    if (!r.hit(x * dx + x0, py)) { if (inside) return; continue; }
    inside = true;
    const i = o + x;
    if (HIT.w <= depth[i]) continue;
    depth[i] = HIT.w; N[i * 3] = HIT.nx; N[i * 3 + 1] = HIT.ny; N[i * 3 + 2] = HIT.nz; id[i] = si; edge[i] = HIT.edge;
  }
}
function depthRow(d: Float32Array, r: Ready, o: number, ax: number, bx: number, py: number, x0: number, dx: number): void {
  let inside = false;
  for (let x = ax; x <= bx; x++) {
    if (!r.hit(x * dx + x0, py)) { if (inside) return; continue; }
    inside = true;
    if (HIT.w > d[o + x]) d[o + x] = HIT.w;
  }
}

/** Draw a model into a colour painter and its normals, both `density` texels per pixel. */
function draw(model: Model, color: Painter, normals: Painter, ox: number, oy: number, o: ShadeOptions): void {
  const D = color.density, W = color.width, Hh = color.height, S = 2;
  const w = W * S, h = Hh * S, k = D * S, n = w * h;
  const depth = new Float32Array(n).fill(-1e9);
  const N = new Float32Array(n * 3), id = new Int16Array(n).fill(-1), edge = new Float32Array(n);
  const solids = model.solids;
  const buf: Buffers = { w, h, depth, N, id, edge };
  solids.forEach((s, si) => {
    const r = ready(s, VIEW, R2);
    const ax = Math.max(0, Math.floor((r.x0 + ox) * k)), bx = Math.min(w - 1, Math.ceil((r.x1 + ox) * k));
    const ay = Math.max(0, Math.floor((oy - r.y1) * k)), by = Math.min(h - 1, Math.ceil((oy - r.y0) * k));
    for (let y = ay; y <= by; y++) row(buf, r, si, y, ax, bx, oy - (y + 0.5) / k, 0.5 / k - ox, 1 / k);
  });

  // The key light's own depth map, for shadows of one part on another.
  let lit: { d: Float32Array; w: number; h: number; x0: number; y0: number; m: Xf } | null = null;
  if (o.shadow !== false) {
    // Light axes in model space.
    const L = norm(at([VIEW_BACK[0], VIEW_BACK[1], VIEW_BACK[2], 0, VIEW_BACK[4], VIEW_BACK[5], VIEW_BACK[6], 0, VIEW_BACK[8], VIEW_BACK[9], VIEW_BACK[10], 0], KEY));
    const r = norm(cross([0, 0, 1], L)), u = cross(L, r);
    const m: Xf = [r[0], r[1], r[2], 0, u[0], u[1], u[2], 0, L[0], L[1], L[2], 0];
    const list = solids.map((s) => ready(s, m, 1));
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const q of list) { x0 = Math.min(x0, q.x0); y0 = Math.min(y0, q.y0); x1 = Math.max(x1, q.x1); y1 = Math.max(y1, q.y1); }
    const res = Math.min(2.2, 260 / Math.max(x1 - x0, y1 - y0));
    const sw = Math.ceil((x1 - x0) * res) + 2, sh = Math.ceil((y1 - y0) * res) + 2;
    const d = new Float32Array(sw * sh).fill(-1e9);
    for (const q of list) {
      const ax = Math.floor((q.x0 - x0) * res), bx = Math.ceil((q.x1 - x0) * res), ay = Math.floor((q.y0 - y0) * res), by = Math.ceil((q.y1 - y0) * res);
      for (let y = Math.max(0, ay); y <= Math.min(sh - 1, by); y++) depthRow(d, q, y * sw, Math.max(0, ax), Math.min(sw - 1, bx), (y + 0.5) / res + y0, 0.5 / res + x0, 1 / res);
    }
    lit = { d, w: sw, h: sh, x0, y0, m };
    (lit as { res?: number }).res = res;
  }
  const res = (lit as { res?: number } | null)?.res ?? 1;

  const reach = (o.reach ?? 5) * k;
  const TAPS = 8, dirs = new Int32Array(TAPS * 2);
  for (let i = 0; i < TAPS; i++) { const a = i * 2.39996, q = reach * Math.sqrt((i + 0.6) / TAPS); dirs[i * 2] = Math.round(Math.cos(a) * q); dirs[i * 2 + 1] = Math.round(Math.sin(a) * q); }
  const range = (o.reach ?? 5) * 1.6;
  const out = color.data, nout = normals.data;
  const ld = lit?.d ?? new Float32Array(0), lw2 = lit?.w ?? 0, lh2 = lit?.h ?? 0;
  const [LA, LB, LC, , LD, LE, LF, , LG, LI, LJ] = lit?.m ?? ID;
  const LX = lit?.x0 ?? 0, LY = lit?.y0 ?? 0;
  const [KX, KY, KZ] = KEY, [FX, FY, FZ] = FILL, [HX, HY, HZ] = HALF;
  const soot = o.soot ?? 0;
  for (let ty = 0; ty < Hh; ty++) {
    for (let tx = 0; tx < W; tx++) {
      let cr = 0, cg = 0, cb = 0, ca = 0, nx = 0, ny = 0, nz = 0;
      // Occlusion once per texel, from its first covered sample.
      let ao = -1, covered = 0;
      const i0 = ty * 2 * w + tx * 2, a0 = id[i0], a1 = id[i0 + 1], a2 = id[i0 + w], a3 = id[i0 + w + 1];
      if (a0 < 0 && a1 < 0 && a2 < 0 && a3 < 0) continue;
      // Inside one flat or smooth part a single sample stands for all four.
      const plain = a0 === a1 && a0 === a2 && a0 === a3 && Math.abs(N[i0 * 3] - N[(i0 + w + 1) * 3]) + Math.abs(N[i0 * 3 + 1] - N[(i0 + w + 1) * 3 + 1]) < 0.3;
      for (let s = 0; s < (plain ? 1 : 4); s++) {
        const x = tx * 2 + (s & 1), y = ty * 2 + (s >> 1), i = y * w + x;
        const si = id[i];
        if (si < 0) continue;
        covered += plain ? 4 : 1;
        const d0 = depth[i];
        if (ao < 0) {
          let q = 0;
          for (let j = 0; j < TAPS; j++) {
            const xx = x + dirs[j * 2], yy = y + dirs[j * 2 + 1];
            if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
            const dd = depth[yy * w + xx] - d0;
            if (dd > 0.5) q += dd < range ? Math.min(1, dd / 3) : Math.max(0, 1 - (dd - range) / range) * 0.5;
          }
          ao = 1 - (q / TAPS) * 0.85;
        }
        const Nx = N[i * 3], Ny = N[i * 3 + 1], Nz = N[i * 3 + 2];
        const sx = (x + 0.5) / k - ox, sy = oy - (y + 0.5) / k;
        const mx = VIEW_BACK[0] * sx + VIEW_BACK[1] * sy + VIEW_BACK[2] * d0, my = VIEW_BACK[4] * sx + VIEW_BACK[5] * sy + VIEW_BACK[6] * d0, mz = VIEW_BACK[9] * sy + VIEW_BACK[10] * d0;
        const solid = solids[si], mat = solid.mat;
        const up = Ny * 0.866 + Nz * 0.5;
        let c = mat.color;
        if (mat.tex) {
          const q = solid.own;
          c = mat.tex(q[0] * mx + q[1] * my + q[2] * mz + q[3], q[4] * mx + q[5] * my + q[6] * mz + q[7], q[8] * mx + q[9] * my + q[10] * mz + q[11], c, up);
        }
        const g = fine(mx * 0.9 + mz * 0.31, my * 0.9 + mz * 0.83);
        let shade = 1;
        if (lit) {
          const e = 0.55;
          const lx = LA * mx + LB * my + LC * mz, ly = LD * mx + LE * my + LF * mz, lw = LG * mx + LI * my + LJ * mz;
          const gx = (lx - LX) * res - 0.5, gy = (ly - LY) * res - 0.5;
          const ix = Math.floor(gx), iy = Math.floor(gy), fx = gx - ix, fy = gy - iy;
          if (ix >= 0 && iy >= 0 && ix + 1 < lw2 && iy + 1 < lh2) {
            const j = iy * lw2 + ix, lim = lw + e + 0.6 / res;
            shade = ((ld[j] < lim ? 1 - fx : 0) + (ld[j + 1] < lim ? fx : 0)) * (1 - fy) + ((ld[j + lw2] < lim ? 1 - fx : 0) + (ld[j + lw2 + 1] < lim ? fx : 0)) * fy;
          }
        }
        const key = Math.max(0, Nx * KX + Ny * KY + Nz * KZ) * shade;
        const fill = Math.max(0, Nx * FX + Ny * FY + Nz * FZ);
        const near = o.ground ? 0.55 + 0.45 * step(-1, o.ground, mz) : 1;
        const amb = (0.3 + 0.2 * (up * 0.5 + 0.5)) * ao * near;
        const kk = key * 0.86 * (0.35 + 0.65 * ao);
        const grain = 1 + (g - 0.5) * (mat.grain ?? 0.16) * 2;
        let r = c[0] * grain, gg = c[1] * grain, b = c[2] * grain;
        const wear = edge[i] < 0.05 || !mat.wear ? 0 : mat.wear * edge[i] * step(0.38, 0.62, grit(mx * 0.7 + mz, my * 0.7 - mz * 0.6) * 0.6 + edge[i] * 0.4);
        if (wear > 0) { r += (0.72 - r) * wear; gg += (0.73 - gg) * wear; b += (0.72 - b) * wear; }
        if (soot > 0) {
          const q = soot * step(0.25, 0.65, grit(mx * 0.12 + 3, my * 0.12 + mz * 0.12) * 0.8 + 0.25);
          r *= 1 - q * 0.86; gg *= 1 - q * 0.88; b *= 1 - q * 0.88;
        }
        // Light: cool key, warm fill from the yard's lamps.
        let lr = r * (amb * 0.92 + kk * 0.97 + fill * 0.2 * ao * near), lg = gg * (amb * 0.98 + kk + fill * 0.165 * ao * near), lb = b * (amb * 1.12 + kk * 1.04 + fill * 0.12 * ao * near);
        const metal = mat.metal ?? 0;
        if (metal > 0) {
          // Mirror a dark sky over a bright horizon over wet ground.
          const rz = 2 * Nz, ry = rz * Ny, rup = ry * 0.866 + (rz * Nz - 1) * 0.5;
          const env = 0.1 + 0.95 * Math.exp(-((rup - 0.28) ** 2) / 0.05) + 0.3 * step(0.4, 1, rup);
          const q = metal * (0.3 + 0.7 * ao) * near;
          lr += r * env * 0.7 * q; lg += gg * env * 0.74 * q; lb += b * env * 0.8 * q;
        }
        const nh = Math.max(0, Nx * HX + Ny * HY + Nz * HZ);
        const sp = shade > 0 ? (mat.spec ?? 0.12) * nh ** (mat.gloss ?? 18) * shade * ao : 0;
        const rn = 1 - Nz, rim = rn * rn * rn * Math.max(0, Ny * 0.8 + 0.25) * 0.34 * ao;
        lr += sp + rim * 0.62; lg += sp + rim * 0.76; lb += sp * 1.04 + rim;
        const glow = mat.glow ?? 0;
        if (glow > 0) { lr += (c[0] - lr) * glow; lg += (c[1] - lg) * glow; lb += (c[2] - lb) * glow; }
        // A soft shoulder keeps highlights from clipping.
        if (glow <= 0.5) {
          if (lr > 0.7) lr = 0.7 + 0.3 * (1 - Math.exp((0.7 - lr) / 0.3));
          if (lg > 0.7) lg = 0.7 + 0.3 * (1 - Math.exp((0.7 - lg) / 0.3));
          if (lb > 0.7) lb = 0.7 + 0.3 * (1 - Math.exp((0.7 - lb) / 0.3));
        }
        cr += lr; cg += lg; cb += lb; ca++;
        nx += Nx; ny += Ny; nz += Nz;
      }
      if (!ca) continue;
      const i = (ty * W + tx) * 4;
      out[i] = Math.round((cr / ca) * 85) * 3; out[i + 1] = Math.round((cg / ca) * 85) * 3; out[i + 2] = Math.round((cb / ca) * 85) * 3; out[i + 3] = (covered / 4) * 255;
      const l = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
      // Normals in steps of eight and colours in steps of two pack far smaller.
      nout[i] = Math.round((nx / l) * 15.9 + 15.9) * 8; nout[i + 1] = Math.round((ny / l) * 15.9 + 15.9) * 8; nout[i + 2] = Math.round((nz / l) * 15.9 + 15.9) * 8; nout[i + 3] = 255;
    }
  }
}

/**
 * Register a sprite of a model. The sprite is cut to the model's bounds, its origin at the
 * model's origin (the ground under it), and painted with its normal map when the atlas bakes.
 */
export function sprite3(name: string, build: (m: Model) => void, o: ShadeOptions & { density?: number; after?: (p: Painter, ox: number, oy: number) => void; pad?: number } = {}): string {
  const density = o.density ?? 2.5, pad = o.pad ?? 1;
  const model = new Model();
  build(model);
  const b = model.bounds();
  const x0 = Math.floor(b.x0 - pad), y0 = Math.floor(b.y0 - pad);
  // Whole texels: even sizes at half densities.
  const even = (v: number) => (Number.isInteger(density) ? Math.ceil(v) : Math.ceil(v / 2) * 2);
  const w = even(b.x1 + pad - x0), h = even(b.y1 + pad - y0);
  let normals: Painter | null = null;
  return defineSprite(
    name,
    {
      w, h, density, origin: [-x0 / w, (-y0 - (o.lift ?? 0)) / h],
      normal: (p) => {
        if (normals) p.data.set(normals.data);
        normals = null;
      },
    },
    (p) => {
      const n = p.blank();
      draw(model, p, n, -x0, -y0, o);
      normals = n;
      o.after?.(p, -x0, -y0);
    },
  );
}

// The modelling kit: the engine's ShapeBuilder3D (chamfered extrusions and lathes) with tubes, turned
// and placed boxes and cloth-like solids meshed from a distance field, gathered into models whose
// parts are named by finish. The presentation gives each finish its material.

import { Geometry3D, ShapeBuilder3D } from "@blackiron-studio/engine/three";

export type V2 = readonly [number, number];
export type V3 = [number, number, number];

/** How a part looks. Each finish has a surface material and a worn one for its chamfers. */
export type Finish =
  | "gunmetal" | "polymer" | "ceramic" | "bone" | "steel" | "rubber" | "orange" | "void" | "brass"
  | "glove" | "sleeve" | "leather" | "shellRed" | "glass"
  | "hullLight" | "hullDark" | "armour" | "armourRed" | "mech"
  | "sheet" | "sheetDark" | "sheetTeal" | "sheetOrange" | "sheetRed" | "sheetWhite" | "girder" | "bare" | "concrete" | "grate" | "hazard" | "yellow" | "black" | "cable";

const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: V3): V3 => {
  const l = Math.hypot(...a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};

/** Box-projected UVs at `s` repeats per metre. */
export function boxUV(p: ArrayLike<number>, n: ArrayLike<number>, s: number): number[] {
  const uv: number[] = [];
  for (let i = 0; i < p.length; i += 3) {
    const ax = Math.abs(n[i]),
      ay = Math.abs(n[i + 1]),
      az = Math.abs(n[i + 2]);
    if (ay >= ax && ay >= az) uv.push(p[i] * s, p[i + 2] * s);
    else if (ax >= az) uv.push(p[i + 2] * s, -p[i + 1] * s);
    else uv.push(p[i] * s, -p[i + 1] * s);
  }
  return uv;
}

interface Raw {
  p: number[];
  n: number[];
  uv: number[];
  i: number[];
}
const append = (o: Raw, p: ArrayLike<number>, n: ArrayLike<number>, uv: ArrayLike<number>, i: ArrayLike<number>) => {
  const base = o.p.length / 3;
  for (let k = 0; k < p.length; k++) {
    o.p.push(p[k]);
    o.n.push(n[k]);
  }
  for (let k = 0; k < uv.length; k++) o.uv.push(uv[k]);
  for (let k = 0; k < i.length; k++) o.i.push(i[k] + base);
};

/** Several geometries as one. */
export function merge(list: readonly Geometry3D[]): Geometry3D {
  if (list.length === 1) return list[0];
  const o: Raw = { p: [], n: [], uv: [], i: [] };
  for (const g of list) append(o, g.positions, g.normals, g.uvs, g.indices);
  return new Geometry3D(o.p, o.n, o.i, o.uv);
}

const PLAIN_FACES: readonly (readonly [V3, V3, V3])[] = [
  [[1, 0, 0], [0, 0, -1], [0, 1, 0]],
  [[-1, 0, 0], [0, 0, 1], [0, 1, 0]],
  [[0, 1, 0], [1, 0, 0], [0, 0, -1]],
  [[0, -1, 0], [1, 0, 0], [0, 0, 1]],
  [[0, 0, 1], [1, 0, 0], [0, 1, 0]],
  [[0, 0, -1], [-1, 0, 0], [0, 1, 0]],
];

export class Sculpt extends ShapeBuilder3D {
  private raw: Raw = { p: [], n: [], uv: [], i: [] };
  /** Chamfers narrower than this (metres) are left out of boxes: 12 triangles instead of about 44. */
  chamferFrom = 0;

  override box(w: number, h: number, d: number, o: { at?: readonly [number, number, number]; rot?: readonly [number, number, number]; bevel?: number; corner?: number; sharp?: number } = {}): this {
    if ((o.bevel ?? 0.006) >= this.chamferFrom) return super.box(w, h, d, o);
    const [rx, ry, rz] = o.rot ?? [0, 0, 0],
      at = o.at ?? [0, 0, 0],
      half = [w / 2, h / 2, d / 2],
      s = this.uvScale;
    // Turned about x, then y, then z, as ShapeBuilder3D places its parts.
    const turn = ([x, y, z]: V3): V3 => {
      const y1 = y * Math.cos(rx) - z * Math.sin(rx),
        z1 = y * Math.sin(rx) + z * Math.cos(rx),
        x2 = x * Math.cos(ry) + z1 * Math.sin(ry);
      return [x2 * Math.cos(rz) - y1 * Math.sin(rz), x2 * Math.sin(rz) + y1 * Math.cos(rz), -x * Math.sin(ry) + z1 * Math.cos(ry)];
    };
    for (const [n, u, v] of PLAIN_FACES) {
      const base = this.raw.p.length / 3,
        normal = turn(n),
        lu = Math.abs(u[0] * half[0] + u[1] * half[1] + u[2] * half[2]),
        lv = Math.abs(v[0] * half[0] + v[1] * half[1] + v[2] * half[2]);
      for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
        const p = turn([0, 1, 2].map((k) => (n[k] + u[k] * a + v[k] * b) * half[k]) as V3);
        this.raw.p.push(p[0] + at[0], p[1] + at[1], p[2] + at[2]);
        this.raw.n.push(...normal);
        this.raw.uv.push((a + 1) * lu * s, (1 - b) * lv * s);
      }
      this.raw.i.push(base, base + 1, base + 2, base, base + 2, base + 3);
    }
    return this;
  }

  /** A round tube through `pts`, with one radius or one per point, closed at both ends. */
  tube(pts: readonly V3[], r: number | readonly number[], sides = 8): this {
    const o = this.raw,
      s = this.uvScale,
      rad = (i: number) => (typeof r === "number" ? r : r[Math.min(i, r.length - 1)]);
    let side: V3 | null = null,
      along = 0;
    const rings: number[] = [];
    const push = (p: V3, n: V3, u: number, v: number) => {
      o.p.push(...p);
      o.n.push(...n);
      o.uv.push(u, v);
      return o.p.length / 3 - 1;
    };
    for (const [i, c] of pts.entries()) {
      const t = unit(sub(pts[Math.min(pts.length - 1, i + 1)], pts[Math.max(0, i - 1)]));
      // Carry the side vector along the path, so a bending pipe does not twist.
      const ref: V3 = side ?? (Math.abs(t[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0]);
      const b = unit(cross(t, ref));
      side = unit(cross(b, t));
      if (i) along += Math.hypot(...sub(c, pts[i - 1]));
      rings.push(o.p.length / 3);
      for (let k = 0; k <= sides; k++) {
        const a = (k / sides) * Math.PI * 2,
          ca = Math.cos(a),
          sa = Math.sin(a),
          n: V3 = [b[0] * ca + side[0] * sa, b[1] * ca + side[1] * sa, b[2] * ca + side[2] * sa];
        push([c[0] + n[0] * rad(i), c[1] + n[1] * rad(i), c[2] + n[2] * rad(i)], n, (k / sides) * Math.max(1, Math.round(2 * Math.PI * rad(i) * s)), along * s);
      }
      for (const end of [0, 1])
        if (i === (end ? pts.length - 1 : 0)) {
          const n: V3 = end ? t : [-t[0], -t[1], -t[2]],
            mid = push(c, n, 0, 0),
            first = rings[i];
          const rim: number[] = [];
          for (let k = 0; k <= sides; k++) rim.push(push([o.p[(first + k) * 3], o.p[(first + k) * 3 + 1], o.p[(first + k) * 3 + 2]], n, 0.1, 0.1));
          for (let k = 0; k < sides; k++) end ? o.i.push(mid, rim[k + 1], rim[k]) : o.i.push(mid, rim[k], rim[k + 1]);
        }
    }
    for (let i = 0; i < pts.length - 1; i++)
      for (let k = 0; k < sides; k++) {
        const a = rings[i] + k,
          b = rings[i + 1] + k;
        o.i.push(a, b, a + 1, a + 1, b, b + 1);
      }
    return this;
  }

  /** A chamfered box centred on `at` with its length (d) along `dir` and its height as near `up` as it can. */
  slab(w: number, h: number, d: number, at: V3, dir: V3, up: V3 = [0, 1, 0], bevel = 0.003): this {
    const z = unit(dir),
      x = unit(cross(up, z)),
      y = cross(z, x),
      g = bevel > 0 ? Geometry3D.beveledBox(w, h, d, Math.min(bevel, w * 0.3, h * 0.3, d * 0.3)) : Geometry3D.box(w, h, d),
      turn = (a: ArrayLike<number>, i: number, t: V3): V3 => [0, 1, 2].map((k) => a[i] * x[k] + a[i + 1] * y[k] + a[i + 2] * z[k] + t[k]) as V3;
    const p: number[] = [],
      n: number[] = [];
    for (let i = 0; i < g.positions.length; i += 3) {
      p.push(...turn(g.positions, i, at));
      n.push(...turn(g.normals, i, [0, 0, 0]));
    }
    append(this.raw, p, n, boxUV(g.positions, g.normals, this.uvScale), g.indices);
    return this;
  }

  /** Add a ready-made geometry, moved to `at` and scaled. */
  put(g: Geometry3D, at: V3 = [0, 0, 0], scale = 1): this {
    append(this.raw, Array.from(g.positions, (v, i) => v * scale + at[i % 3]), g.normals, g.uvs ?? boxUV(g.positions, g.normals, this.uvScale), g.indices);
    return this;
  }

  override build(): { body: Geometry3D | null; edge: Geometry3D | null } {
    const b = super.build();
    if (!this.raw.i.length) return b;
    const o: Raw = { p: [], n: [], uv: [], i: [] };
    if (b.body) append(o, b.body.positions, b.body.normals, b.body.uvs!, b.body.indices);
    append(o, this.raw.p, this.raw.n, this.raw.uv, this.raw.i);
    return { body: new Geometry3D(o.p, o.n, o.i, o.uv), edge: b.edge };
  }
  override buildOne(): Geometry3D | null {
    const { body, edge } = this.build();
    return body && edge ? merge([body, edge]) : (body ?? edge);
  }
}

export interface Model {
  parts: { shape: Sculpt; finish: Finish }[];
  glows: { shape: Sculpt; color: number }[];
}

export class Kit {
  private parts = new Map<Finish, Sculpt>();
  private glows = new Map<number, Sculpt>();
  /** Texture repeats per metre for this model's parts. */
  constructor(
    readonly uv = 6,
    readonly edgeUv = 5,
    readonly scales: Partial<Record<Finish, number>> = {},
    readonly chamferFrom = 0,
  ) {}
  /** The shape for one finish; repeated calls add to the same part. */
  part(finish: Finish): Sculpt {
    let p = this.parts.get(finish);
    if (!p) {
      this.parts.set(finish, (p = new Sculpt(this.scales[finish] ?? this.uv, this.edgeUv)));
      p.chamferFrom = this.chamferFrom;
    }
    return p;
  }
  glow(color: number): Sculpt {
    let g = this.glows.get(color);
    if (!g) {
      this.glows.set(color, (g = new Sculpt(1, 1)));
      g.chamferFrom = 0.001;
    }
    return g;
  }
  done(): Model {
    return {
      parts: [...this.parts.entries()].map(([finish, shape]) => ({ shape, finish })),
      glows: [...this.glows.entries()].map(([color, shape]) => ({ shape, color })),
    };
  }
}

// ------------------------------------------------------------------ solids from distance fields

/** Distance to a round cone from a (radius ra) to b (radius rb): a finger, a palm, a forearm. */
export function limb(p: V3, a: V3, b: V3, ra: number, rb: number): number {
  const bx = b[0] - a[0],
    by = b[1] - a[1],
    bz = b[2] - a[2],
    px = p[0] - a[0],
    py = p[1] - a[1],
    pz = p[2] - a[2],
    t = Math.max(0, Math.min(1, (px * bx + py * by + pz * bz) / (bx * bx + by * by + bz * bz || 1)));
  return Math.hypot(px - bx * t, py - by * t, pz - bz * t) - (ra + (rb - ra) * t);
}
/** Join two distances with a fillet of about `k`. */
export const blend = (a: number, b: number, k: number): number => {
  const h = Math.max(0, k - Math.abs(a - b)) / k;
  return Math.min(a, b) - h * h * k * 0.25;
};

/** Mesh the inside of a distance field (naive surface nets), with normals from its gradient. */
export function solid(f: (p: V3) => number, min: V3, max: V3, cell: number, uv = 10): Geometry3D {
  const nx = Math.ceil((max[0] - min[0]) / cell) + 1,
    ny = Math.ceil((max[1] - min[1]) / cell) + 1,
    nz = Math.ceil((max[2] - min[2]) / cell) + 1,
    at = (x: number, y: number, z: number) => (z * ny + y) * nx + x,
    v = new Float32Array(nx * ny * nz),
    ids = new Int32Array(nx * ny * nz).fill(-1),
    p: number[] = [],
    n: number[] = [],
    t: number[] = [],
    idx: number[] = [];
  for (let z = 0; z < nz; z++) for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) v[at(x, y, z)] = f([min[0] + x * cell, min[1] + y * cell, min[2] + z * cell]);
  const e = cell * 0.5;
  for (let z = 0; z < nz - 1; z++)
    for (let y = 0; y < ny - 1; y++)
      for (let x = 0; x < nx - 1; x++) {
        let sx = 0,
          sy = 0,
          sz = 0,
          c = 0;
        for (let k = 0; k < 12; k++) {
          // The twelve edges of the cell: axis k >> 2, at the four corners of the other two.
          const ax = k >> 2,
            o1 = k & 1,
            o2 = (k >> 1) & 1,
            d = ax === 0 ? [0, o1, o2] : ax === 1 ? [o1, 0, o2] : [o1, o2, 0],
            a = v[at(x + d[0], y + d[1], z + d[2])],
            b = v[at(x + d[0] + (ax === 0 ? 1 : 0), y + d[1] + (ax === 1 ? 1 : 0), z + d[2] + (ax === 2 ? 1 : 0))];
          if (a < 0 === b < 0) continue;
          const s = a / (a - b);
          sx += d[0] + (ax === 0 ? s : 0);
          sy += d[1] + (ax === 1 ? s : 0);
          sz += d[2] + (ax === 2 ? s : 0);
          c++;
        }
        if (!c) continue;
        const q: V3 = [min[0] + (x + sx / c) * cell, min[1] + (y + sy / c) * cell, min[2] + (z + sz / c) * cell],
          g = unit([
            f([q[0] + e, q[1], q[2]]) - f([q[0] - e, q[1], q[2]]),
            f([q[0], q[1] + e, q[2]]) - f([q[0], q[1] - e, q[2]]),
            f([q[0], q[1], q[2] + e]) - f([q[0], q[1], q[2] - e]),
          ]);
        ids[at(x, y, z)] = p.length / 3;
        p.push(...q);
        n.push(...g);
        t.push((q[0] + q[2] * 0.8) * uv, (q[1] + q[2] * 0.35) * uv);
      }
  const quad = (a: number, b: number, c: number, d: number, flip: boolean) => (flip ? idx.push(a, c, b, a, d, c) : idx.push(a, b, c, a, c, d));
  for (let z = 1; z < nz - 1; z++)
    for (let y = 1; y < ny - 1; y++)
      for (let x = 1; x < nx - 1; x++) {
        const s = v[at(x, y, z)] < 0;
        if (s !== v[at(x + 1, y, z)] < 0) quad(ids[at(x, y - 1, z - 1)], ids[at(x, y, z - 1)], ids[at(x, y, z)], ids[at(x, y - 1, z)], !s);
        if (s !== v[at(x, y + 1, z)] < 0) quad(ids[at(x - 1, y, z - 1)], ids[at(x - 1, y, z)], ids[at(x, y, z)], ids[at(x, y, z - 1)], !s);
        if (s !== v[at(x, y, z + 1)] < 0) quad(ids[at(x - 1, y - 1, z)], ids[at(x, y - 1, z)], ids[at(x, y, z)], ids[at(x - 1, y, z)], !s);
      }
  return new Geometry3D(p, n, idx, t);
}

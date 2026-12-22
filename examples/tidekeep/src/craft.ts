import {
  Geometry3D as G,
  BeveledBoxCache3D,
  Material3D,
  Texture3D,
  Mesh3D,
  Vec3,
  mat4Identity,
  mat4Compose,
} from "@blackiron-studio/engine/three";
export const tau = Math.PI * 2;
export function dice(seed: number) {
  return () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
}
export const paint = [0x627a77, 0x1261cf, 0xda3823],
  dark = [0x364458, 0x142e70, 0x842328],
  light = [0xdee6de, 0x43cfff, 0xff7844];
export const sand = 0xf9d594,
  oak = 0xab5a2a,
  timber = 0x5d3527,
  wall = 0xffedc4,
  slate = 0x42546a,
  brass = 0xffb232,
  ivory = 0xfffadc;
const chamfers = new BeveledBoxCache3D();
const box = G.box(),
  ball = G.sphere(1, 7, 5),
  rock = G.sphere(1, 5, 3),
  boulder = G.sphere(1, 8, 5);
const molds = new Map<string, G>();
function pillar(n: number, taper: number) {
  const key = n + "-" + taper;
  if (!molds.has(key)) molds.set(key, G.cylinder(1, 1, n, taper));
  return molds.get(key)!;
}
// Merge the static pieces of each miniature into one palette-indexed mesh.
export class Batch {
  p: number[] = [];
  n: number[] = [];
  uv: number[] = [];
  idx: number[] = [];
  colors = new Map<number, number>();
  /** Shortest block that earns a bevel. Whole walls of small courses keep plain edges. */
  bevelFrom = 0.11;
  private m = mat4Identity();
  private u(color: number) {
    let id = this.colors.get(color);
    if (id === undefined) {
      id = this.colors.size;
      this.colors.set(color, id);
    }
    return (id + 0.5) / 256;
  }
  add(g: G, color: number, x: number, y: number, z: number, w: number, h: number, d: number, ry = 0, rx = 0, rz = 0) {
    const u = this.u(color),
      base = this.p.length / 3,
      m = mat4Compose(this.m, new Vec3(x, y, z), new Vec3(rx, ry, rz), new Vec3(1, 1, 1));
    for (let i = 0; i < g.positions.length; i += 3) {
      const a = g.positions[i] * w,
        b = g.positions[i + 1] * h,
        c = g.positions[i + 2] * d;
      this.p.push(
        x + m[0] * a + m[4] * b + m[8] * c,
        y + m[1] * a + m[5] * b + m[9] * c,
        z + m[2] * a + m[6] * b + m[10] * c,
      );
      const l = g.normals[i] / w,
        q = g.normals[i + 1] / h,
        r = g.normals[i + 2] / d,
        k = 1 / Math.hypot(l, q, r);
      this.n.push(
        (m[0] * l + m[4] * q + m[8] * r) * k,
        (m[1] * l + m[5] * q + m[9] * r) * k,
        (m[2] * l + m[6] * q + m[10] * r) * k,
      );
      this.uv.push(u, 0.5);
    }
    for (const a of g.indices) this.idx.push(base + a);
  }
  face(color: number, ...v: Vec3[]) {
    const n = v[1].clone().sub(v[0]).cross(v[2].clone().sub(v[0])).normalize(),
      s = this.p.length / 3;
    for (const p of v) {
      this.p.push(p.x, p.y, p.z);
      this.n.push(n.x, n.y, n.z);
      this.uv.push(this.u(color), 0.5);
    }
    this.idx.push(s, s + 1, s + 2);
    if (v.length === 4) this.idx.push(s, s + 2, s + 3);
  }
  // A face lit as part of a larger volume. One shared normal keeps a crown of
  // leaves reading as a rounded mass instead of a field of unrelated glints.
  leaf(color: number, n: Vec3, ...v: Vec3[]) {
    const s = this.p.length / 3;
    for (const p of v) {
      this.p.push(p.x, p.y, p.z);
      this.n.push(n.x, n.y, n.z);
      this.uv.push(this.u(color), 0.5);
    }
    // Two-sided materials flip normals by winding, so wind the face to match.
    const flip = v[1].clone().sub(v[0]).cross(v[2].clone().sub(v[0])).dot(n) < 0 ? 1 : 0;
    this.idx.push(s, s + 1 + flip, s + 2 - flip);
    if (v.length === 4) this.idx.push(s, s + 2 + flip, s + 3 - flip);
  }
  block(color: number, x: number, y: number, z: number, w: number, h: number, d: number, a = 0, ro = 0, roll = 0) {
    // Keep fine trim, broad terrain and slender beams inexpensive. Form the
    // bevel in model units so a long slab gets the same chamfer on every side.
    const short = Math.min(w, h, d), long = Math.max(w, h, d);
    if (short >= 0.032 && long >= this.bevelFrom && long < 5 && short >= long * 0.065) {
      const shape = chamfers.get(w, h, d, Math.min(0.026, short * 0.13));
      this.add(shape, color, x, y, z, 1, 1, 1, a, ro, roll);
    } else this.add(box, color, x, y, z, w, h, d, a, ro, roll);
  }
  round(color: number, x: number, y: number, z: number, r: number, h: number, top = 1, n = 10, a = 0) {
    this.add(pillar(n, top), color, x, y, z, r, h, r, a);
  }
  dot(color: number, x: number, y: number, z: number, w: number, h = w, d = w, a = 0) {
    this.add(ball, color, x, y, z, w, h, d, a);
  }
  crag(color: number, x: number, y: number, z: number, w: number, h = w, d = w, a = 0) {
    this.add(Math.max(w, h, d) > 0.151 ? boulder : rock, color, x, y, z, w, h, d, a, 0.2, a * 0.2);
  }
  // A cylinder between arbitrary endpoints. Rotate the local Y axis into the span.
  beam(color: number, from: Vec3, to: Vec3, radius: number, sides = 6) {
    const { x, y, z } = to.clone().sub(from),
      length = Math.hypot(x, y, z);
    if (length < 1e-6) return;
    this.add(
      pillar(sides, 1),
      color,
      from.x + x / 2,
      from.y + y / 2,
      from.z + z / 2,
      radius,
      length,
      radius,
      0,
      Math.atan2(z, y),
      -Math.atan2(x, Math.hypot(y, z)),
    );
  }
  build() {
    if (this.colors.size > 256) throw Error("Palette capacity exceeded");
    const rgba = new Uint8Array(1024);
    for (const [color, id] of this.colors) rgba.set([color >> 16, (color >> 8) & 255, color & 255, 255], id * 4);
    const texture = new Texture3D(256, 1, rgba, "nearest", "clamp");
    return new Mesh3D(
      new G(this.p, this.n, this.idx, this.uv),
      new Material3D({ map: texture, roughness: 0.82, doubleSided: true }),
    );
  }
}
export function flagCloth() {
  const p: number[] = [],
    n: number[] = [],
    uv: number[] = [],
    idx: number[] = [];
  for (let i = 0; i <= 12; i++) {
    const k = i * 2,
      t = i / 12;
    for (const j of [0, 1]) {
      p.push(t * 0.84, j * 0.43 - 0.05 * t, 0);
      n.push(0, 0, 1);
      uv.push(t, j);
    }
    if (k) idx.push(k - 2, k, k + 1, k - 2, k + 1, k - 1);
  }
  return new G(p, n, idx, uv);
}
export function pier(b: Batch, x: number, z: number, angle: number, length: number, width: number) {
  const u = Math.sin(angle),
    v = Math.cos(angle);
  const point = (t: number, a: number) => [x + u * t + v * a, z + v * t - u * a];
  for (let i = 0; i < length; i += 0.135) {
    const [a, c] = point(i, 0);
    b.block(i % 0.27 > 0.13 ? 0xba713c : 0xdf9851, a, 0.175, c, width, 0.086, 0.128, angle);
  }
  for (const i of [0, length / 2, length])
    for (const side of [-1, 1]) {
      const [a, c] = point(i, side * width * 0.45);
      b.round(timber, a, 0.182, c, 0.056, 0.415, 1, 7);
      b.round(sand, a, 0.341, c, 0.059, 0.054, 1, 7);
      b.round(0xcd864e, a, 0.401, c, 0.049, 0.026, 1, 9);
      if (i === length) {
        b.round(slate, a, 0.441, c, 0.042, 0.054, 1, 8);
        b.round(0xffd25c, a, 0.519, c, 0.054, 0.112, 0.86, 8);
        b.round(slate, a, 0.602, c, 0.089, 0.079, 0.26, 8);
      }
      if (i < length) {
        const pt = (t: number) => {
          const [px, pz] = point(i + (t * length) / 2, side * width * 0.45);
          return new Vec3(px, 0.325 - 0.066 * Math.sin(t * Math.PI), pz);
        };
        for (let k = 0; k < 4; k++) b.beam(oak, pt(k / 4), pt((k + 1) / 4), 0.011, 5);
      }
    }
}
export function spire(b: Batch, x: number, z: number, h: number, r: number, side: number) {
  const y = 0.53;
  b.round(0xb78a58, x, y + 0.095, z, r * 1.14, 0.19, 1, 12);
  b.round(wall, x, y + h * 0.5, z, r, h, 0.85, 12);
  b.round(0xe3bd80, x, y + 0.24, z, r * 1.03, 0.095, 1, 12);
  for (const a of [0, -0.96, 0.96, 2, -2]) {
    const u = Math.sin(a),
      v = Math.cos(a);
    b.block(slate, x + r * 0.905 * u, y + h * 0.66, z + r * 0.905 * v, 0.105, 0.25, 0.034, a);
    b.block(brass, x + r * 0.939 * u, y + h * 0.655, z + r * 0.939 * v, 0.054, 0.15, 0.025, a);
  }
  b.round(dark[side], x, y + h - 0.035, z, r * 1.17, 0.155, 1, 12);
  b.round(brass, x, y + h + 0.036, z, r * 1.185, 0.043, 1, 12);
  b.round(paint[side], x, y + h + r * 0.6, z, r * 1.23, r * 1.14, 0.32, 12);
  b.round(dark[side], x, y + h + r * 1.09, z, r * 0.57, 0.074, 1, 12);
  b.round(paint[side], x, y + h + r * 1.57, z, r * 0.55, r, 0.03, 12);
  b.dot(brass, x, y + h + r * 2.08, z, 0.074);
  // Individual roof courses, gilded seams and carved eave brackets.
  for (let j = 0; j < 3; j++) {
    const t = 0.16 + j * 0.303;
    b.round(paint[side], x, y + h + r * t, z, r * (1.215 - 0.72 * t), r * 0.237, 0.82, 18);
  }
  for (let j = 0; j < 12; j++) {
    const a = (j * tau) / 12,
      u = Math.sin(a),
      v = Math.cos(a);
    b.block(j % 2 ? sand : ivory, x + r * 0.952 * u, y + h - 0.152, z + r * 0.952 * v, r * 0.219, 0.126, r * 0.235, a);
    if (j % 2 === 0)
      b.beam(
        light[side],
        new Vec3(x + r * 1.218 * u, y + h + 0.036, z + r * 1.218 * v),
        new Vec3(x + r * 0.51 * u, y + h + r * 1.086, z + r * 0.51 * v),
        0.014,
        5,
      );
  }
}
export function house(b: Batch, x: number, z: number, s: number, a: number, side: number) {
  const c = Math.cos(a),
    q = Math.sin(a);
  function slab(color: number, u: number, y: number, v: number, w: number, h: number, d: number) {
    b.block(color, x + (u * c + v * q) * s, 0.535 + y * s, z + (-u * q + v * c) * s, w * s, h * s, d * s, a);
  }
  slab(0xb0784d, 0, 0.06, 0, 0.84, 0.12, 0.65);
  slab(wall, 0, 0.31, 0, 0.77, 0.45, 0.58);
  slab(timber, 0.09, 0.26, 0.305, 0.15, 0.32, 0.034);
  slab(slate, -0.18, 0.32, 0.305, 0.152, 0.162, 0.024);
  slab(brass, -0.18, 0.32, 0.322, 0.09, 0.11, 0.015);
  slab(timber, 0, 0.53, 0, 0.9, 0.085, 0.73);
  for (let i = 0; i < 5; i++)
    slab(i === 0 ? dark[side] : paint[side], 0, 0.594 + 0.063 * i, 0, 0.98 - 0.053 * i, 0.08, 0.82 - 0.16 * i);
  slab(0xf1aa52, 0, 0.9, 0, 0.78, 0.045, 0.09);
  slab(wall, 0.246, 0.83, -0.166, 0.122, 0.43, 0.13);
  slab(timber, 0.246, 1.053, -0.166, 0.15, 0.09, 0.16);
  for (const sign of [-1, 1]) {
    slab(timber, sign * 0.368, 0.325, 0.302, 0.038, 0.428, 0.035);
    slab(timber, -0.18 + sign * 0.106, 0.321, 0.322, 0.032, 0.184, 0.033);
    for (let j = -3; j <= 3; j++)
      for (let row = 0; row < 4; row++) {
        if (j === 2 && sign < 0 && row >= 1) continue;
        slab(
          (j + row) % 3 ? paint[side] : dark[side],
          j * (0.129 - 0.006 * row),
          0.634 + 0.063 * row,
          sign * (0.375 - 0.08 * row),
          0.106 - 0.004 * row,
          0.025,
          0.077,
        );
      }
  }
  slab(oak, 0.09, 0.127, 0.372, 0.23, 0.05, 0.172);
  slab(brass, 0.136, 0.274, 0.332, 0.033, 0.033, 0.026);
}
export function tree(b: Batch, x: number, z: number, h: number, kind: number, base = 0.52) {
  b.round(timber, x, base + 0.24 * h, z, 0.06 * h, 0.46 * h, 0.72, 5);
  if (kind < 2) {
    const palette = kind ? [0x155848, 0x188363, 0x59ad55] : [0x104641, 0x176858, 0x3c9859];
    for (let j = 0; j < 3; j++) {
      // Scalloped whorls with staggered tips catch the sun at different angles.
      const r = (0.32 - 0.054 * j) * h,
        y = base + (0.144 + j * 0.21) * h;
      const tip = new Vec3(x, y + 0.523 * h, z);
      const needle = (k: number, t: number) => {
        const a = (k * tau) / 16 + j * 0.41;
        const radius = r * (k % 2 ? 0.756 : 1) * (1 - 0.59 * t);
        return new Vec3(x + Math.sin(a) * radius, y + h * ((k % 2 ? 0.057 : 0) + t * 0.235), z + Math.cos(a) * radius);
      };
      for (let k = 0; k < 16; k++) {
        const a = needle(k, 0),
          c = needle(k + 1, 0),
          d = needle(k + 1, 1),
          e = needle(k, 1);
        b.face(palette[j], a, c, d, e);
        b.face(palette[j], e, d, tip);
        b.face(palette[0], c, a, new Vec3(x, y + 0.04 * h, z));
      }
    }
  } else {
    const palette = kind === 2 ? [0xa93355, 0xee6078, 0xffad94] : [0x437731, 0x78a42f, 0xb5ca42];
    b.crag(palette[0], x, base + 0.55 * h, z, 0.48 * h, 0.38 * h, 0.42 * h, 2);
    for (let i = 0; i < 5; i++)
      b.crag(
        palette[1],
        x + Math.sin(i * 1.3) * h * 0.24,
        base + h * (0.68 + 0.06 * Math.cos(i * 3)),
        z + Math.cos(i * 1.3) * h * 0.24,
        h * 0.32,
        h * 0.3,
        h * 0.33,
        i,
      );
    b.crag(palette[2], x, base + 0.89 * h, z, h * 0.37, h * 0.3, h * 0.34);
    for (let j = 0; j < 7; j++) {
      const a = j * 2.4,
        r = h * (0.24 + 0.158 * (j % 2));
      b.crag(
        j % 3 === 0 ? (kind === 2 ? 0xffdbab : 0xd9e85d) : palette[2],
        x + Math.sin(a) * r,
        base + h * (0.979 - 0.119 * (j % 2)),
        z + Math.cos(a) * r,
        h * 0.136,
        h * 0.124,
        h * 0.159,
        a,
      );
    }
  }
}

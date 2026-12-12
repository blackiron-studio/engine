import {
  Geometry3D as G,
  Material3D,
  Texture3D,
  Mesh3D,
  Node3D,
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
const box = G.box(),
  ball = G.sphere(1, 7, 5),
  rock = G.sphere(1, 5, 3);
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
  block(color: number, x: number, y: number, z: number, w: number, h: number, d: number, a = 0, ro = 0, roll = 0) {
    this.add(box, color, x, y, z, w, h, d, a, ro, roll);
  }
  round(color: number, x: number, y: number, z: number, r: number, h: number, top = 1, n = 10, a = 0) {
    this.add(pillar(n, top), color, x, y, z, r, h, r, a);
  }
  dot(color: number, x: number, y: number, z: number, w: number, h = w, d = w, a = 0) {
    this.add(ball, color, x, y, z, w, h, d, a);
  }
  crag(color: number, x: number, y: number, z: number, w: number, h = w, d = w, a = 0) {
    this.add(rock, color, x, y, z, w, h, d, a, 0.2, a * 0.2);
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
export function hull(side: number) {
  const b = new Batch();
  b.round(timber, 0, 0.115, 0, 0.235, 0.21, 1.35, 8);
  b.block(timber, 0, 0.16, 0.13, 0.43, 0.19, 0.53);
  b.block(oak, 0, 0.23, 0, 0.46, 0.075, 0.68);
  for (const d of [-1, 1]) b.block(brass, d * 0.22, 0.26, 0, 0.04, 0.055, 0.69);
  b.block(timber, 0, 0.69, 0, 0.048, 1.02, 0.048);
  b.block(wall, 0, 0.96, 0, 0.76, 0.045, 0.04);
  for (let i = 0; i < 6; i++) {
    const y = i / 6,
      yy = (i + 1) / 6;
    const v = (f: number, x: number) =>
      new Vec3(x * (0.35 + 0.06 * f), 0.36 + f * 0.59, 0.06 + 0.145 * Math.sin(f * 3.14));
    b.face(i === 0 || i === 5 ? paint[side] : ivory, v(y, -1), v(y, 1), v(yy, 1), v(yy, -1));
  }
  b.block(paint[side], 0, 0.664, 0.215, 0.194, 0.194, 0.02, 0, 0, 0.78);
  b.block(brass, 0, 0.664, 0.235, 0.076, 0.076, 0.02, 0, 0, 0.78);
  b.block(paint[side], 0.146, 1.123, 0, 0.3, 0.117, 0.043);
  const mesh = b.build();
  mesh.scale.z = 1.45;
  return mesh;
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
}
export function tree(b: Batch, x: number, z: number, h: number, kind: number, base = 0.52) {
  b.round(timber, x, base + 0.24 * h, z, 0.06 * h, 0.46 * h, 0.72, 5);
  if (kind < 2) {
    const palette = kind ? [0x155848, 0x188363, 0x59ad55] : [0x104641, 0x176858, 0x3c9859];
    for (let j = 0; j < 3; j++)
      b.round(palette[j], x, base + (0.4 + j * 0.21) * h, z, (0.303 - j * 0.051) * h, h * 0.53, 0.04, 7, j * 0.4);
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
    b.crag(palette[2], x, base + 0.89 * h, z, h * 0.42, h * 0.32, h * 0.39);
  }
}

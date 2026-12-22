import { dice, tau } from "./craft.ts";
import type { Vec3 } from "@blackiron-studio/engine/three";
import { v, Masonry, bronze, iron, stone, ash, black } from "./gothic.ts";

const bark = [0x2a2027, 0x352a31, 0x3a2f33, 0x261f26];
// Dark hearts, mid tones and moonlit tips. A crown is one mass with three values.
const scarlet = [0x360a15, 0x5e101d, 0x85161f, 0xaa2326, 0xcd4334];
const pine = [0x141d25, 0x1d2a32, 0x2a3b43, 0x3e545c, 0x6d8892];

// A hooked trunk under a few rounded clouds of leaves. Every leaf borrows the
// normal of its cloud, so the moon models the crown and not each leaf.
function thorn(b: Masonry, crown: Masonry, x: number, z: number, h: number, rand: () => number, leaves: boolean) {
  const lean = rand() * tau;
  const tip = (t: number) =>
    v(x + h * (0.09 * t * Math.sin(lean) + 0.03 * Math.sin(t * 7)), h * t, z + h * 0.09 * t * Math.cos(lean));
  for (let j = 0; j < 5; j++) {
    const a = (j * tau) / 5 + lean;
    b.beam(bark[j % 4], tip(0.12), v(x + 0.15 * h * Math.sin(a), 0.02, z + 0.15 * h * Math.cos(a)), 0.032 * h, 5);
    b.beam(bark[j % 4], tip(j / 7), tip((j + 1) / 7), (0.06 - 0.009 * j) * h, 6);
  }
  const limbs = leaves ? 6 : 7;
  for (let j = 0; j < limbs; j++) {
    const a = j * 2.3999 + lean,
      u = Math.sin(a),
      w = Math.cos(a),
      out = (0.2 + rand() * 0.1) * h;
    const p = tip(0.34 + 0.055 * j);
    const elbow = p.clone().add(v(u * out * 0.62, (0.05 + rand() * 0.07) * h, w * out * 0.62));
    const end = elbow.clone().add(v(u * out * 0.55, (0.13 + rand() * 0.1) * h, w * out * 0.55));
    b.beam(bark[j % 4], p, elbow, h * 0.026, 5);
    b.beam(bark[(j + 1) % 4], elbow, end, h * 0.015, 5);
    if (!leaves) {
      for (const sign of [-1, 1]) {
        const c = a + sign * (0.5 + rand() * 0.5);
        const twig = end.clone().add(v(Math.sin(c) * h * 0.13, (0.05 + rand() * 0.09) * h, Math.cos(c) * h * 0.13));
        b.beam(bark[j % 4], elbow.clone().lerp(end, 0.6), twig, h * 0.008, 4);
      }
      continue;
    }
    cloud(b, crown, end, h * (0.15 + rand() * 0.045), rand);
  }
  if (leaves) cloud(b, crown, tip(0.86), h * 0.19, rand);
}
function cloud(b: Masonry, crown: Masonry, c: Vec3, r: number, rand: () => number) {
  b.crag(scarlet[0], c.x, c.y - r * 0.08, c.z, r * 0.8, r * 0.56, r * 0.8, rand() * 6);
  for (let k = 0; k < 40; k++) {
    const y = 1 - (1.6 * (k + 0.5)) / 40,
      s = Math.sqrt(Math.max(0, 1 - y * y)),
      a = k * 2.3999 + rand() * 0.5;
    const puff = 0.86 + rand() * 0.24,
      n = v(s * Math.sin(a), y, s * Math.cos(a)),
      p = v(c.x + n.x * r * puff, c.y + n.y * r * 0.74 * puff, c.z + n.z * r * puff);
    const side = v(Math.cos(a), 0, -Math.sin(a)),
      up = n.clone().cross(side).multiplyScalar(-1);
    const size = r * (0.17 + rand() * 0.13),
      twist = rand() * 1.4 - 0.7;
    const at = (d: number, e: number, lift: number) =>
      p
        .clone()
        .add(side.clone().multiplyScalar(size * (d * Math.cos(twist) - e * Math.sin(twist))))
        .add(up.clone().multiplyScalar(size * (d * Math.sin(twist) + e * Math.cos(twist))))
        .add(n.clone().multiplyScalar(size * lift));
    const tone = Math.max(0, Math.min(4, Math.floor(1.1 + 1.7 * y + rand() * 1.3)));
    crown.leaf(scarlet[tone], n, at(-0.6, 0.1, 0), at(0, -1.1, -0.45), at(0.6, 0.1, 0), at(0, 1.15, 0.12));
  }
}
// Drooping whorls of boughs. A ridge splits each bough into a lit and a shaded side.
function fir(b: Masonry, x: number, z: number, h: number, rand: () => number, dim = 0) {
  b.round(bark[1], x, h * 0.2, z, 0.045 * h, h * 0.42, 0.7, 6);
  const tiers = 7,
    turn = rand() * 6;
  for (let tier = 0; tier < tiers; tier++) {
    const t = tier / (tiers - 1),
      y = (0.2 + 0.68 * t) * h,
      r = (0.31 * (1 - t) ** 0.86 + 0.035) * h,
      n = tier < 3 ? 9 : tier < 5 ? 7 : 5;
    for (let j = 0; j < n; j++) {
      const a = turn + tier * 1.7 + (j * tau) / n + (rand() - 0.5) * 0.24,
        reach = r * (0.84 + rand() * 0.32),
        s = Math.sin(a),
        c = Math.cos(a),
        half = (0.62 * r * Math.PI) / n;
      const at = (d: number, dy: number, l: number) => v(x + s * d + c * l, y + dy * h, z + c * d - s * l);
      const root = at(0, 0.115, 0),
        ridge = at(reach * 0.58, 0.018, 0),
        tip = at(reach, -0.062 - rand() * 0.025, 0);
      const tone = Math.max(0, Math.min(3, 1 + Math.floor(t * 1.9 + rand() * 1.1) - dim));
      for (const sign of [-1, 1]) {
        const edge = at(reach * 0.6, -0.05, sign * half * 1.25);
        const normal = v(s * 0.55 + c * sign * 0.42, 0.72, c * 0.55 - s * sign * 0.42).normalize();
        b.leaf(pine[tone], normal, root, edge, ridge);
        b.leaf(pine[Math.min(4, tone + (dim ? 0 : 1))], normal, ridge, edge, tip);
      }
    }
  }
  b.round(pine[dim ? 1 : 3], x, h * 0.96, z, h * 0.035, h * 0.14, 0.02, 5);
}
function grave(b: Masonry, x: number, z: number, angle: number, h: number) {
  const pos = (u: number, t: number) => v(x + u * Math.cos(angle), t, z - u * Math.sin(angle));
  b.block(stone, x, 0.085, z, 0.465, 0.17, 0.312, angle);
  b.block(ash, x, h * 0.49, z, 0.237, h, 0.13, angle, 0, 0.053);
  b.block(stone, x, h * 0.74, z, 0.485, 0.137, 0.142, angle, 0, 0.053);
  b.beam(iron, pos(-0.168, h * 0.741).add(v(0, 0, 0.081)), pos(0.168, h * 0.741).add(v(0, 0, 0.081)), 0.017, 5);
  b.beam(iron, pos(0, 0.14).add(v(0, 0, 0.081)), pos(0, h * 0.904).add(v(0, 0, 0.081)), 0.02, 5);
  b.block(bronze, x, h * 0.73, z + 0.098, 0.094, 0.094, 0.037, angle, 0, 0.785);
}
/** A stand of trees. The crimson crowns are separate so the wind can move them. */
export function copse(x: number, z: number, r: number, dense: boolean) {
  const b = new Masonry(),
    crown = new Masonry(),
    rand = dice(451 + ((x * 670 + z * 227) | 0));
  const count = Math.floor((dense ? 1.02 : 1.34) * r * r) + 3;
  for (let j = 0; j < count; j++) {
    const a = j * 2.3999 + rand() * 0.39,
      rad = r * Math.sqrt(j / count);
    const u = rad * Math.sin(a),
      w = rad * Math.cos(a);
    const h = (dense ? 2.7 : r < 1.2 ? 1.6 : 2) + rand() * 0.85 + (1 - rad / r) * 0.65;
    // Crimson stands in groups on the open side and the firs form a dark backdrop.
    const red = !dense && w > -r * 0.25 && (j % 3 === 0 || j % 5 === 1);
    if (red) thorn(b, crown, u, w, h * 0.9, rand, true);
    else if (!dense && j % 7 === 3) thorn(b, crown, u, w, h * 0.8, rand, false);
    else fir(b, u, w, h, rand, dense ? 1 : 0);
  }
  for (let j = 0; j < 20; j++) {
    const a = j * 2.39,
      d = r * (0.62 + rand() * 0.45);
    b.crag(
      [0x3f3f4a, 0x4a4a56, 0x565461, 0x393946][j % 4],
      Math.sin(a) * d,
      0.045,
      Math.cos(a) * d,
      0.12 + rand() * 0.2,
      0.1 + rand() * 0.17,
      0.2,
      a,
    );
  }
  if (!dense) {
    for (let j = 0; j < 4; j++)
      grave(b, (j - 1.5) * 0.53, r * 0.88 + rand() * 0.172, (rand() - 0.5) * 0.733, 0.47 + rand() * 0.446);
    // Leaves drift into the grass on the lit side.
    for (let j = 0; j < 60; j++) {
      const a = j * 2.4,
        d = r * (0.72 + rand() * 0.6),
        u = Math.sin(a) * d,
        w = Math.cos(a) * d,
        q = 0.045 + rand() * 0.04,
        k = rand() * 6;
      b.leaf(
        scarlet[1 + (j % 3)],
        v(0, 1, 0),
        v(u - q * Math.cos(k), 0.024, w + q * Math.sin(k)),
        v(u + q * 0.6 * Math.sin(k), 0.034, w + q * 0.6 * Math.cos(k)),
        v(u + q * Math.cos(k), 0.024, w - q * Math.sin(k)),
        v(u - q * 0.6 * Math.sin(k), 0.03, w - q * 0.6 * Math.cos(k)),
      );
    }
  }
  const body = b.build().setPosition(x, 0, z);
  if (!crown.idx.length) return { body, crown: undefined };
  const canopy = crown.build().setPosition(x, 0, z);
  canopy.material.wind = 0.035;
  canopy.castShadow = false;
  return { body, crown: canopy };
}
export function masonrySpan(b: Masonry, z: number, height: (x: number, z: number) => number) {
  const rand = dice(585);
  for (let j = 0; j < 21; j++) {
    const x = (j - 10) * 0.289;
    const y = height(x, z);
    b.block(iron, x, y - 0.12, z, 0.31, 0.14, 2.38, 0, 0, -0.041 * x);
    for (let k = -4; k <= 4; k++) {
      const d = z + k * 0.26,
        u = x + (k % 2) * 0.061;
      b.block(
        [0x716966, 0x636068, 0x69636b, 0x615d60][Math.floor(rand() * 4)],
        u,
        y - 0.077,
        d,
        0.286,
        0.154 + rand() * 0.012,
        0.253,
        0,
        0,
        -0.041 * x,
      );
      if (rand() < 0.18) b.block(stone, x + 0.022, y + 0.008, d + 0.032, 0.163, 0.011, 0.036, rand() * 3);
    }
    for (const dir of [-1, 1]) {
      const w = z + dir * 1.14;
      for (let k = 0; k < 3; k++)
        b.block(k % 2 ? stone : 0x454451, x, y - 0.23 + k * 0.151, w, 0.283, 0.147, 0.31, 0, 0, -0.041 * x);
      b.block(ash, x, y + 0.229, w, 0.278, 0.071, 0.354, 0, 0, -0.041 * x);
      b.block(iron, x, y + 0.076, w + dir * 0.161, 0.076, 0.241, 0.052);
      if (j % 5 !== 0) {
        b.beam(black, v(x, y + 0.263, w), v(x, y + 0.495, w), 0.023);
        b.finial(x, y + 0.436, w, 0.038, 0.212);
      }
    }
  }
  for (const d of [-1, 1])
    for (let i = -2; i <= 2; i++) {
      const x = i * 1.445,
        w = z + d * 1.14;
      for (let k = 0; k < 6; k++) b.round(k % 2 ? stone : 0x68626a, x, k * 0.151 + 0.045, w, 0.247, 0.148, 1, 8);
      b.round(iron, x, 0.918, w, 0.288, 0.127, 1, 8);
      if (Math.abs(i) === 2) b.brazier(x, 0.97, w, 0.222);
      else b.finial(x, 0.94, w, 0.18, 0.641);
      if (i < 2) {
        const at = (t: number) => v(x + 1.445 * t, 0.879 - 0.125 * Math.sin(t * Math.PI), w);
        for (let j = 0; j < 12; j++) b.beam(black, at(j / 12), at((j + 1) / 12), 0.027, 6);
      }
    }
}

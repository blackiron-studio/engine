import { dice, tau } from "./craft.ts";
import { v, Masonry, bronze, iron, stone, ash, black } from "./gothic.ts";

const bark = [0x36252b, 0x42353b, 0x453636, 0x31282f];
const scarlet = [0x5b0d1d, 0x7d1422, 0xa81b23, 0xba2a25, 0x791b27];
const pine = [0x16212a, 0x273136, 0x344342, 0x3c4748, 0x4c5754];

// A hooked trunk, split boughs and individual sprays of blood-red leaves.
function thorn(b: Masonry, x: number, z: number, h: number, rand: () => number, leaves: boolean) {
  const lean = rand() * tau;
  const tip = (t: number) =>
    v(x + h * (0.07 * t * Math.sin(lean) + 0.033 * Math.sin(t * 7)), h * t, z + h * 0.082 * t * Math.cos(lean));
  for (let j = 0; j < 6; j++) {
    const a = (j * tau) / 6 + lean;
    b.beam(bark[j % 4], tip(0.128), v(x + 0.167 * h * Math.sin(a), 0.024, z + 0.16 * h * Math.cos(a)), 0.034 * h, 6);
    b.beam(bark[j % 4], tip(j / 6), tip((j + 1) / 6), (0.058 - 0.0087 * j) * h, 7);
  }
  for (let j = 0; j < 8; j++) {
    const theta = j * 2.3999 + lean,
      u = Math.sin(theta),
      w = Math.cos(theta);
    const p = tip(0.32 + 0.083 * j);
    const elbow = p.clone().add(v(u * 0.171 * h, (0.037 + rand() * 0.138) * h, w * 0.17 * h));
    const crown = elbow.clone().add(v(u * 0.113 * h, (0.139 + rand() * 0.16) * h, w * 0.108 * h));
    b.beam(bark[j % 4], p, elbow, h * 0.028, 6);
    b.beam(bark[(j + 1) % 4], elbow, crown, h * 0.016, 5);
    for (let k = 0; k < 3; k++) {
      const a = theta + (k % 2 ? 1 : -1) * (0.46 + rand() * 0.88);
      const fork = elbow.clone().lerp(crown, k * 0.36);
      const q = fork.clone().add(v(Math.sin(a) * 0.164 * h, (0.051 + rand() * 0.171) * h, Math.cos(a) * 0.154 * h));
      b.beam(bark[k], fork, q, 0.0091 * h, 5);
      for (const sign of [-1, 1]) {
        const end = q
          .clone()
          .add(v(0.062 * h * Math.sin(a + sign), (0.049 + rand() * 0.063) * h, 0.085 * h * Math.cos(a + sign)));
        b.face(bark[k], q.clone().add(v(-h * 0.006, 0, 0)), q.clone().add(v(h * 0.006, 0, 0)), end);
        if (!leaves) continue;
        for (let n = 0; n < 6; n++) {
          const c = end
            .clone()
            .add(v((rand() - 0.5) * 0.117 * h, (rand() - 0.5) * 0.088 * h, (rand() - 0.5) * 0.135 * h));
          const u = (0.026 + rand() * 0.041) * h;
          b.face(
            scarlet[(j + k + n) % 5],
            c.clone().add(v(-u, 0, 0)),
            c.clone().add(v(0, u * 0.68, u)),
            c.clone().add(v(u, 0, 0)),
            c.clone().add(v(0, -u * 0.27, -u * 0.92)),
          );
        }
      }
    }
  }
}
function fir(b: Masonry, x: number, z: number, h: number, rand: () => number) {
  b.round(bark[1], x, h * 0.433, z, 0.053 * h, h * 0.853, 0.42, 8);
  // Each branch droops under its own fans of needles. The tips are frostier.
  for (let tier = 0; tier < 9; tier++) {
    const y = (0.276 + tier * 0.077) * h;
    const r = (0.323 - tier * 0.029) * h;
    for (let j = 0; j < 9; j++) {
      const a = tier * 2.418 + (j * tau) / 9 + rand() * 0.216;
      const at = (d: number, t: number, l: number) =>
        v(x + r * (Math.sin(a) * d + Math.cos(a) * l), y + t * h, z + r * (Math.cos(a) * d - Math.sin(a) * l));
      const tip = at(0.92 + rand() * 0.23, -0.075 - rand() * 0.092, 0);
      const ridge = at(0.411, 0.047, 0);
      for (const sign of [-1, 1]) {
        const p = at(0.662, -0.084, sign * 0.282);
        const q = at(0.156, -0.023, sign * 0.265);
        const c = pine[Math.min(4, Math.floor(tier / 3) + (j % 2))];
        b.face(c, at(0, 0.098, 0), q, ridge);
        b.face(c, q, p, ridge);
        b.face(c, p, tip, ridge);
        b.face(pine[0], at(0, 0.015, 0), tip, p);
        for (let k = 0; k < 3; k++) {
          const t = k * 0.173;
          const start = at(0.267 + t, 0.026 - t * 0.19, 0.112 * sign);
          const end = at(0.762 + t, -0.108 - rand() * 0.1, sign * (0.439 - t * 0.521));
          b.face(pine[tier > 6 ? 4 : 2], start, end, at(0.436 + t, -0.031, 0.057 * sign));
        }
      }
    }
  }
  b.round(pine[3], x, h * 0.948, z, h * 0.076, h * 0.227, 0.021, 7);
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
export function copse(x: number, z: number, r: number, dense: boolean) {
  const b = new Masonry(),
    rand = dice(451 + ((x * 670 + z * 227) | 0));
  const count = Math.floor((dense ? 1.04 : 1.54) * r * r) + 3;
  for (let j = 0; j < count; j++) {
    const a = j * 2.3999 + rand() * 0.39,
      rad = r * Math.sqrt(j / count);
    const u = rad * Math.sin(a),
      w = rad * Math.cos(a);
    const h = (dense ? 2.45 : r < 1.2 ? 1.6 : 1.95) + rand() * 0.846 + (1 - rad / r) * 0.643;
    if (j % 3 === 0 || j % 5 === 1) thorn(b, u, w, h * 0.867, rand, j % 3 === 0 && !dense);
    else fir(b, u, w, h, rand);
  }
  for (let j = 0; j < 28; j++) {
    const a = j * 2.39,
      d = r * (0.572 + rand() * 0.511);
    b.crag(
      [0x3d3a41, 0x35343e, 0x50434a, 0x473542][j % 4],
      Math.sin(a) * d,
      0.045,
      Math.cos(a) * d,
      0.146 + rand() * 0.19,
      0.116 + rand() * 0.176,
      0.25,
      a,
    );
  }
  if (!dense) {
    for (let j = 0; j < 4; j++)
      grave(b, (j - 1.5) * 0.53, r * 0.85 + rand() * 0.172, (rand() - 0.5) * 0.733, 0.47 + rand() * 0.446);
    for (let j = 0; j < 80; j++) {
      const a = j * 2.4,
        d = r * (0.767 + rand() * 0.662),
        u = Math.sin(a) * d,
        w = Math.cos(a) * d;
      b.face(
        scarlet[j % 5],
        v(u - 0.06, 0.032, w),
        v(u, 0.054, w + 0.1),
        v(u + 0.094, 0.026, w),
        v(u, 0.031, w - 0.05),
      );
    }
  }
  return b.build().setPosition(x, 0, z);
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

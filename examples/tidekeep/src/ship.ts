import { Vec3 } from "@blackiron-studio/engine/three";
import { Batch, brass, dark, ivory, oak, paint, tau, timber } from "./craft.ts";
const v = (x: number, y: number, z: number) => new Vec3(x, y, z);
const rope = 0x663826,
  gold = 0xffce58,
  teak = 0xda8941,
  shade = 0x492733;
const signs = [-1, 1];

// The bow points along +Z. Each station describes the width, sheer and
// overhang of the hull. The rails and seams follow the same curves.
function planking(b: Batch, side: number) {
  const stations = 20;
  const point = (i: number, sign: number, width: number, h: number) => {
    const u = i / stations;
    const beam = 0.335 * (1 - 0.31 * Math.pow(1 - u, 7) - 0.965 * Math.pow(u, 4));
    const sheer = 0.09 * Math.pow(1 - u, 4) + 0.124 * Math.pow(u, 6);
    return v(sign * beam * width, h + sheer * (h + 0.12) * 2.5, (u * 1.52 - 0.72) * (0.93 + 0.24 * h));
  };
  // Alternating strakes, a painted band, and the projecting brass gunwale.
  const profile = [
    [0.25, -0.133, timber],
    [0.68, -0.047, 0x732f20],
    [0.87, 0.036, oak],
    [0.93, 0.082, 0x87381f],
    [0.97, 0.126, gold],
    [0.98, 0.145, dark[side]],
    [1, 0.212, paint[side]],
    [1.01, 0.249, timber],
    [1.035, 0.274, brass],
    [1.036, 0.292, gold],
    [0.95, 0.292, oak],
    [0.95, 0.253, teak],
  ];
  for (const sign of signs) {
    for (let i = 0; i < stations; i++) {
      for (let j = 1; j < profile.length; j++) {
        const [w, h, c] = profile[j - 1],
          [nw, nh] = profile[j];
        const pts = [
          point(i, sign, w, h),
          point(i, sign, nw, nh),
          point(i + 1, sign, nw, nh),
          point(i + 1, sign, w, h),
        ];
        b.face(c, ...(sign > 0 ? pts : pts.reverse()));
      }
      const p = point(i, sign, 1, 0.376),
        q = point(i + 1, sign, 1, 0.376);
      b.beam(i < 5 ? gold : teak, p, q, 0.014, 5);
      if (i % 2 === 0) b.beam(i % 4 ? timber : brass, point(i, sign, 1, 0.286), p, 0.014);
    }
    for (const i of [3, 6, 9, 12, 15]) {
      const p = point(i, sign, 1, 0.199);
      const n = point(i + 1, sign, 1, 0.199)
        .sub(point(i - 1, sign, 1, 0.199))
        .normalize();
      const axis = v(n.z * sign, 0, -n.x * sign);
      b.beam(
        gold,
        p.clone().sub(axis.clone().multiplyScalar(0.012)),
        p.clone().add(axis.clone().multiplyScalar(0.018)),
        0.039,
        10,
      );
      b.beam(shade, p, p.clone().add(axis.multiplyScalar(0.021)), 0.025, 10);
    }
  }
  for (const i of [0, stations]) {
    for (let j = 1; j < profile.length; j++) {
      const [w, h, c] = profile[j - 1],
        [nw, nh] = profile[j];
      if (j >= profile.length - 2) break;
      const pts = [point(i, -1, w, h), point(i, 1, w, h), point(i, 1, nw, nh), point(i, -1, nw, nh)];
      b.face(c, ...(i ? pts : pts.reverse()));
    }
  }
  for (let i = 0; i < stations; i++) {
    const a = point(i, -1, 0.962, 0.255),
      c = point(i + 1, -1, 0.962, 0.255);
    const d = point(i + 1, 1, 0.962, 0.255),
      e = point(i, 1, 0.962, 0.255);
    b.face([teak, 0xe29d55, 0xd78c47][i % 3], a, c, d, e);
    if (i > 0) b.beam(oak, a, e, 0.003, 4);
  }
  // Transom cabin, skylights, aft deck, boarding steps and two lanterns.
  b.block(dark[side], 0, 0.374, -0.546, 0.529, 0.19, 0.334);
  b.block(timber, 0, 0.482, -0.55, 0.59, 0.049, 0.385);
  for (let i = -3; i <= 3; i++) b.block(i % 2 ? teak : 0xc67637, i * 0.08, 0.514, -0.55, 0.077, 0.022, 0.38);
  for (let i = -2; i <= 2; i++) {
    b.block(brass, i * 0.094, 0.395, -0.72, 0.083, 0.101, 0.02);
    b.block(0xffed9b, i * 0.094, 0.395, -0.732, 0.059, 0.074, 0.008);
  }
  for (const sign of signs) {
    b.block(gold, sign * 0.285, 0.518, -0.55, 0.029, 0.035, 0.4);
    for (let j = 0; j < 3; j++) {
      b.block(brass, sign * 0.268, 0.395, -0.644 + j * 0.095, 0.014, 0.101, 0.084);
      b.block(0xffe691, sign * 0.28, 0.395, -0.644 + j * 0.095, 0.016, 0.079, 0.062);
    }
    const x = sign * 0.25;
    b.round(shade, x, 0.561, -0.69, 0.041, 0.086);
    b.round(0xffec83, x, 0.632, -0.69, 0.048, 0.095, 0.85, 8);
    b.round(brass, x, 0.7, -0.69, 0.064, 0.057, 0.25, 8);
    b.dot(gold, x, 0.74, -0.69, 0.017);
    for (const z of [-0.29, -0.16]) {
      b.round(oak, sign * 0.186, 0.343, z, 0.061, 0.14, 0.95, 9);
      for (const y of [0.31, 0.391]) b.round(shade, sign * 0.186, y, z, 0.064, 0.015, 1, 9);
      b.round(teak, sign * 0.186, 0.416, z, 0.054, 0.009, 1, 9);
    }
  }
  for (let j = 0; j < 4; j++) b.block(j % 2 ? oak : teak, 0, 0.292 + j * 0.057, -0.199 - j * 0.052, 0.16, 0.04, 0.063);
  b.block(timber, 0, 0.298, 0.352, 0.236, 0.064, 0.229);
  for (let i = -2; i <= 2; i++) b.block(teak, 0.041 * i, 0.336, 0.352, 0.029, 0.015, 0.19);
}

function rig(b: Batch, side: number) {
  b.round(timber, 0, 0.992, -0.09, 0.033, 1.486, 0.53, 10);
  b.round(brass, 0, 0.313, -0.09, 0.065, 0.09, 0.86);
  b.beam(timber, v(0, 0.334, 0.607), v(0, 0.528, 1.04), 0.024, 9);
  b.dot(gold, 0, 0.53, 1.04, 0.037);
  for (const s of signs) {
    b.beam(gold, v(s * 0.013, 0.072, 0.756), v(0, 0.528, 1.04), 0.014);
    b.beam(timber, v(0, 1.562, -0.09), v(s * 0.26, 0.534, -0.729), 0.006);
    b.beam(rope, v(0, 1.53, -0.09), v(s * 0.317, 0.327, -0.167), 0.007);
    b.beam(rope, v(s * 0.477, 1.32, -0.035), v(s * 0.289, 0.361, 0.29), 0.006);
    b.beam(rope, v(0, 1.534, -0.09), v(s * 0.502, 1.336, -0.035), 0.007);
    b.beam(gold, v(s * 0.49, 1.336, -0.035), v(s * 0.536, 1.336, -0.035), 0.023);
    b.beam(rope, v(s * 0.43, 0.56, 0.052), v(s * 0.288, 0.31, 0.294), 0.006);
  }
  b.beam(oak, v(-0.522, 1.336, -0.035), v(0.522, 1.336, -0.035), 0.021, 10);
  b.round(oak, 0, 1.438, -0.09, 0.075, 0.08, 1.53, 12);
  b.round(brass, 0, 1.486, -0.09, 0.122, 0.025, 1, 12);
  b.dot(gold, 0, 1.749, -0.09, 0.043);
  // Forked pennant.
  for (let i = 0; i < 12; i++) {
    const p = (j: number, s: number) => {
      const u = j / 12;
      return v(
        0.047 * Math.sin(8 * u),
        1.629 + 0.021 * Math.sin(u * 6) + s * (0.083 - 0.031 * u),
        -0.1 - 0.471 * u + 0.117 * (1 - Math.abs(s)) * u ** 5,
      );
    };
    for (let k = -1; k <= 0; k++)
      b.face(i === 1 ? gold : paint[side], p(i, k), p(i + 1, k), p(i + 1, k + 1), p(i, k + 1));
  }
  // A triangular staysail rolled to port. The jib is clear of the mainsail.
  const peak = v(0, 1.573, -0.09),
    tip = v(0, 0.528, 1.04);
  b.beam(rope, peak, tip, 0.008);
  const jib = (t: number, u: number) => {
    const a = 1 - t;
    return v(
      a * (0.13 * u + 0.039 * Math.sin(Math.PI * u)),
      0.533 + 1.04 * t - 0.08 * u * a,
      1.008 - 1.09 * t - 0.592 * u * a,
    );
  };
  for (let i = 0; i < 10; i++)
    for (let j = 0; j < 8; j++) {
      const t = i * 0.087,
        u = j / 8;
      b.face(
        j === 0 || i === 0 ? paint[side] : i === 1 ? gold : ivory,
        jib(t, u),
        jib(t + 0.087, u),
        jib(t + 0.087, u + 0.125),
        jib(t, u + 0.125),
      );
    }
  b.beam(rope, jib(0, 1), v(0.274, 0.337, 0.33), 0.007);
  // A double-curved sail. Fit the compass rose to the same curved surface.
  const sheet = (x: number, y: number) =>
    v(
      x * (0.434 + 0.056 * y),
      0.56 + 0.752 * y + 0.05 * (1 - x * x) * (1 - y),
      -0.025 +
        0.082 * (1 - y) +
        (0.219 - 0.064 * x * x) * Math.sin(Math.PI * y) +
        0.016 * Math.cos(x * Math.PI * 4) * Math.sin(Math.PI * y),
    );
  for (let j = 0; j < 14; j++)
    for (let i = 0; i < 16; i++) {
      const x = i / 8 - 1,
        y = j / 14;
      const color =
        j === 0 || j === 13 || i === 0 || i === 15 ? paint[side] : j === 12 ? gold : i % 4 === 0 ? 0xffefc6 : ivory;
      b.face(color, sheet(x, y), sheet(x + 0.125, y), sheet(x + 0.125, y + 1 / 14), sheet(x, y + 1 / 14));
    }
  for (const sign of signs) {
    const motif = (angle: number, r: number) => {
      const p = sheet((r * Math.sin(angle)) / 0.463, 0.49 + (r * Math.cos(angle)) / 0.703);
      p.z += sign * 0.015;
      return p;
    };
    for (let k = 0; k < 32; k++) {
      const a = (k * tau) / 32,
        c = ((k + 1) * tau) / 32;
      b.face(paint[side], motif(a, 0.132), motif(a, 0.158), motif(c, 0.158), motif(c, 0.132));
    }
    for (let k = 0; k < 8; k++) {
      const a = (k * tau) / 8,
        h = k % 2 ? 0.155 : 0.253;
      // Subdivide each spoke so it follows the belly of the sail even at grazing angles.
      for (const wing of signs) {
        const edge = (u: number, v: number) => {
          const dx = Math.sin(a) * h * u + Math.sin(a + wing * 0.39) * 0.086 * v;
          const dy = Math.cos(a) * h * u + Math.cos(a + wing * 0.39) * 0.086 * v;
          const p = motif(Math.atan2(dx, dy), Math.hypot(dx, dy));
          p.z += sign * 0.007;
          return p;
        };
        const c = wing === 1 ? paint[side] : dark[side];
        for (let i = 0; i < 6; i++) {
          const t = i / 6,
            r = (i + 1) / 6;
          const points = [edge(t, 0), edge(r, 0)];
          if (i < 5) points.push(edge(r, 1 - r));
          points.push(edge(t, 1 - t));
          b.face(c, ...(wing > 0 ? points.reverse() : points));
        }
      }
    }
  }
  b.dot(brass, 0, 0.944, 0.233, 0.051, 0.051, 0.039);
}
export function hull(side: number) {
  const b = new Batch();
  planking(b, side);
  rig(b, side);
  return b.build();
}

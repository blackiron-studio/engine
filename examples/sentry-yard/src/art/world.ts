// Everything solid in and around the yard: blast walls, ruined brick, crates, pads, drums,
// rubble, floodlight masts, the control tower, hangars, containers and pines.

import { noise } from "@blackiron-studio/engine/art";
import { H, type Mat, type Model, type RGB, type V3, hex, mix, move, mul, sprite3, step, times, turnX, turnY, turnZ } from "./kit.ts";
import { blotch, cloud, grit, hash, vein } from "./noise.ts";
import { LAMP_Z } from "./layout.ts";

/** Model heights of one and two levels. */
const L1 = 16 * H, L2 = 32 * H;
const D = 2.5;

// ----------------------------------------------------------------------------- materials

/** Weathered concrete: blotches, rain streaks from the top edge, hairline cracks. */
const concrete = (base: string, seed: number, dark = 1): Mat => ({
  color: hex(base), spec: 0.1, gloss: 14, wear: 0.35, grain: 0.14,
  tex: (x, y, z, c, up) => {
    const s = x + y, a = up > 0.6 ? x : s, b = up > 0.6 ? y : z;
    let k = 0.84 + (blotch(a * 0.7 + seed * 37, b * 0.7 + seed * 11) - 0.5) * 0.4 + (blotch(a * 2.4 + 9, b * 2.4 + seed * 7) - 0.5) * 0.16;
    const run = up > 0.6 ? step(0.5, 0.8, cloud(a * 1.4 + seed * 19, b * 1.4 + seed)) * 0.7 : step(0.56, 0.76, cloud(s * 4.2 + seed * 19, z * 0.34 + seed));
    k *= 1 - run * 0.4 * dark;
    if (up < 0.6 && vein(a * 1.3 + seed * 53, b * 1.3) > 0.92) k *= 0.7;
    const damp = step(7, 0, z) * 0.32;
    return mix(mul(c, k), [0.13, 0.15, 0.15], damp);
  },
});
const stripes = (a: RGB, b: RGB, w: number): NonNullable<Mat["tex"]> => (x, y, z) => {
  const c = ((x + y + z) / w + 60) % 1 < 0.5 ? a : b;
  const k = grit(x * 0.8 + 5, z * 0.8 + y * 0.8);
  return k < 0.36 ? mix(c, [0.4, 0.41, 0.41], 0.6) : mul(c, 0.75 + k * 0.4);
};
const YELLOW = hex("#d99a2b"), INK: RGB = [0.1, 0.11, 0.12];
const HAZARD: Mat = { color: YELLOW, spec: 0.14, wear: 0.6, tex: stripes(YELLOW, INK, 7) };
const STEEL: Mat = { color: hex("#5c666f"), spec: 0.45, gloss: 32, metal: 0.4, wear: 0.6, tex: (x, y, z, c) => mix(c, hex("#6b4630"), step(0.58, 0.78, blotch(x * 3 + y * 3, z * 2)) * 0.6) };
const DARK: Mat = { color: hex("#2a2f35"), spec: 0.25, gloss: 22, wear: 0.3 };
const GALV: Mat = { color: hex("#8d979e"), spec: 0.5, gloss: 34, metal: 0.45, wear: 0.4 };
const RUBBER: Mat = { color: hex("#1d2023"), spec: 0.16 };
const LAMP: Mat = { color: hex("#fff1cf"), glow: 1 }, SODIUM: Mat = { color: hex("#ffcf86"), glow: 1 }, RED: Mat = { color: hex("#ff4030"), glow: 1 };

// ----------------------------------------------------------------------------- blast walls

const block = (name: string, levels: number, build: (m: Model) => void, o: { soot?: number; density?: number; ground?: number } = {}) =>
  // The map anchors a block at the centre of its top.
  sprite3(name, (m) => { m.in(move(0, 0, 0), build); }, { density: o.density ?? D, ground: o.ground ?? 5, soot: o.soot, lift: levels * 16, reach: 6 });

/** One precast segment: plinth, recessed panel between ribs, a capped top with lifting eyes. */
function wall(m: Model, seed: number, o: { gate?: boolean } = {}): void {
  const body = concrete("#8b939a", seed), cap = concrete("#a2a9ae", seed + 3, 0.5), foot = concrete("#747c83", seed + 5);
  m.block([0, 0, 2.6], [32, 32, 5.2], foot, { bevel: 0.7 });
  m.block([0, 0, L2 / 2], [28.6, 28.6, L2 - 1], body, { bevel: 0.5 });
  if (!o.gate) for (const [x, y] of [[13.4, 13.4], [13.4, -13.4], [-13.4, 13.4]]) m.block([x, y, L2 / 2], [5, 5, L2 - 3], foot, { bevel: 0.7, chamfer: 0.8 });
  m.block([0, 0, L2 - 2], [32, 32, 4], cap, { bevel: 1 });
  m.block([0, 0, L2 - 0.2], [24, 24, 0.7], body, { bevel: 0.5 });
}
const extras: Record<string, (m: Model) => void> = {
  a: () => {},
  b: (m) => {
    // Conduit along both faces with a junction box.
    for (const z of [15.6, 17.8]) { m.rod([15.2, -16, z], [15.2, 16, z], 0.75, 0.75, GALV, 0.1); m.rod([-16, 15.2, z], [16, 15.2, z], 0.75, 0.75, GALV, 0.1); }
    m.block([15.4, 2, 14.6], [2, 6, 7.4], STEEL, { bevel: 0.4 }); m.block([-3, 15.4, 14.6], [6, 2, 7.4], STEEL, { bevel: 0.4 });
    m.block([16.5, 2, 16], [0.4, 3.4, 1.4], HAZARD, { bevel: 0.1 }); m.block([-3, 16.5, 16], [3.4, 0.4, 1.4], HAZARD, { bevel: 0.1 });
  },
  c: (m) => {
    m.block([14.6, 0, 9.4], [0.5, 21, 5.4], HAZARD, { bevel: 0.1 }); m.block([0, 14.6, 9.4], [21, 0.5, 5.4], HAZARD, { bevel: 0.1 });
  },
  d: (m) => {
    // Vents with slats.
    m.block([14.7, 0, 13], [1.2, 15, 9.6], STEEL, { bevel: 0.4 }); m.block([0, 14.7, 13], [15, 1.2, 9.6], STEEL, { bevel: 0.4 });
    for (let i = 0; i < 4; i++) { m.in(times(move(15.3, 0, 9.8 + i * 2.2), turnY(0.6)), (q) => q.block([0, 0, 0], [1.6, 12.6, 0.5], DARK, { bevel: 0.1 })); m.in(times(move(0, 15.3, 9.8 + i * 2.2), turnX(-0.6)), (q) => q.block([0, 0, 0], [12.6, 1.6, 0.5], DARK, { bevel: 0.1 })); }
  },
  e: (m) => {
    // Sandbags and a cable coil left on the top.
    const bag: Mat = { color: hex("#9a8f74"), spec: 0.04, grain: 0.3 };
    for (const [x, y, z, a] of [[-6, -7, 1.6, 0.2], [4, -7.4, 1.6, -0.1], [-1, -6.8, 4.4, 0.05], [-7, 2, 1.6, 1.4]] as const) m.in(times(move(x, y, L2 + z), turnZ(a)), (q) => q.ball([0, 0, 0], [5.4, 3.3, 1.8], bag));
  },
  lamp: (m) => {
    for (const s of ["x", "y"] as const) {
      const p = (a: number, z: number): V3 => (s === "x" ? [a, 0, z] : [0, a, z]);
      m.rod(p(14, 19), p(17.6, 19), 0.6, 0.6, DARK);
      m.block(p(17.4, 20.4), [4.6, 4.6, 1], DARK, { bevel: 0.3 });
      m.ball(p(17.4, 18.4), [1.7, 1.7, 1.7], LAMP);
    }
  },
};
for (const k of ["a", "b", "c", "d", "e", "lamp"]) block(`wall.${k}`, 2, (m) => { wall(m, k.charCodeAt(0) - 95); extras[k](m); });
block("wall.gate", 2, (m) => {
  wall(m, 9, { gate: true });
  m.block([15, 0, 12.4], [2.4, 32, 19.6], { ...STEEL, color: hex("#66727c") }, { bevel: 0.4 });
  for (let i = 0; i < 5; i++) m.block([16.4, -12.8 + i * 6.4, 13.6], [0.8, 1.2, 15], STEEL, { bevel: 0.3 });
  m.block([16.6, 0, 5.4], [1, 32, 4.4], { ...HAZARD, tex: stripes(YELLOW, INK, 9) }, { bevel: 0.2 });
  m.block([15.6, 0, 23.6], [3.6, 32, 2.4], DARK, { bevel: 0.5 });
});

/** Coils of razor wire along a wall top, on the far edge. */
for (const k of ["x", "y"] as const) {
  sprite3(`wire.${k}`, (m) => m.in(k === "x" ? turnZ(Math.PI / 2) : move(0, 0, 0), (q) => {
    const wire: Mat = { color: hex("#b3bec6"), spec: 0.8, gloss: 40, metal: 0.8 };
    for (const x of [-15, 1]) { q.rod([x, 0, 0], [x, 0, 11], 0.55, 0.45, STEEL, 0.1); q.rod([x, 0, 10], [x, 5, 14.5], 0.4, 0.35, STEEL, 0.1); }
    for (const z of [4, 8.4]) q.rod([-16, 0, z], [16, 0, z], 0.18, 0.18, wire, 0.05);
    let prev: V3 | null = null;
    for (let i = 0; i <= 54; i++) {
      const a = (i / 54) * Math.PI * 2 * 5, p: V3 = [-16 + (i / 54) * 32, 0.6 + Math.cos(a) * 4, 7.4 + Math.sin(a) * 4];
      if (prev) q.rod(prev, p, 0.2, 0.2, wire, 0.05);
      prev = p;
    }
  }), { density: 2, shadow: false });
}

// ----------------------------------------------------------------------------- ruined brick

const BRICK = hex("#9c5a45"), MORTAR = hex("#8a8277");
const brick = (seed: number): Mat => ({
  color: BRICK, spec: 0.08, gloss: 12, wear: 0.2, grain: 0.3,
  tex: (x, y, z, c) => {
    // Bricks on whichever face this is: courses run up z, the long axis runs along the face.
    const s = Math.abs(x) > Math.abs(y) ? y : x, course = Math.floor(z / 3.1), off = course % 2 ? 0 : 3.4;
    const b = (s + off + 68) / 6.8, i = Math.floor(b), fu = (b - i) * 6.8, fv = z - course * 3.1;
    const h = hash(i, course, seed);
    let q = mix(mul(c, 0.72 + h * 0.5), hash(i, course, seed + 1) > 0.86 ? hex("#51484a") : hex("#b06a4a"), 0.3);
    if (fu < 0.55 || fv < 0.5) q = mul(MORTAR, 0.62);
    else if (fv > 2.7) q = mul(q, 1.16);
    const soot = step(0.55, 0.8, blotch(s * 2 + seed * 31, z * 1.4));
    return mul(q, 1 - soot * 0.45);
  },
});
/** Bricks lying loose at the foot of a wall. */
function loose(m: Model, n: number, seed: number, reach: number, mat: Mat, size: V3 = [6.2, 3, 2.6]): void {
  for (let i = 0; i < n; i++) {
    const a = hash(i, 1, seed) * Math.PI * 2, r = reach * (0.3 + 0.7 * Math.sqrt(hash(i, 2, seed))), k = 0.6 + hash(i, 3, seed) * 0.5;
    const col = mul(mat.color, 0.7 + hash(i, 4, seed) * 0.5);
    m.in(times(move(Math.cos(a) * r, Math.sin(a) * r, 1 + hash(i, 5, seed) * 1.4), times(turnZ(hash(i, 6, seed) * 6), turnX((hash(i, 7, seed) - 0.5) * 0.9))), (q) => q.block([0, 0, 0], [size[0] * k, size[1] * k, size[2] * k], { ...mat, tex: undefined, color: col }, { bevel: 0.4 }));
  }
}
for (let v = 0; v < 3; v++) {
  block(`brick.${v}`, 2, (m) => {
    const mat = brick(v * 7 + 1);
    m.block([0, 0, 2], [32, 32, 4], concrete("#858c91", v + 20), { bevel: 0.7 });
    m.block([0, 0, L2 / 2], [30, 30, L2 - 1], mat, { bevel: 0.35 });
    m.block([0, 0, L2 - 1.5], [32, 32, 3], concrete("#a5a7a4", v + 12, 0.5), { bevel: 0.9 });
    if (v === 1) m.block([15.2, 3, 13], [0.6, 11, 8], concrete("#a8aaa6", 4), { bevel: 0.2 });
    if (v === 2) { m.rod([15.6, -6, 3], [15.6, -6, L2 - 2], 1, 1, STEEL); m.rod([6, 15.6, 3], [6, 15.6, L2 - 2], 1, 1, STEEL); }
  });
}
for (let v = 0; v < 2; v++) {
  block(`brick.cracked.${v}`, 2, (m) => {
    // Bites out of the top and corners, reinforcing bars bared.
    const mat = brick(v * 5 + 40), cap = concrete("#9a9c99", v + 31);
    m.block([0, 0, 2], [32, 32, 4], concrete("#7f868b", v + 25), { bevel: 0.7 });
    const cut = v ? [0.98, 0.62, 0.8, 0.46] : [0.74, 0.96, 0.52, 0.86];
    [[-7.5, -7.5], [7.5, -7.5], [-7.5, 7.5], [7.5, 7.5]].forEach(([x, y], i) => {
      const h = L2 * cut[i];
      m.block([x, y, h / 2], [15, 15, h], mat, { bevel: 0.5 });
      if (cut[i] > 0.9) m.block([x * 1.03, y * 1.03, h - 1.2], [15.8, 15.8, 2.6], cap, { bevel: 0.8 });
      else {
        for (let j = 0; j < 5; j++) m.in(times(move(x + (hash(j, i, v) - 0.5) * 12, y + (hash(j, i, v + 9) - 0.5) * 12, h + 0.8), turnZ(hash(j, i, 3) * 3)), (q) => q.block([0, 0, 0], [6, 3.4, 2.8], mat, { bevel: 0.4 }));
        m.rod([x + 2, y - 3, h - 2], [x + 4, y - 4, h + 6.5], 0.35, 0.3, STEEL, 0.1); m.rod([x - 3, y + 3, h - 2], [x - 2, y + 5, h + 5], 0.35, 0.3, STEEL, 0.1);
      }
    });
    m.in(move(12, 12, 0), (q) => loose(q, 6, v + 3, 8, mat));
  }, { soot: 0.25 });
}

// ----------------------------------------------------------------------------- crates

const wood = (base: string, along: "x" | "y" | "z", seed: number): Mat => ({
  color: hex(base), spec: 0.08, gloss: 14, wear: 0.25, grain: 0.18,
  tex: (x, y, z, c) => {
    const [l, a, b] = along === "x" ? [x, y, z] : along === "y" ? [y, x, z] : [z, x, y];
    const g = cloud(l * 0.7 + seed * 23, a * 7 + b * 7 + seed * 5), n = blotch(l + seed * 41, a + b);
    return mul(c, 0.62 + g * 0.5 + n * 0.24);
  },
});
const METAL_BAND: Mat = { color: hex("#4b5157"), spec: 0.5, gloss: 30, metal: 0.4, wear: 0.7 };
function crate(m: Model, seed: number, broken: boolean): void {
  const s = 14.6, tone = ["#a98654", "#98774b", "#b08f60"][seed % 3], frame = wood(tone, "z", seed), dark = mul(hex(tone), 0.42);
  m.block([0, 0, L1 / 2], [27, 27, L1 - 1.4], { color: dark, spec: 0.03 }, { bevel: 0.3 });
  // Boards on the two faces seen and on the lid.
  for (let i = 0; i < 3; i++) {
    const z = 2.7 + i * 3.8, gone = broken && i === (seed % 2 ? 1 : 2);
    if (!gone) { m.block([13.8, 0, z], [1, 27, 3.4], wood(tone, "y", seed + i), { bevel: 0.35 }); m.block([0, 13.8, z], [27, 1, 3.4], wood(tone, "x", seed + i + 4), { bevel: 0.35 }); }
    else m.in(times(move(14.2, -4, z), turnX(0.22)), (q) => q.block([0, 0, 0], [1, 17, 3.2], wood(tone, "y", seed + i), { bevel: 0.35 }));
  }
  for (let i = 0; i < 5; i++) {
    const y = -11 + i * 5.5;
    if (broken && i === 2) { m.in(times(move(-6, y, L1 - 0.4), turnY(-0.1)), (q) => q.block([0, 0, 0], [13, 4.9, 1], wood(tone, "x", seed + i), { bevel: 0.35 })); continue; }
    m.in(times(move(0, y, L1 - 0.5), turnZ(broken && i === 3 ? 0.12 : 0)), (q) => q.block([0, 0, 0], [28, 4.9, 1], wood(tone, "x", seed + i + 9), { bevel: 0.35 }));
  }
  for (const [x, y] of [[s, s], [s, -s], [-s, s]]) m.block([x - Math.sign(x) * 0.8, y - Math.sign(y) * 0.8, L1 / 2], [3.4, 3.4, L1], frame, { bevel: 0.5 });
  for (const z of [1.2, L1 - 1.2]) { m.block([14.9, 0, z], [1, 29, 2.2], wood(tone, "y", seed + 13), { bevel: 0.4 }); m.block([0, 14.9, z], [29, 1, 2.2], wood(tone, "x", seed + 14), { bevel: 0.4 }); }
  for (const a of [-1, 1]) { m.block([a * 13.4, 0, L1 + 0.2], [2.8, 29.6, 1], wood(tone, "y", seed + 15), { bevel: 0.4 }); m.block([a * 13.4, 13.4, L1 + 0.5], [3.2, 3.2, 1], METAL_BAND, { bevel: 0.3 }); m.block([a * 13.4, -13.4, L1 + 0.5], [3.2, 3.2, 1], METAL_BAND, { bevel: 0.3 }); }
}
function ammo(m: Model, seed: number, broken: boolean): void {
  // Four steel ammunition boxes on a pallet.
  const olive: Mat = { color: hex("#5f6b4c"), spec: 0.2, gloss: 22, wear: 0.7, tex: (x, y, z, c) => mul(c, 0.72 + blotch(x * 3 + y * 3 + seed * 9, z * 3) * 0.5) };
  m.block([0, 0, 1], [29, 29, 2], wood("#8c6f4a", "x", seed), { bevel: 0.4 });
  [[-7, -7], [7, -7], [-7, 7], [7, 7]].forEach(([x, y], i) => m.in(times(move(x, y, 2), turnZ(broken ? (hash(i, seed, 2) - 0.5) * 0.5 : 0)), (q) => {
    const h = L1 - 2.4;
    q.block([0, 0, h / 2], [13, 13, h], olive, { bevel: 0.6 });
    q.block([0, 0, h - 0.4], [13.8, 13.8, 1.8], olive, { bevel: 0.5 });
    if (broken && i === 3) { q.block([0, 0, h + 0.6], [11, 11, 0.4], { color: [0.05, 0.05, 0.05] }); for (let j = 0; j < 4; j++) q.rod([-4 + j * 2.6, -4, h + 1], [-4 + j * 2.6, 4, h + 1], 1, 0.8, { color: hex("#c79a4a"), metal: 0.7, spec: 0.7, gloss: 40 }); }
    q.limb([-3, 0, h + 0.9], [3, 0, h + 0.9], 0.6, 0.6, DARK);
    q.block([6.9, 0, h - 1.6], [0.6, 3, 3.2], METAL_BAND, { bevel: 0.2 }); q.block([0, 6.9, h - 1.6], [3, 0.6, 3.2], METAL_BAND, { bevel: 0.2 });
    q.block([6.8, 0, 3.4], [0.3, 8, 1.6], { color: hex("#d8c26a"), spec: 0.1 }, { bevel: 0.1 });
  }));
}
function tarp(m: Model, seed: number, broken: boolean): void {
  const cloth: Mat = {
    color: hex(seed % 2 ? "#55708a" : "#6d7a58"), spec: 0.3, gloss: 16, grain: 0.12,
    tex: (x, y, z, c) => mul(c, 0.6 + 0.75 * cloud(x * 1.5 + z * 5 + seed * 17, y * 1.5 + z * 2)),
  };
  m.block([0, 0, 1.2], [30, 30, 2.4], wood("#8c6f4a", "x", seed), { bevel: 0.4 });
  m.block([0, 0, 7.4], [28.6, 28.6, 10.6], cloth, { bevel: 2.6, chamfer: 3, top: [0.9, 0.88] });
  for (let i = 0; i < 12; i++) { const a = -13 + i * 2.4; m.limb([14.2, a, 3], [13.4, a + 0.6, 10.8], 1.3, 0.6, cloth); m.limb([a, 14.2, 3], [a + 0.6, 13.4, 10.8], 1.3, 0.6, cloth); }
  m.ball([-3, 2, 11.6], [9, 7, 2.4], cloth);
  for (const y of [-7, 7]) m.block([0, y, 12.7], [27, 1.3, 0.5], RUBBER, { bevel: 0.1 });
  for (const y of [-7, 7]) { m.block([14.8, y, 7], [0.6, 1.3, 11], RUBBER, { bevel: 0.1 }); m.block([y, 14.8, 7], [1.3, 0.6, 11], RUBBER, { bevel: 0.1 }); }
  if (broken) for (let i = 0; i < 6; i++) m.in(times(move(8 + hash(i, 1, 4) * 8, -8 + hash(i, 2, 4) * 18, 8 + hash(i, 3, 4) * 4), turnZ(hash(i, 4, 4) * 3)), (q) => q.block([0, 0, 0], [5, 2.4, 0.5], { color: [0.05, 0.05, 0.06] }));
}
const CRATES = [crate, ammo, tarp, crate];
CRATES.forEach((fn, i) => {
  block(`crate.${i}`, 1, (m) => fn(m, i, false));
  block(`crate.split.${i}`, 1, (m) => fn(m, i, true), { soot: 0.3 });
});

// ----------------------------------------------------------------------------- pads, drums, rubble

for (const look of ["nw", "ne", "sw", "se"]) {
  block(`pad.${look}`, 1, (m) => {
    const north = look[0] === "n", west = look[1] === "w";
    const deck: Mat = {
      color: hex("#77828b"), spec: 0.36, gloss: 28, metal: 0.25, grain: 0.12,
      tex: (x, y, z, c) => {
        // Raised lozenges, worn through to bright steel where feet and wheels go.
        const u = (((x + y) / 3.2) % 1 + 1) % 1, v = (((x - y) / 3.2) % 1 + 1) % 1;
        const q = u < 0.22 !== v < 0.22 ? 1.2 : 0.92;
        return mix(mul(c, q * (0.7 + blotch(x + 40, y + 9) * 0.5)), hex("#6b4630"), step(0.6, 0.8, cloud(x * 2 + z, y * 2)) * 0.5);
      },
    };
    m.block([0, 0, L1 / 2 - 1], [30.5, 30.5, L1 - 2], concrete("#6d757c", 2), { bevel: 0.4 });
    m.block([0, 0, L1 - 1], [32, 32, 2], deck, { bevel: 0.4 });
    const ox = west ? -14 : 14, oy = north ? -14 : 14;
    m.block([ox, 0, L1 - 0.2], [4, 32, 0.8], { ...HAZARD, tex: stripes(YELLOW, INK, 8) }, { bevel: 0.2 });
    m.block([0, oy, L1 - 0.2], [32, 4, 0.8], { ...HAZARD, tex: stripes(YELLOW, INK, 8) }, { bevel: 0.2 });
    // Girder and struts under the open sides.
    if (!west) { m.block([15.6, 0, L1 - 3.6], [1.4, 32, 2.4], STEEL, { bevel: 0.4 }); for (const y of [-12, 0, 12]) m.block([15.4, y, 5], [1.8, 2.6, 9], STEEL, { bevel: 0.4 }); m.block([15.7, 0, 1.4], [1.6, 32, 2.6], DARK, { bevel: 0.4 }); }
    if (!north) { m.block([0, 15.6, L1 - 3.6], [32, 1.4, 2.4], STEEL, { bevel: 0.4 }); for (const x of [-12, 0, 12]) m.block([x, 15.4, 5], [2.6, 1.8, 9], STEEL, { bevel: 0.4 }); m.block([0, 15.7, 1.4], [32, 1.6, 2.6], DARK, { bevel: 0.4 }); }
    m.rod([ox * 0.96, oy * 0.96, L1], [ox * 0.96, oy * 0.96, L1 + 2.4], 1.5, 1.3, DARK, 0.3);
    m.ball([ox * 0.96, oy * 0.96, L1 + 2.7], [1.2, 1.2, 1], { ...SODIUM, color: hex("#ffa640") });
  });
}

const drum = (base: string, seed: number): Mat => ({
  color: hex(base), spec: 0.5, gloss: 34, wear: 0.8, grain: 0.1,
  tex: (x, y, z, c) => {
    if (z > 8.6 && z < 13.4) return ((Math.atan2(y, x) * 2.2 + z * 0.24 + 20) % 1) < 0.5 ? YELLOW : INK;
    return mix(c, hex("#5b3524"), step(0.55, 0.75, blotch(Math.atan2(y, x) * 14 + seed * 30, z * 2)) * 0.7);
  },
});
for (let v = 0; v < 2; v++) {
  sprite3(`barrel.${v}`, (m) => m.in(turnZ(v * 2), (q) => {
    const red = drum(v ? "#a23628" : "#b23f2c", v);
    q.rod([0, 0, 0], [0, 0, 22], 8.4, 8.4, red, 0.7);
    for (const z of [0.7, 7.4, 14.6, 21.6]) q.rod([0, 0, z - 0.7], [0, 0, z + 0.7], 9, 9, { ...red, tex: undefined }, 0.5);
    q.rod([0, 0, 21.4], [0, 0, 22.1], 7.6, 7.6, { ...red, color: hex("#8d2a20"), tex: undefined }, 0.3);
    q.rod([4, 2, 22], [4, 2, 23.2], 1.5, 1.4, GALV, 0.3); q.rod([-4, -2, 22], [-4, -2, 22.8], 0.9, 0.8, GALV, 0.3);
  }), { density: 3, ground: 5 });
}

const BROKEN = brick(3), SLABS = concrete("#8f979c", 6);
for (let v = 0; v < 2; v++) {
  block(`rubble.brick.${v}`, 0, (m) => { loose(m, 30, 60 + v, 15, BROKEN); loose(m, 7, 80 + v, 10, SLABS, [9, 7, 3.4]); m.rod([-5, 4, 1], [6, -3, 5], 0.35, 0.35, STEEL, 0.1); m.rod([3, 8, 1], [9, 10, 4], 0.35, 0.35, STEEL, 0.1); }, { soot: 0.3, ground: 2 });
  block(`rubble.crate.${v}`, 0, (m) => {
    for (let i = 0; i < 17; i++) m.in(times(move((hash(i, 1, v) - 0.5) * 27, (hash(i, 2, v) - 0.5) * 27, 0.8 + hash(i, 3, v) * 2.4), times(turnZ(hash(i, 4, v) * 6), turnY((hash(i, 5, v) - 0.5) * 0.5))), (q) => q.block([0, 0, 0], [7 + hash(i, 6, v) * 9, 3.2, 0.9], wood("#a07c4e", "x", i), { bevel: 0.3 }));
  }, { soot: 0.45, ground: 2 });
}

// ----------------------------------------------------------------------------- masts and buildings

/** A lattice mast with a bank of four floodlights, by the way it faces. */
const TOP = LAMP_Z * H;
for (const face of [0, 1, 2, 3]) {
  sprite3(`mast.${face}`, (m) => m.in(turnZ((face * Math.PI) / 2), (q) => {
    q.block([0, 0, 1.6], [16, 16, 3.2], concrete("#8b939a", 5), { bevel: 0.8 });
    const w = (z: number) => 5.6 - (z / TOP) * 2.4;
    for (const [x, y] of [[-1, -1], [-1, 1], [1, -1], [1, 1]]) q.rod([x * w(0), y * w(0), 2], [x * w(TOP), y * w(TOP), TOP - 2], 0.8, 0.65, GALV, 0.1);
    for (let i = 0; i < 9; i++) {
      const z0 = 3 + (i * (TOP - 6)) / 9, z1 = 3 + ((i + 1) * (TOP - 6)) / 9, a = w(z0), b = w(z1), f = i % 2 ? 1 : -1;
      for (const s of [-1, 1]) { q.rod([s * a, -f * a, z0], [s * b, f * b, z1], 0.34, 0.34, GALV, 0.1); q.rod([-f * a, s * a, z0], [f * b, s * b, z1], 0.34, 0.34, GALV, 0.1); }
    }
    q.block([0, 0, TOP - 1.4], [10, 20, 1.2], STEEL, { bevel: 0.3 });
    for (const y of [-9.6, 9.6]) q.rod([-3, y, TOP - 1], [-3, y, TOP + 7], 0.4, 0.4, GALV, 0.1);
    q.rod([-3, -9.6, TOP + 6.6], [-3, 9.6, TOP + 6.6], 0.4, 0.4, GALV, 0.1);
    for (const y of [-6.6, 0, 6.6]) for (const z of [2.4, 8.2]) q.in(times(move(3.6, y, TOP + z), turnY(0.5)), (l) => {
      l.block([0, 0, 0], [3.4, 6, 5], DARK, { bevel: 0.6, front: [1.06, 1.06] });
      l.block([1.9, 0, 0], [0.4, 5, 4.2], face === 2 || face === 3 ? { ...LAMP, glow: 0.4 } : LAMP, { bevel: 0.2 });
    });
    q.rod([-3, 0, TOP + 6], [-3, 0, TOP + 18], 0.3, 0.2, DARK, 0.1);
    q.ball([-3, 0, TOP + 18.4], 1, RED);
  }), { density: 2, shadow: false, ground: 5 });
}

sprite3("post", (m) => {
  m.rod([0, 0, 0], [0, 0, 3], 2.6, 2.2, concrete("#8b939a", 5), 0.5);
  m.rod([0, 0, 2], [0, 0, 62], 1.1, 0.8, GALV, 0.1);
  m.limb([0, 0, 62], [5, 5, 65], 0.8, 0.7, GALV);
  m.in(times(move(7, 7, 65), turnZ(Math.PI / 4)), (q) => { q.block([0, 0, 0], [9, 4, 1.8], DARK, { bevel: 0.6 }); q.block([0.6, 0, -1.1], [6.4, 3, 0.6], SODIUM, { bevel: 0.2 }); });
}, { density: 2, shadow: false, ground: 5 });

const glass = (lit: number): Mat => ({ color: hex("#ffd592"), glow: lit, spec: 0.5, tex: (x, y, z, c) => mul(c, 0.62 + 0.5 * cloud(x * 1.3 + y * 1.3, z * 3)) });
/** The control tower: a concrete shaft under a glazed cabin with somebody home. */
sprite3("tower", (m) => {
  const body = concrete("#8c949b", 11), dark = concrete("#666e75", 13), h = 104;
  m.block([0, 0, 9], [62, 62, 18], dark, { bevel: 1 });
  m.block([0, 0, 19], [64, 64, 2.6], concrete("#9ba2a7", 3), { bevel: 0.8 });
  m.block([0, 0, h / 2], [34, 34, h], body, { bevel: 1, chamfer: 3 });
  for (let i = 0; i < 4; i++) { m.block([17.2, 0, 34 + i * 18], [0.8, 5, 8], glass(i === 1 ? 0.15 : 0.95), { bevel: 0.2 }); m.block([17.4, 0, 29.4 + i * 18], [1.6, 7, 1], dark, { bevel: 0.2 }); }
  m.block([17.6, 0, 9], [1, 10, 15], STEEL, { bevel: 0.3 }); m.block([31.4, 14, 10], [0.6, 14, 5], glass(0.9), { bevel: 0.2 }); m.block([-8, 31.4, 10], [18, 0.6, 5], glass(0.9), { bevel: 0.2 });
  for (const y of [9, 13]) m.rod([y, 17.6, 18], [y, 17.6, h], 0.6, 0.6, STEEL, 0.1);
  for (let z = 22; z < h; z += 4) m.rod([9, 17.6, z], [13, 17.6, z], 0.4, 0.4, STEEL, 0.1);
  m.block([0, 0, h + 3], [56, 56, 6], dark, { bevel: 1, top: [1.12, 1.12] });
  m.block([0, 0, h + 7], [66, 66, 1.6], STEEL, { bevel: 0.4 });
  for (const s of [-1, 1]) for (let i = -3; i <= 3; i++) { m.rod([32, i * 10.6, h + 8], [32, i * 10.6, h + 15], 0.5, 0.5, GALV, 0.1); m.rod([i * 10.6, 32, h + 8], [i * 10.6, 32, h + 15], 0.5, 0.5, GALV, 0.1); void s; }
  m.rod([32, -32, h + 15], [32, 32, h + 15], 0.55, 0.55, GALV, 0.1); m.rod([-32, 32, h + 15], [32, 32, h + 15], 0.55, 0.55, GALV, 0.1);
  m.block([0, 0, h + 19], [46, 46, 22], glass(0.92), { bevel: 0.3, top: [1.16, 1.16] });
  for (let i = -2; i <= 2; i++) { m.in(times(move(24.6, i * 11, h + 19), turnY(0.17)), (q) => q.block([0, 0, 0], [1.4, 1.6, 22.6], DARK, { bevel: 0.3 })); m.in(times(move(i * 11, 24.6, h + 19), turnX(-0.17)), (q) => q.block([0, 0, 0], [1.6, 1.4, 22.6], DARK, { bevel: 0.3 })); }
  m.block([0, 0, h + 10.4], [48.6, 48.6, 5.6], body, { bevel: 0.6 });
  m.block([0, 0, h + 32], [62, 62, 4], dark, { bevel: 1.2, top: [0.9, 0.9] });
  m.block([-8, -8, h + 38], [22, 18, 9], STEEL, { bevel: 0.8 });
  m.rod([14, -10, h + 34], [14, -10, h + 66], 0.8, 0.4, GALV, 0.1); m.ball([14, -10, h + 66], 1.6, RED);
  m.rod([4, 14, h + 34], [4, 14, h + 42], 1.2, 1.2, GALV); m.in(times(move(4, 14, h + 45), times(turnZ(0.4), turnY(-0.5))), (q) => q.ball([0, 0, 0], [2, 9, 9], { ...GALV, color: hex("#b9c2c8") }));
  for (const y of [-14, 14]) m.in(times(move(32, y, h + 29), turnY(0.6)), (q) => { q.block([0, 0, 0], [5, 7, 5], DARK, { bevel: 0.5 }); q.block([2.7, 0, 0], [0.4, 5.6, 4], LAMP); });
}, { density: 1.75, ground: 8 });

const sheet = (base: string): Mat => ({
  color: hex(base), spec: 0.24, gloss: 20, metal: 0.12, wear: 0.4,
  tex: (x, y, z, c, up) => {
    const flat = up > 0.55, a = flat ? x : x + y, b = flat ? y : z;
    const rib = Math.sin(a * 1.25), s = blotch(a * 0.7, b * 0.5);
    return mix(mul(c, 0.86 + rib * 0.16 + s * 0.2), hex("#6a4632"), step(0.6, 0.85, cloud(a * 2.4, b * 0.4)) * 0.55);
  },
});
/** A hangar: ribbed walls, a barrel roof, a tall door standing open on a lit bay. */
function hangar(m: Model): void {
  const skin = sheet("#6f7c86"), roof = sheet("#56626c"), trim = concrete("#7d858c", 8);
  const lx = 230, ly = 120, h = 46;
  m.block([0, 0, 3], [lx + 4, ly + 4, 6], trim, { bevel: 0.8 });
  m.block([0, 0, h / 2], [lx, ly, h], skin, { bevel: 0.8 });
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI, b = ((i + 1) / 7) * Math.PI, r = ly / 2 + 2, y0 = -Math.cos(a) * r, y1 = -Math.cos(b) * r, z0 = h + Math.sin(a) * 27, z1 = h + Math.sin(b) * 27;
    m.in(times(move(0, (y0 + y1) / 2, (z0 + z1) / 2), turnX(Math.atan2(z1 - z0, y1 - y0))), (q) => q.block([0, 0, -8], [lx + 4, Math.hypot(y1 - y0, z1 - z0) + 1.4, 16], roof, { bevel: 0.6 }));
  }
  // The end wall facing right, and the long wall with doors and windows facing left.
  m.block([lx / 2, 0, 20], [2, 74, 40], { color: hex("#ffcf8a"), glow: 0.75, tex: (x, y, z, c) => mul(c, 0.25 + 0.75 * step(38, 0, Math.abs(z + 4)) * (0.6 + 0.4 * cloud(y, z))) }, { bevel: 0.1 });
  for (const s of [-1, 1]) m.block([lx / 2 + 2, s * 44, 20], [3, 26, 40], skin, { bevel: 0.5 });
  m.block([lx / 2 + 2, 0, 42], [4, 114, 5], { ...HAZARD, tex: stripes(YELLOW, INK, 12) }, { bevel: 0.4 });
  for (let i = -3; i <= 3; i++) {
    m.block([i * 32, ly / 2 + 0.6, 32], [16, 1.4, 8], i % 2 ? glass(0.85) : { ...DARK, spec: 0.6 }, { bevel: 0.2 });
    m.block([i * 32 + 16, ly / 2 + 1.2, h / 2], [3, 3, h], STEEL, { bevel: 0.4 });
  }
  m.block([-40, ly / 2 + 1, 13], [22, 1.6, 26], STEEL, { bevel: 0.4 });
  for (const x of [-70, 0, 70]) { m.rod([x, 0, h + 22], [x, 0, h + 33], 6, 6, GALV); m.rod([x, 0, h + 33], [x, 0, h + 35], 8, 5, GALV); }
}
sprite3("hangar", hangar, { density: 1.25, ground: 8 });
sprite3("hangar.side", (m) => m.in(turnZ(Math.PI / 2), (q) => {
  // Turned a quarter: its long wall and lit end swap sides.
  q.in(turnZ(Math.PI), hangar);
}), { density: 1, ground: 8 });

function container(m: Model, base: string): void {
  const skin = sheet(base), post = { ...STEEL, color: mul(hex(base), 0.7) };
  m.block([0, 0, 13], [66, 26, 24.6], skin, { bevel: 0.4 });
  for (const x of [-1, 1]) for (const y of [-1, 1]) m.block([x * 32.6, y * 12.6, 13], [2.6, 2.6, 26], post, { bevel: 0.4 });
  for (const z of [1.2, 25]) for (const y of [-1, 1]) m.block([0, y * 12.7, z], [66, 2, 2.2], post, { bevel: 0.4 });
  for (const z of [1.2, 25]) m.block([32.7, 0, z], [2, 26, 2.2], post, { bevel: 0.4 });
  for (const y of [-7, -2.4, 2.4, 7]) m.rod([33.6, y, 2], [33.6, y, 24], 0.5, 0.5, GALV, 0.1);
  m.block([33.4, 0, 13], [0.4, 0.8, 22], DARK, { bevel: 0.1 });
}
sprite3("box.red", (m) => container(m, "#a5452f"), { density: 1.75, ground: 6 });
sprite3("box.blue", (m) => container(m, "#3f6a86"), { density: 1.75, ground: 6 });
sprite3("box.side", (m) => m.in(turnZ(-Math.PI / 2), (q) => container(q, "#7d8050")), { density: 1.75, ground: 6 });
sprite3("box.stack", (m) => { container(m, "#6b7680"); m.in(times(move(3, 1, 26.4), turnZ(0.03)), (q) => container(q, "#b07a34")); }, { density: 1.75, ground: 6 });
sprite3("tank", (m) => {
  const skin = concrete("#aab2b6", 15);
  m.rod([0, 0, 0], [0, 0, 44], 24, 24, skin, 1); m.rod([0, 0, 44], [0, 0, 51], 24, 6, skin, 1);
  for (const z of [4, 24, 42]) m.rod([0, 0, z], [0, 0, z + 1.4], 24.6, 24.6, STEEL, 0.4);
  m.rod([0, 0, 28], [0, 0, 34], 24.3, 24.3, { ...HAZARD, tex: (x, y) => ((Math.atan2(y, x) * 5 + 40) % 1 < 0.5 ? YELLOW : INK) }, 0.2);
  for (const s of [-2, 2]) m.rod([17.4 + s, 17.4 - s, 0], [17.4 + s, 17.4 - s, 47], 0.5, 0.5, GALV, 0.1);
  for (let z = 3; z < 46; z += 3.4) m.rod([19.4, 15.4, z], [15.4, 19.4, z], 0.35, 0.35, GALV, 0.1);
}, { density: 1.5, ground: 8 });

// ----------------------------------------------------------------------------- pines

for (let v = 0; v < 3; v++) {
  sprite3(`tree.${v}`, (m) => {
    const top = 84 + v * 14, needle: Mat = { color: hex(["#3d5a4c", "#355246", "#466152"][v]), spec: 0.05, gloss: 8, grain: 0.7, tex: (x, y, z, c) => mul(c, 0.5 + grit(x * 0.9 + z * 0.5, y * 0.9 + z * 0.3) * 0.95) };
    m.rod([0, 0, 0], [0, 0, top * 0.8], 2.6, 0.8, wood("#5b4636", "z", v));
    const tiers = 10 + v;
    for (let i = 0; i < tiers; i++) {
      const t = i / (tiers - 1), z = 13 + t * (top - 16), r = (1 - t) ** 0.85 * 24 + 2.5, n = Math.max(4, Math.round(11 - t * 6));
      for (let j = 0; j < n; j++) {
        const a = (j / n) * Math.PI * 2 + i * 0.7 + noise.hash01(i, j, v) * 0.6, q = r * (0.74 + noise.hash01(j, i, v + 5) * 0.42);
        const tip: V3 = [Math.cos(a) * q, Math.sin(a) * q, z - q * 0.42], mid: V3 = [Math.cos(a) * q * 0.55, Math.sin(a) * q * 0.55, z - q * 0.1];
        m.limb([0, 0, z + 3], mid, 1.6, 3.4 * (1 - t * 0.45), needle).limb(mid, tip, 3.6 * (1 - t * 0.45), 0.5, needle);
        for (const s of [-1, 1]) m.limb(mid, [Math.cos(a + s * 0.36) * q * 0.86, Math.sin(a + s * 0.36) * q * 0.86, z - q * 0.34], 2.4 * (1 - t * 0.4), 0.4, needle);
      }
    }
    m.limb([0, 0, top - 8], [0, 0, top + 2], 2, 0.4, needle);
  }, { density: 1.25, ground: 16, reach: 7 });
}


// ----------------------------------------------------------------------------- reflections

/** Blocks turned upside down under the ground, for the water to show: soft and plain. */
const under: (m: Model) => void = (m) => { m.block([0, 0, -L2 / 2], [31, 31, L2], concrete("#8b939a", 4), { bevel: 0.6 }); m.block([0, 0, -L2 + 1.6], [32, 32, 3.4], concrete("#a2a9ae", 7), { bevel: 0.6 }); };
const mirror = { density: 1, shadow: false } as const;
sprite3("under.wall", under, mirror);
sprite3("under.brick", (m) => { m.block([0, 0, -L2 / 2], [30, 30, L2], { color: mul(BRICK, 0.9) }, { bevel: 0.6 }); m.block([0, 0, -L2 + 1.5], [32, 32, 3], concrete("#a5a7a4", 7), { bevel: 0.6 }); }, mirror);
sprite3("under.crate", (m) => m.block([0, 0, -L1 / 2], [29, 29, L1], wood("#98774b", "x", 2), { bevel: 0.6 }), mirror);

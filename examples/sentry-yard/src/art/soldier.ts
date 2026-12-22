// The operative, in two layers: legs that walk the way the body moves, and a torso with the
// weapon that turns with the aim. Sixteen views of each, plus a fall seen from four sides.

import { defineDirectionalAnimation, defineDirections, definePoints } from "@blackiron-studio/engine/art";
import { grit } from "./noise.ts";
import { type Mat, type Model, type V3, hex, mix, move, mul, onScreen, sprite3, step, times, turnX, turnY, turnZ } from "./kit.ts";

const weave: Mat["tex"] = (x, y, z, c) => {
  // Broken camouflage, large enough to read at play size.
  const p = grit(x * 1.1 + 9, z * 0.9 + y * 0.7), q = grit(y * 0.9 + 31, z * 1.2 - x * 0.6);
  const d = mix(c, mul(c, 0.66), step(0.5, 0.58, p));
  return mix(d, mul(c, 1.24), step(0.6, 0.66, q));
};
const CLOTH: Mat = { color: hex("#7d8b98"), spec: 0.03, gloss: 6, grain: 0.22, tex: weave };
const VEST: Mat = { color: hex("#a39a7c"), spec: 0.05, gloss: 8, grain: 0.24 };
const POUCH: Mat = { color: hex("#8b8268"), spec: 0.05, gloss: 8, grain: 0.24, wear: 0.15 };
const STRAP: Mat = { color: hex("#3c3f40"), spec: 0.08, gloss: 10 };
const PLATE: Mat = { color: hex("#59636c"), spec: 0.3, gloss: 26, wear: 0.4 };
const SHELL: Mat = { color: hex("#aeb0a0"), spec: 0.26, gloss: 24, wear: 0.3, tex: (x, y, _z, c) => (Math.abs(y) < 0.55 && x > -4 ? mul(c, 0.8) : c) };
const DARK: Mat = { color: hex("#2b3036"), spec: 0.2, gloss: 22 };
const BOOT: Mat = { color: hex("#3b3630"), spec: 0.22, gloss: 20 };
const STEEL: Mat = { color: hex("#3d444c"), spec: 0.5, gloss: 40, metal: 0.55, wear: 0.6 };
const GRIP: Mat = { color: hex("#5b5546"), spec: 0.14, gloss: 16, wear: 0.4 };
const SKIN: Mat = { color: hex("#b98a69"), spec: 0.1, gloss: 12 };
const VISOR: Mat = { color: hex("#8ff4ff"), glow: 1 };
const LAMP: Mat = { color: hex("#fff2cc"), glow: 1 };
const BAND: Mat = { color: hex("#ff9a35"), spec: 0.1, glow: 0.35 };

/** Bend a two-part limb between `a` and `b`, its joint pushed toward `pole`. */
function joint(a: V3, b: V3, la: number, lb: number, pole: V3): V3 {
  const d: V3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const L = Math.min(la + lb - 0.01, Math.hypot(...d) || 1e-6), n = Math.hypot(...d) || 1e-6;
  const u: V3 = [d[0] / n, d[1] / n, d[2] / n];
  const t = (la * la - lb * lb + L * L) / (2 * L), h = Math.sqrt(Math.max(0, la * la - t * t));
  const pu = pole[0] * u[0] + pole[1] * u[1] + pole[2] * u[2];
  const q: V3 = [pole[0] - u[0] * pu, pole[1] - u[1] * pu, pole[2] - u[2] * pu], ql = Math.hypot(...q) || 1;
  return [a[0] + u[0] * t + (q[0] / ql) * h, a[1] + u[1] * t + (q[1] / ql) * h, a[2] + u[2] * t + (q[2] / ql) * h];
}

const HIP = 19.4;

/** One leg from a hip to a foot; `toe` tips the foot. */
function leg(m: Model, side: number, foot: V3, toe: number, hipZ: number): void {
  const hip: V3 = [0, side * 3.3, hipZ], ankle: V3 = [foot[0] - 0.8, foot[1], foot[2] + 3.6];
  const knee = joint(hip, ankle, 8.6, 8.4, [1, side * 0.12, 0.1]);
  m.limb(hip, knee, 3.9, 3, CLOTH).limb(knee, ankle, 2.9, 2.2, CLOTH);
  m.in(move(knee[0] + 1.1, knee[1], knee[2] - 0.3), (q) => q.block([0.4, 0, 0], [2.6, 4, 4.6], PLATE, { bevel: 1, chamfer: 0.8, axis: "x" }));
  m.in(times(move(foot[0], foot[1], foot[2] + 1.6), turnY(toe)), (q) => {
    q.block([0.5, 0, -0.1], [7.6, 3.9, 3.1], BOOT, { bevel: 1, front: [0.8, 0.62] });
    q.block([0.4, 0, -1.4], [8, 4.1, 0.7], DARK, { bevel: 0.2 });
    q.rod([-1.4, 0, 0.6], [-1.2, 0, 4], 2.3, 2.35, BOOT, 0.6);
  });
  if (side < 0) m.in(move((hip[0] + knee[0]) / 2, side * 3.3 - 2.9, (hipZ + knee[2]) / 2 + 0.8), (q) => q.block([0, 0, 0], [3.4, 1.8, 5.4], STRAP, { bevel: 0.6 }));
  else m.in(move((hip[0] + knee[0]) / 2, side * 3.3 + 3, (hipZ + knee[2]) / 2 + 1), (q) => q.block([0, 0, 0], [4.2, 1.8, 4.6], POUCH, { bevel: 0.6 }));
}

/** Walk phase t in 0..1; null stands. */
function legs(m: Model, t: number | null): void {
  const hipZ = HIP + (t === null ? 0 : Math.abs(Math.sin(t * Math.PI * 2)) * 0.9 - 0.5);
  m.block([-0.2, 0, hipZ + 0.6], [7, 9.6, 6], CLOTH, { bevel: 2, chamfer: 2.2, front: [0.86, 1] });
  for (const side of [-1, 1]) {
    if (t === null) {
      leg(m, side, [side < 0 ? -2.6 : 2.6, side * 4.6, 0], 0, hipZ);
      continue;
    }
    const p = (t + (side > 0 ? 0.5 : 0)) % 1;
    // The foot slides back on the ground for just over half the cycle, then swings through.
    let x: number, z = 0, toe = 0;
    if (p < 0.54) {
      const q = p / 0.54;
      x = 7.4 - q * 15.4;
      toe = q > 0.75 ? (q - 0.75) * 2.4 : q < 0.12 ? -(0.12 - q) * 3 : 0;
      z = q > 0.75 ? (q - 0.75) * 5 : 0;
    } else {
      const q = (p - 0.54) / 0.46;
      x = -8 + (1 - Math.cos(q * Math.PI)) * 7.7;
      z = Math.sin(q * Math.PI) * 5.4 + (1 - q) * 1.2;
      toe = (1 - q) * 0.6 - q * 0.35;
    }
    leg(m, side, [x, side * 3.4, z], toe, hipZ);
  }
}

export type Pose = "idle" | "fire" | "load0" | "load1" | "load2" | "hurt";
type Gun = "rifle" | "shotgun";
const MUZZLE: Record<Gun, number> = { rifle: 23.5, shotgun: 21 };

function weapon(m: Model, gun: Gun, pose: Pose): void {
  if (gun === "rifle") {
    m.block([2.2, 0, 0], [9.6, 1.9, 3], STEEL, { bevel: 0.4 });
    m.block([-4.4, 0, -0.6], [5, 1.7, 2.6], GRIP, { bevel: 0.6, front: [1, 0.7] });
    m.block([10, 0, 0.1], [7.4, 2.1, 2.4], GRIP, { bevel: 0.5, chamfer: 0.5, axis: "x" });
    m.rod([13, 0, 0.3], [20, 0, 0.3], 0.62, 0.62, STEEL);
    m.rod([18.8, 0, 0.3], [MUZZLE.rifle, 0, 0.3], 1.15, 1.15, DARK, 0.3);
    m.in(times(move(4.6, 0, -1.2), turnY(-0.22)), (q) => { if (pose !== "load0" && pose !== "load1") q.block([0, 0, -2.4], [2.6, 1.4, 5.2], DARK, { bevel: 0.4 }); });
    m.rod([0.6, 0, 2.5], [6, 0, 2.5], 1.05, 1.25, DARK, 0.3);
    m.ball([6, 0, 2.5], [0.4, 0.9, 0.9], VISOR);
    m.block([12, 1.5, 0.8], [2.6, 1, 1.2], DARK, { bevel: 0.3 });
  } else {
    m.block([1.6, 0, 0], [8.6, 2.2, 3.2], STEEL, { bevel: 0.5 });
    m.block([-4.6, 0, -0.9], [6, 2, 2.8], { ...GRIP, color: hex("#7a5236") }, { bevel: 0.7, front: [1, 0.75] });
    m.rod([5, 0, 0.8], [MUZZLE.shotgun, 0, 0.8], 1.05, 1.05, STEEL);
    m.rod([5, 0, -0.9], [18, 0, -0.9], 0.95, 0.95, DARK);
    const pump = pose === "load1" ? -3.4 : pose === "load0" ? -1.6 : 0;
    m.block([12 + pump, 0, -0.8], [5.4, 2.7, 2.5], { ...GRIP, color: hex("#7a5236"), wear: 0.5 }, { bevel: 0.6, chamfer: 0.6, axis: "x" });
    for (let i = 0; i < 4; i++) m.rod([-0.6 + i * 1.5, 1.4, 0.4], [-0.6 + i * 1.5, 1.4, -1.2], 0.55, 0.55, { color: hex("#d4522f"), spec: 0.2 });
  }
}

/** Everything above the belt, facing +x, with the weapon up. */
function torso(m: Model, gun: Gun, pose: Pose): void {
  const kick = pose === "fire" ? (gun === "shotgun" ? 2.4 : 1.3) : 0;
  const hurt = pose === "hurt" ? 1 : 0;
  const loading = pose === "load0" || pose === "load1" || pose === "load2";
  const lean = 0.09 - kick * 0.035 - hurt * 0.28;
  m.in(times(move(0, 0, HIP + 1.5), times(turnY(lean), turnZ(hurt * 0.35))), (b) => {
    b.rod([0, 0, 0.4], [0, 0, 2.6], 5.2, 5.3, STRAP, 0.6);
    for (const [a, w] of [[0.9, 3], [1.9, 3], [-1.2, 3], [-2.2, 3.4], [2.9, 3.2]] as const) b.in(turnZ(a), (q) => q.block([5.2, 0, 1], [2.2, w, 3.4], POUCH, { bevel: 0.6 }));
    // Trunk, plate carrier, pouches.
    b.limb([0, 0, 4], [0, 0, 10.4], 5, 5.6, CLOTH);
    b.block([0.3, 0, 7.8], [8.6, 11.2, 9.6], VEST, { bevel: 1.4, chamfer: 1.8, top: [0.86, 0.84] });
    for (const y of [-3.2, 0, 3.2]) b.block([4.9, y, 5.6], [2, 2.7, 4.2], POUCH, { bevel: 0.6 });
    b.block([4.3, 0, 10.4], [1.4, 6.4, 2.2], STRAP, { bevel: 0.4 });
    b.block([4.7, -3.6, 10.6], [1.2, 1.6, 2.4], BAND, { bevel: 0.3 });
    // Backpack, bedroll, radio with its aerial.
    b.block([-6.1, 0.3, 8], [5, 9, 10], POUCH, { bevel: 1.3, chamfer: 1.2, top: [0.8, 0.86] });
    b.block([-8.8, 0.3, 6.4], [1.4, 6, 5], VEST, { bevel: 0.7 });
    b.limb([-6.4, -4.6, 14], [-6.4, 5, 14], 1.9, 1.9, { ...CLOTH, color: hex("#606b5c") });
    b.block([-6, -5.6, 9.4], [2.6, 1.8, 5], DARK, { bevel: 0.4 });
    b.rod([-6, -5.6, 11], [-7.6, -6, 22], 0.24, 0.16, DARK);
    b.block([-8.9, 0.3, 10.6], [0.6, 3.6, 1], BAND, { bevel: 0.2 });
    // Head: balaclava, helmet with rails and a night-vision mount, a lit visor.
    const nod = loading ? 0.34 : 0.05 + hurt * -0.4;
    b.limb([0.4, 0, 11.6], [0.8, 0, 14.4], 2.7, 2.6, DARK);
    b.in(times(move(0.8, 0, 16.2), turnY(nod)), (h) => {
      h.ball([0.4, 0, 0], [3.9, 3.5, 4.1], DARK);
      h.ball([2.6, 0, -0.9], [1.5, 2.4, 1.3], SKIN);
      h.block([3.5, 0, 0.3], [1.9, 5.8, 2], VISOR, { bevel: 0.6, chamfer: 0.5, axis: "y" });
      h.ball([-0.4, 0, 1.8], [4.7, 4.35, 4.1], SHELL);
      h.in(times(move(3.3, 0, 2.5), turnY(0.25)), (q) => q.block([0, 0, 0], [2.8, 6.2, 0.7], SHELL, { bevel: 0.3, front: [0.6, 1] }));
      h.block([-0.5, 0, 1], [8.2, 8.5, 0.9], STRAP, { bevel: 0.4, chamfer: 2.4 });
      h.block([4.4, 0, 3.4], [1.6, 2.4, 1.8], DARK, { bevel: 0.4 });
      h.block([-4.4, 0, 2.6], [1.4, 3.4, 2.6], POUCH, { bevel: 0.5 });
      for (const y of [-1, 1]) {
        h.ball([-0.4, y * 4.4, -0.4], [2, 1.1, 2.2], DARK);
        h.block([0.4, y * 4.4, 2.4], [4.4, 0.7, 0.9], STRAP, { bevel: 0.2 });
      }
      h.block([1.6, 4.9, 3], [2.6, 1, 1.2], DARK, { bevel: 0.3 });
      h.ball([3, 4.9, 3], [0.4, 0.55, 0.55], LAMP);
    });
    // The weapon, shouldered on the right; lowered and canted to load.
    const tilt = loading ? 0.42 : hurt * 0.3;
    const gunAt = times(move(3.6 - kick - (loading ? 1 : 0), -3.2 + (loading ? 1 : 0), 10.6 - (loading ? 2 : 0) - hurt * 2), times(turnZ((loading ? 0.3 : 0.14) - hurt * 0.2), times(turnY(tilt - lean - kick * 0.03), turnX(loading ? 0.45 : 0))));
    b.in(gunAt, (g) => {
      weapon(g, gun, pose);
      if (pose === "load1") g.in(times(move(4, 1.6, -7), turnY(-0.3)), (q) => q.block([0, 0, 0], [2.6, 1.4, 5.2], DARK, { bevel: 0.4 }));
    });
    // Arms reach whatever the hands hold.
    const hold = (x: number, y: number, z: number): V3 => [gunAt[0] * x + gunAt[1] * y + gunAt[2] * z + gunAt[3], gunAt[4] * x + gunAt[5] * y + gunAt[6] * z + gunAt[7], gunAt[8] * x + gunAt[9] * y + gunAt[10] * z + gunAt[11]];
    const right = hold(0.2, -0.3, -2);
    const left = pose === "load0" ? hold(3.4, 1.8, -5) : pose === "load1" ? hold(4, 2.6, -8) : pose === "load2" ? hold(4.6, 1.4, -4) : hold(gun === "rifle" ? 10.4 : 12, 0.8, -1.2);
    for (const [side, hand] of [[-1, right], [1, left]] as const) {
      const sh: V3 = [0, side * 6.8, 11];
      const el = joint(sh, hand, 6.9, 7, [-0.2, side * 0.75, -1]);
      b.limb(sh, el, 2.9, 2.35, CLOTH).limb(el, hand, 2.35, 1.8, CLOTH);
      b.ball(hand, [2.1, 1.9, 1.9], DARK);
      b.ball([el[0] - 0.3, el[1] + side * 0.5, el[2] - 0.2], [2.3, 2.2, 2.3], PLATE);
      b.in(times(move(sh[0], sh[1] + side * 0.7, sh[2] + 0.9), turnX(side * -0.45)), (q) => q.block([0, 0, 0], [6, 3.4, 5.2], PLATE, { bevel: 1.2, chamfer: 1.3, axis: "x" }));
      if (side > 0) b.in(times(move((sh[0] + el[0]) / 2, (sh[1] + el[1]) / 2 + 0.6, (sh[2] + el[2]) / 2 - 0.6), turnX(0)), (q) => q.ball([0, 0, 0], [2.9, 2.8, 1.1], BAND));
    }
  });
}

// ----------------------------------------------------------------------------- views

/** Views are named by eighths of a turn from +x: "0", "0.5", … "7.5". */
export const VIEWS = Array.from({ length: 16 }, (_, i) => String(i / 2));
const angle = (v: string) => (Number(v) * Math.PI) / 4;
const DENSITY = 2.5;

/** The muzzle in ground units ahead and its height, straight along the aim. */
function muzzleOf(v: string, gun: Gun): [number, number] {
  const a = angle(v), d = MUZZLE[gun] + 3.4, s = -1;
  return onScreen([Math.cos(a) * d - Math.sin(a) * s, Math.sin(a) * d + Math.cos(a) * s, HIP + 12.4]);
}

const shade = { ground: 7, density: DENSITY };
for (const v of VIEWS) {
  const face = turnZ(angle(v));
  sprite3(`leg.${v}`, (m) => m.in(face, (q) => legs(q, null)), shade);
  for (let i = 0; i < 8; i++) sprite3(`leg.${v}.w${i}`, (m) => m.in(face, (q) => legs(q, i / 8)), shade);
  const add = (name: string, gun: Gun, pose: Pose) => {
    sprite3(name, (m) => m.in(face, (q) => torso(q, gun, pose)), { density: DENSITY, reach: 4 });
    definePoints(name, { muzzle: muzzleOf(v, gun) });
  };
  add(`op.${v}`, "rifle", "idle");
  add(`op.${v}.a`, "rifle", "fire");
  add(`ops.${v}`, "shotgun", "idle");
  add(`ops.${v}.a`, "shotgun", "fire");
  if (Number(v) % 1 !== 0) continue;
  add(`op.${v}.hurt`, "rifle", "hurt");
  for (let i = 0; i < 3; i++) {
    add(`op.${v}.load${i}`, "rifle", `load${i}` as Pose);
    if (i < 2) add(`ops.${v}.load${i}`, "shotgun", `load${i}` as Pose);
  }
}
const views: Record<string, number> = {};
for (const v of VIEWS) {
  const [x, y] = onScreen([Math.cos(angle(v)), Math.sin(angle(v)), 0]);
  views[v] = Math.atan2(y, x);
}
defineDirections("op", { views, deadZone: 0.03 });
/** The nearest view painted for the poses that only have eight. */
const whole = (v: string) => String(Math.floor(Number(v)));
defineDirectionalAnimation("legs.idle", { directions: "op", frames: (v) => [`leg.${v}`] });
defineDirectionalAnimation("legs.walk", { directions: "op", frames: (v) => Array.from({ length: 8 }, (_, i) => `leg.${v}.w${i}`), fps: 13 });
defineDirectionalAnimation("legs.back", { directions: "op", frames: (v) => Array.from({ length: 8 }, (_, i) => `leg.${v}.w${7 - i}`), fps: 13 });
for (const [set, base] of [["op", "op"], ["ops", "ops"]] as const) {
  defineDirectionalAnimation(`${set}.idle`, { directions: "op", frames: (v) => [`${base}.${v}`] });
  defineDirectionalAnimation(`${set}.fire`, { directions: "op", frames: (v) => [`${base}.${v}.a`, `${base}.${v}`], fps: 22, loop: false });
  const load = set === "op" ? [0, 0, 1, 1, 2, 2] : [0, 1, 1, 0];
  defineDirectionalAnimation(`${set}.reload`, { directions: "op", frames: (v) => load.map((i) => `${base}.${whole(v)}.load${i}`), fps: set === "op" ? 4.6 : 4, loop: set !== "op" });
}
defineDirectionalAnimation("op.hurt", { directions: "op", frames: (v) => [`op.${whole(v)}.hurt`], hold: 0.12 });

// The fall: knees give, the body tips back and lies still. Four views.
const fallViews: Record<string, number> = {};
export const FALL = 6;
for (const k of [1, 3, 5, 7]) {
  fallViews[k] = views[k];
  for (let i = 0; i < FALL; i++) {
    const t = i / (FALL - 1), tip = step(0.1, 1, t) * 1.38, drop = step(0, 0.7, t);
    sprite3(`op.fall.${k}.${i}`, (m) => m.in(turnZ((k * Math.PI) / 4), (q) => {
      // The trunk turns back about the hips as they sink.
      const hz = HIP * (1 - 0.6 * drop);
      q.in(times(move(-3.4 * drop, 0, hz), times(turnY(-tip), move(0, 0, -HIP))), (b) => torso(b, "rifle", "hurt"));
      q.ball([-3.4 * drop, 0, hz + 1.2], [4.6, 5.6, 4], CLOTH);
      for (const s of [-1, 1]) {
        const foot: V3 = [2.6 + drop * (s > 0 ? 12 : 8), s * (4.4 + drop * 1.6), 0], hip: V3 = [-3.4 * drop, s * 3.3, hz], ankle: V3 = [foot[0] - 0.8, foot[1], 3.4];
        const knee = joint(hip, ankle, 8.6, 8.4, [0.5, s * 0.5, 1]);
        q.limb(hip, knee, 3.9, 3, CLOTH).limb(knee, ankle, 2.9, 2.2, CLOTH).ball(knee, 3.1, PLATE);
        q.in(times(move(foot[0], foot[1], 2.4), turnY(-0.9 * drop)), (b) => b.block([0.5, 0, 0], [7.6, 3.9, 3.4], BOOT, { bevel: 1, front: [0.8, 0.62] }));
      }
    }), { density: 2, ground: 6 });
  }
}
defineDirections("op.fall", { views: fallViews });
defineDirectionalAnimation("op.dead", { directions: "op.fall", frames: (v) => Array.from({ length: FALL }, (_, i) => `op.fall.${v}.${i}`), fps: 11, loop: false });

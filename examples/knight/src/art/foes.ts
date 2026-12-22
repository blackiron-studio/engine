// The Hollow: empty suits of armour that ghost fire holds together. Each kind is one posed model
// drawn per frame, plus its loose pieces turned to eight angles, for the way they rise and fall apart.

import { type M3Like, Model, type Surface, type V3, bones, rotZ } from "./model.ts";
import { type Material, defineRelief } from "./relief.ts";

export type FoeKind = "husk" | "lancer" | "warden";
export const INK = "#0d0916";

const STEEL: Material = { ramp: ["#120e1c", "#2a2740", "#434764", "#66708f", "#94a2be", "#cfdcec"], gloss: 0.3 };
const TRIM: Material = { ramp: ["#22131c", "#4d2c28", "#875430", "#c18a44", "#f0cd7c"], gloss: 0.25 };
const VOID: Material = { ramp: ["#08050f"], flat: true };
const EDGE: Material = { ramp: ["#23223a", "#4b5270", "#8391b0", "#c3d0e2", "#f2f8ff"], bias: 0.1 };
const LEATHER: Material = { ramp: ["#130d18", "#2a1c2a", "#46303a", "#6b4c4c"] };
const HORN: Material = { ramp: ["#1f1620", "#4d3b3c", "#8a725c", "#c9b088", "#efe0b8"] };

const cloth: Record<FoeKind, Material> = {
  husk: { ramp: ["#1c1230", "#3c2558", "#5f3d7c", "#8a5fa4"] },
  lancer: { ramp: ["#121c36", "#22406a", "#3a6890", "#68a0ba"] },
  warden: { ramp: ["#240a1a", "#5a142a", "#96263a", "#d0483f"] },
};
const glow: Record<FoeKind, Material> = {
  husk: { ramp: ["#8ff4ff"], flat: true },
  lancer: { ramp: ["#8ff4ff"], flat: true },
  warden: { ramp: ["#ff7a4a"], flat: true },
};
const S = 0, T = 1, C = 2, V = 3, G = 4, B = 5, L = 6, H = 7;
/** The warden's plate is black iron. */
const BLACK: Material = { ramp: ["#0c0914", "#1e1a2c", "#352f47", "#554d6c", "#82789a", "#c6bad2"], gloss: 0.34 };
const mats = (k: FoeKind): Material[] => [k === "warden" ? BLACK : STEEL, TRIM, cloth[k], VOID, glow[k], EDGE, LEATHER, HORN];

/** Size on screen, canvas and origin per kind. */
const FRAME: Record<FoeKind, { w: number; h: number; ox: number; oy: number; k: number }> = {
  husk: { w: 104, h: 100, ox: 46, oy: 86, k: 1.04 },
  lancer: { w: 132, h: 108, ox: 54, oy: 94, k: 1.04 },
  warden: { w: 176, h: 164, ox: 78, oy: 142, k: 1.62 },
};

interface Pose {
  /** Body lean forward, in radians. */
  lean?: number;
  /** How far the hips drop. */
  drop?: number;
  /** Hips forward. */
  push?: number;
  /** Thigh and shin angles: near (right) and far (left) leg. */
  near?: [number, number];
  far?: [number, number];
  /** Upper arm, forearm and how far out the elbow goes. */
  right?: [number, number, number];
  left?: [number, number, number];
  /** The weapon's angle: 0 points forward, positive up. */
  weapon?: number;
  /** Weapon swung toward the viewer. */
  swing?: number;
  head?: number;
  /** Cape trailing. */
  cape?: number;
  /** Cape flutter phase. */
  phase?: number;
}

const eyes = (m: Model, c: V3, kind: FoeKind, r: V3, tilt: number): void => {
  const y = c[1] + (kind === "warden" ? 0.5 : 0.8) + Math.sin(tilt) * r[0] * 0.8;
  for (const z of [-3.8, 3.8]) m.dot([c[0] + Math.cos(tilt) * r[0] * 0.86, y, c[2] + z], G, kind === "warden" ? 3 : 2);
};

function helm(m: Model, c: V3, kind: FoeKind, tilt: number, lit = true): void {
  const rot = rotZ(tilt);
  const slit = (hi: number, lo: number) => (x: number, y: number, z: number) => {
    if (x > 0.12 && y < hi && y > lo && Math.abs(z) < 0.86) return { mat: V };
    if (kind !== "lancer" && x > 0.2 && Math.abs(z) < 0.11) return { mat: T };
    if (y < -0.62) return { mat: T, tone: -0.05 };
    if (x > 0.35 && y < -0.2 && y > -0.55 && Math.abs(Math.abs(z) - 0.42) < 0.09) return { tone: -0.5 };
    return null;
  };
  const surf = (hi: number, lo: number): Surface => ({ mat: S, keep: (_x, y) => y > -0.84, paint: slit(hi, lo) });
  const off = (x: number, y: number, z = 0): V3 => [c[0] + Math.cos(tilt) * x - Math.sin(tilt) * y, c[1] + Math.sin(tilt) * x + Math.cos(tilt) * y, c[2] + z];
  if (kind === "husk") {
    m.ball(c, [11.8, 12.6, 11.4], surf(0.2, -0.04), rot);
    m.ball(off(-1.5, 10.5), [10, 6, 1.6], { mat: T }, rot);
  } else if (kind === "lancer") {
    m.ball(c, [11.2, 11, 10.4], surf(0.14, -0.1), rot);
    m.limb(off(3, -3), off(14, -5), 6.4, 1.2, { mat: S, tone: 0.04 });
    m.ball(off(0, 1.6), [12.4, 2, 11.6], { mat: S, tone: 0.05 }, rot);
    // Plume.
    m.join(() => {
      for (let i = 0; i < 6; i++) m.ball(off(-3 - i * 2.8, 11 + Math.sin(i * 0.7) * 3.4 - i * 0.9), [3.6 - i * 0.28, 3.2 - i * 0.3, 2.2], { mat: C, tone: 0.16 - i * 0.03 });
    });
  } else {
    m.ball(c, [10.8, 11.4, 11], surf(0.2, -0.05), rot);
    // Crown.
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2;
      const px = Math.cos(a) * 8.4;
      const pz = Math.sin(a) * 8.4;
      m.blade(off(px, 6.2, pz), off(px * 1.15, 13.2, pz * 1.15), 3.4, { mat: T, tone: 0.05, point: 0.85 });
    }
    m.ball(off(0, 5.6), [9.8, 2.2, 10], { mat: T }, rot);
    // Horns.
    for (const z of [-1, 1]) {
      m.limb(off(-1, 3, z * 9), off(-2, 7, z * 15), 2.8, 2.3, { mat: H });
      m.limb(off(-2, 7, z * 15), off(1, 14, z * 17), 2.3, 1.5, { mat: H, tone: 0.06 });
      m.limb(off(1, 14, z * 17), off(4, 19, z * 15.5), 1.5, 0.6, { mat: H, tone: 0.14 });
    }
  }
  if (lit) eyes(m, c, kind, kind === "lancer" ? [11.4, 10, 9] : [11.6, 11, 10], tilt);
}

function chest(m: Model, c: V3, kind: FoeKind, lean: number): void {
  const wide = kind === "warden" ? 1.14 : kind === "lancer" ? 0.9 : 1;
  m.ball(
    c,
    [8.4 * wide, 9.6, 8.8 * wide],
    {
      mat: S,
      paint: (x, y, z) => {
        // A dark sun: the knight's own mark, eclipsed.
        const d = Math.hypot(z * 1.0, (y - 0.12) * 1.1);
        if (x > 0.3 && d < 0.27) return { mat: V };
        if (x > 0.25 && d < 0.4) return { mat: T };
        if (y < -0.52) return { mat: T, tone: -0.04 };
        if (x > 0 && Math.abs(z) < 0.07 && y > 0.4) return { tone: 0.14 };
        // Lames: a dark seam with a lit lip under it.
        const lame = (y + 1) * 5.2 - Math.abs(z) * 0.7;
        const seam = lame - Math.floor(lame);
        if (y < 0.42) return seam < 0.24 ? { tone: -0.24 } : seam > 0.78 ? { tone: 0.1 } : null;
        return null;
      },
    },
    rotZ(-lean),
  );
}

const pauldron = (m: Model, c: V3, kind: FoeKind, far: boolean): void => {
  const k = kind === "warden" ? 1.25 : kind === "lancer" ? 0.92 : 1.12;
  m.ball(c, [5.6 * k, 5.2 * k, 4.8 * k], { mat: S, tone: far ? -0.16 : 0.04, paint: (_x, y) => (y < -0.45 ? { mat: T } : y < -0.3 || Math.abs(y - 0.12) < 0.08 ? { tone: -0.3 } : y > 0.12 && y < 0.34 ? { tone: 0.08 } : null) });
  if (kind === "warden") m.limb([c[0], c[1] + 5, c[2]], [c[0] - 1, c[1] + 10, c[2] + (far ? -2.5 : 2.5)], 2, 0.5, { mat: H });
};

const boot = (m: Model, ankle: V3, far: boolean): void => {
  const tone = far ? -0.18 : 0;
  m.ball([ankle[0] + 1.8, ankle[1] - 1, ankle[2]], [5, 3, 3.4], { mat: S, tone, keep: (_x, y) => y > -0.7 });
};

function weapon(m: Model, kind: FoeKind, hand: V3, angle: number, swing: number): void {
  const d: V3 = [Math.cos(angle) * Math.cos(swing), Math.sin(angle), Math.sin(swing) * Math.cos(angle)];
  const along = (t: number): V3 => [hand[0] + d[0] * t, hand[1] + d[1] * t, hand[2] + d[2] * t];
  if (kind === "lancer") {
    m.blade(along(-24), along(34), 2.6, { mat: L, tone: 0.28, point: 0.01 });
    m.limb(along(32), along(35), 2.2, 2.2, { mat: T });
    m.blade(along(35), along(50), 6, { mat: B, tone: 0.06, point: 0.75 });
    m.limb(along(-24), along(-23), 1.8, 1.8, { mat: T });
    return;
  }
  const big = kind === "warden";
  const len = big ? 46 : 34;
  const n: V3 = [-d[1], d[0], 0];
  const g = big ? 6.5 : 4.6;
  m.blade(along(3), along(len), big ? 8 : 6, { mat: B, point: big ? 0.16 : 0.24 });
  if (big) m.blade(along(6), along(len * 0.7), 1.6, { mat: G, tone: 0.2, point: 0.5 });
  const mid = along(2.4);
  m.limb([mid[0] + n[0] * g, mid[1] + n[1] * g, mid[2]], [mid[0] - n[0] * g, mid[1] - n[1] * g, mid[2]], 1.4, 1.4, { mat: T });
  m.limb(along(-5), along(1), 1.2, 1.2, { mat: L });
  m.limb(along(-6), along(-5.6), 1.9, 1.9, { mat: T });
}

function figure(kind: FoeKind, p: Pose, roll = 0): Model {
  const f = FRAME[kind];
  const m = new Model(f.w, f.h, f.ox, f.oy, f.k, 0.86, 0.17, roll);
  const slim = kind === "lancer" ? 0.88 : 1;
  const drop = p.drop ?? 0;
  const push = p.push ?? 0;
  const lean = p.lean ?? 0;
  const hip: V3 = [push, 18 - drop, 0];
  const up = (d: number, z = 0): V3 => [hip[0] + Math.sin(lean) * d, hip[1] + Math.cos(lean) * d, z];

  // Cape, behind everything.
  const trail = p.cape ?? 0.25;
  const ph = p.phase ?? 0;
  const long = 24;
  m.join(() => {
    for (let i = 0; i < long; i++) {
      const t = i / (long - 1);
      const base = up(17, 0);
      const wave = Math.sin(ph - t * 3.2) * t * 1.6;
      const c: V3 = [base[0] - 5.5 - Math.sin(trail) * t * 26 + wave, base[1] - Math.cos(trail) * t * 27, 0];
      m.ball(c, [3, 4.6, (8.6 + t * 4.2) * slim], {
        mat: C,
        tone: 0.02 - t * 0.06,
        keep: (_x, y, z) => t < 0.8 || y > -0.2 + Math.sin(z * 9 + 1) * 0.7,
        paint: (_x, _y, z) => ({ tone: Math.sin(z * 7 + ph * 0.5) * 0.2 }),
      });
    }
  });

  // Legs.
  const legs: [[number, number], number, boolean][] = [
    [p.far ?? [0.1, -0.1], -4.6 * slim, true],
    [p.near ?? [0.05, -0.12], 4.6 * slim, false],
  ];
  for (const [[a, b], z, far] of legs) {
    const [knee, ankle] = bones([hip[0], hip[1] - 1, z], a, 7.4, b, 7.6);
    const tone = far ? -0.2 : 0;
    m.limb([hip[0], hip[1], z], knee, 3.9, 3.2, { mat: L, tone });
    m.limb(knee, ankle, 3.3, 2.8, { mat: S, tone });
    m.ball([knee[0] + 1, knee[1], knee[2]], [3.6, 3.4, 3.4], { mat: T, tone });
    boot(m, [ankle[0], Math.max(2.6, ankle[1]), ankle[2]], far);
  }
  // Skirt of plates over cloth.
  m.ball([hip[0], hip[1] + 2, 0], [8.4 * slim, 7.4, 8.4 * slim], { mat: C, keep: (_x, y) => y < 0.4 && y > -0.86, paint: (x, _y, z) => ({ tone: Math.sin(Math.atan2(z, x) * 9) * 0.16 }) });
  m.ball(up(3), [8.6 * slim, 3.6, 8.8 * slim], { mat: L, paint: (x, _y, z) => (x > 0.75 && Math.abs(z) < 0.3 ? { mat: T, tone: 0.1 } : null) });
  chest(m, up(12.5), kind, lean);
  m.ball(up(21), [5, 2.6, 5], { mat: V });

  const sh = (kind === "warden" ? 12.5 : 11) * slim;
  const side = (arm: [number, number, number], z: number, far: boolean): V3 => {
    const s = up(18, z);
    const [elbow, hand] = bones(s, arm[0], 7.6, arm[1], 7.4, arm[2] * (far ? -1 : 1));
    const tone = far ? -0.18 : 0;
    m.limb(s, elbow, 3, 2.8, { mat: L, tone });
    m.limb(elbow, hand, 3.2, 2.8, { mat: S, tone });
    m.ball(elbow, [3.2, 3.2, 3.2], { mat: T, tone });
    m.ball(hand, [3.4, 3.2, 3.2], { mat: S, tone: tone + 0.06 });
    pauldron(m, [s[0], s[1] + 1.4, s[2] + (far ? -1 : 1)], kind, far);
    return hand;
  };
  side(p.left ?? [0.35, 1.1, 1], -sh, true);
  const hand = side(p.right ?? [0.2, 0.9, 1.4], sh, false);
  weapon(m, kind, hand, p.weapon ?? 0.35, p.swing ?? 0);
  helm(m, up(31.5), kind, (p.head ?? 0) - lean * 0.6);
  return m;
}

const TAU = Math.PI * 2;
/** Every pose of a kind, by clip. */
function clips(kind: FoeKind): Record<string, Pose[]> {
  const spear = kind === "lancer";
  const big = kind === "warden";
  const rest: Pose = spear ? { right: [-0.25, 1.15, 1.6], left: [0.6, 1.5, 0.4], weapon: 0.42, lean: 0.06 } : big ? { right: [0.15, 0.75, 2], left: [0.5, 1.2, 1], weapon: -0.42, lean: 0.1, near: [0.24, -0.1], far: [-0.2, -0.36] } : { right: [0.15, 0.95, 1.6], left: [0.45, 1.35, 1], weapon: 0.62, lean: 0.06 };
  const idle: Pose[] = [];
  for (let i = 0; i < 4; i++) {
    const s = Math.sin((i / 4) * TAU);
    idle.push({ ...rest, drop: 0.9 + s * 0.9, head: s * 0.03, weapon: (rest.weapon ?? 0) + s * 0.05, cape: 0.22 + s * 0.05, phase: (i / 4) * TAU });
  }
  const walk: Pose[] = [];
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TAU;
    const s = Math.sin(a);
    const swingLeg = (q: number): [number, number] => {
      const f = Math.sin(q) * 0.62;
      const lift = Math.max(0, Math.cos(q)) * 0.75;
      return [f + lift * 0.45, f - lift - 0.06];
    };
    walk.push({ ...rest, lean: 0.16, near: swingLeg(a), far: swingLeg(a + Math.PI), drop: 0.6 + Math.abs(s) * 1.6, weapon: (rest.weapon ?? 0) + Math.cos(a * 2) * 0.05, left: [(rest.left as number[])[0] + s * 0.3, (rest.left as number[])[1] + s * 0.2, 1], cape: 0.62 + Math.cos(a * 2) * 0.07, phase: a * 2 });
  }
  const braced: Pose = { near: [0.55, -0.2], far: [-0.5, -0.75] };
  const wind: Pose[] = spear
    ? [
        { ...rest, lean: 0.02, right: [-0.7, 0.7, 1.6], weapon: 0.12, push: -1, ...braced },
        { ...rest, lean: -0.06, right: [-1.2, 0.35, 1.6], left: [0.9, 1.5, 0.4], weapon: 0.03, push: -3.5, drop: 2.2, ...braced, cape: 0.15 },
        { ...rest, lean: -0.09, right: [-1.35, 0.25, 1.6], left: [1, 1.5, 0.4], weapon: 0.02, push: -4.5, drop: 2.8, ...braced, cape: 0.1 },
      ]
    : [
        { ...rest, lean: 0, right: [1.2, 2.3, 1.2], weapon: 1.9, push: -1, ...braced },
        { ...rest, lean: -0.14, right: [2.5, 3.0, 0.8], left: [0.8, 1.6, 1], weapon: 2.55, push: -2.5, drop: 1.5, ...braced, cape: 0.12 },
        { ...rest, lean: -0.2, right: [2.7, 3.2, 0.8], left: [0.9, 1.7, 1], weapon: 2.75, push: -3, drop: 2, ...braced, cape: 0.08 },
      ];
  const lunge: Pose = { near: [0.95, 0.1], far: [-0.85, -1.1], drop: 4 };
  const strike: Pose[] = spear
    ? [
        { ...rest, lean: 0.35, right: [0.9, 1.5, 1.2], left: [-0.3, 0.4, 1], weapon: -0.01, push: 5, ...lunge, cape: 0.95, phase: 1 },
        { ...rest, lean: 0.42, right: [1.45, 1.55, 1.2], left: [-0.5, 0.2, 1], weapon: -0.03, push: 7, ...lunge, cape: 1.1, phase: 2 },
      ]
    : [
        { ...rest, lean: 0.3, right: [1.7, 1.7, 1.2], left: [-0.2, 0.5, 1], weapon: 0.5, swing: 0.3, push: 3, ...lunge, cape: 0.9, phase: 1 },
        { ...rest, lean: 0.44, right: [0.9, 0.85, 1.2], left: [-0.5, 0.2, 1], weapon: big ? -0.3 : -0.42, swing: 0.35, push: 5, ...lunge, cape: 1.05, phase: 2 },
      ];
  const recover: Pose[] = [
    { ...rest, lean: 0.3, right: spear ? [0.5, 1.2, 1.2] : [0.45, 0.6, 1.2], weapon: spear ? 0.08 : -0.42, push: 2, near: [0.6, -0.1], far: [-0.5, -0.8], drop: 2.4, cape: 0.5, phase: 3 },
  ];
  const slack: Pose = { near: [0.55, -0.55], far: [-0.05, -0.6] };
  const stagger: Pose[] = [0, 1].map((i) => ({ ...rest, lean: -0.32 + i * 0.12, right: [-0.55 - i * 0.15, 0.1, 3], left: [-0.75, -0.2, 3], weapon: -0.72 - i * 0.1, head: -0.32 + i * 0.5, push: -3, drop: 3 + i, ...slack, cape: -0.05, phase: i * 2 }) as Pose);
  const hurt: Pose[] = [{ ...rest, lean: -0.42, right: [0.7, 1.5, 3], left: [1, 1.7, 3], weapon: 1.2, head: -0.36, push: -3, drop: 1.5, near: [0.6, 0.1], far: [-0.1, -0.5], cape: -0.15 }];
  const out: Record<string, Pose[]> = { idle, walk, wind, strike, recover, stagger, hurt };
  if (big) {
    out.slam = [
      { ...rest, lean: -0.1, right: [2.7, 3.1, 0], left: [2.6, 3.0, -4], weapon: 1.95, push: -2, ...braced, cape: 0.1 },
      { ...rest, lean: -0.26, right: [2.95, 3.35, 0], left: [2.9, 3.2, -4], weapon: 2.3, push: -3, drop: -1, ...braced, cape: 0.02 },
    ];
    out.slammed = [{ ...rest, lean: 0.62, right: [0.95, 0.6, 0], left: [0.9, 0.6, -5], weapon: -0.24, push: 5, ...lunge, drop: 6, cape: 1.2, phase: 2 }];
  }
  return out;
}

/** Clip lengths, shared with the actors that play them. */
export const FOE_CLIPS: Record<string, number> = { idle: 4, walk: 6, wind: 3, strike: 2, recover: 1, stagger: 2, hurt: 1, slam: 2, slammed: 1 };

/** The loose pieces of a suit and where each sits when it stands, in art pixels from the feet. */
export const PIECES: Record<FoeKind, { name: string; x: number; y: number }[]> = {
  husk: [],
  lancer: [],
  warden: [],
};
const PIECE_SIZE: Record<string, number> = { helm: 46, chest: 34, plate: 24, boot: 20, arm: 24, weapon: 72 };
export const ANGLES = 8;

const mount = (m: Model, name: string, kind: FoeKind): void => {
  if (name === "helm") helm(m, [0, 0, 0], kind, 0, false);
  else if (name === "chest") chest(m, [0, 0, 0], kind, 0);
  else if (name === "plate") pauldron(m, [0, 0, 0], kind, false);
  else if (name === "boot") {
    m.limb([0, 5, 0], [0, 0, 0], 3.2, 2.8, { mat: S });
    boot(m, [0, -1, 0], false);
  } else if (name === "arm") {
    m.limb([-4, 0, 0], [3, 0, 0], 3.1, 2.7, { mat: S });
    m.ball([4.5, 0, 0], [3.3, 3, 3], { mat: S, tone: 0.06 });
    m.ball([-4, 0, 0], [3.2, 3.2, 3.2], { mat: T });
  } else weapon(m, kind, [kind === "lancer" ? -13 : -13, 0, 0], 0, 0);
};

for (const kind of ["husk", "lancer", "warden"] as const) {
  const f = FRAME[kind];
  for (const [clip, poses] of Object.entries(clips(kind)))
    poses.forEach((p, i) => defineRelief(`${kind}.${clip}.${i}`, f.w, f.h, [f.ox / f.w, f.oy / f.h], () => figure(kind, p).bake(mats(kind), INK)));
  const place: [string, number, number][] = [["boot", -3, 5], ["boot", 5, 4], ["arm", 12, 26], ["arm", -8, 28], ["plate", -8, 37], ["plate", 6, 36], ["chest", 0, 30], ["weapon", 26, 32], ["helm", 1, 48]];
  for (const [name, x, y] of place) PIECES[kind].push({ name, x: x * f.k, y: y * f.k });
  for (const name of Object.keys(PIECE_SIZE)) {
    const big = Math.ceil(PIECE_SIZE[name] * (kind === "warden" ? 1.5 : 1));
    for (let a = 0; a < ANGLES; a++) {
      defineRelief(`${kind}.piece.${name}.${a}`, big, big, [0.5, 0.5], () => {
        const m = new Model(big, big, big / 2, big / 2, f.k, 0.86, 0.17, (a / ANGLES) * TAU);
        mount(m, name, kind);
        return m.bake(mats(kind), INK);
      });
    }
  }
}

// The practice dummy: straw on a post under a dented helm, at five angles.
const STRAW: Material = { ramp: ["#2a1822", "#5a3a28", "#8f6632", "#c69a48", "#ecce7e"] };
const WOOD: Material = { ramp: ["#170f18", "#33212a", "#573a34", "#80583e"] };
const PAINT: Material = { ramp: ["#4a1420", "#8a2430", "#c8443c"] };
for (let i = 0; i < 5; i++) {
  defineRelief(`dummy.${i}`, 64, 84, [0.5, 78 / 84], () => {
    const m = new Model(64, 84, 32, 78, 1, 0.55, 0.2, (i - 2) * -0.13);
    m.limb([0, 0, 0], [0, 40, 0], 2.6, 2.4, { mat: 1 });
    m.limb([-7, 1, 0], [7, 1, 0], 2, 2, { mat: 1 });
    m.limb([0, 1, -7], [0, 1, 7], 2, 2, { mat: 1 });
    m.limb([0, 34, -17], [0, 34, 17], 2.4, 2.4, { mat: 1 });
    m.limb([0, 34, -14], [0, 34, 14], 4.4, 4.4, { mat: 0, paint: (t) => ({ tone: Math.sin(t * 24) * 0.14 }) });
    m.ball([0, 27, 0], [9, 13, 9], { mat: 0, paint: (x, y, z) => {
      const d = Math.hypot(z, y + 0.05);
      if (x > 0 && (d < 0.17 || (d > 0.34 && d < 0.5))) return { mat: 2 };
      if (Math.abs(y - 0.62) < 0.07 || Math.abs(y + 0.66) < 0.07) return { mat: 1 };
      return { tone: Math.sin(y * 20 + z * 7) * 0.12 };
    } });
    m.ball([0, 47, 0], [8.4, 9, 8.4], { mat: 3, keep: (_x, y) => y > -0.75, paint: (x, y, z) => (x > 0.1 && Math.abs(y + 0.02) < 0.1 && Math.abs(z) < 0.8 ? { mat: 4 } : y < -0.55 ? { mat: 5 } : null) });
    return m.bake([STRAW, WOOD, PAINT, STEEL, VOID, TRIM], INK);
  });
}
export type { M3Like };

// The relay station's architecture: storm glass and steel round a wet deck, the reactor, the relay
// consoles, cover, galleries and overhead gantries, and the rigs out at sea. It only dresses the
// solids in level.ts: anything a player can reach stays inside a collider, flush with the deck or
// out of reach. Everything static is gathered by area and finish, so each area draws in a few calls.

import { type Finish, Kit, type Model, type V2, type V3 } from "./sculpt.ts";
import { AMBER, CYAN, RED } from "./guns.ts";
import { SOLIDS } from "./level.ts";

/** The colour of the cool lamps. */
export const COOL = 0xcfe8ff;
const PI = Math.PI;

/** Texture repeats per metre for the station's finishes. */
const SCALES: Partial<Record<Finish, number>> = { hazard: 1, grate: 1, concrete: 0.28, bare: 0.7, rubber: 2, cable: 3, girder: 0.6, black: 1 };

/** Kits by area: the middle of the deck, its two sides, and the world beyond the glass. */
export class Yard {
  readonly areas = new Map<string, Kit>();
  constructor() {
    // Drawn in this order: what is most often in front goes first.
    this.at(0, 0);
    this.at(-20, 0);
    this.at(20, 0);
    this.at(60, 0);
  }
  at(x: number, z: number): Kit {
    const far = Math.abs(x) > 27 || z < -34 || z > 28,
      key = far ? "far" : x < -11 ? "west" : x > 11 ? "east" : "middle";
    let k = this.areas.get(key);
    if (!k) this.areas.set(key, (k = new Kit(0.5, 1.2, SCALES, far ? 1 : 0.026)));
    return k;
  }
}

/** A lamp that throws a shadowed pool of light: where it hangs and where it points. */
export interface WorkLamp {
  at: V3;
  aim: V3;
  color: number;
  power: number;
  range: number;
  inner: number;
  outer: number;
}
export const LAMPS: readonly WorkLamp[] = [
  // Two floods on arms from the runway beams rake the approach, so cover shows a lit face to the player.
  // They hang close: every pixel inside a lamp's range pays for it, in its cone or not.
  { at: [-9.6, 6.1, 17.0], aim: [-7.2, 0.6, 11.3], color: 0xffc078, power: 1250, range: 11, inner: 40, outer: 84 },
  { at: [9.6, 6.1, 17.0], aim: [7.2, 0.6, 11.3], color: COOL, power: 800, range: 11, inner: 40, outer: 84 },
  { at: [-8.2, 7.05, 2.9], aim: [-7.4, 0, 4.8], color: 0xffb868, power: 660, range: 12, inner: 34, outer: 78 },
  { at: [8.2, 7.05, 2.9], aim: [7.6, 0, 4.4], color: COOL, power: 580, range: 12, inner: 34, outer: 78 },
  { at: [0, 7.05, -17.2], aim: [0, 0, -21.6], color: 0xffcb8c, power: 1050, range: 13, inner: 38, outer: 82 },
  { at: [-17.6, 7.7, -9.2], aim: [-17.8, 2.2, -11.6], color: 0xffb262, power: 250, range: 9.5, inner: 40, outer: 96 },
  { at: [17.6, 7.7, -9.2], aim: [17.8, 2.2, -11.6], color: COOL, power: 250, range: 9.5, inner: 40, outer: 96 },
];

const rng = (seed: number) => () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;

// ------------------------------------------------------------------ parts

const hex = (k: Kit, at: V3, rot: V3 = [0, 0, 0], r = 0.03) => k.part("bare").lathe([[0, r * 0.75], [r * 0.7, r * 0.75], [r, r * 0.45], [r, 0], [0, 0]], { axis: "y", segments: 6, at, rot });
/** A pipe with a collar at every joint. */
function pipe(k: Kit, finish: Finish, pts: V3[], r: number, collars = true): void {
  k.part(finish).tube(pts, r, 9);
  if (collars)
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i],
        b = pts[i + 1],
        l = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]),
        n = Math.max(1, Math.round(l / 3.5));
      for (let j = 0; j <= n; j++) {
        const at = (t: number): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t],
          t = Math.min(1 - 0.06 / l, Math.max(0.0, j / n));
        k.part("bare").tube([at(t), at(t + 0.06 / l)], r * 1.35, 9);
      }
    }
}
const sag = (a: V3, b: V3, drop: number, n = 12): V3[] =>
  Array.from({ length: n + 1 }, (_, i) => {
    const t = i / n;
    return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - drop * 4 * t * (1 - t), a[2] + (b[2] - a[2]) * t];
  });
/** A louvred vent facing `ry`, `w` x `h`. */
function vent(k: Kit, at: V3, w: number, h: number, ry: number): void {
  const c = Math.cos(ry),
    s = Math.sin(ry),
    p = (u: number, y: number, o: number): V3 => [at[0] + u * c + o * s, at[1] + y, at[2] - u * s + o * c],
    rot: V3 = [0, ry, 0];
  k.part("black").box(w, h, 0.03, { at: p(0, 0, 0.0), rot, bevel: 0.004 });
  for (const d of [-1, 1]) {
    k.part("girder").box(w + 0.08, 0.05, 0.07, { at: p(0, d * (h / 2 + 0.01), 0.01), rot, bevel: 0.01 });
    k.part("girder").box(0.05, h + 0.06, 0.07, { at: p(d * (w / 2 + 0.01), 0, 0.01), rot, bevel: 0.01 });
  }
  const n = Math.max(2, Math.round(h / 0.085));
  // Slats: turn about the vent's own width, then face the wall.
  for (let i = 0; i < n; i++) k.part("girder").slab(w, 0.012, 0.075, p(0, -h / 2 + ((i + 0.5) * h) / n, 0.02), [s, -0.75, c], [0, 1, 0], 0);
}
/** An electrical cabinet on a wall facing `ry`, with a door, hinges, a handle and status lights. */
function cabinet(k: Kit, at: V3, w: number, h: number, ry: number, light: number, finish: Finish = "sheet"): void {
  const c = Math.cos(ry),
    s = Math.sin(ry),
    p = (u: number, y: number, o: number): V3 => [at[0] + u * c + o * s, at[1] + y, at[2] - u * s + o * c],
    rot: V3 = [0, ry, 0];
  k.part(finish).box(w, h, 0.26, { at: p(0, 0, 0.13), rot, bevel: 0.02 });
  k.part(finish).box(w - 0.09, h - 0.09, 0.03, { at: p(0, 0, 0.27), rot, bevel: 0.01 });
  k.part("bare").box(0.03, 0.2, 0.05, { at: p(w * 0.34, -0.02, 0.3), rot, bevel: 0.008 });
  for (const y of [-0.32, 0.32]) k.part("bare").box(0.05, 0.1, 0.05, { at: p(-w / 2 + 0.03, h * y, 0.27), rot, bevel: 0.008 });
  k.part("black").box(w * 0.42, 0.14, 0.012, { at: p(-w * 0.08, h * 0.28, 0.288), rot, bevel: 0.002 });
  for (let i = 0; i < 3; i++) k.glow(i ? light : CYAN).box(0.028, 0.028, 0.01, { at: p(-w * 0.2 + i * w * 0.12, h * 0.28, 0.296), rot, bevel: 0 });
}
/** A steel column of H section with a base plate, gussets and a painted foot. */
function column(k: Kit, x: number, z: number, h: number): void {
  const g = k.part("girder");
  for (const d of [-1, 1]) g.box(0.66, h, 0.07, { at: [x, h / 2, z + d * 0.33], bevel: 0.012 });
  g.box(0.09, h, 0.6, { at: [x, h / 2, z], bevel: 0.006 });
  k.part("hazard").box(0.69, 0.85, 0.76, { at: [x, 0.52, z], bevel: 0.02 });
  k.part("concrete").box(0.7, 0.12, 0.8, { at: [x, 0.06, z], bevel: 0.02 });
  for (const dx of [-1, 1]) for (const dz of [-1, 1]) hex(k, [x + dx * 0.28, 0.12, z + dz * 0.34]);
  for (const y of [2.2, 4.4, 6.5]) for (const d of [-1, 1]) g.box(0.26, 0.05, 0.56, { at: [x + d * 0.17, y, z], bevel: 0.008 });
  for (const y of [2.32, 6.62]) for (const dz of [-1, 1]) for (const dx of [-1, 0, 1]) hex(k, [x + dx * 0.2, y, z + dz * 0.368], [dz * PI / 2, 0, 0], 0.024);
}
/** A lattice girder from a to b (along x or z), `h` tall. */
function truss(k: Kit, finish: Finish, a: V3, b: V3, h: number, w: number, bays: number): void {
  const s = k.part(finish),
    alongX = Math.abs(b[0] - a[0]) > Math.abs(b[2] - a[2]),
    len = alongX ? b[0] - a[0] : b[2] - a[2],
    mid: V3 = [(a[0] + b[0]) / 2, a[1], (a[2] + b[2]) / 2],
    side = (o: number): V3 => (alongX ? [mid[0], mid[1], mid[2] + o] : [mid[0] + o, mid[1], mid[2]]);
  for (const o of [-w / 2, w / 2])
    for (const y of [0, h]) {
      const c = side(o);
      s.box(alongX ? Math.abs(len) : 0.12, 0.14, alongX ? 0.12 : Math.abs(len), { at: [c[0], c[1] + y, c[2]], bevel: 0.015 });
    }
  for (let i = 0; i < bays; i++) {
    const p = (t: number, y: number, o: number): V3 => (alongX ? [a[0] + len * t, a[1] + y, a[2] + o] : [a[0] + o, a[1] + y, a[2] + len * t]);
    for (const o of [-w / 2, w / 2]) s.tube([p(i / bays, i % 2 ? h : 0, o), p((i + 1) / bays, i % 2 ? 0 : h, o)], 0.045, 5);
    if (i % 2 === 0) for (const y of [0, h]) s.tube([p(i / bays, y, -w / 2), p(i / bays, y, w / 2)], 0.035, 5);
  }
}
/** Guard rail along z at x, from z0 to z1, standing on y. */
function railing(k: Kit, x: number, y: number, z0: number, z1: number): void {
  const n = Math.round(Math.abs(z1 - z0) / 1.5),
    step = (z1 - z0) / n;
  for (let i = 0; i <= n; i++) {
    const z = z0 + i * step;
    k.part("yellow").box(0.055, 1.05, 0.055, { at: [x, y + 0.525, z], bevel: 0.008 });
    k.part("bare").box(0.13, 0.025, 0.13, { at: [x, y + 0.013, z], bevel: 0.004 });
  }
  k.part("yellow").tube([[x, y + 1.06, z0 - 0.02], [x, y + 1.06, z1 + 0.02]], 0.034, 10);
  k.part("yellow").tube([[x, y + 0.6, z0], [x, y + 0.6, z1]], 0.02, 8);
  k.part("sheetDark").box(0.02, 0.13, Math.abs(z1 - z0), { at: [x, y + 0.075, (z0 + z1) / 2], bevel: 0.003 });
}
/** The housing of a work lamp, tilted along its beam: cooling fins, a hood and a lit face. */
function lampHead(k: Kit, l: WorkLamp): void {
  const d: V3 = [l.aim[0] - l.at[0], l.aim[1] - l.at[1], l.aim[2] - l.at[2]],
    n = Math.hypot(...d),
    u = d.map((v) => v / n) as V3,
    p = (t: number): V3 => [l.at[0] + u[0] * t, l.at[1] + u[1] * t, l.at[2] + u[2] * t],
    up: V3 = [0, 0, 1];
  k.part("black").slab(0.86, 0.5, 0.16, p(-0.1), u, up, 0.03);
  for (let i = 0; i < 9; i++) k.part("girder").slab(0.02, 0.44, 0.14, [p(-0.24)[0] - 0.34 + i * 0.085, p(-0.24)[1], p(-0.24)[2]], u, up, 0);
  k.part("yellow").slab(0.96, 0.6, 0.05, p(-0.02), u, up, 0.012);
  k.glow(l.color === COOL ? 0xf2f8ff : 0xfff4e4).slab(0.78, 0.42, 0.02, p(0.012), u, up, 0.004);
  for (const s of [-1, 1]) k.part("bare").tube([[l.at[0] + s * 0.5, l.at[1], l.at[2]], [l.at[0] + s * 0.5, l.at[1] + 0.42, l.at[2]], [l.at[0] + s * 0.3, l.at[1] + 0.52, l.at[2]]], 0.022, 7);
}

// ------------------------------------------------------------------ cover

/** A diesel generator set in a frame: grilles, a fuel tank, lifting eyes. Cover at (+-8, 10). */
function generator(k: Kit, x: number, z: number, w: number, h: number, d: number, flip: number): void {
  const main: Finish = flip < 0 ? "sheetOrange" : "sheetTeal";
  k.part("girder").box(w, 0.24, d, { at: [x, 0.12, z], bevel: 0.03 });
  k.part(main).box(w - 0.14, h - 0.5, d - 0.16, { at: [x, 0.24 + (h - 0.5) / 2, z], bevel: 0.05 });
  k.part("sheetDark").box(w - 0.02, 0.12, d - 0.02, { at: [x, h - 0.2, z], bevel: 0.03 });
  k.part("grate").box(w - 0.4, 0.06, d - 0.5, { at: [x, h - 0.12, z], bevel: 0.01 });
  for (const sx of [-1, 1])
    for (const sz of [-1, 1]) {
      k.part("girder").box(0.13, h - 0.2, 0.13, { at: [x + sx * (w / 2 - 0.065), h / 2, z + sz * (d / 2 - 0.065)], bevel: 0.02 });
      k.part("yellow").box(0.18, 0.18, 0.18, { at: [x + sx * (w / 2 - 0.08), h - 0.09, z + sz * (d / 2 - 0.08)], bevel: 0.03 });
      k.part("bare").box(0.2, 0.05, 0.2, { at: [x + sx * (w / 2 - 0.09), 0.025, z + sz * (d / 2 - 0.09)], bevel: 0.01 });
    }
  for (const sz of [-1, 1]) {
    const f = z + sz * (d / 2 - 0.065),
      ry = sz > 0 ? 0 : PI;
    vent(k, [x - 1.05, 0.95, f], 1.05, 0.95, ry);
    k.part(main).box(1.15, 1.02, 0.045, { at: [x + 0.18, 0.95, f], bevel: 0.015 });
    k.part("black").box(0.02, 0.96, 0.05, { at: [x + 0.18, 0.95, f], bevel: 0.004 });
    for (const s of [-1, 1]) k.part("bare").box(0.035, 0.24, 0.06, { at: [x + 0.18 + s * 0.12, 0.98, f + sz * 0.03], bevel: 0.01 });
    cabinet(k, [x + 1.24, 1.0, f - sz * 0.16], 0.62, 0.86, ry, flip < 0 ? AMBER : CYAN, "sheetDark");
    k.part("hazard").box(w - 0.36, 0.11, 0.02, { at: [x, 0.33, f + sz * 0.015], bevel: 0.003 });
  }
  for (const sx of [-1, 1]) {
    const f = x + sx * (w / 2 - 0.065);
    vent(k, [f, 1.0, z - 0.55], 1.0, 0.9, (sx * PI) / 2);
    pipe(k, "bare", [[f, 0.3, z + 0.62], [f, 1.45, z + 0.62], [f - sx * 0.06, 1.6, z + 0.62]], 0.045, false);
    pipe(k, "sheetRed", [[f, 0.3, z + 0.82], [f, 1.3, z + 0.82], [f, 1.3, z + 1.18]], 0.032, false);
  }
}
/** A corrugated cargo container with lock rods. Cover at (+-10, -3), 3 x 2.6 x 4. */
function container(k: Kit, x: number, z: number, w: number, h: number, d: number, side: number): void {
  const main: Finish = side < 0 ? "sheetRed" : "sheet",
    s = k.part(main);
  s.box(w - 0.12, h - 0.1, d - 0.12, { at: [x, h / 2, z], bevel: 0.01 });
  // Corrugation: trapezoid ribs down the long sides and the blank end.
  for (const sx of [-1, 1]) for (let i = 0; i < 15; i++) s.box(0.055, h - 0.42, 0.13, { at: [x + sx * (w / 2 - 0.05), h / 2, z - d / 2 + 0.28 + i * 0.246], bevel: 0.024 });
  const back = -1;
  for (let i = 0; i < 11; i++) s.box(0.13, h - 0.42, 0.055, { at: [x - w / 2 + 0.27 + i * 0.246, h / 2, z + back * (d / 2 - 0.05)], bevel: 0.024 });
  for (let i = 0; i < 12; i++) s.box(w - 0.3, 0.03, 0.13, { at: [x, h - 0.045, z - d / 2 + 0.35 + i * 0.3], bevel: 0.012 });
  const g = k.part("girder");
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) g.box(0.16, h, 0.16, { at: [x + sx * (w / 2 - 0.08), h / 2, z + sz * (d / 2 - 0.08)], bevel: 0.02 });
    for (const y of [0.09, h - 0.09]) g.box(0.13, 0.18, d - 0.2, { at: [x + sx * (w / 2 - 0.065), y, z], bevel: 0.02 });
  }
  for (const sz of [-1, 1]) for (const y of [0.09, h - 0.09]) g.box(w - 0.2, 0.18, 0.13, { at: [x, y, z + sz * (d / 2 - 0.065)], bevel: 0.02 });
  for (const sx of [-1, 1]) for (const sy of [0.09, h - 0.09]) for (const sz of [-1, 1]) k.part("bare").box(0.22, 0.2, 0.22, { at: [x + sx * (w / 2 - 0.1), sy, z + sz * (d / 2 - 0.1)], bevel: 0.03 });
  // Doors on the end that faces the spawn.
  const f = z + d / 2 - 0.05;
  for (const sx of [-1, 1]) {
    s.box(w / 2 - 0.2, h - 0.44, 0.05, { at: [x + sx * (w / 4 - 0.045), h / 2, f], bevel: 0.012 });
    for (const u of [0.42, 0.95]) {
      k.part("bare").tube([[x + sx * u, 0.2, f + 0.055], [x + sx * u, h - 0.2, f + 0.055]], 0.02, 8);
      for (const y of [0.45, 1.3, 2.15]) k.part("bare").box(0.1, 0.07, 0.07, { at: [x + sx * u, y, f + 0.04], bevel: 0.012 });
      k.part("bare").box(0.24, 0.035, 0.03, { at: [x + sx * (u - 0.09), 1.12, f + 0.085], bevel: 0.008 });
    }
  }
  k.part("hazard").box(w - 0.4, 0.12, 0.015, { at: [x, 0.36, f + 0.03], bevel: 0.003 });
}
/** Racked battery cells under a grated lid. Cover at (+-6, -20), 4 x 1.4 x 3. */
function cells(k: Kit, x: number, z: number, w: number, h: number, d: number, light: number): void {
  k.part("sheetDark").box(w - 0.2, h - 0.16, d - 0.2, { at: [x, h / 2, z], bevel: 0.03 });
  k.part("sheet").box(w, 0.16, d, { at: [x, h - 0.08, z], bevel: 0.03 });
  k.part("grate").box(w - 0.5, 0.02, d - 0.5, { at: [x, h + 0.005, z], bevel: 0.004 });
  k.part("girder").box(w, 0.18, d, { at: [x, 0.09, z], bevel: 0.03 });
  for (const sz of [-1, 1])
    for (let i = 0; i < 6; i++) {
      const cx = x - w / 2 + 0.38 + i * ((w - 0.76) / 5),
        f = z + sz * (d / 2 - 0.09);
      k.part(i % 2 ? "sheet" : "sheetOrange").box(0.54, h - 0.46, 0.09, { at: [cx, h / 2, f], bevel: 0.02 });
      k.part("black").box(0.34, 0.1, 0.02, { at: [cx, h / 2 + 0.25, f + sz * 0.045], bevel: 0.004 });
      k.glow(light).box(0.24 * (i % 3 ? 1 : 0.5), 0.022, 0.012, { at: [cx, h / 2 + 0.25, f + sz * 0.055], bevel: 0 });
      k.part("bare").box(0.3, 0.035, 0.05, { at: [cx, h / 2 - 0.12, f + sz * 0.055], bevel: 0.01 });
    }
  for (const sx of [-1, 1]) {
    vent(k, [x + sx * (w / 2 - 0.09), h / 2, z], d - 0.7, 0.6, (sx * PI) / 2);
    for (const sz of [-1, 1]) k.part("yellow").box(0.12, h - 0.1, 0.12, { at: [x + sx * (w / 2 - 0.05), h / 2, z + sz * (d / 2 - 0.05)], bevel: 0.02 });
  }
}

// ------------------------------------------------------------------ the station

/** Everything that never moves. */
export function buildYard(): Yard {
  const y = new Yard(),
    r = rng(77);
  // ---------------------------------------------------------------- deck
  for (const s of [-1, 1]) {
    for (let z = -28; z < 25; z += 2.7) {
      // Rain channels: a sunk grating in a steel frame, with a marker light every other span.
      const k = y.at(s * 5.12, z);
      k.part("grate").box(0.46, 0.012, 2.62, { at: [s * 5.12, 0.008, z], bevel: 0.002 });
      for (const d of [-1, 1]) k.part("bare").box(0.05, 0.02, 2.68, { at: [s * 5.12 + d * 0.255, 0.01, z], bevel: 0.004 });
      if (Math.round((z + 28) / 2.7) % 2 === 0) {
        k.part("girder").lathe([[0, 0.024], [0.07, 0.024], [0.1, 0.004], [0.1, 0], [0, 0]], { axis: "y", segments: 14, at: [s * 4.55, 0, z] });
        k.glow(s < 0 ? AMBER : CYAN).lathe([[0, 0.03], [0.045, 0.026]], { axis: "y", segments: 12, at: [s * 4.55, 0, z] });
      }
    }
    // Worn walkway lines along the galleries, broken where feet cross them.
    for (let z = -30; z < 24; z += 1.5) if (r() > 0.16) for (const x of [11.35, 12.35]) y.at(s * x, z).part("yellow").box(0.075, 0.006, 1.2 + r() * 0.28, { at: [s * x, 0.002, z + 0.7], bevel: 0.001 });
  }
  // Flush hatches, bolted down.
  for (const [x, z] of [[-1.9, 16.2], [2.6, 5.4], [-7.2, -12.4], [7.6, -9.6], [2.2, -28.6], [-8.6, 20.6], [9.4, 16.2]] as const) {
    const k = y.at(x, z);
    k.part("sheetDark").box(1.3, 0.024, 1.3, { at: [x, 0.004, z], bevel: 0.01 });
    k.part("bare").box(1.06, 0.03, 1.06, { at: [x, 0.006, z], bevel: 0.01 });
    for (const dx of [-1, 1]) for (const dz of [-1, 1]) hex(k, [x + dx * 0.58, 0.012, z + dz * 0.58], [0, 0, 0], 0.022);
    for (const d of [-1, 1]) k.part("black").box(0.24, 0.008, 0.07, { at: [x + d * 0.24, 0.0195, z], bevel: 0.002 });
  }
  // Power cable run under rubber ramps, from the west generator to the reactor.
  for (const o of [0, 0.09, 0.18]) y.at(-7, 6).part("cable").tube([[-6.1, 0.03, 9.2 + o], [-5.0 + o, 0.03, 8.2], [-4.5 + o, 0.03, 4], [-3.3 + o, 0.03, 1.0], [-2.4 + o, 0.05, -1.98]], 0.032, 8);
  // Hazard frames round the reactor and the north relay.
  const frame = (cx: number, cz: number, w: number, d: number, t: number) => {
    for (const s of [-1, 1]) {
      y.at(cx, cz).part("hazard").box(w + t, 0.01, t, { at: [cx, 0.004, cz + s * (d / 2)], bevel: 0.002 });
      y.at(cx, cz).part("hazard").box(t, 0.01, d - t, { at: [cx + s * (w / 2), 0.004, cz], bevel: 0.002 });
    }
  };
  frame(0, -5, 7.3, 7.3, 0.3);
  frame(0, -25, 3.3, 3.1, 0.22);

  walls(y);
  overhead(y);
  galleries(y);
  reactorBase(y);
  for (const s of SOLIDS) {
    if (s.kind !== "cover" || s.w >= 6) continue;
    const k = y.at(s.x, s.z);
    if (s.d === 4) container(k, s.x, s.z, s.w, s.h, s.d, Math.sign(s.x));
    else if (s.h > 1.6) generator(k, s.x, s.z, s.w, s.h, s.d, Math.sign(s.x));
    else cells(k, s.x, s.z, s.w, s.h, s.d, s.x < 0 ? AMBER : CYAN);
  }
  ramp(y);
  for (const l of LAMPS) lampHead(y.at(l.at[0], l.at[2]), l);
  for (const s of [-1, 1]) {
    y.at(s * 13, 17).part("girder").tube([[s * 12.9, 7.5, 17], [s * 9.4, 6.75, 17]], 0.055, 6);
    y.at(s * 13, 17).part("girder").tube([[s * 12.9, 6.2, 17], [s * 11.0, 7.05, 17]], 0.04, 6);
  }
  sea(y);
  return y;
}

function walls(y: Yard): void {
  // East and west: a parapet, storm glass between columns and a service beam on top.
  for (const s of [-1, 1]) {
    const x = s * 24.5;
    for (let i = 0; i < 8; i++) {
      const z0 = -32 + i * 7.2,
        z1 = Math.min(25.6, z0 + 7.2),
        z = (z0 + z1) / 2,
        k = y.at(s * 24, z);
      k.part("sheetTeal").box(0.42, 1.15, z1 - z0, { at: [x + s * 0.2, 0.575, z], bevel: 0.02 });
      k.part("sheetDark").box(0.62, 0.12, z1 - z0, { at: [x + s * 0.18, 1.2, z], bevel: 0.025 });
      k.part("black").box(0.06, 0.16, z1 - z0, { at: [x - s * 0.02, 0.1, z], bevel: 0.01 });
      // Column at the start of the bay.
      k.part("girder").box(0.62, 6.1, 0.56, { at: [x + s * 0.14, 3.05, z0 + 0.1], bevel: 0.04 });
      k.part("sheetDark").box(0.16, 4.2, 0.34, { at: [x - s * 0.2, 3.3, z0 + 0.1], bevel: 0.03 });
      k.part("hazard").box(0.68, 0.7, 0.6, { at: [x + s * 0.13, 0.75, z0 + 0.1], bevel: 0.03 });
      if (i % 2) k.glow(s < 0 ? AMBER : CYAN).box(0.02, 0.9, 0.05, { at: [x - s * 0.288, 3.9, z0 + 0.1], bevel: 0 });
      // Glazing bars.
      for (let j = 1; j < 3; j++) k.part("girder").box(0.1, 4.2, 0.07, { at: [x + s * 0.2, 3.36, z0 + (j * (z1 - z0)) / 3], bevel: 0.012 });
      k.part("girder").box(0.1, 0.07, z1 - z0, { at: [x + s * 0.2, 3.7, z], bevel: 0.012 });
      k.part("girder").box(0.56, 0.5, z1 - z0, { at: [x + s * 0.16, 5.72, z], bevel: 0.03 });
      if (i % 3 === 1) cabinet(k, [x + s * 0.0, 0.66, z + 1.2], 0.9, 0.86, -s * PI / 2, s < 0 ? AMBER : CYAN, "sheetDark");
      if (i % 3 === 2) vent(k, [x - s * 0.01, 0.66, z - 0.4], 1.6, 0.6, -s * PI / 2);
    }
    const k = y.at(s * 24, -4);
    pipe(k, "sheetRed", [[x - s * 0.18, 5.32, -31.4], [x - s * 0.18, 5.32, 25.2]], 0.075);
    pipe(k, "bare", [[x - s * 0.12, 5.12, -31.4], [x - s * 0.12, 5.12, 25.2]], 0.045);
  }
  // North: the array's bulkhead in the middle, storm glass either side.
  const z = -31.5;
  for (const s of [-1, 1]) {
    for (let i = 0; i < 3; i++) {
      const x = s * (11.2 + i * 5.1),
        k = y.at(x, z);
      k.part("sheetTeal").box(5.1, 1.15, 0.42, { at: [x, 0.575, z - 0.2], bevel: 0.02 });
      k.part("sheetDark").box(5.1, 0.12, 0.62, { at: [x, 1.2, z - 0.18], bevel: 0.025 });
      k.part("girder").box(0.56, 8, 0.62, { at: [x - s * 2.5, 4, z - 0.14], bevel: 0.04 });
      k.part("hazard").box(0.6, 0.7, 0.68, { at: [x - s * 2.5, 0.75, z - 0.13], bevel: 0.03 });
      k.part("girder").box(0.07, 5.6, 0.1, { at: [x + 0.05, 4.0, z - 0.2], bevel: 0.012 });
      k.part("girder").box(5.1, 0.07, 0.1, { at: [x, 4.2, z - 0.2], bevel: 0.012 });
      k.part("girder").box(5.1, 0.55, 0.56, { at: [x, 7.4, z - 0.16], bevel: 0.03 });
    }
    // Bulkhead flanks: pipework rising into the roof.
    const k = y.at(s * 7, z);
    k.part("concrete").box(2.2, 8, 0.7, { at: [s * 7.4, 4, z - 0.12], bevel: 0.06 });
    for (let j = 0; j < 4; j++) pipe(k, j === 1 ? "sheetRed" : j === 2 ? "sheetTeal" : "bare", [[s * (6.75 + j * 0.36), 0.1, z + 0.36], [s * (6.75 + j * 0.36), 5.6 + (j % 2) * 0.5, z + 0.36], [s * (6.75 + j * 0.36), 6.3 + (j % 2) * 0.5, z - 0.1]], [0.12, 0.09, 0.12, 0.07][j]);
    for (const yy of [1.6, 3.4]) k.part("girder").box(1.7, 0.09, 0.2, { at: [s * 7.3, yy, z + 0.3], bevel: 0.015 });
  }
  const k = y.at(0, z);
  k.part("sheetDark").box(12.6, 8, 0.5, { at: [0, 4, z - 0.2], bevel: 0.03 });
  for (const s of [-1, 1]) {
    k.part("sheet").box(2.7, 5.2, 0.16, { at: [s * 4.55, 3.1, z + 0.1], bevel: 0.05 });
    vent(k, [s * 4.55, 1.5, z + 0.19], 1.7, 1.1, 0);
    cabinet(k, [s * 4.55, 3.2, z + 0.17], 1.2, 1.3, 0, AMBER, "sheetTeal");
    k.part("hazard").box(0.32, 5.4, 0.3, { at: [s * 3.0, 2.7, z + 0.1], bevel: 0.03 });
  }
  // The array room's sealed door.
  k.part("sheetTeal").box(5.7, 4.6, 0.18, { at: [0, 2.35, z + 0.08], bevel: 0.04 });
  for (let i = 0; i < 4; i++) k.part("sheetDark").box(5.3, 0.62, 0.12, { at: [0, 0.72 + i * 1.08, z + 0.2], bevel: 0.05 });
  k.part("black").box(0.05, 4.5, 0.2, { at: [0, 2.35, z + 0.12], bevel: 0.01 });
  for (const s of [-1, 1]) k.part("bare").box(0.18, 1.3, 0.14, { at: [s * 0.32, 2.3, z + 0.27], bevel: 0.03 });
  k.part("girder").box(6.6, 0.5, 0.42, { at: [0, 4.95, z + 0.12], bevel: 0.05 });
  // Sign box over it.
  k.part("black").box(9.8, 1.7, 0.36, { at: [0, 6.45, z + 0.16], bevel: 0.05 });
  for (const yy of [5.55, 7.36]) k.part("girder").box(10.2, 0.13, 0.46, { at: [0, yy, z + 0.18], bevel: 0.03 });

  // South: the airlock behind the player, solid sheeting with lockers and pipework.
  const w = 25.5;
  for (let i = 0; i < 10; i++) {
    const x = -22.5 + i * 5,
      q = y.at(x, 24);
    q.part(i % 2 ? "sheet" : "sheetTeal").box(4.9, 5.9, 0.3, { at: [x, 2.95, w + 0.1], bevel: 0.04 });
    q.part("girder").box(0.4, 6.1, 0.5, { at: [x - 2.5, 3.05, w + 0.06], bevel: 0.04 });
    if (i % 3 === 0) cabinet(q, [x, 1.5, w - 0.04], 1.1, 1.8, PI, AMBER, "sheetDark");
    else if (Math.abs(x) > 3) vent(q, [x, 3.8, w - 0.06], 2.2, 0.8, PI);
  }
  const q = y.at(0, 24);
  q.part("sheetDark").box(6.6, 5.9, 0.4, { at: [0, 2.95, w + 0.1], bevel: 0.05 });
  q.part("sheetOrange").box(4.6, 4.1, 0.16, { at: [0, 2.1, w - 0.12], bevel: 0.05 });
  for (let i = 0; i < 3; i++) q.part("sheetDark").box(4.2, 0.5, 0.1, { at: [0, 0.8 + i * 1.25, w - 0.22], bevel: 0.05 });
  for (const s of [-1, 1]) q.part("hazard").box(0.4, 4.5, 0.4, { at: [s * 2.55, 2.25, w - 0.1], bevel: 0.03 });
  q.part("hazard").box(5.5, 0.4, 0.4, { at: [0, 4.4, w - 0.1], bevel: 0.03 });
  q.glow(RED).box(1.1, 0.09, 0.04, { at: [0, 4.95, w - 0.13], bevel: 0 });
}

function overhead(y: Yard): void {
  for (const s of [-1, 1]) {
    for (const z of [-25, -16, -7, 2, 11, 20]) {
      const k = y.at(s * 13, z);
      column(k, s * 13, z, 7.4);
      // Knee braces, a number plate and a junction box.
      k.part("girder").tube([[s * 13, 6.0, z - 0.3], [s * 13, 7.5, z - 1.5]], 0.06, 7);
      k.part("girder").tube([[s * 13, 6.0, z + 0.3], [s * 13, 7.5, z + 1.5]], 0.06, 7);
      k.part("sheetOrange").box(0.24, 0.42, 0.16, { at: [s * 12.8, 2.95, z], bevel: 0.02 });
      k.glow(s < 0 ? AMBER : CYAN).box(0.012, 0.05, 0.05, { at: [s * 12.676, 3.06, z], bevel: 0 });
      k.part("cable").tube([[s * 12.86, 3.15, z + 0.1], [s * 12.86, 7.4, z + 0.1]], 0.022, 6);
    }
    // Runway beams with pipes, a cable tray and slack feeders.
    for (const [z0, z1] of [[-31.4, -14], [-14, 5], [5, 25.4]] as const) {
      const k = y.at(s * 13, (z0 + z1) / 2),
        zc = (z0 + z1) / 2,
        d = z1 - z0;
      for (const yy of [7.46, 8.0]) k.part("girder").box(0.52, 0.07, d, { at: [s * 13, yy, zc], bevel: 0.01 });
      k.part("girder").box(0.07, 0.5, d, { at: [s * 13, 7.73, zc], bevel: 0.006 });
      for (let z = z0 + 0.8; z < z1; z += 1.6) k.part("girder").box(0.44, 0.46, 0.03, { at: [s * 13, 7.73, z], bevel: 0.004 });
      pipe(k, "sheetTeal", [[s * 13.5, 7.86, z0], [s * 13.5, 7.86, z1]], 0.13);
      pipe(k, "bare", [[s * 12.6, 8.14, z0], [s * 12.6, 8.14, z1]], 0.07);
      // The gallery roof: ribbed sheets on purlins, sloping to the glass.
      const xm = s * 19.1;
      k.part("sheetDark").box(12.4, 0.07, d - 0.03, { at: [xm, 8.0, zc], bevel: 0.01, rot: [0, 0, -s * 0.09] });
      for (let z = z0 + 1; z < z1; z += 2.2) k.part("girder").box(12.2, 0.2, 0.1, { at: [xm, 7.84, z], bevel: 0.012, rot: [0, 0, -s * 0.09] });
      for (const px of [15.6, 18.6, 21.8]) k.part("girder").box(0.08, 0.16, d, { at: [s * px, 7.93 - (px - 19.1) * 0.09 - 0.17, zc], bevel: 0.01 });
      k.part("yellow").box(0.1, 0.24, d, { at: [s * 12.92, 8.42, zc], bevel: 0.015 });
    }
    for (const [a, b] of [[-25, -16], [-16, -7], [-7, 2], [2, 11], [11, 20]] as const)
      for (const [o, drop] of [[-0.42, 0.5], [-0.36, 0.72], [-0.3, 0.34]] as const) y.at(s * 13, (a + b) / 2).part("cable").tube(sag([s * (13 + o), 7.42, a], [s * (13 + o), 7.42, b], drop), 0.024, 6);
  }
  // Two lattice bridges carry the lamps; a lighter one crosses the approach.
  for (const [z, h, w] of [[2, 1.1, 1.2], [-16.4, 1.1, 1.2], [12.6, 0.7, 0.7]] as const)
    for (const s of [-1, 0, 1]) {
      const x0 = s === 0 ? -5 : s * 5,
        x1 = s === 0 ? 5 : s * 13;
      truss(y.at((x0 + x1) / 2, z), s === 0 ? "yellow" : "girder", [x0, 7.62, z], [x1, 7.62, z], h, w, s === 0 ? 8 : 7);
    }
  for (const z of [2, -16.4]) {
    const k = y.at(0, z);
    // Hoist trolley under the bridge, with a block and hook.
    k.part("sheetOrange").box(1.5, 0.5, 1.4, { at: [z < 0 ? -3.4 : 3.1, 7.4, z], bevel: 0.05 });
    k.part("bare").tube([[z < 0 ? -3.4 : 3.1, 7.2, z], [z < 0 ? -3.4 : 3.1, 5.6, z]], 0.018, 6);
    k.part("yellow").box(0.28, 0.42, 0.18, { at: [z < 0 ? -3.4 : 3.1, 5.5, z], bevel: 0.04 });
    k.part("bare").tube([[0, 5.3, 0], [0, 5.16, 0], [0.09, 5.06, 0], [0.13, 5.15, 0], [0.1, 5.22, 0]].map(([a, b]): V3 => [(z < 0 ? -3.4 : 3.1) + a, b, z]), 0.026, 7);
  }
  // Feeders sag from the bridges to the reactor's crown.
  for (const s of [-1, 1]) for (let j = 0; j < 3; j++) for (const z of [2, -16.4]) y.at(0, z < 0 ? -10 : 0).part("cable").tube(sag([s * (1.2 + j * 1.5), 7.6, z + (z < 0 ? 0.6 : -0.6)], [s * (0.5 + j * 0.22), 6.9, z < 0 ? -6.2 : -3.8], 0.7 + j * 0.3), 0.036, 7);
}

function galleries(y: Yard): void {
  for (const s of [-1, 1]) {
    for (const [z0, z1] of [[-19, -14], [-14, 1]] as const) {
      const k = y.at(s * 18, (z0 + z1) / 2),
        zc = (z0 + z1) / 2,
        d = z1 - z0;
      k.part("sheetDark").box(8.9, 2.1, d, { at: [s * 18, 1.05, zc], bevel: 0.01 });
      k.part("grate").box(8.76, 0.03, d, { at: [s * 18, 2.187, zc], bevel: 0.002 });
      for (const x of [13.55, 22.45]) k.part("yellow").box(0.1, 0.16, d, { at: [s * x, 2.13, zc], bevel: 0.015 });
    }
    // The inner face: sheets between posts, broken up by vents, cabinets and pipework.
    const x = s * 13.5,
      ry = -s * PI / 2;
    for (let i = 0; i < 8; i++) {
      const z = -17.75 + i * 2.5,
        k = y.at(s * 14, z);
      k.part("girder").box(0.12, 2.06, 0.16, { at: [x, 1.03, z - 1.25], bevel: 0.02 });
      k.part(i % 3 === 1 ? "sheetOrange" : "sheet").box(0.08, 1.55, 2.2, { at: [x + s * 0.02, 1.0, z], bevel: 0.03 });
      if (i % 4 === 0) vent(k, [x - s * 0.03, 1.1, z], 1.5, 0.85, ry);
      else if (i % 4 === 2) {
        k.part("black").box(0.03, 0.7, 1.4, { at: [x - s * 0.03, 1.1, z], bevel: 0.008 });
        for (let j = 0; j < 3; j++) pipe(k, j === 1 ? "sheetRed" : "bare", [[x - s * 0.06, 0.86 + j * 0.24, z - 0.66], [x - s * 0.06, 0.86 + j * 0.24, z + 0.66]], 0.045);
      }
      k.part("hazard").box(0.05, 0.16, 2.3, { at: [x - s * 0.02, 0.12, z], bevel: 0.01 });
      if (i % 2) k.glow(s < 0 ? AMBER : CYAN).box(0.02, 0.03, 1.1, { at: [x - s * 0.05, 1.93, z], bevel: 0 });
    }
    // Ends: a crawl hatch north, plain sheets beside the stairs south.
    const kn = y.at(s * 18, -18);
    vent(kn, [s * 16, 1.1, -19.01], 1.6, 1.0, PI);
    kn.part("sheetOrange").lathe([[0, 0.08], [0.42, 0.08], [0.5, 0.04], [0.5, -0.04], [0, -0.04]], { axis: "z", segments: 24, corner: 0.012, at: [s * 19.4, 1.1, -19.0], rot: [0, PI, 0] });
    const ks = y.at(s * 18, 0);
    for (const u of [14.7, 21.3]) ks.part("sheet").box(2.1, 1.7, 0.08, { at: [s * u, 1.05, 1.0], bevel: 0.03 });
    railing(y.at(s * 18, -2), s * 13.72, 2.2, -18.9, 0.9);
    railing(y.at(s * 18, -2), s * 22.28, 2.2, -18.9, 0.9);
    // Rail across the north end.
    kn.part("yellow").tube([[s * 13.72, 3.26, -18.9], [s * 22.28, 3.26, -18.9]], 0.034, 10);
    kn.part("yellow").tube([[s * 13.72, 2.8, -18.9], [s * 22.28, 2.8, -18.9]], 0.02, 8);
    // Stairs: open treads on stringers with rails.
    for (let i = 0; i < 10; i++) {
      const z = 7.65 - i * 0.7,
        h = (i + 1) * 0.22,
        k = y.at(s * 18, z);
      k.part("sheetDark").box(3.84, h - 0.05, 0.69, { at: [s * 18, (h - 0.05) / 2, z], bevel: 0.006 });
      k.part("grate").box(3.96, 0.05, 0.7, { at: [s * 18, h - 0.026, z], bevel: 0.008 });
      k.part("hazard").box(3.97, 0.056, 0.07, { at: [s * 18, h - 0.026, z + 0.32], bevel: 0.008 });
    }
    for (const u of [15.94, 20.06]) {
      const k = y.at(s * 18, 3);
      k.part("yellow").tube([[s * u, 0.1, 8.05], [s * u, 1.2, 8.05], [s * u, 3.26, 1.35], [s * u, 3.26, 0.9]], 0.034, 10);
      k.part("yellow").tube([[s * u, 0.72, 8.05], [s * u, 2.78, 1.35]], 0.02, 8);
      for (let j = 0; j < 4; j++) k.part("yellow").box(0.055, 1.05, 0.055, { at: [s * u, 0.75 + j * 0.62, 7.0 - j * 1.95], bevel: 0.008 });
      k.part("girder").slab(0.07, 0.34, 7.2, [s * u, 1.02, 4.7], [0, 0.307, -1], [0, 1, 0], 0.012);
    }
  }
}

function reactorBase(y: Yard): void {
  const k = y.at(0, -5),
    x = 0,
    z = -5;
  k.part("sheetDark").box(5.7, 2.6, 5.7, { at: [x, 1.3, z], bevel: 0.05 });
  k.part("girder").box(6.0, 0.3, 6.0, { at: [x, 0.15, z], bevel: 0.05 });
  k.part("girder").box(6.0, 0.26, 6.0, { at: [x, 2.57, z], bevel: 0.05 });
  k.part("grate").box(5.5, 0.03, 5.5, { at: [x, 2.7, z], bevel: 0.004 });
  for (let f = 0; f < 4; f++) {
    const ry = (f * PI) / 2,
      c = Math.cos(ry),
      s = Math.sin(ry),
      p = (u: number, yy: number, o: number): V3 => [x + u * c + (2.85 + o) * s, yy, z - u * s + (2.85 + o) * c],
      rot: V3 = [0, ry, 0];
    // Corner buttress with a painted foot.
    k.part("sheet").box(0.62, 2.7, 0.62, { at: p(2.69, 1.35, -0.16), rot, bevel: 0.09 });
    k.part("hazard").box(0.66, 0.46, 0.66, { at: p(2.67, 0.45, -0.17), rot, bevel: 0.08 });
    for (const yy of [0.95, 2.2]) for (const u of [2.52, 2.84]) hex(k, p(u, yy, 0.15), [PI / 2, ry, 0], 0.028);
    // Middle panel for the station's number, flanked by coils and vents.
    k.part("sheetTeal").box(2.1, 1.75, 0.1, { at: p(0, 1.36, 0.03), rot, bevel: 0.04 });
    for (const d of [-1, 1]) for (const e of [-1, 1]) hex(k, p(d * 0.94, 1.36 + e * 0.76, 0.08), [PI / 2, ry, 0], 0.026);
    vent(k, p(-1.72, 1.7, 0.02), 0.9, 0.95, ry);
    for (let j = 0; j < 4; j++) k.part(j === 2 ? "sheetRed" : "bare").tube([p(-2.1 + j * 0.24, 0.3, 0.05), p(-2.1 + j * 0.24, 1.06, 0.05), p(-2.1 + j * 0.24, 1.14, -0.02)], 0.05, 10);
    cabinet(k, p(1.72, 1.3, -0.02), 0.86, 1.4, ry, AMBER, "sheetOrange");
    k.glow(CYAN).box(1.7, 0.035, 0.02, { at: p(0, 2.36, 0.02), rot, bevel: 0 });
  }
  // Plinth and crown round the core (the core itself is animated).
  k.part("sheetDark").lathe([[0, 3.18], [1.62, 3.18], [1.8, 3.05], [2.35, 2.9], [2.5, 2.7], [0, 2.7]], { axis: "y", segments: 32, corner: 0.02, at: [x, 0, z] });
  k.part("sheetOrange").lathe([[1.5, 3.26], [1.72, 3.26], [1.78, 3.2], [1.78, 3.08], [1.5, 3.08]], { axis: "y", segments: 32, corner: 0.02, closed: true, at: [x, 0, z] });
  for (let i = 0; i < 12; i++) {
    const a = (i * PI) / 6;
    hex(k, [x + Math.cos(a) * 2.12, 2.95, z + Math.sin(a) * 2.12], [0, 0, 0], 0.05);
  }
  for (let i = 0; i < 6; i++) {
    // Cage bars, thick enough to throw the core's light about the deck in spokes.
    const a = (i * PI) / 3 + 0.26,
      cx = x + Math.cos(a) * 1.32,
      cz = z + Math.sin(a) * 1.32;
    k.part("girder").box(0.2, 2.9, 0.3, { at: [cx, 4.6, cz], rot: [0, -a, 0], bevel: 0.03 });
    k.part("bare").box(0.3, 0.2, 0.4, { at: [cx, 3.3, cz], rot: [0, -a, 0], bevel: 0.03 });
    k.part("bare").box(0.3, 0.2, 0.4, { at: [cx, 5.9, cz], rot: [0, -a, 0], bevel: 0.03 });
    k.part("cable").tube([[x + Math.cos(a) * 1.55, 3.2, z + Math.sin(a) * 1.55], [x + Math.cos(a) * 1.62, 4.4, z + Math.sin(a) * 1.62], [x + Math.cos(a) * 1.5, 6.0, z + Math.sin(a) * 1.5]], 0.035, 7);
  }
  k.part("sheetDark").lathe([[0, 6.95], [0.7, 6.95], [1.0, 6.7], [1.66, 6.5], [1.7, 6.0], [1.5, 5.95], [0, 5.95]], { axis: "y", segments: 32, corner: 0.03, at: [x, 0, z] });
  k.part("sheetOrange").lathe([[1.68, 6.42], [1.76, 6.38], [1.76, 6.16], [1.68, 6.12]], { axis: "y", segments: 32, closed: true, corner: 0.01, at: [x, 0, z] });
}

/** The service ramp's sides, rails and landing (its tread is the collider's own mesh). */
function ramp(y: Yard): void {
  const k = y.at(-2.5, 9);
  for (const x of [-4.04, -0.96]) {
    k.part("sheetOrange").extrude([[-13, 0], [-8, 0], [-8, 1.19], [-13, 0.03]].map(([a, b]): V2 => [a, b]), 0.06, { axis: "x", bevel: 0.01, corner: 0.006, at: [x, 0, 0] });
    k.part("yellow").slab(0.1, 0.07, 5.14, [x, 0.645, 10.5], [0, 1.2, -5], [0, 1, 0], 0.012);
    k.part("yellow").box(0.1, 0.07, 2.02, { at: [x, 1.225, 7], bevel: 0.012 });
  }
  k.part("sheetDark").box(3.0, 1.16, 1.98, { at: [-2.5, 0.58, 7], bevel: 0.02 });
  k.part("grate").box(2.92, 0.04, 1.96, { at: [-2.5, 1.18, 7], bevel: 0.006 });
  for (const s of [-1, 1]) vent(k, [-2.5 + s * 1.51, 0.6, 7], 1.3, 0.6, (s * PI) / 2);
  k.part("hazard").box(2.9, 0.16, 0.03, { at: [-2.5, 1.05, 6.0], bevel: 0.006 });
  vent(k, [-2.5, 0.52, 6.0], 1.9, 0.6, PI);
}

/** The rigs beyond the glass: near stacks on the station's own legs, then platforms far out in the weather. */
function sea(y: Yard): void {
  const k = y.at(60, 0),
    g = k.part("girder"),
    c = k.part("concrete");
  // Service blocks and stacks behind the north bulkhead.
  for (const s of [-1, 1]) {
    c.box(5, 15, 5, { at: [s * 6.5, 3, -39], bevel: 0.08 });
    k.part("sheetDark").box(5.6, 0.5, 5.6, { at: [s * 6.5, 10.7, -39], bevel: 0.06 });
    for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) if ((i * 5 + j * 3 + (s > 0 ? 1 : 0)) % 4) k.glow((i + j) % 3 ? 0xffc27a : 0x9fe0ee).box(0.7, 0.32, 0.03, { at: [s * 6.5 - 1.4 + j * 1.4, 8.6 - i * 1.7, -36.48], bevel: 0 });
  }
  for (const [x, z, r, h] of [[-1.6, -40, 1.5, 21], [2.2, -42, 1.1, 27]] as const) {
    k.part("bare").lathe([[0, h], [r, h], [r * 1.06, h - 0.5], [r, h - 1], [r, 2], [r * 1.5, -2], [r * 1.5, -9]], { axis: "y", segments: 24, corner: 0.05, at: [x, 0, z] });
    for (let v = 9; v < h; v += 3.6) k.part("sheetRed").lathe([[r + 0.02, v + 0.7], [r + 0.1, v + 0.65], [r + 0.1, v + 0.05], [r + 0.02, v]], { axis: "y", segments: 24, closed: true, at: [x, 0, z] });
  }
  // Lattice mast with the dish, off the east side.
  mast(k, 38, -20, 34);
  k.part("sheetWhite").lathe([[0.2, 0.1], [1.4, 0.42], [2.6, 1.15], [3.3, 2.0], [3.36, 1.9], [2.66, 1.0], [1.4, 0.24], [0, -0.1]], { axis: "z", segments: 28, at: [36.4, 15, -18.6], rot: [0.5, 2.5, 0] });
  g.tube([[38, 14, -20], [36.4, 15, -18.6]], 0.3, 8);
  mast(k, -40, 4, 26);
  // The station's legs.
  for (const x of [-24, 24]) for (const z of [-30, -4, 24]) k.part("concrete").lathe([[0, 0], [2.2, 0], [2.2, -9], [2.6, -9], [2.6, -14], [0, -14]], { axis: "y", segments: 20, at: [x * 1.02, -1, z] });

  rig(k, -120, -108, 1.35, 1);
  rig(k, 96, -150, 1.2, 2);
  rig(k, 170, 20, 1.5, 3);
  rig(k, -210, -10, 1.6, 4);
  rig(k, 20, -250, 1.8, 5);
}
function mast(k: Kit, x: number, z: number, h: number): void {
  const g = k.part("girder"),
    w = (yy: number) => 1.5 * (1 - yy / (h * 1.15));
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) g.tube([[x + sx * w(-10), -10, z + sz * w(-10)], [x + sx * w(h), h, z + sz * w(h)]], 0.09, 6);
  for (let v = -8; v < h - 1; v += 2.6)
    for (const s of [-1, 1]) {
      const a = w(v),
        b = w(v + 2.6);
      g.tube([[x - a, v, z + s * a], [x + b, v + 2.6, z + s * b]], 0.045, 5);
      g.tube([[x + s * a, v, z - a], [x + s * b, v + 2.6, z + b]], 0.045, 5);
      g.tube([[x - a, v, z + s * a], [x + a, v, z + s * a]], 0.04, 5);
    }
  g.tube([[x, h, z], [x, h + 5, z]], 0.05, 5);
}
/** A drilling platform on legs: decks, modules, a derrick, a crane and lit windows. */
function rig(k: Kit, x: number, z: number, s: number, seed: number): void {
  const r = rng(seed * 991),
    b = k.part("black"),
    at = (u: number, v: number, w: number): V3 => [x + u * s, -9 + v * s, z + w * s];
  for (const u of [-13, 13]) for (const w of [-9, 9]) b.tube([at(u * 1.1, -4, w * 1.1), at(u, 13, w)], 1.3 * s, 8);
  for (const u of [-13, 13]) b.tube([at(u, 2, -9), at(u, 12, 9)], 0.4 * s, 5);
  b.tube([at(-13, 2, 9), at(13, 12, 9)], 0.4 * s, 5);
  b.tube([at(13, 2, 9), at(-13, 12, 9)], 0.4 * s, 5);
  for (const v of [13, 18]) b.box(34 * s, 1.1 * s, 24 * s, { at: at(0, v, 0), bevel: 0.1 });
  for (let i = 0; i < 7; i++) {
    const h = 4 + r() * 7,
      u = -14 + i * 4.6,
      w = (r() - 0.5) * 12;
    b.box((3.4 + r() * 2) * s, h * s, (5 + r() * 5) * s, { at: at(u, 18.5 + h / 2, w), bevel: 0.1 });
  }
  // Windows and deck lights, thick enough to survive the distance.
  for (let i = 0; i < 26; i++) {
    const front = r() > 0.35;
    k.glow(r() > 0.12 ? 0xffb765 : 0xffe2b8).box(0.75 * s, 0.5 * s, 0.75 * s, { at: at(-15 + r() * 30, 13.8 + Math.floor(r() * 5) * 2.1, front ? 12 : -12), bevel: 0 });
  }
  const du = 7 - r() * 12;
  for (const p of [-1, 1]) for (const q of [-1, 1]) b.tube([at(du + p * 3, 19, q * 3), at(du + p * 0.7, 46, q * 0.7)], 0.32 * s, 5);
  for (let v = 0; v < 6; v++) for (const p of [-1, 1]) b.tube([at(du - p * (3 - v * 0.38), 19 + v * 4.5, 3 - v * 0.38), at(du + p * (3 - (v + 1) * 0.38), 23.5 + v * 4.5, 3 - v * 0.38)], 0.16 * s, 4);
  b.tube([at(-12, 24, 4), at(-24, 40, 8)], 0.45 * s, 5);
  b.tube([at(-12, 18, 4), at(-12, 30, 4), at(-24, 40, 8)], 0.3 * s, 5);
}
/** Where red aviation lights blink. */
export const BEACONS: readonly (readonly [V3, number])[] = [
  [[-1.6, 21.6, -40], 0.2],
  [[2.2, 27.6, -42], 0.2],
  [[38, 39.2, -20], 0.2],
  [[-40, 31.2, 4], 0.2],
  [[-118, 55, -108], 0.9],
  [[98, 48, -150], 0.9],
  [[174, 62, 20], 1],
  [[-206, 66, -10], 1.1],
];
/** The burning flare boom on the nearest rig. */
export const FLARE: V3 = [-152.4, 45, -97.2];

// ------------------------------------------------------------------ moving parts

/** A relay console: a braced pedestal, a tilted screen housing and the antenna hoop it feeds. */
export function relayConsole(): Model {
  const k = new Kit(0.7, 1.4, SCALES, 0.02);
  k.part("hazard").box(1.62, 0.12, 1.42, { at: [0, 0.06, 0], bevel: 0.03 });
  k.part("sheetTeal").extrude([[-0.56, 0.1], [0.56, 0.1], [0.56, 0.78], [0.42, 1.0], [-0.24, 1.16], [-0.56, 1.0]], 1.2, { axis: "x", bevel: 0.04, corner: 0.03 });
  for (const s of [-1, 1]) {
    k.part("girder").extrude([[-0.62, 0.08], [0.62, 0.08], [0.62, 0.42], [0.44, 0.52], [0.44, 0.94], [0.2, 1.12], [-0.3, 1.24], [-0.62, 1.06]], 0.12, { axis: "x", bevel: 0.025, corner: 0.03, at: [s * 0.66, 0, 0] });
    k.part("sheetOrange").box(0.03, 0.22, 0.6, { at: [s * 0.73, 0.68, 0.05], bevel: 0.01 });
    for (const [f, h] of [[-0.42, 0.2], [0.46, 0.2], [-0.42, 0.9], [0.3, 0.9]]) hex(k, [s * 0.72, h, -f], [0, 0, s * -PI / 2], 0.024);
  }
  // Front: a louvre, cable glands and two pull handles.
  vent(k, [0, 0.44, 0.565], 0.8, 0.4, 0);
  for (const s of [-1, 1]) k.part("bare").tube([[s * 0.5, 0.3, 0.57], [s * 0.5, 0.3, 0.62], [s * 0.5, 0.6, 0.62], [s * 0.5, 0.6, 0.57]], 0.016, 7);
  k.part("cable").tube([[0.3, 0.2, -0.56], [0.34, 0.1, -0.66], [0.5, 0.04, -0.72]], 0.045, 8);
  // Screen housing, tilted to the operator; keys below it.
  k.part("black").slab(1.06, 0.62, 0.12, [0, 1.3, 0.1], [0, 0.6, 1], [0, 1, 0], 0.025);
  k.part("girder").slab(1.16, 0.06, 0.18, [0, 1.585, -0.05], [0, 0.6, 1], [0, 1, 0], 0.015);
  for (let i = 0; i < 9; i++) k.part("rubber").slab(0.07, 0.05, 0.03, [-0.36 + i * 0.09, 0.93, 0.47], [0, 1, 0.75], [0, 0.6, -1], 0.008);
  // The hoop: two insulators, a ring and its feed.
  for (const s of [-1, 1]) {
    k.part("girder").tube([[s * 0.6, 1.1, -0.32], [s * 0.6, 2.0, -0.32]], 0.045, 10);
    for (let i = 0; i < 4; i++) k.part("sheetWhite").lathe([[0.045, 0.05], [0.085, 0.02], [0.085, 0.0], [0.045, -0.01]], { axis: "y", segments: 14, at: [s * 0.6, 1.9 + i * 0.07, -0.32] });
  }
  k.part("bare").tube(Array.from({ length: 33 }, (_, i): V3 => [Math.cos((i / 32) * PI * 2) * 0.66, 2.42 + Math.sin((i / 32) * PI * 2) * 0.66, -0.32]), 0.05, 10);
  for (let i = 0; i < 8; i++) k.part("sheetOrange").box(0.14, 0.14, 0.15, { at: [Math.cos((i * PI) / 4 + 0.39) * 0.66, 2.42 + Math.sin((i * PI) / 4 + 0.39) * 0.66, -0.32], rot: [0, 0, (i * PI) / 4 + 0.39], bevel: 0.02 });
  return k.done();
}
/** One of the reactor's turning containment rings. */
export function coreRing(): Model {
  const k = new Kit(1, 2, SCALES, 0.03);
  k.part("bare").lathe([[1.0, 0.06], [1.12, 0.06], [1.14, 0.03], [1.14, -0.03], [1.12, -0.06], [1.0, -0.06]], { axis: "y", segments: 36, corner: 0.012, closed: true });
  for (let i = 0; i < 6; i++) {
    const a = (i * PI) / 3;
    k.part("sheetOrange").box(0.13, 0.2, 0.26, { at: [Math.cos(a) * 1.07, 0, Math.sin(a) * 1.07], rot: [0, -a, 0], bevel: 0.025 });
    k.glow(CYAN).box(0.02, 0.05, 0.14, { at: [Math.cos(a) * 0.995, 0, Math.sin(a) * 0.995], rot: [0, -a, 0], bevel: 0 });
  }
  return k.done();
}

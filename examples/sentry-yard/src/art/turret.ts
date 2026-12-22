// The sentry: an armoured tripod that stays put and a gun head that swings, painted from 32
// sides so a slow sweep reads as motion. Healthy, scarred and firing heads, and the wreck.

import { defineAnimation, defineDirectionalAnimation, defineDirections, definePoints } from "@blackiron-studio/engine/art";
import { type Mat, type Model, type V3, hex, mix, move, onScreen, sprite3, step, times, turnX, turnY, turnZ } from "./kit.ts";
import { blotch } from "./noise.ts";

const paint = (base: string): Mat => ({
  color: hex(base), spec: 0.24, gloss: 24, wear: 0.75, grain: 0.12,
  tex: (x, y, z, c) => {
    // Rain streaks and grime running down the plates.
    const s = blotch(x * 3 + y * 3, z * 0.7), d = step(0.55, 0.8, s);
    return mix(c, [0.2, 0.19, 0.18], d * 0.4);
  },
});
const ARMOUR = paint("#c3c7c4"), PLATE = paint("#8b9296"), HAZARD: Mat = {
  color: hex("#e8962e"), spec: 0.2, gloss: 20, wear: 0.7,
  tex: (x, y, z, c) => (((x + y * 0.6 + z) * 0.42 + 40) % 1 < 0.5 ? c : [0.1, 0.1, 0.11]),
};
const ORANGE = paint("#e0812a"), IRON: Mat = { color: hex("#4a5159"), spec: 0.5, gloss: 36, metal: 0.5, wear: 0.6 };
const BLACK: Mat = { color: hex("#24282d"), spec: 0.3, gloss: 28, wear: 0.35 };
const PISTON: Mat = { color: hex("#b7c0c8"), spec: 0.9, gloss: 60, metal: 1 };
const RUBBER: Mat = { color: hex("#1c1e21"), spec: 0.15, gloss: 14 };
const EYE: Mat = { color: hex("#ff4a30"), glow: 1 }, HOT: Mat = { color: hex("#ffd9a8"), glow: 1 }, AMBER: Mat = { color: hex("#ffb040"), glow: 0.9 };

/** Height of the head's pivot. */
const NECK = 16;
/** The barrels' ends, ahead of the pivot. */
const REACH = 21;

function base(m: Model): void {
  m.rod([0, 0, 0], [0, 0, 1.6], 11.5, 11, PLATE, 0.7);
  m.rod([0, 0, 1.4], [0, 0, 2.2], 9.4, 9.2, BLACK, 0.3);
  for (let i = 0; i < 3; i++) {
    m.in(turnZ(0.5 + (i * Math.PI * 2) / 3), (q) => {
      q.in(times(move(7.4, 0, 4.4), turnY(0.62)), (l) => l.block([0, 0, 0], [11.5, 4, 2.8], ARMOUR, { bevel: 0.7, chamfer: 0.7, axis: "x" }));
      q.in(times(move(7.6, 0, 6.1), turnY(0.62)), (l) => l.block([-0.6, 0, 0], [6.6, 2.4, 1], HAZARD, { bevel: 0.3 }));
      q.rod([4.4, 0, 10.6], [10.6, 0, 3.2], 0.85, 0.85, PISTON, 0.2);
      q.rod([4, 0, 11.2], [7.2, 0, 7.4], 1.35, 1.35, IRON, 0.3);
      q.block([12.2, 0, 1.2], [6, 6.4, 2.2], PLATE, { bevel: 0.7, top: [0.7, 0.72] });
      for (const s of [-1, 1]) q.rod([12.6, s * 2.2, 1.8], [12.6, s * 2.2, 2.9], 0.7, 0.6, IRON, 0.2);
    });
  }
  m.rod([0, 0, 2], [0, 0, 12.6], 4.7, 4, IRON, 0.5);
  m.rod([0, 0, 5.4], [0, 0, 7.4], 5.6, 5.6, ORANGE, 0.5);
  m.rod([0, 0, 12.4], [0, 0, 15], 6.6, 7.2, PLATE, 0.6);
  for (const y of [-1, 1]) m.limb([-3, y * 3.4, 12.6], [-6.6, y * 5.6, 2.4], 0.75, 0.75, RUBBER);
}

/** The gun head, facing +x, about its pivot. */
function head(m: Model, o: { kick?: number; hurt?: boolean; dead?: boolean } = {}): void {
  const kick = o.kick ?? 0;
  m.rod([0, 0, -1.2], [0, 0, 1], 6, 6, BLACK, 0.4);
  // Hull: a wedge-nosed block with side pods.
  m.block([-1.6, 0, 5.2], [14.5, 11, 8.6], ARMOUR, { bevel: 0.8, chamfer: 1.8, axis: "x", front: [0.86, 0.8] });
  if (!o.hurt) m.block([6, 0, 5.4], [5.4, 9.6, 7], ARMOUR, { bevel: 0.7, front: [0.66, 0.52] });
  else {
    m.block([4.6, 1, 5], [4, 7, 5.6], IRON, { bevel: 0.6, front: [0.7, 0.6] });
    m.in(times(move(5.6, -3.6, 4), turnX(0.5)), (q) => q.block([0, 0, 0], [4, 1, 4.4], ARMOUR, { bevel: 0.3 }));
  }
  m.block([-2, 0, 9.7], [8.6, 5.6, 1.2], HAZARD, { bevel: 0.4 });
  m.block([-9.4, 0, 5.4], [3, 7.6, 6], PLATE, { bevel: 0.8 });
  for (const y of [-2, 0, 2]) m.block([-11, y, 5.4], [0.8, 1.1, 4.2], BLACK, { bevel: 0.2 });
  // Trunnions and barrels: one pair, one above the other on each side.
  for (const s of [-1, 1]) {
    m.block([1.4, s * 7, 4.6], [8.6, 3.4, 6], PLATE, { bevel: 0.7, chamfer: 1, axis: "x", front: [0.9, 0.7] });
    m.block([1.8, s * 8.8, 4.8], [4.6, 0.5, 2.4], ORANGE, { bevel: 0.2 });
    m.rod([4, s * 7 - 0, 4.6], [9.6 - kick * 0.4, s * 7, 4.6], 1.9, 1.7, IRON, 0.4);
    m.rod([8, s * 7, 4.6], [REACH - 3 - kick, s * 7, 4.6], 1.05, 1.05, PISTON, 0.2);
    m.rod([REACH - 4.4 - kick, s * 7, 4.6], [REACH - kick, s * 7, 4.6], 1.65, 1.65, BLACK, 0.4);
    if (kick > 0) m.rod([REACH - 4.2 - kick, s * 7, 4.6], [REACH - 1.4 - kick, s * 7, 4.6], 1.72, 1.72, { ...HOT, color: hex("#ff8a40"), glow: 0.7 }, 0.2);
    m.limb([-4, s * 5.6, 3], [0, s * 7.4, 1.6], 0.8, 0.8, RUBBER);
  }
  // The eye, hooded, with a searchlight beside it.
  const lens = o.dead ? RUBBER : EYE;
  m.rod([8, 0, 6.2], [9.8, 0, 6.2], 2.7, 2.5, BLACK, 0.5);
  m.ball([9.5, 0, 6.2], [1, 1.9, 1.9], lens);
  if (!o.dead) m.ball([10.2, 0.2, 6.6], [0.5, 0.7, 0.7], HOT);
  m.block([8.2, 0, 9], [3.6, 5, 0.8], PLATE, { bevel: 0.3 });
  // Sensor mast and beacon.
  m.rod([-5.4, 3, 9], [-5.4, 3, 13.6], 0.5, 0.4, IRON, 0.1);
  m.ball([-5.4, 3, 14.2], 1, o.dead ? RUBBER : AMBER);
  m.rod([-6, -3, 9.4], [-6, -3, 11], 1.7, 1.5, BLACK, 0.4);
}

const VIEWS = Array.from({ length: 32 }, (_, i) => String(i / 4));
const angle = (v: string) => (Number(v) * Math.PI) / 4;
const up = move(0, 0, NECK);
const views: Record<string, number> = {};
for (const v of VIEWS) {
  const a = angle(v), face = turnZ(a);
  const [sx, sy] = onScreen([Math.cos(a), Math.sin(a), 0]);
  views[v] = Math.atan2(sy, sx);
  const add = (name: string, o: Parameters<typeof head>[1], soot = 0) => {
    sprite3(name, (m) => m.in(times(up, face), (q) => head(q, o)), { density: 2.5, reach: 4, soot });
    const at = (x: number, y: number): [number, number] => onScreen([Math.cos(a) * x - Math.sin(a) * y, Math.sin(a) * x + Math.cos(a) * y, NECK + 4.6]);
    definePoints(name, { muzzle: at(REACH + 1, 0), left: at(REACH + 1, 7), right: at(REACH + 1, -7), eye: onScreen([Math.cos(a) * 10, Math.sin(a) * 10, NECK + 6.2]) });
  };
  add(`sentry.${v}`, {});
  add(`sentry.${v}.fire`, { kick: 3.6 });
  if (Number(v) % 0.5 === 0) add(`sentry.${v}.hurt`, { hurt: true }, 0.75);
}
defineDirections("sentry", { views, deadZone: 0.02 });
const half = (v: string) => String(Math.floor(Number(v) * 2) / 2);
defineDirectionalAnimation("sentry.idle", { directions: "sentry", frames: (v) => [`sentry.${v}`] });
defineDirectionalAnimation("sentry.fire", { directions: "sentry", frames: (v) => [`sentry.${v}.fire`, `sentry.${v}`], fps: 12, loop: false });
defineDirectionalAnimation("sentry.hurt", { directions: "sentry", frames: (v) => [`sentry.${half(v)}.hurt`] });

sprite3("sentry.base", base, { density: 2.5, ground: 5 });
sprite3("sentry.base.wreck", (m) => { base(m); }, { density: 2.5, ground: 5, soot: 1 });
// The wreck: the head has torn loose and hangs over the legs, one barrel bent, plates about.
sprite3("sentry.wreck", (m) => {
  m.in(times(move(2.6, 2.4, NECK - 3.4), times(turnZ(0.9), times(turnX(0.5), turnY(0.62)))), (q) => head(q, { hurt: true, dead: true }));
  const bits: [V3, V3, number][] = [[[15, -7, 0.8], [5, 4, 0.9], 0.6], [[-13, 9, 0.7], [6, 3, 0.8], 2.1], [[6, 17, 0.9], [3.4, 3, 1.6], 1.2], [[-9, -13, 0.6], [4, 2.4, 1], 0.3]];
  for (const [c, s, r] of bits) m.in(times(move(...c), turnZ(r)), (q) => q.block([0, 0, 0], s, PLATE, { bevel: 0.3 }));
  m.limb([3, 1, 10], [11, 9, 1.4], 0.6, 0.6, RUBBER);
}, { density: 2.5, ground: 6, soot: 1 });
defineAnimation("sentry.dead", ["sentry.wreck"], 1, false);


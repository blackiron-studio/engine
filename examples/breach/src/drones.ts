// The station's security drones. Drone space: forward -z, hovering at its centre; about 2.2 m across
// the rotor ducts. Each is a set of chunks that hold together while it flies: armour is shot off as
// it takes damage, and the rest comes apart when it is destroyed.

import { AMBER } from "./guns.ts";
import { Kit, type Model, type V2, type V3 } from "./sculpt.ts";
import { mirrorOutline as mirror } from "@blackiron-studio/engine/three";

export interface DroneModel {
  /** The pieces: geometry in drone space, the point each tumbles about and its rough size. */
  chunks: { model: Model; center: V3; radius: number }[];
  /** Which chunks are armour, in the order they are shot off. */
  armour: number[];
  /** One set of blades, mounted at each duct and spun there. */
  blades: Model;
  ducts: { at: V3; scale: number }[];
  /** Where the glowing eye sits, and its size. */
  eye: { at: V3; scale: V3 };
  /** Running lights. */
  lights: V3[];
  /** The tips of the twin barrels. */
  muzzles: V3[];
}

const PI = Math.PI,
  RED = 0xff1a0e;
const stud = (k: Kit, at: V3, r = 0.014) => k.part("steel").lathe([[0, r * 0.7], [r * 0.6, r * 0.6], [r, r * 0.2], [r, -r], [0, -r]], { axis: "y", segments: 8, at });

/** A ducted fan at the end of an arm: lipped ring, stator vanes, motor and a light on its rim. */
function fan(k: Kit, at: V3, r: number, heavy: boolean): void {
  const dark = k.part("hullDark"),
    hull = k.part(heavy ? "armour" : "hullLight"),
    s = r / 0.38;
  dark.lathe([[0.285 * s, -0.085], [0.285 * s, 0.05], [0.3 * s, 0.082], [0.335 * s, 0.092], [0.365 * s, 0.07], [0.372 * s, 0.0], [0.355 * s, -0.09], [0.32 * s, -0.105]], { axis: "y", segments: 24, corner: 0.006, closed: true, at });
  // Two armour bands over the outside, with a gap front and back.
  for (const side of [-1, 1])
    hull.extrude(
      Array.from({ length: 7 }, (_, i): V2 => {
        const a = (i / 6 - 0.5) * 2.1;
        return [side * Math.cos(a) * 0.402 * s, Math.sin(a) * 0.402 * s];
      }).concat(
        Array.from({ length: 7 }, (_, i): V2 => {
          const a = (0.5 - i / 6) * 2.1;
          return [side * Math.cos(a) * 0.372 * s, Math.sin(a) * 0.372 * s];
        }),
      ),
      0.1,
      { axis: "y", bevel: 0.008, corner: 0.004, at: [at[0], at[1] - 0.006, at[2]] },
    );
  for (let i = 0; i < 3; i++) k.part("mech").box(0.58 * s, 0.026, 0.02, { at: [at[0], at[1] - 0.07, at[2]], rot: [0, (i * PI) / 3 + 0.3, 0], bevel: 0.004 });
  k.part("mech").lathe([[0, 0.045], [0.03, 0.045], [0.055, 0.025], [0.06, -0.05], [0.04, -0.095], [0, -0.105]], { axis: "y", segments: 18, corner: 0.006, at });
}

export function drone(heavy: boolean): DroneModel {
  const uv = 1.6,
    K = () => new Kit(uv, 3);
  const body = K(),
    head = K(),
    pod = K(),
    mast = K(),
    chunks: DroneModel["chunks"] = [],
    armour: number[] = [];
  const add = (k: Kit, center: V3, radius: number) => chunks.push({ model: k.done(), center, radius }) - 1;
  const main = heavy ? "armour" : "hullLight",
    B = heavy ? 1.12 : 1;

  // ---------------------------------------------------------------- fuselage
  // A wedge: blunt prow, flat back, machinery showing between the plates.
  const mech = body.part("mech"),
    dark = body.part("hullDark");
  dark.extrude([[-0.46, -0.13], [-0.3, -0.24], [0.2, -0.26], [0.42, -0.13], [0.45, 0.02], [0.3, 0.17], [-0.16, 0.23], [-0.42, 0.14]], 0.5 * B, { axis: "x", bevel: 0.05, corner: 0.03 });
  mech.box(0.6 * B, 0.13, 0.5, { at: [0, 0.0, 0.05], bevel: 0.02 });
  for (const s of [-1, 1]) {
    for (let i = 0; i < 5; i++) mech.box(0.05, 0.16, 0.028, { at: [s * 0.285 * B, 0.0, 0.27 - i * 0.07], bevel: 0.006 });
    mech.tube([[s * 0.2, 0.12, 0.33], [s * 0.3 * B, 0.08, 0.22], [s * 0.32 * B, -0.04, 0.05], [s * 0.26, -0.16, -0.16]], 0.018, 8);
    body.part("cable").tube([[s * 0.14, 0.2, 0.3], [s * 0.24, 0.17, 0.12], [s * 0.27, 0.06, -0.1], [s * 0.2, -0.05, -0.3]], 0.011, 6);
  }
  // Hot core and thruster grille at the back: what the armour hides.
  for (let i = 0; i < 4; i++) body.glow(0xff5a24).box(0.3 - i * 0.03, 0.012, 0.006, { at: [0, 0.075 - i * 0.045, 0.457 - Math.abs(i - 1.5) * 0.006], bevel: 0 });
  for (let i = 0; i < 5; i++) mech.box(0.38, 0.012, 0.03, { at: [0, 0.1 - i * 0.045, 0.462], bevel: 0.003, rot: [0.4, 0, 0] });
  for (const s of [-1, 1]) body.glow(0xff5a24).box(0.006, 0.05, 0.16, { at: [s * 0.302 * B, 0.075, 0.1], bevel: 0 });
  // Belly keel.
  body.part(main).extrude([[-0.3, -0.27], [0.16, -0.29], [0.33, -0.2], [0.3, -0.17], [0.14, -0.235], [-0.3, -0.225]], 0.34 * B, { axis: "x", bevel: 0.014, corner: 0.012 });

  // ---------------------------------------------------------------- sensor head
  const cup = head.part("hullDark");
  const eyeZ = heavy ? -0.6 : -0.55;
  cup.lathe([[0.1, 0.1], [0.115, 0.13], [0.15, 0.13], [0.175, 0.105], [0.18, 0.0], [0.16, -0.1], [0.0, -0.1]], { axis: "z", segments: 28, corner: 0.006, at: [0, -0.02, eyeZ + 0.1] });
  head.part("steel").lathe([[0.098, 0.112], [0.104, 0.137], [0.118, 0.137], [0.122, 0.112]], { axis: "z", segments: 28, corner: 0.004, closed: true, at: [0, -0.02, eyeZ + 0.1] });
  // An iris over the lens: a ring and six blades.
  head.part("hullDark").lathe([[0.05, 0.028], [0.058, 0.03], [0.06, 0.02], [0.052, 0.016]], { axis: "z", segments: 24, closed: true, at: [0, -0.02, eyeZ - 0.052] });
  for (let i = 0; i < 6; i++) {
    const a = (i * PI) / 3 + 0.26;
    head.part("hullDark").box(0.05, 0.008, 0.014, { at: [Math.cos(a) * 0.079, -0.02 + Math.sin(a) * 0.079, eyeZ - 0.066], rot: [0, 0, a], bevel: 0.002 });
  }
  // Brow and jaw: an angular mask round the eye.
  const mask = head.part(main);
  mask.extrude([[-0.23, 0.02], [-0.17, 0.13], [-0.06, 0.18], [0.06, 0.18], [0.17, 0.13], [0.23, 0.02], [0.165, 0.045], [0.12, 0.105], [0.05, 0.135], [-0.05, 0.135], [-0.12, 0.105], [-0.165, 0.045]], 0.16, { axis: "z", bevel: 0.012, corner: 0.01, at: [0, -0.02, eyeZ + 0.1] });
  mask.extrude([[-0.2, -0.05], [-0.13, -0.16], [0.13, -0.16], [0.2, -0.05], [0.15, -0.065], [0.09, -0.125], [-0.09, -0.125], [-0.15, -0.065]], 0.13, { axis: "z", bevel: 0.01, corner: 0.01, at: [0, -0.02, eyeZ + 0.11] });
  for (const s of [-1, 1]) {
    head.part("steel").lathe([[0, 0.02], [0.02, 0.02], [0.026, 0.012], [0.026, -0.05], [0, -0.05]], { axis: "z", segments: 14, corner: 0.003, at: [s * 0.2, -0.045, eyeZ + 0.06] });
    head.glow(RED).lathe([[0, 0.0212], [0.016, 0.0212]], { axis: "z", segments: 12, at: [s * 0.2, -0.045, eyeZ + 0.06] });
  }

  // ---------------------------------------------------------------- arms and fans
  const sides = [K(), K()];
  const R = heavy ? 0.36 : 0.38;
  const spots: V3[] = heavy ? [[-0.86, 0.02, -0.42], [0.86, 0.02, -0.42], [-0.86, 0.06, 0.46], [0.86, 0.06, 0.46]] : [[-0.88, 0.03, 0.04], [0.88, 0.03, 0.04]];
  for (const [i, k] of sides.entries()) {
    const right = i === 1,
      o = (p: V2[]) => (right ? p : mirror(p));
    const arm = k.part(main),
      kd = k.part("hullDark");
    if (heavy) {
      kd.extrude(o([[0.24, -0.14], [0.58, 0.24], [0.58, 0.36], [0.24, 0.12]]), 0.09, { axis: "y", bevel: 0.014, corner: 0.02, at: [0, 0.02, 0] });
      kd.extrude(o([[0.24, -0.2], [0.56, -0.34], [0.58, -0.2], [0.24, 0.02]]), 0.09, { axis: "y", bevel: 0.014, corner: 0.02, at: [0, 0.03, 0] });
      arm.extrude(o([[0.27, -0.2], [0.44, -0.24], [0.52, -0.1], [0.52, 0.08], [0.44, 0.22], [0.27, 0.17]]), 0.06, { axis: "y", bevel: 0.014, corner: 0.02, at: [0, 0.1, 0] });
    } else {
      kd.extrude(o([[0.22, -0.17], [0.55, -0.1], [0.55, 0.07], [0.22, 0.16]]), 0.085, { axis: "y", bevel: 0.012, corner: 0.02 });
      arm.extrude(o([[0.25, -0.13], [0.47, -0.085], [0.52, -0.03], [0.52, 0.03], [0.47, 0.06], [0.25, 0.12]]), 0.05, { axis: "y", bevel: 0.01, corner: 0.015, at: [0, 0.055, 0] });
      k.part("armourRed").box(0.028, 0.0525, 0.13, { at: [(right ? 1 : -1) * 0.41, 0.0565, 0.012], bevel: 0.004 });
    }
    for (const at of spots.filter((p) => p[0] > 0 === right)) {
      fan(k, at, R, heavy);
      stud(k, [at[0] * (1 - 0.5 / 0.88 * 0.72), at[1] + 0.06, at[2]]);
    }
    // Hydraulic brace under the arm.
    const sx = right ? 1 : -1;
    k.part("steel").tube([[sx * 0.24, -0.16, 0.06], [sx * 0.52, -0.05, 0.05]], 0.014, 8);
    k.part("mech").tube([[sx * 0.24, -0.16, 0.06], [sx * 0.38, -0.105, 0.055]], 0.023, 8);
  }

  // ---------------------------------------------------------------- twin guns
  const py = heavy ? -0.37 : -0.35;
  pod.part("hullDark").extrude([[-0.12, py - 0.055], [0.18, py - 0.055], [0.24, py], [0.21, py + 0.06], [-0.1, py + 0.06]], 0.23, { axis: "x", bevel: 0.014, corner: 0.02 });
  pod.part("mech").box(0.09, 0.1, 0.13, { at: [0, py + 0.09, 0.02], bevel: 0.01 });
  for (const x of [-0.075, 0.075]) {
    pod.part("steel").lathe([[0, 0.47], [0.014, 0.47], [0.014, 0.49], [0.026, 0.49], [0.026, 0.43], [0.02, 0.424], [0.02, 0.18], [0, 0.18]], { axis: "z", segments: 14, corner: 0.003, at: [x, py, 0] });
    for (let i = 0; i < 3; i++) pod.part("gunmetal").lathe([[0.02, 0.36 - i * 0.045], [0.031, 0.36 - i * 0.045], [0.031, 0.336 - i * 0.045], [0.02, 0.336 - i * 0.045]], { axis: "z", segments: 14, corner: 0.002, at: [x, py, 0] });
  }

  // ---------------------------------------------------------------- mast
  mast.part("hullDark").box(0.09, 0.05, 0.12, { at: [0.1, 0.235, 0.22], bevel: 0.012 });
  mast.part("mech").tube([[0.1, 0.24, 0.24], [0.1, 0.42, 0.27], [0.1, 0.56, 0.31]], [0.009, 0.007, 0.004], 6);
  mast.part("mech").tube([[-0.02, 0.24, 0.26], [-0.02, 0.4, 0.29]], [0.008, 0.004], 6);

  add(body, [0, -0.02, 0], 0.42);
  add(head, [0, -0.02, eyeZ + 0.1], 0.2);
  add(sides[0], [-0.8, 0.02, 0], 0.36);
  add(sides[1], [0.8, 0.02, 0], 0.36);
  add(pod, [0, py, -0.08], 0.16);
  add(mast, [0.08, 0.36, 0.24], 0.07);

  // ---------------------------------------------------------------- armour, shot off in this order
  const shell = (s: number) => {
    // Back plates: a faceted half-shell on each shoulder.
    const k = K(),
      p = k.part(main);
    p.extrude([[-0.44, 0.13], [-0.18, 0.25], [0.24, 0.2], [0.42, 0.08], [0.45, 0.045], [0.26, 0.15], [-0.16, 0.2], [-0.42, 0.09]], 0.25 * B, { axis: "x", bevel: 0.012, corner: 0.012, at: [s * 0.136 * B, 0.024, 0] });
    p.extrude([[-0.36, -0.06], [-0.4, 0.09], [-0.17, 0.19], [0.24, 0.14], [0.36, 0.02], [0.26, -0.05], [0.0, -0.09]], 0.032, { axis: "x", bevel: 0.01, corner: 0.02, at: [s * 0.325 * B, 0, 0], rot: [0, 0, s * 0.16] });
    k.part("armourRed").extrude([[-0.17, 0.2525], [-0.09, 0.2425], [-0.09, 0.2385], [-0.17, 0.2485]], 0.2 * B, { axis: "x", bevel: 0.0008, at: [s * 0.136 * B, 0.025, 0] });
    for (const [z, y] of [[-0.34, 0.145], [0.1, 0.262], [0.37, 0.195]]) stud(k, [s * 0.22 * B, y + 0.022, z], 0.012);
    armour.push(add(k, [s * 0.2, 0.18, 0.02], 0.2));
  };
  shell(-1);
  shell(1);
  if (heavy)
    for (const s of [1, -1]) {
      // Frontal shields, thick and scarred, either side of the eye.
      const k = K();
      k.part("armour").extrude([[0.17, -0.3], [0.5, -0.24], [0.62, -0.02], [0.52, 0.26], [0.22, 0.32], [0.27, 0.08], [0.24, -0.1]].map(([a, b]): V2 => [s * a, b]), 0.06, { axis: "z", bevel: 0.016, corner: 0.02, at: [0, 0, -0.52], rot: [0, -s * 0.24, 0] });
      k.part("armourRed").extrude([[0.33, -0.27], [0.4, -0.258], [0.45, 0.275], [0.37, 0.29]].map(([a, b]): V2 => [s * a, b]), 0.064, { axis: "z", bevel: 0.004, at: [0, 0, -0.52], rot: [0, -s * 0.24, 0] });
      k.part("mech").box(0.16, 0.05, 0.16, { at: [s * 0.36, 0.04, -0.4], bevel: 0.01 });
      armour.push(add(k, [s * 0.4, 0, -0.56], 0.3));
    }

  // Blades: five curved ones round a hub.
  const kb = K(),
    blade = kb.part("hullDark");
  for (let i = 0; i < 5; i++) blade.extrude([[0.04, -0.02], [0.17, -0.052], [0.275, -0.045], [0.28, 0.0], [0.17, 0.012], [0.04, 0.022]], 0.008, { axis: "y", bevel: 0.002, corner: 0.006, rot: [0.0, (i * PI * 2) / 5, 0] });
  kb.glow(heavy ? AMBER : RED).lathe([[0, 0.052], [0.02, 0.05]], { axis: "y", segments: 10 });
  return {
    chunks,
    armour,
    blades: kb.done(),
    ducts: spots.map((at) => ({ at, scale: R / 0.38 })),
    eye: { at: [0, -0.02, eyeZ - 0.02], scale: heavy ? [0.105, 0.105, 0.05] : [0.1, 0.1, 0.05] },
    lights: [
      ...spots.map(([x, y, z]): V3 => [x + Math.sign(x) * 0.4 * (R / 0.38), y, z]),
      [0.1, 0.57, 0.31],
    ],
    muzzles: [
      [-0.075, py, -0.52],
      [0.075, py, -0.52],
    ],
  };
}

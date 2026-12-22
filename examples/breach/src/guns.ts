// The two first-person guns, their moving parts and the gloved hands that hold them. Gun space: x
// right, y up, forward -z; side outlines are (forward, up) and extruded across. Metres.

import type { Geometry3D } from "@blackiron-studio/engine/three";
import { Kit, type Model, type Sculpt, type V2, type V3, blend, limb, solid } from "./sculpt.ts";

export const CYAN = 0x5ff3d8;
export const AMBER = 0xffb347;
export const RED = 0xff4b3e;
/** Heat glow behind the vents: a colour of its own, so the presentation can give it its own material. */
export const HEAT = 0xff6a22;

/** The rifle's ammunition read-out: its centre and the way it faces (a unit vector). */
export const READOUT: { at: V3; dir: V3 } = { at: [-0.043, 0.032, 0.088], dir: [-0.451, 0.41, 0.793] };

const PI = Math.PI;

/** A socket-head bolt facing +x (side 1) or -x (side -1). */
function bolt(k: Kit, x: number, u: number, f: number, r = 0.0045): void {
  const s = Math.sign(x) as 1 | -1,
    rot: V3 = s > 0 ? [0, 0, 0] : [0, PI, 0];
  k.part("steel").lathe([[0, 0.0012], [r * 0.45, 0.0012], [r * 0.5, 0.003], [r * 0.85, 0.003], [r, 0.0018], [r, -0.001], [0, -0.001]], { axis: "x", segments: 10, at: [x, u, -f], rot });
}
/** A flat plate on both sides of the gun, drawn as a side outline. */
const plates = (s: Sculpt, outline: readonly V2[], x: number, t: number, bevel = 0.0015, corner = 0.003) => {
  for (const d of [-1, 1]) s.extrude(outline, t, { axis: "x", bevel, corner, at: [d * x, 0, 0] });
};
const rect = (f0: number, u0: number, f1: number, u1: number): V2[] => [[f0, u0], [f1, u0], [f1, u1], [f0, u1]];

/** Pistol grip, trigger guard and trigger, shared by both guns. */
function grip(k: Kit): void {
  const poly = k.part("polymer"),
    rub = k.part("rubber");
  poly.extrude([[-0.062, -0.235], [-0.03, -0.246], [0.012, -0.236], [0.034, -0.165], [0.052, -0.1], [0.052, -0.082], [-0.028, -0.082], [-0.034, -0.12]], 0.044, { axis: "x", bevel: 0.009, corner: 0.01 });
  for (let i = 0; i < 6; i++) rub.box(0.0465, 0.006, 0.05, { at: [0, -0.125 - i * 0.018, 0.0 + i * 0.0055], bevel: 0.0025, rot: [-0.28, 0, 0] });
  poly.extrude([[-0.066, -0.252], [0.014, -0.243], [0.012, -0.234], [-0.064, -0.236]], 0.048, { axis: "x", bevel: 0.003 });
  // Guard: a bent strip.
  const g = k.part("gunmetal");
  g.extrude([[0.046, -0.146], [0.112, -0.146], [0.13, -0.13], [0.136, -0.09], [0.128, -0.09], [0.122, -0.126], [0.108, -0.139], [0.05, -0.139]], 0.016, { axis: "x", bevel: 0.0025, corner: 0.003 });
  k.part("steel").extrude([[0.078, -0.09], [0.092, -0.09], [0.088, -0.112], [0.094, -0.126], [0.086, -0.129], [0.077, -0.112]], 0.009, { axis: "x", bevel: 0.002 });
}
/** An accessory rail from f0 to f1 with its base at height u. */
function rail(k: Kit, f0: number, f1: number, u: number, w = 0.022): void {
  const g = k.part("gunmetal");
  g.extrude(rect(f0, u - 0.004, f1, u + 0.004), w * 0.8, { axis: "x", bevel: 0.0012 });
  const n = Math.floor((f1 - f0) / 0.0105);
  for (let i = 0; i < n; i++) g.box(w, 0.0052, 0.0056, { at: [0, u + 0.0064, -(f0 + 0.005 + i * 0.0105)], bevel: 0.0012 });
}

/** The AR-04 pulse rifle. */
export function pulseRifle(): Model {
  const k = new Kit(7, 6),
    g = k.part("gunmetal"),
    cer = k.part("ceramic"),
    poly = k.part("polymer"),
    st = k.part("steel"),
    dark = k.part("void"),
    or = k.part("orange");
  // Upper receiver with ceramic side armour, split by seams.
  g.extrude([[-0.115, -0.014], [0.3, -0.014], [0.3, 0.05], [-0.075, 0.05], [-0.115, 0.03]], 0.05, { axis: "x", bevel: 0.006, corner: 0.007 });
  plates(cer, [[-0.098, -0.006], [0.062, -0.006], [0.062, 0.044], [-0.066, 0.044], [-0.098, 0.027]], 0.0265, 0.007, 0.0022, 0.005);
  plates(cer, [[0.156, -0.006], [0.292, -0.006], [0.292, 0.03], [0.276, 0.044], [0.156, 0.044]], 0.0265, 0.007, 0.0022, 0.005);
  // The bolt's slot between the plates.
  plates(dark, rect(0.064, 0.014, 0.154, 0.032), 0.0246, 0.002, 0.0002, 0);
  plates(g, rect(0.066, -0.006, 0.152, 0.009), 0.0262, 0.005, 0.0012);
  plates(g, rect(0.066, 0.037, 0.152, 0.044), 0.0262, 0.005, 0.0012);
  // Seam lines and a scored panel on the rear plate.
  plates(dark, rect(-0.03, -0.005, -0.0285, 0.0435), 0.0296, 0.0012, 0.0001, 0);
  plates(dark, rect(0.224, -0.005, 0.2255, 0.0435), 0.0296, 0.0012, 0.0001, 0);
  for (const x of [-0.0302, 0.0302]) for (const [f, u] of [[-0.084, 0.003], [-0.056, 0.036], [0.052, 0.003], [0.052, 0.036], [0.166, 0.003], [0.166, 0.036], [0.283, 0.003], [0.264, 0.036]]) bolt(k, x, u, f, 0.0036);
  // Lower receiver, magazine well and controls.
  g.extrude([[-0.115, -0.082], [0.104, -0.082], [0.118, -0.118], [0.248, -0.118], [0.262, -0.05], [0.262, -0.012], [-0.115, -0.012]], 0.042, { axis: "x", bevel: 0.005, corner: 0.007 });
  g.extrude([[0.112, -0.13], [0.254, -0.13], [0.258, -0.106], [0.116, -0.106]], 0.054, { axis: "x", bevel: 0.005, corner: 0.004 });
  plates(poly, [[0.126, -0.1], [0.24, -0.1], [0.248, -0.05], [0.248, -0.026], [0.126, -0.026]], 0.0215, 0.004, 0.0014, 0.005);
  for (let i = 0; i < 4; i++) plates(g, rect(0.14 + i * 0.026, -0.092, 0.152 + i * 0.026, -0.036), 0.0238, 0.003, 0.0012, 0.003);
  for (const d of [-1, 1]) {
    // Selector: a drum with a lever, and its three marks.
    st.lathe([[0, 0.006], [0.0085, 0.006], [0.0095, 0.004], [0.0095, -0.002], [0, -0.002]], { axis: "x", segments: 16, at: [d * 0.021, -0.038, -0.022], rot: d > 0 ? [0, 0, 0] : [0, PI, 0] });
    st.box(0.004, 0.006, 0.026, { at: [d * 0.0275, -0.036, -0.034], bevel: 0.0015, rot: [0.18, 0, 0] });
    g.lathe([[0, 0.005], [0.011, 0.005], [0.012, 0.002], [0.012, -0.002], [0, -0.002]], { axis: "x", segments: 14, at: [d * 0.0205, -0.062, -0.098], rot: d > 0 ? [0, 0, 0] : [0, PI, 0] });
    for (const f of [-0.092, 0.012, 0.098]) bolt(k, d * 0.0215, f === 0.098 ? -0.024 : -0.026, f, 0.004);
    or.box(0.0012, 0.0035, 0.007, { at: [d * 0.0214, -0.021, -0.012], bevel: 0.0002 });
  }
  // Rail over the whole top.
  rail(k, -0.07, 0.565, 0.054);
  // Handguard: an eight-sided polymer tunnel inside a ceramic shell, slotted over the coil.
  const oct = (w: number, h: number, c: number, y: number): V2[] => [[-w + c, y - h], [w - c, y - h], [w, y - h + c], [w, y + h - c], [w - c, y + h], [-w + c, y + h], [-w, y + h - c], [-w, y - h + c]];
  poly.extrude(oct(0.0265, 0.036, 0.013, 0.012), 0.268, { axis: "z", bevel: 0.004, corner: 0.002, at: [0, 0, -0.436] });
  g.extrude(oct(0.0295, 0.039, 0.014, 0.012), 0.016, { axis: "z", bevel: 0.003, corner: 0.002, at: [0, 0, -0.309] });
  g.extrude(oct(0.0295, 0.039, 0.014, 0.012), 0.02, { axis: "z", bevel: 0.003, corner: 0.002, at: [0, 0, -0.562] });
  for (const d of [-1, 1])
    for (let i = 0; i < 6; i++) {
      const z = -(0.338 + i * 0.037);
      // Two rows of slots with the coil's glow deep inside.
      dark.box(0.0016, 0.013, 0.026, { at: [d * 0.0265, 0.014, z], bevel: 0.0004 });
      k.glow(HEAT).box(0.0018, 0.0042, 0.02, { at: [d * 0.0266, 0.014, z], bevel: 0 });
      cer.box(0.0035, 0.0105, 0.03, { at: [d * 0.0272, 0.0285, z], bevel: 0.0014 });
      dark.box(0.013, 0.013, 0.02, { at: [d * 0.0205, 0.0412, z], bevel: 0.0004, rot: [0, 0, -d * PI / 4] });
      cer.box(0.0035, 0.009, 0.03, { at: [d * 0.0272, -0.0015, z], bevel: 0.0014 });
      poly.box(0.006, 0.004, 0.03, { at: [d * 0.0215, -0.0205, z], bevel: 0.0014, rot: [0, 0, d * PI / 4] });
    }
  or.box(0.056, 0.0105, 0.007, { at: [0, 0.0285, -0.547], bevel: 0.001 });
  // Barrel: gas block, fluted tube and a four-port brake.
  st.lathe([[0.0, 0.705], [0.0115, 0.705], [0.0115, 0.6], [0.015, 0.596], [0.015, 0.572], [0, 0.572]], { axis: "z", segments: 20, corner: 0.0015, at: [0, 0.012, 0] });
  g.lathe([[0.0085, 0.6], [0.019, 0.6], [0.021, 0.594], [0.021, 0.578], [0.019, 0.572], [0, 0.572]], { axis: "z", segments: 20, corner: 0.0015, at: [0, 0.012, 0] });
  st.lathe([[0.007, 0.79], [0.0175, 0.79], [0.0205, 0.784], [0.0205, 0.708], [0.016, 0.698], [0.0, 0.698]], { axis: "z", segments: 20, corner: 0.0015, at: [0, 0.012, 0] });
  dark.lathe([[0, 0.7905], [0.0072, 0.7905]], { axis: "z", segments: 14, at: [0, 0.012, 0] });
  for (let i = 0; i < 4; i++) {
    dark.box(0.0425, 0.012, 0.0085, { at: [0, 0.012, -(0.719 + i * 0.0165)], bevel: 0.002 });
    dark.box(0.012, 0.0425, 0.0085, { at: [0, 0.012, -(0.719 + i * 0.0165)], bevel: 0.002 });
  }
  // Folded front sight and a weapon light with its cable.
  // The post carries a lit bead: with the rear notch it draws the eye down the barrel to the crosshair.
  g.box(0.02, 0.009, 0.03, { at: [0, 0.066, -0.528], bevel: 0.002 });
  g.box(0.004, 0.022, 0.006, { at: [0, 0.078, -0.53], bevel: 0.001 });
  k.glow(CYAN).box(0.005, 0.005, 0.003, { at: [0, 0.088, -0.526], bevel: 0 });
  for (const d of [-1, 1]) {
    g.box(0.007, 0.02, 0.01, { at: [d * 0.0105, 0.072, 0.052], bevel: 0.0015 });
    k.glow(CYAN).box(0.003, 0.003, 0.002, { at: [d * 0.0105, 0.077, 0.0575], bevel: 0 });
  }
  // A painted band and a bright collar mark the muzzle end.
  or.lathe([[0.0118, 0.69], [0.0152, 0.69], [0.0152, 0.664], [0.0118, 0.664]], { axis: "z", segments: 18, corner: 0.001, at: [0, 0.012, 0] });
  const L: V3 = [-0.041, 0.034, 0];
  g.lathe([[0, 0.585], [0.0125, 0.585], [0.0145, 0.58], [0.0145, 0.555], [0.0115, 0.549], [0.0115, 0.5], [0.0095, 0.494], [0, 0.494]], { axis: "z", segments: 18, corner: 0.0012, at: L });
  for (let i = 0; i < 4; i++) g.lathe([[0.011, 0.5385 - i * 0.006], [0.0128, 0.5385 - i * 0.006], [0.0128, 0.536 - i * 0.006], [0.011, 0.536 - i * 0.006]], { axis: "z", segments: 18, at: L });
  k.glow(CYAN).lathe([[0.0, 0.5855], [0.0105, 0.5855]], { axis: "z", segments: 16, at: L });
  poly.box(0.016, 0.014, 0.026, { at: [-0.03, 0.036, -0.525], bevel: 0.002 });
  k.part("cable").tube([[-0.041, 0.032, -0.494], [-0.043, 0.028, -0.478], [-0.039, 0.012, -0.45], [-0.034, -0.004, -0.42], [-0.032, -0.014, -0.36], [-0.032, -0.013, -0.3], [-0.0275, -0.018, -0.262]], 0.0022, 7);
  // Stock.
  // It is folded short and drops away from the line of the barrel, so it never fills the foreground.
  poly.extrude([[-0.2, -0.125], [-0.112, -0.07], [-0.112, -0.008], [-0.2, -0.075]], 0.022, { axis: "x", bevel: 0.005, corner: 0.005 });
  // Reflex sight: a base with knobs, two posts, a hood and a lens.
  const O = -0.062;
  g.extrude([[0.022, 0.062], [0.108, 0.062], [0.108, 0.074], [0.098, 0.079], [0.03, 0.079], [0.022, 0.074]], 0.036, { axis: "x", bevel: 0.0025, corner: 0.003 });
  plates(g, [[0.044, 0.076], [0.1, 0.076], [0.1, 0.108], [0.092, 0.121], [0.07, 0.121], [0.048, 0.098]], 0.0212, 0.0045, 0.0014, 0.004);
  g.extrude([[0.066, 0.1165], [0.1, 0.1165], [0.093, 0.1235], [0.07, 0.1235]], 0.043, { axis: "x", bevel: 0.0016 });
  g.box(0.04, 0.004, 0.008, { at: [0, 0.0815, -0.094], bevel: 0.001 });
  st.lathe([[0, 0.007], [0.0065, 0.007], [0.0075, 0.005], [0.0075, -0.002], [0, -0.002]], { axis: "x", segments: 14, at: [0.0235, 0.089, O - 0.006] });
  for (let i = 0; i < 2; i++) k.part("rubber").box(0.0085, 0.003, 0.006, { at: [-0.007 + i * 0.014, 0.0796, -0.036], bevel: 0.001 });
  k.glow(CYAN).box(0.0028, 0.0012, 0.0028, { at: [0, 0.08, -0.036], bevel: 0 });
  // The ammunition read-out's housing on the left flank, turned to the shooter.
  g.slab(0.05, 0.03, 0.014, READOUT.at, READOUT.dir, [0, 1, 0], 0.0025);
  dark.slab(0.042, 0.0225, 0.001, [0, 1, 2].map((i) => READOUT.at[i] + READOUT.dir[i] * 0.0072) as V3, READOUT.dir, [0, 1, 0], 0.0002);
  g.box(0.014, 0.012, 0.02, { at: [-0.03, 0.024, 0.074], bevel: 0.002 });
  grip(k);
  return k.done();
}

/** The rifle's charging handle and the bolt behind the slot: they run back with each shot. */
export function rifleBolt(): Model {
  const k = new Kit(8, 6);
  for (const d of [-1, 1]) k.part("steel").box(0.003, 0.015, 0.084, { at: [d * 0.0238, 0.023, -0.112], bevel: 0.0008 });
  k.part("steel").box(0.02, 0.0095, 0.011, { at: [-0.0355, 0.023, -0.143], bevel: 0.0022 });
  k.part("rubber").box(0.007, 0.012, 0.015, { at: [-0.0455, 0.023, -0.142], bevel: 0.0022 });
  return k.done();
}

/** The rifle's energy-cell magazine with its charge windows (moves on reload). */
export function rifleMag(): Model {
  const k = new Kit(7, 6);
  k.part("polymer").extrude([[0.152, -0.292], [0.262, -0.262], [0.246, -0.19], [0.238, -0.11], [0.13, -0.11], [0.138, -0.2]], 0.034, { axis: "x", bevel: 0.005, corner: 0.006 });
  k.part("gunmetal").extrude([[0.144, -0.306], [0.27, -0.272], [0.265, -0.254], [0.148, -0.286]], 0.041, { axis: "x", bevel: 0.0035, corner: 0.004 });
  for (let i = 0; i < 4; i++) k.part("gunmetal").box(0.0365, 0.004, 0.092, { at: [0, -0.152 - i * 0.03, -(0.189 + i * 0.0035)], bevel: 0.001, rot: [-0.12 - i * 0.045, 0, 0] });
  for (const d of [-1, 1]) {
    k.part("void").box(0.0012, 0.098, 0.016, { at: [d * 0.0172, -0.196, -0.222], bevel: 0.0004, rot: [-0.17, 0, 0] });
    for (let i = 0; i < 6; i++) k.glow(CYAN).box(0.0016, 0.0105, 0.0095, { at: [d * 0.0174, -0.157 - i * 0.0152, -(0.2155 + i * 0.0026)], bevel: 0, rot: [-0.17, 0, 0] });
  }
  return k.done();
}

/** The scattergun's pump fore-end (racked after every shot). */
export function scatterPump(): Model {
  const k = new Kit(7, 6);
  k.part("polymer").extrude([[0.335, -0.052], [0.5, -0.052], [0.525, -0.03], [0.525, 0.004], [0.5, 0.012], [0.335, 0.012], [0.325, -0.002], [0.325, -0.042]], 0.082, { axis: "x", bevel: 0.011, corner: 0.008 });
  for (let i = 0; i < 9; i++) k.part("rubber").box(0.0855, 0.042, 0.0065, { at: [0, -0.021, -(0.35 + i * 0.0185)], bevel: 0.0025 });
  for (const d of [-1, 1]) k.part("steel").box(0.004, 0.009, 0.16, { at: [d * 0.031, -0.004, -0.26], bevel: 0.001 });
  return k.done();
}

/** The SG-08 scattergun: two heavy barrels under a vented shield, shells carried on its left flank. */
export function scattergun(): Model {
  const k = new Kit(7, 6),
    g = k.part("gunmetal"),
    bone = k.part("bone"),
    st = k.part("steel"),
    dark = k.part("void"),
    or = k.part("orange");
  g.extrude([[-0.115, -0.085], [0.12, -0.085], [0.15, -0.078], [0.31, -0.07], [0.325, -0.05], [0.325, 0.034], [0.3, 0.05], [-0.06, 0.05], [-0.115, 0.018]], 0.068, { axis: "x", bevel: 0.008, corner: 0.01 });
  plates(bone, [[-0.09, -0.03], [0.07, -0.03], [0.09, -0.012], [0.3, -0.012], [0.3, 0.026], [0.284, 0.041], [-0.055, 0.041], [-0.09, 0.016]], 0.0355, 0.006, 0.002, 0.006);
  plates(g, [[0.09, -0.066], [0.29, -0.058], [0.3, -0.045], [0.3, -0.024], [0.1, -0.024], [0.08, -0.04]], 0.0355, 0.005, 0.0018, 0.006);
  plates(dark, rect(0.186, -0.011, 0.1875, 0.0405), 0.0388, 0.0012, 0.0001, 0);
  for (const x of [-0.0388, 0.0388]) for (const [f, u] of [[-0.076, -0.018], [-0.046, 0.032], [0.176, -0.003], [0.176, 0.032], [0.199, -0.003], [0.288, 0.003], [0.276, 0.032]]) bolt(k, x, u, f, 0.0046);
  for (const x of [-0.0382, 0.0382]) for (const f of [0.112, 0.282]) bolt(k, x, -0.045, f, 0.005);
  // Ejection port on the right with the bolt showing.
  dark.box(0.002, 0.026, 0.07, { at: [0.0386, 0.012, -0.12], bevel: 0.0004 });
  st.box(0.003, 0.018, 0.058, { at: [0.0386, 0.012, -0.12], bevel: 0.0012 });
  // Barrels with brakes, a clamp and the magazine tube the pump rides on.
  for (const x of [-0.0205, 0.0205]) {
    st.lathe([[0.0125, 0.735], [0.0178, 0.735], [0.0178, 0.3], [0, 0.3]], { axis: "z", segments: 22, corner: 0.0014, at: [x, 0.022, 0] });
    g.lathe([[0.0128, 0.752], [0.0205, 0.752], [0.0215, 0.747], [0.0215, 0.7], [0.0195, 0.694], [0.0, 0.694]], { axis: "z", segments: 22, corner: 0.0014, at: [x, 0.022, 0] });
    dark.lathe([[0, 0.7345], [0.0128, 0.7345]], { axis: "z", segments: 16, at: [x, 0.022, 0] });
    for (let i = 0; i < 2; i++) dark.box(0.0445, 0.0075, 0.008, { at: [x, 0.022, -(0.716 + i * 0.017)], bevel: 0.002 });
  }
  st.lathe([[0, 0.665], [0.0135, 0.665], [0.0155, 0.66], [0.0155, 0.3], [0, 0.3]], { axis: "z", segments: 18, corner: 0.0014, at: [0, -0.022, 0] });
  g.extrude([[-0.046, 0.0], [-0.02, -0.042], [0.02, -0.042], [0.046, 0.0], [0.046, 0.034], [0.034, 0.046], [-0.034, 0.046], [-0.046, 0.034]], 0.022, { axis: "z", bevel: 0.003, corner: 0.003, at: [0, 0, -0.612] });
  for (const d of [-1, 1]) bolt(k, d * 0.0462, 0.018, 0.612, 0.005);
  // Heat shield: ribs bridging the barrels, the glow between them.
  bone.extrude([[0.325, 0.036], [0.59, 0.036], [0.59, 0.047], [0.575, 0.054], [0.34, 0.054], [0.325, 0.05]], 0.03, { axis: "x", bevel: 0.003, corner: 0.004 });
  for (let i = 0; i < 9; i++) {
    const z = -(0.345 + i * 0.029);
    bone.extrude([[-0.0435, 0.016], [-0.0405, 0.016], [-0.0385, 0.036], [-0.03, 0.0455], [0.03, 0.0455], [0.0385, 0.036], [0.0405, 0.016], [0.0435, 0.016], [0.0425, 0.038], [0.032, 0.0505], [-0.032, 0.0505], [-0.0425, 0.038]], 0.015, { axis: "z", bevel: 0.0014, corner: 0.0014, at: [0, 0, z] });
    if (i < 8) for (const d of [-1, 1]) k.glow(HEAT).box(0.0016, 0.007, 0.0105, { at: [d * 0.0386, 0.024, z - 0.0146], bevel: 0 });
  }
  rail(k, -0.05, 0.31, 0.054, 0.024);
  // Ghost-ring rear sight and a post up front.
  g.box(0.03, 0.012, 0.03, { at: [0, 0.066, 0.02], bevel: 0.002 });
  g.lathe([[0.0085, 0.003], [0.0135, 0.003], [0.0135, -0.003], [0.0085, -0.003]], { axis: "z", segments: 20, closed: true, corner: 0.001, at: [0, 0.084, 0.02] });
  g.box(0.012, 0.024, 0.014, { at: [0, 0.064, -0.6], bevel: 0.002 });
  k.glow(AMBER).box(0.0042, 0.0042, 0.003, { at: [0, 0.074, -0.592], bevel: 0 });
  // Six shells in a polymer carrier.
  k.part("polymer").box(0.007, 0.05, 0.168, { at: [-0.0395, -0.004, -0.024], bevel: 0.002 });
  for (let i = 0; i < 6; i++) {
    const at: V3 = [-0.052, -0.002, 0.044 - i * 0.0265];
    k.part("shellRed").lathe([[0, 0.034], [0.0085, 0.034], [0.0095, 0.031], [0.0095, -0.016], [0, -0.016]], { axis: "y", segments: 14, at });
    k.part("brass").lathe([[0, -0.016], [0.0098, -0.016], [0.0098, -0.028], [0.0112, -0.028], [0.0112, -0.0315], [0, -0.0315]], { axis: "y", segments: 14, corner: 0.0008, at });
    k.part("polymer").box(0.012, 0.012, 0.0055, { at: [-0.0465, 0.006, 0.044 - i * 0.0265 - 0.0132], bevel: 0.0015 });
  }
  for (const d of [-1, 1]) or.box(0.0012, 0.026, 0.012, { at: [d * 0.0389, 0.015, -0.216], bevel: 0.0004 });
  for (const d of [-1, 1]) or.box(0.0012, 0.026, 0.005, { at: [d * 0.0389, 0.015, -0.2325], bevel: 0.0004 });
  // Stock.
  k.part("polymer").extrude([[-0.2, -0.135], [-0.11, -0.076], [-0.11, -0.012], [-0.2, -0.08]], 0.026, { axis: "x", bevel: 0.006, corner: 0.006 });
  grip(k);
  return k.done();
}

/** Unit segments of a seven-segment digit, x across and y up, in digit heights: [x, y, w, h]. */
export const SEGMENTS: readonly (readonly [number, number, number, number])[] = [
  [0, 0.5, 0.42, 0.1],
  [0.26, 0.25, 0.1, 0.42],
  [0.26, -0.25, 0.1, 0.42],
  [0, -0.5, 0.42, 0.1],
  [-0.26, -0.25, 0.1, 0.42],
  [-0.26, 0.25, 0.1, 0.42],
  [0, 0, 0.42, 0.1],
];
/** Which segments light for 0 to 9 (bit i is SEGMENTS[i]). */
export const DIGITS = [63, 6, 91, 79, 102, 109, 125, 7, 127, 111];

// ------------------------------------------------------------------ hands

export interface HandModel {
  glove: Geometry3D;
  sleeve: Geometry3D;
  /** Hard parts: knuckle guards, the cuff and the wrist unit. */
  hard: Model;
}
type Bone = [V3, V3, number, number];

function hand(palm: Bone[], fingers: V3[][], radii: number[], wrist: V3, elbow: V3, guard: V3, trim: (k: Kit) => void): HandModel {
  const bones: Bone[] = [];
  for (const [i, f] of fingers.entries()) for (let j = 0; j < f.length - 1; j++) bones.push([f[j], f[j + 1], radii[i] * (1.06 - j * 0.07), radii[i] * (1.0 - j * 0.08)]);
  const all = [...palm, ...bones].flatMap(([a, b]) => [a, b]),
    pad = 0.045,
    lo = [0, 1, 2].map((k) => Math.min(...all.map((p) => p[k])) - pad) as V3,
    hi = [0, 1, 2].map((k) => Math.max(...all.map((p) => p[k])) + pad) as V3;
  const glove = solid(
    (p) => {
      let d = 1;
      for (const [a, b, ra, rb] of palm) d = blend(d, limb(p, a, b, ra, rb), 0.022);
      // Fingers join the palm softly, but stay apart from each other.
      let f = 1;
      for (const [a, b, ra, rb] of bones) f = blend(f, limb(p, a, b, ra, rb), 0.004);
      d = blend(d, f, 0.012);
      // Creases of thick cloth.
      return d + Math.sin(p[0] * 190 + p[2] * 90) * Math.sin(p[1] * 170 - p[2] * 60) * 0.0006;
    },
    lo,
    hi,
    0.0062,
    26,
  );
  const w = wrist,
    dir: V3 = [elbow[0] - w[0], elbow[1] - w[1], elbow[2] - w[2]],
    len = Math.hypot(...dir),
    u = dir.map((v) => v / len) as V3;
  const far = [0, 1, 2].map((k) => w[k] + u[k] * Math.min(len, 0.34)) as V3;
  const sleeve = solid(
    (p) => {
      const t = (p[0] - w[0]) * u[0] + (p[1] - w[1]) * u[1] + (p[2] - w[2]) * u[2],
        gather = Math.max(0, 1 - Math.abs(t - 0.075) * 9),
        // Cloth gathers in rolls behind the cuff and falls into long, loose folds above it.
        wrinkle = Math.sin(t * 175 + Math.sin(p[0] * 60 + p[1] * 45 + p[2] * 20) * 1.3) * 0.0042 * gather + Math.sin(t * 52 + Math.sin(p[0] * 38 - p[1] * 44) * 2.2) * 0.0036;
      return Math.max(limb(p, w, far, 0.037, 0.056) + wrinkle, 0.022 - t);
    },
    [0, 1, 2].map((k) => Math.min(w[k], far[k]) - 0.07) as V3,
    [0, 1, 2].map((k) => Math.max(w[k], far[k]) + 0.07) as V3,
    0.0105,
    16,
  );
  const k = new Kit(9, 8);
  // Cuff strap round the wrist.
  const at = (t: number): V3 => [w[0] + u[0] * t, w[1] + u[1] * t, w[2] + u[2] * t];
  k.part("rubber").tube([at(0.008), at(0.012), at(0.034), at(0.038)], [0.036, 0.0405, 0.0425, 0.038], 20);
  k.part("polymer").tube([at(0.016), at(0.03)], [0.0428, 0.0438], 20);
  // A forearm guard on two straps.
  const out = guard,
    side = (t: number, r: number): V3 => at(t).map((v, i) => v + out[i] * r) as V3;
  k.part("polymer").slab(0.052, 0.008, 0.15, side(0.185, 0.0475), u, out, 0.003);
  k.part("ceramic").slab(0.036, 0.004, 0.11, side(0.18, 0.0528), u, out, 0.0016);
  k.part("orange").slab(0.036, 0.0008, 0.008, side(0.142, 0.0552), u, out, 0.0002);
  for (const t of [0.128, 0.232]) k.part("rubber").tube([at(t), at(t + 0.018)], [0.0445 + t * 0.03, 0.0452 + t * 0.03], 18);
  trim(k);
  return { glove, sleeve, hard: k.done() };
}

let left: HandModel | undefined, right: HandModel | undefined;

/** The trigger hand, wrapped round the pistol grip. */
export function rightHand(): HandModel {
  if (right) return right;
  const wrist: V3 = [0.03, -0.196, 0.098],
    fingers: V3[][] = [
      [[0.034, -0.1, -0.005], [0.03, -0.098, -0.052], [0.018, -0.106, -0.083], [0.004, -0.111, -0.09]],
      ...[0, 1, 2].map((i): V3[] => {
        const y = -0.132 - i * 0.026,
          z = -0.022 + i * 0.007;
        return [[0.036, y + 0.006, z + 0.024], [0.03, y, z - 0.026], [0.0, y - 0.003, z - 0.037], [-0.027, y - 0.004, z - 0.016], [-0.03, y - 0.004, z + 0.008]];
      }),
      [[0.004, -0.1, 0.062], [-0.022, -0.088, 0.05], [-0.033, -0.079, 0.018], [-0.035, -0.075, -0.012]],
    ];
  return (right = hand(
    [
      [wrist, [0.034, -0.135, 0.03], 0.03, 0.026],
      [wrist, [0.012, -0.108, 0.056], 0.028, 0.021],
      [[0.034, -0.115, 0.02], [0.034, -0.185, 0.032], 0.019, 0.018],
    ],
    fingers,
    [0.0112, 0.0118, 0.0116, 0.0108, 0.0128],
    wrist,
    [0.13, -0.42, 0.4],
    [-0.62, 0.62, 0.48],
    (k) => {
      k.part("polymer").slab(0.03, 0.006, 0.036, [0.008, -0.083, 0.068], [0.15, 0.55, -0.8], [0, 1, 0.5], 0.0024);
      for (let i = 0; i < 3; i++) k.part("polymer").slab(0.013, 0.005, 0.02, [-0.0405, -0.136 - i * 0.026, -0.018 + i * 0.007], [0.1, 0, -1], [-1, 0, 0], 0.0018);
    },
  ));
}

/** The support hand: palm on the left of the handguard, fingers under it, thumb along the top. */
export function leftHand(): HandModel {
  if (left) return left;
  const wrist: V3 = [-0.075, -0.082, -0.318],
    fingers: V3[][] = [
      ...[0, 1, 2, 3].map((i): V3[] => {
        const z = -0.452 + i * 0.0245,
          drop = [0, 0.003, 0.002, -0.003][i];
        return [[-0.05, -0.034, z], [-0.044, -0.05 - drop, z - 0.004], [-0.014, -0.0445 - drop, z - 0.008], [0.016, -0.043 - drop, z - 0.008], [0.036, -0.027, z - 0.006]];
      }),
      [[-0.058, -0.03, -0.368], [-0.053, 0.0, -0.392], [-0.047, 0.022, -0.42], [-0.039, 0.035, -0.448]],
    ];
  return (left = hand(
    [
      [wrist, [-0.052, -0.03, -0.44], 0.028, 0.0185],
      [wrist, [-0.056, -0.036, -0.375], 0.03, 0.021],
      [[-0.052, -0.03, -0.445], [-0.052, -0.036, -0.38], 0.018, 0.0195],
    ],
    fingers,
    [0.0118, 0.0122, 0.0118, 0.0108, 0.0132],
    wrist,
    [-0.2, -0.4, 0.02],
    [-0.38, 0.52, 0.76],
    (k) => {
      // Knuckle guards, a plate on the back of the hand and the wrist unit with its screen.
      for (let i = 0; i < 4; i++) k.part("polymer").slab(0.017, 0.006, 0.019, [-0.0685, -0.041, -0.452 + i * 0.0245], [0.12, -0.6, -0.05], [-1, -0.2, 0], 0.0022);
      k.part("polymer").slab(0.05, 0.006, 0.034, [-0.0755, -0.03, -0.402], [0.05, 0.6, -0.25], [-1, 0.1, 0], 0.0024);
      k.part("orange").slab(0.028, 0.0012, 0.004, [-0.079, -0.034, -0.402], [0.05, 0.6, -0.25], [-1, 0.1, 0], 0.0003);
      const c: V3 = [-0.114, -0.092, -0.268];
      k.part("gunmetal").slab(0.036, 0.013, 0.052, c, [-0.36, -0.9, 1], [-0.6, 0.9, 0.6], 0.003);
      k.part("void").slab(0.029, 0.0012, 0.038, [c[0] - 0.0035, c[1] + 0.0052, c[2] + 0.0035], [-0.36, -0.9, 1], [-0.6, 0.9, 0.6], 0.0003);
      for (let i = 0; i < 3; i++) k.glow(CYAN).slab(0.02 - i * 0.005, 0.0008, 0.0026, [c[0] - 0.0021 - i * 0.0022, c[1] + 0.0092 - i * 0.0056, c[2] - 0.0025 + i * 0.0062], [-0.36, -0.9, 1], [-0.6, 0.9, 0.6], 0.0001);
    },
  ));
}

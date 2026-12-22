// The Hedge Warden: a garden automaton that forgot its flowers. Low enough to jump, ringed with
// shears that mark its reach, and with one eye that says what it is about to do.
import { Geometry3D, Material3D, Mesh3D, Node3D, PointLight3D, ShapeBuilder3D, Spring3D, Vec3, computeNormals } from "@blackiron-studio/engine/three";
import { Clay, TAU, type V3, clamp01, curve, lerp, mixHex, once, palette, smooth, tube } from "./kit.ts";

const C = { iron: 0, verdigris: 1, brass: 2, coral: 3, dark: 4, cream: 5 };
const paint = () =>
  once("wardenPaint", () => new Material3D({ map: palette("warden", [0x3a3038, 0xffffff, 0xe0a24c, 0xe2523a, 0x141b22, 0xf6e3bd]), roughness: 0.74, metallic: 0.12 }));

/** One wing case: a quarter dome with raised ribs. */
function wingCase(side: number): Geometry3D {
  return once("wing" + side, () => {
    const p: number[] = [], idx: number[] = [], n = 16, m = 9;
    for (let j = 0; j <= m; j++)
      for (let i = 0; i <= n; i++) {
        const a = (i / n) * Math.PI, e = (j / m) * Math.PI * 0.5, rib = 1 + 0.035 * Math.max(0, Math.cos(a * 8)) * Math.sin(e * 2);
        p.push(side * Math.sin(a) * Math.cos(e) * 0.5 * rib + side * 0.012, Math.sin(e) * 0.4 * rib, Math.cos(a) * Math.cos(e) * 0.58 * rib);
        const k = p.length / 3 - 1;
        if (i && j) side > 0 ? idx.push(k - n - 2, k, k - n - 1, k - n - 2, k - 1, k) : idx.push(k - n - 2, k - n - 1, k, k - n - 2, k, k - 1);
      }
    let normals = computeNormals(p, idx);
    // Wind outwards whichever way the ribs came out.
    const mid = (Math.floor(m / 2) * (n + 1) + n / 2) * 3;
    if (normals[mid] * side < 0) {
      for (let q = 0; q < idx.length; q += 3) [idx[q + 1], idx[q + 2]] = [idx[q + 2], idx[q + 1]];
      normals = computeNormals(p, idx);
    }
    const c = new Clay(6);
    c.add(new Geometry3D(p, normals, idx), C.verdigris);
    // A gilded hem and three rivets.
    const hem: V3[] = Array.from({ length: 13 }, (_, i) => [side * (Math.sin((i / 12) * Math.PI) * 0.5 + 0.012), 0.005, Math.cos((i / 12) * Math.PI) * 0.58]);
    c.add(tube(hem, hem.map(() => 0.028), 6), C.brass);
    for (const a of [0.5, 1.25, 2.0]) c.add(Geometry3D.sphere(0.034, 8, 6), C.cream, [side * Math.sin(a) * 0.43, 0.2, Math.cos(a) * 0.5]);
    return c.build();
  });
}
const hull = () =>
  once("wardenHull", () => {
    const b = new ShapeBuilder3D(1);
    b.lathe([[0, 0.5], [0.42, 0.44], [0.5, 0.36], [0.46, 0.27], [0.3, 0.17], [0, 0.14]], { segments: 28, corner: 0.02 });
    const c = new Clay(6);
    c.add(b.buildOne()!, C.iron, [0, 0, 0], [1, 1, 1.14]);
    // The face: a dark bowl in a brass bezel, with two feelers.
    c.add(Geometry3D.sphere(0.25, 18, 12), C.dark, [0, 0.47, 0.4], [1.05, 1, 0.75]);
    c.add(Geometry3D.torus(0.235, 0.035, 28, 8), C.brass, [0, 0.48, 0.52], 1, [Math.PI / 2 - 0.12, 0, 0]);
    for (const s of [-1, 1]) {
      const f: V3[] = [[s * 0.15, 0.66, 0.36], [s * 0.24, 0.86, 0.45], [s * 0.36, 0.94, 0.62], [s * 0.42, 0.88, 0.76]];
      c.add(tube(...curve(f, [0.026, 0.021, 0.016, 0.012]), 6), C.brass);
      c.add(Geometry3D.sphere(0.046, 8, 6), C.coral, f[3]);
      c.add(Geometry3D.sphere(0.06, 8, 6), C.brass, [s * 0.4, 0.33, 0.3]);
    }
    return c.build();
  });
/** The shears: a ring just inside the reach that hurts. */
const shears = () =>
  once("wardenShears", () => {
    const c = new Clay(6);
    c.add(Geometry3D.torus(0.6, 0.026, 40, 6), C.brass);
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * TAU, t = 0.42;
      const at = (r: number, d: number, y: number): V3 => [Math.sin(a + d) * r, y, Math.cos(a + d) * r];
      const blade = (y: number, ny: number) =>
        c.face([at(0.58, -0.07, y), at(0.6, 0.16, y), at(0.82, t, y * 0.3), at(0.72, 0.1, y)], [0, ny, 0], Array.from({ length: 4 }, () => [(C.cream + 0.5) / 6, 0.5] as const));
      blade(0.018, 1);
      blade(-0.018, -1);
      c.add(Geometry3D.sphere(0.034, 6, 5), C.coral, at(0.6, 0, 0.02));
    }
    return c.build();
  });
const leg = () =>
  once("wardenLeg", () => {
    const c = new Clay(6);
    c.add(tube([[0, 0, 0], [0.13, 0.05, 0], [0.24, -0.08, 0]], [0.045, 0.04, 0.032], 6), C.iron);
    c.add(Geometry3D.sphere(0.05, 8, 6), C.brass, [0.13, 0.05, 0]);
    c.add(tube([[0.24, -0.08, 0], [0.27, -0.2, 0]], [0.04, 0.012], 6), C.coral);
    return c.build();
  });

export interface WardenMood {
  /** 0..1: gathering itself before a rush. */
  windup: number;
  /** 0..1: rushing. */
  charge: number;
  /** 0..1: how close the courier is. */
  alert: number;
  /** The garden is whole again. */
  friendly: number;
  /** Radians per second along its path, for the turn of the body. */
  heading: number;
  /** Where the courier is, in the warden's own frame. */
  look: Readonly<{ x: number; y: number }>;
}
export class Warden extends Node3D {
  readonly frame = this.add(new Node3D());
  private readonly wings: Node3D[] = [];
  private readonly shells: Mesh3D[] = [];
  private readonly blades: Mesh3D;
  private readonly legs: Mesh3D[] = [];
  private readonly eye: Mesh3D;
  private readonly pupil: Mesh3D;
  private readonly lids: Mesh3D[] = [];
  private readonly eyeMaterial = new Material3D({ color: 0xffb347, unlit: true, toneMapped: false });
  private readonly lamp: PointLight3D;
  private readonly wobble = new Spring3D(3.2);
  private readonly kick = new Vec3();
  private spin = 0;
  private stride = 0;
  private stun = 0;
  constructor() {
    super();
    const m = paint(), f = this.frame;
    f.add(new Mesh3D(hull(), m));
    for (const s of [-1, 1]) {
      const hinge = f.add(new Node3D()).setPosition(0, 0.42, -0.5);
      this.shells.push(hinge.add(new Mesh3D(wingCase(s), m)));
      this.shells.at(-1)!.setPosition(0, 0, 0.42);
      this.wings.push(hinge);
    }
    // A vent that glows when the cases lift.
    const vent = f.add(new Mesh3D(once("wardenVent", () => Geometry3D.sphere(0.33, 16, 10)), this.eyeMaterial)).setPosition(0, 0.42, -0.08).setScale(1, 0.72, 1.1);
    vent.castShadow = false;
    this.blades = this.add(new Mesh3D(shears(), m)).setPosition(0, 0.33, 0);
    for (let i = 0; i < 6; i++) this.legs.push(f.add(new Mesh3D(leg(), m)));
    this.eye = f.add(new Mesh3D(once("wardenEye", () => Geometry3D.sphere(0.175, 20, 14)), this.eyeMaterial)).setPosition(0, 0.48, 0.5);
    this.pupil = f.add(new Mesh3D(once("wardenPupil", () => Geometry3D.sphere(0.092, 14, 10)), once("pupilMat", () => new Material3D({ color: 0x1a0d12, roughness: 0.15 })))).setPosition(0, 0.48, 0.655).setScale(1, 1, 0.4);
    for (const s of [1, -1]) {
      const lid = f.add(new Mesh3D(lidShape(), m)).setPosition(0, 0.48, 0.5);
      lid.rotation.x = s;
      this.lids.push(lid);
    }
    this.lamp = this.add(new PointLight3D(0xff7a3a, 1.6, 3)).setPosition(0, 0.7, 0.75);
    for (const x of [this.eye, this.pupil, ...this.lids]) x.castShadow = false;
  }
  /** Knocked: by a hit, or by a courier that dashed clean through. */
  hit(x: number, z: number, strength = 1) {
    const l = Math.hypot(x, z) || 1;
    this.kick.set((x / l) * strength, 0, (z / l) * strength);
    this.stun = Math.max(this.stun, 0.9 * strength);
  }
  get dizzy() {
    return this.stun > 0;
  }
  pose(t: number, dt: number, mood: WardenMood) {
    this.stun = Math.max(0, this.stun - dt);
    const { friendly } = mood, windup = mood.windup * (1 - friendly), charge = mood.charge * (1 - friendly), dazed = smooth(0, 0.5, this.stun);
    const pace = lerp(4, 17, charge) * (1 - windup * 0.7);
    this.stride += dt * pace;
    this.spin += dt * (lerp(2.4, 17, Math.max(charge, windup * windup * 0.7)) * (1 - 0.85 * friendly) + dazed * 9);
    const sway = this.wobble.step(this.kick, dt);
    this.kick.multiplyScalar(Math.exp(-dt * 9));
    const shiver = windup * 0.018 * Math.sin(t * 61), f = this.frame;
    f.position.set(sway.x * 0.35 + shiver, 0.02 + 0.022 * Math.abs(Math.sin(this.stride)) - windup * 0.055 + dazed * 0.03 * Math.sin(t * 22), sway.z * 0.35 - windup * 0.09 + charge * 0.07);
    f.rotation.set(-windup * 0.2 + charge * 0.15 + sway.z * 0.5, dazed * 0.5 * Math.sin(t * 13), -sway.x * 0.6 + 0.03 * Math.sin(this.stride) - mood.heading * 0.1);
    this.blades.rotation.y = this.spin;
    this.blades.y = 0.33 + shiver;
    const lift = windup * 0.62 + charge * 0.24 + dazed * 0.5 * (0.6 + 0.4 * Math.sin(t * 30)) + 0.05 + 0.03 * Math.sin(t * 2.2);
    for (const [i, hinge] of this.wings.entries()) {
      const s = i ? 1 : -1;
      hinge.rotation.set(-lift * 0.55, s * lift * 0.35, -s * lift * 0.3);
    }
    this.legs.forEach((m, i) => {
      const s = i % 2 ? 1 : -1, row = Math.floor(i / 2) - 1, phase = this.stride + (i % 2 ? 0 : Math.PI) + row * 2.1;
      m.setPosition(s * 0.34, 0.24 + 0.05 * Math.max(0, Math.sin(phase)), row * 0.3);
      m.rotation.y = (s > 0 ? 0 : Math.PI) + 0.34 * Math.cos(phase) * s - row * 0.45 * s;
    });
    // The eye: wide and amber on its rounds, narrow and red before a rush, teal when all is well.
    const look = mood.look, reach = 0.055 * (0.4 + 0.6 * mood.alert);
    this.pupil.setPosition(clamp01(look.x * 0.5 + 0.5) * 2 * reach - reach, 0.48 + clamp01(look.y * 0.5 + 0.5) * 2 * reach - reach, 0.652);
    const grow = lerp(1, 0.62, Math.max(windup, charge)) * (1 + 0.3 * mood.alert);
    this.pupil.setScale(grow, grow, 0.4);
    const blink = Math.max(0, 1 - Math.abs(((t + this.position.x * 0.02) % 4.1) - 3) * 9), close = Math.max(blink, 0.62 * Math.max(windup, charge * 0.8), dazed * 0.55);
    this.lids[0].rotation.x = -1.15 + close * 0.95;
    this.lids[1].rotation.x = Math.PI + 1.15 - close * 0.6;
    const hot = Math.max(windup * (0.8 + 0.2 * Math.sin(t * 24)), charge * 0.9);
    this.eyeMaterial.color = mixHex(mixHex(0xffb53a, 0xff2410, hot), 0x8ff5dc, friendly);
    for (const s of this.shells) s.tint = mixHex(mixHex(0x6a45a8, 0xb23a8a, hot * 0.7), 0x3f9c8c, friendly);
    this.lamp.color = mixHex(mixHex(0xff8a1a, 0xff1a08, hot), 0x4ff0cc, friendly);
    this.lamp.intensity = 1.5 + hot * 6;
  }
}
const lidShape = () =>
  once("wardenLid", () => {
    // The upper quarter of a shell a little larger than the eye.
    const p: number[] = [], idx: number[] = [], n = 14, m = 6;
    for (let j = 0; j <= m; j++)
      for (let i = 0; i <= n; i++) {
        const a = (i / n) * Math.PI, e = (j / m) * (Math.PI / 2);
        p.push(-Math.cos(a) * 0.192, Math.sin(a) * Math.sin(e) * 0.192, Math.sin(a) * Math.cos(e) * 0.192);
        const k = p.length / 3 - 1;
        if (i && j) idx.push(k - n - 2, k - n - 1, k, k - n - 2, k, k - 1);
      }
    const c = new Clay(6);
    const normals = Array.from(p, (v) => v / 0.192);
    const g = new Geometry3D(p, normals, idx), out: number[] = [];
    // Face each triangle along its normals.
    for (let q = 0; q < idx.length; q += 3) {
      const [a, b, d] = [idx[q], idx[q + 1], idx[q + 2]].map((v) => [p[v * 3], p[v * 3 + 1], p[v * 3 + 2]]);
      const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = d[0] - a[0], vy = d[1] - a[1], vz = d[2] - a[2];
      const s = (uy * vz - uz * vy) * a[0] + (uz * vx - ux * vz) * a[1] + (ux * vy - uy * vx) * a[2];
      if (s >= 0) out.push(idx[q], idx[q + 1], idx[q + 2]);
      else out.push(idx[q], idx[q + 2], idx[q + 1]);
    }
    c.add(new Geometry3D(g.positions, g.normals, out), C.iron);
    return c.build();
  });

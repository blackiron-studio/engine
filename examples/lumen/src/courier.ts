import {
  AnimationClip3D,
  Cloth3D,
  Geometry3D,
  LimbIK3D,
  Material3D,
  Mesh3D,
  MorphMesh3D,
  MotionMachine3D,
  Node3D,
  ShapeBuilder3D,
  Skin3D,
  Spring3D,
  Transform3D,
  Vec3,
  computeNormals,
  mat4Identity,
  decalTexture,
  type MotionState3D,
  type AnimationChannel3D,
} from "@blackiron-studio/engine/three";

import { type V3, curve, tube } from "./kit.ts";

export const motions = ["idle", "run", "jump", "dash", "wave", "land", "hurt"] as const;
export type Motion = (typeof motions)[number];
export const expressions = ["bright", "grin", "surprise", "sleepy", "wink"] as const;
export type Expression = (typeof expressions)[number];
const tau = 2 * Math.PI;
const fur = 0xf07230,
  cream = 0xffe6bc,
  rust = 0xa23824,
  ink = 0x251e32,
  brass = 0xffb452,
  teal = 0x137a82,
  leather = 0x64313a,
  red = 0xe03f32;

class Kit {
  private sphere: Geometry3D;
  private detail = Geometry3D.sphere(1, 9, 6);
  private loop: Geometry3D;
  constructor(rich: boolean) {
    this.sphere = rich ? Geometry3D.sphere(1, 26, 18) : Geometry3D.sphere(1, 18, 12);
    this.loop = rich ? Geometry3D.torus(1, 0.105, 36, 9) : Geometry3D.torus(1, 0.105, 24, 6);
  }
  private box = Geometry3D.beveledBox(1, 1, 1, 0.15);
  matte = new Material3D({ roughness: 0.78 });
  metal = new Material3D({ metallic: 0.64, roughness: 0.23 });
  glass = new Material3D({ metallic: 0.42, roughness: 0.1 });
  light = new Material3D({ unlit: true });
  part(
    node: Node3D,
    g: Geometry3D,
    color: number,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    material = this.matte,
  ) {
    const m = node.add(new Mesh3D(g, material)).setPosition(x, y, z).setScale(w, h, d);
    m.tint = color;
    return m;
  }
  ball(
    parent: Node3D,
    color: number,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    m = this.matte,
  ) {
    return this.part(parent, Math.max(w, h, d) < 0.072 ? this.detail : this.sphere, color, x, y, z, w, h, d, m);
  }
  ring(parent: Node3D, color: number, x: number, y: number, z: number, r: number, m = this.metal) {
    return this.part(parent, this.loop, color, x, y, z, r, r, r, m);
  }
  block(
    parent: Node3D,
    color: number,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    m = this.matte,
  ) {
    return this.part(parent, this.box, color, x, y, z, w, h, d, m);
  }
}

/** A continuous ring mesh with smooth weights either side of the elbow or knee. */
function sleeve(parent: Node3D, limb: LimbIK3D, arm: boolean, rich: boolean) {
  const n = rich ? 24 : 12,
    rows = rich ? 24 : 12,
    p: number[] = [],
    weights: number[] = [],
    joints: number[] = [],
    idx: number[] = [];
  const { lengthA: a, lengthB: b } = limb;
  parent.add(limb.upper);
  parent.add(limb.lower);
  for (let j = 0; j <= rows; j++) {
    const t = j / rows,
      h = t * (a + b);
    const x = Math.min(1, Math.max(0, 0.5 + (h - a) / 0.19)),
      w = x * x * (3 - 2 * x);
    const r =
      (arm ? 0.096 : 0.105) *
      (1 + 0.25 * Math.sin(t * Math.PI) + 0.055 * Math.cos(t * 10 * Math.PI)) *
      (0.94 + 0.08 * Math.sin(t * 5));
    for (let i = 0; i < n; i++) {
      const k = p.length / 3,
        angle = (tau * i) / n;
      p.push(Math.sin(angle) * r, -h, Math.cos(angle) * r);
      joints.push(0, 1, 0, 0);
      weights.push(1 - w, w, 0, 0);
      if (j) {
        const next = i === n - 1 ? k - n + 1 : k + 1;
        idx.push(k - n, k, next - n, next - n, k, next);
      }
    }
  }
  const g = new Geometry3D(p, computeNormals(p, idx), idx);
  const mesh = parent.add(
    new Mesh3D(g, new Material3D({ color: arm ? teal : 0x273342, roughness: 0.81, doubleSided: true })),
  );
  const bind = mat4Identity();
  bind[13] = a;
  const skin = new Skin3D(
    mesh,
    [limb.upper, limb.lower],
    [mat4Identity(), bind],
    new Float32Array(joints),
    new Float32Array(weights),
  );
  g.dispose();
  return skin;
}

function earShape() {
  const p: number[] = [],
    idx: number[] = [];
  for (let j = 0; j <= 13; j++) {
    const t = j / 13,
      w = 0.213 * (1 - t ** 1.4) + 0.007;
    for (let i = 0; i < 24; i++) {
      const angle = (i * tau) / 24,
        k = p.length / 3;
      p.push(Math.sin(angle) * w, t * 0.49, Math.cos(angle) * w * 0.67 - 0.038 * t * t);
      if (j) {
        const l = i === 23 ? k - 23 : k + 1;
        idx.push(k - 24, l - 24, k, k, l - 24, l);
      }
    }
  }
  return new Geometry3D(p, computeNormals(p, idx), idx);
}
function faceShape(parent: Node3D, kit: Kit, eye: boolean) {
  const base = Geometry3D.sphere(1, 26, 16);
  const closed = new Float32Array(base.positions.length),
    happy = closed.slice(),
    open = closed.slice();
  for (let i = 0; i < closed.length; i += 3) {
    const x = base.positions[i],
      y = base.positions[i + 1];
    closed[i + 1] = -0.93 * y + 0.17 * (1 - x * x);
    happy[i + 1] = eye ? -0.33 * y + 0.24 * (1 - x * x) : 0.88 * x * x + 0.19 * y;
    happy[i] = eye ? 0 : x * 0.25;
    open[i + 1] = eye ? 0.16 * y : y * 1.59;
    open[i] = eye ? 0.14 * x : -0.42 * x;
  }
  const face = parent.add(new MorphMesh3D(base, eye ? kit.glass : kit.matte, { closed, happy, open }));
  face.tint = eye ? 0x241a2c : 0x5b2030;
  return face;
}

const LANTERN = new Vec3(0, -0.28, 0.1);
interface Limb {
  arm: boolean;
  sign: number;
  ik: LimbIK3D;
  target: Transform3D;
  end: Node3D;
}
type Control = { motion: Motion };
/** Pip, a post courier. Animation controls and both bone segments share rig-local coordinates. */
export class Courier extends Node3D {
  readonly skins: Skin3D[] = [];
  readonly body = this.add(new Transform3D());
  readonly head = this.body.add(new Node3D()).setPosition(0, 1.66, 0);
  readonly limbs: Limb[] = [];
  readonly machine: MotionMachine3D<Control>;
  private ears: Node3D[] = [];
  private eyes: MorphMesh3D[] = [];
  private highlights: Mesh3D[] = [];
  private brows: Mesh3D[] = [];
  private mouth: MorphMesh3D;
  private tail = this.body.add(new Node3D()).setPosition(0, 0.69, -0.21);
  private spring = new Spring3D(2.4);
  private tip = new Spring3D(1.63);
  private tailJoints: Node3D[] = [];
  private brush(rich: boolean) {
    const sections = rich ? 40 : 19,
      n = rich ? 28 : 12,
      length = 1.19;
    const p: number[] = [],
      idx: number[] = [],
      uv: number[] = [],
      joints: number[] = [],
      weights: number[] = [];
    const inverse = [];
    let at = this.tail;
    for (let i = 0; i < 5; i++) {
      at = at.add(new Node3D());
      if (i) at.z = -length / 5;
      this.tailJoints.push(at);
      const inv = mat4Identity();
      inv[14] = (length * i) / 5;
      inverse.push(inv);
    }
    for (let j = 0; j <= sections; j++) {
      const t = j / sections,
        segment = Math.min(4, t * 5),
        lo = Math.floor(segment),
        f = segment - lo;
      for (let i = 0; i <= n; i++) {
        const a = (tau * i) / n,
          k = p.length / 3;
        const r = (0.073 * (1 - t) + 0.212 * Math.sin(Math.PI * t) ** 0.77) * (0.981 + 0.019 * Math.cos(a * 7 + t * 6));
        p.push(Math.cos(a) * r, Math.sin(a) * r, -length * t);
        uv.push(i / n, t);
        joints.push(lo, Math.min(lo + 1, 4), 0, 0);
        weights.push(1 - f, f, 0, 0);
        if (i && j) idx.push(k - n - 2, k - 1, k - n - 1, k - n - 1, k - 1, k);
      }
    }
    const g = new Geometry3D(p, computeNormals(p, idx), idx, uv);
    const map = decalTexture(128, (u, v) => {
      const t = (v + 1) / 2 + 0.036 * Math.cos(u * 6 * Math.PI) + 0.009 * Math.sin(u * 19 * Math.PI);
      return [t > 0.645 ? cream : t > 0.559 ? 0xc64b21 : t > 0.262 ? fur : 0xcc4728, 1];
    });
    const mesh = this.tail.add(new Mesh3D(g, new Material3D({ map, roughness: 0.79, doubleSided: true })));
    const skin = new Skin3D(mesh, this.tailJoints, inverse, new Float32Array(joints), new Float32Array(weights));
    g.dispose();
    return skin;
  }
  /** A courier's lantern on a crook over the pack. It swings after him and lights his way. */
  private readonly lantern = this.body.add(new Node3D());
  private readonly swing = new Spring3D(1.9);
  private readonly lanternGlass = new Material3D({ color: 0xffd98a, emissive: 0xffab3d, emissiveIntensity: 1.35, roughness: 0.3 });
  /** Pull on loose things, in the courier's own frame: set by the game from his acceleration. */
  readonly drag = new Vec3();
  private wink = new Spring3D(8);
  private faceSpring = new Spring3D(5);
  private earSpring = new Spring3D(4);
  private cloth: Cloth3D;
  private clock = 0;
  private expression: Expression = "bright";
  private collider = [{ center: new Vec3(-0.12, -0.25, -0.08), radius: 0.23 }];
  constructor(rich = false) {
    super();
    this.name = "Pip";
    const k = new Kit(rich),
      b = this.body,
      head = this.head;
    k.ball(b, teal, 0, 0.91, 0, 0.351, 0.411, 0.293);
    k.ball(b, 0x114759, 0, 0.626, 0, 0.322, 0.11, 0.265);
    k.ball(b, leather, 0, 0.735, 0, 0.365, 0.096, 0.292);
    k.block(b, brass, 0, 0.745, 0.299, 0.16, 0.124, 0.045, k.metal);
    k.block(b, leather, 0, 0.745, 0.327, 0.082, 0.062, 0.015);
    k.block(b, 0x243b41, 0, 0.936, 0.289, 0.036, 0.276, 0.022);
    for (const y of [0.84, 0.93, 1.02]) k.ball(b, brass, 0, y, 0.307, 0.022, 0.022, 0.014, k.metal);
    k.block(b, leather, 0.21, 0.858, 0.204, 0.137, 0.157, 0.128).rotation.z = 0.15;
    k.block(b, 0xb96035, 0.21, 0.893, 0.256, 0.153, 0.082, 0.055).rotation.z = 0.15;
    k.ball(b, brass, 0.21, 0.888, 0.292, 0.021, 0.022, 0.015, k.metal);
    k.block(b, leather, 0, 0.918, -0.304, 0.55, 0.49, 0.278);
    k.block(b, 0xaf5935, 0, 1.033, -0.423, 0.55, 0.237, 0.119);
    for (const sign of [-1, 1]) {
      k.block(b, 0x452736, sign * 0.154, 0.935, -0.474, 0.062, 0.33, 0.041);
      k.block(b, brass, sign * 0.154, 0.914, -0.493, 0.093, 0.092, 0.03, k.metal);
    }
    const crook: V3[] = [[0.2, 0.86, -0.46], [0.34, 1.5, -0.66], [0.5, 2.12, -0.68], [0.66, 2.46, -0.5], [0.8, 2.5, -0.26], [0.86, 2.4, -0.14]];
    k.part(b, tube(...curve(crook, [0.034, 0.031, 0.028, 0.025, 0.022, 0.016], 5), 8), 0x8a5a34, 0, 0, 0, 1, 1, 1);
    for (const j of [1, 3]) k.ring(b, brass, ...crook[j], 0.043).scale.y = 0.06;
    this.lantern.setPosition(0.86, 2.4, -0.14);
    const lamp = new ShapeBuilder3D(1);
    lamp.lathe([[0, -0.045], [0.03, -0.06], [0.05, -0.1], [0.125, -0.15], [0.125, -0.175], [0, -0.175]], { segments: 8 });
    lamp.lathe([[0, -0.4], [0.11, -0.4], [0.125, -0.42], [0.1, -0.46], [0, -0.48]], { segments: 8 });
    for (let j = 0; j < 4; j++) {
      const a = (j / 4) * tau + 0.4;
      lamp.box(0.014, 0.24, 0.014, { at: [Math.sin(a) * 0.105, -0.285, Math.cos(a) * 0.105], bevel: 0.002 });
    }
    k.part(this.lantern, lamp.buildOne()!, brass, 0, 0, 0, 1, 1, 1, k.metal);
    k.ring(this.lantern, brass, 0, -0.025, 0, 0.03).rotation.x = Math.PI / 2;
    const flame = this.lantern.add(new Mesh3D(Geometry3D.cylinder(0.088, 0.22, 10), this.lanternGlass)).setPosition(0, -0.285, 0);
    flame.castShadow = false;
    // Folded collar, brass clasp and a small compass.
    for (let i = 0; i < 3; i++) {
      const loop = k.ring(b, [0xaa2434, red, 0xfa5936][i], 0, 1.162 + i * 0.048, 0, 0.343 + i * 0.022, k.matte);
      loop.scale.y = 0.67;
      loop.rotation.z = (i - 1) * 0.142;
    }
    const clasp = b.add(new Node3D()).setPosition(-0.087, 1.139, 0.365);
    k.ring(clasp, brass, 0, 0, 0, 0.087).rotation.x = Math.PI / 2;
    k.ball(clasp, 0x125163, 0, 0, 0, 0.08, 0.08, 0.028, k.glass);
    k.block(clasp, 0xffdb80, 0, 0, 0.032, 0.056, 0.056, 0.015, k.light).rotation.z = 0.785;
    const weave = decalTexture(128, (x, y) => {
      const trim = Math.abs(x) > 0.89 || Math.abs(y - 0.78) < 0.043 || Math.abs(y - 0.6) < 0.014;
      const emblem = Math.abs(Math.abs(x) + Math.abs(y - 0.31) * 3.3 - 0.47) < 0.09;
      return [trim || emblem ? 0xffbe5c : Math.sin(x * 18 + y * 4) > 0.12 ? red : 0xcb2630, 1];
    });
    this.cloth = b.add(
      new Cloth3D(0.32, 1.13, new Material3D({ map: weave, doubleSided: true }), rich ? 8 : 4, rich ? 16 : 9),
    );
    this.cloth.setPosition(0.178, 1.217, -0.36);
    this.skins.push(this.brush(rich));
    k.ball(head, fur, 0, 0.019, 0, 0.577, 0.495, 0.488);
    k.ball(head, cream, 0, -0.183, 0.141, 0.493, 0.244, 0.33);
    const ear = earShape();
    for (const sign of [-1, 1]) {
      const pin = head.add(new Node3D()).setPosition(0.327 * sign, 0.293, -0.028);
      this.ears.push(pin);
      k.part(pin, ear, 0x8a3026, 0, 0, 0, 1, 1, 1);
      k.part(pin, ear, fur, 0, -0.022, 0.026, 1.021, 0.91, 1);
      k.part(pin, ear, 0x612537, 0, 0.034, 0.078, 0.764, 0.724, 0.725);
      k.part(pin, ear, 0xeb8067, 0, 0.05, 0.106, 0.54, 0.526, 0.58);
      for (let j = -1; j < 2; j++)
        k.ball(pin, cream, j * 0.043, 0.073, 0.161, 0.037, 0.103 - 0.02 * Math.abs(j), 0.028).rotation.z = -j * 0.41;
      k.ball(head, cream, 0.295 * sign, -0.155, 0.293, 0.255, 0.147, 0.147).rotation.z = sign * 0.25;
      for (let j = 0; j < 3; j++) {
        k.ball(
          head,
          cream,
          sign * (0.482 - 0.026 * j),
          -0.086 - 0.056 * j,
          0.159,
          0.148 - 0.012 * j,
          0.055,
          0.083,
        ).rotation.z = sign * (0.42 - j * 0.19);
      }
      const eye = head.add(new Node3D()).setPosition(0.218 * sign, 0.005, 0.451);
      eye.rotation.y = 0.35 * sign;
      k.ball(eye, 0xffd096, 0, 0.001, -0.017, 0.118, 0.15, 0.043);
      this.eyes.push(faceShape(eye, k, true).setScale(0.092, 0.123, 0.052));
      this.highlights.push(
        k.ball(eye, 0xffffed, -0.021, 0.045, 0.047, 0.025, 0.025, 0.01, k.light),
        k.ball(eye, 0x8bd8ce, 0.024, -0.062, 0.044, 0.014, 0.013, 0.008, k.light),
      );
      this.brows.push(k.ball(head, cream, 0.235 * sign, 0.159, 0.416, 0.081, 0.027, 0.023));
      k.ball(head, 0xfc8d78, 0.342 * sign, -0.118, 0.437, 0.069, 0.026, 0.014).rotation.y = sign * 0.43;
      for (let f = 0; f < 3; f++)
        k.ball(
          head,
          0x9b5032,
          sign * (0.179 + 0.037 * f),
          -0.172 + 0.014 * (f % 2),
          0.465 - 0.012 * f,
          0.009,
          0.009,
          0.009,
        );
      k.ball(head, cream, sign * 0.085, -0.153, 0.45, 0.144, 0.101, 0.103);
      // Leather flight goggles with ridged rims.
      const lens = head.add(new Node3D()).setPosition(sign * 0.219, 0.383, 0.252);
      lens.rotation.x = -0.69;
      lens.rotation.y = sign * 0.24;
      k.ball(lens, leather, 0, 0, 0, 0.224, 0.211, 0.098);
      k.ring(lens, brass, 0, 0, 0.076, 0.187).rotation.x = Math.PI * 0.5;
      k.ball(lens, 0x044564, 0, 0, 0.071, 0.17, 0.17, 0.081, k.glass);
      k.ball(lens, 0x8cfff3, -0.063, 0.055, 0.139, 0.054, 0.021, 0.009, k.light).rotation.z = 0.6;
      if (rich)
        for (let j = 0; j < 12; j++)
          k.ball(
            lens,
            0xffdf8f,
            0.184 * Math.cos((tau * j) / 12),
            0.184 * Math.sin((tau * j) / 12),
            0.096,
            0.008,
            0.008,
            0.008,
            k.metal,
          );
      k.ball(head, leather, 0.484 * sign, 0.186, -0.017, 0.102, 0.136, 0.181);
      k.ball(head, brass, 0.544 * sign, 0.186, -0.017, 0.057, 0.105, 0.122, k.metal);
      for (const arm of [false, true]) {
        const ik = arm ? new LimbIK3D(0.296, 0.259) : new LimbIK3D(0.27, 0.25);
        this.skins.push(sleeve(this, ik, arm, rich));
        const end = this.add(new Node3D());
        this.limbs.push({ arm, sign, ik, end, target: new Transform3D() });
        const base = ik.upper;
        k.ball(base, arm ? teal : 0x273342, 0, -0.034, 0, 0.133, 0.119, 0.133);
        if (arm) {
          k.ring(base, brass, 0, -0.111, 0, 0.117);
          k.ball(end, leather, 0, -0.024, 0, 0.109, 0.131, 0.112);
          k.ball(end, 0x97442f, -sign * 0.068, -0.035, 0.069, 0.06, 0.073, 0.062);
          k.ring(ik.lower, brass, 0, -0.176, 0, 0.101);
          k.ring(ik.lower, 0x21314a, 0, -0.21, 0, 0.109, k.matte);
        } else {
          k.ball(end, 0x8c412e, 0, 0.007, 0.048, 0.136, 0.125, 0.186);
          k.block(end, ink, 0, -0.094, 0.036, 0.256, 0.065, 0.336);
          k.ring(end, 0xd97537, 0, 0.087, 0, 0.114, k.matte);
          for (const y of [0.012, 0.062]) k.block(end, brass, 0, y, 0.224 - y * 0.35, 0.138, 0.018, 0.024, k.metal);
        }
      }
    }
    k.block(head, leather, 0, 0.39, 0.295, 0.131, 0.083, 0.086);
    k.ball(head, ink, 0, -0.102, 0.555, 0.077, 0.049, 0.043, k.glass);
    k.ball(head, 0xffe0b3, -0.018, -0.085, 0.594, 0.016, 0.006, 0.003);
    this.mouth = faceShape(head, k, false).setPosition(0, -0.237, 0.471).setScale(0.086, 0.033, 0.031);
    const states: Record<string, MotionState3D> = {};
    for (const id of motions) states[id] = this.clip(id);
    this.machine = new MotionMachine3D<Control>(
      states,
      "idle",
      motions.map((to) => ({
        from: "*",
        to,
        duration: to === "dash" || to === "land" || to === "hurt" ? 0.063 : 0.145,
        when: (c) => c.motion === to,
      })),
    );
    this.pose(0, "idle");
  }
  private clip(id: Motion): MotionState3D {
    const duration = { idle: 3.1, run: 0.54, jump: 0.72, dash: 0.42, wave: 1.75, land: 0.24, hurt: 0.52 }[id],
      frames = 32;
    const times = Float32Array.from({ length: frames + 1 }, (_, i) => (duration * i) / frames);
    const channels: AnimationChannel3D[] = [];
    const track = (target: Transform3D, pose: (phase: number) => number[]) => {
      const values = Float32Array.from(Array.from(times, (_, i) => pose((i * tau) / frames)).flat());
      channels.push({ target, path: "translation", interpolation: "LINEAR", times, values });
    };
    track(this.body, (a) => {
      const breath = Math.sin(a);
      switch (id) {
        case "run":
          return [0.036 * Math.cos(a), 0.048 * Math.cos(2 * a) - 0.012, 0.05];
        case "jump":
          return [0, 0.03, 0.02];
        case "dash":
          return [0, -0.076 + 0.018 * breath, 0.12 + 0.033 * Math.cos(a)];
        case "land":
          return [0, -0.096 * (0.5 + 0.5 * Math.cos(a * 0.5)), 0];
        case "hurt":
          return [0.03 * Math.sin(a * 4), 0.05 * Math.sin(a * 0.5), -0.16 * Math.sin(a * 0.5)];
        case "wave":
          return [-0.042, 0.016 * breath, 0];
        default:
          return [0, 0.016 * breath, 0];
      }
    });
    for (const limb of this.limbs)
      track(limb.target, (a) => {
        const s = limb.sign,
          swing = s * Math.sin(a),
          lift = s * Math.cos(a);
        if (limb.arm) {
          if (id === "wave" && s === 1)
            return [0.702 + 0.119 * Math.sin(3 * a), 1.376 + 0.064 * Math.cos(3 * a), 0.155];
          if (id === "jump") return [0.751 * s, 1.13 - 0.215 * Math.cos(a), 0.14];
          if (id === "dash") return [s * 0.6, 0.928 + 0.07 * swing, -0.37];
          if (id === "hurt") return [s * (0.72 + 0.05 * Math.sin(a * 5)), 1.3 - 0.35 * Math.cos(a * 0.5), 0.26];
          if (id === "land") return [s * 0.649, 0.681, 0.22];
          if (id === "run") return [0.437 * s, 0.754 + 0.17 * Math.abs(swing), 0.09 - 0.44 * swing];
          return [s * (0.468 + 0.028 * Math.sin(a)), 0.577 + 0.02 * Math.cos(a), 0.091 + 0.039 * swing];
        }
        if (id === "run") return [0.15 * s, 0.131 + 0.25 * Math.max(0, lift) + 0.05 * Math.max(0, -swing), 0.31 * swing];
        if (id === "jump")
          return [
            0.19 * s,
            0.131 + (0.18 + 0.06 * s) * (0.5 - 0.5 * Math.cos(a)),
            0.044 + 0.155 * s * Math.sin(a * 0.5),
          ];
        if (id === "hurt") return [0.21 * s, 0.131 + (s > 0 ? 0.2 * Math.sin(a * 0.5) : 0), (s > 0 ? 0.24 : -0.05) * Math.sin(a * 0.5)];
        if (id === "dash") return [0.182 * s, 0.177 - 0.043 * s, -0.067 + 0.234 * s + 0.06 * swing];
        return [0.173 * s, 0.131, 0.036 * s];
      });
    return {
      clip: new AnimationClip3D(id, channels),
      loop: id !== "land" && id !== "hurt",
      events:
        id === "run"
          ? [
              { at: duration * 0.25, name: "step" },
              { at: duration * 0.75, name: "step" },
            ]
          : [],
    };
  }
  pose(dt: number, motion: Motion, expression: Expression = "bright", wind = 1) {
    this.clock += dt;
    const t = this.clock;
    this.machine.advance(dt, { motion });
    const body = this.body.position;
    for (const limb of this.limbs) {
      const { arm, sign: s, ik, target, end } = limb;
      const origin = new Vec3((arm ? 0.336 : 0.163) * s, arm ? 1.041 : 0.587, 0).add(body);
      const pole = arm ? new Vec3(s * 0.82, 0.88, -0.61) : new Vec3(s * 0.24, 0.338, 0.66);
      ik.solve(origin, target.position, pole);
      end.position.copy(ik.tip);
      end.rotation.x = arm ? -0.18 : Math.max(0, end.y - 0.15) * 1.12;
      const lift = Math.max(0, Math.min(1, (end.y - 0.82) / 0.51));
      end.rotation.z = arm ? s * lift * lift * (3 - 2 * lift) * (Math.PI + 0.38 * Math.sin(t * 10)) : 0;
    }
    const sway = this.swing.step(new Vec3(-this.drag.x * 0.05 + 0.05 * wind + 0.03 * Math.sin(t * 2.2), body.y * 1.5, -this.drag.z * 0.05), dt);
    this.lantern.rotation.set(-Math.max(-1.1, Math.min(1.1, sway.z)) - this.rotation.x, 0, Math.max(-1.1, Math.min(1.1, sway.x)) - this.rotation.z);
    this.lanternGlass.emissiveIntensity = 1.3 + 0.12 * Math.sin(t * 13) + 0.1 * Math.sin(t * 7.3);
    this.expression = expression;
    const grin = expression === "grin" ? 1 : expression === "wink" ? 0.65 : 0;
    const face = this.faceSpring.step(
      new Vec3(grin, expression === "surprise" ? 1 : 0, expression === "sleepy" ? 1 : 0),
      dt,
    );
    const wink = this.wink.step(new Vec3(expression === "wink" ? 1 : 0, 0, 0), dt).x;
    const blink = Math.max(0, 1 - Math.abs((t % 3.37) - 2.84) * 11);
    this.mouth.apply({ happy: face.x, open: face.y, closed: face.z });
    this.mouth.y = -0.236 - 0.037 * face.y;
    this.mouth.z = 0.477 - 0.029 * face.y;
    this.head.rotation.set(
      0.052 * Math.sin(t * 2.7) + face.z * 0.12 - 0.13 * face.y,
      0.132 * Math.sin(t * 1.77),
      -0.064 * Math.sin(t * 1.54) - face.x * 0.12,
    );
    const ear = this.earSpring.step(new Vec3(0.22 * face.z - 0.13 * face.y, body.y * 2, 0.1 * Math.sin(t * 4.8)), dt);
    for (let i = 0; i < 2; i++) {
      const s = 2 * i - 1,
        closed = Math.max(blink, face.z, i === 1 ? wink : 0);
      this.eyes[i].apply({ closed, happy: face.x * (1 - closed), open: face.y * (1 - closed) });
      this.highlights[2 * i].visible = closed < 0.25;
      this.highlights[2 * i + 1].visible = closed < 0.25;
      this.highlights[2 * i + 1].y = -0.052 + 0.035 * face.x;
      this.highlights[2 * i + 1].z = 0.048 - 0.004 * face.x;
      this.brows[i].y = 0.157 + 0.044 * face.y - 0.03 * face.z + 0.012 * s * Math.cos(t * 2);
      this.brows[i].rotation.z = -s * (0.2 + 0.22 * face.y);
      this.ears[i].rotation.z = -s * (0.36 + ear.x + ear.y + ear.z * s);
      this.ears[i].rotation.x = 0.057 * Math.sin(t * 2 + s) + 0.24 * face.z;
    }
    const follow = this.spring.step(
      new Vec3(body.y * 2 + 0.126 * Math.sin(t * 3), 0.32 * Math.sin(t * 2) + 0.32, 0.17 * Math.cos(t * 3.1)),
      dt,
    );
    const tip = this.tip.step(follow, dt);
    for (let i = 0; i < this.tailJoints.length; i++) {
      const t = i / 4;
      this.tailJoints[i].rotation.set(
        -0.087 + 0.356 * t + tip.x * 0.41,
        0.13 + Math.sin(((3 * tau) / 4) * t) * 0.07 + follow.y * 0.31 + t * tip.z * 0.75,
        0.04 * t,
      );
    }
    const speed = motion === "dash" ? 2.5 : motion === "run" ? 1 : motion === "hurt" ? -1.4 : 0;
    this.cloth.simulate(
      dt,
      new Vec3(wind * 4 + Math.sin(t * 6) * 4, -6 + Math.cos(t * 8) * 3, -5 - 12 * speed),
      this.collider,
    );
  }
  /** Where the lantern hangs, in world space, for its light. */
  lanternAt(out: Vec3) {
    return this.lantern.localToWorld(LANTERN, out);
  }
  get mood() {
    return this.expression;
  }
  override prepareRender3D(gpu = false) {
    if (this.visible) for (const skin of this.skins) skin.update(gpu);
  }
  dispose() {
    for (const m of this.findAll(Mesh3D)) m.geometry.dispose();
    this.cloth.material.map?.dispose();
    for (const s of this.skins) s.mesh.material.map?.dispose();
  }
}

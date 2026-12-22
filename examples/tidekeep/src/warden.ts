import { Geometry3D, Material3D, Mesh3D, Texture3D, Vec3 } from "@blackiron-studio/engine/three";
import { Batch } from "./craft.ts";
import { ash, bronze, iron, stone, v } from "./gothic.ts";
import { clamp, contactTime, swingDuration, type Swing } from "./realm.ts";

// The outer edge of the ribbon and the visible tip share the same local height.
export const swordTip = 1;

// A ridged silver silhouette with contrasting facets so it reads against either army.
export function silverSword() {
  const b = new Batch();
  b.dot(stone, 0, 0, 0, 0.104, 0.112, 0.097);
  b.round(iron, 0, -0.073, 0, 0.036, 0.227, 1, 7);
  b.round(bronze, 0, 0.111, 0, 0.064, 0.057, 0.67, 8);
  b.dot(bronze, 0, -0.177, 0, 0.05, 0.052, 0.05);
  for (const d of [-1, 1]) {
    b.beam(0xf4c475, v(0, 0.134, 0), v(d * 0.164, 0.082, 0), 0.031, 6);
    b.beam(bronze, v(d * 0.164, 0.082, 0), v(d * 0.197, 0.117, 0), 0.024, 5);
    for (const f of [-1, 1]) {
      const a = v(d * 0.066, 0.158, 0),
        c = v(d * 0.045, 0.791, 0),
        low = v(0, 0.131, 0.037 * f),
        high = v(0, 0.786, 0.024 * f);
      b.face(d === f ? 0xf9ffff : 0x9eafcd, low, a, c, high);
      b.face(0xffffff, high, c, v(0, swordTip, 0));
      b.beam(0xe4f6ff, a, c, 0.009, 4);
    }
  }
  b.block(0xffcc68, 0, 0.122, 0, 0.108, 0.11, 0.11, 0, 0, 0.785);
  const mesh = b.build();
  mesh.material.roughness = 0.37;
  return mesh;
}
export function armSection() {
  const b = new Batch();
  b.round(iron, 0, 0.5, 0, 0.083, 1, 0.85, 9);
  for (let i = 0; i < 3; i++) b.round(i === 1 ? ash : stone, 0, 0.19 + 0.24 * i, 0, 0.097 - i * 0.003, 0.22, 0.93, 8);
  b.round(bronze, 0, 0.83, 0, 0.086, 0.093, 1, 8);
  return b.build();
}

const ease = (t: number) => {
  const a = clamp(t, 0, 1);
  return a * a * (3 - 2 * a);
};
const rest = v(0.438, 0.907, 0.244);
const ready = v(0.425, 0.83, 0.351).normalize();
// The arm, glint and ribbon sample one motion curve. Contact is on the
// simulation clock, even when the renderer skips frames or the game pauses.
export function pose(s: Swing | undefined, t: number, walk = 0) {
  const hand = rest.clone(),
    axis = ready.clone();
  if (!s || t < 0 || t >= swingDuration) {
    hand.z -= walk * 0.118;
    axis.z += walk * 0.162;
    return { hand, axis: axis.normalize(), lean: 0 };
  }
  const side = s.reverse ? -1 : 1;
  const high = s.reverse ? v(0.27, 1.48, 0.42) : v(0.604, 1.342, 0.073);
  const lift = s.reverse ? v(-0.446, 0.841, 0.306) : v(0.83, 0.544, -0.18);
  const meet = v(0.238, 1.007 + 0.182 * (s.hit.height - 1), 0.519);
  const aim = v(-0.196 - s.hit.across, s.hit.height - meet.y, 0.86);
  const low = v(0.297 - 0.144 * side, 0.731, 0.367);
  const follow = v(-0.916 * side, -0.325, 0.33);
  const part = (from: Vec3, to: Vec3, t: number) => from.clone().lerp(to, ease(t));
  function curve(idle: Vec3, up: Vec3, hit: Vec3, end: Vec3) {
    if (t < 0.176) return part(idle, up, t / 0.176);
    if (t < contactTime) return part(up, hit, (t - 0.176) / (contactTime - 0.176));
    if (t < 0.49) return part(hit, end, (t - contactTime) / (0.49 - contactTime));
    return part(end, idle, (t - 0.49) / (0.84 - 0.49));
  }
  hand.copy(curve(rest, high, meet, low));
  axis.copy(curve(ready, lift, aim, follow)).normalize();
  const lean = Math.sin(Math.PI * clamp((t - 0.155) / 0.42, 0, 1));
  return { hand, axis, lean };
}
const samples = 12;
export function arcMaterial(side: number) {
  const pixels = new Uint8Array(64 * 32 * 4);
  for (let j = 0; j < 32; j++)
    for (let i = 0; i < 64; i++) {
      const u = i / 63,
        w = j / 31;
      const c = w > 0.84 ? 0xfff7de : side === 1 ? 0xff782f : 0x7bcfff;
      const alpha = (1 - u) ** 0.79 * (w > 0.84 ? 1 : w * 0.92);
      pixels.set([c >> 16, (c >> 8) & 255, c & 255, Math.round(192 * alpha)], 4 * (j * 64 + i));
    }
  return new Material3D({
    map: new Texture3D(64, 32, pixels, "linear", "clamp"),
    alphaMode: "BLEND",
    unlit: true,
    doubleSided: true,
  });
}
function ribbon(mat: Material3D) {
  const p = new Float32Array(6 * (samples + 1)),
    uv: number[] = [],
    idx: number[] = [];
  for (let i = 0; i <= samples; i++) {
    const k = i * 2;
    uv.push(i / samples, 0, i / samples, 1);
    if (i) idx.push(k - 2, k - 1, k, k, k - 1, k + 1);
  }
  const mesh = new Mesh3D(new Geometry3D(p, p, idx, uv), mat);
  mesh.visible = mesh.castShadow = mesh.receiveShadow = mesh.frustumCulled = false;
  return mesh;
}
function orient(m: Mesh3D, d: Vec3) {
  m.rotation.set(Math.atan2(d.z, d.y), 0, -Math.atan2(d.x, Math.hypot(d.y, d.z)));
}
function span(m: Mesh3D, start: Vec3, end: Vec3) {
  const d = end.clone().sub(start);
  m.position.copy(start);
  m.scale.y = d.length;
  orient(m, d);
}

export class SwordArm {
  readonly sword: Mesh3D;
  private upper: Mesh3D;
  private lower: Mesh3D;
  readonly arc: Mesh3D;
  constructor(body: Mesh3D, arm: Mesh3D, sword: Mesh3D, material: Material3D) {
    this.upper = body.add(new Mesh3D(arm.geometry, arm.material));
    this.lower = body.add(new Mesh3D(arm.geometry, arm.material));
    this.sword = body.add(new Mesh3D(sword.geometry, sword.material));
    this.upper.castShadow = this.lower.castShadow = false;
    this.arc = body.add(ribbon(material));
  }
  update(s: Swing | undefined, time: number, walk: number) {
    const t = s ? time - s.start : 0;
    const { hand, axis, lean } = pose(s, t, walk);
    const shoulder = v(0.282, 1.127, 0.026);
    const elbow = shoulder
      .clone()
      .lerp(hand, 0.52)
      .add(v(0.134, -0.167, -0.079));
    span(this.upper, shoulder, elbow);
    span(this.lower, elbow, hand);
    this.sword.position.copy(hand);
    orient(this.sword, axis);
    this.sword.glow = 0.26 + lean * 0.54;
    this.arc.visible = !!s && t > 0.176 && t < 0.655;
    if (this.arc.visible) {
      const g = this.arc.geometry;
      this.arc.opacity = 1 - ease((t - 0.456) / 0.199);
      for (let i = 0; i <= samples; i++) {
        const u = i / samples;
        const sample = pose(s, clamp(t - u * 0.154, 0.176, 0.49));
        for (let j = 0; j < 2; j++) {
          const pt = sample.hand.clone().add(sample.axis.clone().multiplyScalar(swordTip * (j ? 1 : 0.61 + 0.34 * u)));
          g.positions.set([pt.x, pt.y, pt.z], 6 * i + 3 * j);
        }
      }
      g.touch(false);
    }
    return lean;
  }
  release() {
    this.arc.parent?.remove(this.arc);
    this.arc.geometry.dispose();
    this.sword.glow = 0;
  }
}

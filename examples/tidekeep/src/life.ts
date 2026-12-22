import { EffectAtlas3D, Geometry3D as G, Material3D, Mesh3D, Node3D, type Scene3D } from "@blackiron-studio/engine/three";
import { Batch, dice, tau } from "./craft.ts";
import { Masonry, candle, v } from "./gothic.ts";
import { clamp, type Point } from "./realm.ts";

function villager(cloth: number, hood: number) {
  const b = new Masonry();
  b.round(cloth, 0, 0.42, 0, 0.23, 0.78, 0.5, 9);
  b.round(0x2a2127, 0, 0.5, 0, 0.17, 0.06, 1, 9);
  b.dot(hood, 0, 0.94, 0, 0.14, 0.17, 0.15);
  b.dot(0xc59a7c, 0, 0.92, 0.08, 0.09, 0.11, 0.08);
  for (const d of [-1, 1]) b.beam(cloth, v(d * 0.13, 0.72, 0), v(d * 0.21, 0.48, 0.12), 0.055, 6);
  b.beam(0x2b2430, v(0.21, 0.48, 0.12), v(0.25, 0.62, 0.3), 0.018, 5);
  b.round(candle, 0.25, 0.5, 0.31, 0.05, 0.12, 0.85, 6);
  b.round(0x26232a, 0.25, 0.57, 0.31, 0.062, 0.03, 0.5, 6);
  return b.build();
}
function sheep() {
  const b = new Batch();
  b.crag(0xb8b4b6, 0, 0.27, 0, 0.17, 0.15, 0.24);
  b.crag(0x9d9a9f, 0, 0.32, -0.08, 0.15, 0.12, 0.15);
  b.dot(0x29242a, 0, 0.3, 0.26, 0.06, 0.07, 0.09);
  for (const x of [-0.08, 0.08]) for (const z of [-0.12, 0.12]) b.round(0x29242a, x, 0.07, z, 0.025, 0.15, 1, 5);
  return b.build();
}
function hen() {
  const b = new Batch();
  b.crag(0x8d4a34, 0, 0.12, 0, 0.075, 0.07, 0.1);
  b.dot(0xa8593c, 0, 0.21, 0.08, 0.035, 0.05, 0.035);
  b.dot(0xc8242c, 0, 0.26, 0.085, 0.012, 0.022, 0.025);
  b.face(0x3b2320, v(-0.03, 0.14, -0.08), v(0.03, 0.14, -0.08), v(0, 0.24, -0.16));
  return b.build();
}
function wing() {
  return new G([0, 0, -0.09, 0, 0, 0.09, 0.3, 0.02, -0.03, 0.17, 0, -0.13], [0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0], [0, 1, 2, 0, 2, 3]);
}
// Closed walks through the village: gate, well, garrison, cart and homestead.
const walks: Point[][] = [
  [
    { x: -12.2, z: 1.6 },
    { x: -11.8, z: 0.4 },
    { x: -8.4, z: 0.2 },
    { x: -5.4, z: -1.3 },
    { x: -5.3, z: -3.1 },
    { x: -5.4, z: -1.4 },
    { x: -8.2, z: 0.1 },
    { x: -11.6, z: 0.3 },
  ],
  [
    { x: -13.6, z: 2.5 },
    { x: -13.2, z: 1.6 },
    { x: -13, z: -0.4 },
    { x: -13.4, z: -2 },
    { x: -13.6, z: -0.2 },
    { x: -13.6, z: 1.4 },
  ],
  [
    { x: -8.5, z: 6.2 },
    { x: -7.6, z: 4.9 },
    { x: -7.4, z: 3.4 },
    { x: -5, z: 2.1 },
    { x: -7.6, z: 3.2 },
    { x: -8, z: 5 },
  ],
];
type Walker = { node: Node3D; path: Point[]; leg: number; t: number; wait: number; glow: Mesh3D };
/** Cosmetic residents. They keep out of the simulation and hurry indoors while a fight is near. */
export class Life {
  private folk: Walker[] = [];
  private flock: { node: Node3D; phase: number; x: number; z: number; r: number; wings: Mesh3D[] }[] = [];
  private grazing: { node: Mesh3D; x: number; z: number; phase: number; hen: boolean }[] = [];
  private leaves: { m: Mesh3D; x: number; y: number; z: number; k: number }[] = [];
  private quad = G.plane(1, 1);
  constructor(scene: Scene3D) {
    const w = scene.world3D,
      atlas = EffectAtlas3D.standard(),
      rand = dice(414);
    const kinds = [villager(0x5a4a55, 0x3e3440), villager(0x6b3a33, 0x4a2a2b), villager(0x4d5a52, 0x39443f)];
    for (let i = 0; i < 5; i++) {
      const node = w.add(new Node3D()),
        k = kinds[i % 3];
      node.add(new Mesh3D(k.geometry, k.material));
      const glow = node.add(new Mesh3D(this.quad, atlas.material)).setPosition(0.2, 0.06, 0.3);
      glow.setScale(2, 1, 2);
      atlas.apply(glow, "glow");
      glow.tint = 0xffeccf;
      glow.opacity = 0.2;
      glow.castShadow = glow.receiveShadow = false;
      const path = walks[i % 3];
      this.folk.push({ node, path, leg: (i * 2) % path.length, t: rand(), wait: rand() * 2, glow });
    }
    const wool = sheep(),
      bird = hen();
    for (let i = 0; i < 5; i++) {
      const x = -14.1 + (i % 3) * 0.66,
        z = -6.2 + Math.floor(i / 3) * 0.7;
      const node = w.add(new Mesh3D(wool.geometry, wool.material)).setPosition(x, 0, z);
      node.rotation.y = rand() * tau;
      this.grazing.push({ node, x, z, phase: rand() * 9, hen: false });
    }
    for (let i = 0; i < 6; i++) {
      const x = -4.1 + rand() * 0.9,
        z = -3.8 + rand() * 0.9;
      const node = w.add(new Mesh3D(bird.geometry, bird.material)).setPosition(x, 0, z);
      node.castShadow = false;
      this.grazing.push({ node, x, z, phase: rand() * 9, hen: true });
    }
    const dark = new Material3D({ color: 0x1b1c26, roughness: 0.8, doubleSided: true }),
      feather = wing(),
      torso = G.sphere(1, 6, 4);
    for (let i = 0; i < 9; i++) {
      const node = w.add(new Node3D());
      const trunk = node.add(new Mesh3D(torso, dark)).setScale(0.05, 0.045, 0.15);
      trunk.castShadow = false;
      const wings = [-1, 1].map((d) => {
        const m = node.add(new Mesh3D(feather, dark));
        m.scale.x = d;
        m.castShadow = false;
        return m;
      });
      this.flock.push({ node, phase: rand() * tau, x: i < 5 ? -13 : 9, z: i < 5 ? -7.4 : -7.8, r: 1.7 + rand() * 2.3, wings });
    }
    const petal = new Material3D({ color: 0xffffff, roughness: 0.9, doubleSided: true });
    for (let i = 0; i < 64; i++) {
      const m = w.add(new Mesh3D(this.quad, petal));
      m.tint = [0x8f1a22, 0xb42a28, 0x6a1220, 0xd6dfef][i % 4];
      m.castShadow = false;
      const s = i % 4 === 3 ? 0.035 : 0.075 + rand() * 0.04;
      m.setScale(s, 1, s * 0.72);
      this.leaves.push({ m, x: rand(), y: rand(), z: rand(), k: rand() * tau });
    }
  }
  /** `danger` holds the positions of raiders on the west bank. */
  update(dt: number, t: number, cx: number, cz: number, danger: readonly Point[]) {
    for (const f of this.folk) {
      const near = danger.some((p) => Math.hypot(p.x - f.node.x, p.z - f.node.z) < 4.5);
      const a = f.path[f.leg],
        b = f.path[(f.leg + 1) % f.path.length];
      if (f.wait > 0 && !near) f.wait -= dt;
      else {
        f.t += (dt * (near ? 1.9 : 0.72)) / Math.max(0.2, Math.hypot(b.x - a.x, b.z - a.z));
        if (f.t >= 1) {
          f.t = 0;
          f.leg = (f.leg + 1) % f.path.length;
          f.wait = (f.leg * 7) % 3 === 0 ? 2.4 : 0;
        }
      }
      const k = f.t,
        moving = f.wait <= 0;
      const turn = Math.atan2(b.x - a.x, b.z - a.z) - f.node.rotation.y;
      f.node.rotation.y += Math.atan2(Math.sin(turn), Math.cos(turn)) * Math.min(1, dt * 6);
      f.node.setPosition(a.x + (b.x - a.x) * k, moving ? Math.abs(Math.sin(t * 7 + f.leg)) * 0.04 : 0, a.z + (b.z - a.z) * k);
      f.node.rotation.z = moving ? Math.sin(t * 7 + f.leg) * 0.05 : 0;
      f.glow.opacity = 0.18 + 0.03 * Math.sin(t * 11 + f.leg);
    }
    for (const g of this.grazing) {
      const c = Math.sin(t * 0.31 + g.phase),
        peck = Math.max(0, Math.sin(t * (g.hen ? 5 : 1.1) + g.phase * 3));
      g.node.x = g.x + c * 0.22;
      g.node.z = g.z + Math.cos(t * 0.23 + g.phase) * 0.2;
      g.node.rotation.y = c * 1.6 + g.phase;
      g.node.rotation.x = peck * (g.hen ? 0.5 : 0.12);
    }
    for (const b of this.flock) {
      const a = t * (0.42 + b.r * 0.03) + b.phase;
      b.node.setPosition(b.x + Math.sin(a) * b.r * 1.7, 3.5 + b.r * 0.35 + Math.sin(a * 2.3) * 0.4, b.z + Math.cos(a) * b.r);
      b.node.rotation.y = a + Math.PI / 2;
      b.node.rotation.z = -0.24;
      const flap = Math.sin(t * 9 + b.phase * 5) * clamp(Math.sin(t * 0.9 + b.phase) + 0.7, 0.12, 1);
      b.wings.forEach((m, i) => (m.rotation.z = (i ? 1 : -1) * flap * 0.8));
    }
    for (const l of this.leaves) {
      const wrap = (n: number) => n - Math.floor(n);
      const y = wrap(l.y - t * (0.045 + (l.k % 1) * 0.03)),
        x = wrap(l.x + t * 0.022 - cx / 34 + 0.02 * Math.sin(t + l.k)),
        z = wrap(l.z + t * 0.008 - cz / 24);
      l.m.setPosition(cx + (x - 0.5) * 34, 0.05 + y * 5, cz + (z - 0.5) * 24);
      l.m.rotation.set(t * 1.7 + l.k, t * 0.8 + l.k, Math.sin(t * 2 + l.k));
    }
  }
}

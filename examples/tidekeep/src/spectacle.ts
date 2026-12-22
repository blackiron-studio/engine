import {
  CameraShake3D,
  Debris3D,
  Effects3D,
  Geometry3D as G,
  LightPool3D,
  Material3D,
  Mesh3D,
  Vec3,
  type Scene3D,
} from "@blackiron-studio/engine/three";
import { dice, tau } from "./craft.ts";
import type { Point } from "./realm.ts";

type P3 = Readonly<{ x: number; y: number; z: number }>;
const ember = [0xfff0c0, 0xff9a3c, 0xc23410] as const,
  arcane = [
    [0xffffff, 0xffffff, 0xffffff],
    [0xfff1dc, 0xff4a3a, 0x8f0b22],
    [0xf3fbff, 0x86c8ff, 0x2a4fb0],
  ] as const;
type Fall = { x: number; z: number; r: number; age: number; clock: number };
type Blaze = { at: Vec3; size: number; left: number; clock: number };

/** Recipes for everything that flies, burns or breaks. Game rules never read from here. */
export class Spectacle {
  readonly fx: Effects3D;
  private lights: LightPool3D;
  private debris: Debris3D;
  readonly shake = new CameraShake3D("tidekeep");
  private rand = dice(5150);
  private chunk = G.box();
  private stone = new Material3D({ color: 0x6d6b78, roughness: 0.9 });
  private wood = new Material3D({ color: 0x543a34, roughness: 0.9 });
  private blazes: Blaze[] = [];
  private falls: Fall[] = [];
  /** Lowers bursts and stops camera shake for players who ask for less motion. */
  calm = false;
  constructor(scene: Scene3D) {
    const w = scene.world3D;
    this.fx = w.add(new Effects3D({ capacity: 440, decals: 56, seed: "thornwood" }));
    this.lights = w.add(new LightPool3D(4));
    this.debris = w.add(new Debris3D(64));
    this.debris.floor = 0.04;
  }
  private r(a: number, b: number) {
    return a + (b - a) * this.rand();
  }
  private sparks(at: P3, dir: P3, n: number, speed: number, colors: readonly number[], size = 0.028) {
    for (let i = 0; i < n; i++)
      this.fx.spawn({
        texture: "streak",
        kind: "streak",
        position: at,
        velocity: {
          x: dir.x * speed + this.r(-1, 1) * speed * 0.62,
          y: dir.y * speed + this.r(0.1, 1) * speed * 0.62,
          z: dir.z * speed + this.r(-1, 1) * speed * 0.62,
        },
        lifetime: this.r(0.2, 0.46),
        size,
        stretch: 0.045,
        maxLength: 0.5,
        colors,
        glow: 1.6,
        gravity: 9,
        drag: 1.4,
        fadeOut: 0.6,
      });
  }
  dust(at: P3, size: number, n = 1, spread = 0.4, tone = 0x9a9094) {
    for (let i = 0; i < n; i++) {
      const a = this.rand() * tau;
      this.fx.spawn({
        texture: "smoke",
        position: { x: at.x + Math.sin(a) * spread * 0.4, y: at.y + 0.08, z: at.z + Math.cos(a) * spread * 0.4 },
        velocity: { x: Math.sin(a) * spread + 0.15, y: this.r(0.12, 0.42), z: Math.cos(a) * spread },
        lifetime: this.r(0.7, 1.35),
        size: size * 0.45,
        endSize: size * this.r(1.2, 1.9),
        grow: 2,
        colors: [tone, 0x6e6a75],
        opacity: 0.3,
        fadeIn: 0.1,
        fadeOut: 0.25,
        drag: 1.6,
        spin: this.r(-0.6, 0.6),
      });
    }
  }
  /** Steel on steel, or a blade finding the armour behind the shield. */
  clash(at: P3, bearing: number, zone: string, side: number) {
    const steel = zone === "Shield" || zone === "Helm",
      dir = { x: Math.sin(bearing) * 0.55, y: 0.35, z: Math.cos(bearing) * 0.55 };
    this.fx.spawn({
      texture: "star",
      position: at,
      lifetime: 0.11,
      size: steel ? 0.72 : 0.42,
      endSize: steel ? 0.4 : 0.25,
      colors: [0xfff6da, 0xffb05a],
      glow: 0.7,
      opacity: steel ? 0.8 : 0.45,
    });
    this.sparks(at, dir, steel ? 11 : 5, steel ? 4.6 : 3, steel ? ember : [0xffc7a0, 0xd8402c, 0x5c0d16]);
    if (steel) this.lights.flash(at, { color: 0xffb468, intensity: 3.4, range: 2.4, lifetime: 0.12 });
    else
      this.fx.spawn({
        texture: "smoke",
        position: at,
        velocity: { x: dir.x, y: 0.5, z: dir.z },
        lifetime: 0.32,
        size: 0.18,
        endSize: 0.5,
        colors: [side === 1 ? 0x8e1522 : 0x46566f, 0x2c0a12],
        opacity: 0.5,
        fadeOut: 0.2,
      });
  }
  /** Gathering light at the tip of the staff, then a lance towards the target. */
  cast(from: P3, side: number) {
    const c = arcane[side];
    this.fx.spawn({ texture: "star", position: from, lifetime: 0.24, size: 1.1, endSize: 0.3, colors: [c[0], c[1]], glow: 1.6 });
    this.fx.spawn({ texture: "ring", position: from, lifetime: 0.3, size: 0.2, endSize: 1.1, colors: [c[1]], glow: 1, opacity: 0.7, fadeOut: 0.1 });
    this.lights.flash(from, { color: c[1], intensity: 10, range: 3.6, lifetime: 0.28 });
  }
  loose(from: P3, to: P3) {
    const d = Math.hypot(to.x - from.x, to.z - from.z) || 1;
    this.sparks(from, { x: (to.x - from.x) / d, y: 0.2, z: (to.z - from.z) / d }, 4, 2, ember);
    this.dust(from, 0.3, 1, 0.2, 0xb9a48c);
  }
  trail(at: P3, side: number, arrow: boolean) {
    const c = arrow ? ember : arcane[side];
    this.fx.spawn({
      texture: "glow",
      position: at,
      velocity: { x: this.r(-0.3, 0.3), y: this.r(-0.1, 0.4), z: this.r(-0.3, 0.3) },
      lifetime: arrow ? 0.24 : 0.34,
      size: arrow ? 0.17 : 0.32,
      endSize: 0.04,
      colors: c,
      glow: 1.2,
      opacity: 0.8,
      fadeOut: 0.1,
    });
  }
  burst(at: P3, side: number) {
    const c = arcane[side];
    this.fx.spawn({ texture: "glow", position: at, lifetime: 0.24, size: 1.35, endSize: 0.4, colors: [c[0], c[1]], glow: 0.7, opacity: 0.8 });
    this.fx.spawn({
      texture: "ring",
      kind: "flat",
      position: { x: at.x, y: Math.max(0.12, at.y * 0.25), z: at.z },
      lifetime: 0.42,
      size: 0.4,
      endSize: 2.5,
      grow: 2.4,
      colors: [c[1], c[2]],
      glow: 1,
      opacity: 0.75,
      fadeOut: 0.2,
    });
    this.sparks(at, { x: 0, y: 0.5, z: 0 }, 9, 3.4, c, 0.034);
    this.lights.flash(at, { color: c[1], intensity: 7, range: 3.8, lifetime: 0.26 });
    this.mark(at, 0.9, 0.45, 7);
  }
  splinter(at: P3, bearing: number) {
    const dir = { x: Math.sin(bearing), y: 0.5, z: Math.cos(bearing) };
    this.dust(at, 0.8, 2, 0.6);
    this.sparks(at, dir, 4, 2.6, ember);
    if (this.calm) return;
    for (let i = 0; i < 2; i++) this.throw(at, 0.055 + this.rand() * 0.06, 1.4, i % 2 === 0, dir, 1.6);
  }
  private throw(at: P3, size: number, spread: number, stone: boolean, dir: P3, lifetime: number) {
    const m = new Mesh3D(this.chunk, stone ? this.stone : this.wood);
    m.castShadow = false;
    m.setPosition(at.x, at.y, at.z).setScale(size * this.r(0.8, 1.7), size, size * (stone ? this.r(0.8, 1.4) : 2.6));
    m.rotation.set(this.r(0, 6), this.r(0, 6), 0);
    this.debris.launch(m, {
      velocity: { x: dir.x * spread + this.r(-1, 1) * spread, y: this.r(1.5, 3.8), z: dir.z * spread + this.r(-1, 1) * spread },
      spin: { x: this.r(-9, 9), y: this.r(-5, 5), z: this.r(-9, 9) },
      radius: size * 0.5,
      lifetime,
      sink: 0.6,
    });
  }
  /** Let a dropped sword or shield tumble clear of its owner. */
  disarm(blade: Mesh3D, bearing: number) {
    if (this.calm) return;
    blade.castShadow = false;
    this.debris.launch(blade, {
      velocity: { x: -Math.sin(bearing) * 1.7 + this.r(-0.7, 0.7), y: 3, z: -Math.cos(bearing) * 1.7 + this.r(-0.7, 0.7) },
      spin: { x: this.r(-9, 9), y: 3, z: this.r(6, 12) },
      radius: 0.06,
      lifetime: 2.4,
      sink: 0.5,
    });
  }
  mark(at: P3, size: number, opacity: number, lifetime: number) {
    this.fx.decal({
      texture: "scorch",
      position: { x: at.x, y: 0.012, z: at.z },
      normal: { x: 0, y: 1, z: 0 },
      lifetime,
      size,
      colors: [0x0c090d],
      opacity,
      fadeOut: 0.7,
    });
  }
  /** A tongue of flame with its smoke. Call at a steady rate while something burns. */
  flame(at: P3, size: number, smoke = 0.3) {
    this.fx.spawn({
      texture: "fire",
      position: { x: at.x + this.r(-0.3, 0.3) * size, y: at.y, z: at.z + this.r(-0.2, 0.2) * size },
      velocity: { x: 0.16, y: 0.85 * Math.sqrt(size) + 0.25, z: 0 },
      lifetime: this.r(0.42, 0.75),
      size: size * this.r(0.62, 0.95),
      endSize: size * 0.12,
      grow: 0.8,
      colors: [0xffe3a0, 0xff8a2c, 0x9a2410],
      glow: 1.2,
      opacity: 0.85,
      fadeIn: 0.12,
      fadeOut: 0.45,
      spin: this.r(-2, 2),
    });
    if (this.rand() < smoke)
      this.fx.spawn({
        texture: "smoke",
        position: { x: at.x, y: at.y + size * 0.8, z: at.z },
        velocity: { x: 0.36, y: 0.9, z: -0.05 },
        lifetime: 2.4,
        size: size * 0.8,
        endSize: size * 3,
        colors: [0x584a4c, 0x34313c],
        opacity: 0.38,
        fadeIn: 0.18,
        fadeOut: 0.3,
        spin: this.r(-0.4, 0.4),
      });
    if (this.rand() < 0.4)
      this.fx.spawn({
        texture: "dot",
        position: at,
        velocity: { x: this.r(-0.1, 0.7), y: this.r(1, 2.2), z: this.r(-0.3, 0.3) },
        lifetime: this.r(0.8, 1.7),
        size: 0.07,
        colors: ember,
        glow: 2,
        drag: 0.4,
      });
  }
  chimney(at: P3) {
    this.fx.spawn({
      texture: "smoke",
      position: at,
      velocity: { x: 0.24, y: 0.5, z: -0.03 },
      lifetime: 3.6,
      size: 0.2,
      endSize: 1.25,
      colors: [0x9aa1b6, 0x6d7488],
      opacity: 0.24,
      fadeIn: 0.12,
      fadeOut: 0.25,
      spin: this.r(-0.3, 0.3),
    });
  }
  /** The end of a building: thrown masonry, rolling dust and a fire that lights the ground. */
  collapse(at: Point, r: number) {
    this.falls.push({ x: at.x, z: at.z, r, age: 0, clock: 0 });
    this.mark({ x: at.x, y: 0, z: at.z }, r * 3.1, 0.75, 80);
    this.kick(0.09, 1.3);
  }
  private topple(f: Fall, dt: number) {
    const { r } = f,
      before = f.age;
    f.age += dt;
    const height = r * 1.9 * Math.max(0.12, 1 - f.age / 1.3);
    if (before < 0.02 || (before < 1.1 && f.age >= 1.1)) {
      const big = before > 0.5,
        c = { x: f.x, y: big ? 0.6 : height * 0.7, z: f.z + r * 0.9 };
      this.sparks(c, { x: 0, y: 1, z: 0.3 }, this.calm ? 8 : big ? 30 : 14, big ? 6 : 4, ember, 0.042);
      this.lights.flash(c, { color: 0xff8a3c, intensity: big ? 40 : 18, range: 8, lifetime: big ? 1 : 0.5 });
      if (big) {
        this.kick(0.24, 0.55);
        this.fx.spawn({ texture: "ring", kind: "flat", position: { x: f.x, y: 0.14, z: f.z }, lifetime: 0.7, size: r, endSize: r * 5.4, grow: 2, colors: [0xffc790, 0x86706a], opacity: 0.6, fadeOut: 0.1 });
        this.ignite({ x: f.x, y: 0.55, z: f.z + r * 0.25 }, 1, 22);
        this.ignite({ x: f.x - r * 0.55, y: 0.35, z: f.z + r * 0.4 }, 0.7, 15);
        this.ignite({ x: f.x + r * 0.6, y: 0.35, z: f.z + r * 0.1 }, 0.6, 12);
      }
      if (!this.calm)
        for (let i = 0; i < (big ? 18 : 10); i++)
          this.throw(
            { x: f.x + this.r(-r, r) * 0.7, y: big ? this.r(0.3, 0.9) : height * this.r(0.5, 1), z: f.z + this.r(0, r) },
            0.09 + this.rand() * 0.16,
            r * 1.4,
            i % 3 > 0,
            { x: 0, y: 0, z: 0.4 },
            3.4,
          );
    }
    if (f.age > 1.7 || (f.clock -= dt) > 0) return;
    f.clock = 0.05;
    // Dust rolls out towards the viewer as well as up, in front of the falling walls.
    for (let i = 0; i < 2; i++) {
      const a = this.r(-1.9, 1.9),
        near = f.age > 0.9;
      this.fx.spawn({
        texture: "smoke",
        position: {
          x: f.x + Math.sin(a) * r * this.r(0.6, 1.1),
          y: near ? this.r(0.5, 1.5) : this.r(0.4, 1) * height + 0.4,
          z: f.z + Math.cos(a) * r + r * 0.45,
        },
        velocity: { x: Math.sin(a) * r * (near ? 2 : 0.8), y: this.r(0.6, 1.9), z: Math.cos(a) * r * (near ? 1.5 : 0.6) },
        lifetime: this.r(1.4, 2.6),
        size: r * 0.5,
        endSize: r * this.r(1.3, 2),
        grow: 2.2,
        colors: [0xe6d8cc, 0x8f8a96],
        opacity: 0.6,
        fadeIn: 0.05,
        fadeOut: 0.3,
        drag: 1.7,
        spin: this.r(-0.7, 0.7),
      });
    }
    this.flame({ x: f.x + this.r(-r, r) * 0.6, y: height * 0.6 + 0.3, z: f.z + r * 0.8 }, 0.9, 0.2);
  }
  /** Fire spreads over a damaged building. `harm` runs from 0 to 1. */
  burn(at: Point, r: number, height: number, harm: number) {
    const n = Math.ceil(harm * 4);
    for (let i = 0; i < n; i++) {
      const u = Math.sin(i * 2.4 + 0.7) * 0.72,
        k = [0.86, 0.6, 0.95, 0.5][i % 4];
      if (this.rand() < 0.72)
        this.flame({ x: at.x + u * r, y: height * k, z: at.z + r * (0.95 - k * 0.55) }, 0.42 + 0.5 * harm, 0.4);
    }
    if (harm > 0.5 && this.rand() < 0.45)
      this.lights.flash({ x: at.x, y: height * 0.75, z: at.z + r * 1.1 }, { color: 0xff7c30, intensity: 16 * harm, range: 5, lifetime: 0.4, falloff: 1 });
  }
  ignite(at: P3, size: number, seconds: number) {
    this.blazes.push({ at: new Vec3(at.x, at.y, at.z), size, left: seconds, clock: 0 });
    if (this.blazes.length > 10) this.blazes.shift();
  }
  kick(strength: number, seconds: number) {
    if (!this.calm) this.shake.kick(strength, seconds);
  }
  /** Expanding ripple and four closing chevrons where an order lands. */
  order(at: P3, enemy: boolean) {
    const colors = enemy ? [0xffe2c4, 0xff4a34] : [0xfff4d8, 0xe9b765];
    for (let i = 0; i < 2; i++)
      this.fx.spawn({ texture: "ring", kind: "flat", position: at, lifetime: 0.5 + i * 0.22, size: 0.3, endSize: enemy ? 2 : 1.5, grow: 2, colors, glow: 0.9, opacity: 0.9, fadeOut: 0.3 });
    for (let i = 0; i < 4; i++) {
      const a = (i * tau) / 4 + Math.PI / 4;
      this.fx.spawn({
        texture: "streak",
        kind: "streak",
        position: { x: at.x + Math.sin(a) * 0.85, y: at.y + 0.02, z: at.z + Math.cos(a) * 0.85 },
        velocity: { x: -Math.sin(a) * 1.5, y: 0, z: -Math.cos(a) * 1.5 },
        lifetime: 0.44,
        size: 0.11,
        length: 0.42,
        colors,
        glow: 1.2,
        fadeOut: 0.5,
      });
    }
  }
  /** Motes that rise when work finishes or a recruit steps out. */
  bless(at: P3, color: number, n = 10) {
    this.fx.spawn({ texture: "ring", kind: "flat", position: { x: at.x, y: 0.13, z: at.z }, lifetime: 0.7, size: 0.4, endSize: 2.3, grow: 2, colors: [color], glow: 0.7, opacity: 0.6, fadeOut: 0.2 });
    for (let i = 0; i < n; i++)
      this.fx.spawn({
        texture: "dot",
        position: { x: at.x + this.r(-0.5, 0.5), y: at.y + this.r(-0.3, 0.3), z: at.z + this.r(-0.5, 0.5) },
        velocity: { x: 0, y: this.r(0.6, 1.7), z: 0 },
        lifetime: this.r(0.5, 1),
        size: 0.11,
        colors: [0xfff3d0, color],
        glow: 1.5,
      });
  }
  update(dt: number) {
    for (const f of this.falls) this.topple(f, dt);
    this.falls = this.falls.filter((f) => f.age < 1.8);
    for (const b of this.blazes) {
      b.left -= dt;
      if ((b.clock -= dt) > 0) continue;
      b.clock = 0.11;
      const k = Math.min(1, b.left / 5);
      this.flame(b.at, b.size * (0.35 + 0.65 * k), 0.34);
      if (b.size > 0.8) this.lights.flash(b.at, { color: 0xff7c30, intensity: 15 * k, range: 5.5, lifetime: 0.36, falloff: 1 });
    }
    this.blazes = this.blazes.filter((b) => b.left > 0);
    return this.shake.update(dt);
  }
  reset() {
    this.blazes = [];
    this.falls = [];
    this.fx.reset();
    this.lights.reset();
    this.shake.reset();
    this.debris.reset();
  }
  dispose() {
    this.reset();
    this.chunk.dispose();
  }
}

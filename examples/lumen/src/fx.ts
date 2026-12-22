// Moments and small life: footfalls, ripples, the dash trail, a core's return, petals and fireflies.
import {
  EffectAtlas3D, Effects3D, Geometry3D, LightPool3D, Material3D, Mesh3D, Texture3D, standardEffectCells, type Camera3D, type Scene3D,
} from "@blackiron-studio/engine/three";
import { CORES, OBSTACLES } from "./game.ts";
import { TAU, clamp01, lerp, mixHex, once, sequence, smooth } from "./kit.ts";

type At = Readonly<{ x: number; y: number; z: number }>;
const GOLD = 0xffa038, PALE = 0xffd39a, SEA = 0x86f7e2;

const atlas = () =>
  once("effects", () => {
    const petal = (u: number, v: number) => {
      const x = (u - 0.5) * 2, y = (v - 0.5) * 2, half = 0.52 * Math.sqrt(Math.max(0, 1 - y * y)) * (1 - 0.35 * y);
      return [0.8 + 0.2 * (1 - Math.abs(x) * 2), Math.abs(y) < 0.96 && Math.abs(x) < half ? clamp01((half - Math.abs(x)) * 14) : 0] as const;
    };
    const ripple = (u: number, v: number) => {
      const r = Math.hypot(u - 0.5, v - 0.5) * 2;
      return [1, r >= 1 ? 0 : clamp01(Math.exp(-(((r - 0.9) / 0.026) ** 2)) + 0.12 * smooth(0.55, 0.9, r) * (r < 0.9 ? 1 : 0) + 0.35 * Math.exp(-(((r - 0.68) / 0.024) ** 2)))] as const;
    };
    const flare = (u: number, v: number) => {
      const x = Math.abs(u - 0.5) * 2, y = Math.abs(v - 0.5) * 2, r = Math.hypot(x, y);
      return [1, r >= 1 ? 0 : clamp01(Math.exp(-r * r * 26) + (Math.exp(-y * 46) * (1 - x) ** 2 + Math.exp(-x * 46) * (1 - y) ** 2) * 0.9)] as const;
    };
    const { glow, dot, smoke, star, streak } = standardEffectCells();
    return new EffectAtlas3D({
      glow, dot, smoke, star, streak,
      petal: { width: 32, height: 32, paint: petal },
      ripple: { width: 128, height: 128, paint: ripple },
      flare: { width: 128, height: 128, paint: flare },
    });
  });

/** A soft upright beam that turns to face the camera. */
function beamTexture() {
  return once("beam", () => {
    const w = 64, h = 64, d = new Uint8Array(w * h * 4);
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const u = Math.abs((x + 0.5) / w - 0.5) * 2, v = (y + 0.5) / h, core = Math.exp(-u * u * 22), skirt = Math.exp(-u * u * 5) * (1 - u);
        d.set([255, 255, 255, 255 * clamp01((core * 0.6 + skirt * 0.4) * (1 - v) ** 1.5 * smooth(0, 0.04, v))], (y * w + x) * 4);
      }
    return new Texture3D(w, h, d, "linear", "clamp");
  });
}
export class Beam extends Mesh3D {
  constructor(private readonly camera: Camera3D, private readonly wide: number, private readonly tall: number, color: number) {
    super(
      once("beamQuad", () => new Geometry3D([-0.5, 0, 0, 0.5, 0, 0, 0.5, 1, 0, -0.5, 1, 0], [0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1], [0, 1, 2, 0, 2, 3], [0, 0, 1, 0, 1, 1, 0, 1])),
      new Material3D({ map: beamTexture(), color, emissive: color, emissiveIntensity: 0.35, alphaMode: "BLEND", unlit: true, doubleSided: true, fog: false }),
    );
    this.castShadow = this.receiveShadow = false;
    this.show(1);
  }
  show(power: number, stretch = 1) {
    this.visible = power > 0.01;
    this.opacity = clamp01(power);
    this.setScale(this.wide, this.tall * stretch, 1);
  }
  override prepareRender3D() {
    this.rotation.y = Math.atan2(this.camera.position.x - this.x, this.camera.position.z - this.z);
  }
}

export class Magic {
  readonly sprites: Effects3D;
  readonly lights: LightPool3D;
  private readonly rand = sequence(88);
  private readonly petals: Mesh3D[] = [];
  private readonly flies: Mesh3D[] = [];
  constructor(scene: Scene3D, rich: boolean) {
    const w = scene.world3D;
    this.sprites = w.add(new Effects3D({ capacity: rich ? 240 : 130, decals: 0, seed: "lumen", camera: scene.camera3D, atlas: atlas() }));
    this.lights = w.add(new LightPool3D(2));
    const leaf = once("fallingPetal", () => new Geometry3D(
      [0, 0, -0.085, 0.05, 0.016, 0, 0, 0, 0.085, -0.05, 0.016, 0], [0.2, 0.9, 0, 0.4, 0.9, 0, 0.2, 0.9, 0, -0.4, 0.9, 0], [0, 2, 1, 0, 3, 2])),
      paper = new Material3D({ roughness: 0.75, doubleSided: true, emissive: 0xff8a78, emissiveIntensity: 0.12 });
    for (let i = 0; i < (rich ? 132 : 56); i++) {
      const m = w.add(new Mesh3D(leaf, paper));
      m.castShadow = false;
      m.tint = [0xffc4bd, 0xff9fae, 0xffe3d6, 0xf4899f][i % 4];
      this.petals.push(m);
    }
    for (let i = 0; i < (rich ? 34 : 16); i++) {
      const m = w.add(new Mesh3D(once("fly", () => Geometry3D.sphere(0.024, 6, 4)), once("flyMat", () => new Material3D({ color: 0xffc850, emissive: 0xffa82a, emissiveIntensity: 0.7, unlit: true }))));
      m.castShadow = false;
      this.flies.push(m);
    }
  }
  private r(a: number, b: number) {
    return lerp(a, b, this.rand());
  }
  ripple(x: number, y: number, z: number, size = 1.1, opacity = 0.6) {
    this.sprites.spawn({ texture: "ripple", kind: "flat", position: { x, y, z }, lifetime: 0.95, size: size * 0.2, endSize: size, grow: 1.7, colors: [0xffffff, SEA], opacity, fadeOut: 0.15 });
  }
  step(at: At, wet: boolean, lit: number) {
    if (wet) {
      this.ripple(at.x, 0.075, at.z, 1.35, 0.75);
      for (let i = 0; i < 4; i++)
        this.sprites.spawn({ texture: "dot", position: { x: at.x, y: 0.1, z: at.z }, velocity: { x: this.r(-1, 1), y: this.r(1.1, 2), z: this.r(-1, 1) }, gravity: 8, lifetime: 0.34, size: 0.11, colors: [0xffffff, SEA], glow: 0.4 });
      return;
    }
    this.sprites.spawn({ texture: "smoke", position: { x: at.x, y: 0.1, z: at.z }, velocity: { x: this.r(-0.3, 0.3), y: 0.35, z: this.r(-0.3, 0.3) }, drag: 2, lifetime: 0.5, size: 0.16, endSize: 0.5, colors: [0xf0ddbb], opacity: 0.32, fadeOut: 0.1 });
    // The garden answers his feet once it is awake.
    if (this.rand() < lit) this.sprites.spawn({ texture: "petal", position: { x: at.x, y: 0.12, z: at.z }, velocity: { x: this.r(-0.8, 0.8), y: this.r(0.8, 1.6), z: this.r(-0.8, 0.8) }, gravity: 1.8, drag: 1.2, spin: this.r(-5, 5), lifetime: 1.1, size: 0.13, colors: [0xffb9bd] });
  }
  jump(at: At) {
    this.sprites.spawn({ texture: "ripple", kind: "flat", position: { x: at.x, y: 0.05, z: at.z }, lifetime: 0.4, size: 0.4, endSize: 1.7, grow: 2, colors: [0xfff1d2], opacity: 0.55, fadeOut: 0 });
  }
  land(at: At) {
    this.sprites.spawn({ texture: "ripple", kind: "flat", position: { x: at.x, y: 0.05, z: at.z }, lifetime: 0.45, size: 0.5, endSize: 2, grow: 2, colors: [0xfff1d2], opacity: 0.6, fadeOut: 0 });
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU + this.rand();
      this.sprites.spawn({ texture: "smoke", position: { x: at.x + Math.cos(a) * 0.2, y: 0.1, z: at.z + Math.sin(a) * 0.2 }, velocity: { x: Math.cos(a) * 1.7, y: 0.3, z: Math.sin(a) * 1.7 }, drag: 3.6, lifetime: 0.55, size: 0.2, endSize: 0.62, colors: [0xf0ddbb], opacity: 0.4, fadeOut: 0.1 });
    }
  }
  /** One step of the dash: a ribbon of light, a ghost of warmth and air pulled along. */
  dash(at: At, dx: number, dz: number, first: boolean) {
    if (first) {
      this.lights.flash({ x: at.x, y: 1, z: at.z }, { color: SEA, intensity: 9, range: 5, lifetime: 0.35 });
      this.sprites.spawn({ texture: "ripple", kind: "flat", position: { x: at.x, y: 0.9, z: at.z }, normal: { x: dx, y: 0.001, z: dz }, lifetime: 0.34, size: 0.4, endSize: 2.5, grow: 2, colors: [0xffffff, SEA], opacity: 0.9, fadeOut: 0, glow: 0.6 });
    }
    for (const [y, size, color] of [[1.5, 0.8, 0xff9a4a], [0.75, 0.9, SEA]] as const)
      this.sprites.spawn({ texture: "glow", position: { x: at.x - dx * 0.8, y: at.y + y, z: at.z - dz * 0.8 }, lifetime: 0.34, size, endSize: 0.15, colors: [color], opacity: 0.3, fadeOut: 0, glow: 0.12 });
    for (let i = 0; i < 3; i++)
      this.sprites.spawn({
        texture: "streak", kind: "streak", position: { x: at.x + this.r(-0.35, 0.35), y: at.y + this.r(0.3, 1.9), z: at.z + this.r(-0.35, 0.35) }, velocity: { x: dx * 7, y: 0, z: dz * 7 },
        lifetime: 0.24, size: 0.045, stretch: 0.2, maxLength: 1.7, colors: [0xffffff, SEA], glow: 1.4, fadeOut: 0,
      });
  }
  /** A core lifts off its pedestal and the spring under it wakes. */
  pickup(at: At, dirX: number, dirZ: number) {
    this.lights.flash({ x: at.x, y: 1.6, z: at.z }, { color: GOLD, intensity: 26, range: 11, lifetime: 1.1 });
    this.sprites.spawn({ texture: "flare", position: { x: at.x, y: 1.2, z: at.z }, lifetime: 0.55, size: 0.8, endSize: 5.2, grow: 2, angle: 0, spin: 0.7, colors: [0xffffff, PALE], opacity: 0.95, fadeOut: 0, glow: 1.6 });
    for (const [life, size, color, delay] of [[0.9, 7.5, PALE, 0.07], [1.5, 13, SEA, 0.05]] as const)
      this.sprites.spawn({ texture: "ripple", kind: "flat", position: { x: at.x, y: delay, z: at.z }, lifetime: life, size: 0.6, endSize: size, grow: 1.6, colors: [color], opacity: 0.6, fadeOut: 0, glow: 0.25 });
    for (let i = 0; i < 26; i++) {
      const a = (i / 26) * TAU, s = this.r(1.4, 3.8);
      this.sprites.spawn({ texture: "dot", position: { x: at.x, y: 1.1, z: at.z }, velocity: { x: Math.cos(a) * s, y: this.r(1.5, 5), z: Math.sin(a) * s }, gravity: 5, drag: 1, lifetime: this.r(0.6, 1.2), size: this.r(0.12, 0.26), endSize: 0.02, colors: [0xffffff, GOLD, 0xff8a3c], glow: 2 });
      if (i % 2) this.sprites.spawn({ texture: "petal", position: { x: at.x, y: 0.4, z: at.z }, velocity: { x: Math.cos(a) * s, y: this.r(2, 4.5), z: Math.sin(a) * s }, gravity: 2.2, drag: 1.6, spin: this.r(-6, 6), lifetime: 2, size: this.r(0.14, 0.22), colors: [0xffffff, 0xffb3c0] });
    }
    // Light runs home along the channel.
    const l = Math.hypot(at.x, at.z);
    for (let i = 0; i < 3; i++)
      this.sprites.spawn({ texture: "glow", position: { x: at.x + dirX * (1 + i * 0.12), y: 0.24, z: at.z + dirZ * (1 + i * 0.12) }, velocity: { x: dirX * (l - 2) * 0.95, y: 0, z: dirZ * (l - 2) * 0.95 }, lifetime: 0.95, size: 0.8 - i * 0.16, endSize: 0.3, colors: [GOLD, PALE, SEA], opacity: 0.7, glow: 0.5, fadeOut: 0.7 });
  }
  /** The orb that carries a core home leaves a thread of sparks. */
  trail(at: At) {
    this.sprites.spawn({ texture: "glow", position: at, lifetime: 0.5, size: 0.42, endSize: 0.05, colors: [0xffffff, GOLD], opacity: 0.8, fadeOut: 0, glow: 1.2 });
  }
  arrive(at: At) {
    this.lights.flash(at, { color: SEA, intensity: 14, range: 9, lifetime: 0.7 });
    this.sprites.spawn({ texture: "flare", position: at, lifetime: 0.45, size: 0.5, endSize: 2.8, angle: 0.4, colors: [0xffffff, SEA], opacity: 0.9, fadeOut: 0, glow: 1.4 });
  }
  hurt(at: At, from: At) {
    const mx = (at.x + from.x) / 2, mz = (at.z + from.z) / 2;
    this.lights.flash({ x: mx, y: 0.9, z: mz }, { color: 0xff6a3a, intensity: 14, range: 6, lifetime: 0.3 });
    this.sprites.spawn({ texture: "star", position: { x: mx, y: 0.8, z: mz }, lifetime: 0.2, size: 0.8, endSize: 2.4, colors: [0xffffff, 0xffb06a], glow: 1.6, fadeOut: 0 });
    for (let i = 0; i < 18; i++) {
      const a = this.rand() * TAU, s = this.r(2, 6);
      this.sprites.spawn({ texture: "streak", kind: "streak", position: { x: mx, y: 0.7, z: mz }, velocity: { x: Math.cos(a) * s, y: this.r(1, 5), z: Math.sin(a) * s }, gravity: 12, lifetime: this.r(0.25, 0.5), size: 0.05, stretch: 0.05, colors: [0xffffff, 0xff9a3c, 0xe04a22], glow: 2 });
    }
  }
  /** Dust and sparks behind a warden at full tilt. */
  rush(at: At, dx: number, dz: number) {
    this.sprites.spawn({ texture: "smoke", position: { x: at.x - dx * 0.6, y: 0.14, z: at.z - dz * 0.6 }, velocity: { x: -dx * 0.7, y: 0.5, z: -dz * 0.7 }, drag: 2, lifetime: 0.55, size: 0.24, endSize: 0.72, colors: [0xe9d2ac], opacity: 0.32, fadeOut: 0.1 });
    this.sprites.spawn({ texture: "streak", kind: "streak", position: { x: at.x + this.r(-0.5, 0.5), y: 0.2, z: at.z + this.r(-0.5, 0.5) }, velocity: { x: -dx * 3 + this.r(-1, 1), y: this.r(0.6, 2), z: -dz * 3 + this.r(-1, 1) }, gravity: 9, lifetime: 0.3, size: 0.035, stretch: 0.05, colors: [0xfff0c0, 0xff7a3a], glow: 1.6 });
  }
  recall(at: At) {
    this.sprites.spawn({ texture: "ripple", kind: "flat", position: { x: at.x, y: 0.06, z: at.z }, lifetime: 0.8, size: 3, endSize: 0.3, colors: [SEA], opacity: 0.8, glow: 0.6 });
  }
  win() {
    this.lights.flash({ x: 0, y: 3, z: 0 }, { color: PALE, intensity: 60, range: 18, lifetime: 2 });
    for (const [life, size] of [[1.4, 18], [2.1, 27], [2.8, 34]] as const)
      this.sprites.spawn({ texture: "ripple", kind: "flat", position: { x: 0, y: 0.12, z: 0 }, lifetime: life, size: 1, endSize: size, grow: 1.5, colors: [size === 27 ? SEA : PALE], opacity: 0.6, fadeOut: 0, glow: 0.3 });
    this.sprites.spawn({ texture: "flare", position: { x: 0, y: 3.7, z: 0 }, lifetime: 1.3, size: 2, endSize: 11, grow: 2.4, angle: 0, colors: [0xffffff, PALE], fadeOut: 0, glow: 1.4 });
    for (let i = 0; i < 90; i++) {
      const a = this.rand() * TAU, s = this.r(1, 5.5);
      this.sprites.spawn({ texture: i % 3 ? "petal" : "dot", position: { x: 0, y: 3.6, z: 0 }, velocity: { x: Math.cos(a) * s, y: this.r(2, 8), z: Math.sin(a) * s }, gravity: i % 3 ? 2 : 4, drag: 0.9, spin: this.r(-6, 6), lifetime: this.r(1.8, 3.6), size: this.r(0.14, 0.28), colors: i % 3 ? [0xffffff, [0xffb3c0, 0xffd9a8, 0xfff2d8][i % 3]] : [0xffffff, GOLD], glow: i % 3 ? 0.1 : 1.6 });
    }
  }
  /** Petals fall from the trees that bloom, land and lie; fireflies come out as the light turns gold. */
  update(t: number, life: readonly number[], wind: number) {
    this.petals.forEach((m, i) => {
      const o = OBSTACLES[i % 4], g = life[i % 4];
      m.visible = g > 0.35 && i % 11 < g * 11;
      if (!m.visible) return;
      const speed = 0.085 + (i % 7) * 0.006, k = (i * 0.618034 + t * speed) % 1, fall = Math.min(1, k / 0.55), lie = smooth(0.94, 1, k), a = i * 2.39996;
      const drift = fall * (1.6 + (i % 5) * 0.5) * (0.6 + 0.4 * wind);
      m.setPosition(
        o.x + Math.cos(a) * (0.6 + (i % 9) * 0.17) + drift + Math.sin(t * 1.4 + i) * 0.28 * (1 - fall) * fall * 4,
        lerp(4.2, 0.045, fall) + (fall < 1 ? 0.1 * Math.sin(t * 2.3 + i * 3) * (1 - fall) : 0),
        o.z + Math.sin(a) * (0.6 + (i % 8) * 0.17) + drift * 0.4,
      );
      const s = 1 - lie;
      m.setScale(Math.max(0.001, s));
      if (fall < 1) m.rotation.set(Math.sin(t * 2.1 + i) * 0.9, a + t * 1.2, Math.cos(t * 1.7 + i * 2) * 0.9);
      else m.rotation.set(0, a + i, 0);
    });
    const total = life.reduce((s, v) => s + v, 0) / CORES.length;
    this.flies.forEach((m, i) => {
      const on = smooth(0.35 + (i % 9) * 0.06, 0.6 + (i % 9) * 0.05, total);
      m.visible = on > 0.02;
      if (!m.visible) return;
      const a = i * 2.39996, r = 3 + ((i * 37) % 100) * 0.115, w = t * (0.22 + (i % 5) * 0.04) + i;
      m.setPosition(Math.cos(a) * r + Math.sin(w * 1.7) * 1.1, 0.7 + (i % 6) * 0.34 + 0.4 * Math.sin(w * 2.3), Math.sin(a) * r + Math.cos(w * 1.3) * 1.1);
      const pulse = Math.max(0, Math.sin(t * (1.1 + (i % 4) * 0.23) + i * 1.9));
      m.setScale(Math.max(0.05, on * (0.35 + 0.9 * pulse)));
      m.tint = mixHex(0xb07a30, 0xffffff, pulse);
    });
  }
}

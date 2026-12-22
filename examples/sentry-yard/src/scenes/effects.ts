// What shots and blasts look like: flashes, sparks and dust by material, casings, fireballs
// that light the yard and roll into smoke, scorches that glow and cool, wrecks that burn.

import { Rng } from "@blackiron-studio/engine/core";
import { Beams, Decals, type DrawContext, Node2D, type Scene, SpritePool, Trails } from "@blackiron-studio/engine/scene";
import { FIRE_FRAMES } from "../art/fx.ts";
import { CELL, TILE } from "../units.ts";
import { type Fx, levelsOf } from "../yard.ts";
import type { Yard } from "../yard.ts";
import { type Flat, ON_FLOOR, type YardSet } from "./set.ts";

export interface Puff {
  sprite: string;
  /** Frames to play once over its life, as `<sprite>.<n>`. */
  frames?: number;
  x: number;
  y: number;
  z: number;
  vx?: number;
  vy?: number;
  vz?: number;
  drag?: number;
  life: number;
  /** Seconds before it shows. */
  wait?: number;
  size: number;
  grow?: number;
  alpha?: number;
  /** Share of its life it takes to appear. */
  rise?: number;
  rot?: number;
  spin?: number;
  tint?: number;
  /** Colour it cools to. */
  cool?: number;
  additive?: boolean;
  emissive?: boolean;
  bias?: number;
}
interface Live extends Puff { age: number }

const blend = (a: number, b: number, t: number): number => {
  const ch = (s: number) => Math.round(((a >> s) & 255) + (((b >> s) & 255) - ((a >> s) & 255)) * t);
  return (ch(16) << 16) | (ch(8) << 8) | ch(0);
};

/** Smoke, steam and flame: soft sprites that grow, drift, cool and fade. */
export class Puffs extends Node2D {
  private readonly live: Live[] = [];
  constructor(private readonly capacity = 150) {
    super();
  }
  get count(): number {
    return this.live.length;
  }
  add1(p: Puff): void {
    if (this.live.length >= this.capacity) this.live.shift();
    this.live.push({ ...p, age: -(p.wait ?? 0) });
  }
  override update(dt: number): void {
    const l = this.live;
    let n = 0;
    for (const p of l) {
      p.age += dt;
      if (p.age >= p.life) continue;
      if (p.age > 0) {
        const keep = Math.exp(-(p.drag ?? 0) * dt);
        p.vx = (p.vx ?? 0) * keep; p.vy = (p.vy ?? 0) * keep; p.vz = (p.vz ?? 0) * keep;
        p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
        p.rot = (p.rot ?? 0) + (p.spin ?? 0) * dt;
      }
      l[n++] = p;
    }
    l.length = n;
  }
  override render(ctx: DrawContext): void {
    for (const p of this.live) {
      if (p.age < 0) continue;
      const t = p.age / p.life, rise = p.rise ?? 0.12, s = p.size * (1 + (p.grow ?? 0) * (1 - (1 - t) ** 2));
      const a = (p.alpha ?? 1) * (t < rise ? t / rise : p.frames ? 1 : ((1 - t) / (1 - rise)) ** 1.2);
      const c = Math.cos(p.rot ?? 0) * s, q = Math.sin(p.rot ?? 0) * s;
      ctx.setTransform3([c, q, -q, c, p.x, p.y], p.z, this.worldAlpha, p.bias ?? 20);
      const sprite = p.frames ? `${p.sprite}.${Math.min(p.frames - 1, Math.floor(t * p.frames))}` : p.sprite;
      ctx.sprite(sprite, 0, 0, { alpha: a, tint: p.cool === undefined ? p.tint : blend(p.tint ?? 0xffffff, p.cool, t), additive: p.additive, emissive: p.emissive });
    }
    ctx.setTransform3(this.ground, this.worldZ, this.worldAlpha, this.depthBias);
  }
}

interface Fire { x: number; y: number; z: number; left: number; size: number; next: number; key: string }
interface Wave { flat: Flat; age: number; life: number; from: number; to: number; alpha: number }

type Shot = Extract<Fx, { kind: "shot" }>;

export class YardEffects {
  readonly fx: SpritePool;
  readonly puffs: Puffs;
  readonly debris: SpritePool;
  readonly beams: Beams;
  readonly trails: Trails;
  readonly decals: Decals;
  /** Scorches and stains, under everything that stands. */
  readonly stains: Decals;
  private readonly fires: Fire[] = [];
  private readonly waves: Wave[] = [];
  private readonly rng = new Rng("yard-effects");
  private fireKey = 0;

  constructor(private readonly set: YardSet, scene: Scene, private readonly heightAt: (x: number, y: number) => number, private readonly calm: boolean) {
    const w = scene.world;
    this.stains = w.add(new Decals({ capacity: 48, cell: CELL, seed: 5 }));
    this.decals = w.add(new Decals({ capacity: 180, cell: CELL, seed: 17 }));
    this.debris = w.add(new SpritePool({ capacity: 260, sprite: "chip", gravityZ: -560, floor: "bounce", smooth: true }));
    this.puffs = w.add(new Puffs());
    this.fx = w.add(new SpritePool({ capacity: 420, sprite: "spark", additive: true, smooth: true, gravityZ: -300 }));
    this.trails = w.add(new Trails({ capacity: 96, time: 0.16, width: 6, endWidth: 0.6, color: 0xffb4a4, endColor: 0xff3a2a, alpha: 0.9, endAlpha: 0, minStep: 3 }));
    this.beams = w.add(new Beams({ capacity: 96, segment: 20 }));
  }

  private r(a = 0, b = 1): number {
    return a + this.rng.next() * (b - a);
  }

  /** A mark that lies on the floor under blocks and figures. */
  stain(x: number, y: number, sprite: string, scale: number, o: { alpha?: number; stay?: number; fade?: number; additive?: boolean; tint?: number } = {}): void {
    const z = this.heightAt(x, y);
    this.stains.mark(x, y, z, { sprite, scale, randomRot: true, stay: 60, fade: 10, ...o, depthBias: z > 0 ? 0.2 : ON_FLOOR - 200 });
  }

  /** The flash, smoke and spent case of one trigger pull; `angle` is the aim on the ground. */
  muzzle(at: [number, number, number], angle: number, screenAngle: number, shotgun: boolean): void {
    const [x, y, z] = at, k = shotgun ? 1.35 : 0.92;
    this.fx.spawn({ sprite: "muzzle", x, y, z, life: 0.045, rot: screenAngle, scale: k * this.r(0.85, 1.15), depthBias: 12 });
    this.fx.spawn({ sprite: "glow", x, y, z, life: 0.05, scale: 0.7 * k, tint: 0xffb45a, alpha: 0.7, depthBias: 11 });
    this.set.pool.flash(x, y, z, { color: 0xffb765, radius: shotgun ? 190 : 140, intensity: 1, life: shotgun ? 0.11 : 0.07, height: 0.7 });
    const c = Math.cos(angle), s = Math.sin(angle);
    this.puffs.add1({ sprite: "smoke.1", x: x + c * 6, y: y + s * 6, z, vx: c * 40, vy: s * 40, vz: 10, drag: 4, life: 0.5, size: 0.2 * k, grow: 1.6, alpha: 0.3, tint: 0xd8dde4, rot: this.r(0, 6) });
    // Cases leave to the right of the gun.
    const v = this.r(50, 85);
    this.debris.spawn({ sprite: shotgun ? "shell" : "casing", x: x - c * 16, y: y - s * 16, z: z - 2, vx: -s * v - c * 14, vy: c * v - s * 14, vz: this.r(90, 140), vrot: this.r(-24, 24), rot: this.r(0, 6), life: 0.9, scale: shotgun ? 0.72 : 0.55 });
  }

  tracer(from: [number, number, number], f: Shot): void {
    const [x0, y0, z0] = from;
    this.beams.spawn(x0, y0, z0, f.x1, f.y1, f.z1, f.weapon === "shotgun"
      ? { speed: 2100, head: 40, width: 1.4, color: 0xffe9b8, glow: 0xff9a3a, glowWidth: 3.2, glowAlpha: 0.42 }
      : { speed: 2600, head: 96, width: 2, color: 0xfff6dc, glow: 0xffa040, glowWidth: 3.6, glowAlpha: 0.55 });
  }

  /** Where a shot lands: what flies off depends on what it hit. */
  impact(f: Shot): void {
    if (f.hit === "none") return;
    const bolt = f.weapon === "bolt", { x1: x, y1: y, z1: z } = f, back = Math.atan2(f.y0 - f.y1, f.x0 - f.x1);
    const metal = f.hit === "sentry" || f.hit === "barrel";
    const spray = (n: number, sprite: string, v0: number, v1: number, up: number, life: number, scale: number, wide: number) => {
      for (let i = 0; i < n; i++) {
        const a = back + (this.rng.next() - 0.5) * wide, v = this.r(v0, v1);
        this.fx.spawn({ sprite, x, y, z, vx: Math.cos(a) * v, vy: Math.sin(a) * v, vz: this.r(0.2, 1) * up, life: life * this.r(0.6, 1.3), scale: scale * this.r(0.6, 1.2), align: "velocity", stretch: 0.011, depthBias: 10 });
      }
    };
    if (bolt) spray(6, "bolt.streak", 50, 150, 90, 0.2, 0.3, 2.2);
    else if (metal) spray(9, "spark.streak", 90, 260, 150, 0.24, 0.8, 2);
    else if (f.hit === "wall") spray(5, "spark.streak", 70, 190, 120, 0.18, 0.62, 1.9);
    else if (f.hit === "brick") spray(2, "spark.streak", 60, 150, 90, 0.14, 0.5, 1.7);
    this.fx.spawn({ sprite: "glow", x, y, z, life: 0.05, scale: metal ? 0.6 : 0.36, tint: bolt ? 0xff5a3a : 0xffc070, depthBias: 12 });
    if (metal || bolt) this.set.pool.flash(x, y, z, { color: bolt ? 0xff5a3a : 0xffc68a, radius: bolt ? 90 : 60, intensity: 0.9, life: 0.09 });
    const dust = f.hit === "brick" ? 0xb98270 : f.hit === "crate" ? 0xb39c78 : 0xaeb6be;
    if (!metal && f.hit !== "operative") {
      for (let i = 0; i < 2; i++) this.puffs.add1({ sprite: `smoke.${i}`, x, y, z, vx: Math.cos(back) * this.r(20, 60), vy: Math.sin(back) * this.r(20, 60), vz: this.r(8, 34), drag: 3.5, life: this.r(0.35, 0.7), size: this.r(0.14, 0.24), grow: 2, alpha: 0.6, tint: dust, rot: this.r(0, 6), spin: this.r(-1, 1) });
      this.chips(x, y, z, 2, f.hit === "brick" ? "chip.brick" : f.hit === "crate" ? "splinter" : "chip", 80, back);
      this.hole(f, bolt);
    } else if (f.hit === "sentry" && this.rng.next() < 0.4) this.chips(x, y, z, 1, "shard", 90, back);
  }

  private hole(f: Shot, bolt: boolean): void {
    const at = this.set.map.surfaceAt(f.x1, f.y1, f.z1, f.nx, f.ny);
    if (!at.visible) return;
    this.decals.mark(at.x, at.y, at.z, bolt
      ? { sprite: "scorch.1", normal: at.normal, scale: [0.12, 0.17], randomRot: true, alpha: 0.9, stay: 12, fade: 4 }
      : { sprite: f.hit === "crate" ? "splint" : this.rng.next() < 0.5 ? "hole" : "hole.1", normal: at.normal, scale: [0.62, 0.95], randomRot: f.hit !== "crate", stay: 20, fade: 4 });
  }

  /** Solid bits thrown up; `toward` favours one way. */
  chips(x: number, y: number, z: number, n: number, sprite: string, speed: number, toward: number | null = null): void {
    for (let i = 0; i < n; i++) {
      const a = toward === null ? this.r(0, Math.PI * 2) : toward + this.r(-1, 1), v = speed * this.r(0.3, 1);
      this.debris.spawn({ sprite, x, y, z, vx: Math.cos(a) * v, vy: Math.sin(a) * v, vz: this.r(60, 190), rot: this.r(0, 6), vrot: this.r(-14, 14), life: this.r(0.7, 1.4), scale: this.r(0.45, 1) * (sprite === "splinter" ? 0.8 : 1) });
    }
  }

  /** A block breaking: bits of what it was made of, and its dust. */
  crumble(x: number, y: number, top: number, wood: boolean, gone: boolean): void {
    this.chips(x, y, Math.max(4, top * 0.6), gone ? 22 : 7, wood ? "splinter" : "chip.brick", 140);
    if (!wood && gone) this.chips(x, y, top * 0.7, 8, "chip", 110);
    const tint = wood ? 0xa8967a : 0xb08a7c;
    for (let i = 0; i < (gone ? 7 : 2); i++) this.puffs.add1({ sprite: `smoke.${i % 3}`, x: x + this.r(-12, 12), y: y + this.r(-12, 12), z: this.r(2, top + 4), vx: this.r(-34, 34), vy: this.r(-34, 34), vz: this.r(6, 26), drag: 2.4, life: this.r(0.7, 1.5), size: this.r(0.5, 0.85), grow: 1, alpha: 0.6, tint, rot: this.r(0, 6), spin: this.r(-0.6, 0.6) });
  }

  explosion(x: number, y: number, z: number, radius: number): void {
    const k = radius / 96, floor = this.heightAt(x, y);
    this.puffs.add1({ sprite: "glow", x, y, z: z + 14, life: 0.14, size: 5 * k, grow: 0.5, alpha: 0.85, tint: 0xffe2b0, additive: true, emissive: true, rise: 0.05, bias: 60 });
    // Fireballs: a core and a few that burst out of it.
    for (let i = 0; i < 5; i++) {
      const a = this.r(0, 6.28), v = i ? radius * this.r(0.5, 1.1) : 0;
      this.puffs.add1({ sprite: "fire", frames: FIRE_FRAMES, x: x + Math.cos(a) * v * 0.12, y: y + Math.sin(a) * v * 0.12, z: z + (i ? this.r(6, 20) : 18) * k, vx: Math.cos(a) * v, vy: Math.sin(a) * v, vz: this.r(24, 70), drag: 4, wait: i ? this.r(0, 0.05) : 0, life: i ? this.r(0.34, 0.5) : 0.56, size: (i ? this.r(0.8, 1.2) : 1.8) * k, grow: 0.25, rot: this.r(-0.5, 0.5), rise: 0.01, emissive: true, bias: 40 + i });
    }
    // Dark smoke that rolls up lit from below, and dust along the ground.
    for (let i = 0; i < Math.round(11 * k); i++) {
      const a = this.r(0, 6.28), v = radius * this.r(0.1, 0.5);
      this.puffs.add1({ sprite: `smoke.${i % 3}`, x: x + Math.cos(a) * 8, y: y + Math.sin(a) * 8, z: z + this.r(6, 26), vx: Math.cos(a) * v + 8, vy: Math.sin(a) * v - 6, vz: this.r(22, 62), drag: 1.5, wait: this.r(0.08, 0.3), life: this.r(1.3, 2.8), size: this.r(0.9, 1.5) * k, grow: 1, alpha: 0.72, tint: 0xd07a44, cool: 0x4a5058, rot: this.r(0, 6), spin: this.r(-0.5, 0.5), rise: 0.2, bias: 30 });
    }
    for (let i = 0; i < Math.round(12 * k); i++) {
      const a = (i / Math.round(12 * k)) * 6.283 + this.r(-0.2, 0.2), v = radius * this.r(1.5, 2.3);
      this.puffs.add1({ sprite: `smoke.${i % 3}`, x: x + Math.cos(a) * 14, y: y + Math.sin(a) * 14, z: floor + 5, vx: Math.cos(a) * v, vy: Math.sin(a) * v, vz: 5, drag: 4.5, life: this.r(0.6, 1.1), size: this.r(0.4, 0.7) * k, grow: 1.5, alpha: 0.45, tint: 0xc8b8a4, cool: 0x8a929c, rot: this.r(0, 6), rise: 0.05 });
    }
    for (let i = 0; i < Math.round(34 * k); i++) {
      const a = this.r(0, 6.28), v = radius * this.r(0.8, 3.4);
      this.fx.spawn({ sprite: "spark.streak", x, y, z: z + 8, vx: Math.cos(a) * v, vy: Math.sin(a) * v, vz: this.r(60, 300), life: this.r(0.3, 0.8), scale: this.r(0.45, 1), align: "velocity", stretch: 0.009, depthBias: 45 });
    }
    this.chips(x, y, z + 4, Math.round(12 * k), "chip", radius * 2);
    this.chips(x, y, z + 4, Math.round(6 * k), "shard", radius * 2.2);
    const sx = x + this.r(-3, 3), sy = y + this.r(-3, 3), size = (radius / 62) * this.r(0.9, 1.1);
    this.stain(sx, sy, this.rng.next() < 0.5 ? "scorch.flat" : "scorch.1", size, { alpha: 0.92, stay: 90, fade: 12 });
    this.stain(sx, sy, "ember", size, { additive: true, stay: 0.8, fade: 3.2 });
    if (!this.calm) this.wave(x, y, floor, radius);
    this.set.pool.flash(x, y, z + 12, { color: 0xffa050, radius: radius * 4, intensity: 1, life: 0.6, curve: "quad", height: 0.8 });
    this.set.pool.flash(x, y, z + 10, { color: 0xff7a30, radius: radius * 2, intensity: 0.9, life: 1.5, curve: "quad", height: 0.6 });
    if (radius > 80) this.burn(x, y, floor, 3.4, 0.8);
  }

  /** A pressure ring racing out along the wet floor. */
  private wave(x: number, y: number, z: number, radius: number): void {
    const flat = this.set.heat.put({ sprite: "shock", x, y, z, sx: 0.1, additive: true, bias: z > 0 ? 1 : ON_FLOOR - 100 });
    this.waves.push({ flat, age: 0, life: 0.32, from: 0.15, to: radius / 44, alpha: 0.5 });
  }

  /** Flames that keep going for a while. */
  burn(x: number, y: number, z: number, seconds: number, size: number): void {
    this.fires.push({ x, y, z, left: seconds, size, next: 0, key: `fire${this.fireKey++}` });
  }

  update(dt: number): void {
    for (let i = this.waves.length - 1; i >= 0; i--) {
      const w = this.waves[i];
      w.age += dt;
      const t = Math.min(1, w.age / w.life);
      w.flat.sx = w.from + (w.to - w.from) * (1 - (1 - t) ** 2);
      w.flat.alpha = w.alpha * (1 - t);
      if (t >= 1) { this.set.heat.list.delete(w.flat); this.waves.splice(i, 1); }
    }
    for (let i = this.fires.length - 1; i >= 0; i--) {
      const f = this.fires[i];
      f.left -= dt;
      f.next -= dt;
      const k = Math.min(1, f.left / 1.2), size = f.size * (0.5 + 0.5 * k);
      this.set.pool.track(f.key, f.x, f.y, f.z + 14, { color: 0xff8a3a, radius: (this.calm ? 100 : this.r(88, 112)) * f.size, intensity: 0.85 * k, fade: 0.3 });
      if (f.next <= 0) {
        f.next = 0.075;
        this.puffs.add1({ sprite: "flame", x: f.x + this.r(-9, 9) * f.size, y: f.y + this.r(-9, 9) * f.size, z: f.z + 3, vz: this.r(26, 52), vx: this.r(-6, 6), life: this.r(0.35, 0.7), size: this.r(0.7, 1.15) * size, grow: -0.55, alpha: 0.8, additive: true, emissive: true, bias: 14 });
        if (this.rng.next() < 0.3) this.puffs.add1({ sprite: `smoke.${Math.floor(this.r(0, 3))}`, x: f.x, y: f.y, z: f.z + 22, vx: 9, vy: -7, vz: this.r(26, 40), life: this.r(1.8, 3), size: 0.36 * size, grow: 2.6, alpha: 0.5, tint: 0x7a5a48, cool: 0x3a4048, rot: this.r(0, 6), spin: this.r(-0.4, 0.4), rise: 0.25, bias: 16 });
        if (this.rng.next() < 0.25) this.fx.spawn({ sprite: "spark", x: f.x, y: f.y, z: f.z + 10, vx: this.r(-14, 14), vy: this.r(-14, 14), vz: this.r(110, 170), life: this.r(0.5, 0.9), scale: 0.4 });
      }
      if (f.left <= 0) this.fires.splice(i, 1);
    }
  }

  /** Sparks spat by a damaged machine. */
  fizz(x: number, y: number, z: number): void {
    for (let i = 0; i < 6; i++) { const a = this.r(0, 6.28), v = this.r(20, 110); this.fx.spawn({ sprite: "spark.cool", x, y, z, vx: Math.cos(a) * v, vy: Math.sin(a) * v, vz: this.r(20, 130), life: this.r(0.2, 0.45), scale: this.r(0.4, 0.8), align: "velocity", stretch: 0.01, depthBias: 14 }); }
    this.set.pool.flash(x, y, z, { color: 0x9fd0ff, radius: 70, intensity: 0.8, life: 0.12 });
    this.puffs.add1({ sprite: "smoke.0", x, y, z: z + 4, vx: 6, vy: -5, vz: 26, life: 1.4, size: 0.3, grow: 2, alpha: 0.5, tint: 0x59606a, rot: this.r(0, 6), rise: 0.2 });
  }

  /** Stains already on the ground when a saved yard loads. */
  aged(yard: Yard, oil: (c: number, r: number) => boolean): void {
    for (let r = 0; r < yard.rows; r++) for (let c = 0; c < yard.cols; c++) if (oil(c, r)) this.stain((c + 0.5) * CELL, (r + 0.5) * CELL, "scorch.flat", 1.3, { stay: 1e9 });
    for (const s of yard.sentries) if (s.state === "dead" && levelsOf(yard.map.get(s.col, s.row)) * TILE.rise === 0) this.stain(s.x, s.y, "scorch.1", 1, { stay: 1e9 });
  }
}

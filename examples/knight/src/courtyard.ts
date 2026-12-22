// The courtyard as a scene: parallax distance, wall, floor and air, and the lights that fall on it.
// The picture is lit by multiplying it with a light target. The sky must not go dark with the
// yard, so the light layer first opens the sky to full brightness and then lays the outline of
// everything that stands in front of it back in at the yard's own level.

import { Rng } from "@blackiron-studio/engine/core";
import { type DrawContext, LightLayer, LightPool, Node2D, type SpriteOptions } from "@blackiron-studio/engine/scene";
import { FLAME_FRAMES } from "./art/fx.ts";
import { BANNER_FRAMES, GRASS_FRAMES, GRASS_KINDS, PUDDLES, SKY_TOP, WALL_PIECES, WALL_TOP, WINDOWS } from "./art/world.ts";
import type { Hour } from "./hour.ts";
import { ARCHES, ARENA, BRAZIERS, FLOOR_TOP, GATE_X, HORIZON, TORCH_X } from "./layout.ts";

export const VIEW_H = 360;
const PIECE = ARENA.w / WALL_PIECES;
export const TORCH_Y = 128;

interface Glow {
  name: string;
  x: number;
  y: number;
  o: SpriteOptions;
}

export interface Lamp {
  x: number;
  y: number;
  /** Where it stands on the floor, for shadows and rim light. */
  ground: number;
  radius: number;
  phase: number;
  big: boolean;
}
export const LAMPS: Lamp[] = [
  ...TORCH_X.map((x, i) => ({ x, y: TORCH_Y - 8, ground: 208, radius: 150, phase: i * 3.7, big: false })),
  ...BRAZIERS.map((b, i) => ({ x: b.x, y: b.y - 42, ground: b.y, radius: 200, phase: i * 5.1 + 2, big: true })),
];

/** Things the layers share: the clock, the camera's left edge, and what glows this frame. */
export class Air {
  t = 0;
  left = 0;
  top = 0;
  w = 640;
  h = 360;
  still = false;
  readonly glows: Glow[] = [];
  /** Outlines to darken in front of the sky. */
  readonly solids: { name: string; x: number; y: number; flip: boolean; sx: number; sy: number }[] = [];
  constructor(readonly hour: Hour) {}

  /** Draw something that makes its own light. */
  glow(ctx: DrawContext, name: string, x: number, y: number, o: SpriteOptions = {}): void {
    ctx.sprite(name, x, y, o);
    this.glows.push({ name, x: Math.round(x), y: Math.round(y), o });
  }
  /** How bright a lamp burns now. */
  level(l: Lamp): number {
    const t = this.t;
    return this.hour.fire * (0.92 + Math.sin(t * 11 + l.phase) * 0.045 + Math.sin(t * 17.3 + l.phase * 2) * 0.035 + Math.sin(t * 3.1 + l.phase) * 0.04);
  }
}

export class Backdrop extends Node2D {
  private stars: { x: number; y: number; p: number; s: number }[] = [];
  private clouds: { x: number; y: number; v: number; k: number; a: number }[] = [];
  constructor(private air: Air) {
    super();
    const rng = new Rng(41);
    for (let i = 0; i < 130; i++) this.stars.push({ x: rng.range(0, 900), y: SKY_TOP + rng.range(0, 210), p: rng.range(0, 9), s: rng.chance(0.12) ? 2 : 1 });
    for (let i = 0; i < 9; i++) this.clouds.push({ x: rng.range(0, 1100), y: 26 + i * 13 + rng.range(-6, 6), v: rng.range(1.5, 4), k: i % 4, a: rng.range(0.35, 0.8) });
  }

  private strip(ctx: DrawContext, name: string, w: number, factor: number, y: number, tint: number): void {
    const { left, w: view } = this.air;
    const off = left * (1 - factor);
    for (let i = Math.floor((left - off) / w); i * w + off < left + view; i++) ctx.sprite(name, i * w + off, y, { tint });
  }

  override render(ctx: DrawContext): void {
    const { air } = this;
    const { left, w, t, hour } = air;
    for (let x = Math.floor(left / 64) * 64; x < left + w; x += 64) {
      ctx.sprite("sky.dusk", x, SKY_TOP);
      if (hour.night > 0) ctx.sprite("sky.night", x, SKY_TOP, { alpha: hour.night });
      if (hour.dawn > 0) ctx.sprite("sky.dawn", x, SKY_TOP, { alpha: hour.dawn });
    }
    const starry = (0.45 + hour.night * 0.55) * (1 - hour.dawn);
    if (starry > 0.02) {
      for (const s of this.stars) {
        const a = starry * (0.45 + 0.55 * Math.sin(t * 1.3 + s.p * 7) ** 2) * Math.max(0, 1 - Math.max(0, s.y) / 95);
        if (a > 0.04) ctx.rect(Math.round(left + ((s.x - left * 0.02 + 1800) % 900) - 60), Math.round(s.y), s.s, 1, 0xe8e4ff, a);
      }
    }
    // The moon hangs in the broken part of the wall.
    const mx = left * 0.96 + 424 + (w - 640) * 0.6;
    const my = 46 + hour.dawn * 60;
    const moon = 1 - hour.dawn;
    if (moon > 0) {
      for (const [k, a] of [[7, 0.1], [4.4, 0.16], [2.6, 0.2]]) ctx.sprite("__blob", mx, my, { sx: k, sy: k, alpha: a * moon, tint: hour.moon, additive: true });
      ctx.sprite("moon", mx, my, { alpha: moon });
    }
    if (hour.dawn > 0) {
      const sun = left * 0.9 + 500 + (w - 640) * 0.5;
      ctx.sprite("__blob", sun, HORIZON - 14, { sx: 9, sy: 5, alpha: 0.5 * hour.dawn, tint: 0xffc890, additive: true });
      ctx.sprite("__blob", sun, HORIZON - 14, { sx: 2.2, sy: 2.2, alpha: hour.dawn, tint: 0xfff2d0, additive: true });
    }
    for (const c of this.clouds) {
      const low = c.y / 130;
      const x = left + ((((c.x + t * c.v - left * (0.04 + low * 0.05)) % 1100) + 1100) % 1100) - 230;
      const tint = hour.pick(low > 0.6 ? 0xffb088 : low > 0.35 ? 0xd8789a : 0x7a5aa0, 0x5b6aa6, low > 0.4 ? 0xfff0d0 : 0xe8b0b8);
      ctx.sprite(`cloud.${c.k}`, x, c.y, { alpha: c.a, tint });
    }
    const far = hour.distance;
    this.strip(ctx, "ridge.far", 512, 0.08, HORIZON + 8, far);
    this.strip(ctx, "ridge.mid", 512, 0.15, HORIZON + 22, far);
    const cx = left * 0.8 + 590 + (w - 640) * 0.5;
    ctx.sprite("castle", cx, HORIZON + 24, { tint: far });
    for (const [i, [wx, wy]] of WINDOWS.entries()) {
      const a = (0.75 + Math.sin(t * (2 + (i % 3)) + i * 5) * 0.25) * (1 - hour.dawn * 0.7);
      ctx.rect(Math.round(cx) - 125 + wx, HORIZON + 24 - 190 + wy, 2, 3, 0xffcf70, a);
      ctx.sprite("__blob", Math.round(cx) - 124 + wx, HORIZON + 25 - 190 + wy, { sx: 0.2, sy: 0.2, alpha: a * 0.55, tint: 0xff9040, additive: true });
    }
    this.strip(ctx, "pines", 512, 0.32, HORIZON + 34, far);
    // Mist lies between the hills and the wall.
    for (let i = 0; i < 6; i++) {
      const span = 1100;
      const x = left + ((((i * 193 + t * (3 + (i % 3)) - left * 0.42) % span) + span) % span) - 200;
      ctx.sprite(`mist.${i % 3}`, x, HORIZON + 14 + (i % 3) * 7, { tint: hour.pick(0xffb0a0, 0x8fa0dc, 0xfff0dc), alpha: 0.75 });
    }
  }
}

const BANNERS = [
  { x: 88, y: 92, tone: "teal", p: 0 },
  { x: 366, y: 96, tone: "red", p: 4 },
  { x: 474, y: 96, tone: "teal", p: 8 },
  { x: 566, y: 96, tone: "teal", p: 2 },
  { x: 664, y: 112, tone: "red", p: 6 },
  { x: 956, y: 92, tone: "red", p: 9 },
] as const;

export class Wall extends Node2D {
  constructor(private air: Air) {
    super();
  }
  override render(ctx: DrawContext): void {
    const { air } = this;
    const { t } = air;
    ctx.sprite("gate.dark", GATE_X, FLOOR_TOP + 2);
    // The Hollow come from somewhere: cold light deep in the passage.
    const breath = 0.45 + Math.sin(t * 0.9) * 0.15;
    ctx.sprite("__blob", GATE_X, FLOOR_TOP - 18, { sx: 1.5, sy: 2.2, alpha: breath * (1 - air.hour.dawn), tint: 0x3f9fc8, additive: true });
    ctx.sprite("gate.bars", GATE_X, 80);
    for (let i = 0; i < WALL_PIECES; i++) ctx.sprite(`wall.${i}`, i * PIECE, WALL_TOP);
    for (const b of BANNERS) {
      const gust = air.still ? 5 : 7 + Math.sin(t * 0.37 + b.p) * 3;
      const f = Math.floor((t * gust + b.p) % BANNER_FRAMES);
      ctx.sprite(`banner.${b.tone}.${f}`, b.x + 1, b.y + 3, { tint: 0x120c22, alpha: 0.45, material: { kind: "silhouette" } });
      ctx.sprite(`banner.${b.tone}.${f}`, b.x - 2, b.y);
      ctx.sprite("banner.rod", b.x - 2, b.y);
    }
    for (const [i, x] of TORCH_X.entries()) {
      ctx.sprite("sconce", x, TORCH_Y);
      const k = air.hour.fire;
      if (k > 0.12) air.glow(ctx, `flame.${Math.floor(t * 13 + i * 3) % FLAME_FRAMES}`, x, TORCH_Y - 3, { sx: Math.min(1, k * 1.2), sy: Math.min(1, k * 1.2) });
    }
  }
}

/** Where grass grows: the foot of the wall, joints in the floor and round the props. */
export interface Tuft {
  x: number;
  y: number;
  kind: number;
  phase: number;
}
export const TUFTS: Tuft[] = [];
{
  const rng = new Rng(97);
  const open = (x: number) => ARCHES.some((a) => Math.abs(a.x - x) < a.half - 4);
  for (let x = 6; x < ARENA.w; x += rng.range(6, 17)) if (!open(x) || rng.chance(0.25)) TUFTS.push({ x: Math.round(x), y: 210 + Math.round(rng.range(0, 6)), kind: rng.int(0, GRASS_KINDS - 1), phase: rng.range(0, 6) });
  for (let i = 0; i < 40; i++) {
    const y = rng.range(222, 358);
    const x = rng.range(4, ARENA.w - 4);
    if (Math.hypot((x - 520) / 120, (y - 284) / 50) < 1) continue;
    TUFTS.push({ x: Math.round(x), y: Math.round(y), kind: rng.pick([0, 1, 3, 4, 6]), phase: rng.range(0, 6) });
  }
}
export const tuftFrame = (air: Air, f: Tuft, push = 0): string => {
  // A gust runs along the wall from left to right.
  const wind = Math.sin(air.t * 1.7 - f.x * 0.021 + f.phase * 0.15) * 0.6 + Math.sin(air.t * 3.9 + f.phase) * 0.28;
  const s = Math.max(-1, Math.min(1, (air.still ? wind * 0.4 : wind) + push));
  return `grass.${f.kind}.${Math.round(((s + 1) / 2) * (GRASS_FRAMES - 1))}`;
};

export class Floor extends Node2D {
  constructor(private air: Air) {
    super();
  }
  override render(ctx: DrawContext): void {
    const { air } = this;
    const { t, hour } = air;
    for (let i = 0; i < WALL_PIECES; i++) ctx.sprite(`floor.${i}`, i * PIECE, FLOOR_TOP);
    // Sky and torches lying in the puddles, in broken strokes.
    for (const [px, py, rx, ry] of PUDDLES) {
      for (let r = -Math.floor(ry * 0.55); r <= ry * 0.55; r += 2) {
        const y = FLOOR_TOP + py + r;
        const half = rx * 0.62 * Math.sqrt(1 - (r / (ry * 0.8)) ** 2);
        const wob = Math.sin(t * 1.6 + r * 1.3 + px) * 3;
        ctx.rect(Math.round(px - half * 0.8 + wob), y, Math.round(half * 1.4), 1, hour.pick(0xd8688c, 0x5f7cc8, 0xffd0a0), 0.34);
        for (const l of LAMPS) {
          const d = Math.abs(l.x - px);
          if (d > rx * 0.8 || hour.fire < 0.2) continue;
          const len = 5 + Math.sin(t * 5 + r) * 3;
          ctx.rect(Math.round(l.x - len / 2 + wob), y, Math.round(len), 1, 0xffb860, 0.85 * hour.fire);
        }
      }
    }
  }
}

/** Shafts, mist, motes and fireflies, over the action but under the nearest leaves. */
export class Haze extends Node2D {
  private flies: { x: number; y: number; p: number; r: number }[] = [];
  private leaves: { x: number; y: number; p: number; v: number; c: number }[] = [];
  constructor(private air: Air) {
    super();
    const rng = new Rng(12);
    for (let i = 0; i < 26; i++) this.flies.push({ x: rng.range(0, ARENA.w), y: rng.range(170, 345), p: rng.range(0, 20), r: rng.range(12, 34) });
    for (let i = 0; i < 16; i++) this.leaves.push({ x: rng.range(0, 1200), y: rng.range(0, 300), p: rng.range(0, 9), v: rng.range(16, 34), c: rng.pick([0xc8603c, 0x9a4438, 0xd89048]) });
  }
  override render(ctx: DrawContext): void {
    const { air } = this;
    const { t, hour, left, w } = air;
    // The air round a fire is warm too.
    for (const l of LAMPS) {
      const k = air.level(l) * (1 - hour.dawn * 0.75);
      ctx.sprite("__blob", l.x, l.y, { sx: l.radius / 38, sy: l.radius / 42, alpha: 0.2 * k, tint: 0xff7a24, additive: true });
      ctx.sprite("__blob", l.x, l.ground + 18, { sx: l.radius / 34, sy: l.radius / 90, alpha: 0.16 * k, tint: 0xff7a28, additive: true });
    }
    const beam = (0.16 + 0.05 * Math.sin(t * 0.5)) * (1 + hour.night * 0.5);
    for (const x of [620, 760, 250]) ctx.sprite("shaft", x - 60, 118, { tint: hour.pick(0xb8a0ff, 0x9cc0ff, 0xffd09a), alpha: beam, additive: true, smooth: true });
    for (let i = 0; i < 7; i++) {
      const span = ARENA.w + 420;
      const x = ((i * 211 + t * (7 + (i % 3) * 3)) % span) - 210;
      ctx.sprite(`mist.${i % 3}`, x, 216 + ((i * 53) % 130), { tint: hour.pick(0xa88cc8, 0x7f98d8, 0xffdcc0), alpha: 0.24, flipX: i % 2 === 0 });
    }
    if (hour.dawn < 0.9) {
      for (const f of this.flies) {
        const blink = Math.max(0, Math.sin(t * 1.4 + f.p * 3)) ** 2 * (1 - hour.dawn);
        if (blink < 0.05) continue;
        const x = f.x + Math.sin(t * 0.4 + f.p) * f.r;
        const y = f.y + Math.cos(t * 0.55 + f.p * 2) * f.r * 0.45;
        air.glow(ctx, "__blob", x, y, { sx: 0.24, sy: 0.24, alpha: blink * 0.55, tint: 0xc8ff70, additive: true });
        ctx.rect(Math.round(x), Math.round(y), 1, 1, 0xf6ffc8, blink);
      }
    }
    if (!air.still) {
      for (const l of this.leaves) {
        const x = left + ((((l.x + t * l.v - left * 1.1) % (w + 80)) + w + 80) % (w + 80)) - 40;
        const y = 10 + ((l.y + t * l.v * 0.34) % 330) + Math.sin(t * 2 + l.p) * 7;
        const flat = Math.sin(t * 5 + l.p) > 0;
        ctx.rect(Math.round(x), Math.round(y), flat ? 3 : 2, flat ? 1 : 2, l.c, 0.9);
      }
    }
  }
}

/** The nearest layer: weeds, a chain and a broken edge, almost black and moving faster than the yard. */
export class Near extends Node2D {
  constructor(private air: Air) {
    super();
  }
  override render(ctx: DrawContext): void {
    const { left, t } = this.air;
    const off = -left * 0.22;
    for (let i = 0; i < 12; i++) {
      const x = i * 118 + ((i * 37) % 50) + off;
      const sway = Math.round(Math.sin(t * 1.1 + i) * 1.4);
      if (i % 5 !== 2) ctx.sprite(`near.${i % 3}`, x + sway, VIEW_H + 20 + ((i * 7) % 9), { flipX: i % 2 === 0 });
    }
    // Boughs in the top corners. They hang from the edge of the view, so a taller one keeps them.
    const { top, w } = this.air;
    const nod = Math.round(Math.sin(t * 0.7) * 1.5);
    ctx.sprite("bough", left - 40 - left * 0.09, top - 14 + nod);
    ctx.sprite("bough", left + w + 40 + (ARENA.w - w - left) * 0.09, top - 18 - nod, { flipX: true, ox: 0 });
  }
}

/** The light target, back to front: open sky, dark outlines, lamps, flashes, then what glows. */
export class YardLight extends LightLayer {
  readonly pool: LightPool;
  constructor(private air: Air) {
    super(0x808080);
    this.add(new Masks(air));
    this.add(new Lamps(air));
    this.pool = this.add(new LightPool({ capacity: 28 }));
    this.add(new Glows(air));
  }
  override update(): void {
    this.ambient = this.air.hour.ambient;
  }
}

class Masks extends Node2D {
  constructor(private air: Air) {
    super();
  }
  override render(ctx: DrawContext): void {
    const { air } = this;
    const dark = air.hour.ambient;
    const flat = { kind: "silhouette" } as const;
    ctx.rect(air.left - 8, air.top - 8, air.w + 16, FLOOR_TOP - air.top + 8, 0xffffff);
    ctx.rect(GATE_X - 44, 78, 88, FLOOR_TOP - 78, dark);
    for (let i = 0; i < WALL_PIECES; i++) ctx.sprite(`wall.${i}`, i * PIECE, WALL_TOP, { tint: dark, material: flat });
    for (const s of air.solids) ctx.sprite(s.name, s.x, s.y, { tint: dark, material: flat, flipX: s.flip, sx: s.sx, sy: s.sy });
    air.solids.length = 0;
  }
}

class Lamps extends Node2D {
  constructor(private air: Air) {
    super();
  }
  override render(ctx: DrawContext): void {
    const { air } = this;
    for (const l of LAMPS) {
      const k = air.level(l);
      if (k < 0.03) continue;
      const day = 1 - air.hour.dawn * 0.6;
      ctx.light(l.x, l.y, l.radius, { color: 0xff9040, intensity: 1.05 * k * day, falloff: 1.7, height: 0.45 });
      ctx.light(l.x, l.y, l.radius * 0.42, { color: 0xffd08a, intensity: 0.7 * k * day, falloff: 1.5, height: 0.8 });
      // Its pool on the flags.
      ctx.light(l.x, l.ground + 26, l.radius * 0.8, { color: 0xff7a30, intensity: (l.big ? 0.6 : 0.42) * k * day, falloff: 1.8, height: 0.9 });
    }
    // Moonlight through the breach.
    ctx.light(742, 262, 190, { color: air.hour.moon, intensity: 0.34, falloff: 1.4, height: 1 });
    ctx.light(312, 262, 120, { color: air.hour.moon, intensity: 0.2, falloff: 1.4, height: 1 });
  }
}

class Glows extends Node2D {
  constructor(private air: Air) {
    super();
  }
  override render(ctx: DrawContext): void {
    for (const g of this.air.glows) ctx.sprite(g.name, g.x, g.y, { ...g.o, additive: true });
    this.air.glows.length = 0;
  }
}

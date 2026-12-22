// What stands, grows, flows and lives in the Hollow. Presentation only: the rules never look here.
// Everything that stays put is a `Thing`, a plain record drawn in y order by one node, so a wood
// of thousands of plants costs one scene node; only what moves by itself is a node of its own.

import { Rng, TAU, clamp, damp } from "@blackiron-studio/engine/core";
import { type DrawContext, Node2D, Sprite } from "@blackiron-studio/engine/scene";
import { BRIDGES, CLEARING, MARSH, MILL, PLACES, POOLS, SHRINE, STREAM, WORLD_H, WORLD_W, waterAt } from "./places.ts";
import type { GameState } from "./game.ts";
import { UI_SMALL } from "./fonts.ts";

/** Where `Air.wake` keeps the morning. */
export const MORNING = PLACES.length;

type View = DrawContext["view"];
const inView = (v: View, x: number, y: number, r: number): boolean => x + r > v.x && x - r < v.x + v.w && y + r > v.y && y - r < v.y + v.h;
const easeOut = (t: number): number => 1 - (1 - t) ** 3;

/** What every part of the wood shares: the time, how awake each place is, and where the keeper stands. */
export class Air {
  t = 0;
  /** 1 as usual, 0 for players who ask for less motion: nothing flickers, sways or drifts fast. */
  motion = 1;
  /** How awake each place is, 0 to 1, and after them how far the night has lifted. */
  readonly wake: number[] = [...PLACES.map(() => 0), 0];
  x = 0;
  y = 0;
  /** Wisps and embers in sight: leaves in front of them thin a little too, so nothing that matters hides. */
  notable: { x: number; y: number }[] = [];
  get total(): number {
    return PLACES.reduce((sum, _, i) => sum + this.wake[i], 0) / PLACES.length;
  }
  /** A slow swell between 0 and 1; still when motion is reduced. */
  pulse(rate: number, phase = 0): number {
    return 0.5 + 0.5 * Math.sin(this.t * rate * this.motion + phase);
  }
}

export interface Thing {
  sprite: string;
  x: number;
  y: number;
  sx: number;
  sy: number;
  rot: number;
  alpha: number;
  tint: number;
  emissive: boolean;
  additive: boolean;
  /** How far the wind turns it, in radians; grass also leans away from the keeper. */
  sway: number;
  /** The place whose waking makes it grow or glow, or -1. */
  wake: number;
  /** What waking changes: the size of a flower, or the light of a lamp from `dim` up. */
  dim: number;
  grows: boolean;
  /** Canopies and walls thin out when the keeper is behind them: half width and height. */
  hides: readonly [number, number] | null;
  thin: number;
  born: number;
}

export function thing(sprite: string, x: number, y: number, o: Partial<Thing> & { scale?: number } = {}): Thing {
  const k = o.scale ?? 1;
  return { sprite, x, y, sx: k, sy: k, rot: 0, alpha: 1, tint: 0xffffff, emissive: false, additive: false, sway: 0, wake: -1, dim: 0, grows: false, hides: null, thin: 1, born: -9, ...o };
}

function drawThing(ctx: DrawContext, o: Thing, air: Air): void {
  let { sx, sy, rot, alpha } = o;
  if (o.wake >= 0) {
    const w = air.wake[o.wake];
    if (o.grows) {
      if (w <= 0.01) return;
      const k = easeOut(clamp(w * 1.6 - (Math.abs(o.x * 7 + o.y * 3) % 60) / 100, 0, 1));
      sx *= k;
      sy *= k;
    } else alpha *= o.dim + (1 - o.dim) * w;
  }
  if (o.born >= 0) {
    const k = clamp((air.t - o.born) / 0.7, 0, 1), b = easeOut(k) * (1 + Math.sin(k * Math.PI) * 0.25);
    sx *= b;
    sy *= b;
  }
  if (o.sway > 0) {
    rot += Math.sin(air.t * 1.1 + o.x * 0.013 + o.y * 0.021) * o.sway * air.motion;
    const dx = o.x - air.x, dy = o.y - air.y;
    if (o.sway > 0.03 && Math.abs(dx) < 34 && Math.abs(dy) < 22) rot += (dx < 0 ? -1 : 1) * (1 - Math.abs(dx) / 34) * 0.5;
  }
  if (o.hides) {
    const [w, h] = o.hides;
    const behind = (q: { x: number; y: number }) => Math.abs(q.x - o.x) < w && o.y > q.y + 4 && o.y - q.y < h;
    o.thin = damp(o.thin, behind(air) ? 0.15 : air.notable.some(behind) ? 0.45 : 1, 10, 1 / 60);
    alpha *= o.thin;
  }
  if (alpha > 0.004) ctx.sprite(o.sprite, o.x, o.y, { sx, sy, rot, alpha, tint: o.tint, emissive: o.emissive, additive: o.additive });
}

/** Flat things on the ground, drawn in the order they were laid. */
export class Ground extends Node2D {
  readonly things: Thing[] = [];
  constructor(readonly air: Air, private readonly reach = 190) {
    super();
  }
  lay(sprite: string, x: number, y: number, o: Partial<Thing> & { scale?: number } = {}): Thing {
    const o2 = thing(sprite, x, y, o);
    this.things.push(o2);
    return o2;
  }
  override render(ctx: DrawContext): void {
    for (const o of this.things) if (inView(ctx.view, o.x, o.y, this.reach * Math.max(1, Math.abs(o.sx)))) drawThing(ctx, o, this.air);
  }
}

/** Everything upright, still things and moving nodes together, farther ones first. */
export class Woods extends Node2D {
  private things: Thing[] = [];
  private inOrder = true;
  constructor(readonly air: Air) {
    super();
    this.ySort = true;
  }
  plant(sprite: string, x: number, y: number, o: Partial<Thing> & { scale?: number } = {}): Thing {
    const o2 = thing(sprite, x, y, o);
    this.things.push(o2);
    this.inOrder = false;
    return o2;
  }
  override drawTree(ctx: DrawContext): void {
    if (!this.visible) return;
    if (!this.inOrder) this.things.sort((a, b) => a.y - b.y);
    this.inOrder = true;
    const kids = this.orderedChildren() as Node2D[];
    const base = [...ctx.transform] as unknown as Parameters<DrawContext["setTransform"]>[0], alpha = ctx.alpha, v = ctx.view;
    let k = 0;
    const until = (y: number) => {
      for (; k < kids.length && kids[k].y <= y; k++) {
        kids[k].drawTree(ctx);
        ctx.setTransform(base, alpha);
      }
    };
    // Tall things below the view still reach up into it.
    let lo = 0, hi = this.things.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (this.things[mid].y < v.y - 30) lo = mid + 1;
      else hi = mid;
    }
    for (let i = lo; i < this.things.length; i++) {
      const o = this.things[i];
      if (o.y > v.y + v.h + 380) break;
      if (o.x < v.x - 230 || o.x > v.x + v.w + 230) continue;
      until(o.y);
      drawThing(ctx, o, this.air);
    }
    until(Infinity);
  }
}

/** Light that lies on water: the current, the moon's glitter, rings, and the reflections of lamps. */
export class Waters extends Node2D {
  /** Lights to mirror this frame: ground point, height, colour, strength. */
  readonly mirrored: [number, number, number, number, number][] = [];
  private rings: { x: number; y: number; t: number; k: number }[] = [];
  private flow: { at: number; side: number; k: number }[] = [];
  private still: { x: number; y: number; p: number }[] = [];
  constructor(private readonly air: Air) {
    super();
    const rng = new Rng("water");
    for (let i = 0; i < 150; i++) this.flow.push({ at: rng.range(0, STREAM.length), side: rng.range(-24, 24), k: rng.range(0.4, 1.1) });
    for (const [x, y, rx, ry] of POOLS) for (let i = 0; i < rx / 7; i++) {
      const a = rng.range(0, TAU), d = Math.sqrt(rng.next()) * 0.78;
      this.still.push({ x: x + Math.cos(a) * d * rx, y: y + Math.sin(a) * d * ry, p: rng.range(0, TAU) });
    }
  }
  ring(x: number, y: number, k = 1): void {
    if (this.rings.length > 40) this.rings.shift();
    this.rings.push({ x, y, t: 0, k });
  }
  override update(dt: number): void {
    for (const r of this.rings) r.t += dt;
    this.rings = this.rings.filter((r) => r.t < 1.6);
  }
  override render(ctx: DrawContext): void {
    const { t, motion } = this.air, v = ctx.view;
    for (const f of this.flow) {
      const at = (f.at + t * (2.2 + f.k) * (0.25 + 0.75 * motion)) % (STREAM.length - 1), i = Math.floor(at), u = at - i;
      const [ax, ay] = STREAM[i], [bx, by] = STREAM[i + 1];
      const x = ax + (bx - ax) * u, y = ay + (by - ay) * u;
      if (!inView(v, x, y, 60) || BRIDGES.some((b) => Math.abs(b[0] - x) < 80 && Math.abs(b[1] - y) < 40)) continue;
      const a = Math.atan2(by - ay, bx - ax);
      ctx.sprite("glint", x - Math.sin(a) * f.side, y + Math.cos(a) * f.side, { rot: a, sx: 0.5 + f.k * 0.6, sy: 0.7, alpha: 0.3 * Math.sin((at % 9) / 9 * Math.PI) * (1.2 - Math.abs(f.side) / 34), tint: 0xa8e8ff, additive: true, emissive: f.k > 0.85 });
    }
    for (const s of this.still) if (inView(v, s.x, s.y, 40)) ctx.sprite("glint", s.x + Math.sin(t * 0.4 * motion + s.p) * 5, s.y, { sx: 0.4 + 0.3 * Math.sin(t * 0.8 * motion + s.p), sy: 0.6, alpha: 0.16 + 0.2 * this.air.pulse(0.9, s.p * 3), tint: 0xb8f0ff, additive: true });
    for (const r of this.rings) {
      const u = r.t / 1.6;
      ctx.sprite("wh.ripple", r.x, r.y, { sx: (0.25 + easeOut(u) * 1.1) * r.k, sy: (0.25 + easeOut(u) * 1.1) * r.k, alpha: (1 - u) * 0.6, emissive: true });
    }
    // Each light breaks into dabs that lengthen toward the viewer, only where there is water.
    for (const [x, y, h, color, k] of this.mirrored) {
      if (!inView(v, x, y + h, 90)) continue;
      for (let i = 0; i < 7; i++) {
        const py = y + h * (0.35 + i * 0.24), wet = waterAt(x, py) * k;
        if (wet > 0.02) ctx.sprite("glint", x + Math.sin(t * 2.1 * motion + i * 1.9) * (1.5 + i), py, { sx: 0.45 + i * 0.11 + 0.1 * Math.sin(t * 3 * motion + i), sy: 1.3, alpha: wet * (0.75 - i * 0.085), tint: color, additive: true, emissive: true });
      }
    }
    this.mirrored.length = 0;
  }
}

/** Shadows thrown across the ground by whatever stands near the lantern, turning as it passes. */
export class Casts extends Node2D {
  /** The lantern: where it stands and how far it reaches. */
  readonly from = { x: 0, y: 0, reach: 0 };
  constructor(private readonly solids: readonly { x: number; y: number; r: number }[]) {
    super();
  }
  override render(ctx: DrawContext): void {
    const { x, y, reach } = this.from;
    if (reach <= 0) return;
    for (const o of this.solids) {
      const dx = o.x - x, dy = o.y - 3 - y, d = Math.hypot(dx, dy * 1.2);
      if (o.r <= 0 || d > reach || d < 8) continue;
      const near = 1 - d / reach;
      ctx.sprite("cast", o.x, o.y - 3, { rot: Math.atan2(dy, dx), sx: 0.75 + near * 0.55 + o.r * 0.012, sy: clamp(o.r / 13, 0.45, 3.2) * (0.8 + near * 0.6), alpha: Math.min(1, near * 1.5) * 0.85 });
    }
  }
}

/** Shafts of moonlight through gaps in the leaves. */
export class Shafts extends Node2D {
  constructor(private readonly air: Air, private readonly list: readonly { x: number; y: number; w: number; a: number; wake?: number; tint?: number }[], private readonly k: number) {
    super();
  }
  override render(ctx: DrawContext): void {
    this.list.forEach((s, i) => {
      if (!inView(ctx.view, s.x - 120, s.y - 200, 360)) return;
      const wake = s.wake === undefined ? 0 : this.air.wake[s.wake], sun = this.air.wake[MORNING];
      ctx.sprite("wh.moonbeam", s.x - 235, s.y - 430, { rot: -0.5 + Math.sin(this.air.t * 0.13 * this.air.motion + i) * 0.02, sx: s.w * (1 + sun * 0.7), sy: 1 + sun * 0.3, alpha: this.k * s.a * (0.7 + 0.3 * this.air.pulse(0.4, i * 2)) * (1 + wake * 0.8 + sun * 1.6), tint: sun > 0.4 ? 0xffdca0 : (s.tint ?? 0xb4d8ff), additive: true });
    });
  }
}

/** A bank of mist among the trees, sorted with them so trunks stand in front of it and behind it. */
export class Mist extends Node2D {
  private readonly home: number;
  constructor(private readonly air: Air, x: number, y: number, private readonly k: number, private readonly speed: number, private readonly v: number) {
    super(x, y);
    this.home = x;
  }
  override update(dt: number): void {
    this.x += this.speed * dt * (0.2 + 0.8 * this.air.motion);
    if (this.x > this.home + 520) this.x -= 1040;
  }
  override render(ctx: DrawContext): void {
    if (!inView(ctx.view, this.x, this.y, 420)) return;
    const u = (this.x - this.home) / 520;
    ctx.sprite(`wh.fog.${this.v}`, 0, -20, { sx: 1.5 * this.k, sy: 0.8 * this.k, alpha: 0.3 * (1 - u * u), tint: 0xa8d8e4 });
  }
}

/** Near branches that slide past faster than the ground: depth in front of the wood. */
export class Near extends Node2D {
  constructor(private readonly air: Air, private readonly list: readonly { x: number; y: number; k: number; rot: number }[]) {
    super();
  }
  override render(ctx: DrawContext): void {
    const v = ctx.view, cx = v.x + v.w / 2, cy = v.y + v.h / 2;
    this.list.forEach((n, i) => {
      const x = n.x + (n.x - cx) * 0.24, y = n.y + (n.y - cy) * 0.24;
      if (!inView(v, x, y, 330 * n.k)) return;
      // Only toward the edges of the picture, never over the walk.
      const edge = Math.max(Math.abs(x - cx) / v.w, Math.abs(y - cy) / v.h) * 2;
      ctx.sprite(`near.${i % 2}`, x, y, { sx: n.k, sy: n.k, rot: n.rot + Math.sin(this.air.t * 0.5 + i) * 0.015 * this.air.motion, alpha: 0.96 * clamp((edge - 0.78) * 4, 0, 1) });
    });
  }
}

/** Fireflies: a few everywhere, clouds of them where a place keeps them, more as it wakes. */
export class Fireflies extends Node2D {
  private flies: { x: number; y: number; ax: number; ay: number; f: number; p: number; s: number; place: number; tint: number }[] = [];
  constructor(private readonly air: Air) {
    super();
    const rng = new Rng("flies");
    const swarm = (n: number, x: number, y: number, rx: number, ry: number, place: number, tint: number) => {
      for (let i = 0; i < n; i++) this.flies.push({ x: x + rng.range(-rx, rx), y: y + rng.range(-ry, ry), ax: rng.range(14, 40), ay: rng.range(10, 30), f: rng.range(0.15, 0.4), p: rng.range(0, 100), s: rng.range(0.1, 0.18), place, tint });
    };
    swarm(110, WORLD_W / 2, WORLD_H / 2, WORLD_W / 2, WORLD_H / 2, -1, 0xb8ff6a);
    swarm(34, PLACES[MARSH].x, PLACES[MARSH].y, 310, 210, -1, 0xc8ff5a);
    PLACES.forEach((p, i) => swarm(i === MARSH ? 60 : 22, p.x, p.y, p.r, p.r * 0.7, i, [0xa8c8ff, 0xe8f4ff, 0xffd890, 0xffc060, 0xd0a8ff, 0xd0ff60][i]));
  }
  override render(ctx: DrawContext): void {
    const t = this.air.t * (0.35 + 0.65 * this.air.motion);
    for (const f of this.flies) {
      const k = f.place < 0 ? 1 : this.air.wake[f.place];
      if (k < 0.02 || !inView(ctx.view, f.x, f.y, 80)) continue;
      let x = f.x + Math.sin(t * f.f + f.p) * f.ax + Math.sin(t * f.f * 2.3 + f.p * 2) * f.ax * 0.3;
      let y = f.y + Math.cos(t * f.f * 1.3 + f.p) * f.ay;
      // They part around the keeper.
      const dx = x - this.air.x, dy = y - this.air.y + 24, d = Math.hypot(dx, dy) || 1;
      if (d < 70) {
        x += (dx / d) * (70 - d) * 0.6;
        y += (dy / d) * (70 - d) * 0.6;
      }
      const a = (0.2 + this.air.pulse(1.5, f.p * 3) ** 3 * 0.8) * k;
      ctx.sprite("__blob", x, y, { sx: f.s * 3, sy: f.s * 3, alpha: a * 0.5, tint: f.tint, additive: true, emissive: true });
      ctx.sprite("__blob", x, y, { sx: f.s * 0.7, sy: f.s * 0.7, alpha: a, tint: 0xfaffe0, additive: true, emissive: true });
    }
  }
}

/** Moths about the shrine; as the wood wakes, some take to the keeper's lantern instead. */
export class Moths extends Node2D {
  constructor(private readonly air: Air, private readonly lantern: { x: number; y: number; reach: number }) {
    super();
  }
  override render(ctx: DrawContext): void {
    const t = this.air.t * (0.4 + 0.6 * this.air.motion), n = Math.round(this.air.total * 7);
    for (let j = 0; j < 20 + n; j++) {
      const a = j * 7.7 + t * (0.24 + (j % 4) * 0.11), tame = j >= 20;
      const x = tame ? this.lantern.x * 2 - this.air.x + Math.cos(a * 4) * (14 + (j % 3) * 7) : SHRINE.x + (j % 2 ? 1 : -1) * (237 + Math.sin(a) * 114);
      const y = tame ? this.lantern.y - 6 + Math.sin(a * 5.2) * 17 : SHRINE.y - 27 + Math.cos(a * 1.6) * 39;
      if (!inView(ctx.view, x, y, 30)) continue;
      const k = tame ? 0.27 : 0.31 + (j % 6) * 0.064;
      ctx.sprite("__blob", x, y, { sx: 3 * k, sy: 3 * k, alpha: 0.115, tint: 0x97eaff, emissive: true, additive: true });
      ctx.sprite("wh.moth", x, y, { sx: k * (0.22 + 0.78 * Math.abs(Math.cos(t * 7 + j))), sy: k, rot: Math.sin(a) * 0.65, emissive: true });
    }
  }
}

/** Hares, frogs and the pale deer: they watch the keeper, bolt when crowded, and come back. */
export class Critter extends Node2D {
  private readonly body: Sprite;
  private readonly home: { x: number; y: number };
  private to: { x: number; y: number } | null = null;
  private rest = 0;
  private hop = 0;
  constructor(private readonly kind: "hare" | "frog" | "deer", x: number, y: number, private readonly air: Air, private readonly splash: (x: number, y: number) => void, private readonly rng: Rng) {
    super(x, y);
    this.home = { x, y };
    this.body = this.add(new Sprite(`${kind}.0`));
        this.body.scale = kind === "deer" ? 1.1 : 1;
    this.rest = rng.range(0.5, 4);
  }
  override update(dt: number): void {
    const { kind, air, rng, body } = this;
    const dx = this.x - air.x, dy = this.y - air.y, d = Math.hypot(dx, dy) || 1;
    const shy = kind === "deer" ? 170 : 105, speed = kind === "hare" ? 250 : kind === "deer" ? 200 : 170;
    if (!this.to) {
      this.rest -= dt;
      if (d < shy) {
        const a = Math.atan2(dy, dx) + rng.range(-0.5, 0.5), far = kind === "frog" ? 80 : 190;
        this.to = { x: this.x + Math.cos(a) * far, y: this.y + Math.sin(a) * far * 0.7 };
      } else if (this.rest <= 0) {
        const lost = Math.hypot(this.x - this.home.x, this.y - this.home.y) > 60 && Math.hypot(this.home.x - air.x, this.home.y - air.y) > shy * 1.5;
        this.to = lost ? { ...this.home } : { x: this.x + rng.range(-34, 34), y: this.y + rng.range(-18, 18) };
        this.rest = rng.range(1.5, 5);
      }
      if (kind === "deer") body.sprite = d < 330 ? "deer.0" : `deer.${Math.floor(air.t / 4 + this.home.x) % 2}`;
      else body.sprite = `${kind}.0`;
      body.y = damp(body.y, 0, 12, dt);
      if (d < 300) body.flipX = air.x < this.x;
      return;
    }
    const tx = this.to.x - this.x, ty = this.to.y - this.y, td = Math.hypot(tx, ty);
    if (td < 5) {
      this.to = null;
      if (waterAt(this.x, this.y) > 0.3) this.splash(this.x, this.y);
      return;
    }
    const pace = Math.min(td, speed * dt * (d < shy * 1.4 ? 1 : 0.45));
    this.x = clamp(this.x + (tx / td) * pace, 60, WORLD_W - 60);
    this.y = clamp(this.y + (ty / td) * pace, 90, WORLD_H - 40);
    this.hop += dt * (kind === "deer" ? 9 : 13);
    body.y = -Math.abs(Math.sin(this.hop)) * (kind === "deer" ? 9 : 11);
    body.sprite = kind === "deer" ? "deer.0" : `${kind}.1`;
    body.flipX = tx < 0;
  }
}

/** The owl in the hollow oak: it follows the keeper with its whole head, and blinks. */
export class Owl extends Node2D {
  private readonly body: Sprite;
  constructor(x: number, y: number, private readonly up: number, private readonly air: Air) {
    super(x, y);
    this.body = this.add(new Sprite("owl.0", 0, -up));
    this.body.emissive = true;
  }
  override update(): void {
    this.body.sprite = this.air.t % 4.6 < 0.16 ? "owl.1" : "owl.0";
    this.body.rotation = clamp((this.air.x - this.x) / 900, -0.22, 0.22);
    this.body.y = -this.up - (Math.hypot(this.air.x - this.x, this.air.y - this.y - 60) < 170 ? 3 : 0);
  }
}

/** A part of the keeper that turns about a joint, given in the art's own 48 x 62 frame. */
function part(sprite: string, jx: number, jy: number, ox = 24, oy = 60): Sprite {
  const s = new Sprite(sprite, jx - ox, jy - oy);
  s.originX = jx;
  s.originY = jy;
  return s;
}

/**
 * The lantern keeper, jointed from painted layers: cloak and scarf trail behind the movement, the
 * lantern hangs from the hand and swings by itself, the face blinks, winces and laughs, and the
 * figure turns its back when walking up the screen.
 */
export class LanternKeeper extends Node2D {
  private readonly frame: Node2D;
  private readonly legs: Node2D;
  private readonly boots: Sprite[] = [];
  private readonly tail: Sprite;
  private readonly cloak: Sprite;
  private readonly arm: Node2D;
  readonly lantern: Sprite;
  private readonly head: Node2D;
  private readonly hood: Sprite;
  private readonly face: Sprite;
  private t = 0;
  private stride = 0;
  private side = 1;
  private lean = 0;
  private flow = 0;
  private swing = 0;
  private swingV = 0;
  private lastVx = 0;
  private gladFor = 0;
  moving = false;
  facing = 1;
  /** Walking away from the viewer. */
  away = false;
  hurt = false;
  vx = 0;
  /** 0 standing, 1 sunk to the knees with the lantern out. */
  fallen = 0;
  /** Set when a foot lands. */
  onStep: (() => void) | null = null;
  constructor() {
    super();
    const shadow = this.add(new Sprite("wh.shadow.soft", 1, 0));
    shadow.scaleX = 0.56;
    shadow.scaleY = 0.42;
    this.frame = this.add(new Node2D());
    this.legs = this.frame.add(new Node2D());
    for (const x of [-5, 5]) this.boots.push(this.legs.add(new Sprite("keeper.boot", x, 0)));
    this.tail = this.frame.add(part("keeper.tail", 20, 31));
    this.cloak = this.frame.add(part("keeper.cloak.1", 24, 30));
    this.arm = this.frame.add(new Node2D(4, -25));
    const sleeve = this.arm.add(new Sprite("keeper.arm"));
    sleeve.originX = 28;
    sleeve.originY = 35;
    this.lantern = this.arm.add(new Sprite("keeper.lantern", 12, 6.5));
    this.lantern.emissive = true;
    this.head = this.frame.add(new Node2D(0, -31));
    this.hood = this.head.add(part("keeper.hood", 24, 29, 24, 29));
    this.face = this.head.add(part("keeper.face.0", 24, 29, 24, 29));
    this.scale = 1.3;
  }
  /** Lantern glass position relative to the keeper's feet, for lights and halos. */
  get lanternX(): number {
    return (16 + Math.sin(this.swing) * -10) * this.side * this.scaleX;
  }
  get lanternY(): number {
    return (-9 + this.frame.y + this.fallen * 6) * this.scaleY;
  }
  /** A small leap of joy. */
  cheer(seconds = 0.55): void {
    this.gladFor = Math.max(this.gladFor, seconds);
  }
  override update(dt: number): void {
    this.t += dt;
    this.gladFor = Math.max(0, this.gladFor - dt);
    const run = this.moving, before = Math.sin(this.stride);
    if (run) this.stride += dt * 12.5;
    const step = run ? Math.sin(this.stride) : 0;
    if (run && before * Math.sin(this.stride) < 0) this.onStep?.();
    // Turning passes through a narrow view rather than flipping at once.
    this.side = damp(this.side, this.facing, 18, dt);
    if (Math.abs(this.side) < 0.25) this.side = 0.25 * this.facing;
    this.lean = damp(this.lean, run ? 0.1 : this.hurt ? -0.16 : 0, 10, dt);
    this.flow = damp(this.flow, clamp(Math.abs(this.vx) / 210, 0, 1), 7, dt);
    // The lantern is a pendulum pushed by the hand that carries it.
    const push = clamp((this.vx - this.lastVx) * this.facing, -80, 80);
    this.lastVx = this.vx;
    this.swingV += (-this.swing * 52 - this.swingV * 3.2) * dt + push * 0.022;
    if (run) this.swingV += Math.cos(this.stride) * 0.085;
    this.swing = clamp(this.swing + this.swingV * dt, -0.7, 0.7);

    const hop = this.gladFor > 0 ? Math.abs(Math.sin(this.gladFor * 11)) * 9 : 0;
    const breath = Math.sin(this.t * 2);
    const f = this.frame;
    f.scaleX = this.side;
    f.scaleY = 1 - this.fallen * 0.2;
    f.rotation = this.lean * this.side * (this.away ? 0.4 : 1) - this.fallen * 0.1;
    f.y = run ? -Math.abs(Math.cos(this.stride)) * 2.4 : -hop;
    this.boots.forEach((b, i) => {
      const s = i ? -step : step;
      b.x = (i ? 5 : -5) + (this.away ? 0 : s * 4.4);
      b.y = (s > 0 ? -s * 3.4 : 0) - f.y;
      b.tint = i ? 0xffffff : 0xa8a0a8;
      b.visible = this.fallen < 0.5;
    });
    const wave = Math.sin(this.t * (run ? 9 : 1.7));
    const hem = this.flow > 0.4 ? (wave > -0.3 ? 0 : 1) : wave > 0.75 ? 2 : wave < -0.75 ? 0 : 1;
    this.cloak.sprite = `keeper.${this.away ? "cape" : "cloak"}.${hem}`;
    this.cloak.scaleY = 1 + breath * 0.01;
    this.cloak.rotation = this.flow * 0.07 + wave * 0.015;
    this.tail.rotation = this.flow * (0.5 + wave * 0.16) + breath * 0.05 - hop * 0.05;
    this.tail.zIndex = this.away ? 2 : 0;
    this.arm.zIndex = this.away ? -1 : 0;
    this.arm.rotation = (run ? -0.12 + step * 0.05 : breath * 0.03) - (this.gladFor > 0 ? 0.6 : 0) + this.fallen * 0.5;
    this.lantern.rotation = this.swing - this.arm.rotation - f.rotation * this.side;
    this.head.y = -31 + breath * 0.35 + this.fallen * 5;
    this.head.rotation = -this.lean * 0.5 + this.fallen * 0.35 + (run ? step * 0.025 : 0);
    this.hood.sprite = this.away ? "keeper.nape" : "keeper.hood";
    this.face.visible = !this.away;
    this.face.sprite = `keeper.face.${this.gladFor > 0 ? 3 : this.hurt ? 2 : this.fallen > 0.4 || this.t % 3.7 < 0.13 ? 1 : 0}`;
    this.face.x = this.lean * 6;
  }
}

/** The warmth of a lantern on the ground and in the air around it, drawn over the picture itself. */
export class Warmth {
  private readonly pool: Sprite;
  private readonly halo: Sprite;
  constructor(ground: Node2D, over: Node2D) {
    this.pool = ground.add(new Sprite("__blob"));
    this.halo = over.add(new Sprite("__blob"));
    this.pool.tint = 0xff9a48;
    this.halo.tint = 0xffc070;
    this.pool.additive = this.halo.additive = true;
    this.halo.scale = 2.1;
  }
  /** `k` is the lantern's strength; the light breathes with `t`. */
  set(x: number, y: number, lx: number, ly: number, k: number, t: number, motion: number): void {
    const flicker = (Math.sin(t * 13) * 0.03 + Math.sin(t * 5.3) * 0.05) * motion;
    this.halo.setPosition(x + lx, y + 1);
    this.halo.originY = 32 - (ly - 1) / 2.1;
    this.halo.alpha = (0.44 + flicker) * k;
    this.pool.setPosition(x + lx * 0.6, y - 4);
    this.pool.scaleX = 7.5;
    this.pool.scaleY = 5;
    this.pool.alpha = (0.24 + flicker * 0.4) * k;
  }
}

/** Embers gathered but not yet given to the shrine, trailing after the keeper like ducklings. */
export class Carried extends Node2D {
  private readonly trail: { x: number; y: number }[] = [];
  constructor(private readonly state: GameState, private readonly air: Air) {
    super();
  }
  override update(dt: number): void {
    const n = Math.min(6, this.state.score - this.state.offerings);
    const p = this.state.player;
    this.y = p.y + 2;
    while (this.trail.length > n) this.trail.pop();
    while (this.trail.length < n) this.trail.push({ ...this.state.found });
    this.trail.forEach((e, i) => {
      const a = this.air.t * 1.5 * (0.3 + 0.7 * this.air.motion) + (i / Math.max(1, n)) * TAU;
      e.x = damp(e.x, p.x + Math.cos(a) * 38 - p.vx * 0.05 * (1 + i * 0.4), 7 - i * 0.5, dt);
      e.y = damp(e.y, p.y - 24 + Math.sin(a) * 13, 7 - i * 0.5, dt);
    });
  }
  override render(ctx: DrawContext): void {
    for (const e of this.trail) {
      ctx.sprite("__blob", e.x, e.y - this.y, { sx: 0.9, sy: 0.9, alpha: 0.5, tint: 0xff9a3a, additive: true, emissive: true });
      ctx.sprite(`ember.${Math.floor(this.air.t * 4 * this.air.motion) % 2}`, e.x, e.y - this.y, { sx: 0.75, sy: 0.75, emissive: true });
    }
  }
}

/** The way a gathering wisp will lunge, drawn on the ground while there is time to step aside. */
export class Tells extends Node2D {
  constructor(private readonly state: GameState, private readonly wind: number, private readonly reach: number) {
    super();
  }
  override render(ctx: DrawContext): void {
    for (const w of this.state.wisps) {
      if (w.mode !== "wind" && w.mode !== "lunge") continue;
      const k = w.mode === "wind" ? 1 - w.left / this.wind : 1, y = w.y + 26;
      ctx.sprite("glint", w.x + w.ax * this.reach * 0.55, y + w.ay * this.reach * 0.55, { rot: Math.atan2(w.ay, w.ax), sx: (this.reach / 36) * (0.4 + 0.6 * k), sy: 4 + 3 * k, alpha: 0.25 + 0.6 * k, tint: 0xff2a48, additive: true, emissive: true });
      ctx.sprite("__blob", w.x, y, { sx: 1.7 - k * 0.4, sy: 0.9 - k * 0.2, alpha: 0.35 + 0.4 * k, tint: 0xff2a48, additive: true, emissive: true });
    }
  }
}

/** A small compass: the needle finds the next goal, red marks on the rim warn of wisps nearby. */
export class EmberCompass extends Node2D {
  constructor(private readonly state: GameState, private readonly air: Air) {
    super();
  }
  override render(ctx: DrawContext): void {
    const s = this.state, p = s.player, home = s.score - s.offerings >= 3;
    const e = home ? SHRINE : s.embers.reduce<{ x: number; y: number } | null>((best, v) => (!best || Math.hypot(v.x - p.x, v.y - p.y) < Math.hypot(best.x - p.x, best.y - p.y) ? v : best), null);
    ctx.sprite("wh.ui.compass", 0, 0);
    for (const w of s.wisps) {
      const d = Math.hypot(w.x - p.x, w.y - p.y);
      if (d > 620) continue;
      const a = Math.atan2(w.y - p.y, w.x - p.x), k = 1 - d / 620;
      ctx.sprite("__blob", Math.cos(a) * 29, Math.sin(a) * 29, { sx: 0.16 + k * 0.2, sy: 0.16 + k * 0.2, tint: 0xff4a5e, alpha: 0.45 + k * 0.55 });
    }
    if (!e) return;
    const d = Math.hypot(e.x - p.x, e.y - p.y);
    const to = Math.atan2(e.y - p.y, e.x - p.x);
    ctx.sprite("wh.ui.needle", Math.cos(to) * 8, Math.sin(to) * 8, { rot: to, alpha: 0.85 + 0.15 * this.air.pulse(4), tint: home ? 0xa8f4ff : 0xffffff });
    ctx.sprite("wh.ui.ember", 0, -7, { sx: 0.55, sy: 0.55, tint: home ? 0x9fe8ff : 0xffffff });
    ctx.text(`${Math.round(d / 32)}m`, 0, 1, { align: "center", color: 0xffe3ae, font: UI_SMALL, shadow: 0x02060c });
  }
}

/** Where the shy animals live. */
export const HOMES: readonly (readonly ["hare" | "frog" | "deer", number, number])[] = [
  ["deer", PLACES[CLEARING].x - 175, PLACES[CLEARING].y + 5], ["deer", PLACES[CLEARING].x + 215, PLACES[CLEARING].y - 45],
  ["hare", 1500, 300], ["hare", 1860, 400], ["hare", 2390, 560], ["hare", 960, 950], ["hare", 2050, 1440], ["hare", 1210, 1560], ["hare", 2560, 1010],
  ["frog", 350, 1405], ["frog", 590, 1380], ["frog", 690, 1585], ["frog", 900, 1500], ["frog", PLACES[MILL].x - 250, PLACES[MILL].y - 90], ["frog", 2210, 1330],
];

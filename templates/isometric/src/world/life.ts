// Small lives: gulls, butterflies, leaping fish, sheep, chimney smoke, boats at anchor and the
// islanders. None of it touches the game's rules or its random streams, so it can be thinned out
// or removed freely.

import { Rng } from "@blackiron-studio/engine/core";
import { type DrawContext, Node2D } from "@blackiron-studio/engine/scene";
import { BOATS, BUILDINGS, CELL, COLS, PLANTS, ROWS, SHEEP, SUN, type Spot, WATER, groundAt, kindAt, sunlight } from "../island.ts";
import { DEPTH } from "./ground.ts";
import { Puppet } from "./folk.ts";
import { wind } from "./plants.ts";

type Six = [number, number, number, number, number, number];
/** Move the pen to a ground point; what follows is drawn there, sorted by depth. */
export function place(ctx: DrawContext, x: number, y: number, z: number, bias = 0, alpha = 1): void {
  ctx.setTransform3([1, 0, 0, 1, x, y] as Six, z, alpha, bias);
}
/** Bias that lays something flat at the middle of a cell: over its floor, under whoever stands there. */
export const FLOOR = -CELL / 2 + 2;
/**
 * The same for anywhere on a cell. A raised floor is sorted by its cell's centre, so near the back
 * of a cell a flat thing needs a lift to show; `reach` also clears the floors it spills onto.
 */
export function floorBias(x: number, y: number, z: number, reach = 0): number {
  if (z <= 0) return FLOOR;
  let far = 0;
  for (const dx of reach ? [-reach, reach] : [0]) for (const dy of reach ? [-reach, reach] : [0]) {
    if (groundAt(x + dx, y + dy) === z) far = Math.max(far, (Math.floor((x + dx) / CELL) + Math.floor((y + dy) / CELL) + 1) * CELL);
  }
  return Math.max(FLOOR, far - x - y + FLOOR);
}

/** Gulls circle over the bays, their shadows sliding along beneath. */
export class Gulls extends Node2D {
  private time = 0;
  private readonly birds: { x: number; y: number; r: number; speed: number; z: number; phase: number }[] = [];
  constructor() {
    super();
    const rng = new Rng(77);
    // Cells far below the birds: at their height they show over the bays, clear of the hero.
    [[23, 6], [30, 27], [9, 27], [7, 11]].forEach(([c, r], i) => {
      this.birds.push({ x: c * CELL, y: r * CELL, r: rng.range(80, 150), speed: rng.range(0.16, 0.28) * (i % 3 ? 1 : -1), z: rng.range(130, 170), phase: rng.range(0, 6) });
    });
  }
  override update(dt: number): void { this.time += dt; }
  override render(ctx: DrawContext): void {
    for (const b of this.birds) {
      const a = b.phase + this.time * b.speed, x = b.x + Math.cos(a) * b.r, y = b.y + Math.sin(a) * b.r, z = b.z + Math.sin(this.time * 0.6 + b.phase) * 12;
      const vx = -Math.sin(a) * Math.sign(b.speed), vy = Math.cos(a) * Math.sign(b.speed), right = vx - vy > 0 ? 1 : -1;
      // A few beats, then a glide.
      const beat = (this.time * 0.35 + b.phase) % 1 < 0.45, frame = beat ? [0, 1, 2, 1][Math.floor(this.time * 9 + b.phase * 3) % 4] : 1;
      const ground = groundAt(x, y), drop = (z - ground) * SUN.reach * 0.5;
      const gx = x + SUN.x * drop, gy = y + SUN.y * drop, gz = groundAt(gx, gy);
      place(ctx, gx, gy, gz, kindAt(Math.floor(gx / CELL), Math.floor(gy / CELL)) === WATER ? DEPTH.surf + 1 : FLOOR, 0.6);
      ctx.sprite("contact", 0, 0, { sx: 0.6, sy: 0.4 });
      place(ctx, x, y, z, 400);
      ctx.sprite(`gull.${frame}`, 0, 0, { sx: right, sy: 1, rot: right * (vx + vy) * 0.3 });
    }
  }
}

/** Butterflies dither over the flower drifts. */
export class Butterflies extends Node2D {
  private time = 0;
  private readonly homes = PLANTS.filter((p, i) => p.name.startsWith("flowers") && i % 7 === 0).slice(0, 14);
  override update(dt: number): void { this.time += dt; }
  override render(ctx: DrawContext): void {
    this.homes.forEach((h, i) => {
      const t = this.time * 0.7 + i * 2.1, x = h.x + Math.sin(t) * 22 + Math.sin(t * 2.7) * 6, y = h.y + Math.cos(t * 0.8) * 20;
      place(ctx, x, y, h.z + 13 + Math.sin(t * 3.3) * 6, 4);
      ctx.sprite(`butterfly.${Math.floor(this.time * 11 + i) % 2}`, 0, 0, { sx: 0.8, sy: 0.8, rot: Math.sin(t * 2) * 0.4, tint: [0xffffff, 0xffc7a8, 0xc9d8ff][i % 3] });
    });
  }
}

/** Now and then a fish leaps, and rings spread where it left the water and where it lands. */
export class Fish extends Node2D {
  private time = 0;
  private readonly spots: { x: number; y: number }[] = [];
  constructor() {
    super();
    const rng = new Rng(1234);
    for (let i = 0; i < 400 && this.spots.length < 9; i++) {
      const c = rng.int(1, COLS - 2), r = rng.int(1, ROWS - 2);
      let open = true;
      for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) if (kindAt(c + dc, r + dr) !== WATER) open = false;
      if (open && !BOATS.some((b) => Math.hypot(b.x / CELL - c, b.y / CELL - r) < 2.5)) this.spots.push({ x: (c + 0.5) * CELL, y: (r + 0.5) * CELL });
    }
  }
  override update(dt: number): void { this.time += dt; }
  override render(ctx: DrawContext): void {
    this.spots.forEach((s, i) => {
      const t = (this.time + i * 1.37) % (7 + i * 0.9), jump = 0.85;
      if (t > 3) return;
      const dir = i % 2 ? 1 : -1, x = (k: number) => s.x + dir * (k - 0.5) * 34, y = (k: number) => s.y - dir * (k - 0.5) * 30;
      for (const [start, k] of [[0, 0], [jump, 1]]) {
        const age = (t - start) / 1.5;
        if (age <= 0 || age >= 1) continue;
        place(ctx, x(k), y(k), 0, DEPTH.surf + 2, (1 - age) * 0.8);
        ctx.sprite("sea.ring", 0, 0, { sx: 0.2 + age * 1.1, sy: 0.2 + age * 1.1 });
        if (age < 0.28) for (let d = 0; d < 6; d++) { const u = age / 0.28, a = (d / 6) * Math.PI * 2; ctx.sprite("drop.0", Math.cos(a) * u * 11, Math.sin(a) * u * 4 - Math.sin(u * Math.PI) * (10 + (d % 3) * 4)); }
      }
      const k = t / jump;
      if (k > 1) return;
      place(ctx, x(k), y(k), Math.sin(k * Math.PI) * 30, 0);
      ctx.sprite("fish", 0, 0, { sx: dir * 1.05, sy: 1.05, rot: dir * (k - 0.5) * 2.1 });
    });
  }
}

/** Sheep graze, look up, amble about their green and trot away from the hero. */
export class Flock extends Node2D {
  walker: { x: number; y: number; z: number } | null = null;
  private time = 0;
  private readonly rng = new Rng(99);
  private readonly sheep = SHEEP.map((s, i) => ({ x: s.x, y: s.y, z: s.z, tx: s.x, ty: s.y, wait: 1 + i * 1.3, right: i % 2 ? 1 : -1, step: 0, moving: false }));
  private free(x: number, y: number, z: number): boolean { return groundAt(x, y) === z && kindAt(Math.floor(x / CELL), Math.floor(y / CELL)) !== WATER; }
  override update(dt: number): void {
    this.time += dt;
    for (const s of this.sheep) {
      const w = this.walker, away = w ? Math.hypot(s.x - w.x, s.y - w.y) : 999, scared = away < 34;
      if (scared && w) { s.tx = s.x + ((s.x - w.x) / away) * 40; s.ty = s.y + ((s.y - w.y) / away) * 40; s.wait = 0; }
      s.wait -= dt;
      const dx = s.tx - s.x, dy = s.ty - s.y, d = Math.hypot(dx, dy);
      s.moving = s.wait <= 0 && d > 2;
      if (s.moving) {
        const v = (scared ? 62 : 15) * dt, nx = s.x + (dx / d) * Math.min(d, v), ny = s.y + (dy / d) * Math.min(d, v);
        if (this.free(nx, ny, s.z)) { s.x = nx; s.y = ny; s.step += v; } else { s.tx = s.x; s.ty = s.y; }
        if (Math.abs(dx - dy) > 3) s.right = dx - dy > 0 ? 1 : -1;
      } else if (s.wait <= 0) {
        s.wait = this.rng.range(2.5, 6);
        const home = SHEEP[this.sheep.indexOf(s)], x = home.x + this.rng.range(-34, 34), y = home.y + this.rng.range(-30, 30);
        if (this.free(x, y, s.z)) { s.tx = x; s.ty = y; }
      }
    }
  }
  override render(ctx: DrawContext): void {
    this.sheep.forEach((s, i) => {
      place(ctx, s.x, s.y, s.z, FLOOR, 0.55 * sunlight(s.x, s.y, s.z) + 0.2);
      ctx.sprite("cast", -4, 0, { sx: 0.5, sy: 0.75 });
      place(ctx, s.x, s.y, s.z + (s.moving ? Math.abs(Math.sin(s.step * 0.35)) * 1.6 : 0), 1);
      const up = s.moving || Math.sin(this.time * 0.5 + i * 2) > 0.3, frame = (up ? 2 : 0) + (s.moving ? Math.floor(s.step * 0.16) % 2 : 0);
      ctx.sprite(`sheep.${frame}`, 0, 0, { sx: s.right * 0.85, sy: 0.85 });
    });
  }
}

/** Smoke from the cottage chimneys, carried off by the wind. */
export class Smoke extends Node2D {
  private time = 0;
  private readonly pipes = BUILDINGS.filter((b) => b.kind.startsWith("cottage"));
  override update(dt: number): void { this.time += dt; }
  override render(ctx: DrawContext): void {
    for (const b of this.pipes) for (let i = 0; i < 7; i++) {
      const k = (this.time * 0.13 + i / 7 + b.x * 0.013) % 1, drift = k * k * 46 * (0.6 + wind.strength * 0.4);
      place(ctx, b.x - 9, b.y - 7, b.z + 57 + k * 52, 20, Math.sin(Math.min(1, k * 1.15) * Math.PI) * 0.5);
      ctx.sprite("smoke", drift + Math.sin(k * 7 + i) * 4, 0, { sx: 0.35 + k * 1.05, sy: 0.35 + k * 1.05, rot: i + k });
    }
  }
}

/** Boats ride at anchor over their own wake and a broken reflection. */
export class Boats extends Node2D {
  private time = 0;
  override update(dt: number): void { this.time += dt; }
  override render(ctx: DrawContext): void {
    BOATS.forEach((b, i) => {
      const t = this.time * 1.25 + i * 1.9, bob = Math.sin(t) * 1.7, roll = Math.sin(t * 0.8 + 1) * 0.045, name = b.dhow ? "boat.dhow" : "boat.row", k = b.dhow ? 1 : 0.7, side = i % 2 ? -1 : 1;
      place(ctx, b.x, b.y, 0, DEPTH.surf + 1, 0.2);
      ctx.sprite(name, 0, 5, { sx: k * side, sy: -k * 0.62, rot: -roll, tint: 0x8fd0d0 });
      place(ctx, b.x, b.y, 0, DEPTH.surf + 2, 0.75 + Math.sin(t) * 0.2);
      ctx.sprite("sea.wake", 0, 2, { sx: k * (1 + bob * 0.012), sy: k });
      place(ctx, b.x, b.y, 1 + bob, 0);
      ctx.sprite(name, 0, 0, { sx: k * side, sy: k, rot: roll });
    });
  }
}

/** The windmill: tower, turning sails, and their shadow sweeping over the terraces. */
export class Windmill extends Node2D {
  angle = 0.35;
  private readonly mill = BUILDINGS.find((b) => b.kind === "mill")!;
  private static readonly HUB = 87;

  constructor() { super(); this.setPosition(this.mill.x, this.mill.y); this.z = this.mill.z; }
  override update(dt: number): void { this.angle += dt * (0.32 + wind.at(this.x, this.y) * 0.35); }

  override render(ctx: DrawContext): void {
    const alpha = this.alpha;
    ctx.sprite("mill.tower");
    this.shadow(ctx);
    // The sails face the lower left, so they are narrowed and leaned a little.
    ctx.setTransform3([0.86, 0.1, 0, 1, this.x, this.y] as Six, this.z + Windmill.HUB, alpha, 12);
    for (let i = 0; i < 4; i++) ctx.sprite("mill.sail", -8, 5, { rot: this.angle + (i * Math.PI) / 2 });
    ctx.sprite("mill.hub", -8, 5);
  }

  /** The sails' shadow: soft dabs along each sail, dropped along the sun onto whatever ground is there. */
  private shadow(ctx: DrawContext): void {
    const { x, y } = this, hub = this.z + Windmill.HUB;
    for (let i = 0; i < 4; i++) for (let k = 0; k < 6; k++) {
      const a = this.angle + (i * Math.PI) / 2, along = 16 + k * 9.4, across = 4 + k * 0.7;
      // Cast as if the sails faced the sun squarely (edge-on they would hardly show), and kept short.
      const wide = (Math.sin(a) * along + Math.cos(a) * across) * 0.9, height = hub + Math.cos(a) * along - Math.sin(a) * across;
      let gx = x, gy = y, g = this.z;
      // Lower ground catches the shadow further out: two rounds settle on the right height.
      for (let pass = 0; pass < 2; pass++) {
        const reach = (height - g) * SUN.reach * 0.6;
        gx = x - SUN.y * wide + SUN.x * reach; gy = y + SUN.x * wide + SUN.y * reach; g = groundAt(gx, gy);
      }
      place(ctx, gx, gy, g, floorBias(gx, gy, g), 0.5);
      ctx.sprite("contact", 0, 0, { sx: 0.62, sy: 0.62 });
    }
  }
}

const cell = (c: number, r: number): Spot => ({ x: c * CELL, y: r * CELL, z: groundAt(c * CELL, r * CELL) });
const RUN = { ...cell(15.15, 8.9), radius: 43 };

/** The miller by the mill, a fisher on the cove and a child running rings round the plaza. */
export class Islanders extends Node2D {
  walker: { x: number; y: number; z: number } | null = null;
  readonly people = [
    { puppet: new Puppet("miller"), at: cell(13.7, 9.9), face: 1.2, says: "Fine wind for milling!" },
    { puppet: new Puppet("fisher"), at: cell(15.4, 20.3), face: 0.5, says: "The fish are lively today!" },
    { puppet: new Puppet("child"), at: cell(15.15, 8.9), face: 0, says: "Race you round the sun!" },
  ];
  /** Whoever is close enough to greet the hero. */
  greeting: { x: number; y: number; z: number; text: string } | null = null;
  private lap = 0;

  constructor() {
    super();
    for (const p of this.people) { const s = p.puppet.who === "child" ? 0.76 : 1; p.puppet.scaleX = p.puppet.scaleY = s; p.puppet.z = p.at.z; p.puppet.setPosition(p.at.x, p.at.y); this.add(p.puppet); }
  }

  override update(dt: number): void {
    this.greeting = null;
    let closest = 44;
    const w = this.walker;
    for (const p of this.people) {
      const u = p.puppet, d = w ? Math.hypot(u.x - w.x, u.y - w.y) : 999, near = d < 44 && Math.abs((w?.z ?? 0) - u.z) < 20;
      u.waving = near;
      if (near && w) {
        // Turn to the hero: the way there on screen.
        const dx = w.x - u.x, dy = w.y - u.y;
        u.face = Math.atan2((dx + dy) / 2, dx - dy);
        if (d < closest) { closest = d; this.greeting = { x: u.x, y: u.y, z: u.z + 74 * u.scaleY, text: p.says }; }
      } else u.face = p.face;
      u.pace = 0;
      if (u.who === "child" && !near) {
        this.lap += dt * 1.15;
        u.setPosition(RUN.x + Math.cos(this.lap) * RUN.radius, RUN.y + Math.sin(this.lap) * RUN.radius);
        const vx = -Math.sin(this.lap), vy = Math.cos(this.lap);
        u.face = Math.atan2((vx + vy) / 2, vx - vy);
        u.pace = 0.9;
        u.stride += dt * 11;
      }
      const lit = sunlight(u.x, u.y, u.z + 4);
      u.tint = lit > 0.5 ? 0xffffff : 0xc4cbe8;
    }
  }

  override render(ctx: DrawContext): void {
    for (const { puppet: u } of this.people) castShadow(ctx, u.x, u.y, u.z, u.z, u.scaleY);
    // Children start from the pen's position, so put it back.
    place(ctx, 0, 0, 0);
  }
}

/** The shadow of someone standing or jumping at height `z` over ground at `floor`. */
export function castShadow(ctx: DrawContext, x: number, y: number, z: number, floor: number, size = 1, bias = Math.min(1, floorBias(x, y, floor))): void {
  const up = Math.max(0, z - floor), lit = sunlight(x, y, floor + 2);
  place(ctx, x, y, floor, bias, 0.75 - Math.min(0.35, up / 90));
  ctx.sprite("contact", 0, 0, { sx: size * Math.max(0.36, 0.62 - up / 130), sy: size * Math.max(0.34, 0.56 - up / 130) });
  if (lit < 0.1) return;
  // The long shadow slides away along the sun as the feet leave the ground.
  const gx = x + SUN.x * up * SUN.reach, gy = y + SUN.y * up * SUN.reach, gz = groundAt(gx, gy);
  if (gz > floor) return;
  place(ctx, gx, gy, gz, up > 1 ? floorBias(gx, gy, gz, 6) : bias, lit * 0.62);
  ctx.sprite("cast", 0, 0, { sx: size, sy: size });
}

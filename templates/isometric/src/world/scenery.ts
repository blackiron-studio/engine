// The living island, shared by the title and the game: ground, sea, plants, village, animals,
// weather and light. `build` adds it all to a scene's world; the scene then calls `update`.

import { Rng } from "@blackiron-studio/engine/core";
import { type DrawContext, LightLayer, Node2D, type Scene, Sprite, SpritePool } from "@blackiron-studio/engine/scene";
import { BUILDINGS, BUNTING, CELL, COLS, LAMPS, PLANTS, ROWS, TILE, WATER, groundAt, kindAt } from "../island.ts";
import { Daylight, mulTint } from "./daylight.ts";
import { DEPTH, IslandMap } from "./ground.ts";
import { Boats, Butterflies, Fish, Flock, Gulls, Islanders, Smoke, Windmill, place } from "./life.ts";
import { Meadow, Tree, wind } from "./plants.ts";
import { Sea, Surf, viewOf } from "./sea.ts";

/** Something tall that fades when it hides the hero: half its width and its height on screen. */
export interface Tall { node: Node2D; half: number; height: number }

export class Scenery {
  readonly day = new Daylight();
  readonly map = new IslandMap();
  readonly trees: Tree[] = [];
  readonly tall: Tall[] = [];
  readonly meadow: Meadow;
  readonly flock = new Flock();
  readonly islanders = new Islanders();
  private readonly glints: SpritePool;
  private readonly phases: number[] = [];
  private time = 0;

  constructor(private readonly scene: Scene) {
    const world = scene.world;
    scene.camera.projection = { kind: "isometric", tile: { w: TILE.w, h: TILE.h } };
    world.add(new Sea(this.day));
    world.add(this.map);
    world.add(new Surf());
    world.add(new Fish());
    world.add(new Boats());

    this.meadow = world.add(new Meadow(PLANTS.filter((p) => !p.name.startsWith("tree"))));
    for (const p of PLANTS) if (p.name.startsWith("tree")) this.trees.push(world.add(new Tree(p)));
    for (const b of BUILDINGS) {
      if (b.kind === "mill") { this.tall.push({ node: world.add(new Windmill()), half: 44, height: 135 }); continue; }
      const s = world.add(new Sprite(b.kind, b.x, b.y));
      s.z = b.z;
      if (b.kind.startsWith("cottage")) this.tall.push({ node: s, half: 40, height: 56 });
      else if (b.kind === "stall") this.tall.push({ node: s, half: 26, height: 40 });
    }
    for (const l of LAMPS) world.add(new Sprite("lamp", l.x, l.y)).z = l.z;
    for (const b of BUNTING) { const s = world.add(new Sprite("bunting", b.x, b.y)); s.z = b.z; s.depthBias = 6; }
    world.add(this.flock);
    world.add(this.islanders);
    world.add(new Smoke());
    world.add(new Butterflies());
    world.add(new Gulls());

    // Glints wink on open water.
    this.glints = world.add(new SpritePool({ capacity: 70, sprite: "glint", additive: true, smooth: true }));
    const rng = new Rng(0x611e);
    for (let tries = 0; tries < 700 && this.phases.length < 70; tries++) {
      const c = rng.int(-2, COLS + 1), r = rng.int(-2, ROWS + 1);
      if (kindAt(c, r) !== WATER) continue;
      this.glints.spawn({ x: (c + rng.next()) * CELL, y: (r + rng.next()) * CELL, z: 0, alpha: 0, depthBias: DEPTH.surf + 3 });
      this.phases.push(rng.range(0, 600));
    }
    // Pollen and a few loose leaves ride the wind.
    const area = { x: 0, y: 0, w: COLS * CELL, h: ROWS * CELL };
    const pollen = world.add(new SpritePool({ capacity: 60, sprite: "spark", additive: true, smooth: true, bounds: area, boundsMode: "wrap" }));
    const leaves = world.add(new SpritePool({ capacity: 22, sprite: "leaf", smooth: true, bounds: area, boundsMode: "wrap" }));
    const air = new Rng(0xb2ee);
    for (let i = 0; i < 60; i++) pollen.spawn({ x: air.range(0, area.w), y: air.range(0, area.h), z: air.range(20, 90), vx: air.range(5, 10), vy: -5, scale: air.range(0.4, 0.8), alpha: 0.5, depthBias: 30 });
    for (let i = 0; i < 22; i++) leaves.spawn({ x: air.range(0, area.w), y: air.range(0, area.h), z: air.range(24, 80), vx: air.range(16, 30), vy: -air.range(8, 18), vrot: air.range(1, 4), scale: air.range(0.7, 1), depthBias: 30 });

    world.add(new Sunbeams(this.day));
    world.add(new Lamplight(this.day));
    // The light pass closes the world pass, so it must be drawn after everything a scene adds.
    world.add(new Skylight(this.day)).zIndex = 1000;
    this.day.set(0);
    this.day.grade(scene);
  }

  /** Who the grass parts for, the sheep shy from and the islanders wave to. */
  follow(walker: { x: number; y: number; z: number } | null): void {
    this.meadow.walker = this.flock.walker = this.islanders.walker = walker;
  }

  update(dt: number): void {
    this.time += dt;
    wind.time += dt;
    wind.strength = this.scene.app.accessibility.reducedMotion ? 0.25 : 1;
    for (let i = 0; i < this.phases.length; i++) {
      const s = Math.sin(this.time * 1.2 + this.phases[i]), a = s > 0.8 ? (s - 0.8) / 0.2 : 0;
      this.glints.set(i, { alpha: a, sx: 0.4 + a * 0.8, sy: 0.4 + a * 0.8 });
    }
    this.day.grade(this.scene);
  }
}

/** Broad shafts of sun slanting in from the left, brightening and fading as clouds pass. */
class Sunbeams extends Node2D {
  private time = 0;
  constructor(private readonly day: Daylight) { super(); }
  override update(dt: number): void { this.time += dt; }
  override render(ctx: DrawContext): void {
    if (!ctx.projection) return;
    const v = viewOf(ctx), w = v.x1 - v.x0, k = Math.max(0, 1 - this.day.hour * 1.1) * 0.075;
    if (k <= 0.002) return;
    place(ctx, 0, 0, 0, 30000);
    for (let i = 0; i < 4; i++) {
      const glow = 0.5 + 0.5 * Math.sin(this.time * 0.23 + i * 1.9);
      ctx.sprite("beam", v.x0 + w * (0.02 + i * 0.2) + Math.sin(this.time * 0.05 + i) * 30, v.y0 - 60, { sx: (w * 0.72) / 260, sy: 1.1 + (i % 3) * 0.7, rot: 0.93, alpha: k * glow, tint: 0xffe2a0, additive: true });
    }
  }
}

/** The windows and lamps themselves, glowing in the world so that bloom catches them. */
class Lamplight extends Node2D {
  private time = 0;
  constructor(private readonly day: Daylight) { super(); }
  override update(dt: number): void { this.time += dt; }
  override render(ctx: DrawContext): void {
    const k = this.day.lamps;
    if (k <= 0.01) return;
    LAMPS.forEach((l, i) => {
      place(ctx, l.x, l.y, l.z + 32, 6, k * (0.9 + Math.sin(this.time * 7 + i * 3) * 0.06));
      ctx.sprite("glow", 0, 0, { sx: 0.55, sy: 0.55, tint: 0xc8662a, additive: true });
      ctx.sprite("glow", 0, 0, { sx: 0.17, sy: 0.19, tint: 0xffdf9c, additive: true });
    });
    for (const [x, y, z, s] of WINDOWS) {
      place(ctx, x, y, z, 26, k);
      ctx.sprite("glow", 0, 0, { sx: s, sy: s * 1.25, tint: 0xe08a38, additive: true });
    }
  }
}

/** Lit windows: ground point, height and size. */
const WINDOWS = BUILDINGS.flatMap((b): [number, number, number, number][] => b.kind === "mill" ? [[b.x - 11, b.y, b.z + 60, 0.22], [b.x + 13, b.y, b.z + 73, 0.2]]
  : b.kind.startsWith("cottage") ? [[b.x - 12.6, b.y + 17, b.z + 11, 0.17], [b.x + 12.6, b.y + 17, b.z + 11, 0.17], [b.x + 21, b.y, b.z + 12, 0.18]] : []);

/** The light layer: the hour's colour over everything, cloud shadows, and pools of lamplight. */
class Skylight extends LightLayer {
  private time = 0;
  private readonly clouds = [[0.1, 0.2, 2.2, 0], [0.98, 0.7, 2.7, 1.7], [0.3, 0.85, 2, 3.1], [0.9, 0.05, 2.4, 4.4]] as const;
  constructor(private readonly day: Daylight) { super(0xffffff); }
  override update(dt: number): void { this.time += dt; this.ambient = this.day.light; }
  override render(ctx: DrawContext): void {
    const span = COLS * CELL * 1.5, tint = mulTint(this.day.light, 0x8c9ccc);
    for (const [u, v, size, turn] of this.clouds) {
      const x = ((u * span + this.time * 13) % span) - span * 0.17, y = ((v * span - this.time * 6.5) % span + span) % span - span * 0.17;
      place(ctx, x, y, 0, -900, 0.62);
      ctx.sprite("cloud", 0, 0, { sx: size, sy: size * 0.8, rot: Math.sin(turn) * 0.3, tint });
    }
    const k = this.day.lamps;
    if (k <= 0.01) return;
    for (const l of LAMPS) {
      place(ctx, l.x, l.y, l.z + 6, 0, k);
      ctx.sprite("glow", 0, 0, { sx: 2.3, sy: 1.35, tint: 0x8c4c18, additive: true });
    }
    for (const [x, y, z] of WINDOWS) {
      place(ctx, x, y + 14, Math.min(z, groundAt(x, y) + 10), 0, k * 0.8);
      ctx.sprite("glow", 0, 0, { sx: 1.1, sy: 0.8, tint: 0x8c4c18, additive: true });
    }
  }
}

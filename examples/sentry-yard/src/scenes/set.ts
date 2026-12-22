// The yard as a stage: ground, water, walls, masts, the land outside, light, fog, rain and
// steam. The play scene and the title both stand on it. Nothing here changes the simulation.
//
// Order, back to front: the land and the water, what the water mirrors, the floor (transparent
// where it is wet), shadows and ripples, everything standing sorted by depth, then the beams.
// The light pass holds the baked pools, the cones, moving lights and, last, the fog of war.

import { TileMapData, angleDelta, type SightGrid } from "@blackiron-studio/engine/core";
import { type DrawContext, IsoTileMap, Light2D, LightLayer, LightPool, Node2D, type Scene, Sprite, SpritePool } from "@blackiron-studio/engine/scene";
import { Rng } from "@blackiron-studio/engine/core";
import { FLOOR_CHUNKS, LAND } from "../art/ground.ts";
import { COLS, LAMP_Z, MASTS, OUTSIDE, POSTS, ROWS, SIZE, WALL_LAMPS, pick, solidWall, tileAt } from "../art/layout.ts";
import { CELL, TILE } from "../units.ts";
import { BARREL, BRICK, BRICK_CRACKED, CRATE, CRATE_SPLIT, GRATE, WALL, levelsOf } from "../yard.ts";
import { ISO_TILES, lookOf } from "./look.ts";

/** Depth of the layers under everything that stands. */
const BACK = -9000, MIRROR = -8000, FLOOR = -7000, SHADE = -6000;
export const ON_FLOOR = -5000;
/** What the lamps do not reach: cool and dim, but never black. */
const AMBIENT = 0x445677;
const HALF_PI = Math.PI / 2;

/** Screen offset of a ground point, before zoom. */
const iso = (x: number, y: number): [number, number] => [x - y, (x + y) / 2];

/** A sprite sampled smoothly: plain sprites default to hard texels. */
export function smooth(world: Node2D, name: string, x: number, y: number): Sprite {
  const s = world.add(new Sprite(name, x, y));
  s.smooth = true;
  return s;
}

/** The floor's chunks and the land under them, at fixed places in the projected world. */
class Ground extends Node2D {
  constructor(private readonly list: readonly { sprite: string; x: number; y: number }[], bias: number) {
    super();
    this.depthBias = bias;
  }
  override render(ctx: DrawContext): void {
    for (const c of this.list) ctx.sprite(c.sprite, c.x, c.y);
  }
}

/** Something flat on the ground: its art lies along +x at `rot`, seen straight on when painted. */
export interface Flat {
  sprite: string;
  x: number;
  y: number;
  z?: number;
  rot?: number;
  sx?: number;
  sy?: number;
  alpha?: number;
  tint?: number;
  additive?: boolean;
  bias?: number;
}
/** Draws flat art through the projection: cast shadows, shock rings, heat on the floor. */
export class Flats extends Node2D {
  readonly list = new Set<Flat>();
  constructor(private readonly bias = SHADE) {
    super();
  }
  put(f: Flat): Flat {
    this.list.add(f);
    return f;
  }
  override render(ctx: DrawContext): void {
    for (const f of this.list) {
      const a = f.alpha ?? 1;
      if (a <= 0.004) continue;
      const c = Math.cos(f.rot ?? 0), s = Math.sin(f.rot ?? 0), kx = f.sx ?? 1, ky = f.sy ?? kx;
      // The ground axes through the projection: +x is (1, 0.5) on screen, +y is (-1, 0.5).
      const m = [(c - s) * kx, ((c + s) / 2) * kx, (-s - c) * ky, ((c - s) / 2) * ky, f.x, f.y] as [number, number, number, number, number, number];
      ctx.setTransform3(m, f.z ?? 0, this.worldAlpha, f.bias ?? this.bias);
      ctx.sprite(f.sprite, 0, 0, { alpha: a, tint: f.tint, additive: f.additive });
    }
    ctx.setTransform3(this.ground, this.worldZ, this.worldAlpha, this.depthBias);
  }
}

/** A mesh in the light pass whose vertices each have a strength, read from the "ramp" strip. */
class Veil extends Node2D {
  protected verts = new Float32Array(0);
  protected count = 0;
  tint = 0xffffff;
  additive = false;
  override render(ctx: DrawContext): void {
    if (this.count) ctx.mesh(this.verts, this.count, { tint: this.tint, additive: this.additive, smooth: true });
  }
}

/** Texture coordinates along the ramp for strengths 0..1. */
class Ramp {
  private u0 = 0;
  private du = 0;
  v = 0;
  constructor(scene: Scene) {
    const r = scene.app.atlas.region("ramp"), w = (r.u1 - r.u0) / 64;
    this.u0 = r.u0 + w * 0.5;
    this.du = w * 63;
    this.v = (r.v0 + r.v1) / 2;
  }
  u(a: number): number {
    return this.u0 + (a < 0 ? 0 : a > 1 ? 1 : a) * this.du;
  }
}

/** Fog of war as one smooth veil over the light: unseen ground sinks to moonlight, not black. */
class Fog extends Veil {
  private readonly at: number[];
  private readonly n: number;
  private level: Float32Array;
  private target: Float32Array;
  private ramp: Ramp | null = null;
  private moving = true;
  /** Darkness of ground seen before, never seen, and past the walls. */
  static readonly SEEN = 0.5;
  static readonly UNSEEN = 0.8;
  static readonly OUTSIDE = 0.16;
  constructor() {
    super();
    this.depthBias = 1e6;
    this.tint = 0x1a2840;
    this.at = [-24 * CELL, -CELL * 1.5];
    for (let i = 0; i <= COLS; i++) this.at.push(i * CELL);
    this.at.push(SIZE + CELL * 1.5, SIZE + 24 * CELL);
    this.n = this.at.length;
    this.level = new Float32Array(this.n * this.n).fill(Fog.OUTSIDE);
    this.target = new Float32Array(this.n * this.n).fill(Fog.OUTSIDE);
    this.verts = new Float32Array((this.n - 1) * (this.n - 1) * 24);
    this.count = (this.n - 1) * (this.n - 1) * 6;
  }
  /** Set the darkness of each cell, row by row; `snap` skips the fade. */
  set(dark: (c: number, r: number) => number, snap: boolean): void {
    const cell = (c: number, r: number): number => {
      if (c < 0 || r < 0 || c >= COLS || r >= ROWS) {
        // A tall wall's top draws over the cell behind it: light that cell with the wall.
        const c1 = c + 1, r1 = r + 1;
        if (c1 >= 0 && r1 >= 0 && c1 < COLS && r1 < ROWS) return Math.min(Fog.OUTSIDE, dark(c1, r1));
        return Fog.OUTSIDE;
      }
      const d = dark(c, r);
      return c + 1 < COLS && r + 1 < ROWS && tileAt(c + 1, r + 1) === WALL ? Math.min(d, dark(c + 1, r + 1)) : d;
    };
    for (let j = 0; j <= ROWS; j++) for (let i = 0; i <= COLS; i++) {
      this.target[(j + 2) * this.n + i + 2] = (cell(i, j) + cell(i - 1, j) + cell(i, j - 1) + cell(i - 1, j - 1)) / 4;
    }
    if (snap) this.level.set(this.target);
    this.moving = true;
  }
  override update(dt: number): void {
    if (!this.moving && this.ramp) return;
    const k = 1 - Math.exp(-dt * 6);
    let left = 0;
    for (let i = 0; i < this.level.length; i++) {
      const d = this.target[i] - this.level[i];
      this.level[i] += d * k;
      left = Math.max(left, Math.abs(d));
    }
    this.moving = left > 0.004;
    this.build();
  }
  private build(): void {
    if (!this.scene) return;
    const ramp = (this.ramp ??= new Ramp(this.scene)), { n, at, level, verts } = this;
    let o = 0;
    const put = (i: number, j: number) => {
      verts[o++] = at[i] - at[j];
      verts[o++] = (at[i] + at[j]) / 2;
      verts[o++] = ramp.u(level[j * n + i]);
      verts[o++] = ramp.v;
    };
    for (let j = 0; j < n - 1; j++) for (let i = 0; i < n - 1; i++) {
      put(i, j); put(i + 1, j); put(i + 1, j + 1);
      put(i, j); put(i + 1, j + 1); put(i, j + 1);
    }
  }
}

/** A fan of light on the ground from an eye, cut by whatever stands in its way. */
export class Cone extends Veil {
  private readonly rays: number;
  private readonly steps: number;
  private readonly value: Float32Array;
  private ramp: Ramp | null = null;
  strength = 0.5;
  /** Extra light along the cone's two edges, so its limits read. */
  rim = 0;
  constructor(private readonly grid: SightGrid, rays = 26, steps = 16) {
    super();
    this.additive = true;
    this.rays = rays;
    this.steps = steps;
    this.value = new Float32Array((rays + 1) * (steps + 1));
    this.verts = new Float32Array(rays * steps * 24);
  }
  /** Draw the fan as flat colour in the world; see `ConeStain`. */
  stain(ctx: DrawContext): void {
    if (!this.count) return;
    ctx.setTransform3([1, 0, 0, 1, this.x, this.y], 0, 1, ON_FLOOR - 150);
    ctx.mesh(this.verts, this.count, { tint: this.tint, alpha: 0.44, smooth: true });
  }

  /** Aim it from (x, y) with the eye at height `eye`, lighting things `target` above the ground. */
  aim(x: number, y: number, facing: number, fov: number, range: number, eye: number, target: number): void {
    if (!this.scene) return;
    const ramp = (this.ramp ??= new Ramp(this.scene)), { rays, steps, value, verts, grid } = this;
    this.setPosition(x, y);
    const walk = 4, per = range / steps;
    for (let i = 0; i <= rays; i++) {
      const a = facing + (i / rays - 0.5) * fov, cx = Math.cos(a), cy = Math.sin(a), off = Math.abs(i / rays - 0.5) * 2;
      const across = (1 - off ** 3) * 0.75 + (off > 0.9 ? this.rim : 0);
      let horizon = -1e9, next = 12;
      for (let j = 0; j <= steps; j++) {
        const d = j * per;
        for (; next < d; next += walk) {
          const c = Math.floor((x + cx * next) / CELL), r = Math.floor((y + cy * next) / CELL);
          const h = c < 0 || r < 0 || c >= COLS || r >= ROWS || grid.opaque(c, r) ? 60 : (grid.height?.(c, r) ?? 0);
          if (h > 0) horizon = Math.max(horizon, (h - eye) / next);
        }
        const seen = d < 12 || (target - eye) / d >= horizon - 1e-4;
        value[i * (steps + 1) + j] = seen ? across * this.strength * (1 - j / steps) ** 0.8 * (j ? 1 : 0.4) : 0;
      }
    }
    let o = 0;
    const put = (i: number, j: number) => {
      const a = facing + (i / rays - 0.5) * fov, d = j * per, px = Math.cos(a) * d, py = Math.sin(a) * d;
      verts[o++] = px - py;
      verts[o++] = (px + py) / 2;
      verts[o++] = ramp.u(value[i * (steps + 1) + j]);
      verts[o++] = ramp.v;
    };
    for (let i = 0; i < rays; i++) for (let j = 0; j < steps; j++) {
      const s = steps + 1, q = i * s + j;
      if (value[q] + value[q + 1] + value[q + s] + value[q + s + 1] <= 0) continue;
      put(i, j); put(i, j + 1); put(i + 1, j + 1);
      put(i, j); put(i + 1, j + 1); put(i + 1, j);
    }
    this.count = o / 4;
  }
}

/**
 * The same fan as paint on the floor, under everything that stands. Light alone cannot show a
 * cone where a floodlight already fills the light target; colour on the ground always reads.
 */
export class ConeStain extends Node2D {
  constructor(private readonly cone: Cone) {
    super();
    this.depthBias = ON_FLOOR - 150;
  }
  override render(ctx: DrawContext): void {
    if (this.cone.visible) this.cone.stain(ctx);
  }
}

/** Shafts of light in the rain from the masts that face the viewer, breathing slowly. */
class Beams extends Node2D {
  private t = 0;
  constructor(private readonly still: boolean) {
    super();
    this.depthBias = 4000;
  }
  override update(dt: number): void {
    if (!this.still) this.t += dt;
  }
  override render(ctx: DrawContext): void {
    MASTS.forEach((m, i) => {
      const [x0, y0] = iso(m.x, m.y), [x1, y1] = iso(m.tx, m.ty), y = y0 - LAMP_Z - m.foot - 4, len = Math.hypot(x1 - x0, y1 - y);
      const flick = 1 + Math.sin(this.t * 0.7 + i * 2) * 0.08, near = m.face < 2;
      ctx.sprite("beam", x0, y, { rot: Math.atan2(y1 - y, x1 - x0), sx: (len * 1.12) / 300, sy: near ? 1.35 : 1.1, alpha: (near ? 0.75 : 0.26) * flick, tint: m.color, additive: true });
      if (near) {
        ctx.sprite("flare", x0, y, { sx: 1.25, sy: 1.25, alpha: 0.85 * flick, tint: m.color, additive: true, emissive: true });
        ctx.sprite("glow", x0, y, { sx: 3.4, sy: 2.6, alpha: 0.22 * flick, tint: m.color, additive: true, emissive: true });
      }
    });
  }
}

export class YardSet {
  readonly map: IsoTileMap;
  readonly mirror: Node2D;
  readonly shade: Flats;
  readonly heat: Flats;
  readonly layer: LightLayer;
  readonly pool: LightPool;
  readonly steam: SpritePool;
  readonly ripples: SpritePool;
  readonly rain: SpritePool;
  readonly barrels = new Map<number, Node2D[]>();
  private readonly fog = new Fog();
  private readonly casts = new Map<number, Flat>();
  private readonly mirrors = new Map<number, Sprite>();
  private readonly rng = new Rng("yard-weather");
  private readonly calm: boolean;
  private steamIn = 0;
  private wetIn = 0;
  private dropIn = 0;

  constructor(private readonly scene: Scene, private readonly tiles: TileMapData, calm: boolean) {
    this.calm = calm;
    const w = scene.world;
    scene.camera.projection = { kind: "isometric", tile: { w: TILE.w, h: TILE.h } };
    w.add(new Ground([{ sprite: "sky.under", x: 0, y: 0 }], BACK));
    this.mirror = w.add(new Node2D());
    this.mirror.depthBias = MIRROR;
    // The land covers any reflection that falls outside the walls.
    w.add(new Ground([{ sprite: "land", x: LAND.x, y: LAND.y }, ...FLOOR_CHUNKS], FLOOR));
    this.shade = w.add(new Flats());

    const look = new TileMapData(COLS, ROWS);
    for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) look.set(c, r, lookOf(tiles.get(c, r), c, r));
    this.map = w.add(new IsoTileMap({ data: look, elevation: (c, r) => levelsOf(tiles.get(c, r)), tile: TILE, tiles: ISO_TILES }));
    this.heat = w.add(new Flats(ON_FLOOR));

    for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
      const t = tiles.get(c, r), key = r * COLS + c;
      if (levelsOf(t) > 0) this.reflectBlock(c, r, t);
      if (t === BRICK || t === BRICK_CRACKED || t === CRATE || t === CRATE_SPLIT) this.casts.set(key, this.shade.put(this.castOf(c, r, levelsOf(t))));
      if (t === BARREL) this.addBarrel(c, r);
    }
    this.dressWalls();
    for (const p of OUTSIDE) {
      const s = smooth(w, p.sprite, p.x, p.y);
      s.scaleX = (p.scale ?? 1) * (p.flip ? -1 : 1);
      s.scaleY = p.scale ?? 1;
    }
    for (const p of POSTS) {
      const g = smooth(w, "glow", p.x + 6, p.y + 6);
      g.z = 76;
      g.scaleX = g.scaleY = 0.9;
      g.alpha = 0.8;
      g.tint = 0xffc070;
      g.additive = g.emissive = true;
    }
    MASTS.forEach((m) => {
      const s = smooth(w, `mast.${m.face}`, m.x, m.y), foot = m.foot;
      s.z = foot;
      s.depthBias = 6;
      // The lamps in the water: the mast upside down and a long smear of light.
      const u = smooth(this.mirror, `mast.${m.face}`, m.x, m.y);
      u.scaleY = -1;
      u.z = -foot;
      for (const [sx, sy, a] of [[0.7, 3.4, 0.9], [2.2, 4.6, 0.35]]) {
        const g = smooth(this.mirror, "glow", m.x, m.y);
        g.z = -(foot + LAMP_Z);
        g.scaleX = sx;
        g.scaleY = sy;
        g.alpha = a * (m.face < 2 ? 1 : 0.45);
        g.tint = m.color;
        g.additive = true;
      }
    });

    this.ripples = w.add(new SpritePool({ capacity: 160, smooth: true, animations: { ripple: Array.from({ length: 6 }, (_, i) => `ripple.${i}`) } }));
    this.steam = w.add(new SpritePool({ capacity: 40, sprite: "steam", smooth: true, gravityZ: 4 }));
    this.rain = w.add(new SpritePool({ capacity: 260, sprite: "rain", smooth: true, align: "velocity" }));
    w.add(new Beams(calm));

    this.layer = w.add(new LightLayer(AMBIENT));
    const baked = this.layer.add(new LightMap());
    baked.depthBias = -9000;
    for (const m of MASTS) if (m.face < 2) this.layer.add(new Light2D({ radius: 120, color: m.color, intensity: 0.5, falloff: 1.4, height: 1 }, m.x, m.y)).z = LAMP_Z + m.foot;
    this.pool = this.layer.add(new LightPool({ capacity: 28 }));
    this.layer.add(this.fog);
  }

  /** Which way shadows fall on a cell: away from the mast that lights it most. */
  shadowAt(x: number, y: number): { rot: number; strength: number } {
    let best = 0, rot = -Math.PI / 4;
    for (const m of MASTS) {
      const k = m.power * Math.max(0, 1 - Math.hypot(x - m.tx, y - m.ty) / (m.reach * 1.1));
      if (k > best) { best = k; rot = Math.atan2(y - m.y, x - m.x); }
    }
    return { rot, strength: Math.min(1, 0.45 + best) };
  }

  private castOf(c: number, r: number, levels: number): Flat {
    const x = (c + 0.5) * CELL, y = (r + 0.5) * CELL, s = this.shadowAt(x, y);
    return { sprite: levels > 1 ? "cast.2" : "cast.1", x, y, rot: s.rot, alpha: s.strength };
  }

  private reflectBlock(c: number, r: number, t: number): void {
    // Only faces with open ground in front can be seen in the water, and none past the yard.
    if (c === COLS - 1 || r === ROWS - 1) return;
    if (solidWall(c + 1, r) && solidWall(c, r + 1)) return;
    const s = smooth(this.mirror, t === WALL ? "under.wall" : t === BRICK || t === BRICK_CRACKED ? "under.brick" : "under.crate", (c + 0.5) * CELL, (r + 0.5) * CELL);
    s.tint = 0xb8c4d4;
    this.mirrors.set(r * COLS + c, s);
  }

  /** Razor wire along the far walls and small lights by the lamps on them. */
  private dressWalls(): void {
    const w = this.scene.world;
    const masts = new Set(MASTS.map((m) => `${Math.floor(m.x / CELL)},${Math.floor(m.y / CELL)}`));
    const wire = (k: "x" | "y", c: number, r: number, dx: number, dy: number) => {
      if (masts.has(`${c},${r}`)) return;
      const s = smooth(w, `wire.${k}`, (c + 0.5) * CELL + dx, (r + 0.5) * CELL + dy);
      s.z = 32;
      s.depthBias = -dx - dy + 1;
    };
    for (let i = 1; i < COLS; i++) wire("y", i, 0, 0, -11);
    for (let i = 1; i < ROWS; i++) wire("x", 0, i, -11, 0);
    for (const l of WALL_LAMPS) {
      const g = smooth(w, "glow", (l.c + 0.5) * CELL + (l.side === "x" ? 18 : 0), (l.r + 0.5) * CELL + (l.side === "y" ? 18 : 0));
      g.z = 22;
      g.scaleX = g.scaleY = 0.75;
      g.alpha = 0.7;
      g.tint = 0xffc070;
      g.additive = g.emissive = true;
    }
  }

  private addBarrel(c: number, r: number): void {
    const x = (c + 0.5) * CELL, y = (r + 0.5) * CELL, w = this.scene.world, name = `barrel.${pick(c, r, 2, 4)}`;
    const body = smooth(w, name, x, y);
    const contact = smooth(w, "contact", x, y);
    contact.depthBias = ON_FLOOR;
    contact.scaleX = contact.scaleY = 0.8;
    const under = smooth(this.mirror, name, x, y);
    under.scaleY = -1;
    const s = this.shadowAt(x, y), cast = this.shade.put({ sprite: "cast.body", x, y, rot: s.rot, sx: 0.72, sy: 1.25, alpha: s.strength });
    const key = r * COLS + c;
    this.casts.set(key, cast);
    this.barrels.set(key, [body, contact, under]);
  }

  /** A tile changed: swap its picture and drop the shadow and reflection it had. */
  setTile(c: number, r: number, from: number, to: number): void {
    const key = r * COLS + c;
    this.map.set(c, r, lookOf(to, c, r));
    this.map.setElevation(c, r, levelsOf(to));
    if (from === BARREL) {
      for (const n of this.barrels.get(key) ?? []) n.destroy();
      this.barrels.delete(key);
    }
    if (levelsOf(to) < levelsOf(from) || from === BARREL) {
      const cast = this.casts.get(key);
      if (cast) this.shade.list.delete(cast);
      this.casts.delete(key);
      this.mirrors.get(key)?.destroy();
      this.mirrors.delete(key);
    }
  }

  /** Darkness per cell; see `Fog`. */
  setFog(seen: (c: number, r: number) => 0 | 1 | 2, snap = false): void {
    this.fog.set((c, r) => { const s = seen(c, r); return s === 2 ? 0 : s === 1 ? Fog.SEEN : Fog.UNSEEN; }, snap);
  }

  /** Rain, ripples and steam around what the camera looks at. */
  weather(dt: number): void {
    const { rng } = this, cam = this.scene.camera, w = this.scene.width / cam.zoom + 160, h = this.scene.height / cam.zoom + 160;
    const [ox, oy] = iso(cam.x, cam.y);
    const spot = (): [number, number] => { const sx = ox + (rng.next() - 0.5) * w, sy = oy + (rng.next() - 0.5) * h; return [sy + sx / 2, sy - sx / 2]; };
    this.wetIn += dt * (this.calm ? 90 : 760);
    for (; this.wetIn >= 1; this.wetIn--) {
      const [x, y] = spot(), far = rng.next();
      this.rain.spawn({ x: x - 22, y: y + 14, z: 230, vx: 90, vy: -60, vz: -960, life: 0.235, scale: 0.75 + far * 0.7, alpha: 0.2 + far * 0.36, depthBias: 500 });
    }
    this.dropIn += dt * (this.calm ? 25 : 150);
    for (; this.dropIn >= 1; this.dropIn--) {
      const [x, y] = spot();
      if (x < CELL || y < CELL || x > SIZE - CELL || y > SIZE - CELL || levelsOf(this.tiles.get(Math.floor(x / CELL), Math.floor(y / CELL))) > 0) continue;
      this.ripples.spawn({ animation: "ripple", fps: 15, x, y, life: 0.4, scale: 0.55 + rng.next() * 0.6, alpha: 0.75, depthBias: ON_FLOOR });
    }
    this.steamIn -= dt;
    if (this.steamIn <= 0 && !this.calm) {
      this.steamIn = 0.16;
      const g = GRATES[Math.floor(rng.next() * GRATES.length)];
      this.steam.spawn({ x: g[0] + (rng.next() - 0.5) * 20, y: g[1] + (rng.next() - 0.5) * 20, z: 6, vx: 7 + rng.next() * 6, vy: -5, vz: 14 + rng.next() * 8, life: 2.4 + rng.next(), rot: rng.next() * 6, vrot: (rng.next() - 0.5) * 0.5, scale: 0.5 + rng.next() * 0.5, alpha: 0.3 });
    }
  }
}
const GRATES: [number, number][] = [];
for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) if (tileAt(c, r) === GRATE) GRATES.push([(c + 0.5) * CELL, (r + 0.5) * CELL]);

/** The baked pools of the floodlights, added into the light pass in one draw. */
class LightMap extends Node2D {
  override render(ctx: DrawContext): void {
    ctx.sprite("lightmap", LAND.x, LAND.y, { additive: true, smooth: true, alpha: 0.82 });
  }
}

/** Legs that walk the way the body moves while the torso aims elsewhere: backwards past a right angle. */
export function stride(move: number, aim: number): { angle: number; back: boolean } {
  const back = Math.abs(angleDelta(move, aim)) > HALF_PI + 0.25;
  return { angle: back ? move + Math.PI : move, back };
}

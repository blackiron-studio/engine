// The Hollow itself: ground, water, paths, wood, the shrine and the six places around it, and the
// light over all of it. Shared by the title, play and the end of a run, so they are one world.
// The rules' obstacles and lamps drive what stands where; `update` follows how awake the wood is.

import { Rng, damp } from "@blackiron-studio/engine/core";
import { CloudShadows, Light2D, LightLayer, Node2D, Sprite } from "@blackiron-studio/engine/scene";
import { GROUND_GRID, GROUND_TILE, TREE_BOX } from "../look.ts";
import { FLOWER_ID, type GameState } from "../game.ts";
import { BRIDGES, CHAPEL, CLEARING, LAMPS, MARSH, MILL, OAK, PATHS, PLACES, POOLS, RING, RING_CAPS, SHRINE, STREAM, WORLD, WORLD_H, WORLD_W, pathDistance, placeAt, streamDistance, waterAt } from "../places.ts";
import { Air, Casts, Critter, Fireflies, Ground, HOMES, MORNING, Mist, Moths, Near, Owl, Shafts, type Thing, Waters, Woods } from "../scenery.ts";

/** Flowers that open in each place as it wakes, and where an ember was found. */
export const BLOOM = [0xa8b8ff, 0xf4f8ff, 0xffd070, 0xffa860, 0xd49cff, 0xe0ff80] as const;

const mixColor = (a: number, b: number, t: number): number => [16, 8, 0].reduce((c, s) => c | (Math.round(((a >> s) & 255) * (1 - t) + ((b >> s) & 255) * t) << s), 0);

export class Hollow {
  readonly air = new Air();
  /** Under everything upright: shadows, washes of light, warnings on the ground. */
  readonly shadows = new Node2D();
  readonly woods = new Woods(this.air);
  readonly waters = new Waters(this.air);
  readonly casts: Casts;
  readonly lights: LightLayer;
  private readonly ground = new Ground(this.air);
  private readonly posts: { light: Light2D; lit: Thing; pool: Thing; on: number }[] = [];
  private readonly glows: { light: Light2D; place: number; dim: number; full: number }[] = [];
  /** 0 at night, 1 when morning comes to a wood that is all awake. */
  morning = 0;
  private readonly rng: Rng;
  /** Stone, wood and soft shadows lying on the ground, over the water. */
  private readonly over = new Ground(this.air);

  constructor(parent: Node2D, readonly state: GameState, private readonly night = 0x54708f, private readonly awake = 0x93a4b4) {
    this.rng = new Rng(`${state.seed}:scenery`);
    this.lights = new LightLayer(night);
    this.casts = new Casts(state.obstacles);
    for (const w of state.woken) this.air.wake[w] = 1;
    for (let r = 0; r * GROUND_TILE < WORLD_H; r++)
      for (let c = 0; c * GROUND_TILE < WORLD_W; c++) this.ground.lay(`wh.ground.${(r % GROUND_GRID) * GROUND_GRID + (c % GROUND_GRID)}`, c * GROUND_TILE, r * GROUND_TILE);
    parent.add(this.ground);
    this.layGround();
    parent.add(this.waters);
    this.layStones();
    parent.add(this.shadows);
    this.shadows.add(this.casts);
    parent.add(new CloudShadows({ area: { x: 0, y: 0, w: WORLD_W, h: WORLD_H }, count: 6, alpha: 0.12, scale: [7, 12], speed: [8, 16] }));
    parent.add(this.woods);
    this.growWood();
    this.growPlaces();
    this.raiseShrine();
    this.lightLamps();
    for (const [kind, x, y] of HOMES) this.woods.add(new Critter(kind, x, y, this.air, (a, b) => this.waters.ring(a, b), this.rng));
    for (let i = 0; i < 15; i++) this.woods.add(new Mist(this.air, this.rng.range(0, WORLD_W), this.rng.range(150, WORLD_H), this.rng.range(0.9, 1.5), this.rng.range(5, 13), i % 2));
    for (const [x, y] of [[470, 1420], [760, 1500], [1664, 1660], [2440, 330]]) this.woods.add(new Mist(this.air, x, y, 1.3, 6, 0));
    parent.add(new Moths(this.air, this.casts.from));
    parent.add(new Fireflies(this.air));
    const shafts = [
      { x: 1590, y: 330, w: 1.3, a: 1, wake: CLEARING }, { x: 1740, y: 390, w: 0.9, a: 0.8, wake: CLEARING }, { x: 1860, y: 300, w: 0.7, a: 0.6, wake: CLEARING },
      { x: 570, y: 590, w: 1.1, a: 0.55, wake: CHAPEL }, { x: 760, y: 600, w: 0.7, a: 0.5, wake: CHAPEL }, { x: 2660, y: 1600, w: 1.1, a: 0.5, wake: OAK, tint: 0xffdca0 },
      { x: 1420, y: 960, w: 1, a: 0.35 }, { x: 1960, y: 900, w: 1.1, a: 0.35 }, { x: 1130, y: 1000, w: 0.9, a: 0.6 }, { x: 2160, y: 700, w: 1, a: 0.6 }, { x: 1990, y: 1330, w: 0.9, a: 0.6 }, { x: 1230, y: 1500, w: 1.1, a: 0.6 }, { x: 440, y: 1080, w: 1, a: 0.6 }, { x: 3010, y: 1000, w: 1, a: 0.6 }, { x: 1030, y: 330, w: 0.9, a: 0.6 },
    ];
    parent.add(new Shafts(this.air, shafts, 0.17));
    const near: { x: number; y: number; k: number; rot: number }[] = [];
    for (let i = 0; i < 90 && near.length < 24; i++) {
      const x = this.rng.range(0, WORLD_W), y = this.rng.range(0, WORLD_H);
      if (pathDistance(x, y) > 150 && placeAt(x, y) < 0 && Math.hypot(x - SHRINE.x, (y - SHRINE.y) * 1.4) > 560 && !near.some((n) => Math.hypot(n.x - x, n.y - y) < 330)) near.push({ x, y, k: this.rng.range(0.8, 1.25), rot: this.rng.range(-0.5, 0.5) });
    }
    parent.add(new Near(this.air, near));
    parent.add(this.lights);
    this.lights.add(new Shafts(this.air, shafts, 0.3));
  }

  /** Follow the rules' state: places wake over a couple of seconds, lamps catch one by one. */
  update(dt: number): void {
    const { air, state } = this;
    air.t += dt;
    for (let i = 0; i < PLACES.length; i++) if (state.woken.includes(i)) air.wake[i] = Math.min(1, air.wake[i] + dt / 2.4);
    this.lights.ambient = mixColor(mixColor(this.night, this.awake, air.total), 0xffeed8, this.morning);
    air.wake[MORNING] = this.morning;
    for (const g of this.glows) g.light.intensity = g.dim + (g.full - g.dim) * air.wake[g.place];
    this.posts.forEach((p, i) => {
      p.on = damp(p.on, state.lamps[i] ? 1 : 0, 3, dt);
      p.lit.alpha = p.on;
      p.pool.alpha = p.on * 0.2;
      p.light.intensity = p.on * 0.95;
      p.light.visible = p.on > 0.01;
      if (p.light.visible) this.waters.mirrored.push([LAMPS[i][0] + 17, LAMPS[i][1], 62, 0xffb868, p.on]);
    });
    this.waters.mirrored.push([PLACES[MILL].x - 86, PLACES[MILL].y - 80, 100, 0xffb050, air.wake[MILL]]);
    for (const s of [-1, 1]) for (let i = 0; i < 3; i++) this.waters.mirrored.push([SHRINE.x + s * (352 - i * 62), SHRINE.y - 42, 62, 0xffb868, 0.9]);
  }

  /** Flowers that stay where an ember was found. */
  bloom(x: number, y: number): void {
    const near = PLACES.reduce((b, p, i) => (Math.hypot(p.x - x, p.y - y) < Math.hypot(PLACES[b].x - x, PLACES[b].y - y) ? i : b), 0);
    this.ground.lay("wash.0", x, y, { sx: 0.6, sy: 0.5, tint: 0x6fae70, alpha: 0.4, born: this.air.t });
    for (let i = 0; i < 9; i++) {
      const a = i * 2.4, d = 10 + i * 6;
      this.woods.plant(`star.${i % 3}`, x + Math.cos(a) * d, y + 8 + Math.sin(a) * d * 0.6, { scale: 0.95, tint: BLOOM[near], born: this.air.t + i * 0.05, sway: 0.05, emissive: i % 3 === 0 });
    }
  }

  private layGround(): void {
    const { ground: g, rng } = this;
    // Broad washes of colour: deep hollows under the wood, paler moss along the ways, and each place's own earth.
    for (let i = 0; i < 90; i++) {
      const x = rng.range(0, WORLD_W), y = rng.range(0, WORLD_H), d = pathDistance(x, y);
      if (d > 110) g.lay(`wash.${i % 2}`, x, y, { scale: rng.range(1, 1.9), tint: rng.pick([0x0c2630, 0x0f2c2c, 0x142a3c]), alpha: rng.range(0.35, 0.6) });
      else if (d < 60) g.lay(`wash.${i % 2}`, x, y, { scale: rng.range(0.7, 1.2), tint: rng.pick([0x5c9470, 0x6f9a62, 0x4a8a80]), alpha: 0.32 });
    }
    for (const line of PATHS) for (let i = 3; i < line.length; i += 9) g.lay(`wash.${i % 2}`, line[i][0], line[i][1], { sx: 0.75, sy: 0.6, tint: 0x5f8f66, alpha: 0.3 });
    PLACES.forEach((p, i) => {
      g.lay("wash.0", p.x, p.y, { sx: p.r / 98, sy: p.r / 105, tint: p.ground, alpha: 0.75 });
      g.lay("wash.1", p.x + 30, p.y + 20, { sx: p.r / 130, sy: p.r / 140, tint: p.ground, alpha: 0.6 });
      g.lay("wash.1", p.x, p.y + 10, { sx: p.r / 90, sy: p.r / 95, tint: [0x7f98e0, 0xc4e6e4, 0x86b45c, 0xd89848, 0x9a70e0, 0xa8c04c][i], alpha: 0.34, wake: i });
    });
    g.lay("wash.0", SHRINE.x, SHRINE.y + 40, { sx: 3.4, sy: 1.9, tint: 0x3a7a6c, alpha: 0.6 });
    for (let i = 0; i < 40; i++) g.lay(`wh.patch.${rng.int(2, 5)}`, rng.range(0, WORLD_W), rng.range(0, WORLD_H), { scale: rng.range(0.6, 1.2) });

    // A grain of grass flecks, clover and leaves; brown ones under the oak, thickest along the ways.
    for (let i = 0; i < 1900; i++) {
      let x = rng.range(0, WORLD_W), y = rng.range(0, WORLD_H);
      if (i % 3 === 0) {
        const line = rng.pick(PATHS), [px, py] = rng.pick(line), a = rng.range(0, 6.3);
        [x, y] = [px + Math.cos(a) * 34, py + Math.sin(a) * 30];
      }
      if (pathDistance(x, y) > 23 && waterAt(x, y) === 0) g.lay(`fleck.${Math.hypot(x - PLACES[OAK].x, y - PLACES[OAK].y) < 330 && i % 2 ? 4 : rng.pick([0, 0, 1, 1, 2, 2, 3, 5])}`, x, y, { sx: rng.sign() * rng.range(0.8, 1.2), sy: 1 });
    }

    // Water: a wet bank, the deep, and a paler middle.
    const wet = (x: number, y: number, rx: number, ry: number, deep: number) => {
      const i = Math.round(x + y) & 1;
      if (deep === 0) g.lay(`water.${i}`, x, y, { sx: (rx + 15) / 40, sy: (ry + 12) / 40, tint: 0x13231f, alpha: 0.75 });
      else if (deep === 1) g.lay(`water.${i}`, x, y, { sx: (rx + 2) / 40, sy: (ry + 2) / 40, tint: 0x1a5468 });
      else g.lay(`water.${1 - i}`, x, y, { sx: (rx * 0.62) / 40, sy: (ry * 0.62) / 40, tint: 0x3294a6, alpha: 0.55 });
    };
    for (let deep = 0; deep < 3; deep++) {
      for (const [x, y] of STREAM) wet(x, y, 36, 36, deep);
      for (const [x, y, rx, ry] of POOLS.slice(2)) wet(x, y, rx, ry, deep);
    }
    g.lay("moon", POOLS[2][0] + 8, POOLS[2][1] + 4, { scale: 1.35, alpha: 0.95, tint: 0xd8ecff });

    // Stones along the stream.
    STREAM.forEach(([x, y], i) => {
      if (i % 2) for (const s of [-1, 1]) g.lay(`wh.pebbles.${rng.int(0, 2)}`, x + s * rng.range(35, 46), y + rng.range(-8, 8), { scale: rng.range(0.9, 1.7), tint: 0xa8c4c8 });
    });
    // The ways: a worn edge, packed earth, pebbles along the border.
    const ways = (sprite: string, step: number, n: number, lo: number, hi: number, jitter: number, o: Partial<Thing>) => {
      for (const line of PATHS) for (let i = 0; i < line.length; i += step) {
        const [x, y] = line[i];
        if (streamDistance(x, y) > 44) g.lay(`${sprite}.${rng.int(0, n - 1)}`, x + rng.range(-jitter, jitter), y + rng.range(-jitter, jitter), { scale: rng.range(lo, hi), rot: rng.range(-0.4, 0.4), ...o });
      }
    };
    ways("wh.path.edge", 2, 3, 1.05, 1.3, 5, {});
    ways("wh.path.dirt", 1, 4, 0.9, 1.1, 3, {});
    for (const line of PATHS) for (let i = 0; i < line.length - 1; i += 2) {
      const [x, y] = line[i], a = Math.atan2(line[i + 1][1] - y, line[i + 1][0] - x), side = rng.sign() * rng.range(24, 32);
      if (streamDistance(x, y) > 50) g.lay(`wh.pebbles.${rng.int(0, 2)}`, x - Math.sin(a) * side, y + Math.cos(a) * side, { scale: rng.range(0.7, 1.15) });
    }
  }

  /** Stone and wood laid over the water and earth. */
  private layStones(): void {
    const over = this.shadows.add(this.over), chapel = PLACES[CHAPEL], mill = PLACES[MILL];
    over.lay("flags", chapel.x + 5, chapel.y + 5, { sx: 2, sy: 1.5 });
    over.lay("flags", mill.x + 10, mill.y - 30, { sx: 1.1, sy: 0.7, alpha: 0.85 });
    for (const [x, y] of BRIDGES) over.lay("bridge", x, y);
    for (const s of [-1, 1]) over.lay("wh.pool", SHRINE.x + s * 238, SHRINE.y + 15);
    over.lay("shrine.dais", SHRINE.x, SHRINE.y + 4);
    over.lay("wash.1", chapel.x, chapel.y + 40, { sx: 0.75, sy: 0.6, tint: 0x7f9cff, alpha: 0.16, wake: CHAPEL, additive: true });
    for (const [x, y] of [[400, 1345], [480, 1365], [830, 1262], [760, 1280], [470, 1560], [570, 1540], [540, 1580], [840, 1550], [2440, 360], [2510, 440], [1580, 306], [1748, 276]]) over.lay(`lily.${(x >> 1) % 2}`, x, y, { scale: 0.9 + (x % 5) * 0.07 });
    const runes = this.shadows.add(new Sprite("shrine.runes", SHRINE.x, SHRINE.y + 4));
    runes.emissive = true;
    runes.update = () => void (runes.alpha = 0.55 + 0.3 * this.air.pulse(1.3) + 0.15 * this.air.total);
  }

  private shadow(x: number, y: number, sx: number, sy: number): void {
    this.over.lay("wh.shadow.soft", x, y, { sx, sy });
  }

  private growWood(): void {
    const { woods, rng, state } = this;
    const tree = (kind: number, x: number, y: number, k: number) => {
      const { w, h } = TREE_BOX[kind];
      woods.plant(`tree.${kind}`, x, y, { sx: rng.chance(0.5) ? k : -k, sy: k, sway: 0.007, hides: [w * 0.4 * k, h * 0.86 * k] });
      this.over.lay(`wh.shadow.canopy.${kind % 2}`, x + 26 * k, y + 5 * k, { sx: (w / 210) * k, sy: 0.62 * k });
    };
    for (const o of state.obstacles) {
      const [name, i] = o.sprite.split("."), k = rng.range(0.86, 1.14);
      if (name === "tree") {
        tree(Number(i), o.x, o.y, k);
        // Ferns, grass and small mushrooms gather at the roots.
        if (rng.chance(0.6)) woods.plant(`fern.${rng.int(0, 1)}`, o.x + rng.sign() * rng.range(20, 32), o.y + rng.range(-3, 7), { scale: rng.range(0.8, 1.2), sway: 0.035 });
        if (rng.chance(0.5)) woods.plant(`tuft.${rng.int(0, 2)}`, o.x + rng.sign() * rng.range(12, 24), o.y + rng.range(2, 8), { sway: 0.05 });
      } else if (name === "bush") {
        this.shadow(o.x + 5, o.y + 1, 1, 0.5);
        woods.plant(`bush.${i}`, o.x, o.y, { scale: k, sway: 0.012 });
      } else if (name === "rock") {
        this.shadow(o.x + 5, o.y + 1, 0.75, 0.4);
        woods.plant(`rock.${i}`, o.x, o.y, { sx: rng.sign() * k * 1.1, sy: k * 1.1 });
      } else if (name === "log") woods.plant(`log.${i}`, o.x, o.y + 6, { sx: rng.sign() * k, sy: k });
      else if (name === "mushroom") this.shroom(o.x, o.y, Number(i), 1.3 * k);
    }
    // The wood closes in around the edge of the map.
    for (let x = 10; x < WORLD_W; x += rng.range(58, 88)) if (Math.abs(x - 2590) > 60) tree(rng.int(0, 7), x, rng.range(56, 104), rng.range(0.9, 1.25));
    for (let y = 130; y < WORLD_H; y += rng.range(70, 104)) for (const x of [rng.range(-16, 44), WORLD_W - rng.range(-16, 44)]) tree(rng.int(0, 7), x, y, rng.range(0.9, 1.2));
    for (let x = 20; x < WORLD_W; x += rng.range(34, 56)) if (Math.abs(x - 2100) > 60) woods.plant(rng.chance(0.4) ? `bush.${rng.int(0, 2)}` : `fern.${rng.int(0, 1)}`, x, WORLD_H - rng.range(-6, 16), { scale: rng.range(1.1, 1.5), sway: 0.012 });

    // Undergrowth: grass everywhere, ferns off the ways, reeds on the banks, flowers where the light falls.
    const open = (x: number, y: number, pad: number) => pathDistance(x, y) > pad && waterAt(x, y) === 0 && ((x - SHRINE.x) / 124) ** 2 + ((y - SHRINE.y) / 58) ** 2 > 1 && !state.obstacles.some((o) => o.r > 0 && Math.hypot(o.x - x, (o.y - y) * 1.4) < o.r + 5);
    for (let i = 0; i < 1150; i++) {
      const x = rng.range(0, WORLD_W), y = rng.range(60, WORLD_H), d = pathDistance(x, y);
      if (!open(x, y, 27)) continue;
      const bank = streamDistance(x, y) < 62 || POOLS.slice(2).some(([px, py, rx, ry]) => Math.hypot((x - px) / (rx + 26), (y - py) / (ry + 20)) < 1);
      if (bank) woods.plant(`reed.${rng.int(0, 2)}`, x, y, { scale: rng.range(0.6, 1), sway: 0.05 });
      else if (d > 60 && rng.chance(0.2)) woods.plant(`fern.${rng.int(0, 1)}`, x, y, { scale: rng.range(0.8, 1.2), sway: 0.035 });
      else woods.plant(`tuft.${rng.int(0, 2)}`, x, y, { scale: rng.range(0.7, 1.2), sway: 0.05 });
    }
    state.tiles.forEach((id, i) => {
      const x = ((i % WORLD.cols) + rng.range(0.2, 0.8)) * WORLD.tile, y = (Math.floor(i / WORLD.cols) + rng.range(0.3, 0.9)) * WORLD.tile;
      if ((id === FLOWER_ID || id === FLOWER_ID + 1) && open(x, y, 26)) woods.plant(`tuft.${id - FLOWER_ID + 3}`, x, y, { sway: 0.05 });
    });
    // Bluebells grow in drifts, never behind a canopy they would shine through.
    for (let n = 0; n < 34; n++) {
      const cx = rng.range(60, WORLD_W - 60), cy = rng.range(130, WORLD_H - 30);
      for (let i = 0; i < 5; i++) {
        const x = cx + rng.range(-62, 62), y = cy + rng.range(-26, 26);
        if (!open(x, y, 34) || state.obstacles.some((o) => Math.abs(o.x - x) < 90 && o.y > y - 4 && o.y - y < 190)) continue;
        woods.plant("wh.bells", x, y, { scale: rng.range(0.5, 0.9), emissive: true, alpha: rng.range(0.6, 0.95), sway: 0.04 });
      }
    }
    // Sleeping flowers in every place, waiting for it to wake.
    PLACES.forEach((p, i) => {
      for (let n = 0; n < 54; n++) {
        const a = rng.range(0, 6.3), d = Math.sqrt(rng.next()) * p.r * 1.05, x = p.x + Math.cos(a) * d, y = p.y + Math.sin(a) * d * 0.76;
        if (open(x, y, 27)) woods.plant(`star.${n % 3}`, x, y, { scale: rng.range(0.8, 1.15), tint: BLOOM[i], wake: i, grows: true, sway: 0.05, emissive: n % 3 === 0 });
      }
    });
    // And everywhere else, for the morning.
    for (let n = 0; n < 420; n++) {
      const x = n % 3 ? rng.range(60, WORLD_W - 60) : SHRINE.x + rng.range(-560, 560), y = n % 3 ? rng.range(100, WORLD_H - 30) : SHRINE.y + rng.range(-230, 330);
      if (open(x, y, 28)) woods.plant(`star.${n % 3}`, x, y, { scale: rng.range(0.8, 1.2), tint: BLOOM[n % 6], wake: MORNING, grows: true, sway: 0.05 });
    }
  }

  private shroom(x: number, y: number, v: number, k: number): void {
    this.woods.plant(`shroom.${v}`, x, y, { scale: k });
    this.woods.plant(`shroom.glow.${v}`, x, y + 0.01, { scale: k, emissive: true, alpha: 0.8 });
    this.lights.add(new Light2D({ radius: 62, color: 0x5aa8ff, intensity: 0.55 }, x, y - 10));
  }

  private glow(place: number, dx: number, dy: number, radius: number, color: number, dim: number, full: number, flicker = 0): void {
    this.glows.push({ light: this.lights.add(new Light2D({ radius, color, intensity: dim, flicker, falloff: 1.2 }, PLACES[place].x + dx, PLACES[place].y + dy)), place, dim, full });
  }

  private growPlaces(): void {
    const { woods, rng } = this;
    const at = (i: number) => PLACES[i];
    for (const [i, dim, full] of [[CHAPEL, 0.3, 0.75], [CLEARING, 0.6, 1.1], [MILL, 0.22, 0.7], [OAK, 0.25, 0.75], [RING, 0.45, 0.95], [MARSH, 0.25, 0.7]] as const) this.glow(i, 0, 0, at(i).r * 1.5, at(i).light, dim, full);

    const chapel = at(CHAPEL);
    woods.plant("chapel", chapel.x, 478, { hides: [140, 235] });
    woods.plant("chapel.glow", chapel.x, 478.01, { emissive: true, wake: CHAPEL, dim: 0.16, hides: [140, 235] });
    this.glow(CHAPEL, 0, -190, 210, 0x8fa8ff, 0.25, 1.3);
    this.glow(CHAPEL, 0, 40, 150, 0xa890ff, 0, 0.8);
    for (const [x, y, v] of [[400, 560, 0], [846, 622, 1], [430, 700, 1], [800, 730, 2]]) woods.plant(`pillar.${v}`, x, y + 6, { scale: 1.1 });
    for (const [x, y] of [[506, 520], [716, 522], [540, 742], [690, 540]]) woods.plant(`rock.${x % 3}`, x, y, { scale: 0.7 });

    const clearing = at(CLEARING);
    for (const [x, y, v] of [[1420, 300, 0], [1912, 246, 1], [1500, 190, 1], [1836, 196, 0]]) {
      woods.plant(`menhir.${v}`, x, y + 4, { scale: 1.7 });
      woods.plant("menhir.glow", x, y + 4.01, { scale: 1.7, emissive: true, wake: CLEARING, dim: 0.35 });
    }
    for (let i = 0; i < 46; i++) {
      const a = rng.range(0, 6.3), d = rng.range(165, 262), x = clearing.x + Math.cos(a) * d, y = clearing.y + Math.sin(a) * d * 0.62;
      if (pathDistance(x, y) > 28 && waterAt(x, y) === 0) woods.plant(`star.${i % 3}`, x, y, { scale: rng.range(0.7, 1), sway: 0.05, tint: 0xd8e8ff });
    }
    this.glow(CLEARING, 0, -50, 230, 0xdcecff, 0.5, 1);

    const mill = at(MILL);
    const wheel = woods.add(new Node2D(mill.x - 146, 527));
    const spin = wheel.add(new Sprite("mill.wheel", 0, -44));
    spin.update = (dt) => {
      const turn = 0.12 + 0.75 * this.air.wake[MILL];
      spin.rotation += dt * turn * (0.3 + 0.7 * this.air.motion);
      if (Math.floor(this.air.t * turn * 3) !== Math.floor((this.air.t - dt) * turn * 3)) this.waters.ring(wheel.x - 26, 520, 0.8);
    };
    woods.plant("mill", mill.x, 526, { hides: [120, 215] });
    woods.plant("mill.glow", mill.x, 526.01, { emissive: true, wake: MILL, dim: 0.07, hides: [120, 215] });
    for (const dx of [-60, 0, 60]) this.glow(MILL, dx, -95, 110, 0xffb050, 0, 1.1, 0.05);
    this.glow(MILL, 0, 0, 230, 0xffa850, 0, 0.6);
    for (const [x, y, v] of [[2826, 566, 2], [2604, 742, 0], [2850, 700, 1]]) woods.plant(`log.${v}`, x, y, { scale: 0.85 });

    const oak = at(OAK);
    woods.plant("oak", oak.x, 1424, { hides: [165, 350], sway: 0.002 });
    woods.plant("oak.glow", oak.x + 2, 1424.01, { sx: 0.86, sy: 0.9, emissive: true, wake: OAK, dim: 0.3, hides: [165, 350] });
    this.glow(OAK, 0, -70, 190, 0xffa040, 0.4, 1.5, 0.06);
    this.glow(OAK, 0, 50, 260, 0xff9a40, 0.1, 0.9);
    woods.add(new Owl(oak.x - 100, 1424.2, 214, this.air));
    for (const [dx, len] of [[-150, 104], [-112, 74], [128, 82], [170, 112]]) {
      const up = 262 - len * 0.4, lamp = woods.add(new Node2D(oak.x + dx, 1424.3)).add(new Sprite("wh.seedlamp", 0, -up));
      lamp.emissive = true;
      lamp.scale = 0.8;
      lamp.update = () => {
        lamp.rotation = Math.sin(this.air.t * 1.6 + dx) * 0.08 * this.air.motion;
        lamp.alpha = 0.12 + 0.88 * this.air.wake[OAK];
      };
      this.glow(OAK, dx, 14 - up, 90, 0xffb060, 0, 0.9, 0.05);
    }

    RING_CAPS.forEach(([x, y], i) => {
      const k = 0.8 + (i % 3) * 0.16;
      this.shadow(x + 4, y + 2, 0.8, 0.4);
      woods.plant(`cap.${i % 3}`, x, y + 5, { scale: k, hides: [34 * k, 96 * k] });
      woods.plant(`cap.glow.${i % 3}`, x, y + 5.01, { scale: k, emissive: true, wake: RING, dim: 0.4 });
      this.glow(RING, x - at(RING).x, y - at(RING).y - 34, 105, [0xd070ff, 0x60a8ff, 0x9a70ff][i % 3], 0.5, 1.2);
    });
    for (let i = 0; i < 26; i++) {
      const a = (i / 26) * 6.283, x = at(RING).x + Math.cos(a) * (150 + (i % 4) * 32), y = at(RING).y + Math.sin(a) * (84 + (i % 4) * 20);
      if (pathDistance(x, y) > 30) this.shroom(x, y, i % 3, 0.8 + (i % 5) * 0.1);
    }
    for (const [x, y] of [[360, 1300], [905, 1420], [420, 1480], [700, 1640]]) woods.plant("tree.6", x, y, { scale: 0.92, hides: [60, 160], sway: 0.004 });
    for (const [x, y, v] of [[640, 1330, 0], [905, 1610, 1]]) woods.plant(`log.${v}`, x, y);
  }

  private raiseShrine(): void {
    const { woods, lights, state, air } = this, { x: X, y: Y } = SHRINE;
    woods.plant("wh.dial", X, Y - 17, { emissive: true, hides: [165, 206] });
    for (let i = 0; i < 3; i++) {
      const star = woods.add(new Node2D(X + (i - 1) * 64, Y - 16.9));
      const flame = star.add(new Sprite("wh.ui.ember", 0, 16.9 - (i === 1 ? 180 : 129)));
      flame.emissive = true;
      flame.update = (dt) => {
        const lit = state.score - state.offerings > i;
        flame.alpha = damp(flame.alpha, lit ? 1 : 0.19, 5, dt);
        flame.scale = damp(flame.scale, lit ? 1.05 : 0.72, 5, dt);
      };
    }
    for (const s of [-1, 1]) {
      const x = X + s * 288, y = Y - 19;
      woods.plant("wh.elder", x, y, { sx: -s, emissive: true, hides: [139, 226], sway: 0.004 });
      for (let i = 0; i < 3; i++) {
        const lx = x + s * (64 - i * 62), up = 138 - Math.abs(i - 1) * 21;
        const lamp = woods.add(new Node2D(lx, y + 0.1)).add(new Sprite("wh.seedlamp", 0, -up));
        lamp.emissive = true;
        lamp.scale = 0.85 + i * 0.12;
        lamp.update = () => void (lamp.rotation = 0.095 * air.motion * Math.sin(air.t * 1.64 + i * 1.6));
        lights.add(new Light2D({ radius: 100, color: 0xff9b54, intensity: 0.9, flicker: 0.05 }, lx, y - up + 53));
      }
      lights.add(new Light2D({ radius: 190, color: 0x41ecff, intensity: 1.1, flicker: 0.04 }, X + s * 238, Y + 10));
      for (let j = 0; j < 4; j++) woods.plant("wh.bells", X + s * (124 + j * 63), Y + 48 + Math.sin(j) * 20, { emissive: true, sway: 0.03 });
    }
    woods.plant("shrine.stone", X, Y + 2);
    const stone = woods.add(new Sprite("shrine.glow", X, Y + 2.01));
    stone.emissive = true;
    stone.update = () => void (stone.alpha = 0.75 + 0.25 * air.pulse(1.2));
    for (const a of [0.75, 2.4, 3.6, 5.6]) {
      const x = X + Math.cos(a) * 104, y = Y + Math.sin(a) * 42 + 4;
      woods.plant(`menhir.${Math.round(a) % 2}`, x, y);
      woods.plant("menhir.glow", x, y + 0.01, { emissive: true, alpha: 0.75 });
    }
    lights.add(new Light2D({ radius: 340, color: 0x7fd8ff, intensity: 0.95, flicker: 0.03, falloff: 1.5 }, X, Y - 40));
  }

  private lightLamps(): void {
    LAMPS.forEach(([x, y], i) => {
      const flip = i % 3 === 1 ? -1 : 1, on = this.state.lamps[i] ? 1 : 0;
      this.woods.plant("post", x, y + 3, { sx: flip });
      this.posts.push({
        on,
        lit: this.woods.plant("post.lit", x, y + 3.01, { sx: flip, emissive: true, alpha: on }),
        pool: this.over.lay("__blob", x + 14 * flip, y + 6, { sx: 4.6, sy: 2.8, tint: 0xff9a48, additive: true, alpha: 0 }),
        light: this.lights.add(new Light2D({ radius: 175, color: 0xffa858, intensity: 0, flicker: 0.05, falloff: 1.2 }, x + 17 * flip, y - 58)),
      });
    });
  }
}

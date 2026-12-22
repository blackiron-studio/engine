// Wisp Hollow rules. Pure and deterministic: no DOM, no engine nodes, just state and a
// seeded rng, so the whole game can be tested headlessly and would port unchanged.

import { Rng, clamp } from "@blackiron-studio/engine/core";

import { LAMPS, PLACES, RING_CAPS, SHRINE, SOLIDS, WORLD, WORLD_H, WORLD_W, pathDistance, placeAt, waterAt } from "./places.ts";
export { SHRINE, WORLD, WORLD_H, WORLD_W };

export const RULES = {
  playerSpeed: 210,
  playerRadius: 10,
  lives: 3,
  invulnerable: 1.3,
  emberCount: 8,
  emberRadius: 18,
  wispStart: 2,
  wispMax: 8,
  wispEvery: 7,
  wispSpeed: 68,
  wispSpeedPerEmber: 1.4,
  wispRadius: 14,
  knockback: 300,
  /** Share of the walking speed kept while wading. */
  wading: 0.7,
  /** Wisps near the keeper gather themselves (the tell), then lunge along a line fixed before it. */
  lungeRange: 140,
  lungeWind: 0.65,
  lungeAim: 0.25,
  lungeTime: 0.4,
  lungeSpeed: 260,
  lungeRest: 1.3,
} as const;

/** Ground tile ids: grass, two kinds of flowers, and the paths. */
export const FLOWER_ID = 6;
export const PATH_ID = 8;

export interface Obstacle {
  x: number;
  y: number;
  r: number;
  sprite: string;
}

export interface Ember {
  id: number;
  x: number;
  y: number;
  /** Bob phase. */
  phase: number;
}

export interface Wisp {
  id: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  phase: number;
  /** Drifting after the keeper, gathering for a lunge, lunging, or spent. */
  mode: "drift" | "wind" | "lunge" | "rest";
  /** Seconds left in a mode other than drifting. */
  left: number;
  /** The direction of the lunge. */
  ax: number;
  ay: number;
}

export interface Player {
  x: number;
  y: number;
  vx: number;
  vy: number;
  facing: 1 | -1;
  moving: boolean;
  wading: boolean;
  /** Seconds of invulnerability remaining. */
  hurt: number;
  lives: number;
}

export type GameEvent =
  | { type: "blessing"; x: number; y: number }
  /** A place wakes: once for every three embers brought back, six times in all. */
  | { type: "wake"; place: number; count: number }
  /** Every place is awake. */
  | { type: "dawn"; score: number }
  | { type: "collect"; x: number; y: number; score: number; lamp: number }
  | { type: "wind"; x: number; y: number; id: number }
  | { type: "lunge"; x: number; y: number; id: number }
  | { type: "hurt"; x: number; y: number; lives: number }
  | { type: "wispSpawn"; x: number; y: number; id: number }
  | { type: "emberSpawn"; x: number; y: number; id: number }
  | { type: "wispGone"; id: number }
  | { type: "over"; score: number };

export interface GameState {
  seed: string;
  tiles: Uint8Array;
  obstacles: Obstacle[];
  player: Player;
  embers: Ember[];
  wisps: Wisp[];
  score: number;
  offerings: number;
  /** Places awake, in the order they woke. */
  woken: number[];
  /** Lamps along the paths, lit one by one by the embers gathered. */
  lamps: boolean[];
  /** Where the last ember was found: the sleeping place nearest to it wakes next. */
  found: { x: number; y: number };
  blessing: number;
  time: number;
  nextId: number;
  over: boolean;
  rng: Rng;
}

export interface GameInput {
  /** Movement direction, each in [-1, 1]. */
  x: number;
  y: number;
}

function buildTiles(rng: Rng): Uint8Array {
  const { cols, rows, tile } = WORLD;
  const t = new Uint8Array(cols * rows);
  for (let i = 0; i < t.length; i++) {
    const path = pathDistance(((i % cols) + 0.5) * tile, (Math.floor(i / cols) + 0.5) * tile) < 26;
    t[i] = path ? PATH_ID : rng.chance(0.05) ? FLOWER_ID + rng.int(0, 1) : rng.int(0, 3);
  }
  return t;
}

/** Trees that suit each place's side of the wood: see `TREES` in art.ts. */
const WOODS = [[2, 2, 6, 0], [4, 4, 0, 3], [5, 1, 1, 4], [7, 1, 7, 3], [0, 2, 3, 0], [6, 5, 6, 1]];

function buildObstacles(rng: Rng): Obstacle[] {
  const out: Obstacle[] = SOLIDS.map(([x, y, r]) => ({ x, y, r, sprite: "" }));
  for (const [x, y] of RING_CAPS) out.push({ x, y, r: 15, sprite: "" });
  for (const [x, y] of LAMPS) out.push({ x, y, r: 5, sprite: "" });
  const place = (sprite: string, r: number, count: number, clear: number) => {
    for (let n = 0; n < count; n++) {
      for (let attempt = 0; attempt < 30; attempt++) {
        const x = rng.range(70, WORLD_W - 70);
        const y = rng.range(110, WORLD_H - 40);
        // A canopy reaches far up the screen: nothing worth seeing may lie under it.
        if (sprite === "tree" && [60, 115, 170].some((up) => pathDistance(x, y - up) < 62 || placeAt(x, y - up) >= 0)) continue;
        if (pathDistance(x, y) < clear || placeAt(x, y) >= 0 || waterAt(x, y) > 0) continue;
        if (((x - SHRINE.x) / 470) ** 2 + ((y - SHRINE.y - 10) / 210) ** 2 < 1) continue;
        if (out.some((o) => Math.hypot(o.x - x, o.y - y) < o.r + r + (sprite === "tree" ? 34 : 12))) continue;
        let name = `${sprite}.${rng.int(0, 2)}`;
        if (sprite === "tree") {
          const near = PLACES.reduce((b, p, i) => (Math.hypot(p.x - x, p.y - y) < Math.hypot(PLACES[b].x - x, PLACES[b].y - y) ? i : b), 0);
          name = `tree.${rng.chance(0.8) ? rng.pick(WOODS[near]) : rng.int(0, 7)}`;
        }
        out.push({ x, y, r, sprite: name });
        break;
      }
    }
  };
  place("tree", 16, 150, 58);
  place("bush", 15, 46, 44);
  place("rock", 11, 34, 40);
  place("log", 13, 16, 60);
  place("mushroom", 0, 44, 34);
  return out;
}

export function createGame(seed: string | number = "hollow"): GameState {
  const rng = new Rng(seed);
  const tiles = buildTiles(rng.fork("tiles"));
  const obstacles = buildObstacles(rng.fork("obstacles"));
  const s: GameState = {
    seed: String(seed),
    tiles,
    obstacles,
    player: { x: WORLD_W / 2, y: WORLD_H / 2, vx: 0, vy: 0, facing: 1, moving: false, wading: false, hurt: 0, lives: RULES.lives },
    embers: [],
    wisps: [],
    score: 0,
    offerings: 0,
    woken: [],
    lamps: LAMPS.map(() => false),
    found: { ...SHRINE },
    blessing: 0,
    time: 0,
    nextId: 1,
    over: false,
    rng: rng.fork("play"),
  };
  for (let i = 0; i < RULES.emberCount; i++) spawnEmber(s);
  for (let i = 0; i < RULES.wispStart; i++) spawnWisp(s);
  return s;
}

/** Embers settle around the places, most often the sleeping ones, and beside the paths. */
function spawnEmber(s: GameState): Ember {
  let x = 0, y = 0;
  for (let attempt = 0; attempt < 60; attempt++) {
    if (s.rng.chance(0.62)) {
      const p = PLACES[s.rng.int(0, PLACES.length - 1)];
      if (s.woken.includes(PLACES.indexOf(p)) && s.rng.chance(0.6)) continue;
      const a = s.rng.range(0, Math.PI * 2), d = s.rng.range(70, p.r + 50);
      x = p.x + Math.cos(a) * d;
      y = p.y + Math.sin(a) * d * 0.72;
    } else {
      x = s.rng.range(120, WORLD_W - 120);
      y = s.rng.range(150, WORLD_H - 90);
      if (pathDistance(x, y) > 130) continue;
    }
    if (Math.hypot(x - s.player.x, y - s.player.y) < 190 || Math.hypot(x - SHRINE.x, y - SHRINE.y) < 260) continue;
    if (x < 110 || y < 140 || x > WORLD_W - 110 || y > WORLD_H - 80) continue;
    if (s.embers.some((e) => Math.hypot(e.x - x, e.y - y) < 150)) continue;
    // Never behind a trunk or a wall: the space just in front of an ember must be open.
    if (s.obstacles.some((o) => o.r > 0 && Math.hypot(o.x - x, (o.y - y) * 0.8) < o.r + 34)) continue;
    break;
  }
  const e: Ember = { id: s.nextId++, x, y, phase: s.rng.range(0, Math.PI * 2) };
  s.embers.push(e);
  return e;
}

/** Wisps rise in the dark, just out of the keeper's sight. */
function spawnWisp(s: GameState): Wisp {
  let x = 0, y = 0;
  for (let attempt = 0; attempt < 24; attempt++) {
    const a = s.rng.range(0, Math.PI * 2), d = s.rng.range(650, 840);
    x = clamp(s.player.x + Math.cos(a) * d, 30, WORLD_W - 30);
    y = clamp(s.player.y + Math.sin(a) * d, 30, WORLD_H - 30);
    if (Math.hypot(x - s.player.x, y - s.player.y) > 560) break;
  }
  const w: Wisp = { id: s.nextId++, x, y, vx: 0, vy: 0, phase: s.rng.range(0, Math.PI * 2), mode: "drift", left: 0, ax: 0, ay: 0 };
  s.wisps.push(w);
  return w;
}

/** The place an offering would wake now: the sleeping one nearest to the last ember found, or -1. */
export function nextToWake(s: GameState): number {
  let best = -1, d = Infinity;
  PLACES.forEach((p, i) => {
    const q = Math.hypot(p.x - s.found.x, p.y - s.found.y);
    if (q < d && !s.woken.includes(i)) [best, d] = [i, q];
  });
  return best;
}

export function wispSpeed(s: GameState): number {
  return RULES.wispSpeed + s.score * RULES.wispSpeedPerEmber;
}

export function targetWispCount(score: number): number {
  return Math.min(RULES.wispMax, RULES.wispStart + Math.floor(score / RULES.wispEvery));
}

/** Advance the game by `dt` seconds. Returns what happened, for the presentation layer. */
export function tick(s: GameState, input: GameInput, dt: number): GameEvent[] {
  const events: GameEvent[] = [];
  if (s.over || !Number.isFinite(dt) || dt <= 0) return events;
  s.time += dt;
  s.blessing = Math.max(0, s.blessing - dt);
  const p = s.player;

  // Movement with obstacle push-out and world bounds.
  let ix = clamp(input.x, -1, 1);
  let iy = clamp(input.y, -1, 1);
  const il = Math.hypot(ix, iy);
  if (il > 1) {
    ix /= il;
    iy /= il;
  }
  p.moving = il > 0.05 && p.hurt < RULES.invulnerable - 0.25;
  const knock = p.hurt > RULES.invulnerable - 0.25;
  p.wading = waterAt(p.x, p.y) > 0.3;
  if (!knock) {
    const pace = RULES.playerSpeed * (p.wading ? RULES.wading : 1);
    p.vx = ix * pace;
    p.vy = iy * pace;
  } else {
    p.vx *= 1 - 6 * dt;
    p.vy *= 1 - 6 * dt;
  }
  if (ix < -0.05) p.facing = -1;
  else if (ix > 0.05) p.facing = 1;
  p.x += p.vx * dt;
  p.y += p.vy * dt;
  for (const o of s.obstacles) {
    if (o.r <= 0) continue;
    const dx = p.x - o.x;
    const dy = (p.y - o.y) * 1.6;
    const d = Math.hypot(dx, dy);
    const min = o.r + RULES.playerRadius;
    if (d < min && d > 0) {
      p.x += (dx / d) * (min - d);
      p.y += (dy / 1.6 / d) * (min - d);
    }
  }
  p.x = clamp(p.x, 70, WORLD_W - 70);
  p.y = clamp(p.y, 110, WORLD_H - 40);
  if (p.hurt > 0) p.hurt = Math.max(0, p.hurt - dt);

  // Embers.
  for (let i = s.embers.length - 1; i >= 0; i--) {
    const e = s.embers[i];
    if (Math.hypot(e.x - p.x, e.y - (p.y - 12)) < RULES.emberRadius + RULES.playerRadius) {
      s.embers.splice(i, 1);
      s.score++;
      s.found = { x: e.x, y: e.y };
      let lamp = -1;
      LAMPS.forEach(([x, y], k) => {
        if (!s.lamps[k] && (lamp < 0 || Math.hypot(x - e.x, y - e.y) < Math.hypot(LAMPS[lamp][0] - e.x, LAMPS[lamp][1] - e.y))) lamp = k;
      });
      if (lamp >= 0) s.lamps[lamp] = true;
      events.push({ type: "collect", x: e.x, y: e.y, score: s.score, lamp });
    }
  }
  // Once per three embers. Keep the score (and difficulty) intact.
  if (s.score - s.offerings >= 3 && Math.hypot(p.x - SHRINE.x, p.y - SHRINE.y) <= 68) {
    s.offerings += 3;
    p.lives = Math.min(RULES.lives, p.lives + 1);
    s.blessing = 3;
    events.push({ type: "blessing", ...SHRINE });
    const place = nextToWake(s);
    if (place >= 0) {
      s.woken.push(place);
      events.push({ type: "wake", place, count: s.woken.length });
      if (s.woken.length === PLACES.length) events.push({ type: "dawn", score: s.score });
    }
  }
  while (s.embers.length < RULES.emberCount) {
    const e = spawnEmber(s);
    events.push({ type: "emberSpawn", x: e.x, y: e.y, id: e.id });
  }

  // Wisps chase with a wobble, lunge when close, and shrink back from the shrine's blessing.
  const speed = wispSpeed(s);
  while (s.wisps.length < targetWispCount(s.score)) {
    const w = spawnWisp(s);
    events.push({ type: "wispSpawn", x: w.x, y: w.y, id: w.id });
  }
  for (const w of s.wisps) {
    const dx = p.x - w.x;
    const dy = p.y - 16 - w.y;
    const d = Math.hypot(dx, dy) || 1;
    const wobble = Math.sin(s.time * 2.3 + w.phase) * 0.6;
    const tx = dx / d - (dy / d) * wobble;
    const ty = dy / d + (dx / d) * wobble;
    if (w.mode === "drift") {
      if (d < RULES.lungeRange && s.blessing <= 0 && p.hurt <= 0) {
        w.mode = "wind";
        w.left = RULES.lungeWind;
        events.push({ type: "wind", x: w.x, y: w.y, id: w.id });
      }
    } else if ((w.left -= dt) <= 0) {
      w.mode = w.mode === "wind" ? "lunge" : w.mode === "lunge" ? "rest" : "drift";
      w.left = w.mode === "lunge" ? RULES.lungeTime : w.mode === "rest" ? RULES.lungeRest : 0;
      if (w.mode === "lunge") events.push({ type: "lunge", x: w.x, y: w.y, id: w.id });
    }
    if (s.blessing > 0) w.mode = "drift";
    // The aim holds still for the last part of the tell, so a step aside is enough.
    if (w.mode === "wind" && (w.left > RULES.lungeAim || (w.ax === 0 && w.ay === 0))) [w.ax, w.ay] = [dx / d, dy / d];
    if (w.mode === "lunge") [w.vx, w.vy] = [w.ax * RULES.lungeSpeed, w.ay * RULES.lungeSpeed];
    else {
      const k = s.blessing > 0 ? (d < 420 ? -1.6 : 0) : w.mode === "wind" ? -0.12 : w.mode === "rest" ? 0.15 : s.woken.includes(placeAt(w.x, w.y)) ? 0.6 : 1;
      w.vx += (tx * speed * k - w.vx) * Math.min(1, 4 * dt);
      w.vy += (ty * speed * k - w.vy) * Math.min(1, 4 * dt);
    }
    w.x += w.vx * dt;
    w.y += w.vy * dt;
    // Wisps keep a little distance from each other.
    for (const o of s.wisps) {
      if (o === w) continue;
      const ox = w.x - o.x;
      const oy = w.y - o.y;
      const od = Math.hypot(ox, oy);
      if (od < 28 && od > 0) {
        w.x += (ox / od) * (28 - od) * 0.5;
        w.y += (oy / od) * (28 - od) * 0.5;
      }
    }
    if (s.blessing <= 0 && p.hurt <= 0 && Math.hypot(w.x - p.x, w.y - (p.y - 16)) < RULES.wispRadius + RULES.playerRadius) {
      p.lives--;
      p.hurt = RULES.invulnerable;
      const kx = (p.x - w.x) / d;
      const ky = (p.y - 16 - w.y) / d;
      p.vx = kx * RULES.knockback;
      p.vy = ky * RULES.knockback;
      events.push({ type: "hurt", x: w.x, y: w.y, lives: p.lives });
      // The wisp that struck dissipates and another rises elsewhere.
      events.push({ type: "wispGone", id: w.id });
      s.wisps.splice(s.wisps.indexOf(w), 1);
      const nw = spawnWisp(s);
      events.push({ type: "wispSpawn", x: nw.x, y: nw.y, id: nw.id });
      if (p.lives <= 0) {
        s.over = true;
        events.push({ type: "over", score: s.score });
      }
      break;
    }
  }
  return events;
}

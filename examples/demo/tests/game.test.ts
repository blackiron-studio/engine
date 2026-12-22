import { describe, expect, test } from "bun:test";
import { BRIDGES, LAMPS, PATHS, PLACES, SPOKES, STREAM, pathDistance, waterAt } from "../src/places.ts";
import { RULES, WORLD_H, WORLD_W, createGame, targetWispCount, tick } from "../src/game.ts";

describe("Wisp Hollow rules", () => {
  test("zero-time and invalid steps never collect, damage, or separate overlapping actors", () => {
    const s = createGame("freeze");
    s.embers[0].x = s.player.x;
    s.embers[0].y = s.player.y - 12;
    s.wisps[0].x = s.player.x;
    s.wisps[0].y = s.player.y - 16;
    for (const dt of [0, -1, NaN, Infinity]) expect(tick(s, { x: 1, y: 0 }, dt)).toEqual([]);
    expect(s.score).toBe(0);
    expect(s.player.lives).toBe(RULES.lives);
    expect(s.time).toBe(0);
    expect(s.embers).toHaveLength(RULES.emberCount);
  });
  test("a seed produces the same world twice", () => {
    const a = createGame("seed-1");
    const b = createGame("seed-1");
    expect(a.tiles).toEqual(b.tiles);
    expect(a.obstacles).toEqual(b.obstacles);
    expect(a.embers).toEqual(b.embers);
  });

  test("different seeds differ", () => {
    const a = createGame("seed-1");
    const b = createGame("seed-2");
    expect(a.obstacles).not.toEqual(b.obstacles);
  });

  test("starts with the configured embers, wisps and lives", () => {
    const s = createGame(1);
    expect(s.embers.length).toBe(RULES.emberCount);
    expect(s.wisps.length).toBe(RULES.wispStart);
    expect(s.player.lives).toBe(RULES.lives);
  });

  test("moving right advances the player and faces right", () => {
    const s = createGame(1);
    const x0 = s.player.x;
    for (let i = 0; i < 30; i++) tick(s, { x: 1, y: 0 }, 1 / 60);
    expect(s.player.x).toBeGreaterThan(x0 + 40);
    expect(s.player.facing).toBe(1);
    expect(s.player.moving).toBe(true);
  });

  test("the player stays inside the world", () => {
    const s = createGame(1);
    for (let i = 0; i < 2000; i++) tick(s, { x: -1, y: -1 }, 1 / 60);
    expect(s.player.x).toBeGreaterThanOrEqual(8);
    expect(s.player.y).toBeGreaterThanOrEqual(12);
    for (let i = 0; i < 4000; i++) tick(s, { x: 1, y: 1 }, 1 / 60);
    expect(s.player.x).toBeLessThanOrEqual(WORLD_W - 8);
    expect(s.player.y).toBeLessThanOrEqual(WORLD_H - 4);
  });

  test("walking onto an ember collects it, scores, and respawns another", () => {
    const s = createGame(1);
    s.wisps.length = 0;
    const e = s.embers[0];
    s.player.x = e.x;
    s.player.y = e.y + 6;
    const events = tick(s, { x: 0, y: 0 }, 1 / 60);
    expect(events.some((ev) => ev.type === "collect")).toBe(true);
    expect(s.score).toBe(1);
    expect(s.embers.length).toBe(RULES.emberCount);
    expect(s.embers.find((x) => x.id === e.id)).toBeUndefined();
    expect(events.some((ev) => ev.type === "emberSpawn")).toBe(true);
  });

  test("a wisp touching the player costs a life and grants invulnerability", () => {
    const s = createGame(1);
    const w = s.wisps[0];
    w.x = s.player.x;
    w.y = s.player.y - 8;
    const events = tick(s, { x: 0, y: 0 }, 1 / 60);
    expect(events.some((ev) => ev.type === "hurt")).toBe(true);
    expect(s.player.lives).toBe(RULES.lives - 1);
    expect(s.player.hurt).toBeGreaterThan(0);
    // The striking wisp is replaced.
    expect(s.wisps.find((x) => x.id === w.id)).toBeUndefined();
    expect(s.wisps.length).toBe(RULES.wispStart);
    // Immediately touching again does nothing while invulnerable.
    const w2 = s.wisps[0];
    w2.x = s.player.x;
    w2.y = s.player.y - 8;
    const again = tick(s, { x: 0, y: 0 }, 1 / 60);
    expect(again.some((ev) => ev.type === "hurt")).toBe(false);
  });

  test("losing every life ends the game and freezes it", () => {
    const s = createGame(1);
    for (let life: number = RULES.lives; life > 0; life--) {
      s.player.hurt = 0;
      const w = s.wisps[0];
      w.x = s.player.x;
      w.y = s.player.y - 8;
      const events = tick(s, { x: 0, y: 0 }, 1 / 60);
      if (life === 1) expect(events.some((ev) => ev.type === "over")).toBe(true);
    }
    expect(s.over).toBe(true);
    const x = s.player.x;
    tick(s, { x: 1, y: 0 }, 1 / 60);
    expect(s.player.x).toBe(x);
  });

  test("more embers summon more wisps, up to the cap", () => {
    expect(targetWispCount(0)).toBe(RULES.wispStart);
    expect(targetWispCount(RULES.wispEvery)).toBe(RULES.wispStart + 1);
    expect(targetWispCount(10_000)).toBe(RULES.wispMax);
    const s = createGame(1);
    s.score = RULES.wispEvery * 2;
    tick(s, { x: 0, y: 0 }, 1 / 60);
    expect(s.wisps.length).toBe(RULES.wispStart + 2);
  });

  test("wisps drift toward the player", () => {
    const s = createGame(1);
    const w = s.wisps[0];
    const d0 = Math.hypot(w.x - s.player.x, w.y - s.player.y);
    for (let i = 0; i < 120; i++) tick(s, { x: 0, y: 0 }, 1 / 60);
    const w1 = s.wisps.find((x) => x.id === w.id);
    expect(w1).toBeDefined();
    expect(Math.hypot((w1 as typeof w).x - s.player.x, (w1 as typeof w).y - s.player.y)).toBeLessThan(d0);
  });
});

test("bringing three embers back heals once without reducing the score", () => {
  const s = createGame("shrine");
  s.score = 3;
  s.player.lives = 1;
  const step = () => tick(s, { x: 0, y: 0 }, 1 / 60).filter((e) => e.type === "blessing");
  expect(step()).toHaveLength(0);
  s.player.y = WORLD_H / 2 - 100;
  expect(step()).toHaveLength(1);
  expect(step()).toHaveLength(0);
  expect(s.score).toBe(3);
  expect(s.player.lives).toBe(2);
  expect(s.blessing).toBeGreaterThan(2);
  const x = s.player.x;
  s.wisps[0].x = x;
  s.wisps[0].y = s.player.y - 16;
  tick(s, { x: 1, y: 0 }, 1 / 60);
  expect(s.player.x).toBeGreaterThan(x);
  expect(s.player.lives).toBe(2);
});

describe("the places of the Hollow", () => {
  test("each ember lights the nearest dark lamp, once", () => {
    const s = createGame(3);
    s.wisps.length = 0;
    for (let n = 1; n <= 4; n++) {
      const e = s.embers[0];
      s.player.x = e.x;
      s.player.y = e.y + 12;
      const got = tick(s, { x: 0, y: 0 }, 1 / 60).find((ev) => ev.type === "collect");
      expect(got && got.type === "collect" && got.lamp).toBeGreaterThanOrEqual(0);
      expect(s.lamps.filter(Boolean)).toHaveLength(n);
    }
    expect(s.lamps).toHaveLength(LAMPS.length);
  });

  test("offerings wake the sleeping place nearest the last ember, and all six bring the dawn once", () => {
    const s = createGame(5);
    s.found = { x: PLACES[2].x, y: PLACES[2].y };
    s.player.y = WORLD_H / 2 - 100;
    const seen: string[] = [];
    for (let i = 1; i <= PLACES.length + 1; i++) {
      s.score = i * 3;
      for (const ev of tick(s, { x: 0, y: 0 }, 1 / 60)) {
        if (ev.type === "wake") seen.push(`wake ${ev.count}`);
        if (ev.type === "dawn") seen.push("dawn");
      }
      if (i === 1) expect(s.woken).toEqual([2]);
    }
    expect(seen).toEqual(["wake 1", "wake 2", "wake 3", "wake 4", "wake 5", "wake 6", "dawn"]);
    expect([...s.woken].sort()).toEqual([0, 1, 2, 3, 4, 5]);
  });

  test("a wisp gathers before it lunges, and one step aside is enough", () => {
    const run = (dodge: boolean) => {
      const s = createGame(1);
      s.wisps.length = 1;
      const w = s.wisps[0];
      Object.assign(w, { x: s.player.x - 110, y: s.player.y - 16 });
      const seen: { type: string; at: number }[] = [];
      for (let i = 0; i < 80; i++) for (const ev of tick(s, { x: 0, y: dodge && w.mode !== "drift" ? 1 : 0 }, 1 / 60)) seen.push({ type: ev.type, at: s.time });
      return seen;
    };
    const still = run(false), aside = run(true);
    const at = (list: typeof still, type: string) => list.find((e) => e.type === type)?.at ?? NaN;
    expect(at(still, "lunge") - at(still, "wind")).toBeGreaterThan(0.6);
    expect(at(still, "hurt")).toBeGreaterThan(at(still, "lunge"));
    expect(aside.some((e) => e.type === "lunge")).toBe(true);
    expect(aside.some((e) => e.type === "hurt")).toBe(false);
  });

  test("wading is slower, bridges are dry, and every way is open from the shrine to its place", () => {
    const [sx, sy] = STREAM[Math.floor(STREAM.length * 0.45)];
    expect(waterAt(sx, sy)).toBe(1);
    for (const [x, y] of BRIDGES) {
      expect(waterAt(x, y)).toBe(0);
      expect(pathDistance(x, y)).toBeLessThan(24);
    }
    const s = createGame(8);
    s.wisps.length = 0;
    const blocked = PATHS.flat().filter(([x, y]) => s.obstacles.some((o) => o.r > 0 && Math.hypot(o.x - x, (o.y - y) * 1.6) < o.r + RULES.playerRadius));
    expect(blocked).toEqual([]);
    expect(SPOKES).toHaveLength(PLACES.length);
  });
});

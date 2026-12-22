// Runtime audit: tweens, grids, health, projectiles and physics masks at their edges.

import { describe, expect, test } from "bun:test";
import { CombatWorld2D, Health, Projectiles2D } from "../src/combat/index.ts";
import { Emitter } from "../src/core/events.ts";
import { lineCells } from "../src/core/grid.ts";
import { FogOfWar, visibilityField } from "../src/core/sight.ts";
import { findPath } from "../src/core/tilemap.ts";
import { Tweens } from "../src/core/tween.ts";
import { PhysicsWorld } from "../src/physics/world.ts";
import { loadWasmPhysics } from "../src/physics/wasm.ts";

const wasm = await Bun.file(new URL("../src/kernel/physics.wasm", import.meta.url)).arrayBuffer();

describe("tweens", () => {
  test("clearing from a callback leaves no holes for the next update to trip on", () => {
    const tweens = new Tweens();
    const a = { x: 0 };
    tweens.to(a, { x: 1 }, 1);
    tweens.after(0.1, () => tweens.clear());
    tweens.update(0.2);
    expect(tweens.size).toBe(0);
    expect(() => tweens.update(0.2)).not.toThrow();
  });

  test("a tween started right after a clear in a callback runs once, to its end", () => {
    const tweens = new Tweens();
    const a = { x: 0 };
    const b = { x: 0 };
    tweens.to(a, { x: 1 }, 1);
    tweens.to(a, { x: 1 }, 1);
    let done = 0;
    tweens.after(0.1, () => {
      tweens.clear();
      tweens.to(b, { x: 10 }, 0.5, { onDone: () => done++ });
    });
    for (let i = 0; i < 10; i++) tweens.update(0.1);
    expect(b.x).toBe(10);
    expect(done).toBe(1);
    expect(tweens.size).toBe(0);
  });

  test("a callback that throws does not drop or double the other tweens", () => {
    const tweens = new Tweens();
    let ticks = 0;
    tweens.after(0.1, () => {});
    tweens.to({ x: 0 }, { x: 1 }, 10, { onUpdate: () => ticks++ });
    tweens.after(0.1, () => { throw new Error("bad callback"); });
    expect(() => tweens.update(0.2)).toThrow("bad callback");
    ticks = 0;
    tweens.update(0.1);
    expect(ticks).toBe(1);
    expect(tweens.size).toBe(1);
  });

  test("a finished tween lands exactly on its target", () => {
    let off = 0;
    for (let i = 1; i < 200; i++) {
      const t = { x: i * 0.1 };
      const to = i * 0.37 - 20;
      const tweens = new Tweens();
      tweens.to(t, { x: to }, 0.1, { ease: "outBounce" });
      tweens.update(0.2);
      if (t.x !== to) off++;
    }
    expect(off).toBe(0);
  });
});

describe("grids", () => {
  test("a path from just outside the map starts beside the start, not across it", () => {
    const path = findPath(10, 10, () => true, { x: -1, y: 3 }, { x: 5, y: 3 });
    expect(path?.[0]).toEqual({ x: 0, y: 3 });
    expect(path).toHaveLength(6);
    // Positions that are not cells have no path, and must not alias to one.
    for (const from of [{ x: 2.5, y: 3 }, { x: 2, y: 0.5 }, { x: -4, y: 3 }, { x: NaN, y: 0 }]) expect(findPath(10, 10, () => true, from, { x: 5, y: 3 })).toBeNull();
    // A search started from inside another's `passable` leaves the outer one intact.
    const nested = findPath(10, 10, (c, r) => findPath(10, 10, () => true, { x: c, y: r }, { x: 9, y: 9 }) !== null, { x: 0, y: 0 }, { x: 4, y: 0 });
    expect(nested).toEqual([1, 2, 3, 4].map((x) => ({ x, y: 0 })));
  });

  test("a line between fractional positions ends", () => {
    const script = `import { lineCells } from ${JSON.stringify(new URL("../src/core/grid.ts", import.meta.url).pathname)};
      const push = Array.prototype.push; let n = 0;
      Array.prototype.push = function (...a) { if (++n > 5000) { console.log("runaway"); process.exit(3); } return push.apply(this, a); };
      console.log(JSON.stringify(lineCells(0.5, 0.5, 3.2, 1.9)));`;
    const run = Bun.spawnSync(["bun", "-e", script], { timeout: 10000 });
    expect(run.exitCode).toBe(0);
    expect(lineCells(0, 0, 3, 1)).toHaveLength(4);
  });

  test("fog of war shows the same cells as merging every viewer's own field", () => {
    const wall = (c: number, r: number) => c < 0 || r < 0 || c >= 60 || r >= 45 || (c * 7 + r * 13) % 11 === 0;
    const grid = { cols: 60, rows: 45, cell: 16, opaque: wall };
    const fog = new FogOfWar(grid);
    for (let step = 0; step < 6; step++) {
      const viewers = Array.from({ length: 9 }, (_, i) => ({ x: ((i * 131 + step * 57) % 1100) - 60, y: ((i * 77 + step * 31) % 800) - 40, radius: 20 + i * 24, ...(i % 3 === 0 ? { facing: i, fov: 1.5 } : {}) }));
      const want = new Uint8Array(60 * 45);
      for (const v of viewers) visibilityField(grid, v.x, v.y, v.radius, v).forEach((on, i) => on && (want[i] = 1));
      fog.update(viewers);
      expect(Array.from(fog.visible)).toEqual(Array.from(want));
    }
  });
});

test("off() removes a listener added with once()", () => {
  const e = new Emitter<{ hit: [] }>();
  let n = 0;
  const fn = () => void n++;
  e.once("hit", fn);
  e.off("hit", fn);
  e.emit("hit");
  expect(n).toBe(0);
  expect(e.count("hit")).toBe(0);
});

describe("combat", () => {
  test("an infinite hit on an immune or armoured target never makes its health NaN", () => {
    const immune = new Health({ max: 10, resist: { fire: 0 } });
    expect(immune.take(Infinity, "fire")).toBe(0);
    expect([immune.hp, immune.alive]).toEqual([10, true]);
    const plated = new Health({ max: 10, armour: 5, absorb: 0 });
    plated.take(Infinity);
    expect([plated.hp, plated.armour, plated.dead]).toEqual([0, 5, true]);
  });

  test("a shot fired from an impact handler does not take over the projectile that hit", () => {
    const world = new CombatWorld2D();
    world.add({ x: 50, y: 0, radius: 5, team: "b", health: new Health(100) });
    const shots = new Projectiles2D(world);
    let child: unknown = null;
    world.on("impact", (r) => {
      child ??= shots.fire({ x: r.hit.x, y: 100, angle: 0, speed: 10, range: 100, damage: 1, tag: "fragment" });
    });
    const shell = shots.fire({ x: 0, y: 0, angle: 0, speed: 1000, range: 500, damage: 10, tag: "shell" });
    const [hit] = shots.update(0.1);
    expect(hit!.projectile).toBe(shell);
    expect(hit!.projectile.tag).toBe("shell");
    expect(child).not.toBe(shell);
  });

  test("two point-blank shots in one step report their own projectiles", () => {
    const world = new CombatWorld2D();
    world.add({ x: 10, y: 0, radius: 5, team: "b", health: new Health(100) });
    const shots = new Projectiles2D(world);
    const fire = (damage: number) => shots.fire({ x: 0, y: 0, angle: 0, speed: 1000, range: 500, damage, age: 0.05 });
    fire(1);
    fire(2);
    expect(shots.update(0.01).map((i) => i.projectile.damage)).toEqual([1, 2]);
    // Spent projectiles return to the pool afterwards.
    fire(3);
    shots.update(0.01);
    expect(shots.items.length).toBe(2);
  });
});

describe("physics", () => {
  test("a mask of everything but one layer leaves out that layer only", async () => {
    const world = new PhysicsWorld(await loadWasmPhysics(wasm, 100), [0, 0]);
    const body = world.createBody({ kind: "static", x: 100, y: 0 });
    world.createCollider(body, { shape: { circle: 10 }, layers: 1 });
    const high = world.createBody({ kind: "static", x: 200, y: 0 });
    world.createCollider(high, { shape: { circle: 10 }, layers: 2 });
    world.step(1 / 60);
    const hit = (mask?: number) => world.raycast(0, 0, 1, 0, 1000, mask)?.body ?? null;
    expect(hit()).toBe(body);
    expect(hit(1)).toBe(body);
    expect(hit(~1)).toBe(high);
    expect(hit(~1 >>> 0)).toBe(high);
    expect(hit(~3)).toBeNull();
    world.destroy();
  });

  test("calls on a destroyed world do nothing and cannot reach its siblings", async () => {
    const first = await loadWasmPhysics(wasm, 100);
    const a = new PhysicsWorld(first, [0, 0]);
    const b = new PhysicsWorld(first.fork(100), [0, 0]);
    const id = a.createBody({ x: 5, y: 5 });
    a.destroy();
    const other = b.createBody({ x: 7, y: 9 });
    a.setPosition(id, 500, 500);
    a.setVelocity(id, 1e6, 0);
    expect(a.getBody(id)).toBeNull();
    expect(a.bodyCount).toBe(0);
    expect(a.step(1 / 60)).toEqual([]);
    b.step(1 / 60);
    expect(b.state(other)).toMatchObject({ x: 7, y: 9 });
    expect(b.bodyCount).toBe(1);
    first.destroy();
    b.destroy();
  });
});

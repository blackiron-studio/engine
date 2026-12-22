// Regressions found by the 0.32 audit in the scene tree and its nodes.
import { beforeAll, describe, expect, test } from "bun:test";
import { App } from "../src/app/app.ts";
import { defineSprite, resetSpriteRegistry } from "../src/art/index.ts";
import { TsKernel } from "../src/kernel/ts.ts";
import { FakeRenderer } from "../src/render/fake.ts";
import {
  AnimationPlayer, Area2D, Button, LightLayer, LightOccluder2D, Node, Node2D, ParticleEmitter, Rig2D, RigidBody2D, Scene, Sprite, TileMap,
} from "../src/scene/index.ts";
import type { RigClip } from "../src/scene/rig.ts";

beforeAll(() => {
  resetSpriteRegistry();
  defineSprite("dot", { w: 4, h: 4 }, (p) => p.rect(0, 0, 4, 4, "#fff"));
  defineSprite("tile", { w: 16, h: 16, origin: [0, 0] }, (p) => p.rect(0, 0, 16, 16, "#fff"));
  defineSprite("plank", { w: 100, h: 100, origin: [0, 0] }, (p) => p.rect(0, 0, 100, 100, "#fff"));
});

/** The recording renderer with a kernel, so batches and emitters take the path they take in a game. */
class KernelRenderer extends FakeRenderer {
  readonly kernel = new TsKernel({ maxQuads: 256 });
  culls: { x: number; y: number; w: number; h: number }[] = [];
  emitters: { dt: number; ex: number; ey: number }[] = [];
  drawBatch(_id: number, _a: number, _t: number, cull: { x: number; y: number; w: number; h: number } | null): void {
    if (cull) this.culls.push(cull);
  }
  drawParticles(_id: number, dt: number, _on: boolean, ex: number, ey: number): void {
    this.emitters.push({ dt, ex, ey });
  }
}

async function appWith(scene: Scene, renderer?: FakeRenderer): Promise<App> {
  const app = await App.create({ headless: true, renderer, config: { seed: 1, viewport: { width: 640, height: 360 }, fps: false } });
  app.scenes.change(scene);
  app.frame(1 / 60);
  return app;
}

describe("node lifecycle", () => {
  test("a node added to an already readied branch while the scene starts is still readied, once", async () => {
    let ready = 0;
    class Late extends Node { override ready(): void { ready++; } }
    class Hud extends Node { override ready(): void { this.scene!.world.add(new Late()); } }
    class Sibling extends Node { override ready(): void { this.parent!.add(new Late()); } }
    const scene = new Scene();
    scene.ui.add(new Hud());
    scene.world.add(new Sibling());
    const app = await appWith(scene);
    expect(ready).toBe(2);
    app.destroy();
  });

  test("a scene that moves on from its own ready does not start its children afterwards", async () => {
    let ready = 0;
    class Child extends Node { override ready(): void { ready++; } }
    const next = new Scene();
    class Loader extends Scene {
      constructor() { super(); this.world.add(new Child()); }
      override ready(): void { this.app.scenes.change(next); }
    }
    const app = await appWith(new Loader());
    expect(ready).toBe(0);
    expect(app.scene).toBe(next);
    expect(app.scenes.depth).toBe(1);
    app.destroy();
  });

  test("a press that starts on the world is released to the world even over a button", async () => {
    const seen: string[] = [];
    class Play extends Scene {
      override onPointerDown(): void { seen.push("down"); }
      override onPointerUp(): void { seen.push("up"); }
    }
    const scene = new Play();
    const pressed: string[] = [];
    scene.ui.add(new Button("Menu", 0, 0, 80, 40, { onPress: () => pressed.push("menu") }));
    const app = await appWith(scene);
    app.pointer.handleDown(300, 200); app.frame(1 / 60);
    app.pointer.handleMove(20, 20); app.pointer.handleUp(20, 20); app.frame(1 / 60);
    expect(seen).toEqual(["down", "up"]);
    expect(pressed).toEqual([]);
    // A press the button took is still the button's alone.
    app.pointer.handleDown(20, 20); app.frame(1 / 60);
    app.pointer.handleUp(20, 20); app.frame(1 / 60);
    expect(seen).toEqual(["down", "up"]);
    expect(pressed).toEqual(["menu"]);
    app.destroy();
  });
});

describe("tile maps", () => {
  const map = () => new TileMap({ data: Array.from({ length: 40 }, () => new Array(100).fill(1)), tileSize: 16, tiles: { 1: "tile" }, solid: [1], occlude: true });

  test("a scaled map culls in its own units", async () => {
    const r = new KernelRenderer(640, 360);
    const scene = new Scene();
    const m = scene.world.add(map());
    m.scale = 2;
    scene.camera.x = 2000; scene.camera.y = 600;
    const app = await appWith(scene, r);
    const c = r.culls[r.culls.length - 1];
    // World 1680..2320 is 840..1160 in the map.
    expect(c.x).toBeLessThanOrEqual(840); expect(c.x + c.w).toBeGreaterThanOrEqual(1160);
    expect(c.w).toBeLessThan(400);
    app.destroy();
  });

  test("a scaled map without a kernel draws the tiles on screen", async () => {
    const scene = new Scene();
    const m = scene.world.add(map());
    m.scale = 2;
    scene.camera.x = 2000; scene.camera.y = 600;
    const app = await appWith(scene);
    const xs = (app.renderer as FakeRenderer).spritesNamed("tile").map((s) => s.x);
    expect(Math.min(...xs)).toBeLessThanOrEqual(840);
    expect(Math.max(...xs) + 16).toBeGreaterThanOrEqual(1160);
    app.destroy();
  });

  test("a strong camera shake does not uncover the map's edge tiles", async () => {
    const r = new KernelRenderer(640, 360);
    const scene = new Scene();
    scene.world.add(map());
    scene.camera.x = 800; scene.camera.y = 320;
    const app = await appWith(scene, r);
    scene.camera.shake(60, 10);
    let worst = 0;
    for (let i = 0; i < 30; i++) {
      app.frame(1 / 60);
      const c = r.culls[r.culls.length - 1];
      const left = -scene.cameraMatrix[4];
      worst = Math.max(worst, c.x - left, left + 640 - (c.x + c.w));
    }
    expect(worst).toBeLessThanOrEqual(0);
    app.destroy();
  });

  test("removing a map or an occluder takes its shadows with it", async () => {
    const scene = new Scene();
    const m = scene.world.add(map());
    const early = scene.world.add(new LightOccluder2D({ w: 10, h: 10 }));
    const app = await appWith(scene);
    // The light layer arrives after both, and registers them itself.
    const layer = scene.world.add(new LightLayer());
    expect(layer.occluders.size).toBe(2);
    m.destroy(); early.destroy();
    expect(layer.occluders.size).toBe(0);
    app.destroy();
  });
});

describe("particles", () => {
  test("a burst right after adding an emitter spawns at the emitter", async () => {
    const r = new KernelRenderer(640, 360);
    const scene = new Scene();
    scene.camera.x = 1000; scene.camera.y = 1000;
    const app = await appWith(scene, r);
    const at: number[][] = [];
    const burst = r.kernel.burst.bind(r.kernel);
    r.kernel.burst = (id, n, x, y) => { at.push([n, x, y]); burst(id, n, x, y); };
    const parent = scene.world.add(new Node2D(900, 0));
    parent.add(new ParticleEmitter({ life: [1, 1], speed: [0, 0] }, 50, 980)).burst(5, 10, 0);
    app.frame(1 / 60);
    expect(at).toEqual([[5, 960, 980]]);
    app.destroy();
  });

  test("an emitter shown again does not replay the time and bursts it missed", async () => {
    const r = new KernelRenderer(640, 360);
    const scene = new Scene();
    const e = scene.world.add(new ParticleEmitter({ rate: 10, life: [0.5, 1], speed: [0, 0] }));
    const app = await appWith(scene, r);
    let bursts = 0;
    r.kernel.burst = () => { bursts++; };
    e.visible = false;
    for (let i = 0; i < 600; i++) { if (i < 100) e.burst(1); app.frame(1 / 60); }
    e.visible = true;
    e.burst(1);
    app.frame(1 / 60);
    expect(bursts).toBe(1);
    expect(r.emitters[r.emitters.length - 1].dt).toBeLessThanOrEqual(0.25);
    app.destroy();
  });
});

describe("animation", () => {
  test("a sound or call at time zero fires when a clip starts", () => {
    const seen: string[] = [];
    const p = new AnimationPlayer();
    p.playSound = (n) => seen.push(n);
    p.define("swing", { length: 0.2, sounds: { keys: [[0, "whoosh"], [0.1, "hit"]] } });
    p.play("swing");
    for (let i = 0; i < 20; i++) p.update(1 / 60);
    expect(seen).toEqual(["whoosh", "hit"]);
  });

  test("a call that plays another clip is not overwritten by the clip it left", () => {
    const target = { v: 0 };
    const p = new AnimationPlayer();
    p.define("a", { length: 0.1, loop: true, properties: [{ target, property: "v", keys: [[0, 1], [0.1, 1]] }], calls: { keys: [[0.1, () => p.play("b")]] } });
    p.define("b", { length: 1, properties: [{ target, property: "v", keys: [[0, 7], [1, 7]] }] });
    p.play("a");
    for (let i = 0; i < 6 && p.playing === "a"; i++) p.update(1 / 60 + 1e-3);
    expect(p.playing).toBe("b");
    expect(target.v).toBe(7);
  });

  test("a looping rig clip's last event is not lost when a step crosses the loop", () => {
    const rig = new Rig2D({ template: "humanoid", parts: {} } as never);
    const clip: RigClip = { name: "spin", duration: 0.45, loop: true, pose: () => {}, events: [{ at: 0.99, name: "step" }] };
    let steps = 0;
    rig.onEvent = () => steps++;
    rig.play(clip);
    for (let i = 0; i < 60; i++) rig.update(0.045 * 0.9);
    // 60 steps cover 5.4 cycles.
    expect(steps).toBe(5);
  });
});

describe("sprites and physics", () => {
  test("a rotated sprite is drawn while any corner is on screen", async () => {
    const scene = new Scene();
    const app = await appWith(scene);
    app.draw.beginFrame();
    (app.renderer as FakeRenderer).begin(0);
    app.draw.beginLayer([1, 0, 0, 1, 0, 0], { x: 0, y: 0, w: 640, h: 360 });
    // Turned an eighth back, the 100-unit square reaches 141 units to the right.
    app.draw.sprite("plank", -120, 100, { rot: -Math.PI / 4 });
    expect((app.renderer as FakeRenderer).spritesNamed("plank").length).toBe(1);
    app.destroy();
  });

  test("a body destroyed inside an area stops overlapping it", async () => {
    const wasm = await Bun.file(new URL("../src/kernel/physics.wasm", import.meta.url)).arrayBuffer();
    const app = await App.create({ headless: true, config: { fps: false, seed: 1 } });
    await app.enablePhysics({ wasm, gravity: [0, 0] });
    const scene = new Scene();
    app.scenes.change(scene);
    const area = scene.world.add(new Area2D({ shape: { circle: 50 } }));
    const body = scene.world.add(new RigidBody2D({ shape: { circle: 10 } }));
    for (let i = 0; i < 3; i++) app.frame(1 / 60);
    expect(area.overlapping).toEqual([body]);
    body.destroy();
    for (let i = 0; i < 3; i++) app.frame(1 / 60);
    expect(area.overlapping).toEqual([]);
    app.destroy();
  });

  test("ySort keeps child order for ties and follows moves", async () => {
    const scene = new Scene();
    const yard = scene.world.add(new Node2D());
    yard.ySort = true;
    const [a, b, c] = ["a", "b", "c"].map((n, i) => { const s = yard.add(new Sprite("dot", 100 + i, 50)); s.name = n; return s; });
    const app = await appWith(scene);
    const order = () => { app.frame(1 / 60); return (app.renderer as FakeRenderer).spritesNamed("dot").map((s) => s.transform[4] - scene.cameraMatrix[4] - 100); };
    expect(order()).toEqual([0, 1, 2]);
    a.y = 60; expect(order()).toEqual([1, 2, 0]);
    a.y = 50; expect(order()).toEqual([0, 1, 2]);
    b.zIndex = 1; expect(order()).toEqual([0, 2, 1]);
    // One child swapped for another, that held the same place under another parent.
    const other = scene.world.add(new Node2D());
    other.ySort = true;
    for (let i = 0; i < 3; i++) other.add(new Sprite("tile", 9000, 0));
    app.frame(1 / 60);
    const d = other.children[2] as Sprite;
    d.sprite = "dot"; d.x = 105; d.y = 50;
    c.destroy(); yard.add(d);
    expect(order()).toEqual([0, 5, 1]);
    d.y = NaN; order();
    app.destroy();
  });
});

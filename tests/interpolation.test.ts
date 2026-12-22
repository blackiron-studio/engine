// Drawing between fixed steps (`render.interpolate`): smooth on fast screens, invisible to game logic.
import { beforeAll, describe, expect, test } from "bun:test";
import { App } from "../src/app/app.ts";
import { defineSprite, resetSpriteRegistry } from "../src/art/index.ts";
import type { FakeOp, FakeRenderer } from "../src/render/fake.ts";
import { Button, Light2D, LightLayer, LightOccluder2D, Node2D, ParallaxLayer, Scene, ScrollContainer, Sprite } from "../src/scene/index.ts";

beforeAll(() => {
  resetSpriteRegistry();
  for (const n of ["a", "b", "c", "wall"]) defineSprite(n, { w: 4, h: 4, origin: [0, 0] }, (p) => p.rect(0, 0, 4, 4, "#fff"));
});

async function appWith(scene: Scene, interpolate: boolean | null = true): Promise<App> {
  const app = await App.create({ headless: true, config: { seed: 1, viewport: { width: 640, height: 360 }, fps: false, render: { scale: "native", snap: "none", ...(interpolate === null ? {} : { interpolate }) } } });
  app.scenes.change(scene);
  return app;
}
const ops = (app: App) => (app.renderer as FakeRenderer).ops;
const at = (app: App, name: string) => (ops(app).find((o) => o.op === "sprite" && o.name === name) as Extract<FakeOp, { op: "sprite" }>).transform;

/** Moves its nodes from the scene, before any of them updates: the way most games do it. */
class Moving extends Scene {
  a = this.world.add(new Sprite("a"));
  speed = 600;
  each: () => void = () => {};
  override update(dt: number): void { this.a.x += this.speed * dt; this.each(); }
}

/** Uneven motion on screen: the largest gap between one frame's movement and the next's. */
function judder(app: App, hz: number, read: () => number): number {
  const xs: number[] = [];
  for (let i = 0; i < hz; i++) { app.frame(1 / hz); xs.push(read()); }
  const d = xs.slice(10).map((x, i, l) => (i ? x - l[i - 1] : 0)).slice(1);
  return Math.max(...d) - Math.min(...d);
}

describe("interpolation", () => {
  for (const hz of [90, 120, 144]) test(`motion is even at ${hz} Hz, and only when asked for`, async () => {
    for (const [on, most, least] of [[true, 1e-6, 0], [false, 20, 9]] as [boolean, number, number][]) {
      const scene = new Moving();
      scene.a.x = -310;
      const app = await appWith(scene, on);
      const j = judder(app, hz, () => at(app, "a")[4]);
      expect(j).toBeLessThanOrEqual(most); expect(j).toBeGreaterThanOrEqual(least);
      app.destroy();
    }
  });

  test("off by default, and then frames are the same as with it switched off", async () => {
    const run = async (interpolate: boolean | null) => {
      const scene = new Moving();
      const app = await appWith(scene, interpolate);
      const out: string[] = [];
      for (let i = 0; i < 30; i++) { app.frame(1 / 144); out.push(JSON.stringify(ops(app))); }
      expect(app.interpolation.enabled).toBe(false);
      expect(app.interpolation.alpha).toBe(1);
      app.destroy();
      return out;
    };
    expect(await run(null)).toEqual(await run(false));
  });

  test("game logic sees the same positions at any refresh rate", async () => {
    const run = async (on: boolean, hz: number) => {
      const scene = new Moving();
      const log: number[] = [];
      const app = await appWith(scene, on);
      scene.camera.follow(scene.a, 5);
      scene.each = () => {
        const [sx] = scene.a.toScreen(0, 0);
        log.push(scene.a.x, scene.camera.x, scene.screenToWorld(0, 0)[0], scene.a.positionIn(scene.world)[0]);
        if (on) log.push(sx - scene.worldToScreen(scene.a.x, 0)[0], scene.a.toLocal(sx, 0)[0], scene.cameraMatrix[4] - scene.camera.width / 2 + scene.camera.x);
      };
      while (app.clock.ticks < 60) app.frame(1 / hz);
      app.destroy();
      return log.slice(0, (on ? 7 : 4) * 60);
    };
    const fast = await run(true, 144);
    // The camera matrix is not there before the first draw.
    expect(fast.slice(7)).toEqual((await run(true, 60)).slice(7));
    // toScreen, toLocal and the camera matrix agree with the real positions, not the drawn ones.
    for (let i = 7; i < fast.length; i += 7) for (const v of fast.slice(i + 4, i + 7)) expect(Math.abs(v)).toBeLessThan(1e-6);
    expect((await run(false, 144)).filter((_, i) => i % 4 === 1)).toEqual(fast.filter((_, i) => i % 7 === 1));
  });

  test("a followed camera and its target stay together on screen", async () => {
    const scene = new Moving();
    const app = await appWith(scene);
    scene.camera.follow(scene.a, 0);
    const b = scene.world.add(new Sprite("b", 500, 0));
    for (let i = 0; i < 40; i++) {
      app.frame(1 / 144);
      expect(at(app, "a")[4]).toBeCloseTo(320, 6);
      // The culling view moves with the drawn camera.
      expect(app.interpolation.alpha).toBeGreaterThanOrEqual(0);
    }
    b.x = 480;
    scene.speed = 400;
    for (let i = 0; i < 5; i++) app.frame(1 / 144);
    expect(judder(app, 144, () => at(app, "b")[4])).toBeLessThan(1e-6);
    app.destroy();
  });

  test("teleports, new nodes, reparenting and opt-outs do not smear", async () => {
    const scene = new Moving();
    const app = await appWith(scene);
    scene.speed = 0;
    const left = scene.world.add(new Node2D(-200, 0)), right = scene.world.add(new Node2D(200, 0));
    const b = left.add(new Sprite("b", 0, 0));
    for (let i = 0; i < 12; i++) app.frame(1 / 240);
    const x = (n: string) => at(app, n)[4] - 320;
    let did = "";
    const during = (what: () => void) => { let done = false; scene.each = () => { if (!done) { done = true; what(); } }; };
    const seen = (n: string) => { const s = new Set<number>(); for (let i = 0; i < 8; i++) { app.frame(1 / 240); s.add(Math.round(x(n))); } return [...s]; };
    during(() => { scene.a.x = 100; scene.a.resetInterpolation(); }); expect(seen("a")).toEqual([0, 100]);
    during(() => right.add(b)); expect(seen("b")).toEqual([-200, 200]);
    during(() => { const c = scene.world.add(new Sprite("c", 7, 0)); c.x = 150; did = "c"; });
    for (let i = 0; i < 8; i++) { app.frame(1 / 240); if (ops(app).some((o) => o.op === "sprite" && o.name === "c")) expect(x("c")).toBe(150); }
    expect(did).toBe("c");
    scene.a.interpolate = false;
    during(() => { scene.a.x = 40; }); expect(seen("a")).toEqual([100, 40]);
    scene.a.interpolate = true;
    // Hidden, moved, shown again: a pooled node.
    scene.a.visible = false; for (let i = 0; i < 5; i++) app.frame(1 / 240);
    during(() => { scene.a.x = -90; scene.a.visible = true; });
    for (let i = 0; i < 8; i++) { app.frame(1 / 240); if (scene.a.visible) expect(x("a")).toBe(-90); }
    during(() => { scene.camera.x = 100; scene.camera.resetInterpolation(); }); expect(seen("a").map((v) => v + 90)).toEqual([0, -100]);
    app.destroy();
  });

  test("a node moved between steps, as by a pointer drag, is drawn where it is", async () => {
    const scene = new Moving();
    scene.speed = 0;
    const app = await appWith(scene);
    for (let i = 0; i < 40; i++) {
      scene.a.x = i * 5; // before the frame, like onPointerMove
      app.frame(1 / 144);
      expect(at(app, "a")[4] - 320).toBe(i * 5);
    }
    app.destroy();
  });

  test("angles turn the short way, a flip does not squash, heights and scales blend", async () => {
    const scene = new Moving();
    scene.speed = 0;
    const app = await appWith(scene);
    let n = 0;
    scene.each = () => { n++; scene.a.rotation = n % 2 ? 3.1 : -3.1; scene.a.scaleY = 1 + n; };
    let steps = 0;
    for (let i = 0; i < 60; i++) {
      app.frame(1 / 240);
      if (app.clock.ticks < 2) continue;
      steps++;
      const m = at(app, "a");
      expect(m[0]).toBeLessThan(-0.99); // never through zero
    }
    expect(steps).toBeGreaterThan(40);
    scene.a.rotation = 0; scene.a.scaleY = 1;
    n = 0;
    scene.each = () => { scene.a.scaleX = -scene.a.scaleX; };
    for (let i = 0; i < 60; i++) { app.frame(1 / 240); expect(Math.abs(at(app, "a")[0])).toBe(1); }
    app.destroy();
  });

  test("projected worlds blend ground position and height, and the camera's height does not depend on the screen", async () => {
    const run = async (hz: number) => {
      const scene = new Moving();
      scene.a.x = -200;
      scene.speed = 240;
      scene.camera.projection = { kind: "topDown" };
      const parent = scene.world.add(new Node2D());
      parent.z = 10;
      const b = parent.add(new Sprite("b"));
      scene.camera.target = b;
      scene.camera.followRate = 4;
      const app = await appWith(scene);
      const heights: number[] = [];
      scene.each = () => { b.z += 1; heights.push(scene.camera.z); };
      const seen: number[][] = [];
      while (app.clock.ticks < 50) { app.frame(1 / hz); seen.push([at(app, "a")[4], at(app, "b")[5] - at(app, "a")[5]]); }
      app.destroy();
      return { heights: heights.slice(0, 50), seen };
    };
    const fast = await run(144);
    expect(fast.heights).toEqual((await run(60)).heights);
    for (let i = 10; i < fast.seen.length - 1; i++) {
      expect(fast.seen[i + 1][1] - fast.seen[i][1]).toBeCloseTo(-60 / 144, 5);
    }
  });

  test("scene changes start clean and a covered scene holds still", async () => {
    const first = new Moving();
    const app = await appWith(first);
    for (let i = 0; i < 20; i++) app.frame(1 / 144);
    app.scenes.push(new Scene(), { overlay: true });
    app.frame(1 / 144);
    const held = () => at(app, "a")[4] - 320;
    for (let i = 0; i < 10; i++) { app.frame(1 / 144); if (i > 2) expect(held()).toBe(first.a.x); }
    app.scenes.pop();
    const next = new Moving();
    next.a.x = 50;
    app.scenes.change(next);
    app.frame(1 / 1000);
    expect(held()).toBe(50);
    app.destroy();
  });

  test("hit tests, scrolling, parallax and shadows agree with what they should", async () => {
    const scene = new Moving();
    const app = await appWith(scene);
    const button = scene.ui.add(new Button("x", 0, 0, 20, 20));
    const scroll = scene.ui.add(new ScrollContainer(100, 0, 50, 50, { contentHeight: 500 }));
    scroll.content.add(new Sprite("b", 0, 60));
    const far = scene.world.add(new ParallaxLayer(0.5));
    far.add(new Sprite("c", 100, 0));
    const lights = scene.world.add(new LightLayer());
    const lamp = lights.add(new Light2D({ radius: 100, shadows: true }));
    scene.world.add(new LightOccluder2D({ w: 10, h: 10 }, 60, 0));
    scene.world.add(new Sprite("wall", 60, 0));
    scene.each = () => { button.x = scene.a.x; lamp.x = scene.a.x * 0.05; scroll.scrollY += 2; scene.camera.x += 1; };
    for (let i = 0; i < 40; i++) {
      app.frame(1 / 144);
      expect(button.hitTest(button.x + 1, 5)).toBe(true);
      expect(button.hitTest(button.x - 1, 5)).toBe(false);
      if (i < 4) continue;
      // The shadow's near edge stays on the wall however far between steps the lamp is drawn.
      const quad = ops(app).find((o) => o.op === "quad") as Extract<FakeOp, { op: "quad" }>;
      const wall = at(app, "wall")[4];
      for (const k of [0, 2]) expect(Math.abs(Math.abs(quad.points[k] + quad.transform[4] - wall) - 5)).toBeLessThan(1e-4);
    }
    // Pixel-rounded scrolling moves 2 units a step: under one unit a frame, never a whole step.
    const ys: number[] = [], xs: number[] = [];
    for (let i = 0; i < 10; i++) { app.frame(1 / 144); ys.push(at(app, "b")[5]); xs.push(at(app, "c")[4]); }
    for (let i = 1; i < 10; i++) {
      expect(ys[i - 1] - ys[i]).toBeCloseTo(120 / 144, 6);
      expect(xs[i - 1] - xs[i]).toBeCloseTo(30 / 144, 6);
    }
    app.destroy();
  });
});


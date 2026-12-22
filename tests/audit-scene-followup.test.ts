// The first audit's suspected bugs that turned out to be real.
import { beforeAll, describe, expect, test } from "bun:test";
import { App } from "../src/app/app.ts";
import { defineSprite, resetSpriteRegistry } from "../src/art/index.ts";
import { TsKernel } from "../src/kernel/ts.ts";
import { Canvas2DRenderer } from "../src/render/canvas2d.ts";
import { FakeRenderer } from "../src/render/fake.ts";
import { defaultPost } from "../src/render/types.ts";
import { memoryBackend } from "../src/save/store.ts";
import { Node2D, ParticleEmitter, Scene, TouchControls } from "../src/scene/index.ts";
import { createSettings } from "../src/shell/index.ts";

beforeAll(() => { resetSpriteRegistry(); defineSprite("dot", { w: 4, h: 4 }, (p) => p.rect(0, 0, 4, 4, "#fff")); });

async function appWith(scene: Scene, renderer?: FakeRenderer): Promise<App> {
  const app = await App.create({ headless: true, renderer, config: { seed: 1, viewport: { width: 640, height: 360 }, fps: false } });
  app.scenes.change(scene);
  app.frame(1 / 60);
  return app;
}

class KernelRenderer extends FakeRenderer {
  readonly kernel = new TsKernel({ maxQuads: 256 });
  drawParticles(): void {}
}

describe("a burst before the emitter joins a scene", () => {
  for (const [name, make] of [["kernel", () => new KernelRenderer(640, 360)], ["script", () => undefined]] as const) test(`is played where the emitter lands (${name})`, async () => {
    const r = make();
    const scene = new Scene();
    const app = await appWith(scene, r);
    const at: number[][] = [];
    if (r) { const burst = r.kernel.burst.bind(r.kernel); r.kernel.burst = (id, n, x, y) => { at.push([n, x, y]); burst(id, n, x, y); }; }
    const e = new ParticleEmitter({ life: [1, 1], speed: [0, 0], size: [1, 1] }, 30, 40);
    e.burst(5, 2, 0);
    expect(e.count).toBe(5);
    scene.world.add(new Node2D(100, 0)).add(e);
    app.frame(1 / 60);
    expect(e.count).toBe(5);
    if (r) expect(at).toEqual([[5, 132, 40]]);
    else expect((app.renderer as FakeRenderer).ops.filter((o) => o.op === "rect").map((o) => (o as { x: number }).x + 0.5 - 132).every((d) => Math.abs(d) <= 1)).toBe(true);
    app.destroy();
  });
});

describe("two Settings on one App", () => {
  const FONT = { family: "Test", size: 20 };
  test("text scale does not compound and reset finds the game's own keys", async () => {
    const app = await appWith(new Scene());
    app.setTheme({ font: FONT });
    app.input.map({ jump: "Space" });
    const backend = memoryBackend();
    const a = createSettings(app, { backend });
    a.set({ textScale: 1.2 }); a.rebind("jump", ["KeyJ"]);
    const size = () => (app.theme.font as { size: number }).size;
    expect(size()).toBe(24);
    const b = createSettings(app, { backend });
    expect(size()).toBe(24);
    expect(b.defaultBindingsOf("jump")).toEqual(["Space"]);
    b.set({ textScale: 1 });
    expect(size()).toBe(20);
    b.resetBindings();
    expect(app.input.bindingsOf("jump")).toEqual(["Space"]);
    app.destroy();
  });

  test("a font or keys the game sets later are kept", async () => {
    const app = await appWith(new Scene());
    app.setTheme({ font: FONT });
    app.input.map({ jump: "Space" });
    const s = createSettings(app, { backend: memoryBackend() });
    s.set({ textScale: 1.2 });
    app.setTheme({ font: { family: "Other", size: 30 } });
    s.set({ muted: true });
    expect(app.theme.font).toEqual({ family: "Other", size: 36 });
    app.input.map({ jump: "KeyK" });
    expect(createSettings(app, { backend: memoryBackend() }).defaultBindingsOf("jump")).toEqual(["KeyK"]);
    app.destroy();
  });
});

describe("touch controls let go", () => {
  const held = async () => {
    const scene = new Scene();
    const hud = scene.ui.add(new Node2D());
    const pad = hud.add(new TouchControls({ always: true, buttons: [{ action: "fire", label: "F" }] }));
    const app = await appWith(scene);
    app.pointer.handleDown(640 - 48 * 1.2, 360 - 48 * 1.2, 0, 1, "touch");
    app.frame(1 / 60);
    expect(app.input.isDown("fire")).toBe(true);
    return { app, scene, hud, pad };
  };
  const cases: [string, (h: Awaited<ReturnType<typeof held>>) => void, (h: Awaited<ReturnType<typeof held>>) => void][] = [
    ["hidden", (h) => { h.pad.visible = false; }, (h) => { h.pad.visible = true; }],
    ["on a hidden HUD", (h) => { h.hud.visible = false; }, (h) => { h.hud.visible = true; }],
    ["paused", (h) => { h.pad.paused = true; }, (h) => { h.pad.paused = false; }],
    ["on a paused HUD", (h) => { h.hud.paused = true; }, (h) => { h.hud.paused = false; }],
    ["in a paused scene", (h) => { h.scene.paused = true; }, (h) => { h.scene.paused = false; }],
    ["on a HUD hidden and paused at once", (h) => { h.hud.visible = false; h.hud.paused = true; }, (h) => { h.hud.visible = true; h.hud.paused = false; }],
    ["under an overlay", (h) => { h.app.scenes.push(new Scene(), { overlay: true }); }, (h) => { h.app.scenes.pop(); }],
    ["under another screen", (h) => { h.app.scenes.push(new Scene()); }, (h) => { h.app.scenes.pop(); }],
  ];
  for (const [name, off, on] of cases) test(`when ${name}, and take the finger back after`, async () => {
    const h = await held();
    off(h);
    h.app.frame(1 / 60); h.app.frame(1 / 60);
    expect(h.app.input.isDown("fire")).toBe(false);
    on(h);
    h.app.frame(1 / 60);
    expect(h.app.input.isDown("fire")).toBe(true);
    h.app.destroy();
  });
});

describe("Canvas 2D clips", () => {
  test("a clip left open, or closed on another target, does not outlive its pass", () => {
    const previous = globalThis.document;
    const made: { depth: number; low: number; clips: number }[] = [];
    const context = () => {
      const c = { depth: 0, low: 0, clips: 0 };
      made.push(c);
      return new Proxy({}, {
        get: (_t, p) => p === "save" ? () => { c.depth++; } : p === "restore" ? () => { c.low = Math.min(c.low, --c.depth); } : p === "clip" ? () => { c.clips++; } : () => ({ width: 1, addColorStop() {} }),
        set: () => true,
      });
    };
    const canvas = () => { const ctx = context(); return { width: 0, height: 0, getContext: () => ctx }; };
    globalThis.document = { createElement: canvas } as unknown as Document;
    try {
      const r = new Canvas2DRenderer(canvas() as unknown as HTMLCanvasElement, 320, 240);
      for (let i = 0; i < 10; i++) {
        r.begin(0);
        r.setPass("world"); r.clip(0, 0, 10, 10);
        r.setPass("overlay"); r.unclip();
        r.clip(0, 0, 10, 10); // left open
        r.end(defaultPost());
      }
      r.begin(0);
      expect(made.reduce((n, c) => n + c.clips, 0)).toBe(20);
      expect(made.map((c) => c.depth).every((d) => d === 0)).toBe(true);
      expect(made.map((c) => c.low).every((d) => d === 0)).toBe(true);
    } finally { globalThis.document = previous; }
  });
});

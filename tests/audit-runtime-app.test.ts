// Runtime audit: the frame loop, input release and audio across focus and visibility changes.

import { afterEach, describe, expect, test } from "bun:test";
import { App } from "../src/app/app.ts";
import { activeProfiler } from "../src/app/profiler.ts";
import { HeadlessPlatform } from "../src/platform/headless.ts";
import { NativePlatform } from "../src/platform/native.ts";
import { FakeRenderer } from "../src/render/fake.ts";
import type { BlackironHostApi } from "../src/render/native.ts";
import { Button, Scene, TextInput } from "../src/scene/index.ts";

/** Only what the App asks of a host when it is given a renderer and an atlas. */
function nativeApp(): Promise<{ app: App; platform: NativePlatform }> {
  let t = 0;
  const store = new Map<string, string>();
  const host = {
    now: () => t++,
    screen: { width: 640, height: 360, scale: 1, insets: [0, 0, 0, 0] },
    storageGet: (k: string) => store.get(k) ?? null,
    storageSet: (k: string, v: string) => void store.set(k, v),
    storageRemove: (k: string) => void store.delete(k),
  } as unknown as BlackironHostApi;
  const platform = new NativePlatform(host);
  return App.create({ platform, renderer: new FakeRenderer(640, 360), config: { viewport: { width: 640, height: 360 }, fps: false } }).then((app) => ({ app, platform }));
}

const cleanup: (() => void)[] = [];
afterEach(() => {
  for (const fn of cleanup.splice(0).reverse()) fn();
});

describe("frame loop", () => {
  test("stop and start inside a frame leaves one loop, not two", async () => {
    const { app, platform } = await nativeApp();
    cleanup.push(() => app.destroy());
    let scheduled = 0;
    const request = platform.requestFrame.bind(platform);
    platform.requestFrame = (cb) => (scheduled++, request(cb));
    class Restart extends Scene {
      once = true;
      override update(): void {
        if (!this.once) return;
        this.once = false;
        app.stop();
        app.start();
      }
    }
    app.scenes.change(new Restart());
    app.start();
    scheduled = 0;
    platform.fireFrame(1000);
    expect(scheduled).toBe(1);
  });

  test("a scene that throws once does not freeze the game for good", async () => {
    const { app, platform } = await nativeApp();
    cleanup.push(() => app.destroy());
    let updates = 0;
    class Faulty extends Scene {
      override update(): void {
        if (++updates === 1) throw new Error("one bad frame");
      }
    }
    app.scenes.change(new Faulty());
    app.start();
    expect(() => platform.fireFrame(1000)).toThrow("one bad frame");
    platform.fireFrame(1020);
    platform.fireFrame(1040);
    expect(updates).toBeGreaterThan(1);
  });

  test("returning to the foreground resumes only a loop that was running", async () => {
    const { app } = await nativeApp();
    cleanup.push(() => app.destroy());
    const bridge = app.bindHost();
    app.start();
    app.stop();
    bridge.visibility(false);
    bridge.visibility(true);
    expect(app.running).toBe(false);
    app.start();
    bridge.visibility(false);
    expect(app.running).toBe(false);
    bridge.visibility(true);
    expect(app.running).toBe(true);
    // Stopped by the game while hidden: it stays stopped.
    bridge.visibility(false);
    app.stop();
    bridge.visibility(true);
    expect(app.running).toBe(false);
  });

  test("a destroyed app cannot be started again and lets go of the profiler", async () => {
    const { app } = await nativeApp();
    const bridge = app.bindHost();
    app.profiler.enable();
    app.destroy();
    expect(activeProfiler).toBeNull();
    bridge.visibility(false);
    bridge.visibility(true);
    app.start();
    expect(app.running).toBe(false);
  });

  test("destroying an app with cloud saves removes its visibility listener", async () => {
    const live = new Set<unknown>();
    class Watched extends HeadlessPlatform {
      override onVisibility(cb?: unknown): () => void {
        live.add(cb);
        return () => live.delete(cb);
      }
    }
    const app = await App.create({ headless: true, platform: new Watched(), config: { services: { provider: "mock" }, cloud: true } });
    expect(live.size).toBe(1);
    app.destroy();
    expect(live.size).toBe(0);
  });
});

describe("input that never gets its release", () => {
  test("keys and touches held when a native app goes to the background are let go", async () => {
    const { app, platform } = await nativeApp();
    cleanup.push(() => app.destroy());
    const bridge = app.bindHost();
    app.input.map({ run: "KeyW" });
    app.scenes.change(new Scene());
    app.start();
    bridge.key("KeyW", true);
    bridge.pointer("down", 1, 50, 50);
    platform.fireFrame(1000);
    expect(app.input.isDown("run")).toBe(true);
    bridge.visibility(false);
    bridge.visibility(true);
    expect(app.input.isDown("run")).toBe(false);
    expect(app.pointer.down).toBe(false);
    expect(app.pointer.touches.size).toBe(0);
  });

  test("a key held while a text field takes focus is still released", async () => {
    const app = await App.create({ headless: true, config: { fps: false } });
    cleanup.push(() => app.destroy());
    const scene = new Scene();
    app.scenes.change(scene);
    const field = scene.ui.add(new TextInput(0, 0, 100, 20));
    app.input.map({ run: "KeyW" });
    app.keyEvent("KeyW", true);
    app.frame(1 / 60);
    field.focus();
    expect(scene.hasTextFocus).toBe(true);
    app.keyEvent("KeyW", false);
    app.frame(1 / 60);
    expect(app.input.isDown("run")).toBe(false);
  });

  test("a cancelled touch or a lost window does not click the button under it", async () => {
    const app = await App.create({ headless: true, config: { fps: false, viewport: { width: 640, height: 360 } } });
    cleanup.push(() => app.destroy());
    const scene = new Scene();
    app.scenes.change(scene);
    let clicks = 0;
    let ups = 0;
    const button = scene.ui.add(new Button("Buy", 0, 0, 200, 100, { onPress: () => void clicks++ }));
    const onUp = button.onUp.bind(button);
    button.onUp = (inside: boolean) => (ups++, onUp(inside));
    const at: [number, number] = [50, 50];
    app.frame(1 / 60);
    app.hostPointer("down", 1, ...at);
    app.frame(1 / 60);
    expect(button.pressed).toBe(true);
    app.hostPointer("cancel", 1, ...at);
    app.frame(1 / 60);
    expect([clicks, ups, button.pressed, app.pointer.down]).toEqual([0, 1, false, false]);
    app.hostPointer("down", 2, ...at);
    app.frame(1 / 60);
    app.pointer.cancel();
    app.frame(1 / 60);
    expect([clicks, button.pressed]).toEqual([0, false]);
    // A real release still clicks, and a drag on the scene still hears its end when cancelled.
    app.hostPointer("down", 3, ...at);
    app.frame(1 / 60);
    app.hostPointer("up", 3, ...at);
    app.frame(1 / 60);
    expect(clicks).toBe(1);
    let ended = 0;
    scene.onPointerUp = () => void ended++;
    app.hostPointer("down", 4, 400, 300);
    app.frame(1 / 60);
    app.hostPointer("cancel", 4, 400, 300);
    app.frame(1 / 60);
    expect(ended).toBe(1);
  });

  test("macOS swallows keyups while Command is held: releasing Command releases the keys", async () => {
    const g = globalThis as Record<string, unknown>;
    const saved = { window: g.window, document: g.document, navigator: Object.getOwnPropertyDescriptor(globalThis, "navigator") };
    const win = new EventTarget();
    const doc = Object.assign(new EventTarget(), { body: {}, pointerLockElement: null });
    const canvas = Object.assign(new EventTarget(), { style: {}, tabIndex: 0, ownerDocument: doc, parentElement: null, focus() {} });
    const app = await App.create({ headless: true, config: { fps: false } });
    cleanup.push(() => {
      app.destroy();
      g.window = saved.window;
      g.document = saved.document;
      if (saved.navigator) Object.defineProperty(globalThis, "navigator", saved.navigator);
    });
    g.window = win;
    g.document = doc;
    Object.defineProperty(globalThis, "navigator", { value: { platform: "MacIntel" }, configurable: true });
    const inner = app as unknown as { canvas: unknown; attachDom(): void };
    inner.canvas = canvas;
    inner.attachDom();
    const key = (type: string, code: string) => win.dispatchEvent(Object.assign(new Event(type), { code, key: code, repeat: false }));
    app.input.map({ run: "KeyW" });
    key("keydown", "KeyW");
    key("keydown", "MetaLeft");
    // The browser never reports KeyW going up here.
    key("keyup", "MetaLeft");
    expect(app.input.isDown("run")).toBe(false);
    key("keydown", "KeyW");
    expect(app.input.isDown("run")).toBe(true);
  });
});

test("music and effects stop with the loop while the app is hidden, and come back", async () => {
  const calls: string[] = [];
  const { app } = await nativeApp();
  cleanup.push(() => app.destroy());
  (app.audio as unknown as { backend: unknown }).backend = {
    kind: "worklet", unlocked: true, unlock() {}, time: () => 0, command() {}, loadSample: async () => true, destroy() {},
    suspend: () => calls.push("suspend"), resume: () => calls.push("resume"),
  };
  const bridge = app.bindHost();
  app.start();
  bridge.visibility(false);
  bridge.visibility(true);
  expect(calls).toEqual(["suspend", "resume"]);
});

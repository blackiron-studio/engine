// Regressions found by the 0.32 audit in widgets, layout, text fitting, menus and saves.
import { beforeAll, describe, expect, test } from "bun:test";
import { App } from "../src/app/app.ts";
import { defineSprite, resetSpriteRegistry } from "../src/art/index.ts";
import { FakeRenderer } from "../src/render/fake.ts";
import { memoryBackend } from "../src/save/store.ts";
import { Button, Column, Label, Node2D, RichText, Row, Scene, ScrollContainer, Slider, TextInput, Tooltip, ellipsize } from "../src/scene/index.ts";
import { ConfirmScene, ControlsScene, MenuScene, SettingsScene, bindShellActions, createSaveSlots, createSettings } from "../src/shell/index.ts";

const FONT = { family: "Test", size: 10 };

beforeAll(() => {
  resetSpriteRegistry();
  defineSprite("dot", { w: 4, h: 4 }, (p) => p.rect(0, 0, 4, 4, "#fff"));
});

/** The recording renderer, also recording clips the way the kernel applies them: in screen units, one at a time. */
class ClipRenderer extends FakeRenderer {
  clipNow: number[] | null = null;
  log: { clip: number[] | null; color: number }[] = [];
  private t: readonly number[] = [1, 0, 0, 1, 0, 0];
  override begin(c: number): void { super.begin(c); this.log = []; this.clipNow = null; this.t = [1, 0, 0, 1, 0, 0]; }
  override setTransform(m: Parameters<FakeRenderer["setTransform"]>[0]): void { super.setTransform(m); this.t = [...m]; }
  override rect(x: number, y: number, w: number, h: number, color: number, alpha = 1, additive = false): void {
    super.rect(x, y, w, h, color, alpha, additive);
    this.log.push({ clip: this.clipNow, color });
  }
  clip(x: number, y: number, w: number, h: number): void {
    const [a, , , d, e, f] = this.t;
    // As kernel/src/lib.rs does: the corner is clamped to the screen, the size is not.
    this.clipNow = [Math.max(0, a * x + e), Math.max(0, d * y + f), Math.max(1, a * w), Math.max(1, d * h)];
  }
  unclip(): void { this.clipNow = null; }
}

async function appWith(scene: Scene, opts: { renderer?: FakeRenderer; width?: number; height?: number; device?: string; ui?: object } = {}): Promise<App> {
  const app = await App.create({ headless: true, renderer: opts.renderer, device: opts.device, config: { seed: 1, viewport: { width: opts.width ?? 640, height: opts.height ?? 360, scale: opts.device ? "expand" : "fit" }, fps: false, ui: opts.ui } });
  app.scenes.change(scene);
  app.frame(1 / 60);
  return app;
}

function press(app: App, x: number, y: number): void {
  app.pointer.handleDown(x, y); app.frame(1 / 60);
  app.pointer.handleUp(x, y); app.frame(1 / 60);
}

class Fill extends Node2D {
  constructor(readonly color: number, y: number, readonly w0 = 50) { super(0, y); }
  override render(ctx: import("../src/scene/draw.ts").DrawContext): void { ctx.rect(0, 0, this.w0, 10, this.color); }
}

describe("text fields", () => {
  test("removing a focused field gives the keyboard back to the game", async () => {
    const scene = new Scene();
    const app = await appWith(scene);
    const input = scene.ui.add(new TextInput(0, 0, 100, 20));
    input.focus();
    input.destroy();
    expect(scene.activeInput).toBeNull();
    app.input.map({ left: "KeyA" });
    app.keyEvent("KeyA", true);
    expect(app.input.isDown("left")).toBe(true);
    app.destroy();
  });

  test("editing keys treat an emoji as one character and the length limit holds", async () => {
    const input = new TextInput(0, 0, 100, 20, { value: "a😀b", maxLength: 6 });
    input.caret = 3;
    input.key("Backspace", true);
    expect([input.value, input.caret]).toEqual(["ab", 1]);
    input.type("😀");
    input.key("ArrowLeft", true);
    expect(input.caret).toBe(1);
    input.key("Delete", true);
    expect(input.value).toBe("ab");
    input.type("😀😀😀");
    expect(input.value.length).toBeLessThanOrEqual(6);
    expect(() => encodeURIComponent(input.value)).not.toThrow();
  });

  test("clearing a field from code leaves the caret usable", () => {
    const input = new TextInput(0, 0, 100, 20, { value: "hello" });
    input.value = "";
    input.type("hi");
    input.key("Backspace", true);
    expect([input.value, input.caret]).toEqual(["h", 1]);
  });

  test("a key held before a field took focus is still released", async () => {
    const scene = new Scene();
    const app = await appWith(scene);
    app.input.map({ up: "KeyW" });
    app.keyEvent("KeyW", true);
    scene.ui.add(new TextInput(0, 0, 100, 20)).focus();
    app.keyEvent("KeyW", false);
    expect(app.input.isDown("up")).toBe(false);
    app.destroy();
  });
});

describe("scroll containers", () => {
  test("dragging a list does not press the row under the finger, a tap still does", async () => {
    const scene = new Scene();
    const app = await appWith(scene);
    const pressed: number[] = [];
    const scroll = scene.ui.add(new ScrollContainer(0, 0, 200, 100));
    for (let i = 0; i < 20; i++) scroll.content.add(new Button(`${i}`, 0, i * 30, 180, 30, { onPress: () => pressed.push(i) }));
    app.frame(1 / 60);
    app.pointer.handleDown(50, 80); app.frame(1 / 60);
    for (let y = 70; y >= 30; y -= 10) { app.pointer.handleMove(50, y); app.frame(1 / 60); }
    app.pointer.handleUp(50, 30); app.frame(1 / 60);
    expect(scroll.scrollY).toBeGreaterThanOrEqual(50);
    expect(pressed).toEqual([]);
    for (let i = 0; i < 120; i++) app.frame(1 / 60);
    press(app, 50, 50);
    expect(pressed.length).toBe(1);
    app.destroy();
  });

  test("content follows the finger one to one in a scaled UI", async () => {
    const scene = new Scene();
    const app = await appWith(scene);
    scene.ui.scale = 2;
    const scroll = scene.ui.add(new ScrollContainer(0, 0, 200, 100, { contentHeight: 1000 }));
    app.frame(1 / 60);
    app.pointer.handleDown(50, 150); app.frame(1 / 60);
    app.pointer.handleMove(50, 110); app.frame(1 / 60);
    // 40 screen units are 20 units of the doubled UI.
    expect(scroll.scrollY).toBe(20);
    app.destroy();
  });

  test("a list on a hidden page does not scroll", async () => {
    const scene = new Scene();
    const app = await appWith(scene);
    const page = scene.ui.add(new Node2D());
    const scroll = page.add(new ScrollContainer(0, 0, 200, 100, { contentHeight: 1000 }));
    page.visible = false;
    app.pointer.handleMove(20, 20);
    app.pointer.handleWheel(40);
    app.frame(1 / 60);
    expect(scroll.scrollY).toBe(0);
    app.destroy();
  });

  test("a text field inside a list keeps the list clipped", async () => {
    const r = new ClipRenderer(640, 360);
    const scene = new Scene();
    const app = await appWith(scene, { renderer: r });
    const scroll = scene.ui.add(new ScrollContainer(10, 20, 200, 100, { contentHeight: 1000 }));
    // The field hangs over the bottom edge of the list.
    scroll.content.add(new TextInput(0, 90, 100, 30, { value: "x" })).focused = true;
    scroll.content.add(new Fill(0x123456, 140));
    app.frame(1 / 60);
    expect(r.log.find((o) => o.color === 0x123456)?.clip).toEqual([10, 20, 200, 100]);
    const caret = r.log.find((o) => o.color === app.theme.input.caret)!.clip!;
    expect(caret[1] + caret[3]).toBeLessThanOrEqual(120);
    expect(r.clipNow).toBeNull();
    app.destroy();
  });

  test("a list half off the left edge is cut at its own right edge", async () => {
    const r = new ClipRenderer(640, 360);
    const scene = new Scene();
    const app = await appWith(scene, { renderer: r });
    const scroll = scene.ui.add(new ScrollContainer(-150, 0, 200, 100, { contentHeight: 1000 }));
    scroll.content.add(new Fill(0x123456, 0, 200));
    app.frame(1 / 60);
    const c = r.log.find((o) => o.color === 0x123456)!.clip!;
    expect(c[0] + c[2]).toBe(50);
    app.destroy();
  });
});

describe("text", () => {
  test("a tall paragraph stays drawn while part of it is on screen", async () => {
    const scene = new Scene();
    const app = await appWith(scene);
    const label = scene.ui.add(new Label(Array.from({ length: 30 }, (_, i) => `l${i}`).join("\n"), 10, 0, { font: FONT }));
    const drawn = () => { app.frame(1 / 60); return (app.renderer as FakeRenderer).ops.some((o) => o.op === "text"); };
    expect(drawn()).toBe(true);
    label.y = -200; // 360 units tall: more than half still shows.
    expect(drawn()).toBe(true);
    label.y = -500;
    expect(drawn()).toBe(false);
    app.destroy();
  });

  test("an ellipsis never cuts an emoji in half", () => {
    for (const s of ["hi 😀😀😀😀", "👨‍👩‍👧 family", "e\u0301e\u0301e\u0301e\u0301", "👍🏽👍🏽👍🏽"]) {
      for (let w = 1; w < s.length; w++) {
        const out = ellipsize(s, w, (t) => t.length).slice(0, -1);
        const cuts = [...new Intl.Segmenter("en").segment(s)].map((g) => g.index);
        expect(cuts).toContain(out.length);
      }
    }
  });

  test("changing a label's wrap, width or size lays it out again", async () => {
    const scene = new Scene();
    const app = await appWith(scene);
    const label = scene.ui.add(new Label("one two three four five six", 0, 0, { font: FONT }));
    const wide = label.width;
    label.wrap = 60;
    expect(label.width).toBeLessThanOrEqual(60);
    label.wrap = 0;
    label.maxWidth = 80;
    label.overflow = "ellipsis";
    expect(label.width).toBeLessThanOrEqual(80.5);
    label.maxWidth = 0;
    expect(label.width).toBe(wide);
    app.destroy();
  });

  test("rich text re-wraps when its width changes and keeps words in brackets", async () => {
    const scene = new Scene();
    const app = await appWith(scene);
    const rich = scene.ui.add(new RichText("Press [e] to open the [b]door[/b]", 0, 0, { font: FONT }));
    expect(rich.lineCount).toBe(1);
    rich.wrap = 60;
    expect(rich.lineCount).toBeGreaterThan(1);
    app.frame(1 / 60);
    const text = (app.renderer as FakeRenderer).ops.flatMap((o) => (o.op === "text" ? [o.text] : []));
    expect(text).toContain("[e]");
    expect(text.join(" ")).not.toContain("[b]");
    app.destroy();
  });
});

describe("controls", () => {
  test("a stepped slider never passes its maximum", () => {
    const s = new Slider(0, 0, 200, 20, { min: 0, max: 10, step: 4, value: 8 });
    s.nudge(1);
    expect(s.value).toBe(10);
  });

  test("a tooltip goes away with the control it belongs to", async () => {
    const scene = new Scene();
    const app = await appWith(scene);
    const b = scene.ui.add(new Button("Buy", 0, 0, 80, 30));
    const tip = scene.ui.add(new Tooltip(b, "Costs 5", { delay: 0.1 }));
    app.pointer.handleMove(10, 10);
    for (let i = 0; i < 20; i++) app.frame(1 / 60);
    expect(tip.visibleNow).toBe(true);
    b.destroy();
    app.frame(1 / 60);
    expect(tip.visibleNow).toBe(false);
    app.destroy();
  });

  test("nested stacks are laid out once a frame", async () => {
    const scene = new Scene();
    const app = await appWith(scene);
    let measured = 0;
    class Probe extends Node2D { layoutBox() { measured++; return { w: 10, h: 10, ox: 0, oy: 0 }; } }
    let box: Node2D = scene.ui.add(new Column());
    const stacks: Column[] = [];
    for (let i = 0; i < 6; i++) { box = box.add(i % 2 ? new Row() : new Column()); stacks.push(box as Column); }
    const probe = box.add(new Probe());
    measured = 0;
    app.frame(1 / 60);
    expect(measured).toBe(1);
    // Moving a child still shows on the next frame, at any depth and after a manual layout.
    box.add(new Probe());
    app.frame(1 / 60);
    expect(stacks[5].w).toBe(28);
    probe.destroy();
    app.frame(1 / 60);
    expect(stacks[5].w).toBe(10);
    app.destroy();
  });
});

describe("transitions and menus", () => {
  test("an iris closes on the middle of the screen in a grown UI", async () => {
    const app = await appWith(new Scene(), { device: "iphone-se", ui: { minPoints: 14, baseText: 8 }, width: 1280, height: 720 });
    app.scenes.change(new Scene(), { transition: "wipe", duration: 1 });
    for (let i = 0; i < 16; i++) app.frame(1 / 60);
    const cover = app.scenes.current!;
    expect(cover.ui.scaleX).toBeGreaterThan(1);
    const r = (app.renderer as FakeRenderer).ops.filter((o) => o.op === "rect").pop() as { w: number; transform: number[] };
    // A quarter of the way through, a wipe covers half the screen.
    expect((r.w * r.transform[0]) / app.width).toBeCloseTo(16 / 30, 1);
    app.destroy();
  });

  test("a confirm dialog can be shown twice", async () => {
    const app = await appWith(new Scene());
    const answers: string[] = [];
    const ask = new ConfirmScene({ onConfirm: () => answers.push("yes"), onCancel: () => answers.push("no") });
    for (let i = 0; i < 2; i++) {
      app.scenes.push(ask, { overlay: true });
      app.frame(1 / 60);
      ask.onAction("confirm", true);
      expect(app.scenes.depth).toBe(1);
    }
    expect(answers).toEqual(["yes", "yes"]);
    app.destroy();
  });

  test("a menu shown twice has its rows once", async () => {
    const app = await appWith(new Scene());
    const menu = new MenuScene({ title: "Shop", dim: 0.5, entries: [{ label: "A" }, { label: "B" }] });
    for (let i = 0; i < 2; i++) {
      app.scenes.push(menu, { overlay: true });
      app.frame(1 / 60);
      expect(menu.focus.items.length).toBe(2);
      expect(menu.controls().length).toBe(2);
      expect(menu.ui.children.length).toBe(2);
      app.scenes.pop();
    }
    app.destroy();
  });

  test("after rebinding with Enter, Enter still works", async () => {
    const app = await appWith(new Scene());
    app.input.map({ jump: "Space" });
    bindShellActions(app);
    const settings = createSettings(app, { backend: memoryBackend() });
    app.scenes.push(new ControlsScene(settings, { actions: ["jump"] }), { overlay: true });
    app.frame(1 / 60);
    app.keyEvent("Enter", true); app.frame(1 / 60);
    app.keyEvent("Enter", false); app.frame(1 / 60);
    app.keyEvent("KeyJ", true); app.keyEvent("KeyJ", false); app.frame(1 / 60);
    expect(settings.bindingsOf("jump")).toEqual(["KeyJ"]);
    expect(app.input.isDown("confirm")).toBe(false);
    app.destroy();
  });

  test("rows grow as soon as the text size does", async () => {
    const app = await appWith(new Scene(), { width: 1280, height: 1000 });
    const settings = createSettings(app, { backend: memoryBackend() });
    const menu = new SettingsScene(settings);
    app.scenes.push(menu, { overlay: true });
    app.frame(1 / 60);
    const row = menu.controls().find((c) => c.name === "muted")!;
    expect(row.h).toBe(44);
    settings.set({ textScale: 1.2 });
    app.frame(1 / 60);
    expect(row.h).toBe(53);
    app.destroy();
  });
});

describe("settings and saves", () => {
  test("reset goes back to the game's own defaults", async () => {
    const app = await appWith(new Scene());
    const s = createSettings(app, { backend: memoryBackend(), defaults: { musicVolume: 0.4, extra: { difficulty: "normal" } } });
    s.set({ musicVolume: 1 }); s.setExtra("difficulty", "hard");
    s.reset();
    expect(s.data.musicVolume).toBe(0.4);
    expect(s.get<string>("difficulty", "")).toBe("normal");
    app.destroy();
  });

  test("damaged fields fall back one by one instead of stopping the game", async () => {
    const app = await appWith(new Scene());
    const backend = memoryBackend();
    backend.set("settings", JSON.stringify({ v: 1, savedAt: "", data: { masterVolume: 0.3, musicVolume: null, textScale: null, bindings: null, seenHints: "x", extra: null, screenShake: 0.5 } }));
    const s = createSettings(app, { backend });
    expect([s.data.masterVolume, s.data.musicVolume, s.data.textScale, s.data.screenShake]).toEqual([0.3, 0.8, 1, 0.5]);
    expect(s.data.bindings).toEqual({});
    s.markHintSeen("a");
    expect(s.hintSeen("a")).toBe(true);
    expect(s.get("x", 1)).toBe(1);
    app.destroy();
  });

  const slots = (backend = memoryBackend(), count = 3) => createSaveSlots<{ gold: number }>({ key: "g", version: 1, slots: count, initial: () => ({ gold: 0 }), summarize: (d) => `${d.gold} gold`, backend });

  test("saves survive a damaged or unwritten slot list", () => {
    for (const bad of ["{", JSON.stringify({ v: 1, savedAt: "", data: {} }), null]) {
      const backend = memoryBackend();
      const a = slots(backend);
      a.save(0, { gold: 5 }); a.save(2, { gold: 9 });
      if (bad === null) backend.remove("g.slots"); else backend.set("g.slots", bad);
      const b = slots(backend);
      expect(b.list().map((s) => s.summary)).toEqual(["5 gold", "", "9 gold"]);
      expect(b.load(2)).toEqual({ gold: 9 });
      b.save(0, { gold: 6 });
      expect(b.newest()).toBe(0);
    }
  });

  test("a full disk that refuses the slot list does not lose the save", () => {
    const backend = memoryBackend();
    const a = slots(backend);
    a.save(0, { gold: 1 });
    const set = backend.set;
    backend.set = (k, v) => { if (k === "g.slots") throw new Error("quota"); set(k, v); };
    expect(a.save(1, { gold: 7 })).toBe(true);
    backend.set = set;
    const b = slots(backend);
    expect(b.has(1)).toBe(true);
    expect(b.newest()).toBe(1);
  });

  test("a game that ships fewer slots does not autosave past the end", () => {
    const backend = memoryBackend();
    slots(backend, 5).save(4, { gold: 1 });
    const b = slots(backend, 3);
    expect(b.current).toBeLessThan(3);
    expect(b.newest()).toBe(-1);
    expect(b.autosave({ gold: 2 })).toBe(true);
    // Deleting a slot removes it for good.
    b.delete(b.current);
    expect(slots(backend, 3).list().every((s) => s.empty)).toBe(true);
  });
});

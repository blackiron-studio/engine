// Two controllers, two players: codes by number next to the plain ones.

import { describe, expect, test } from "bun:test";
import { ActionMap, GamepadInput, padCode, playerActions, splitPadCode } from "../src/input/index.ts";
import { ControlsScene, createSettings, glyphFor, keyName } from "../src/shell/index.ts";
import { Scene } from "../src/scene/index.ts";
import { App } from "../src/app/index.ts";

const pad = (index: number, buttons: number[], axes: number[] = [0, 0, 0, 0]) =>
  ({ connected: true, index, id: `pad ${index}`, axes, buttons: Array.from({ length: 18 }, (_, i) => ({ pressed: buttons.includes(i), value: buttons.includes(i) ? 1 : 0 })) }) as unknown as Gamepad;

function withPads(body: (set: (...pads: (Gamepad | null)[]) => void) => void): void {
  const saved = Object.getOwnPropertyDescriptor(globalThis, "navigator");
  let pads: (Gamepad | null)[] = [];
  Object.defineProperty(globalThis, "navigator", { configurable: true, value: { getGamepads: () => pads } });
  try {
    body((...p) => { pads = p; });
  } finally {
    if (saved) Object.defineProperty(globalThis, "navigator", saved);
    else delete (globalThis as { navigator?: unknown }).navigator;
  }
}

const makeApp = async (input: Record<string, string | string[]>) => {
  const app = await App.create({ headless: true, config: { seed: 1, viewport: { width: 320, height: 180 }, fps: false } });
  app.input.map(input);
  return app;
};

describe("controllers by number", () => {
  test("codes translate both ways, unnamed buttons included", () => {
    expect(padCode(2, "GamepadLeftStickUp")).toBe("Gamepad2LeftStickUp");
    expect(padCode(3, "Gamepad1A")).toBe("Gamepad3A");
    expect(padCode(2, "KeyA")).toBe("KeyA");
    expect(padCode(1, "Gamepad17")).toBe("Gamepad1Button17");
    expect(splitPadCode("Gamepad1Button17")).toEqual({ pad: 1, code: "Gamepad17" });
    expect(splitPadCode("Gamepad12DpadUp")).toEqual({ pad: 12, code: "GamepadDpadUp" });
    for (const plain of ["GamepadA", "Gamepad17", "KeyA", "Gamepad"]) expect(splitPadCode(plain)).toBeNull();
    expect(playerActions("p2-", 2, { punch: ["KeyL", "GamepadX"], jump: "GamepadA" })).toEqual({ "p2-punch": ["KeyL", "Gamepad2X"], "p2-jump": ["Gamepad2A"] });
    expect(() => playerActions("p", 0, {})).toThrow("from 1");
  });

  test("each controller moves its own player, and either one the shared actions", () => {
    withPads((set) => {
      const moves = { punch: "GamepadX", left: "GamepadLeftStickLeft" };
      const actions = new ActionMap().map({ ...playerActions("p1-", 1, moves), ...playerActions("p2-", 2, moves), any: "GamepadX" });
      const input = new GamepadInput();
      set(pad(0, []), pad(1, [2], [-1, 0, 0, 0]));
      input.poll(actions);
      expect([actions.isDown("p1-punch"), actions.isDown("p2-punch"), actions.isDown("p1-left"), actions.isDown("p2-left"), actions.isDown("any")]).toEqual([false, true, false, true, true]);
      expect(actions.lastPad).toBe(2);
      expect(input.pad(1)?.leftStick).toEqual({ x: 0, y: 0 });
      expect(input.pad(2)?.leftStick).toEqual({ x: -1, y: 0 });
      expect(input.pad(3)).toBeNull();

      // The shared action is pressed once, and held until the last controller lets go.
      actions.endFrame();
      set(pad(0, [2]), pad(1, [2]));
      input.poll(actions);
      expect([actions.justPressed("p1-punch"), actions.justPressed("any")]).toEqual([true, false]);
      set(pad(0, [2]), pad(1, []));
      input.poll(actions);
      expect([actions.isDown("p2-punch"), actions.isDown("any")]).toEqual([false, true]);

      // The first unplugs: the second is still the second.
      set(null, pad(1, [2]));
      input.poll(actions);
      expect([actions.isDown("p1-punch"), actions.isDown("p2-punch"), actions.isDown("any")]).toEqual([false, true, true]);
      set();
      input.poll(actions);
      expect(["p1-punch", "p2-punch", "any"].some((a) => actions.isDown(a))).toBe(false);
    });
  });

  test("one press is one edge for a scene, whichever codes it is bound under", async () => {
    const app = await makeApp({ ok: "GamepadA", go: "Gamepad1A" });
    const heard: string[] = [];
    class A extends Scene { override onAction(n: string, d: boolean) { if (d) { heard.push(`a:${n}`); app.scenes.change(new B()); } } }
    class B extends Scene { override onAction(n: string, d: boolean) { if (d) heard.push(`b:${n}`); } }
    app.scenes.change(new A());
    app.keyEvent("Gamepad1A", true);
    app.frame(1 / 60);
    expect(heard).toEqual(["a:ok"]);
  });

  test("a scene hears the plain code first, then the numbered one", async () => {
    const app = await makeApp({});
    const keys: string[] = [];
    class Raw extends Scene { override onKey(code: string, down: boolean) { keys.push(`${code}${down ? "+" : "-"}`); return false; } }
    app.scenes.change(new Raw());
    app.keyEvent("Gamepad1A", true);
    app.keyEvent("Gamepad2A", true);
    app.keyEvent("Gamepad1A", false);
    app.keyEvent("Gamepad2A", false);
    expect(keys).toEqual(["GamepadA+", "Gamepad1A+", "Gamepad2A+", "Gamepad1A-", "GamepadA-", "Gamepad2A-"]);
  });

  test("rebinding keeps a player's action on their controller", async () => {
    const app = await makeApp({ "p2-punch": ["KeyL", "Gamepad2X"], jump: ["Space", "GamepadA"] });
    const settings = createSettings(app);
    const scene = new ControlsScene(settings, { actions: ["p2-punch", "jump"] });
    app.scenes.change(scene);
    const capture = (action: string) => (scene as unknown as { startCapture(a: string): void }).startCapture(action);
    capture("p2-punch");
    app.keyEvent("Gamepad1Y", true);
    expect(settings.bindingsOf("p2-punch")).toEqual(["Gamepad2Y", "KeyL"]);
    capture("jump");
    app.keyEvent("Gamepad2B", true);
    expect(settings.bindingsOf("jump")).toEqual(["GamepadB", "Space"]);
    expect(keyName("Gamepad2LeftStickUp")).toBe("Left stick ↑");
    app.input.lastDevice = "gamepad";
    expect(glyphFor(app, "p2-punch")).toBe("Y");
  });
});

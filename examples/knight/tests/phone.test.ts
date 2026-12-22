// Vigil on phones and tablets: every text reads at 11 points, every target takes a finger, nothing
// runs off the screen or under the notch, and two thumbs are enough to play.
import { beforeEach, expect, test } from "bun:test";
import "./fresh-art.ts";
import type { App } from "@blackiron-studio/engine/app";
import { HeadlessPlatform } from "@blackiron-studio/engine/platform";
import { createTestApp, pressAction, stepFrames } from "@blackiron-studio/engine/testkit";
import config from "../blackiron.json";
import { spawn } from "../src/game.ts";
import { LabScene } from "../src/lab.ts";
import main from "../src/main.ts";
import type { VigilScene } from "../src/play.ts";
import { saves } from "../src/store.ts";

const project = { viewport: config.viewport as { width: number; height: number; scale: "expand" }, ui: config.ui };
beforeEach(() => saves.clear());

async function boot(device?: string): Promise<{ app: App; s: VigilScene }> {
  const app = await createTestApp({ device, config: project, platform: new HeadlessPlatform({ root: `${import.meta.dir}/..` }) });
  await main(app);
  stepFrames(app, 2);
  return { app, s: app.scene as VigilScene };
}

/** Text, targets and the edges of the screen, for whatever is shown now. */
function check(app: App, what: string): void {
  const scene = app.scene!;
  const audit = app.auditScreen();
  expect({ what, text: audit.smallText }).toEqual({ what, text: [] });
  expect({ what, targets: audit.smallTargets }).toEqual({ what, targets: [] });
  const { x, y, w, h } = scene.safeRect;
  for (const c of scene.controls()) {
    const [sx, sy] = c.toScreen();
    const at = scene.toUI(sx, sy);
    expect(at.x).toBeGreaterThanOrEqual(x - 1);
    expect(at.y).toBeGreaterThanOrEqual(y - 1);
    expect(at.x + c.w).toBeLessThanOrEqual(x + w + 1);
    expect(at.y + c.h).toBeLessThanOrEqual(y + h + 1);
  }
  for (const t of scene.reportedTargets) {
    expect(t.x).toBeGreaterThanOrEqual(x);
    expect(t.y).toBeGreaterThanOrEqual(y);
    expect(t.x + t.w).toBeLessThanOrEqual(x + w);
    expect(t.y + t.h).toBeLessThanOrEqual(y + h);
  }
}

for (const device of ["iphone-se", "iphone-15", "ipad"]) {
  test(`${device}: every state reads and every target fits a finger`, async () => {
    const { app, s } = await boot(device);
    check(app, "title");
    pressAction(app, "lab");
    stepFrames(app, 3);
    expect(app.scene).toBeInstanceOf(LabScene);
    check(app, "lab");
    app.scene!.onAction("back", true);
    stepFrames(app, 2);
    expect(app.scene).toBe(s);
    s.begin(4);
    stepFrames(app, 5);
    expect(s.reportedTargets.map((t) => t.name).sort()).toEqual(["attack", "guard", "pause", "step"]);
    check(app, "play");
    // An ember in reach adds its own button; the warden adds his bar.
    s.state.knight.life = 2;
    s.state.embers.push({ id: 900, x: s.state.knight.x, y: s.state.knight.y, t: 0 });
    spawn(s.state, "warden").act = "walk";
    stepFrames(app, 3);
    expect(s.reportedTargets.map((t) => t.name)).toContain("take");
    check(app, "warden");
    s.pause();
    stepFrames(app, 3);
    check(app, "pause");
    s.resume();
    for (const phase of ["won", "lost"] as const) {
      s.begin(5);
      s.state.phase = "fight";
      if (phase === "won") {
        s.state.wave = 4;
      } else {
        s.state.knight.life = 1;
        const f = spawn(s.state, "husk", s.state.knight.x + 40, s.state.knight.y);
        f.act = "wind";
        f.t = 0.6;
      }
      stepFrames(app, 420);
      expect(s.state.phase as string).toBe(phase);
      expect(s.mode).toBe("over");
      expect(s.controls().length).toBe(2);
      check(app, phase);
    }
  });
}

test("two thumbs: the stick walks while the other hand strikes and guards", async () => {
  const { app, s } = await boot("iphone-15");
  s.begin(4);
  stepFrames(app, 2);
  const at = (name: string): [number, number] => {
    const t = s.reportedTargets.find((r) => r.name === name)!;
    return [s.ui.x + (t.x + t.w / 2) * s.ui.scaleX, s.ui.y + (t.y + t.h / 2) * s.ui.scaleY];
  };
  const x0 = s.state.knight.x;
  app.pointer.handleDown(200, 520, 0, 1, "touch");
  stepFrames(app, 1);
  app.pointer.handleMove(300, 520, "touch", 1);
  stepFrames(app, 20);
  expect(s.state.knight.x).toBeGreaterThan(x0 + 20);
  const [ax, ay] = at("attack");
  app.pointer.handleDown(ax, ay, 0, 2, "touch");
  stepFrames(app, 2);
  expect(s.state.knight.act).toBe("blow");
  app.pointer.handleUp(ax, ay, 2);
  stepFrames(app, 40);
  const [gx, gy] = at("guard");
  app.pointer.handleDown(gx, gy, 0, 2, "touch");
  stepFrames(app, 3);
  expect(s.state.knight.act).toBe("guard");
  app.pointer.handleUp(gx, gy, 2);
  app.pointer.handleUp(300, 520, 1);
  stepFrames(app, 3);
  expect(s.state.knight.act).toBe("free");
});

test("pause holds the rules still, and the watch goes on after it", async () => {
  const { app, s } = await boot();
  s.begin(4);
  stepFrames(app, 200);
  pressAction(app, "pause");
  const held = JSON.stringify(s.state);
  stepFrames(app, 60);
  expect(JSON.stringify(s.state)).toBe(held);
  pressAction(app, "pause");
  stepFrames(app, 10);
  expect(JSON.stringify(s.state)).not.toBe(held);
});

test("reduced motion: no camera shake or slow motion", async () => {
  const { app, s } = await boot();
  app.accessibility.reducedMotion = true;
  s.begin(4);
  s.state.knight.life = 1;
  const f = spawn(s.state, "husk", s.state.knight.x + 40, s.state.knight.y);
  f.act = "wind";
  f.t = 0.6;
  for (let i = 0; i < 40; i++) {
    stepFrames(app, 1);
    expect(s.camera.shakeX).toBe(0);
    expect(s.timeScale).toBe(1);
  }
  expect(s.state.phase).toBe("lost");
});

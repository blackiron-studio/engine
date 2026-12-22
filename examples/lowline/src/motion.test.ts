// Reduced motion removes every flash: patrol beacons hold steady red and blue, lightning keeps its
// thunder but not its light, neon stops failing. The default look stays under three flashes a second.
import { test, expect } from "bun:test";
import { createTestApp, stepFrames } from "@blackiron-studio/engine/testkit";
import type { FakeRenderer } from "@blackiron-studio/engine/render";
import main, { LowlineScene } from "./main.ts";
import { neon } from "./skyline.ts";
import { Mood } from "./presentation.ts";

const RED = 0xff2a3a,
  BLUE = 0x2a6bff;

/** A pursuit held still: the player boxed in by three patrols, for as long as the test needs. */
async function boxedIn(reducedMotion: boolean) {
  const app = await createTestApp();
  await main(app);
  app.accessibility.reducedMotion = reducedMotion;
  const s = app.scene as LowlineScene,
    r = s.run;
  s.onAction("confirm", true);
  r.vehicle = r.cars[0];
  r.mission = 2;
  r.heat = 2;
  r.spawnPolice();
  // Only the patrols: nothing else on the road to move a light.
  r.cars = [r.vehicle, ...r.cars.filter((c) => c.kind === "police")];
  const hold = (frames: number, each: () => void = () => {}) => {
    for (let i = 0; i < frames; i++) {
      r.health = 100;
      r.busted = 0;
      [[1220, 980], [1160, 950], [1280, 950], [1220, 1060]].forEach(([x, y], n) => {
        const m = r.cars[n].motor;
        m.stop();
        m.x = x;
        m.y = y;
        m.angle = n;
      });
      stepFrames(app);
      each();
    }
  };
  hold(240);
  const beacons = () => (app.renderer as FakeRenderer).ops.flatMap((o) => (o.op === "light" && (o.color === RED || o.color === BLUE) ? [`${o.color}:${o.x.toFixed(1)},${o.y.toFixed(1)}:${o.intensity.toFixed(2)}`] : []));
  const washes = () => (app.renderer as FakeRenderer).ops.flatMap((o) => (o.op === "sprite" && o.name === "ll.fx.glow" && o.pass === "overlay" ? [`${o.tint}:${o.alpha.toFixed(3)}:${o.x}`] : []));
  return { app, s, hold, beacons, washes };
}

test("reduced motion: patrols stay red and blue, and never change", async () => {
  const { app, hold, beacons, washes } = await boxedIn(true);
  const lights = new Set<string>(),
    edges = new Set<string>();
  hold(240, () => {
    const b = beacons();
    expect(b.filter((k) => k.startsWith(RED + ":"))).toHaveLength(3);
    expect(b.filter((k) => k.startsWith(BLUE + ":"))).toHaveLength(3);
    lights.add(b.join(" "));
    edges.add(washes().join(" "));
  });
  expect(lights.size).toBe(1);
  expect(edges.size).toBe(1);
  app.destroy();
});

test("the default beacons do turn, so the check above means something", async () => {
  const { app, hold, beacons } = await boxedIn(false);
  const lights = new Set<string>();
  hold(60, () => lights.add(beacons().join(" ")));
  expect(lights.size).toBeGreaterThan(30);
  app.destroy();
});

test("lightning: thunder without light when calm, at most two strikes in any second otherwise", () => {
  for (const calm of [true, false]) {
    const mood = new Mood(),
      strikes: number[] = [];
    let claps = 0;
    mood.calm = calm;
    let before = 0;
    for (let i = 0; i < 60 * 180; i++) {
      mood.update(1 / 60, false, true);
      if (mood.flash > before) strikes.push(i);
      before = mood.flash;
      claps += mood.thunder ? 1 : 0;
      if (calm) expect(mood.flash).toBe(0);
    }
    expect(claps).toBeGreaterThan(5);
    expect(strikes.length > 5).toBe(!calm);
    for (const at of strikes) expect(strikes.filter((q) => q >= at && q < at + 60).length).toBeLessThanOrEqual(2);
  }
});

test("neon: steady when calm, never more than three dips a second otherwise", () => {
  const mood = new Mood();
  for (let n = 0; n < 40; n++) {
    const seed = n / 40;
    mood.calm = true;
    const still = new Set<number>();
    for (mood.t = 0; mood.t < 20; mood.t += 1 / 60) still.add(neon(mood, seed));
    expect(still.size).toBe(1);
    mood.calm = false;
    const dips: number[] = [];
    let low = false;
    for (mood.t = 0; mood.t < 60; mood.t += 1 / 60) {
      const v = neon(mood, seed);
      if (v < 0.6 && !low) dips.push(mood.t);
      low = v < 0.6;
    }
    for (const at of dips) expect(dips.filter((q) => q >= at && q < at + 1).length).toBeLessThanOrEqual(3);
  }
});

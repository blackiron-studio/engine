import { test, expect } from "bun:test";
import { Match, capacity, lanes, linked, sent, holdTime, sailingTime } from "../src/match.ts";
function run(m: Match, seconds: number) {
  for (let f = 0; f < seconds * 60; f++) m.step(1 / 60);
}

test("the opening is safe to inspect and only valid orders start the clock", () => {
  const m = new Match();
  run(m, 12);
  expect(m.time).toBe(0);
  expect(m.launch(1, 6, 4, 50)).toBe(false);
  expect(m.launch(1, 0, 6, 50)).toBe(false);
  expect(m.launch(1, 0, 3, NaN)).toBe(false);
  expect(m.phase).toBe("ready");
  expect(m.launch(1, 0, 1, 50)).toBe(true);
  expect(m.ports[0].crew).toBe(17);
  expect(m.fleets[0].size).toBe(17);
  run(m, 4);
  expect(m.ports[1].owner).toBe(1);
  expect(Math.floor(m.ports[1].crew)).toBe(9);
  expect(m.fleets.length).toBe(0);
});
test("lanes go both ways and lighthouses accelerate departures", () => {
  for (const [a, b] of lanes) {
    expect(linked(b, a)).toBe(true);
    expect(sailingTime(b, a)).toBeGreaterThan(1.5);
    expect(sailingTime(a, b)).toBeGreaterThan(1.5);
  }
  expect(linked(0, 6)).toBe(false);
  expect(sailingTime(2, 0)).toBeLessThan(sailingTime(0, 2));
});
test("ties retain the flag, all leaves one, reinforcements respect capacity", () => {
  const m = new Match();
  m.nextAI = Infinity;
  expect(sent(m.ports[0], 100)).toBe(33);
  m.launch(1, 0, 1, 25);
  run(m, 4);
  expect(m.ports[1].owner).toBe(0);
  expect(m.ports[1].crew).toBe(0);
  m.launch(1, 0, 1, 25);
  run(m, 4);
  expect(m.ports[1].owner).toBe(1);
  m.ports[1].crew = 59;
  m.launch(1, 0, 1, 100);
  run(m, 5);
  expect(m.ports[1].crew).toBe(capacity(m.ports[1]));
});
test("economy and reserve cooldown prevent overspending and pause freezes fleets", () => {
  const m = new Match();
  m.launch(1, 0, 3, 50);
  m.phase = "paused";
  const snapshot = JSON.stringify(m);
  run(m, 5);
  expect(m.launch(1, 0, 3, 50)).toBe(false);
  expect(m.buy(1, 0, "reserve")).toBe(false);
  expect(JSON.stringify(m)).toBe(snapshot);
  m.phase = "live";
  m.pearls[1] = 60;
  expect(m.buy(1, 6, "expand")).toBe(false);
  expect(m.buy(1, 0, "expand")).toBe(true);
  expect(m.buy(1, 0, "expand")).toBe(true);
  expect(m.buy(1, 0, "expand")).toBe(false);
  expect(m.pearls[1]).toBe(18);
  expect(m.buy(1, 0, "reserve")).toBe(true);
  m.pearls[1] = 50;
  expect(m.buy(1, 0, "reserve")).toBe(false);
  run(m, 13);
  expect(m.buy(1, 0, "reserve")).toBe(true);
});
test("a broken majority resets the clock and a fleet can still reclaim the last port", () => {
  const m = new Match();
  m.nextAI = Infinity;
  m.launch(1, 0, 1, 50);
  m.ports[0].owner = 2;
  run(m, 2);
  expect(m.winner).toBe(0);
  run(m, 2);
  expect(m.ports[1].owner).toBe(1);
  for (const i of [2, 3, 4]) m.ports[i].owner = 1;
  run(m, 12);
  expect(m.hold[1]).toBeCloseTo(12);
  m.ports[3].owner = 2;
  run(m, 1);
  expect(m.hold[1]).toBe(0);
  m.ports[3].owner = 1;
  run(m, holdTime + 1);
  expect(m.winner).toBe(1);
});
test("a complete normal match is winnable through legal orders", () => {
  const m = new Match();
  for (let t = 0; t < 60; t++) {
    if (t === 0) m.launch(1, 0, 1, 50);
    if (t === 1) m.launch(1, 0, 2, 75);
    if ([7, 20, 33].includes(t)) m.buy(1, 0, "reserve");
    if (t === 10) m.launch(1, 0, 3, 100);
    if (t === 11) m.launch(1, 1, 3, 50);
    if (t > 13 && t % 8 === 0) m.launch(1, 0, 3, 75);
    run(m, 1);
  }
  expect(m.winner).toBe(1);
  expect(m.phase).toBe("over");
  expect(m.count(1)).toBeGreaterThanOrEqual(4);
  expect(m.launch(1, 0, 3, 50)).toBe(false);
});
for (const difficulty of ["Calm", "Normal", "Gale"] as const)
  test(difficulty + " AI finishes a match against an idle opponent", () => {
    const m = new Match(difficulty);
    m.phase = "live";
    run(m, 130);
    expect(m.winner).toBe(2);
    expect(m.ports.every((p) => p.crew >= 0 && p.crew <= capacity(p))).toBe(true);
  });

import { expect, test } from "bun:test";
import { Realm, river } from "../src/realm.ts";
import { hull } from "../src/ship.ts";
const army = (s: Realm) => s.pieces.filter((p) => p.soldier && p.side === 1);
function run(s: Realm, seconds: number) {
  let wet = false;
  for (let f = 0; f < seconds * 60 && !s.winner; f++) {
    s.step(1 / 60);
    for (const p of s.pieces)
      if (p.unit && Math.abs(p.x - river(p.z)) < 1.46 && Math.abs(p.z + 5) > 1.24 && Math.abs(p.z - 4) > 1.24)
        wet = true;
    s.effects.length = 0;
  }
  expect(wet).toBe(false);
}
test("settlers shuttle both resources and can be reassigned", () => {
  const s = new Realm();
  run(s, 14);
  expect(s.gold).toBeGreaterThan(175);
  expect(s.wood).toBeGreaterThan(120);
  const workers = s.pieces.filter((p) => p.kind === "worker"),
    mine = s.pieces.find((p) => p.kind === "mine")!;
  s.order(workers, mine);
  run(s, 12);
  const wood = s.wood;
  run(s, 12);
  expect(s.wood).toBe(wood);
});
test("population is reserved while training and training consumes payment exactly once", () => {
  const s = new Realm();
  for (let i = 0; i < 4; i++) expect(s.train("worker")).toBe("");
  expect(s.used).toBe(s.cap);
  expect(s.train("guard")).not.toBe("");
  expect(s.gold).toBe(55);
  run(s, 14);
  expect(s.pieces.filter((p) => p.kind === "worker").length).toBe(7);
  expect(s.used).toBe(12);
});
test("building checks placement, spends only on success and requires a builder on site", () => {
  const s = new Realm();
  for (const p of [{ x: 0, z: 4 }, s.blue, s.red, { x: -19.8, z: -0.4 }]) {
    expect(s.build("farm", p)).not.toBe("");
  }
  expect(s.gold).toBe(175);
  const land = { x: -14, z: -0.26 };
  expect(s.build("farm", land)).toBe("");
  expect(s.build("farm", land)).not.toBe("");
  expect(s.gold).toBe(140);
  expect(s.cap).toBe(12);
  run(s, 15);
  expect(s.cap).toBe(17);
});
test("a company can reach either bank without wading through the river", () => {
  const s = new Realm(),
    team = army(s);
  s.order(team, { x: 2.9, z: -5 });
  run(s, 13);
  expect(team.some((p) => p.x > 1)).toBe(true);
});
test("a legal training queue and march can take the Crimson Keep", () => {
  const s = new Realm();
  expect(s.train("guard")).toBe("");
  expect(s.train("sage")).toBe("");
  expect(s.train("guard")).toBe("");
  run(s, 30);
  s.order(army(s), s.red);
  run(s, 88);
  expect(s.winner).toBe(1);
  const t = s.time;
  s.step(1);
  expect(s.time).toBe(t);
});
test("raids overcome a town left undefended", () => {
  const s = new Realm();
  run(s, 160);
  expect(s.wave).toBeGreaterThan(1);
  expect(s.winner).toBe(2);
});
test("the two naval liveries share the same detailed hull design", () => {
  const a = hull(1),
    b = hull(2);
  expect(a.geometry.indices.length / 3).toBeGreaterThan(6000);
  expect(a.geometry.positions.length).toBe(b.geometry.positions.length);
});

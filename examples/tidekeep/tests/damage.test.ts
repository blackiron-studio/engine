import { expect, test } from "bun:test";
import { Geometry3D, Mesh3D, Node3D, Scene3D } from "@blackiron-studio/engine/three";
import { Piece, Realm, contact, region, travelTime } from "../src/realm.ts";
import { Scars, scarMaterial, surface } from "../src/impact.ts";
import { Aftermath, remainsLimit } from "../src/remains.ts";
import { HitFlash, regions } from "../src/regions.ts";
import { figure } from "../src/village.ts";
import { deck } from "../src/woodland.ts";

test("local zones follow the unit's facing and distinguish separate walls", () => {
  const g = new Piece(3, "guard", 1, 0, 0);
  g.angle = 0;
  expect(region(g, 0, 0.92, -0.13)).toBe("Shield");
  expect(region(g, 0, 1.43, 0)).toBe("Helm");
  expect(region(g, 0, 1.1, 0.14)).toBe("Right shoulder");
  expect(region(g, 0, 0.56, 0)).toBe("Lower body");
  g.angle = Math.PI;
  expect(region(g, 0, 0.92, -0.13)).toBe("Back");
  const farm = new Piece(1, "farm", 1, 0, 0);
  const walls = [0, 1, 2, 3].map((i) => region(farm, (i * Math.PI) / 2, 1, 0));
  expect(new Set(walls).size).toBe(4);
});

test("repeated contacts weaken the same wall, leaving the opposite wall fresh", () => {
  const s = new Realm(),
    p = new Piece(2, "guard", 1, 0, 2),
    b = new Piece(5, "barracks", 2, 0, 0);
  s.pieces = [p, b];
  for (let i = 0; i < 6; i++) s.step(1);
  expect(b.lastHit?.zone).toBe("Front wall");
  expect(b.lastHit?.damage).toBe(20);
  expect(b.wear.get("Front wall")).toBe(95);
  p.z = -2;
  s.step(1);
  expect(b.wear.get("Rear wall")).toBe(15);
});
test("a spell hits once at arrival, not on launch or while paused", () => {
  const s = new Realm(),
    p = new Piece(2, "sage", 1, 0, 3),
    b = new Piece(4, "farm", 2, 0, 0);
  s.pieces = [p, b];
  s.step(0.01);
  expect(s.effects[0].flight?.hit.target).toBe(b);
  s.step(travelTime - 0.01);
  s.step(0);
  expect(b.hp).toBe(b.max);
  s.step(0.011);
  s.step(0.1);
  expect(b.hp).toBe(b.max - 21);
  expect(s.effects.filter((e) => e.hit)).toHaveLength(1);
});
test("the nearest triangle gets the mark without editing a shared model", () => {
  const a = new Piece(2, "guard", 2, 0, 1),
    p = new Piece(1, "guard", 1, 0, 0);
  p.angle = 0;
  const hit = { ...contact(a, p), height: 0.86, across: -0.15 };
  const model = figure("guard", 1);
  const shared = new Mesh3D(model.geometry, model.material);
  const original = shared.geometry.positions.slice();
  const scars = new Scars(),
    mat = scarMaterial(false);
  const { at } = surface(model.geometry, hit);
  expect(at.x).toBeCloseTo(-0.15);
  expect(at.z).toBeGreaterThan(0.27);
  scars.strike(model, hit, 0, mat);
  const mark = model.children[0] as Mesh3D;
  expect(mark.geometry.indices.length).toBeGreaterThan(0);
  expect(shared.children.length).toBe(0);
  expect(shared.geometry.positions).toEqual(original);
  model.rotation.y = Math.PI / 2;
  expect(mark.localToWorld(at).x).toBeCloseTo(at.z);
  scars.dispose();
  expect(mark.geometry.disposed).toBe(true);
  expect(model.children.length).toBe(0);
});
test("fallen models settle on the bridge, persist and recycle without retaining live actors", () => {
  const s = new Scene3D(1280, 720),
    after = new Aftermath(s);
  const geo = Geometry3D.box();
  for (let i = 0; i < remainsLimit + 12; i++) {
    const p = new Piece(i, "guard", 1, 0, 4);
    const root = s.world3D.add(new Node3D()),
      body = root.add(new Mesh3D(geo));
    after.drop(p, root, body, []);
    after.update(0.25);
    expect(root.parent).toBe(s.world3D);
    after.update(0.31);
    expect(root.parent).toBeFalsy();
  }
  after.update(900);
  expect(after.count).toBe(remainsLimit);
  expect(s.world3D.children.length).toBe(remainsLimit);
  for (const child of s.world3D.children as Node3D[]) {
    expect(child.y).toBeGreaterThan(deck(child.x, child.z));
    expect(child.z).toBeCloseTo(4);
  }
  after.reset();
  expect(after.count).toBe(0);
  expect(s.world3D.children.length).toBe(0);
  after.dispose();
});

test("local hits and highlights stay on their authored region as a fighter turns", () => {
  const target = new Piece(3, "guard", 1, 0, 0),
    source = new Piece(7, "guard", 2, 1, 1);
  const model = figure("guard", 1),
    flash = new HitFlash();
  const parts = regions.get(model.geometry)!;
  for (const [zone, h] of [
    ["Helm", 1.43],
    ["Shield", 0.89],
    ["Left shoulder", 1.1],
    ["Right shoulder", 1.1],
    ["Torso", 0.95],
    ["Lower body", 0.56],
    ["Back", 0.95],
  ] as const) {
    const hit = { ...contact(source, target), zone, height: h };
    const indices = parts.get(zone)!;
    expect(indices.length).toBeGreaterThan(0);
    for (const yaw of [0, Math.PI / 2, Math.PI]) {
      const { at, idx } = surface(model.geometry, hit, yaw);
      expect(idx).toBe(indices);
      expect(Number.isFinite(at.length)).toBe(true);
      if (zone === "Helm") expect(at.y).toBeGreaterThan(1.25);
      if (zone === "Left shoulder" || zone === "Shield") expect(at.x).toBeLessThan(0);
      if (zone === "Right shoulder") expect(at.x).toBeGreaterThan(0);
      if (zone === "Lower body") expect(at.y).toBeLessThan(0.8);
    }
    flash.show(model, zone);
    const overlay = model.children[0] as Mesh3D;
    expect(overlay.geometry.indices.length).toBe(indices.length);
    expect(overlay.geometry.indices.length).toBeLessThan(model.geometry.indices.length);
    flash.update(0.6);
    expect(model.children.length).toBe(0);
  }
  flash.dispose();
});

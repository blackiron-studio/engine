import { test, expect } from "bun:test";
import { Piece, Realm, contactTime, swingDuration } from "../src/realm.ts";
import { armSection, silverSword, SwordArm, arcMaterial, swordTip } from "../src/warden.ts";
import { figure } from "../src/village.ts";
import { Vec3 } from "@blackiron-studio/engine/three";

function pair() {
  const s = new Realm(),
    a = new Piece(13, "guard", 1, 0, 1.3),
    b = new Piece(22, "worker", 2, 0, 0);
  s.pieces = [a, b];
  return { s, a, b };
}

test("a Warden moves a visible sword before dealing damage exactly once at contact", () => {
  const { s, a, b } = pair();
  const body = figure("guard", 1),
    arm = new SwordArm(body, armSection(), silverSword(), arcMaterial(1));
  const tip = () => arm.sword.localToWorld(new Vec3(0, swordTip, 0));
  s.step(0.17);
  arm.update(a.swing, s.time, 0);
  const raised = tip();
  expect(b.hp).toBe(b.max);
  s.step(contactTime - 0.171);
  expect(b.hp).toBe(b.max);
  s.step(0.002);
  arm.update(a.swing, s.time, 0);
  expect(arm.arc.visible).toBe(true);
  const trail = arm.arc.geometry.positions;
  const edge = arm.arc.localToWorld(new Vec3(trail[3], trail[4], trail[5]));
  expect(edge.distanceTo(tip())).toBeLessThan(0.0001);
  expect(tip().distanceTo(raised)).toBeGreaterThan(0.84);
  expect(b.hp).toBeLessThan(b.max);
  const remaining = b.hp;
  s.step(0.18);
  arm.update(a.swing, s.time, 0);
  expect(b.hp).toBe(remaining);
  expect(s.effects.filter((e) => e.hit)).toHaveLength(1);
  arm.update(a.swing, swingDuration, 0);
  expect(arm.arc.visible).toBe(false);
  arm.release();
  expect(arm.arc.geometry.disposed).toBe(true);
});

test("cancelled and out-of-range swings miss, a skipped frame still resolves contact", () => {
  for (const mode of ["cancel", "escape", "skip"]) {
    const { s, a, b } = pair();
    s.step(0.12);
    if (mode === "cancel") s.order([a], { x: 6, z: 4 });
    if (mode === "escape") b.x = 5;
    s.step(0.43);
    expect(b.hp < b.max).toBe(mode === "skip");
  }
});

test("the optional bridge opening starts two separate duels and produces casualties", () => {
  const s = new Realm();
  s.bridgeClash();
  const ids = new Set<number>();
  let losses = 0;
  for (let i = 0; i < 60 * 15; i++) {
    const before = s.pieces.length;
    s.step(1 / 60);
    if (i < 60) for (const p of s.pieces) if (p.swing?.resolved) ids.add(p.id);
    losses += Math.max(0, before - s.pieces.length);
    s.effects.length = 0;
  }
  expect(ids.size).toBeGreaterThanOrEqual(4);
  expect(losses).toBeGreaterThanOrEqual(2);
  expect(s.winner).toBe(0);
});

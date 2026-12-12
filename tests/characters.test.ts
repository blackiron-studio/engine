import { test, expect } from "bun:test";
import {
  AnimationClip3D,
  Transform3D,
  MotionMachine3D,
  Cloth3D,
  alignVectors,
  LimbIK3D,
  Vec3,
  Geometry3D,
  Material3D,
  Mesh3D,
  MorphMesh3D,
  Spring3D,
  SpriteEmitter3D,
  Camera3D,
  Scene3D,
  Node3D,
  Skin3D,
  mat4Identity,
  mat4Point,
} from "../src/three/index.ts";
import { Courier, expressions, motions } from "../examples/lumen/src/courier.ts";

const clip = (target: Transform3D, x: number) =>
  new AnimationClip3D("move", [
    {
      target,
      path: "translation",
      interpolation: "LINEAR",
      times: new Float32Array([0, 1]),
      values: new Float32Array([x, 0, 0, x + 10, 0, 0]),
    },
  ]);
test("two live clips blend, interruption captures the visible pose, missing channels return to rest", () => {
  const a = new Transform3D(),
    b = new Transform3D();
  a.x = -1;
  b.x = -2;
  const machine = new MotionMachine3D(
    { a: { clip: clip(a, 0) }, b: { clip: clip(a, 10) }, c: { clip: clip(b, 20) } },
    "a",
  );
  machine.advance(0.1, null);
  machine.enter("b", 0.4);
  machine.advance(0.2, null);
  expect(a.x).toBeCloseTo((3 + 12) / 2);
  machine.enter("c", 0.1);
  machine.advance(0, null);
  expect(a.x).toBeCloseTo(7.5);
  expect(b.x).toBe(-2);
  machine.advance(0.1, null);
  expect(a.x).toBe(-1);
  expect(b.x).toBeCloseTo(21);
  expect(machine.blending).toBe(false);
  expect(() => machine.enter("missing")).toThrow();
  expect(() => machine.advance(-1, null)).toThrow();
});
test("prioritized routes, looping markers and time-based completion", () => {
  const pose = new Transform3D(),
    walk = clip(pose, 1);
  const machine = new MotionMachine3D<boolean>(
    {
      walk: { clip: walk, events: [{ name: "foot", at: 0.4 }] },
      stop: { clip: clip(pose, 0), loop: false },
      other: { clip: walk },
    },
    "walk",
    [
      { from: "walk", to: "stop", when: (b) => b },
      { from: "walk", to: "other", when: (b) => b },
      { from: "stop", to: "walk", when: (_, t, done) => done && t >= 1 },
    ],
  );
  const events: string[] = [];
  machine.onEvent = (m) => events.push(m);
  machine.advance(2.42, false);
  expect(events).toEqual(["foot", "foot", "foot"]);
  machine.advance(1.3, true);
  expect(machine.current).toBe("stop");
  expect(machine.finished).toBe(true);
  machine.advance(0, false);
  expect(machine.current).toBe("walk");
  expect(() => new MotionMachine3D({ a: { clip: walk, events: [{ at: 2, name: "invalid" }] } }, "a")).toThrow();
});
test("skin palettes update just the dirty span and resume after CPU deformation", () => {
  const mesh = new Mesh3D(Geometry3D.box()),
    bones = [new Node3D(), new Node3D(), new Node3D()];
  const ids = new Float32Array((mesh.geometry.positions.length / 3) * 4).fill(1);
  const skin = new Skin3D(
    mesh,
    bones,
    bones.map(mat4Identity),
    ids,
    ids.map((_, i) => +(i % 4 === 0)),
  );
  skin.update(true);
  const data = mesh.geometry.skin!,
    rev = data.revision;
  skin.update(true);
  expect(data.revision).toBe(rev);
  bones[1].x = 2;
  skin.update(true);
  expect([data.firstRow, data.endRow, data.revision]).toEqual([1, 2, rev + 1]);
  const x = mesh.geometry.positions[0];
  skin.update(false);
  expect(mesh.geometry.positions[0]).toBeCloseTo(x + 2);
  skin.update(true);
  expect(mesh.geometry.positions[0]).toBe(x);
  expect([data.firstRow, data.endRow]).toEqual([0, 3]);
});
test("IK drives bone orientations, retains segment lengths and clamps unreachable targets", () => {
  const limb = new LimbIK3D(0.3, 0.4);
  const base = new Vec3(1, 0.5, -2),
    pole = new Vec3(1, 1, -1);
  for (const target of [new Vec3(1, 0.83, -2), new Vec3(1.2, 0.19, -2), base, new Vec3(1, 3, -2)]) {
    limb.solve(base, target, pole);
    const a = mat4Point(limb.upper.updateWorldMatrix(), new Vec3(0, -0.3, 0));
    const b = mat4Point(limb.lower.updateWorldMatrix(), new Vec3(0, -0.4, 0));
    expect(a.distanceTo(limb.lower.position)).toBeLessThan(1e-5);
    expect(b.distanceTo(limb.tip)).toBeLessThan(1e-5);
  }
  expect(limb.tip.distanceTo(base)).toBeCloseTo(0.7);
  expect(() => alignVectors(new Vec3(), pole)).toThrow();
});
test("morph weights combine signed deltas and never mutate a shared template", () => {
  const base = Geometry3D.sphere(1, 12, 8),
    p = base.positions.slice(),
    a = p.map((_, i) => (i % 3 === 0 ? 1 : 0)),
    b = p.map((_, i) => (i % 3 === 2 ? 2 : 0));
  const m = new MorphMesh3D(base, new Material3D(), { grin: a, open: b });
  m.apply({ grin: -0.4, open: 0.7 });
  expect(m.geometry.positions[0]).toBeCloseTo(p[0] - 0.4);
  expect(m.geometry.positions[2]).toBeCloseTo(p[2] + 1.4);
  const rev = m.geometry.version;
  m.apply({ grin: -0.4, open: 0.7 });
  expect(m.geometry.version).toBe(rev);
  m.apply({});
  expect(m.geometry.positions).toEqual(p);
  expect(base.positions).toEqual(p);
  expect(() => m.apply({ unknown: 1 })).toThrow();
  expect(() => m.apply({ grin: NaN })).toThrow();
});
test("cloth maintains anchors and pushes free vertices outside collision spheres", () => {
  const m = new Cloth3D(0.6, 1, new Material3D(), 4, 9),
    g = m.geometry;
  const edge = g.positions.slice(0, 15),
    obstacle = { center: new Vec3(0, -0.31, -0.27), radius: 0.22 };
  for (let i = 0; i < 80; i++) m.simulate(1 / 60, new Vec3(0.48, -5, -3), [obstacle]);
  expect(g.positions.slice(0, 15)).toEqual(edge);
  expect(g.normals.every(Number.isFinite)).toBe(true);
  for (let i = 15; i < g.positions.length; i += 3)
    expect(
      new Vec3(g.positions[i], g.positions[i + 1], g.positions[i + 2]).distanceTo(obstacle.center),
    ).toBeGreaterThan(0.2199);
  const rev = g.version;
  m.simulate(0, new Vec3());
  expect(g.version).toBe(rev);
  expect(() => m.simulate(-1, new Vec3())).toThrow();
});
test("spring motion is stable under subdivision and pauses", () => {
  const a = new Spring3D(),
    b = new Spring3D(),
    target = new Vec3(0.1, 2, -1);
  a.step(target, 0.125);
  for (let i = 0; i < 15; i++) b.step(target, 1 / 120);
  expect(a.value.distanceTo(b.value)).toBeLessThan(1e-9);
  const prev = a.value.clone();
  a.step(target, 0);
  expect(a.value.distanceTo(prev)).toBeLessThan(1e-9);
});
test("batched emitters respect the cap, face the camera and release both buffers", () => {
  const camera = new Camera3D(),
    e = new SpriteEmitter3D(camera, 3);
  expect(e.emit(new Vec3(), new Vec3(1, 2, 0), 20, 1, 0.6, 0.1)).toBe(3);
  e.update(0.15);
  e.prepareRender3D();
  const p = e.geometry.positions.slice();
  camera.setPosition(5, 2, -1);
  e.prepareRender3D();
  expect(e.geometry.positions).not.toEqual(p);
  expect(e.geometry.indices.length).toBe(18);
  e.update(1);
  expect(e.visible).toBe(false);
  expect(e.activeCount).toBe(0);
  e.dispose();
  expect(e.geometry.disposed).toBe(true);
  expect(e.material.map?.disposed).toBe(true);
});
test("courier animation cycles across expressions, skeleton, cloth and renderer switches", () => {
  const scene = new Scene3D(),
    actor = scene.world3D.add(new Courier(true));
  for (let i = 0; i < motions.length; i++) {
    for (let f = 0; f < 18; f++) actor.pose(1 / 60, motions[i], expressions[i % expressions.length], -1);
    scene.collectFrame3D(true);
    expect(actor.machine.current).toBe(motions[i]);
    expect(
      actor.skins.every((s) => s.mesh.geometry.skin!.enabled && s.mesh.geometry.skin!.palette.every(Number.isFinite)),
    ).toBe(true);
    scene.collectFrame3D(false);
    expect(
      actor.skins.every((s) => !s.mesh.geometry.skin!.enabled && s.mesh.geometry.positions.every(Number.isFinite)),
    ).toBe(true);
  }
  actor.dispose();
  expect(actor.skins.every((s) => s.mesh.geometry.disposed)).toBe(true);
});

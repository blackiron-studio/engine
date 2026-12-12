import { test, expect } from "bun:test";
import {
  PhysicsWorld3D,
  Scene3D,
  Vec3,
  Mesh3D,
  Transform3D,
  Geometry3D,
  Articulation3D,
  Ragdoll3D,
  PhysicsLod3D,
  Fracture3D,
  fractureGrid3D,
  DeformableSurface3D,
  materialResponses3D,
  subdivideSurface3D,
  NativePhysicsWorld3D,
  mat4Point,
} from "../src/three/index.ts";
const sphere = { kind: "sphere", radius: 0.12 } as const,
  up = new Vec3(0, 1, 0),
  zero = new Vec3(),
  dt = 1 / 60;
const part = (id: string, node: Transform3D) => ({ id, node, shape: sphere });
test("anchored chain with a limited hinge and ball keeps anchors together, then releases every handle", async () => {
  const world = await PhysicsWorld3D.create();
  const pin = new Transform3D().setPosition(0, 3, 0),
    a = pin.add(new Transform3D().setPosition(0, -1, 0)),
    b = a.add(new Transform3D().setPosition(0, -1, 0));
  const rig = new Articulation3D(
    world,
    [part("b", b), part("a", a), { ...part("p", pin), fixed: true }],
    [
      { kind: "hinge", a: "p", b: "a", axis: new Vec3(0, 0, 1), anchorA: zero, anchorB: up, limits: [-0.3, 0.3] },
      { kind: "ball", a: "a", b: "b", anchorA: zero, anchorB: up },
    ],
  );
  expect(world.stats).toEqual({ bodies: 3, colliders: 3, joints: 2 });
  rig.body("b").applyImpulse({ x: 0.02, y: 0, z: 0 }, true);
  for (let i = 0; i < 120; i++) {
    rig.prepare(dt);
    world.step(dt);
    rig.sync();
  }
  expect(Math.abs(a.x)).toBeLessThan(0.32);
  expect(a.position.length).toBeCloseTo(1, 2);
  expect(b.position.length).toBeCloseTo(1, 2);
  expect(b.localToWorld(zero).x).toBeCloseTo(rig.body("b").translation().x, 4);
  rig.sleep();
  rig.wake();
  rig.dispose();
  rig.dispose();
  expect(world.stats).toEqual({ bodies: 0, colliders: 0, joints: 0 });
  world.dispose();
});
test("nested ragdoll with pivot offset hands off between animation and gravity without pose feedback", async () => {
  const world = await PhysicsWorld3D.create(),
    parent = new Transform3D().setPosition(2, 1, -1);
  parent.quaternion = [0, 1, 0, 0];
  const bone = parent.add(new Transform3D().setPosition(1, 2, 0)),
    center = new Vec3(0.25, 0, 0);
  const rig = new Ragdoll3D(world, [{ ...part("joint", bone), center }], [], 0);
  const tick = () => {
    rig.prepare(dt, () => {
      bone.y = 2;
      bone.quaternion = [0, 0, Math.SQRT1_2, Math.SQRT1_2];
    });
    world.step(dt);
    rig.sync();
  };
  tick();
  tick();
  expect(rig.body("joint").translation().y).toBeCloseTo(3.25);
  rig.blendTo(1, 0.2);
  for (let i = 0; i < 20; i++) tick();
  expect(rig.physicsWeight).toBe(1);
  expect(bone.y).toBeLessThan(1.6);
  const p = mat4Point(bone.updateWorldMatrix(), center);
  expect(p.y).toBeCloseTo(rig.body("joint").translation().y, 4);
  expect(p.x).toBeCloseTo(1, 4);
  rig.blendTo(0, 0.2);
  for (let i = 0; i < 14; i++) tick();
  expect(bone.y).toBe(2);
  expect(rig.body("joint").translation().y).toBeCloseTo(3.25, 4);
  world.dispose();
  expect(rig.bodies).toHaveLength(0);
});
test("bad joints and unsupported transforms roll back construction", async () => {
  const world = await PhysicsWorld3D.create();
  const a = part("a", new Transform3D()),
    b = part("b", new Transform3D());
  expect(
    () =>
      new Articulation3D(world, [a, b], [{ a: "a", b: "b", kind: "hinge", axis: zero, anchorA: zero, anchorB: zero }]),
  ).toThrow();
  expect(
    () => new Articulation3D(world, [a, b], [{ a: "a", b: "x", kind: "fixed", anchorA: zero, anchorB: zero }]),
  ).toThrow();
  b.node.setScale(2);
  expect(() => new Articulation3D(world, [a, b], [])).toThrow();
  expect(world.stats.bodies).toBe(0);
  world.dispose();
});
test("physics LOD freezes, uses hysteresis, and restores enabled bodies on disposal", async () => {
  const world = await PhysicsWorld3D.create(),
    body = world.createBody({ shape: sphere });
  const lod = new PhysicsLod3D(world, [body], 15, 3);
  expect(lod.update(16)).toBe(false);
  world.step(dt);
  expect(body.translation().y).toBe(0);
  expect(lod.update(13)).toBe(false);
  expect(lod.update(12)).toBe(true);
  world.step(dt);
  expect(body.translation().y).toBeLessThan(0);
  lod.update(40);
  lod.dispose();
  expect(body.isEnabled()).toBe(true);
  world.dispose();
});
test("indexed subdivision preserves the second UV set and bounds work", () => {
  const g = Geometry3D.plane(2, 2);
  g.uv1 = g.uvs.slice();
  const split = subdivideSurface3D(g, 3);
  expect(split.positions.length).toBe(81 * 3);
  expect(split.indices.length).toBe(128 * 3);
  expect(split.uv1).toEqual(split.uvs);
  expect(() => subdivideSurface3D(g, 14)).toThrow();
});
test("persistent dents stay local, preserve shared assets and survive mark eviction and reload", () => {
  const original = Geometry3D.plane(4, 4),
    mesh = new Mesh3D(original),
    other = new Mesh3D(original);
  mesh.staticShadow = true;
  const surface = new DeformableSurface3D(mesh, materialResponses3D.metal, { subdivisions: 4, maxMarks: 2 });
  expect(() => new DeformableSurface3D(mesh, materialResponses3D.metal)).toThrow();
  expect(surface.stamp(zero, up, 0.72, 1)).toBe(0);
  for (let i = 0; i < 4; i++) expect(surface.stamp(zero, up, 0.72, 5)).toBeGreaterThan(0);
  expect(surface.markCount).toBe(2);
  expect(mesh.children).toHaveLength(1);
  expect(Math.min(...mesh.geometry.positions.filter((_, i) => i % 3 === 1))).toBeCloseTo(-0.28);
  expect(mesh.geometry.normals.some((n, i) => i % 3 === 0 && Math.abs(n) > 0.01)).toBe(true);
  expect(other.geometry.positions[1]).toBe(0);
  const state = JSON.parse(JSON.stringify(surface.snapshot())),
    before = mesh.geometry.positions.slice();
  mesh.x = 8;
  expect((mesh.children[0] as Mesh3D).localToWorld(zero).x).toBeCloseTo(8);
  surface.reset();
  expect(mesh.children.length).toBe(0);
  surface.restore(state);
  expect(mesh.geometry.positions).toEqual(before);
  expect(() => surface.restore({ ...state, offsets: [[0, 0, 50, 0]] })).toThrow();
  expect(() => surface.restore({ ...state, mesh: "wrong" })).toThrow();
  expect(surface.snapshot()).toEqual(state);
  surface.dispose();
  expect(mesh.geometry).toBe(original);
  expect(mesh.staticShadow).toBe(true);
  expect(mesh.children.length).toBe(0);
});
test("material profiles separate brittle marks, yielding surfaces and soft impressions", () => {
  const hits = [materialResponses3D.glass, materialResponses3D.metal, materialResponses3D.snow].map((m) => {
    const surface = new DeformableSurface3D(new Mesh3D(Geometry3D.plane()), m, { subdivisions: 2 });
    surface.stamp(zero, up, 0.4, 3);
    const x = surface.snapshot().offsets.map((o) => -o[2]);
    surface.dispose();
    return Math.max(0, ...x);
  });
  expect(hits[0]).toBe(0);
  expect(hits[1]).toBeGreaterThan(0);
  expect(hits[2]).toBeGreaterThan(hits[1]);
});
test("fracture accumulates local stress, retains alternate paths and drops unsupported islands", async () => {
  const world = await PhysicsWorld3D.create(),
    layout = fractureGrid3D(zero, new Vec3(2, 3, 0.3), 2, 3, 0.02);
  const wall = new Fracture3D(world, layout, materialResponses3D.stone);
  const load = (i: number) => wall.apply(layout.pieces[i].node.position, 0.45, 3, new Vec3(0, 0, 1));
  expect(load(0)).toEqual([]);
  expect(load(0)).toEqual([0]);
  expect(wall.released).toBe(1);
  world.step(dt);
  expect(layout.pieces[0].node.z).toBeGreaterThan(0);
  expect(load(1)).toEqual([]);
  expect(load(1)).toEqual([1, 2, 3, 4, 5]);
  for (let i = 0; i < 8; i++) world.step(dt);
  expect(layout.pieces[5].node.y).toBeLessThan(2.5);
  wall.reset();
  expect(wall.released).toBe(0);
  expect(world.stats.bodies).toBe(6);
  expect(layout.pieces[0].node.z).toBe(0);
  wall.dispose();
  expect(world.stats.bodies).toBe(0);
  const glass = new Fracture3D(world, layout, materialResponses3D.glass);
  expect(glass.apply(layout.pieces[5].node.position, 0.5, 1)).toEqual([5]);
  world.dispose();
  expect(glass.bodies).toHaveLength(0);
});
test("two scene-bound rigs share a single step and respect pause", async () => {
  const scene = new Scene3D(640, 480);
  const world = await scene.enablePhysics3D();
  const a = new Transform3D(),
    b = new Transform3D().setPosition(2, 0, 0);
  const rig = new Articulation3D(scene.dynamics3D, [part("a", a)], []),
    other = new Articulation3D(scene.dynamics3D, [part("b", b)], [], 0);
  scene.bindRig3D(rig);
  scene.bindRig3D(other, () => {
    b.x = 4;
  });
  scene.updateTree(dt);
  expect(rig.body("a").linvel().y).toBeCloseTo(-9.81 * dt, 4);
  expect(a.y).toBeLessThan(0);
  expect(other.body("b").translation().x).toBeCloseTo(4);
  scene.world3D.paused = true;
  const y = a.y;
  scene.updateTree(dt);
  expect(a.y).toBe(y);
  rig.dispose();
  scene.world3D.paused = false;
  scene.updateTree(dt);
  expect(world.stats.bodies).toBe(1);
  world.dispose();
});
test("native adapter sends joint handles and complete kinematic targets", () => {
  const calls: Record<string, unknown>[] = [];
  let id = 0;
  const world = new NativePhysicsWorld3D((raw) => {
    const c = JSON.parse(raw);
    calls.push(c);
    const value =
      c.op === "create"
        ? 1
        : c.op === "createBody"
          ? { id: ++id, position: c.options.position, rotation: { x: 0, y: 0, z: 0, w: 1 }, velocity: zero }
          : null;
    return JSON.stringify({ value });
  });
  const rig = new Articulation3D(
    world,
    [part("p", new Transform3D()), part("q", new Transform3D())],
    [{ a: "p", b: "q", kind: "ball", anchorA: zero, anchorB: up }],
    0,
  );
  rig.prepare(dt);
  rig.blendTo(1);
  rig.prepare(dt);
  expect(calls.find((c) => c.op === "joint")).toMatchObject({ a: 1, b: 2, kind: "ball" });
  expect(calls.filter((c) => c.mode === "target")).toHaveLength(2);
  expect(calls.find((c) => c.mode === "target")?.rotation).toEqual([0, 0, 0, 1]);
  expect(calls.filter((c) => c.mode === "dynamic")).toHaveLength(2);
  world.dispose();
  expect(calls.filter((c) => c.op === "removeBody")).toHaveLength(2);
});

import { test, expect } from "bun:test";
import { HeadlessPlatform } from "../src/platform/headless.ts";
import {
  AnimationClip3D,
  AnimationGraph3D,
  AnimationPlayer3D,
  Geometry3D,
  LodMesh3D,
  Material3D,
  Mesh3D,
  Node3D,
  PointLight3D,
  Ribbon3D,
  Scene3D,
  ShapeBuilder3D,
  Texture3D,
  Transform3D,
  Vec3,
  WorldStream3D,
  bakeIrradiance,
  hiddenByBox,
  loadGltf,
  twoBoneIK,
} from "../src/three/index.ts";
import { LightClusters } from "../src/three/clusters.ts";

test("clusters address all 128 source records, exclude rear lights and count overflow", () => {
  const scene = new Scene3D();
  scene.camera3D.setPosition(0, 0, 8).lookAt(0, 0, 0);
  for (let i = 0; i < 128; i++) scene.world3D.add(new PointLight3D(0x71c8ff, 1, 1));
  scene.world3D.add(new PointLight3D(0xffffff, 255, 1)).z = 14;
  const c = new LightClusters();
  c.build(scene.collectFrame3D(), 1280, 720);
  expect(c.count).toBe(128);
  expect(c.data[3 * 384 + 31 * 8 + 3]).toBe(1);
  expect(c.overflow).toBeGreaterThan(0);
  expect(Math.max(...c.data.subarray(1536))).toBe(24);
  scene.world3D.clear();
  scene.camera3D.projection = "orthographic";
  scene.world3D.add(new PointLight3D(0x00ff00, 2, 1));
  c.build(scene.collectFrame3D(), 320, 200);
  expect(c.count).toBe(1);
  expect(c.overflow).toBe(0);
  expect(c.data[5]).toBe(2);
  expect(c.data.includes(1, 1536)).toBe(true);
});

test("distance bands retain detail near the threshold and box occlusion is conservative", () => {
  const scene = new Scene3D(),
    a = Geometry3D.sphere(),
    b = Geometry3D.box();
  const node = scene.world3D.add(
    new LodMesh3D(
      [
        { distance: 0, geometry: a },
        { distance: 10, geometry: b },
      ],
      new Material3D(),
    ),
  );
  for (const [z, detailed] of [
    [11, false],
    [9.9, false],
    [8, true],
    [10.5, true],
  ] as const) {
    scene.camera3D.setPosition(0, 0, z);
    scene.collectFrame3D();
    expect(node.geometry === a).toBe(detailed);
  }
  const box = { min: new Vec3(-2, -2, -1), max: new Vec3(2, 2, 1) };
  expect(hiddenByBox(new Vec3(0, 0, 6), new Vec3(0, 0, -4), 1, box)).toBe(true);
  expect(hiddenByBox(new Vec3(0, 0, 6), new Vec3(3, 0, -4), 2, box)).toBe(false);
  expect(hiddenByBox(new Vec3(), new Vec3(0, 0, -4), 1, box)).toBe(false);
});

test("cancelled cell completions release their contents and re-entry queues once", async () => {
  const root = new Node3D(),
    events: number[] = [];
  const gate = Promise.withResolvers<void>();
  const stream = new WorldStream3D(
    root,
    10,
    async (x) => {
      events.push(x);
      await gate.promise;
      return {
        root: new Node3D(),
        dispose() {
          events.push(-9);
        },
      };
    },
    (e) => {
      throw e;
    },
    1,
  );
  stream.focus(0, 0, 0);
  stream.focus(12, 0, 0);
  stream.focus(0, 0, 0);
  gate.resolve();
  await Bun.sleep(5);
  expect(events).toEqual([0, -9, 0]);
  expect(stream.active).toBe(1);
  stream.dispose();
  expect(root.children.length).toBe(0);
  expect(events.at(-1)).toBe(-9);
});

test("BC1 mip extents, alpha fallback, invalidation and irradiance occlusion", () => {
  const data = new Uint8Array(8 * 4 * 4).fill(255);
  const map = new Texture3D(8, 4, data, "linear", "repeat", "repeat", "linear-mipmap-linear");
  expect(map.compress()).toBe(true);
  expect(map.blocks?.map((x) => x.length)).toEqual([16, 8, 8, 8]);
  data[3] = 0;
  map.update(data);
  expect(map.blocks).toBeNull();
  expect(map.compress()).toBe(false);
  const field = bakeIrradiance(8, 2, [{ position: new Vec3(), color: 0xffffff, power: 1 }], (p) => p.x < 0);
  expect(field.map.data[0]).toBe(0);
  expect(field.map.data[7 * 4]).toBeGreaterThan(0);
});

test("glTF morph clip and secondary UV data stay local to the animated instance", async () => {
  const values = new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 1]);
  const platform = new HeadlessPlatform({ root: null });
  platform.files.set("mesh.bin", values.buffer);
  platform.files.set(
    "face.gltf",
    JSON.stringify({
      asset: { version: "2.0" },
      buffers: [{ uri: "mesh.bin", byteLength: 104 }],
      bufferViews: [{ buffer: 0, byteLength: 104 }],
      accessors: ["VEC3", "VEC3", "VEC2", "SCALAR"].map((type, i) => ({
        componentType: 5126,
        type,
        count: i === 3 ? 2 : 3,
        bufferView: 0,
        byteOffset: [0, 36, 72, 96][i],
      })),
      meshes: [{ extras: { targetNames: ["smile"] }, primitives: [{ attributes: { POSITION: 0, TEXCOORD_1: 2 }, targets: [{ POSITION: 1 }] }] }],
      nodes: [{ mesh: 0 }],
      animations: [{ samplers: [{ input: 3, output: 3 }], channels: [{ sampler: 0, target: { node: 0, path: "weights" } }] }],
    }),
  );
  const asset = await loadGltf(platform, "face.gltf"),
    a = asset.instantiate(),
    b = asset.instantiate();
  a.clips[0].sample(0.5);
  a.prepareRender3D();
  const g = a.findAll(Mesh3D)[0].geometry;
  expect(g.uv1?.[2]).toBe(1);
  expect(g.positions[2]).toBe(0.5);
  const face = a.findAll(Transform3D)[0];
  face.setMorph("smile", 0.85);
  a.prepareRender3D();
  expect(g.positions[2]).toBeCloseTo(0.85);
  expect(() => face.setMorph("bogus", 1)).toThrow();
  expect(b.findAll(Mesh3D)[0].geometry.positions[2]).toBe(0);
  a.dispose();
  b.dispose();
  asset.dispose();
  expect(g.disposed).toBe(true);
});

test("clip transition, IK and pinned cloth", () => {
  const node = new Transform3D(),
    player = new AnimationPlayer3D();
  const clip = (x: number) =>
    new AnimationClip3D("pose", [
      {
        target: node,
        path: "translation",
        interpolation: "LINEAR",
        times: new Float32Array([0, 1]),
        values: new Float32Array([x, 0, 0, x, 0, 0]),
      },
    ]);
  const graph = new AnimationGraph3D(player, { idle: { clip: clip(0) }, stride: { clip: clip(10) } });
  graph.enter("idle");
  graph.enter("stride", 1);
  player.update(0.5);
  expect(node.x).toBeCloseTo(5);
  const ik = twoBoneIK(new Vec3(), new Vec3(1, 0, 0), new Vec3(0, 1, 0), 1, 1);
  expect(ik.joint.y).toBeCloseTo(Math.sqrt(0.75));
  expect(ik.end.distanceTo(ik.joint)).toBeCloseTo(1);
  expect(twoBoneIK(new Vec3(), new Vec3(12, 0, 0), new Vec3(), 1, 1).reachable).toBe(false);
  const cloth = new Ribbon3D(0.3, 1, new Material3D());
  for (let i = 0; i < 60; i++) cloth.simulate(1 / 60, new Vec3(0, -6, -2));
  expect(cloth.geometry.positions[1]).toBe(0);
  expect(cloth.geometry.positions.at(-2)!).toBeLessThan(-0.2);
  expect(cloth.geometry.normals.every(Number.isFinite)).toBe(true);
});
test("large refinery meshes merge without argument stack overflow", () => {
  const shape = new ShapeBuilder3D();
  for (let i = 0; i < 2800; i++) shape.box(1, 1, 1, { at: [i, 0, 0] });
  expect(shape.buildOne()?.positions.length).toBeGreaterThan(125000);
});
test("Blender sunbird ships with both wing tracks and renders independently", async () => {
  const asset = await loadGltf(new HeadlessPlatform({ root: import.meta.dir + "/../examples/lumen/assets" }), "sunbird.glb");
  const instance = asset.instantiate();
  expect(instance.clips.flatMap((c) => c.channels).length).toBeGreaterThanOrEqual(2);
  expect(instance.findAll(Mesh3D).length).toBeGreaterThan(2);
  instance.dispose();
  asset.dispose();
});

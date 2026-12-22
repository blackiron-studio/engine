import { expect, test } from "bun:test";
import {
  AnimationClip3D,
  AnimationPlayer3D,
  Debris3D,
  Geometry3D,
  Mesh3D,
  Node3D,
  Scene3D,
  Skin3D,
  Transform3D,
  loadGltf,
  mat4Identity,
  mat4Invert,
  mat4Multiply,
} from "../src/three/index.ts";
import type { Platform } from "../src/platform/types.ts";

/** One triangle, with room for a test to add materials, nodes and animations. */
function triangle(extra: Record<string, unknown> = {}, primitive: Record<string, unknown> = {}) {
  const data = new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0]);
  const json = {
    asset: { version: "2.0" },
    buffers: [{ byteLength: 72, uri: "data:application/octet-stream;base64," + Buffer.from(data.buffer).toString("base64") }],
    bufferViews: [
      { buffer: 0, byteLength: 36 },
      { buffer: 0, byteOffset: 36, byteLength: 8 },
      { buffer: 0, byteOffset: 48, byteLength: 24 },
    ],
    accessors: [
      { bufferView: 0, componentType: 5126, count: 3, type: "VEC3" },
      { bufferView: 1, componentType: 5126, count: 2, type: "SCALAR" },
      { bufferView: 2, componentType: 5126, count: 2, type: "VEC3" },
    ],
    meshes: [{ primitives: [{ attributes: { POSITION: 0 }, ...primitive }] }],
    nodes: [{ mesh: 0 }],
    ...extra,
  };
  const platform = { loadBytes: async () => new TextEncoder().encode(JSON.stringify(json)) } as unknown as Platform;
  return loadGltf(platform, "triangle.gltf");
}
const slide = (node: Transform3D, x: number, times = [0]) =>
  new AnimationClip3D("slide", [
    {
      target: node,
      path: "translation",
      times: new Float32Array(times),
      values: new Float32Array(times.flatMap(() => [x, 0, 0])),
      interpolation: "LINEAR",
    },
  ]);
/** Two joints, the second a child of the first, driving a box. */
function rig() {
  const root = new Transform3D(),
    hip = root.add(new Transform3D()),
    knee = hip.add(new Transform3D()),
    geometry = Geometry3D.box(),
    count = geometry.positions.length / 3,
    joints = new Float32Array(count * 4),
    weights = new Float32Array(count * 4);
  knee.y = 1;
  for (let i = 0; i < count; i++) {
    joints[i * 4] = i % 2;
    weights[i * 4] = 1;
  }
  const mesh = root.add(new Mesh3D(geometry));
  const skin = new Skin3D(mesh, [hip, knee], [mat4Identity(), mat4Identity()], joints, weights);
  return { root, hip, knee, mesh, skin };
}

test("an OPAQUE glTF material ignores the alpha of its base color factor", async () => {
  const factor = { baseColorFactor: [1, 1, 1, 0.25] };
  const asset = await triangle(
    { materials: [{ pbrMetallicRoughness: factor }, { pbrMetallicRoughness: factor, alphaMode: "BLEND" }], meshes: [
      { primitives: [{ attributes: { POSITION: 0 }, material: 0 }, { attributes: { POSITION: 0 }, material: 1 }] },
    ] },
  );
  const [opaque, blended] = asset.instantiate().findAll(Mesh3D);
  expect(opaque.material.opacity).toBe(1);
  expect(blended.material.opacity).toBe(0.25);
});

test("a glTF channel without a target node is skipped instead of rejecting the model", async () => {
  const asset = await triangle({
    animations: [
      {
        samplers: [{ input: 1, output: 2 }],
        channels: [
          { sampler: 0, target: { path: "translation" } },
          { sampler: 0, target: { node: 0, path: "translation" } },
        ],
      },
    ],
  });
  expect(asset.instantiate().clips[0].channels.length).toBe(1);
});

test("embedded base64 buffers decode every byte value and all padding lengths", async () => {
  for (const length of [36, 37, 38]) {
    const bytes = new Uint8Array(length);
    bytes.set(new Uint8Array(new Float32Array([1.5, -2.25, 3e-7, 4, 5, 6, 7, 8, 9]).buffer));
    const asset = await triangle({
      buffers: [{ byteLength: length, uri: "data:;base64," + Buffer.from(bytes).toString("base64") }],
      bufferViews: [{ buffer: 0, byteLength: 36 }],
      accessors: [{ bufferView: 0, componentType: 5126, count: 3, type: "VEC3" }],
    });
    const [mesh] = asset.instantiate().findAll(Mesh3D);
    expect(Array.from(mesh.geometry.positions)).toEqual(Array.from(new Float32Array([1.5, -2.25, 3e-7, 4, 5, 6, 7, 8, 9])));
  }
  await expect(
    triangle({ buffers: [{ byteLength: 36, uri: "data:;base64,A=BC" }] }),
  ).rejects.toThrow("Invalid base64 buffer");
});

test("a crossfade into a single-pose or short clip plays out instead of snapping", () => {
  const node = new Transform3D(),
    player = new AnimationPlayer3D();
  node.x = 10;
  let finished = 0;
  player.onFinished = () => finished++;
  player.transition(slide(node, 0), 0.4, false);
  player.update(0.1);
  expect(node.x).toBeCloseTo(7.5, 5);
  player.update(0.1);
  expect(node.x).toBeCloseTo(5, 5);
  player.update(0.3);
  expect(node.x).toBe(0);
  expect(player.playing).toBe(false);
  expect(finished).toBe(1);
  // Stopping by hand still freezes the pose.
  node.x = 10;
  player.transition(slide(node, 0, [0, 5]), 0.4);
  player.update(0.1);
  player.playing = false;
  player.update(0.1);
  expect(node.x).toBeCloseTo(7.5, 5);
});

test("a joint or a whole character scaled to zero does not stop the game", () => {
  for (const gpu of [true, false]) {
    const limb = rig();
    limb.knee.scale.set(0, 0, 0);
    limb.skin.update(gpu);
    const g = limb.mesh.geometry;
    expect([...g.positions, ...g.normals, ...g.skin!.palette].every(Number.isFinite)).toBe(true);
    const actor = rig();
    actor.root.scale.set(0, 0, 0);
    actor.skin.update(gpu);
    actor.root.scale.set(1, 1, 1);
    actor.hip.x = 3;
    actor.skin.update(true);
    expect(actor.mesh.geometry.skin!.palette[12]).toBeCloseTo(3, 5);
  }
});

test("skin palettes follow the full joint hierarchy, reparenting included", () => {
  const { root, hip, knee, mesh, skin } = rig();
  const holder = new Node3D().setPosition(4, 0, 0);
  holder.add(root);
  const expected = (joint: Transform3D) => {
    const inverse = mat4Identity();
    mat4Invert(inverse, mesh.updateWorldMatrix());
    return Array.from(mat4Multiply(mat4Identity(), inverse, joint.updateWorldMatrix()));
  };
  const check = () => {
    skin.update(true);
    const palette = mesh.geometry.skin!.palette;
    [hip, knee].forEach((joint, i) =>
      expected(joint).forEach((v, k) => expect(palette[i * 32 + k]).toBeCloseTo(v, 5)),
    );
  };
  hip.quaternion = [Math.sin(0.4), 0, 0, Math.cos(0.4)];
  hip.position.set(1, 2, 3);
  check();
  root.add(knee);
  knee.x = 7;
  check();
});

test("fast-forward and long steps advance 3D physics instead of throwing", async () => {
  const scene = new Scene3D();
  const world = await scene.enablePhysics3D({ x: 0, y: 0, z: 0 });
  const body = world.createBody({ position: { x: 0, y: 0, z: 0 }, shape: { kind: "sphere", radius: 0.5 } });
  body.setLinvel({ x: 1, y: 0, z: 0 }, true);
  scene.timeScale = 20;
  for (let i = 0; i < 6; i++) scene.updateTree(1 / 60);
  expect(body.translation().x).toBeCloseTo(2, 3);
  scene.detach();
});

test("no further collision callbacks arrive once a callback has ended the scene", async () => {
  const scene = new Scene3D();
  const world = await scene.enablePhysics3D();
  world.createBody({ type: "fixed", shape: { kind: "box", halfExtents: [5, 1, 5] } });
  for (const x of [-2, 2]) world.createBody({ position: { x, y: 1.6, z: 0 }, shape: { kind: "sphere", radius: 0.5 } });
  let hits = 0;
  world.onBodyCollision = () => {
    hits++;
    scene.detach();
  };
  for (let i = 0; i < 60 && !hits; i++) scene.updateTree(1 / 60);
  expect(hits).toBe(1);
});

test("clearing debris from a bounce callback ends that update safely", () => {
  const debris = new Debris3D();
  const fall = { velocity: { x: 0, y: -10, z: 0 }, onBounce: () => debris.reset() };
  for (let i = 0; i < 3; i++) debris.launch(new Node3D().setPosition(i, 0.12, 0), fall);
  debris.update(1 / 60);
  expect(debris.count).toBe(0);
});

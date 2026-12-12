import { test, expect } from "bun:test";
import { HeadlessPlatform } from "../src/platform/headless.ts";
import { Native3DEncoder } from "../src/three/native.ts";
import {
  Vec3,
  Camera3D,
  Node3D,
  Geometry3D,
  Texture3D,
  Material3D,
  Mesh3D,
  Scene3D,
  PointLight3D,
  Transform3D,
  Radiosity3D,
  buildMeshlets3D,
  visibleMeshlets3D,
  encodeGeometryPage3D,
  decodeGeometryPage3D,
  streamGeometry3D,
  loadModel3D,
  bindBVH3D,
  loadScan3D,
  displaceGeometry,
} from "../src/three/index.ts";

test("patch transfer responds to moving lights and blocked paths and conserves chroma", () => {
  const scene = new Scene3D();
  scene.environment.sunIntensity = 0;
  const source = scene.world3D.add(new PointLight3D(0xff0000, 8, 5));
  const patches = [
    { position: new Vec3(-1, 0, 0), normal: new Vec3(1, 0, 0), area: 3, albedo: 0xffffff },
    { position: new Vec3(1, 0, 0), normal: new Vec3(-1, 0, 0), area: 3, albedo: 0xffffff },
  ];
  const field = new Radiosity3D(patches, 2, 8);
  field.update(scene.collectFrame3D(), 1);
  const first = field.map.data.slice(),
    gain = field.gain;
  expect(first[4 * 28]).toBeGreaterThan(0);
  expect(first[4 * 28 + 1]).toBe(0);
  field.update(scene.collectFrame3D(), 3);
  expect(field.map.data[4 * 28] * field.gain).toBeGreaterThan(first[4 * 28] * gain);
  expect(field.map.data[4 * 28] * field.gain).toBeGreaterThan(255);
  source.x = 20;
  field.update(scene.collectFrame3D());
  expect(field.map.data[4 * 28]).toBe(0);
  source.x = 0;
  const covered = new Radiosity3D(patches, 2, 8, () => true);
  covered.update(scene.collectFrame3D());
  expect(covered.map.data[4 * 28]).toBe(0);
  field.dispose();
  covered.dispose();
  expect(field.map.disposed).toBe(true);
});

test("meshlets preserve every oriented triangle and bound every referenced vertex", () => {
  const g = Geometry3D.sphere(1, 31, 16),
    set = buildMeshlets3D(g, 24, 30);
  const tris = (v: Uint32Array) =>
    Array.from({ length: v.length / 3 }, (_, i) => v.slice(i * 3, i * 3 + 3).join(",")).sort();
  expect(tris(set.indices)).toEqual(tris(g.indices));
  for (const c of set.clusters) {
    const ids = new Set(set.indices.subarray(c.first, c.first + c.count));
    expect(c.vertices).toBe(ids.size);
    expect(ids.size).toBeLessThanOrEqual(24);
    expect(c.count).toBeLessThanOrEqual(90);
    for (const v of ids)
      expect(c.center.distanceTo(new Vec3(...g.positions.subarray(v * 3, v * 3 + 3)))).toBeLessThanOrEqual(
        c.radius + 1e-6,
      );
  }
  expect(() => buildMeshlets3D(g, 2)).toThrow();
});

test("meshlet visibility rejects a solid occluder and never applies perspective tests in orthographic mode", () => {
  const c = new Camera3D().setPosition(0, 0, 6).lookAt(0, 0, 0);
  c.updateMatrices(1);
  const set = buildMeshlets3D(Geometry3D.sphere());
  const box = { min: new Vec3(-2, -2, 2), max: new Vec3(2, 2, 3) };
  expect(visibleMeshlets3D(set, c, [box])).toHaveLength(0);
  c.projection = "orthographic";
  c.updateMatrices(1);
  expect(visibleMeshlets3D(set, c, [box])).toHaveLength(set.clusters.length);
  c.lookAt(0, 0, 9);
  c.updateMatrices(1);
  expect(visibleMeshlets3D(set, c)).toHaveLength(0);
});

test("geometry page roundtrip validates budgets, attributes and indices", () => {
  const g = Geometry3D.box();
  g.uv1 = g.uvs.slice();
  const data = encodeGeometryPage3D(g),
    out = decodeGeometryPage3D(data);
  expect(out.uv1).toEqual(g.uv1);
  expect(out.positions).toEqual(g.positions);
  expect(() => decodeGeometryPage3D(data, data.byteLength - 1)).toThrow();
  expect(() => decodeGeometryPage3D(data.slice(0, -4))).toThrow();
  new Uint32Array(data, data.byteLength - 4)[0] = 10000;
  expect(() => decodeGeometryPage3D(data)).toThrow();
});

test("streamed pages release CPU and attached resources on eviction, skip stale reads", async () => {
  const root = new Node3D(),
    data = encodeGeometryPage3D(Geometry3D.box());
  const seen: Mesh3D[] = [];
  let released = 0;
  const blocker = Promise.withResolvers<ArrayBuffer>();
  const stream = streamGeometry3D(
    root,
    2,
    new Material3D(),
    async (x) => (x === 1 ? blocker.promise : data),
    (e) => {
      throw e;
    },
    {
      concurrency: 1,
      mount: (m) => {
        seen.push(m);
        return () => released++;
      },
    },
  );
  stream.focus(0, 0, 0);
  await Bun.sleep(0);
  expect(root.children.length).toBe(1);
  stream.focus(2, 0, 0);
  await Bun.sleep(0);
  stream.focus(4, 0, 0);
  blocker.resolve(data);
  await Bun.sleep(0);
  expect(seen).toHaveLength(2);
  expect(seen[0].geometry.disposed).toBe(true);
  expect(released).toBe(1);
  stream.dispose();
  expect(released).toBe(2);
  expect(root.children).toHaveLength(0);
});

test("displacement resamples height and retains UV1 and source mesh", () => {
  const g = Geometry3D.plane(),
    h = new Texture3D(2, 1, [0, 0, 0, 255, 255, 255, 255, 255], "linear", "clamp");
  g.uv1 = g.uvs.slice();
  const out = displaceGeometry(g, h, 2);
  expect(out.positions[1]).toBe(-1);
  expect(out.positions[4]).toBe(1);
  expect(out.normals[0]).toBeLessThan(0);
  expect(out.radius).toBeGreaterThan(g.radius);
  expect(g.positions[1]).toBe(0);
  expect(out.uv1).toEqual(g.uv1);
  h.dispose();
  expect(() => displaceGeometry(g, h, 1)).toThrow();
});

test("scanned maps pack linear ORM, flip DirectX green and release retained images", async () => {
  const platform = new HeadlessPlatform({ root: null });
  for (const [name, value] of Object.entries({ c: 200, n: 150, a: 36, r: 52, m: 68, h: 82 }))
    platform.files.set(name, { width: 1, height: 1, data: new Uint8ClampedArray([value, 90, 160, 255]) });
  const scan = await loadScan3D(platform, {
    baseColor: "c",
    normal: "n",
    roughness: "r",
    occlusion: "a",
    metalness: "m",
    height: "h",
    directX: true,
  });
  const mat = scan.material;
  expect([...mat.metallicRoughnessMap!.data]).toEqual([36, 52, 68, 255]);
  expect(mat.occlusionMap).toBe(mat.metallicRoughnessMap);
  expect(mat.normalMap!.data[1]).toBe(165);
  expect(mat.metallic).toBe(1);
  scan.dispose();
  expect(scan.height!.disposed).toBe(true);
  expect(mat.map!.disposed).toBe(true);
  platform.files.set("r", { width: 2, height: 1, data: new Uint8ClampedArray(8) });
  await expect(loadScan3D(platform, { baseColor: "c", roughness: "r", metalness: "m" })).rejects.toThrow("dimensions");
});
const capture = `HIERARCHY ROOT Hips {
 OFFSET 0 0 0 CHANNELS 6 Xposition Yposition Zposition Zrotation Xrotation Yrotation
 JOINT Arm { OFFSET 0 1 0 CHANNELS 3 Xrotation Yrotation Zrotation End Site { OFFSET 1 0 0 } }
} MOTION Frames: 2 Frame Time: 0.1
0 0 0 0 0 0 0 0 0
50 0 0 90 90 0 0 90 0`;

test("BVH honours channel order, unit conversion, in-place playback and missing tracks", () => {
  const root = new Transform3D();
  root.name = "pelvis";
  root.x = 2;
  const a = bindBVH3D(capture, root, { scale: 0.01, names: { Hips: "pelvis" } });
  expect(a.missing).toEqual(["Arm"]);
  a.clip.sample(0.2);
  expect(root.x).toBeCloseTo(2.5);
  root.quaternion.forEach((q) => expect(q).toBeCloseTo(0.5));
  const b = bindBVH3D(capture, root, { inPlace: true, names: { Hips: "pelvis", Arm: null }, strict: true });
  expect(b.clip.channels).toHaveLength(1);
  expect(() => bindBVH3D(capture, root, { strict: true })).toThrow("Unmapped");
  expect(() => bindBVH3D(capture.slice(0, -2), root, { names: { Hips: "pelvis" } })).toThrow("Truncated");
});

test("glTF recipes share material resources and bind captured motion per instance", async () => {
  const platform = new HeadlessPlatform({ root: null });
  platform.files.set("m.bin", new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]).buffer);
  platform.files.set(
    "m.gltf",
    JSON.stringify({
      asset: { version: "2.0" },
      buffers: [{ uri: "m.bin", byteLength: 36 }],
      bufferViews: [{ buffer: 0, byteLength: 36 }],
      accessors: [{ componentType: 5126, type: "VEC3", count: 3, bufferView: 0 }],
      materials: [{ name: "coat" }],
      meshes: [{ primitives: [{ attributes: { POSITION: 0 }, material: 0 }] }],
      nodes: [{ name: "Hips", mesh: 0 }],
    }),
  );
  platform.files.set("walk.bvh", capture);
  const asset = await loadModel3D(platform, {
    url: "m.gltf",
    materials: { coat: { options: { surfaceModel: "fabric" } } },
    captures: [{ url: "walk.bvh", name: "walk", scale: 0.01 }],
  });
  const a = asset.instantiate(),
    b = asset.instantiate();
  const m = a.findAll(Mesh3D)[0];
  expect(m.material.surfaceModel).toBe("fabric");
  expect(m.material).toBe(b.findAll(Mesh3D)[0].material);
  expect(a.clips[0].name).toBe("walk");
  a.clips[0].sample(0.2);
  expect(a.findAll(Transform3D)[0].x).toBeCloseTo(0.5);
  expect(b.findAll(Transform3D)[0].x).toBe(0);
  a.dispose();
  b.dispose();
  asset.dispose();
  expect(m.geometry.disposed).toBe(true);
});
test("native surface parameters stay in the 180 word ABI and preserve Lambert", () => {
  const s = new Scene3D();
  for (const surfaceModel of ["skin", "hair", "fabric"] as const)
    s.world3D.add(new Mesh3D(Geometry3D.box(), new Material3D({ surfaceModel, surfaceStrength: 0.4, thickness: 0.7 })));
  s.world3D.add(
    new Mesh3D(Geometry3D.box(), new Material3D({ shading: "lambert", surfaceModel: "hair", lambertAmbient: 0.2 })),
  );
  const out = JSON.parse(new Native3DEncoder().encode(s.collectFrame3D()));
  expect(out.meshes.map((m: { uniforms: number[] }) => m.uniforms[70])).toEqual([-1, -2, -3, 1]);
  expect(out.meshes[0].uniforms).toHaveLength(180);
  expect(out.meshes[0].uniforms[83]).toBeCloseTo(0.4);
  expect(out.meshes[0].uniforms[87]).toBeCloseTo(0.7);
  expect(out.meshes[3].uniforms[83]).toBeCloseTo(0.2);
});

import { test, expect } from "bun:test";
import {
  AutoLod3D,
  Scene3D,
  Geometry3D,
  Material3D,
  Mesh3D,
  Node3D,
  Vec3,
  WorldStream3D,
  Weather3D,
  grassGeometry,
  projectDecals,
  decalTexture,
  surfaceField,
  terrainGeometry,
} from "../src/three/index.ts";
import { Native3DEncoder } from "../src/three/native.ts";

test("one generated chain is shared by near and far instances and retains alternate UVs", () => {
  const scene = new Scene3D(),
    source = Geometry3D.sphere(1, 42, 24);
  source.uv1 = source.uvs.slice();
  const lod = new AutoLod3D(source),
    mat = new Material3D();
  const near = scene.world3D.add(lod.mesh(mat)),
    far = scene.world3D.add(lod.mesh(mat)).setPosition(0, 0, -300);
  scene.camera3D.setPosition(0, 0, 4).lookAt(0, 0, 0);
  scene.collectFrame3D();
  expect(near.geometry).toBe(source);
  expect(far.geometry.indices.length).toBeLessThan(source.indices.length / 2);
  expect(far.geometry.uv1?.length).toBe(far.geometry.uvs.length);
  expect(far.geometry.normals.every(Number.isFinite)).toBe(true);
  far.setPosition(0, 0, 0);
  scene.collectFrame3D();
  expect(far.geometry).toBe(source);
  lod.dispose();
  expect(source.disposed).toBe(false);
  expect(lod.levels.at(-1)?.disposed).toBe(true);
  expect(() => new AutoLod3D(source, [20, 30])).toThrow();
});

test("screen size respects orthographic zoom, parent scale and hysteresis", () => {
  const s = new Scene3D(960, 540),
    cam = s.camera3D;
  const lod = new AutoLod3D(Geometry3D.sphere(1, 20, 20), [100]);
  const parent = s.world3D.add(new Node3D()),
    m = parent.add(lod.mesh(new Material3D()));
  cam.projection = "orthographic";
  cam.orthoWidth = 0;
  const set = (px: number) => {
    cam.orthoHeight = (2 * lod.source.radius * 540) / px;
    s.collectFrame3D();
    return m.level;
  };
  expect(set(88)).toBe(1);
  m.z = -100;
  expect(set(105)).toBe(1);
  expect(set(115)).toBe(0);
  expect(set(95)).toBe(0);
  parent.setScale(0.4);
  expect(set(150)).toBe(1);
});

test("decal clips against a transformed receiver and the projection volume", () => {
  const root = new Node3D().setPosition(9, 3, 7);
  const mesh = root.add(new Mesh3D(terrainGeometry({ segments: 5, width: 4, depth: 4, height: (x) => x * 0.08 })));
  const mark = { center: new Vec3(10, 3, 7), width: 3, height: 2, depth: 0.8, angle: 0.4 };
  const g = projectDecals(mesh, [mark])!;
  expect(g.indices.length).toBeGreaterThan(6);
  expect(g.uvs.every((v) => v >= -1e-5 && v <= 1.00001)).toBe(true);
  for (let i = 0; i < g.positions.length; i += 3) {
    expect(g.positions[i]).toBeLessThanOrEqual(11);
    expect(g.positions[i + 1]).toBeCloseTo(3.008 + 0.08 * (g.positions[i] - 9), 4);
  }
  expect(projectDecals(mesh, [{ ...mark, center: new Vec3() }])).toBeNull();
  expect(projectDecals(mesh, [{ ...mark, normal: new Vec3(0, -1, 0) }])).toBeNull();
  expect(() => projectDecals(mesh, [{ ...mark, depth: 0 }])).toThrow();
  const tex = decalTexture(16, (x, y) => [0x453921, Math.max(0, 1 - x * x - y * y)]);
  expect(Array.from(tex.data.slice(0, 4))).toEqual([69, 57, 33, 0]);
});
test("surface field matches world XZ pixel centres and saturates", () => {
  const map = surfaceField(2, 4, (x, z) => x + z * 0.5);
  expect([map.data[0], map.data[4], map.data[8], map.data[12]]).toEqual([0, 128, 0, 255]);
  expect(() => surfaceField(2, -1, () => 1)).toThrow();
  expect(() => surfaceField(2, 4, () => NaN)).toThrow();
});
test("shared blades have pinned roots and finite attributes at both densities", () => {
  const tuft = grassGeometry(150, 77);
  expect(tuft.positions).toEqual(grassGeometry(150, 77).positions);
  expect(tuft.indices.length).toBe(150 * 9);
  expect(tuft.positions.every(Number.isFinite)).toBe(true);
  for (let k = 0; k < 150; k++) expect(tuft.uvs[k * 10 + 1] + tuft.uvs[k * 10 + 3]).toBe(0);
  expect(() => grassGeometry(0)).toThrow();
});
test("weather transitions, rain persistence, interruption, pause, sky and ownership", () => {
  const scene = new Scene3D(),
    env = scene.environment,
    sun = env.sunIntensity,
    fog = env.fogDensity;
  env.windTime = 19;
  const sky = scene.world3D.add(new Mesh3D(Geometry3D.box()));
  const weather = new Weather3D(env, "clear", 120);
  for (const m of weather.meshes) scene.world3D.add(m);
  weather.setSky(sky);
  weather.set("storm", 2);
  weather.advance(1);
  expect(env.sunIntensity).toBeLessThan(sun);
  expect(env.fogDensity).toBeGreaterThan(fog);
  expect(sky.tint).not.toBe(0xffffff);
  expect(weather.meshes[0].visible).toBe(true);
  const x = weather.wind.travelX,
    intensity = env.sunIntensity;
  weather.set("snow", 1);
  weather.advance(0);
  expect(env.sunIntensity).toBe(intensity);
  expect(weather.wind.travelX).toBe(x);
  weather.advance(1);
  expect(env.rain).toBe(0);
  expect(env.wetness!).toBeGreaterThan(0);
  expect(weather.meshes[0].visible).toBe(false);
  expect(weather.meshes[1].visible).toBe(true);
  weather.set("blossom", 0);
  expect(weather.meshes[2].visible).toBe(true);
  expect(() => weather.advance(-1)).toThrow();
  weather.dispose();
  weather.dispose();
  expect(scene.world3D.children.length).toBe(1);
  expect(env.windTime).toBe(19);
  expect(sky.tint).toBe(0xffffff);
  expect(env.fogDensity).toBe(fog);
  expect(env.sunIntensity).toBe(sun);
});

test("native batch protocol keeps animation parameters and skips GPU precipitation", () => {
  const scene = new Scene3D(),
    env = scene.environment,
    weather = new Weather3D(env, "rain", 5);
  for (const m of weather.meshes) scene.world3D.add(m);
  const mesh = scene.world3D.add(new Mesh3D(Geometry3D.box(), new Material3D({ wind: 0.25, water: 0.1 })));
  weather.advance(2);
  for (const version of [1, 2] as const) {
    const packet = JSON.parse(new Native3DEncoder(version).encode(scene.collectFrame3D()));
    expect(packet.meshes.length).toBe(1);
    expect(packet.meshes[0].geometry).toBe(mesh.geometry.id);
    const u = packet.meshes[0].uniforms;
    expect(u.length).toBe(180);
    expect(u[177]).toBe(2);
    expect(u[178]).toBeGreaterThan(0);
    expect(u[179]).toBeCloseTo(0.1, 5);
  }
});

test("world stream holds the margin, prioritises the centre and releases each cell exactly once", async () => {
  const root = new Node3D(),
    loaded: string[] = [],
    disposed: string[] = [];
  let concurrency = 0,
    peak = 0;
  const stream = new WorldStream3D(
    root,
    8,
    async (i, j) => {
      const key = i + "," + j;
      loaded.push(key);
      peak = Math.max(peak, ++concurrency);
      await Promise.resolve();
      concurrency--;
      return {
        root: new Node3D(),
        dispose() {
          disposed.push(key);
        },
      };
    },
    (e) => {
      throw e;
    },
    2,
  );
  const settle = async () => {
    for (let i = 0; i < 1000 && (stream.stats.pending || stream.stats.queued); i++) await Promise.resolve();
  };
  stream.focus(-0.1, 0, 1, 1);
  await settle();
  expect(loaded[0]).toBe("-1,0");
  expect(peak).toBe(2);
  expect(stream.active).toBe(9);
  stream.focus(0.1, 0, 1, 1);
  await settle();
  expect(stream.active).toBe(12);
  stream.focus(-0.1, 0, 1, 1);
  await settle();
  expect(loaded.length).toBe(12);
  stream.focus(100, 50, 1, 1);
  await settle();
  expect(stream.stats.released).toBe(12);
  expect(stream.active).toBe(9);
  stream.dispose();
  expect(root.children.length).toBe(0);
  expect(disposed.sort()).toEqual(loaded.sort());
});

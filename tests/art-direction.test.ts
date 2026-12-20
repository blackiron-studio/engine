import { test, expect } from "bun:test";
import {
  Scene3D,
  ArtFrame3D,
  Geometry3D,
  Material3D,
  Mesh3D,
  DriftField3D,
  createColorLut3D,
  renderingProfile3D,
  applyRenderingProfile3D,
} from "../src/three/index.ts";
import { Native3DEncoder } from "../src/three/native.ts";
function world() {
  const scene = new Scene3D(320, 180),
    e = scene.environment;
  const m = new Material3D(),
    g = Geometry3D.box();
  const add = () => scene.world3D.add(new Mesh3D(g, m));
  const a = add(),
    b = add();
  return { e, m, a, b, add, scene, frame: () => new ArtFrame3D(scene.collectFrame3D()) };
}
test("profile changes clear previous effects without changing scene lights", () => {
  const { e, frame } = world();
  const sun = e.sunDirection;
  expect(frame().post).toBeUndefined();
  for (const name of ["limited", "nocturne", "illustrated", "industrial"] as const) {
    const profile = renderingProfile3D(name);
    applyRenderingProfile3D(e, profile);
    expect(frame().post!.every(Number.isFinite)).toBe(true);
    profile.lighting!.rimStrength = 5;
    expect(renderingProfile3D(name).lighting!.rimStrength).not.toBe(5);
  }
  applyRenderingProfile3D(e, {});
  expect(e.sunDirection).toBe(sun);
  expect(e.cinematic).toBeUndefined();
  expect(frame().post).toBeUndefined();
});
test("local lighting overrides and camera layer fog exclusions", () => {
  const { e, m, frame } = world();
  e.lighting = { diffuseBands: 8, diffuseRamp: [0, 0xff0000], rimStrength: 1 };
  m.lighting = { diffuseBands: 3 };
  e.fogVolumes = [{ center: { x: 1, y: 2, z: 3 }, radius: 2, density: 1, color: 0xff0000 }];
  const f = frame(),
    p = f.material(m);
  expect(f.post).toBeUndefined();
  expect([p[0], p[7], p[13], p[14], p[20], p[32]]).toEqual([3, 1, 2, 1, 1, 1]);
  expect(f.material(m, true)[14]).toBe(0);
  m.lighting = false;
  expect(frame().material(m)[12]).toBe(0);
  m.fog = false;
  expect(frame().material(m)[14]).toBe(0);
});
test("groups, per-object exclusion and bounded style allocation", () => {
  const { e, a, b, frame, add } = world();
  e.outlines = { taggedOnly: true, groups: { hero: { occluded: 0.6 }, prop: false } };
  a.outlineGroup = "hero";
  b.outlineGroup = "prop";
  const f = frame();
  expect(f.hidden(f.group(a))).toBe(true);
  expect(f.group(b)).toBe(0);
  const friend = add();
  friend.outlineGroup = "hero";
  expect(f.group(friend)).toBe(f.group(a));
  friend.outline = false;
  expect(f.group(friend)).toBe(0);
  for (let i = 0; i < 31; i++) {
    const m = add();
    m.outline = { color: i };
    expect(f.group(m)).toBe(i + 2);
  }
  const extra = add();
  extra.outline = { color: 123 };
  expect(() => f.group(extra)).toThrow();
});
test("LUT layout, retained sampler copies and independent post settings", () => {
  const { e, frame } = world();
  const lut = createColorLut3D(2, (r, g, b) => [r, g, b]);
  expect([...lut.data.slice(8, 12)]).toEqual([0, 0, 255, 255]);
  expect([...lut.data.slice(20, 24)]).toEqual([255, 255, 0, 255]);
  const copy = lut.withSampling("linear", "linear-mipmap-linear");
  expect(copy.minFilter).toBe("linear-mipmap-linear");
  expect(copy.data).not.toBe(lut.data);
  e.colorGrading = {
    lut,
    colorDepth: "rgb565",
    dithering: { pattern: "blueNoise", shadows: 0.3 },
    palette: [0, 0xffffff],
  };
  const f = frame();
  expect(f.geometry).toBe(false);
  expect([...f.post!.slice(4, 8)]).toEqual([31, 63, 31, 3]);
  expect(new Set(f.post!.slice(720)).size).toBe(256);
  e.colorGrading = undefined;
  e.contactShadows = { strength: 0, occlusion: 0.5, radius: 2 };
  expect(frame().geometry).toBe(true);
  expect(frame().post![31]).toBe(0.5);
});
for (const version of [1, 2] as const)
  test("native style boundaries and retained LUT v" + version, () => {
    const { e, a, b, scene } = world(),
      encoder = new Native3DEncoder(version);
    const encode = () => JSON.parse(encoder.encode(scene.collectFrame3D()));
    const clean = encode();
    expect(clean.meshes[0].uniforms).toHaveLength(180);
    expect(clean.art).toBeUndefined();
    const lut = createColorLut3D(4, (r, g, b) => [b, g, r]);
    e.colorGrading = { lut };
    a.outline = { color: 0xe05020, occluded: 0.4 };
    const styled = encode();
    expect(styled.art).toHaveLength(976);
    expect(styled.lut).toBe(lut.id);
    expect(styled.textures).toHaveLength(1);
    expect(styled.meshes).toHaveLength(2);
    expect(styled.meshes[0].uniforms[195]).toBe(1);
    expect(styled.meshes[0].uniforms[211]).toBe(1);
    b.outline = a.outline;
    const grouped = encode();
    expect(grouped.textures).toHaveLength(0);
    expect(grouped.meshes.length).toBe(version === 2 ? 1 : 2);
    e.colorGrading = undefined;
    expect(encode().lut).toBe(0);
    e.colorGrading = { lut };
    expect(encode().textures).toHaveLength(1);
  });
test("bad profile settings are rejected before shader use", () => {
  const { e, m, frame } = world();
  expect(() => createColorLut3D(1, () => [1, 1, 1])).toThrow();
  expect(() => createColorLut3D(3, () => [NaN, 1, 1])).toThrow();
  e.lighting = { diffuseBands: 1 };
  expect(() => frame().material(m)).toThrow();
  e.colorGrading = { palette: Array(65).fill(1) };
  expect(frame).toThrow();
  e.colorGrading = { colorDepth: [8, 9, 8] };
  expect(frame).toThrow();
  e.colorGrading = { dithering: { pattern: "bayer8", strength: NaN } };
  expect(frame).toThrow();
  e.colorGrading = undefined;
  e.fogVolumes = Array(5).fill({});
  expect(frame).toThrow();
});
test("drifting motes stay in bounds and seek reproducibly", () => {
  const field = new DriftField3D({
    count: 64,
    extent: { x: 4, y: 2, z: 6 },
    velocity: { x: 1, y: -1, z: 0.1 },
    size: 0.03,
    color: 0xffaa44,
    turbulence: 0.3,
  });
  const positions = () => field.children.map((c) => (c as Mesh3D).position.clone());
  const first = positions();
  field.sample(25);
  expect(positions()).not.toEqual(first);
  expect(positions().every((p) => Math.abs(p.y) <= 1 && Math.abs(p.x) <= 2 && Math.abs(p.z) <= 3)).toBe(true);
  field.sample(0);
  expect(positions()).toEqual(first);
});
test("lower native resolution requests the resolve without extra geometry", () => {
  const { e, scene } = world();
  const encoder = new Native3DEncoder();
  const packet = () => JSON.parse(encoder.encode(scene.collectFrame3D()));
  e.resolutionScale = 0.6;
  expect(packet().art[74]).toBeCloseTo(0.6);
  expect(packet().art[76]).toBe(0);
  e.resolutionScale = 1;
  expect(packet().art).toBeUndefined();
});

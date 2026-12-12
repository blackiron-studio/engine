import { expect, test } from "bun:test";
import {
  Scene3D,
  Mesh3D,
  Geometry3D,
  Material3D,
  PointLight3D,
  BeveledBoxCache3D,
  cinematicPreset3D,
  resolveCinematic3D,
  cinematicBloom3D,
  type Cinematic3D,
} from "../src/three/index.ts";
import { Native3DEncoder } from "../src/three/native.ts";

test("cinematic presets isolate nested settings and follow camera focus every frame", () => {
  const scene = new Scene3D(),
    env = scene.environment;
  const a = cinematicPreset3D("portrait"),
    b = cinematicPreset3D("portrait");
  expect(a.atmosphere).not.toBe(b.atmosphere);
  expect(a.depthOfField).not.toBe(b.depthOfField);
  env.cinematic = a;
  const camera = scene.collectFrame3D().camera;
  camera.target.set(2, 0, 0);
  camera.position.set(2, 3, 4);
  expect(resolveCinematic3D(env, camera).lens?.distance).toBe(5);
  camera.target.set(2, 3, 0);
  expect(resolveCinematic3D(env, camera).lens?.distance).toBe(4);
  a.depthOfField = { focus: 12, focusRange: 2, aperture: 0.1, strength: 0.5, maxBlur: 8 };
  expect(resolveCinematic3D(env, camera).lens).toEqual({ distance: 12, range: 2, aperture: 0.05, limit: 8 });
});
test("legacy values survive overrides including explicit zero and disabled lens", () => {
  const s = new Scene3D(),
    e = s.environment,
    c = s.collectFrame3D().camera;
  e.temporalWeight = 0.67;
  expect(resolveCinematic3D(e, c)).toEqual({ taa: 0.67, curve: 1, fxaa: false, air: undefined, lens: undefined });
  e.cinematic = { taa: 0, bloom: 0, depthOfField: { focus: 3, strength: 0 }, atmosphere: false };
  expect(cinematicBloom3D(e, 1)).toBe(0);
  expect(resolveCinematic3D(e, c)).toEqual({ taa: 0, curve: 1, fxaa: false, air: undefined, lens: undefined });
  e.cinematic = cinematicPreset3D("action");
  expect(cinematicBloom3D(e, 0.43)).toBe(0.43);
  expect(resolveCinematic3D(e, c).taa).toBe(0.67);
});
test("invalid cinematic inputs never reach shader uniforms", () => {
  const s = new Scene3D(),
    c = s.collectFrame3D().camera;
  for (const settings of [
    { taa: 0.99 },
    { depthOfField: { focus: 0 } },
    { depthOfField: { maxBlur: 33 } },
    { depthOfField: { strength: NaN } },
    { atmosphere: { density: -1 } },
    { atmosphere: { baseHeight: Infinity } },
  ] satisfies Cinematic3D[]) {
    s.environment.cinematic = settings;
    expect(() => resolveCinematic3D(s.environment, c)).toThrow(RangeError);
  }
  s.environment.cinematic = { bloom: -1 };
  expect(() => cinematicBloom3D(s.environment, 0.5)).toThrow(RangeError);
});
for (const protocol of [1, 2] as const)
  test("native v" + protocol + " keeps eight point lights and respects atmospheric exclusions", () => {
    const s = new Scene3D();
    for (let i = 0; i < 8; i++) s.world3D.add(new PointLight3D(0xff00ff, 2));
    for (const m of [{}, { fog: false }, { toneMapped: false }])
      s.world3D.add(new Mesh3D(Geometry3D.box(), new Material3D(m)));
    const weapon = new Mesh3D(Geometry3D.box(), new Material3D());
    weapon.renderLayer = "viewmodel";
    s.world3D.add(weapon);
    s.environment.cinematic = {
      toneMapping: "reinhard",
      atmosphere: { haze: 0.3, density: 0.02, baseHeight: -1, heightFalloff: 0.5, scattering: 0.25 },
    };
    const out = JSON.parse(new Native3DEncoder(protocol).encode(s.collectFrame3D()));
    const [world, exempt, authored, overlay] = out.meshes.map((m: { uniforms: number[] }) => m.uniforms);
    expect(world).toHaveLength(180);
    expect(world[104]).toBe(8);
    for (let i = 140; i < 172; i += 4) expect(world.slice(i, i + 3)).toEqual([2, 0, 2]);
    expect(world[71]).toBe(2);
    expect(authored[71]).toBe(0);
    expect(world[143]).toBeCloseTo(0.0105);
    expect(world[147]).toBeCloseTo(0.02);
    expect([world[151], world[155], world[159]]).toEqual([-1, 0.5, 0.25]);
    for (const u of [exempt, overlay]) expect([u[143], u[147], u[159]]).toEqual([0, 0, 0]);
  });
test("bevel cache shares live shapes, bounds retention and leaves ownership with the caller", () => {
  const cache = new BeveledBoxCache3D(1),
    box = () => cache.get(1, 2, 3, 0.1);
  const first = box();
  expect(box()).toBe(first);
  cache.get(2, 2, 3, 0.1);
  expect(first.disposed).toBe(false);
  const second = box();
  expect(second).not.toBe(first);
  second.dispose();
  expect(box()).not.toBe(second);
  cache.clear();
  expect(() => new BeveledBoxCache3D(0)).toThrow();
});

test("FXAA and no AA suppress jitter without changing lens, bloom or stored TAA weight", () => {
  const scene = new Scene3D(),
    env = scene.environment,
    camera = scene.collectFrame3D().camera;
  const settings = (env.cinematic = cinematicPreset3D("portrait") as Cinematic3D);
  const original = resolveCinematic3D(env, camera);
  expect(original.taa).toBe(0.74);
  for (const antiAliasing of ["fxaa", "none", "taa"] as const) {
    settings.antiAliasing = antiAliasing;
    const frame = resolveCinematic3D(env, camera);
    expect(frame.fxaa).toBe(antiAliasing === "fxaa");
    expect(frame.taa).toBe(antiAliasing === "taa" ? 0.74 : 0);
    expect(frame.lens).toEqual(original.lens);
    expect(cinematicBloom3D(env, 0)).toBe(0.35);
  }
  settings.antiAliasing = "invalid" as Cinematic3D["antiAliasing"];
  expect(() => resolveCinematic3D(env, camera)).toThrow(RangeError);
});

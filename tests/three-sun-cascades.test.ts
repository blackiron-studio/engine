import { expect, test } from "bun:test";
import { SunCascades, cascadeSpheres } from "../src/three/shadow-atlas.ts";
import { WebGL3DStage } from "../src/three/webgl.ts";
import { Geometry3D, Mesh3D, Scene3D, Vec3, mat4Point } from "../src/three/index.ts";

/** Records WebGL calls without a GPU. Constants are distinct numbers and every query succeeds. */
function fakeGL(on: Record<string, (...args: any[]) => any> = {}) {
  const constants = new Map<string, number>(),
    live = new Map<object, string>(),
    sources: string[] = [];
  const answers: Record<string, (...args: any[]) => any> = {
    getParameter: () => 8192,
    getExtension: () => ({}),
    getShaderParameter: () => true,
    getProgramParameter: () => true,
    getUniformLocation: (_program: unknown, name: string) => name,
    checkFramebufferStatus: () => gl.FRAMEBUFFER_COMPLETE,
    getUniformBlockIndex: () => 0,
    shaderSource: (_shader: unknown, source: string) => void sources.push(source),
    ...on,
  };
  const gl: any = new Proxy(
    {},
    {
      get(_, key: string) {
        if (/^[A-Z][A-Z0-9_]*$/.test(key)) {
          if (!constants.has(key)) constants.set(key, 1000 * (constants.size + 1));
          return constants.get(key);
        }
        if (answers[key]) return answers[key];
        if (key.startsWith("create"))
          return () => {
            const item = {};
            live.set(item, key.slice(6));
            return item;
          };
        if (key.startsWith("delete")) return (item: object) => void live.delete(item);
        return () => undefined;
      },
    },
  );
  return { gl, live, sources };
}
function field() {
  const scene = new Scene3D(960, 540);
  scene.camera3D.position.set(3, 5, 20);
  scene.camera3D.lookAt(0, 2, 0);
  const tree = scene.world3D.add(new Mesh3D(Geometry3D.box(1, 6, 1))).setPosition(0, 3, 0);
  const { gl, live, sources } = fakeGL();
  const stage = new WebGL3DStage(gl) as any;
  const draw = () => stage.render(scene.collectFrame3D(true), {}, 960, 540);
  return { scene, tree, stage, draw, live, sources };
}

test("cascade spheres hold their slice of the view and keep their size as the camera turns", () => {
  const { scene } = field();
  const camera = scene.camera3D;
  scene.collectFrame3D();
  const first = cascadeSpheres(camera, 4, 150, 0.75);
  expect(first[0].near).toBeCloseTo(camera.near);
  expect(first[3].far).toBeCloseTo(150);
  for (const { center, radius, near, far } of first)
    for (const depth of [near, far])
      for (const [sx, sy] of [[1, 1], [-1, 1], [1, -1], [-1, -1], [0, 0]]) {
        const p = new Vec3((sx * depth) / camera.projectionMatrix[0], (sy * depth) / camera.projectionMatrix[5], -depth);
        const eye = camera.localToWorld(p);
        expect(center.distanceTo(eye)).toBeLessThanOrEqual(radius + 1e-3);
      }
  camera.lookAt(40, -3, 11);
  scene.collectFrame3D();
  expect(cascadeSpheres(camera, 4, 150, 0.75).map((c) => c.radius)).toEqual(first.map((c) => c.radius));
});

test("cascades slide in whole texels, so a fixed point keeps its place inside a texel", () => {
  const { scene, stage, draw } = field();
  scene.environment.shadowCascades = { count: 3, distance: 80 };
  const cascades = stage.cascades as SunCascades;
  const size = scene.environment.shadowMapSize,
    fixed = new Vec3(1.234, 0.5, -2.2);
  const phase = () =>
    [0, 1, 2].map((i) => {
      const q = mat4Point(cascades.matrices.subarray(i * 16, i * 16 + 16), fixed);
      return [q.x, q.y].map((v) => ((((v * size) / 2) % 1) + 1) % 1);
    });
  draw();
  const before = phase();
  for (let i = 0; i < 25; i++) {
    scene.camera3D.position.x += 0.137;
    scene.camera3D.target.z += 0.091;
    draw();
    phase().forEach((pair, c) =>
      pair.forEach((v, k) => {
        const gap = Math.abs(v - before[c][k]);
        expect(Math.min(gap, 1 - gap)).toBeLessThan(0.02);
      }),
    );
  }
});

test("a still view redraws no cascade, and the plain sun map returns when the option goes", () => {
  const { scene, stage, draw, live, sources } = field();
  scene.environment.shadowCascades = {};
  expect(draw().shadowDrawCalls).toBeGreaterThanOrEqual(1);
  expect(draw().shadowDrawCalls).toBe(0);
  expect(stage.cascades.count).toBe(3);
  expect(sources.some((s) => s.includes("#define CASCADES"))).toBe(true);
  scene.environment.shadowCascades = undefined;
  draw();
  expect(stage.cascades.atlas).toBeNull();
  expect(stage.shadowSize).toBe(scene.environment.shadowMapSize);
  stage.destroy();
  expect([...live.values()]).toEqual([]);
});

test("orthographic views keep the single sun map", () => {
  const { scene, stage, draw } = field();
  scene.environment.shadowCascades = { count: 4 };
  scene.camera3D.projection = "orthographic";
  draw();
  expect(stage.cascades.atlas).toBeNull();
  expect(stage.shadowSize).toBe(scene.environment.shadowMapSize);
});

test("stableShadows snaps the single map, and only when asked", () => {
  const { scene, stage, draw } = field();
  const offset = () => {
    scene.environment.shadowTarget.set(3.217, 0, 1.791);
    draw();
    const half = scene.environment.shadowMapSize / 2;
    return [12, 13].map((i) => Math.abs(stage.lightMatrix[i] * half - Math.round(stage.lightMatrix[i] * half)));
  };
  expect(Math.max(...offset())).toBeGreaterThan(0.05);
  scene.environment.stableShadows = true;
  expect(Math.max(...offset())).toBeLessThan(1e-3);
});

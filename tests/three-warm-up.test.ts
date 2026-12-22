import { expect, test } from "bun:test";
import { WebGL3DStage } from "../src/three/webgl.ts";
import {
  AutoLod3D,
  Geometry3D,
  Material3D,
  Mesh3D,
  Scene3D,
  SpotLight3D,
  Texture3D,
  warmUp3D,
  type WarmUpOptions3D,
} from "../src/three/index.ts";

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
/** A scene that believes it is attached to an app drawing with `kind`. */
function attached(kind = "webgl2") {
  const scene = new Scene3D(960, 540);
  Object.defineProperty(scene, "attachedApp", { get: () => ({ renderer: { kind } }) });
  scene.environment.shadows = false;
  scene.world3D.add(new Mesh3D(Geometry3D.box()));
  return scene;
}
async function settle(scene: Scene3D, stage: WebGL3DStage, options: WarmUpOptions3D) {
  let result: Awaited<ReturnType<typeof warmUp3D>> | undefined;
  void warmUp3D(scene, options).then((r) => (result = r));
  for (let i = 0; i < 50 && !result; i++) {
    stage.render(scene.collectFrame3D(true), {}, 960, 540);
    await Promise.resolve();
  }
  return result;
}

test("after a warm-up, outlines, quality changes and spot lights compile nothing", async () => {
  const scene = attached(),
    { gl, sources } = fakeGL(),
    stage = new WebGL3DStage(gl);
  const result = await settle(scene, stage, { looks: [{ outlines: {} }, { quality: "cinematic", outlines: {} }], localLights: true });
  expect(result?.ready).toBe(true);
  const compiled = sources.length;
  expect(new Set(sources.filter((s) => s.includes("outColor") || s.includes("gl_FragCoord"))).size).toBeGreaterThan(3);
  const spot = scene.world3D.add(new SpotLight3D());
  spot.castShadow = true;
  scene.environment.shadows = true;
  for (spot.visible of [false, true])
    for (const quality of ["portable", "cinematic", "portable"] as const)
      for (const outlines of [undefined, {}]) {
        Object.assign(scene.environment, { quality, outlines });
        stage.render(scene.collectFrame3D(true), {}, 960, 540);
      }
  expect(sources.length).toBe(compiled);
});

test("hidden rooms, unused detail levels and listed extras are uploaded before they are seen", async () => {
  const scene = attached(),
    map = new Texture3D(2, 2, new Uint8Array(16)),
    later = new Texture3D(2, 2, new Uint8Array(16));
  const lod = new AutoLod3D(Geometry3D.sphere(1, 24, 16));
  const hidden = scene.world3D.add(lod.mesh(new Material3D({ map })));
  hidden.visible = false;
  const stage = new WebGL3DStage(fakeGL().gl);
  await settle(scene, stage, { resources: [later] });
  expect(stage.resources.textures).toBe(2);
  expect(stage.resources.geometries).toBe(1 + new Set(lod.levels).size);
});

test("the scene keeps drawing while the driver compiles in parallel", async () => {
  const scene = attached();
  let polls = 0;
  const { gl } = fakeGL({
    getExtension: (name: string) => (name === "KHR_parallel_shader_compile" ? { COMPLETION_STATUS_KHR: -1 } : {}),
    getProgramParameter: (_program: unknown, what: number) => what !== -1 || ++polls > 10,
  });
  const result = await settle(scene, new WebGL3DStage(gl), {});
  expect(result?.ready).toBe(true);
  expect(result!.frames).toBeGreaterThan(10);
});

test("a warm-up ends when its scene leaves, is replaced, or has no WebGL stage", async () => {
  const scene = attached();
  const first = warmUp3D(scene),
    second = warmUp3D(scene);
  expect((await first).ready).toBe(false);
  scene.detach();
  expect((await second).ready).toBe(false);
  expect((await warmUp3D(attached("native"))).ready).toBe(false);
  expect(() => warmUp3D(new Scene3D())).toThrow("attached");
});

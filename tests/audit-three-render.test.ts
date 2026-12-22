import { expect, test } from "bun:test";
import { StaticShadowKey, WebGL3DStage } from "../src/three/webgl.ts";
import { Native3DEncoder } from "../src/three/native.ts";
import { LightClusters } from "../src/three/clusters.ts";
import { Geometry3D, Material3D, Mesh3D, Node3D, PointLight3D, Scene3D, SkyDome3D, Texture3D } from "../src/three/index.ts";

/** Records WebGL calls without a GPU. Constants are distinct numbers and every query succeeds. */
function fakeGL(on: Record<string, (...args: any[]) => any>) {
  const constants = new Map<string, number>();
  const answers: Record<string, (...args: any[]) => any> = {
    getParameter: () => 4096,
    getExtension: () => ({}),
    getShaderParameter: () => true,
    getProgramParameter: () => true,
    getUniformLocation: (_program: unknown, name: string) => name,
    checkFramebufferStatus: () => gl.FRAMEBUFFER_COMPLETE,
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
        return answers[key] ?? (key.startsWith("create") ? () => ({}) : () => undefined);
      },
    },
  );
  return gl;
}
/** X positions of the instances in the order the stage draws them. */
function drawnX(scene: Scene3D) {
  const order: number[] = [];
  const stage = new WebGL3DStage(
    fakeGL({
      bufferSubData(_target: number, _offset: number, data: Float32Array, _start: number, length: number) {
        for (let i = 0; i < length; i += 25) order.push(Math.round(data[i + 12]));
      },
    }),
  );
  scene.environment.shadows = false;
  const stats = stage.render(scene.collectFrame3D(true), {}, 960, 540);
  return { order, stats };
}

test("static shadows stay cached for a material whose doubleSided was passed as undefined", () => {
  const scene = new Scene3D();
  const mesh = scene.world3D.add(new Mesh3D(Geometry3D.box(), new Material3D({ doubleSided: undefined })));
  mesh.staticShadow = true;
  const stage = new WebGL3DStage(fakeGL({}));
  const draw = () => stage.render(scene.collectFrame3D(true), {}, 960, 540).shadowDrawCalls;
  expect(draw()).toBe(1);
  expect(draw()).toBe(0);
  // The key itself must tolerate a missing flag too: NaN never equals the last frame's NaN.
  const key = new StaticShadowKey();
  (mesh.material as { doubleSided?: boolean }).doubleSided = undefined;
  expect(key.changed([mesh], scene.camera3D.viewProjection)).toBe(true);
  expect(key.changed([mesh], scene.camera3D.viewProjection)).toBe(false);
});

test("undefined material options keep their defaults", () => {
  const m = new Material3D({ doubleSided: undefined, roughness: undefined, map: undefined });
  expect([m.doubleSided, m.roughness, m.map]).toEqual([false, 0.65, null]);
});

test("orthographic views sort see-through meshes by view depth, not by distance to the eye", () => {
  const scene = new Scene3D();
  const camera = scene.camera3D;
  camera.projection = "orthographic";
  camera.orthoHeight = 40;
  camera.position.set(0, 0, 20);
  camera.lookAt(0, 0, 0);
  const glass = new Material3D({ opacity: 0.5 });
  // The pane at x=15 is nearer the screen but farther from the eye point than the one at x=0.
  scene.world3D.add(new Mesh3D(Geometry3D.box(), glass)).setPosition(15, 0, 5);
  scene.world3D.add(new Mesh3D(Geometry3D.box(40, 40, 1), glass)).setPosition(0, 0, 2);
  expect(drawnX(scene).order).toEqual([0, 15]);
  const packet = JSON.parse(new Native3DEncoder().encode(scene.collectFrame3D()));
  expect(packet.meshes.map((m: { uniforms: number[] }) => m.uniforms[28])).toEqual([0, 15]);
});

test("a model scaled down through nested nodes is still drawn", () => {
  const scene = new Scene3D();
  scene.camera3D.position.set(0, 0, 5);
  scene.camera3D.lookAt(0, 0, 0);
  // Centimetre exports commonly carry 0.01 twice: once on the armature and once on its parent.
  const armature = scene.world3D.add(new Node3D()).setScale(0.01).add(new Node3D()).setScale(0.01);
  armature.add(new Mesh3D(Geometry3D.box(10000, 10000, 10000)));
  const flat = scene.world3D.add(new Mesh3D(Geometry3D.box()));
  flat.scale.y = 0;
  expect(drawnX(scene).stats.meshes).toBe(1);
});

test("point lights survive an orthographic camera with near = 0 in the HDR path", () => {
  const scene = new Scene3D();
  scene.camera3D.projection = "orthographic";
  scene.camera3D.near = 0;
  scene.world3D.add(new PointLight3D(0xffffff, 4, 8));
  const clusters = new LightClusters();
  clusters.build(scene.collectFrame3D(), 960, 540);
  expect(clusters.bounds.every(Number.isFinite)).toBe(true);
  expect(clusters.data.subarray(1536).some((id) => id === 1)).toBe(true);
});

test("hidden nodes skip their per-frame render preparation until shown", () => {
  let prepared = 0;
  class Rig extends Node3D {
    override prepareRender3D() {
      prepared++;
    }
  }
  const scene = new Scene3D();
  const holder = scene.world3D.add(new Node3D());
  holder.add(new Rig());
  holder.visible = false;
  scene.collectFrame3D();
  expect(prepared).toBe(0);
  holder.visible = true;
  scene.collectFrame3D();
  expect(prepared).toBe(1);
});

test("a sky dome follows a camera mounted on a moving node", () => {
  const scene = new Scene3D();
  const vehicle = scene.world3D.add(new Node3D()).setPosition(500, 0, 0);
  vehicle.add(scene.camera3D);
  const pixel = new Texture3D(1, 1, [80, 120, 200, 255]);
  const sky = scene.world3D.add(new SkyDome3D(scene.camera3D, pixel));
  scene.collectFrame3D();
  const eye = scene.camera3D.getWorldPosition();
  expect(sky.position.distanceTo(eye)).toBeLessThan(1e-3);
});

test("looking away for a few seconds does not re-upload the scenery, and long-unused resources still go", () => {
  const scene = new Scene3D();
  scene.environment.shadows = false;
  const map = new Texture3D(4, 4, new Uint8Array(64).fill(255));
  const mesh = scene.world3D.add(new Mesh3D(Geometry3D.box(), new Material3D({ map })));
  let uploads = 0;
  const stage = new WebGL3DStage(
    fakeGL({
      texImage2D(...args: unknown[]) {
        if (args.at(-1) === map.data) uploads++;
      },
    }),
  );
  const run = (frames: number) => {
    for (let i = 0; i < frames; i++) stage.render(scene.collectFrame3D(true), {}, 960, 540);
  };
  run(2);
  mesh.visible = false;
  run(600);
  mesh.visible = true;
  run(1);
  expect(uploads).toBe(1);
  mesh.visible = false;
  run(4000);
  expect(stage.resources.textures).toBe(0);
  expect(stage.resources.geometries).toBe(0);
});

test("over the memory budget, resources unused for two seconds are released", () => {
  const scene = new Scene3D();
  scene.environment.shadows = false;
  const map = new Texture3D(1, 1, [255, 255, 255, 255]);
  // Report the size of a large texture without allocating one.
  Object.assign(map, { width: 8192, height: 8192 });
  const mesh = scene.world3D.add(new Mesh3D(Geometry3D.box(), new Material3D({ map })));
  const stage = new WebGL3DStage(fakeGL({}));
  stage.render(scene.collectFrame3D(true), {}, 960, 540);
  mesh.visible = false;
  for (let i = 0; i < 180; i++) stage.render(scene.collectFrame3D(true), {}, 960, 540);
  expect(stage.resources.textures).toBe(0);
});

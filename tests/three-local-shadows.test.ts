import { expect, test } from "bun:test";
import { LightClusters } from "../src/three/clusters.ts";
import { LocalShadows, lightBounds, shadowCasters } from "../src/three/shadow-atlas.ts";
import { WebGL3DStage } from "../src/three/webgl.ts";
import {
  Geometry3D,
  Material3D,
  Mesh3D,
  Node3D,
  PointLight3D,
  Radiosity3D,
  Scene3D,
  Skin3D,
  SpotLight3D,
  Transform3D,
  Vec3,
  mat4Identity,
  mat4Point,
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
/** A floor, a crate and a camera looking at the origin. The sun's own shadow stays out of the counts. */
function room() {
  const scene = new Scene3D(960, 540);
  scene.environment.quality = "high";
  scene.camera3D.position.set(0, 6, 10);
  scene.camera3D.lookAt(0, 0, 0);
  const floor = scene.world3D.add(new Mesh3D(Geometry3D.plane(20, 20)));
  const crate = scene.world3D.add(new Mesh3D(Geometry3D.box())).setPosition(0, 0.5, 0);
  floor.staticShadow = crate.staticShadow = true;
  const { gl, live, sources } = fakeGL();
  const stage = new WebGL3DStage(gl) as any;
  const draw = () => stage.render(scene.collectFrame3D(true), {}, 960, 540);
  const local = () => stage.localShadows as LocalShadows;
  return { scene, floor, crate, stage, draw, local, live, sources };
}
const lamp = (scene: Scene3D, x = 0) => {
  const spot = scene.world3D.add(new SpotLight3D(0xffffff, 40, 12, 30, 60)).setPosition(x, 5, 0);
  spot.castShadow = true;
  return spot;
};

test("scenes without the new lights compile and allocate what they did before", () => {
  const { scene, draw, local, sources, stage } = room();
  scene.world3D.add(new PointLight3D()).setPosition(0, 3, 0);
  draw();
  expect(sources.some((s) => /#define (LOCAL_LIGHTS|CASCADES)/.test(s))).toBe(false);
  expect(local().atlas).toBeNull();
  expect(stage.cascades.atlas).toBeNull();
});

test("an unmoving light over unmoving scenery is drawn once", () => {
  const { scene, draw, crate } = room();
  const base = draw().shadowDrawCalls;
  expect(base).toBeGreaterThan(0);
  expect(draw().shadowDrawCalls).toBe(0);
  const spot = lamp(scene);
  expect(draw().shadowDrawCalls).toBe(2);
  expect(draw().shadowDrawCalls).toBe(0);
  spot.x = 0.5;
  expect(draw().shadowDrawCalls).toBe(2);
  // Scenery that was never flagged is cached as well, as long as it holds still.
  crate.staticShadow = false;
  draw();
  // One draw remains: the single sun map redraws unflagged casters every frame, the lamp does not.
  expect(draw().shadowDrawCalls).toBe(1);
});

test("a mover redraws itself over stored scenery, and only in the lights it is near", () => {
  const { scene, stage } = room();
  const { gl } = fakeGL();
  const shadows = new LocalShadows(gl, 8192);
  void stage;
  const spot = lamp(scene);
  lamp(scene, 40).aimAt(40, 0, 0);
  scene.camera3D.position.set(20, 20, 60);
  scene.camera3D.lookAt(20, 0, 0);
  const actor = scene.world3D.add(new Mesh3D(Geometry3D.sphere(0.5))).setPosition(1, 0.5, 0);
  const far = scene.world3D.add(new Mesh3D(Geometry3D.box())).setPosition(40, 0.5, 0);
  far.staticShadow = true;
  const drawn = () => {
    const batches: number[] = [];
    const frame = scene.collectFrame3D(true);
    shadows.render(frame, frame.camera.getWorldPosition(), () => shadowCasters(frame), (meshes) => batches.push(meshes.length));
    return batches;
  };
  // First lamp: floor and crate, then the actor on top. Second lamp: only the far crate.
  expect(drawn()).toEqual([2, 1, 1]);
  expect(shadows.slots.get(spot)).toBe(0);
  actor.x = 1.2;
  expect(drawn()).toEqual([1]);
  expect(drawn()).toEqual([]);
  actor.x = 1000;
  // Gone: the scenery alone is drawn once more, then nothing.
  expect(drawn()).toEqual([2]);
  expect(drawn()).toEqual([]);
});

test("the budget goes to the nearest, brightest visible lights and does not flicker between equals", () => {
  const { scene, draw, local } = room();
  const spots = [-6, -4, -2, 0, 2, 4, 6].map((x) => lamp(scene, x));
  const behind = lamp(scene);
  behind.setPosition(0, 5, 500);
  draw();
  const chosen = [...local().slots.keys()];
  expect(chosen.length).toBe(4);
  expect(chosen).toContain(spots[3]);
  expect(chosen).not.toContain(behind as PointLight3D);
  // The best light outside the budget grows a little brighter than one inside it: no swap yet.
  const held = new Set(chosen);
  for (const s of spots) if (!held.has(s)) s.intensity *= 1.1;
  draw();
  expect(new Set(local().slots.keys())).toEqual(held);
  scene.environment.localShadows = { spots: 1 };
  draw();
  expect(local().slots.size).toBe(1);
  scene.environment.localShadows = { spots: 0 };
  draw();
  expect(local().slots.size).toBe(0);
});

test("tiles map the world where the shader looks, for cones and for all six faces of a point light", () => {
  const { scene, draw, local } = room();
  const spot = lamp(scene);
  spot.setPosition(2, 5, 1).aimAt(0, 0, 0);
  const bulb = scene.world3D.add(new PointLight3D(0xffffff, 10, 9)).setPosition(-1, 3, 2);
  bulb.castShadow = true;
  draw();
  const { atlas, matrices, slots } = local();
  const locate = (tile: number, p: Vec3) => mat4Point(matrices.subarray(tile * 16, tile * 16 + 16), p);
  const inside = (tile: number, p: Vec3) => {
    const { x, y, size } = atlas!.tiles[tile],
      q = locate(tile, p),
      u = q.x * atlas!.width - x,
      v = q.y * atlas!.height - y;
    // Room for the filter on every side.
    return u > 3 && v > 3 && u < size - 3 && v < size - 3 && q.z > 0 && q.z < 1;
  };
  const centre = atlas!.tiles[0],
    aimed = locate(0, new Vec3(0, 0, 0));
  expect(aimed.x * atlas!.width).toBeCloseTo(centre.x + centre.size / 2, 2);
  expect(aimed.y * atlas!.height).toBeCloseTo(centre.y + centre.size / 2, 2);
  expect(slots.get(bulb)).toBe(4);
  for (let i = 0; i < 400; i++) {
    const d = new Vec3(Math.sin(i * 1.3), Math.cos(i * 2.1), Math.sin(i * 0.7 + 1)).normalize();
    // The shader's choice: L points from the surface to the light.
    const L = d.clone().multiplyScalar(-1),
      a = [Math.abs(L.x), Math.abs(L.y), Math.abs(L.z)];
    const face =
      a[0] >= a[1] && a[0] >= a[2] ? (L.x < 0 ? 0 : 1) : a[1] >= a[2] ? (L.y < 0 ? 2 : 3) : L.z < 0 ? 4 : 5;
    expect(inside(4 + face, d.multiplyScalar(4).add(bulb.position))).toBe(true);
  }
});

test("everything is released when shadows, lights or the stage go away", () => {
  const { scene, draw, local, live, stage } = room();
  const before = (draw(), live.size);
  const spot = lamp(scene);
  draw();
  expect(local().atlas).not.toBeNull();
  scene.environment.shadows = false;
  draw();
  expect(local().atlas).toBeNull();
  scene.environment.shadows = true;
  draw();
  spot.castShadow = false;
  for (let i = 0; i < 125; i++) draw();
  expect(local().atlas).toBeNull();
  // Only the compiled program for spot lights stays, ready for the next one.
  spot.visible = false;
  draw();
  const kinds = [...live.values()];
  expect(live.size - before).toBe(kinds.filter((k) => k === "Program").length - 4);
  spot.visible = spot.castShadow = true;
  draw();
  stage.destroy();
  expect([...live.values()]).toEqual([]);
});

test("a spot light aims in its parent's space, fades between its angles and bounds its own cone", () => {
  const scene = new Scene3D();
  const mast = scene.world3D.add(new Node3D()).setPosition(10, 0, 0);
  mast.rotation.y = Math.PI / 2;
  const spot = mast.add(new SpotLight3D(0xffffff, 10, 8, 40, 80)).setPosition(0, 5, 0).aimAt(0, 5, 3);
  scene.collectFrame3D();
  const d = spot.worldDirection();
  expect([d.x, d.y, d.z].map((v) => Math.round(v * 1e5) / 1e5 + 0)).toEqual([1, 0, 0]);
  const strength = (degrees: number) => {
    const [x, y, , w] = spot.cone(),
      a = (degrees * Math.PI) / 180;
    return Math.max(0, Math.min(1, x * Math.cos(a) + y * Math.sin(a) + w)) ** 2;
  };
  expect(strength(19)).toBeCloseTo(1, 5);
  expect(strength(30)).toBeGreaterThan(0.1);
  expect(strength(30)).toBeLessThan(0.9);
  expect(strength(41)).toBe(0);
  const center = new Vec3(),
    origin = spot.getWorldPosition();
  for (const angle of [20, 80, 100, 160]) {
    spot.outerAngle = angle;
    const radius = lightBounds(spot, center);
    expect(radius).toBeLessThanOrEqual(spot.range);
    for (let i = 0; i <= 20; i++) {
      const a = (((i / 20) * angle) / 2) * (Math.PI / 180);
      const rim = new Vec3(Math.cos(a), Math.sin(a), 0).multiplyScalar(spot.range).add(origin);
      expect(center.distanceTo(rim)).toBeLessThanOrEqual(radius + 1e-4);
    }
    expect(center.distanceTo(origin)).toBeLessThanOrEqual(radius + 1e-4);
  }
});

test("cones reach the clustered lights only when the shader asks, and indirect light respects them", () => {
  const scene = new Scene3D();
  scene.camera3D.position.set(0, 2, 10);
  scene.camera3D.lookAt(0, 2, 0);
  const spot = scene.world3D.add(new SpotLight3D()).setPosition(0, 5, 0);
  const frame = scene.collectFrame3D(),
    clusters = new LightClusters();
  clusters.build(frame, 960, 540);
  expect(Array.from(clusters.data.subarray(256, 260))).toEqual([0, 0, 0, 0]);
  clusters.build(frame, 960, 540, new Map([[spot, 2]]));
  expect(Array.from(clusters.data.subarray(256, 260))).toEqual(Array.from(new Float32Array(spot.cone())));
  expect(clusters.data[7]).toBe(3);
  frame.environment.sunIntensity = 0;
  const patch = (x: number, y: number, normal: Vec3) => ({ position: new Vec3(x, y, 0), normal, area: 1, albedo: 0xffffff });
  const lit = (p: ReturnType<typeof patch>) => {
    const field = new Radiosity3D([p], 6, 8).update(frame, 1);
    return Math.max(...field.map.data.filter((_, i) => i % 4 === 0));
  };
  expect(lit(patch(0, 1, new Vec3(0, 1, 0)))).toBeGreaterThanOrEqual(0);
  const above = new Radiosity3D([patch(0, 8, new Vec3(0, -1, 0))], 6, 8).update(frame, 1);
  expect(above.map.data.every((v, i) => i % 4 === 3 || v === 0)).toBe(true);
});

test("a skinned caster is bounded where its joints carry it", () => {
  const scene = new Scene3D();
  const root = scene.world3D.add(new Transform3D()),
    hip = root.add(new Transform3D()),
    geometry = Geometry3D.box(),
    count = geometry.positions.length / 3,
    weights = new Float32Array(count * 4).map((_, i) => (i % 4 ? 0 : 1));
  const mesh = root.add(new Mesh3D(geometry, new Material3D()));
  const skin = new Skin3D(mesh, [hip], [mat4Identity()], new Float32Array(count * 4), weights);
  hip.setPosition(30, 0, 0);
  root.x = 5;
  skin.update(true);
  const [caster] = shadowCasters(scene.collectFrame3D(true));
  expect(caster.center.x).toBeCloseTo(35, 4);
  expect(caster.radius).toBeGreaterThan(0.86);
  expect(caster.radius).toBeLessThan(4);
});

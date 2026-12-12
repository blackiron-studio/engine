import { expect, test } from "bun:test";
import { StaticShadowKey } from "../src/three/webgl.ts";
import { Geometry3D, Mesh3D, Scene3D } from "../src/three/index.ts";
test("shadow cache tracks transforms, membership, light, geometry and depth state", () => {
  const s = new Scene3D(),
    m = s.world3D.add(new Mesh3D(Geometry3D.box()));
  const k = new StaticShadowKey(),
    a = s.camera3D.viewProjection;
  const check = () => k.changed(s.collectFrame3D().meshes, a);
  expect(check()).toBe(true);
  expect(check()).toBe(false);
  s.world3D.x = 2;
  expect(check()).toBe(true);
  m.tint = 0xff00ff;
  expect(check()).toBe(false);
  m.material.doubleSided = true;
  expect(check()).toBe(true);
  m.geometry.version++;
  expect(check()).toBe(true);
  a[1] += 1;
  expect(k.changed([m], a)).toBe(true);
  m.visible = false;
  expect(check()).toBe(true);
});

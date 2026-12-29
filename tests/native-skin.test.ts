import { expect, test } from "bun:test";
import { resolve } from "node:path";
import { App } from "../src/app/app.ts";
import { NativePlatform } from "../src/platform/native.ts";
import type { BlackironHostApi } from "../src/render/native.ts";
import { loadGltf, Scene3D } from "../src/three/index.ts";

// The native renderer has no vertex shader for bones. It once claimed to, by its name, and every
// skinned character stood in its resting pose on phones and desktops.
test("a skinned mesh reaches the native host in its pose", async () => {
  const packets: { geometries: { positions: number[] }[] }[] = [];
  const model = await Bun.file(resolve(import.meta.dir, "fixtures/native3d/assets/model.glb")).bytes();
  const host = {
    screen: { width: 800, height: 600, scale: 1, insets: [0, 0, 0, 0] },
    now: () => 0,
    storageGet: () => null,
    storageSet() {},
    storageRemove() {},
    loadBytes: () => model,
    loadText: () => null,
    loadImage: () => ({ width: 2, height: 2, data: new Uint8Array(16).fill(255) }),
    decodeImage: () => ({ width: 2, height: 2, data: new Uint8Array(16).fill(255) }),
    uploadTexture() {},
    submit() {},
    submit3D: (json: string) => void packets.push(JSON.parse(json)),
    meshProtocol: () => 2,
  } as unknown as BlackironHostApi;
  const app = await App.create({ platform: new NativePlatform(host), config: { fps: false } });
  const scene = new Scene3D(800, 600);
  const asset = await loadGltf(app.platform, "model.glb");
  const instance = asset.instantiate();
  scene.world3D.add(instance);
  app.scenes.change(scene);
  const resting = [...instance.skins[0].mesh.geometry.positions];
  instance.clips[0].sample(0.5);
  app.frame(1 / 60);
  const sent = packets.at(-1)?.geometries[0].positions ?? [];
  expect(sent.length).toBe(resting.length);
  expect(Math.max(...sent.map((v, i) => Math.abs(v - resting[i])))).toBeGreaterThan(0.1);
  expect(app.renderer.features.gpuSkinning).toBeFalsy();
  app.destroy();
});

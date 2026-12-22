import { Geometry3D } from "./geometry.ts";
import { Texture3D } from "./texture.ts";
import { Mesh3D, type Environment3D, type Scene3D } from "./scene.ts";
import { warmUpRequests, type WarmUpRequest3D, type WarmUpResult3D } from "./warmup-queue.ts";
export type { WarmUpResult3D } from "./warmup-queue.ts";

export interface WarmUpOptions3D {
  /**
   * Settings the scene will switch to during play, each merged over its current environment and drawn
   * once out of sight. The current settings are always prepared. Default: outlines.
   */
  looks?: readonly Partial<Environment3D>[];
  /** Prepare spot lights and local shadows even though the scene has none yet (a muzzle torch, say). */
  localLights?: boolean;
  /** Geometry and textures that are not in the scene yet: enemies to spawn, later rooms. */
  resources?: readonly (Geometry3D | Texture3D | Mesh3D)[];
  /** Milliseconds of uploads per frame, so a loading animation keeps moving (4). */
  budget?: number;
}

/**
 * Compile the shaders and upload the resources a scene needs before play starts, so the first
 * outline, quality change or hidden room does not drop frames. Call it from `ready()` or later: the
 * scene must be attached and drawing, for instance under a loading overlay. The work is spread over
 * the following frames; the promise resolves when it is done.
 */
export function warmUp3D(scene: Scene3D, options: WarmUpOptions3D = {}): Promise<WarmUpResult3D> {
  const app = scene.attachedApp;
  if (!app) throw new Error("warmUp3D needs a scene that is attached to an App");
  if (app.renderer.kind !== "webgl2") return Promise.resolve({ ready: false, frames: 0 });
  warmUpRequests.get(scene)?.finish(false);
  const { promise, resolve } = Promise.withResolvers<WarmUpResult3D>();
  const request: WarmUpRequest3D = {
    ...warmUpResources(scene, options.resources),
    looks: [...(options.looks ?? [{ outlines: {} }])],
    localLights: options.localLights ?? false,
    budget: Math.max(0.5, options.budget ?? 4),
    frames: 0,
    finish(ready) {
      if (warmUpRequests.get(scene) !== request) return;
      warmUpRequests.delete(scene);
      resolve({ ready, frames: request.frames });
    },
  };
  warmUpRequests.set(scene, request);
  return promise;
}

/** Everything under the scene's 3D world, hidden nodes and unused detail levels included. */
export function warmUpResources(scene: Scene3D, extra: readonly (Geometry3D | Texture3D | Mesh3D)[] = []) {
  const geometries = new Set<Geometry3D>(),
    textures = new Set<Texture3D>();
  const add = (mesh: Mesh3D) => {
    geometries.add(mesh.geometry);
    // LodMesh3D lists { geometry }, AutoLodMesh3D holds a set of geometries.
    const levels = (mesh as { levels?: readonly { geometry: Geometry3D }[] }).levels,
      generated = (mesh as { lod?: { levels?: readonly Geometry3D[] } }).lod?.levels;
    for (const level of levels ?? []) if (level.geometry instanceof Geometry3D) geometries.add(level.geometry);
    for (const level of generated ?? []) if (level instanceof Geometry3D) geometries.add(level);
    for (const value of Object.values(mesh.material)) if (value instanceof Texture3D) textures.add(value);
  };
  for (const mesh of scene.world3D.findAll(Mesh3D)) add(mesh);
  for (const item of extra) {
    if (item instanceof Mesh3D) add(item);
    else if (item instanceof Texture3D) textures.add(item);
    else geometries.add(item);
  }
  return { geometries: [...geometries], textures: [...textures] };
}

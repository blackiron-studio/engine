// Holds warm-up requests between the scene and the renderer. It imports nothing at run time, so the
// scene can read it without an import cycle.
import type { Geometry3D } from "./geometry.ts";
import type { Environment3D } from "./scene.ts";
import type { Texture3D } from "./texture.ts";

export interface WarmUpResult3D {
  /** False when the scene left before the work was done, or on hosts with nothing to prepare. */
  ready: boolean;
  /** Frames drawn while preparing. */
  frames: number;
}
export interface WarmUpRequest3D {
  geometries: Geometry3D[];
  textures: Texture3D[];
  /** Settings to draw once, out of sight. */
  looks: Partial<Environment3D>[];
  localLights: boolean;
  /** CPU milliseconds of uploads per frame. */
  budget: number;
  frames: number;
  finish(ready: boolean): void;
}
export const warmUpRequests = new WeakMap<object, WarmUpRequest3D>();

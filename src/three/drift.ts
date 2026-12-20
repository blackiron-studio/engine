import { Rng } from "../core/rng.ts";
import { Geometry3D } from "./geometry.ts";
import { Material3D } from "./material.ts";
import { Node3D } from "./node.ts";
import { Mesh3D } from "./scene.ts";

export interface DriftOptions3D {
  count: number;
  /** Dimensions of the local box. Each particle wraps independently. */
  extent: { x: number; y: number; z: number };
  velocity: { x: number; y: number; z: number };
  color: number;
  size: number;
  turbulence?: number;
  seed?: string | number;
}
/** Retained field for e.g. embers, falling ash or dust. Sample absolute simulation time in seconds. */
export class DriftField3D extends Node3D {
  private readonly motes: { mesh: Mesh3D; x: number; y: number; z: number; phase: number; size: number }[] = [];
  private readonly options: DriftOptions3D;
  constructor(options: DriftOptions3D) {
    super();
    const { count, extent, velocity, size, color, turbulence = 0 } = options;
    if (
      !Number.isInteger(count) ||
      count < 1 ||
      count > 4096 ||
      ![size, extent.x, extent.y, extent.z].every((x) => Number.isFinite(x) && x > 0) ||
      ![velocity.x, velocity.y, velocity.z, turbulence].every(Number.isFinite) ||
      turbulence < 0 ||
      !Number.isInteger(color) ||
      color < 0 ||
      color > 0xffffff
    )
      throw RangeError("Invalid drift field");
    this.options = { ...options, extent: { ...extent }, velocity: { ...velocity } };
    const rng = new Rng(options.seed ?? "drift"),
      g = Geometry3D.box(),
      m = new Material3D({ unlit: true, color });
    for (let i = 0; i < count; i++) {
      const mesh = this.add(new Mesh3D(g, m));
      mesh.castShadow = mesh.receiveShadow = false;
      mesh.outline = false;
      this.motes.push({
        mesh,
        x: rng.range(0, 1),
        y: rng.range(0, 1),
        z: rng.range(0, 1),
        phase: rng.range(0, 6.283),
        size: rng.range(0.5, 1.5) * size,
      });
    }
    this.sample(0);
  }
  sample(seconds: number) {
    if (!Number.isFinite(seconds)) throw RangeError("Invalid drift time");
    const { extent: e, velocity: v, turbulence: k = 0 } = this.options;
    for (const p of this.motes) {
      const t = p.phase + seconds;
      const x = wrap(p.x + (v.x * seconds + k * Math.cos(t)) / e.x),
        y = wrap(p.y + (v.y * seconds) / e.y),
        z = wrap(p.z + (v.z * seconds + k * Math.sin(t * 0.8)) / e.z);
      const fade = Math.min(1, 10 * (0.5 - Math.max(Math.abs(x), Math.abs(y), Math.abs(z))));
      p.mesh.setPosition(x * e.x, y * e.y, z * e.z).setScale(p.size * fade);
      p.mesh.rotation.set(t, t * 0.7, p.phase);
    }
  }
}
function wrap(v: number) {
  return v - Math.floor(v) - 0.5;
}

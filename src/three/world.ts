import { abortController } from "../core/abort.ts";
import { Node3D } from "./node.ts";
import { Mesh3D } from "./scene.ts";
import type { Geometry3D } from "./geometry.ts";
import type { Material3D } from "./material.ts";
import { Vec3 } from "./math.ts";
import { Texture3D } from "./texture.ts";

/** Distance measured from the object's world origin, with a dead band at each transition. */
export class LodMesh3D extends Mesh3D {
  private level = 0;
  private origin = new Vec3();
  constructor(
    readonly levels: readonly { distance: number; geometry: Geometry3D }[],
    material: Material3D,
    readonly hysteresis = 0.08,
  ) {
    if (
      !levels.length ||
      levels[0].distance !== 0 ||
      levels.some(({ distance: d }, i) => !Number.isFinite(d) || (i > 0 && d <= levels[i - 1].distance)) ||
      !(hysteresis >= 0 && hysteresis < 1)
    )
      throw RangeError("LOD distances must start at zero and increase");
    super(levels[0].geometry, material);
  }
  override selectDetail(eye: Readonly<Vec3>) {
    const m = this.worldMatrix,
      d = this.origin.set(m[12], m[13], m[14]).distanceTo(eye);
    while (this.level + 1 < this.levels.length && d > this.levels[this.level + 1].distance * (1 + this.hysteresis))
      this.level++;
    while (this.level > 0 && d < this.levels[this.level].distance * (1 - this.hysteresis)) this.level--;
    this.geometry = this.levels[this.level].geometry;
  }
}
export interface Cell3D {
  root: Node3D;
  dispose(): void;
}
/** Chunk residency with bounded concurrency. A stale completion can never reattach an unloaded cell. */
export class WorldStream3D {
  private pending = new Map<string, AbortController>();
  private resident = new Map<string, Cell3D>();
  private queue = new Map<string, [number, number]>();
  private closed = false;
  private loaded = 0;
  private released = 0;
  private lastFocus = "";
  private failures = 0;
  get stats() {
    return {
      resident: this.resident.size,
      pending: this.pending.size,
      queued: this.queue.size,
      loaded: this.loaded,
      released: this.released,
      failures: this.failures,
    };
  }
  constructor(
    readonly parent: Node3D,
    readonly size: number,
    private load: (x: number, z: number, signal: AbortSignal) => Promise<Cell3D>,
    private onError: (e: unknown) => void,
    readonly concurrency = 3,
  ) {
    if (!Number.isFinite(size) || size <= 0 || !Number.isInteger(concurrency) || concurrency < 1)
      throw RangeError("Invalid stream size");
  }
  get active() {
    return this.resident.size;
  }
  /** Retain already loaded neighbours in a margin to prevent boundary churn. */
  focus(x: number, z: number, radius = 1, margin = 0) {
    if (this.closed) return;
    if (
      !Number.isFinite(x) ||
      !Number.isFinite(z) ||
      !Number.isInteger(radius) ||
      radius < 0 ||
      radius > 32 ||
      !Number.isInteger(margin) ||
      margin < 0 ||
      margin > 8
    )
      throw RangeError("Invalid stream focus");
    const cx = Math.floor(x / this.size),
      cz = Math.floor(z / this.size);
    if (
      !Number.isSafeInteger(cx) ||
      !Number.isSafeInteger(cz) ||
      Math.max(Math.abs(cx), Math.abs(cz)) > Number.MAX_SAFE_INTEGER - radius - margin
    )
      throw RangeError("Invalid cell");
    const focus = [cx, cz, radius, margin].join(",");
    if (this.lastFocus === focus) return;
    this.lastFocus = focus;
    this.queue.clear();
    const add = (i: number, j: number) => this.queue.set([cx + i, cz + j].join(","), [cx + i, cz + j]);
    add(0, 0);
    for (let d = 1; d <= radius; d++)
      for (let i = -d; i < d; i++) {
        add(i, -d);
        add(d, i);
        add(-i, d);
        add(-d, -i);
      }
    for (const [key, c] of this.resident)
      if (!this.queue.has(key)) {
        if (margin) {
          const [i, j] = key.split(",").map(Number);
          if (Math.max(Math.abs(i - cx), Math.abs(j - cz)) <= radius + margin) continue;
        }
        this.released++;
        this.resident.delete(key);
        this.parent.remove(c.root);
        c.dispose();
      }
    for (const [key, ctrl] of this.pending) if (!this.queue.has(key)) ctrl.abort();
    for (const key of this.resident.keys()) this.queue.delete(key);
    for (const [key, ctrl] of this.pending) if (!ctrl.signal.aborted) this.queue.delete(key);
    this.pump();
  }
  private pump() {
    for (const [key, [x, z]] of this.queue) {
      if (this.pending.size >= this.concurrency) break;
      if (this.pending.has(key)) continue;
      this.queue.delete(key);
      const ctrl = abortController();
      this.pending.set(key, ctrl);
      Promise.resolve()
        .then(() => this.load(x, z, ctrl.signal))
        .then((cell) => {
          if (ctrl.signal.aborted) cell.dispose();
          else {
            this.parent.add(cell.root);
            this.resident.set(key, cell);
            this.loaded++;
          }
        })
        .catch((e) => {
          if (!ctrl.signal.aborted) {
            this.failures++;
            this.lastFocus = "";
            this.onError(e);
          }
        })
        .finally(() => {
          this.pending.delete(key);
          this.pump();
        });
    }
  }
  dispose() {
    this.closed = true;
    this.queue.clear();
    for (const c of this.pending.values()) c.abort();
    for (const cell of this.resident.values()) {
      this.released++;
      this.parent.remove(cell.root);
      cell.dispose();
    }
    this.resident.clear();
  }
}

/** Bake a horizontal field of diffuse bounce lighting. Source patches emit over a hemisphere.
 * An optional scene ray test can reject contributions behind solid walls. */
export function bakeIrradiance(
  size: number,
  extent: number,
  patches: readonly { position: Vec3; color: number; power: number }[],
  blocked?: (a: Vec3, b: Vec3) => boolean,
) {
  if (!Number.isInteger(size) || size < 2 || size > 2048 || !Number.isFinite(extent) || extent <= 0)
    throw RangeError("Invalid light field");
  const data = new Uint8ClampedArray(size * size * 4),
    p = new Vec3();
  for (let z = 0; z < size; z++)
    for (let x = 0; x < size; x++) {
      p.set((((x + 0.5) / size) * 2 - 1) * extent, 0, (((z + 0.5) / size) * 2 - 1) * extent);
      let r = 0,
        g = 0,
        b = 0;
      for (const patch of patches) {
        const d = p.distanceTo(patch.position);
        if (blocked?.(p, patch.position)) continue;
        const weight = patch.power / (1 + d * d);
        r += ((patch.color >> 16) & 255) * weight;
        g += ((patch.color >> 8) & 255) * weight;
        b += (patch.color & 255) * weight;
      }
      data.set([r, g, b, 255], (z * size + x) * 4);
    }
  return { map: new Texture3D(size, size, data, "linear", "clamp"), extent };
}
export function desktopQuality(): "portable" | "high" | "cinematic" {
  if (typeof window === "undefined") return "portable";
  const request = new URLSearchParams(window.location.search).get("quality");
  if (request === "portable" || request === "cinematic" || request === "high") return request;
  return window.innerWidth < 960 || window.matchMedia?.("(pointer:coarse)").matches
    ? "portable"
    : window.innerWidth * window.devicePixelRatio > 1600
      ? "high"
      : "cinematic";
}

/** Cull only if the entire enclosing cube is behind a single opaque world-space box.
 * Intersect every corner ray at the same separating plane, so the interior is covered too. */
export function hiddenByBox(
  eye: Readonly<Vec3>,
  center: Readonly<Vec3>,
  radius: number,
  box: { min: Readonly<Vec3>; max: Readonly<Vec3> },
  near = 0,
) {
  const axes = ["x", "y", "z"] as const;
  for (const a of axes) {
    const side = eye[a] < box.min[a] - near ? 1 : eye[a] > box.max[a] + near ? -1 : 0;
    if (!side) continue;
    const plane = side > 0 ? box.min[a] : box.max[a];
    if ((center[a] - plane) * side <= radius) continue;
    const t0 = (plane - eye[a]) / (center[a] - eye[a] - radius),
      t1 = (plane - eye[a]) / (center[a] - eye[a] + radius);
    let hidden = true;
    for (const b of axes)
      if (a !== b) {
        for (const t of [t0, t1]) {
          const mid = eye[b] + (center[b] - eye[b]) * t;
          if (mid - radius * t <= box.min[b] || mid + radius * t >= box.max[b]) hidden = false;
        }
      }
    if (hidden) return true;
  }
  return false;
}

/** Keep the portable memory budget by default. Allow an explicit supersampled sun map. */
export function shadowResolution() {
  if (typeof location === "undefined") return 1024;
  const query = new URLSearchParams(location.search);
  if (query.get("shadows") === "4096") return 4096;
  return query.get("detail") === "ultra" || query.get("shadows") === "2048" ? 2048 : 1024;
}

import { Geometry3D } from "./geometry.ts";
import { Mesh3D } from "./scene.ts";
import { Vec3, mat4Point } from "./math.ts";
import type { Material3D } from "./material.ts";
import type { Camera3D } from "./camera.ts";

/** Spatial vertex clustering for static scenery. Keep sharp edges and UV charts separate. */
function simplify(g: Geometry3D, bins: number) {
  const p: number[] = [],
    n: number[] = [],
    uv: number[] = [],
    uv1: number[] = [],
    count: number[] = [],
    idx: number[] = [];
  const cells = new Map<string, number[]>(),
    remap = new Uint32Array(g.positions.length / 3);
  const step = (2 * g.radius) / bins,
    center = [g.center.x, g.center.y, g.center.z];
  for (let i = 0; i < remap.length; i++) {
    const j = i * 3,
      t = i * 2;
    let key = "";
    for (let c = 0; c < 3; c++) key += Math.round((g.positions[j + c] - center[c]) / step) + ",";
    let bucket = cells.get(key);
    if (!bucket) {
      bucket = [];
      cells.set(key, bucket);
    }
    let id = bucket.find((k) => {
      const sim = n[3 * k] * g.normals[j] + n[3 * k + 1] * g.normals[j + 1] + n[3 * k + 2] * g.normals[j + 2];
      const near = (values: number[], src: Float32Array) =>
        Math.abs(values[k * 2] / count[k] - src[t]) < 0.45 &&
        Math.abs(values[k * 2 + 1] / count[k] - src[t + 1]) < 0.45;
      return sim > count[k] * 0.56 && near(uv, g.uvs) && (!g.uv1 || near(uv1, g.uv1));
    });
    if (id === undefined) {
      id = count.length;
      count.push(0);
      bucket.push(id);
      p.push(0, 0, 0);
      n.push(0, 0, 0);
      uv.push(0, 0);
      if (g.uv1) uv1.push(0, 0);
    }
    count[id]++;
    remap[i] = id;
    for (let c = 0; c < 3; c++) {
      p[id * 3 + c] += g.positions[j + c];
      n[id * 3 + c] += g.normals[j + c];
      if (c < 2) {
        uv[id * 2 + c] += g.uvs[t + c];
        if (g.uv1) uv1[id * 2 + c] += g.uv1[t + c];
      }
    }
  }
  for (let k = 0; k < count.length; k++) {
    const length = Math.hypot(n[k * 3], n[k * 3 + 1], n[k * 3 + 2]) || 1;
    for (let c = 0; c < 3; c++) {
      p[k * 3 + c] /= count[k];
      n[k * 3 + c] /= length;
      if (c < 2) {
        uv[k * 2 + c] /= count[k];
        if (g.uv1) uv1[k * 2 + c] /= count[k];
      }
    }
  }
  for (let i = 0; i < g.indices.length; i += 3) {
    const a = remap[g.indices[i]],
      b = remap[g.indices[i + 1]],
      c = remap[g.indices[i + 2]];
    if (a !== b && b !== c && a !== c) idx.push(a, b, c);
  }
  if (idx.length < 12 || idx.length >= g.indices.length * 0.94) return;
  const out = new Geometry3D(p, n, idx, uv);
  if (g.uv1) out.uv1 = new Float32Array(uv1);
  return out;
}

/** Generate once per source. Dispose the generated levels separately from the caller-owned original. */
export class AutoLod3D {
  readonly levels: Geometry3D[];
  constructor(
    readonly source: Geometry3D,
    readonly thresholds: readonly number[] = [100, 44, 18],
  ) {
    if (
      source.skin ||
      source.disposed ||
      source.radius <= 0 ||
      thresholds.length > 6 ||
      thresholds.some((t, i) => !Number.isFinite(t) || t <= 0 || (i > 0 && thresholds[i - 1] <= t))
    )
      throw RangeError("Expected static geometry and descending positive pixel thresholds");
    this.levels = [source];
    for (let i = 0; i < thresholds.length; i++) {
      const prev = this.levels[i],
        next = simplify(source, Math.max(3, Math.round(15 * 0.55 ** i)));
      this.levels.push(next && next.indices.length < prev.indices.length ? next : prev);
    }
  }
  mesh(material: Material3D) {
    return new AutoLodMesh3D(this, material);
  }
  dispose() {
    for (const g of new Set(this.levels)) if (g !== this.source) g.dispose();
  }
}

export class AutoLodMesh3D extends Mesh3D {
  private center = new Vec3();
  private index = 0;
  get level() {
    return this.index;
  }
  constructor(
    readonly lod: AutoLod3D,
    material: Material3D,
  ) {
    super(lod.source, material);
  }
  override selectDetail(_eye: Readonly<Vec3>, cam?: Camera3D, height = 720) {
    if (!cam) return;
    const g = this.lod.source,
      m = this.worldMatrix;
    const r =
      g.radius * Math.max(Math.hypot(m[0], m[1], m[2]), Math.hypot(m[4], m[5], m[6]), Math.hypot(m[8], m[9], m[10]));
    mat4Point(m, g.center, this.center);
    const depth =
      cam.projection === "orthographic"
        ? 1
        : Math.max(cam.near, -mat4Point(cam.viewMatrix, this.center, this.center).z - r);
    const px = (height * r * cam.projectionMatrix[5]) / depth,
      limits = this.lod.thresholds;
    while (this.index < limits.length && px < limits[this.index] * 0.9) this.index++;
    while (this.index > 0 && px > limits[this.index - 1] * 1.1) this.index--;
    this.geometry = this.lod.levels[this.index];
  }
}

import { Geometry3D } from "./geometry.ts";
import { Vec3 } from "./math.ts";
import { Mesh3D, frustumPlanes, sphereInFrustum, type Environment3D } from "./scene.ts";
import type { Material3D } from "./material.ts";
import type { Camera3D } from "./camera.ts";
import type { Node3D } from "./node.ts";
import { hiddenByBox, WorldStream3D } from "./world.ts";

export interface Meshlet3D {
  center: Vec3;
  radius: number;
  first: number;
  count: number;
  vertices: number;
}
export interface MeshletSet3D {
  geometry: Geometry3D;
  indices: Uint32Array;
  clusters: readonly Meshlet3D[];
}
function spread(x: number) {
  x = Math.max(0, Math.min(1023, Math.floor(x * 1024)));
  x = (x | (x << 16)) & 0x030000ff;
  x = (x | (x << 8)) & 0x0300f00f;
  x = (x | (x << 4)) & 0x030c30c3;
  return (x | (x << 2)) & 0x09249249;
}
/** Morton-order static triangles into bounded clusters without changing their winding. */
export function buildMeshlets3D(geometry: Geometry3D, maxVertices = 64, maxTriangles = 124): MeshletSet3D {
  if (
    geometry.skin ||
    geometry.disposed ||
    !Number.isInteger(maxVertices) ||
    maxVertices < 3 ||
    maxVertices > 256 ||
    !Number.isInteger(maxTriangles) ||
    maxTriangles < 1 ||
    maxTriangles > 256
  )
    throw RangeError("Invalid static meshlet source or limits");
  const { positions: p, indices: src, center, radius } = geometry;
  const indices = new Uint32Array(src.length),
    clusters: Meshlet3D[] = [];
  const keys = new Uint32Array(src.length / 3),
    order = new Uint32Array(keys.length);
  const coord = (i: number, c: number, origin: number) =>
    spread(
      0.5 +
        ((p[src[i] * 3 + c] + p[src[i + 1] * 3 + c] + p[src[i + 2] * 3 + c]) / 3 - origin) / Math.max(1e-8, 2 * radius),
    );
  for (let j = 0; j < keys.length; j++) {
    const i = j * 3;
    order[j] = i;
    keys[j] = coord(i, 0, center.x) | (coord(i, 1, center.y) << 1) | (coord(i, 2, center.z) << 2);
  }
  order.sort((a, b) => keys[a / 3] - keys[b / 3]);
  let first = 0,
    w = 0;
  const set = new Set<number>();
  function flush() {
    if (first === w) return;
    const lo = [Infinity, Infinity, Infinity],
      hi = [-Infinity, -Infinity, -Infinity];
    for (const v of set)
      for (let k = 0; k < 3; k++) {
        lo[k] = Math.min(lo[k], p[3 * v + k]);
        hi[k] = Math.max(hi[k], p[3 * v + k]);
      }
    const center = new Vec3((lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2);
    let radius = 0;
    for (const v of set)
      radius = Math.max(radius, Math.hypot(p[3 * v] - center.x, p[3 * v + 1] - center.y, p[3 * v + 2] - center.z));
    clusters.push({ first, count: w - first, vertices: set.size, center, radius });
    first = w;
    set.clear();
  }
  for (const i of order) {
    const add = Number(!set.has(src[i])) + Number(!set.has(src[i + 1])) + Number(!set.has(src[i + 2]));
    if (w - first >= maxTriangles * 3 || set.size + add > maxVertices) flush();
    for (let j = 0; j < 3; j++) {
      indices[w++] = src[i + j];
      set.add(src[i + j]);
    }
  }
  flush();
  return { geometry, indices, clusters };
}
export function visibleMeshlets3D(set: MeshletSet3D, camera: Camera3D, boxes: Environment3D["occluders"] = []) {
  const planes = frustumPlanes(camera.viewProjection),
    eye = camera.getWorldPosition();
  return set.clusters.filter(
    (c) =>
      sphereInFrustum(planes, c.center, c.radius) &&
      (camera.projection === "orthographic" ||
        !boxes.some((b) => hiddenByBox(eye, c.center, c.radius, b, camera.near))),
  );
}

/** Versioned, tightly packed static tile. All coordinates are world space. */
export function encodeGeometryPage3D(g: Geometry3D) {
  if (g.skin || g.disposed) throw Error("Expected live static geometry");
  const count = g.positions.length / 3,
    channels = g.uv1 ? 10 : 8;
  if (g.uv1 && g.uv1.length !== count * 2) throw Error("Invalid UV1 length");
  const result = new ArrayBuffer(16 + 4 * (count * channels + g.indices.length));
  new Uint32Array(result, 0, 4).set([0x31474942, count, g.indices.length, channels]);
  const f = new Float32Array(result, 16);
  f.set(g.positions);
  f.set(g.normals, count * 3);
  f.set(g.uvs, count * 6);
  if (g.uv1) f.set(g.uv1, count * 8);
  new Uint32Array(result, 16 + count * channels * 4).set(g.indices);
  return result;
}
export function decodeGeometryPage3D(data: ArrayBuffer, maxBytes = 32 * 1024 * 1024) {
  if (data.byteLength < 16 || !Number.isSafeInteger(maxBytes) || data.byteLength > maxBytes)
    throw Error("Invalid geometry page size");
  const [magic, n, len, stride] = new Uint32Array(data, 0, 4);
  if (
    magic !== 0x31474942 ||
    !n ||
    !len ||
    len % 3 ||
    (stride !== 8 && stride !== 10) ||
    data.byteLength !== 16 + 4 * (n * stride + len)
  )
    throw Error("Malformed geometry page");
  const floats = (start: number, size: number) => new Float32Array(data, 16 + start * 4, size);
  const g = new Geometry3D(
    floats(0, n * 3),
    floats(n * 3, n * 3),
    new Uint32Array(data, 16 + n * stride * 4, len),
    floats(n * 6, n * 2),
  );
  if (stride === 10) {
    const uv = floats(n * 8, n * 2);
    if (!uv.every(Number.isFinite)) throw Error("Invalid UV1");
    g.uv1 = uv.slice();
  }
  return g;
}

/** Bounded asynchronous tile reads. A page may also own GPU buffers through the mount hook. */
export function streamGeometry3D(
  parent: Node3D,
  size: number,
  material: Material3D,
  read: (x: number, z: number, signal: AbortSignal) => Promise<ArrayBuffer>,
  onError: (err: unknown) => void,
  options: { maxBytes?: number; concurrency?: number; mount?: (mesh: Mesh3D, x: number, z: number) => () => void } = {},
) {
  return new WorldStream3D(
    parent,
    size,
    async (x, z, signal) => {
      const bytes = await read(x, z, signal);
      if (signal.aborted) throw Error("Page cancelled");
      const geometry = decodeGeometryPage3D(bytes, options.maxBytes);
      const root = new Mesh3D(geometry, material);
      try {
        const release = options.mount?.(root, x, z);
        return {
          root,
          dispose() {
            try {
              release?.();
            } finally {
              geometry.dispose();
            }
          },
        };
      } catch (error) {
        geometry.dispose();
        throw error;
      }
    },
    onError,
    options.concurrency,
  );
}

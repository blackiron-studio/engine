import { Geometry3D } from "./geometry.ts";
import { Texture3D } from "./texture.ts";
import { mat4Point, Vec3 } from "./math.ts";
import type { Mesh3D } from "./scene.ts";

/** Paint a world-space field centred at the origin. Values saturate to [0,1]. */
export function surfaceField(size: number, span: number, sample: (x: number, z: number) => number) {
  if (!Number.isInteger(size) || size < 2 || size > 2048 || !Number.isFinite(span) || span <= 0)
    throw RangeError("Invalid surface field");
  const rgba = new Uint8ClampedArray(size * size * 4);
  for (let z = 0; z < size; z++)
    for (let x = 0; x < size; x++) {
      const i = (z * size + x) * 4;
      const value = sample(((x + 0.5) / size - 0.5) * span, ((z + 0.5) / size - 0.5) * span);
      if (!Number.isFinite(value)) throw RangeError("Invalid field sample");
      rgba[i] = rgba[i + 1] = rgba[i + 2] = value * 255;
      rgba[i + 3] = 255;
    }
  return new Texture3D(size, size, rgba, "linear", "clamp");
}

export interface Decal3D {
  center: Readonly<Vec3>;
  width: number;
  height: number;
  depth: number;
  /** Outward surface direction. Defaults to up. */
  normal?: Readonly<Vec3>;
  angle?: number;
  offset?: number;
}

/** Project a batch of static marks onto the receiver's triangles. Output vertices are in world
 * coordinates. Clip to all six walls so UVs never smear over adjacent edges. */
export function projectDecals(receiver: Mesh3D, marks: readonly Decal3D[]): Geometry3D | null {
  const m = receiver.updateWorldMatrix(),
    g = receiver.geometry,
    p: number[] = [],
    n: number[] = [],
    uv: number[] = [],
    idx: number[] = [];
  if (!marks.length) return null;
  // Transform each indexed vertex once per batch. Only allocate clipping polygons for nearby faces.
  const points: Vec3[] = [];
  for (let j = 0; j < g.positions.length; j += 3) {
    const p = new Vec3(g.positions[j], g.positions[j + 1], g.positions[j + 2]);
    points.push(mat4Point(m, p, p));
  }
  for (const mark of marks) {
    const { center, width, height, depth, angle = 0, offset = 0.008 } = mark;
    const dir = new Vec3().copy(mark.normal ?? new Vec3(0, 1, 0)).normalize();
    if (
      ![center.x, center.y, center.z, width, height, depth, angle, offset, dir.length].every(Number.isFinite) ||
      Math.min(width, height, depth, dir.length) <= 0
    )
      throw RangeError("Invalid decal");
    const x = new Vec3(0, Math.abs(dir.y) > 0.94 ? 0 : 1, Math.abs(dir.y) > 0.94 ? 1 : 0).cross(dir).normalize();
    const y = dir.clone().cross(x);
    const u = x
      .clone()
      .multiplyScalar(Math.cos(angle))
      .add(y.multiplyScalar(Math.sin(angle)));
    const v = dir.clone().cross(u);
    const planes: [Vec3, number][] = [
      [u, width],
      [v, height],
      [dir, depth],
    ];
    const radius = Math.hypot(width, height, depth) / 2;
    for (let i = 0; i < g.indices.length; i += 3) {
      const pa = points[g.indices[i]], pb = points[g.indices[i + 1]], pc = points[g.indices[i + 2]];
      if (Math.min(pa.x,pb.x,pc.x) > center.x+radius || Math.max(pa.x,pb.x,pc.x) < center.x-radius ||
          Math.min(pa.y,pb.y,pc.y) > center.y+radius || Math.max(pa.y,pb.y,pc.y) < center.y-radius ||
          Math.min(pa.z,pb.z,pc.z) > center.z+radius || Math.max(pa.z,pb.z,pc.z) < center.z-radius) continue;
      const a = pa.clone(), b = pb.clone(), c = pc.clone();
      const normal = b.clone().sub(a).cross(c.clone().sub(a)).normalize();
      if (normal.dot(dir) < 0.12) continue;
      let poly = [a.sub(center), b.sub(center), c.sub(center)];
      for (const [axis, span] of planes)
        for (const sign of [-1, 1]) {
          if (!poly.length) break;
          const clipped: Vec3[] = [];
          let prev = poly[poly.length - 1],
            d = prev.dot(axis) * sign - span / 2;
          for (const q of poly) {
            const e = q.dot(axis) * sign - span / 2;
            if (d <= 0 !== e <= 0) clipped.push(prev.clone().lerp(q, d / (d - e)));
            if (e <= 0) clipped.push(q);
            prev = q;
            d = e;
          }
          poly = clipped;
        }
      const start = p.length / 3;
      for (const q of poly) {
        uv.push(0.5 + q.dot(u) / width, 0.5 + q.dot(v) / height);
        q.add(center).add(dir.clone().multiplyScalar(offset));
        p.push(q.x, q.y, q.z);
        n.push(normal.x, normal.y, normal.z);
      }
      for (let k = 2; k < poly.length; k++) idx.push(start, start + k - 1, start + k);
    }
  }
  return idx.length ? new Geometry3D(p, n, idx, uv) : null;
}

/** Worn paint, debris and surface stains with straight alpha and mipmaps. */
export function decalTexture(size: number, sample: (x: number, y: number) => [number, number]) {
  if (!Number.isInteger(size) || size < 2 || size > 2048) throw RangeError("Invalid decal size");
  const rgba = new Uint8ClampedArray(size * size * 4);
  for (let j = 0; j < size; j++)
    for (let i = 0; i < size; i++) {
      const [rgb, a] = sample(((i + 0.5) * 2) / size - 1, ((j + 0.5) * 2) / size - 1);
      const k = (j * size + i) * 4;
      rgba[k] = (rgb >> 16) & 255;
      rgba[k + 1] = (rgb >> 8) & 255;
      rgba[k + 2] = rgb & 255;
      rgba[k + 3] = 255 * a;
    }
  return new Texture3D(size, size, rgba, "linear", "clamp", "clamp", "linear-mipmap-linear");
}

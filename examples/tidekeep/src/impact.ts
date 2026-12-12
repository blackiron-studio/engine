import { regions } from "./regions.ts";
import { Geometry3D, Material3D, Mesh3D, decalTexture, Vec3 } from "@blackiron-studio/engine/three";
import { v } from "./gothic.ts";
import { heading, type Impact } from "./realm.ts";

export function scarMaterial(stone: boolean) {
  const map = decalTexture(96, (x, y) => {
    const a = Math.atan2(y, x),
      r = Math.hypot(x, y);
    const edge = r + 0.07 * Math.sin(a * 7) + 0.043 * Math.cos(a * 17);
    const crack = Math.abs(Math.sin(5 * a + 2 * r + 0.26 * Math.sin(19 * r))) < 0.128;
    const line = Math.abs(x - 0.48 * y + 0.058 * Math.sin(8 * y));
    if (r > 0.93) return [0, 0];
    if (stone) {
      if (edge < 0.4) return [0x160e12, 1];
      if (crack) return [0x26181a, 1];
      return [edge < 0.49 ? 0xaa7953 : 0x402c28, edge < 0.63 ? 1 : 0];
    }
    if (line < 0.106) return [0x250712, 1];
    if (line < 0.218) return [0xffce86, 1];
    return [edge < 0.35 ? 0x4c0a18 : 0xba1927, edge < 0.52 || crack ? 1 : 0];
  });
  return new Material3D({ map, alphaMode: "MASK", alphaCutoff: 0.46, doubleSided: true, roughness: 0.91 });
}

// Intersect the actual triangle silhouette at the sampled height. In this basis
// the incoming ray is parallel to depth, so the other two coordinates suffice.
export function surface(g: Geometry3D, hit: Impact, yaw = heading(hit.target)) {
  const a = hit.bearing - yaw,
    dx = Math.sin(a),
    dz = Math.cos(a);
  const tagged = regions.get(g)?.get(hit.zone);
  const p = g.positions,
    idx = tagged ?? g.indices;
  let depth = -Infinity,
    across = hit.across,
    height = hit.height;
  for (let pass = 0; pass < 2; pass++) {
    for (let i = 0; i < idx.length; i += 3) {
      const u = idx[i] * 3,
        w = idx[i + 1] * 3,
        q = idx[i + 2] * 3;
      const ay = p[u + 1] - height,
        by = p[w + 1] - height,
        cy = p[q + 1] - height;
      if (Math.min(ay, by, cy) > 0 || Math.max(ay, by, cy) < 0) continue;
      const ax = p[u] * dz - p[u + 2] * dx - across,
        bx = p[w] * dz - p[w + 2] * dx - across,
        cx = p[q] * dz - p[q + 2] * dx - across;
      const det = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay);
      if (Math.abs(det) < 1e-10) continue;
      const l = (bx * cy - cx * by) / det,
        m = (cx * ay - ax * cy) / det,
        n = 1 - l - m;
      if (Math.min(l, m, n) < -1e-6) continue;
      depth = Math.max(
        depth,
        dx * (l * p[u] + m * p[w] + n * p[q]) + dz * (l * p[u + 2] + m * p[w + 2] + n * p[q + 2]),
      );
    }
    if (Number.isFinite(depth)) break;
    if (tagged) {
      // A shield or a raised shoulder may be off the central ray. Snap to
      // the closest face on that part, never to the chest behind it.
      let best = Infinity;
      for (let i = 0; i < idx.length; i += 3) {
        const a = idx[i] * 3,
          b = idx[i + 1] * 3,
          c = idx[i + 2] * 3;
        const x = (p[a] + p[b] + p[c]) / 3,
          y = (p[a + 1] + p[b + 1] + p[c + 1]) / 3,
          z = (p[a + 2] + p[b + 2] + p[c + 2]) / 3;
        const u = x * dz - z * dx,
          d = x * dx + z * dz;
        const score = (u - hit.across) ** 2 + (y - hit.height) ** 2 - d * 0.065;
        if (score < best) {
          best = score;
          across = u;
          height = y;
          depth = d;
        }
      }
      break;
    }
    across = 0;
    height = 0.62;
  }
  if (!Number.isFinite(depth)) depth = hit.target.r * 0.74;
  const out = v(dx, 0, dz),
    right = v(dz, 0, -dx);
  const at = v(dx * depth + dz * across, height, dz * depth - dx * across);
  return { at, out, right, idx };
}

// Copy only a shallow patch facing the blow. Projecting UVs on those triangles
// lets the damage wrap across shingles, shields and individual courses of stone.
function patch(g: Geometry3D, idx: Uint32Array, at: Vec3, out: Vec3, right: Vec3, r: number, tilt: number) {
  const pos: number[] = [],
    norm: number[] = [],
    uv: number[] = [];
  const p = g.positions;
  const c = Math.cos(tilt),
    s = Math.sin(tilt);
  for (let i = 0; i < idx.length; i += 3) {
    const a = 3 * idx[i],
      b = 3 * idx[i + 1],
      d = 3 * idx[i + 2];
    if (Math.min(p[a + 1], p[b + 1], p[d + 1]) > at.y + r || Math.max(p[a + 1], p[b + 1], p[d + 1]) < at.y - r)
      continue;
    if (
      Math.min(p[a], p[b], p[d]) > at.x + r ||
      Math.max(p[a], p[b], p[d]) < at.x - r ||
      Math.min(p[a + 2], p[b + 2], p[d + 2]) > at.z + r ||
      Math.max(p[a + 2], p[b + 2], p[d + 2]) < at.z - r
    )
      continue;
    const x = (p[a] + p[b] + p[d]) / 3 - at.x,
      z = (p[a + 2] + p[b + 2] + p[d + 2]) / 3 - at.z;
    if (Math.abs(x * out.x + z * out.z) > r * 0.75) continue;
    const n = v(p[b] - p[a], p[b + 1] - p[a + 1], p[b + 2] - p[a + 2])
      .cross(v(p[d] - p[a], p[d + 1] - p[a + 1], p[d + 2] - p[a + 2]))
      .normalize();
    if (n.dot(out) < 0) n.multiplyScalar(-1);
    if (n.dot(out) < 0.1) continue;
    for (const k of [a, b, d]) {
      const u = ((p[k] - at.x) * right.x + (p[k + 2] - at.z) * right.z) / (2 * r),
        w = (p[k + 1] - at.y) / (2 * r);
      pos.push(p[k] + out.x * 0.009, p[k + 1], p[k + 2] + out.z * 0.009);
      norm.push(n.x, n.y, n.z);
      uv.push(0.5 + c * u - s * w, 0.5 + s * u + c * w);
    }
  }
  return { pos, norm, uv };
}
export class Scars {
  private patches: ReturnType<typeof patch>[] = [];
  private mesh?: Mesh3D;
  strike(body: Mesh3D, hit: Impact, yaw: number, material: Material3D, onPoint?: (at: Vec3) => void) {
    const { at, out, right, idx } = surface(body.geometry, hit, yaw);
    const piece = hit.target;
    const radius = (piece.unit ? 0.255 : 0.387) * (hit.damage > 20 ? 1.23 : 1);
    const mark = patch(body.geometry, idx, at, out, right, radius, Math.sin(hit.time * 8) * 1.12);
    if (mark.pos.length) {
      this.patches.push(mark);
      if (this.patches.length > 12) this.patches.shift();
      // Reuse a single growing buffer for this actor. Empty triangles are
      // degenerate, and the original model bounds cover future impacts.
      const size = this.patches.reduce((n, p) => n + p.pos.length, 0);
      if (!this.mesh || this.mesh.geometry.positions.length < size) {
        const vertices = 3 * 2 ** Math.ceil(Math.log2(size / 9));
        const p = new Float32Array(vertices * 3),
          g = body.geometry,
          r = g.radius + 0.02;
        p.set([
          g.center.x - r,
          g.center.y,
          g.center.z,
          g.center.x + r,
          g.center.y,
          g.center.z,
          g.center.x,
          g.center.y,
          g.center.z,
        ]);
        const indices = new Uint32Array(vertices);
        for (let i = 0; i < vertices; i++) indices[i] = i;
        const next = new Geometry3D(p, p, indices);
        if (this.mesh) {
          this.mesh.geometry.dispose();
          this.mesh.geometry = next;
        } else {
          this.mesh = body.add(new Mesh3D(next, material));
          this.mesh.castShadow = false;
          if (piece.unit) this.mesh.glow = 0.29;
        }
      }
      const g = this.mesh.geometry;
      let cursor = 0;
      for (const p of this.patches) {
        g.positions.set(p.pos, cursor);
        g.normals.set(p.norm, cursor);
        g.uvs.set(p.uv, (cursor / 3) * 2);
        cursor += p.pos.length;
      }
      g.positions.fill(0, cursor);
      g.touch();
    }
    onPoint?.(at);
    return body.localToWorld(at);
  }
  dispose() {
    this.mesh?.geometry.dispose();
    if (this.mesh) this.mesh.parent?.remove(this.mesh);
    this.mesh = undefined;
    this.patches = [];
  }
}

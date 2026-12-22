import { Geometry3D, Material3D, Mesh3D, Vec3 } from "@blackiron-studio/engine/three";
import type { Batch } from "./craft.ts";

// Keep authored regions in the original index space. Intact units still share
// one static model and draw together. No extra scene nodes until a hit.
export const regions = new WeakMap<Geometry3D, Map<string, Uint32Array>>();
export function regionTags(batch: Batch) {
  const parts = new Map<string, number[]>();
  let cursor = 0;
  return {
    finish(name: string) {
      let indices = parts.get(name);
      if (!indices) {
        indices = [];
        parts.set(name, indices);
      }
      while (cursor < batch.idx.length) indices.push(batch.idx[cursor++]);
    },
    attach(g: Geometry3D) {
      regions.set(g, new Map(Array.from(parts, ([key, idx]) => [key, new Uint32Array(idx)])));
    },
  };
}

// A shared shell follows the pose of just the affected part. Expanding around
// its own centre also makes a side-on shield readable from the strategy camera.
function shell(g: Geometry3D, indices: Uint32Array) {
  const verts: number[] = [],
    normals: number[] = [],
    faces: number[] = [],
    remap = new Map<number, number>();
  const centre = new Vec3();
  for (const index of indices) {
    let id = remap.get(index);
    if (id === undefined) {
      id = verts.length / 3;
      remap.set(index, id);
      const i = index * 3;
      verts.push(g.positions[i], g.positions[i + 1], g.positions[i + 2]);
      normals.push(g.normals[i], g.normals[i + 1], g.normals[i + 2]);
      centre.x += g.positions[i];
      centre.y += g.positions[i + 1];
      centre.z += g.positions[i + 2];
    }
    faces.push(id);
  }
  centre.multiplyScalar(1 / remap.size);
  const origin = [centre.x, centre.y, centre.z];
  for (let i = 0; i < verts.length; i++) verts[i] += (verts[i] - origin[i % 3]) * 0.062;
  return new Geometry3D(verts, normals, faces);
}

export class HitFlash {
  private masks = new Map<Uint32Array, Geometry3D>();
  private material = new Material3D({ doubleSided: true, unlit: true, alphaMode: "BLEND" });
  private active: { mesh: Mesh3D; age: number; shield: boolean }[] = [];
  show(body: Mesh3D, zone: string) {
    const indices = regions.get(body.geometry)?.get(zone);
    if (!indices?.length) return;
    let g = this.masks.get(indices);
    if (!g) {
      g = shell(body.geometry, indices);
      this.masks.set(indices, g);
    }
    const prev = this.active.find((f) => f.mesh.parent === body && f.mesh.geometry === g);
    if (prev) {
      prev.age = 0;
      return;
    }
    const mesh = body.add(new Mesh3D(g, this.material));
    mesh.castShadow = mesh.receiveShadow = false;
    mesh.tint = 0xffefb5;
    mesh.opacity = 0.5;
    this.active.push({ mesh, age: 0, shield: zone === "Shield" });
  }
  update(dt: number) {
    for (let i = this.active.length - 1; i >= 0; i--) {
      const f = this.active[i],
        t = (f.age += dt) / 0.53;
      if (t >= 1) {
        f.mesh.parent?.remove(f.mesh);
        this.active.splice(i, 1);
        continue;
      }
      f.mesh.tint = t < 0.18 ? 0xffefb5 : f.shield ? 0xffbb39 : 0xff4326;
      f.mesh.opacity = 0.46 * (1 - t) ** 1.4;
    }
  }
  dispose() {
    this.update(1);
    for (const g of this.masks.values()) g.dispose();
    this.masks.clear();
  }
}

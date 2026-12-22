import { Vec3, mat4Point } from "./math.ts";
import { type PointLight3D, type RenderFrame3D, SpotLight3D } from "./scene.ts";
import { lightBounds } from "./shadow-atlas.ts";

/** Each 16 × 9 × 8 cluster stores the 24 most important overlapping lights.
 * One RGBA32F atlas holds 128 two-texel records and the one-based indices. */
export class LightClusters {
  readonly data = new Float32Array(96 * 76 * 4);
  readonly bounds = new Float32Array(4);
  count = 0;
  overflow = 0;

  /** `slots` is given when the shader reads cones and shadows: a light's first shadow tile, if any. */
  build({ camera, lights }: RenderFrame3D, width: number, height: number, slots?: ReadonlyMap<PointLight3D, number>) {
    // Orthographic cameras may start at 0, which has no logarithm: slice from a small distance instead.
    const near = Math.max(camera.near, camera.far * 1e-6),
      span = Math.log2(camera.far / near);
    this.bounds.set([16 / width, 9 / height, 1 / near, 8 / span]);
    this.data.fill(0);
    this.count = this.overflow = 0;
    const slice = (z: number) => Math.min(7, Math.floor((8 * Math.log2(Math.max(1, z / near))) / span));
    const v = new Vec3(),
      p = camera.projectionMatrix;
    const visible = [];
    for (const l of lights) {
      const r = lightBounds(l, v);
      mat4Point(camera.viewMatrix, v, v);
      const z = -v.z;
      if (z + r < near || z - r > camera.far || !(r > 0 && l.intensity > 0)) continue;
      const ortho = camera.projection === "orthographic";
      // Project a conservative eye-space bounding box, including spheres crossing the camera plane.
      const lo = ortho ? 1 : Math.max(near, z - r),
        hi = ortho ? 1 : z + r;
      const min = (x: number, k: number, n: number) => Math.floor(n * 0.5 * (1 + (k * (x - r)) / (x < r ? lo : hi)));
      const max = (x: number, k: number, n: number) => Math.floor(n * 0.5 * (1 + (k * (x + r)) / (x > -r ? lo : hi)));
      const x0 = Math.max(0, min(v.x, p[0], 16)),
        x1 = Math.min(15, max(v.x, p[0], 16));
      const y0 = Math.max(0, min(v.y, p[5], 9)),
        y1 = Math.min(8, max(v.y, p[5], 9));
      if (x0 > x1 || y0 > y1) continue;
      visible.push({
        l,
        x0,
        x1,
        y0,
        y1,
        z0: slice(z - r),
        z1: slice(z + r),
        score: l.intensity / (1 + Math.max(0, v.length - r) ** 2),
      });
    }
    visible.sort((a, b) => b.score - a.score);
    this.count = Math.min(128, visible.length);
    for (let i = 0; i < this.count; i++) {
      const { l, x0, x1, y0, y1, z0, z1 } = visible[i],
        m = l.worldMatrix;
      this.data.set(
        [
          m[12],
          m[13],
          m[14],
          l.range,
          (((l.color >> 16) & 255) / 255) * l.intensity,
          (((l.color >> 8) & 255) / 255) * l.intensity,
          ((l.color & 255) / 255) * l.intensity,
          0,
        ],
        (i >> 5) * 384 + (i % 32) * 8,
      );
      if (slots) {
        // The cone goes in the spare third of the record rows. A point light's always passes.
        this.data.set(l instanceof SpotLight3D ? l.cone() : [0, 0, 0, 1], (i >> 5) * 384 + 256 + (i % 32) * 4);
        this.data[(i >> 5) * 384 + (i % 32) * 8 + 7] = (slots.get(l) ?? -1) + 1;
      }
      for (let z = z0; z <= z1; z++)
        for (let y = y0; y <= y1; y++)
          for (let x = x0; x <= x1; x++) {
            const start = 1536 + ((z * 9 + y) * 16 + x) * 24;
            let j = start;
            while (j < start + 24 && this.data[j]) j++;
            if (j < start + 24) this.data[j] = i + 1;
            else this.overflow++;
          }
    }
  }
}

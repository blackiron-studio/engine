import { Vec3 } from "./math.ts";
import { Texture3D } from "./texture.ts";
import { type RenderFrame3D, SpotLight3D } from "./scene.ts";

export interface DiffusePatch3D {
  position: Vec3;
  normal: Vec3;
  area: number;
  albedo: number;
  /** Linear emitted radiance. */
  emission?: Vec3;
}
type Blocked = (from: Vec3, to: Vec3) => boolean;
const channel = (color: number, c: number) => (((color >> (16 - c * 8)) & 255) / 255) ** 2.2;

/** Low frequency, world-space radiosity for rooms and small outdoor cells.
 * Static surface transfer is cached. Refresh the texture after moving lights or changing emission. */
export class Radiosity3D {
  readonly map: Texture3D;
  gain = 1;
  private readonly factors: Float32Array;
  private readonly direct: Float32Array;
  private readonly total: Float32Array;
  private readonly other: Float32Array;
  constructor(
    readonly patches: readonly DiffusePatch3D[],
    readonly extent: number,
    readonly size = 32,
    private blocked?: Blocked,
  ) {
    const n = patches.length;
    if (
      !Number.isFinite(extent) ||
      extent <= 0 ||
      !n ||
      n > 256 ||
      !Number.isInteger(size) ||
      size < 2 ||
      size > 128 ||
      patches.some(
        (p) => !(p.area > 0 && p.normal.length > 1e-6 && Number.isFinite(p.position.length + p.normal.length + p.area)),
      )
    )
      throw RangeError("Invalid radiosity field");
    this.factors = new Float32Array((size * size + n) * n);
    this.total = new Float32Array(n * 3);
    this.direct = this.total.slice();
    this.other = this.total.slice();
    this.map = new Texture3D(size, size, new Uint8Array(size * size * 4), "linear", "clamp");
    this.rebuild();
  }
  rebuild() {
    const n = this.patches.length,
      dir = new Vec3(),
      point = new Vec3(),
      normals = this.patches.map((p) => p.normal.clone().normalize());
    this.factors.fill(0);
    for (let i = 0; i < n + this.size * this.size; i++) {
      const j = i - n;
      const at =
        i < n
          ? this.patches[i].position
          : point.set(
              ((((j % this.size) + 0.5) * 2) / this.size - 1) * this.extent,
              0,
              (((Math.floor(j / this.size) + 0.5) * 2) / this.size - 1) * this.extent,
            );
      let sum = 0;
      for (let k = 0; k < n; k++) {
        const p = this.patches[k];
        dir.copy(p.position).sub(at);
        const d = dir.length;
        if (d < 1e-5) continue;
        dir.multiplyScalar(1 / d);
        const f =
          (Math.max(0, -dir.dot(normals[k])) * (i < n ? Math.max(0, dir.dot(normals[i])) : 1) * p.area) /
          (Math.PI * d * d + p.area);
        if (f > 0 && !this.blocked?.(at, p.position)) {
          this.factors[i * n + k] = f;
          sum += f;
        }
      }
      if (sum > 1) for (let k = 0; k < n; k++) this.factors[i * n + k] /= sum;
    }
  }
  update(frame: Pick<RenderFrame3D, "environment" | "lights">, bounces = 2) {
    if (!Number.isInteger(bounces) || bounces < 1 || bounces > 8) throw RangeError("Invalid bounce count");
    const e = frame.environment,
      n = this.patches.length,
      dir = new Vec3(),
      sun = e.sunDirection.clone().normalize();
    this.direct.fill(0);
    this.patches.forEach((p, i) => {
      const normal = p.normal.clone().normalize();
      const gather = (v: Vec3, color: number, intensity: number) => {
        const d = v.length,
          cos = normal.dot(v) / Math.max(d, 1e-6);
        if (cos <= 0 || intensity <= 0 || this.blocked?.(p.position, v.add(p.position))) return;
        for (let c = 0; c < 3; c++)
          this.direct[i * 3 + c] += (intensity * cos * channel(color, c) * channel(p.albedo, c)) / Math.PI;
      };
      gather(dir.copy(sun).multiplyScalar(this.extent * 4), e.sunColor, e.sunIntensity);
      for (const light of frame.lights) {
        light.getWorldPosition(dir).sub(p.position);
        const d = dir.length;
        let cone = 1;
        if (light instanceof SpotLight3D && d > 0) {
          const [x, y, z, w] = light.cone();
          cone = Math.max(0, Math.min(1, -(dir.x * x + dir.y * y + dir.z * z) / d + w)) ** 2;
        }
        if (d < light.range)
          gather(dir, light.color, (light.intensity * cone * (1 - (d / light.range) ** 4) ** 2) / (1 + d * d));
      }
      const v = p.emission;
      if (v) {
        this.direct[3 * i] += v.x;
        this.direct[3 * i + 1] += v.y;
        this.direct[3 * i + 2] += v.z;
      }
    });
    const albedo = this.patches.flatMap((p) => [0, 1, 2].map((c) => channel(p.albedo, c)));
    let read = this.total,
      write = this.other;
    read.set(this.direct);
    for (let pass = 1; pass < bounces; pass++) {
      write.set(this.direct);
      for (let i = 0; i < n; i++)
        for (let k = 0; k < n; k++) {
          const f = this.factors[i * n + k];
          if (!f) continue;
          for (let c = 0; c < 3; c++) write[3 * i + c] += read[3 * k + c] * f * albedo[3 * i + c];
        }
      [read, write] = [write, read];
    }
    // Normalised transfer cannot exceed the brightest patch. Keep the 8-bit
    // texture filterable on portable renderers and reconstruct its linear range.
    this.gain = 1;
    for (const v of read) this.gain = Math.max(this.gain, v);
    const multiplier = 255 / this.gain;
    const data = this.map.data;
    for (let j = 0; j < this.size * this.size; j++) {
      let r = 0,
        g = 0,
        b = 0;
      for (let k = 0; k < n; k++) {
        const f = this.factors[(n + j) * n + k];
        r += f * read[k * 3];
        g += f * read[k * 3 + 1];
        b += f * read[k * 3 + 2];
      }
      data[j * 4] = Math.min(255, Math.max(0, Math.round(r * multiplier)));
      data[j * 4 + 1] = Math.min(255, Math.max(0, Math.round(g * multiplier)));
      data[j * 4 + 2] = Math.min(255, Math.max(0, Math.round(b * multiplier)));
      data[j * 4 + 3] = 255;
    }
    this.map.update(data);
    return this;
  }
  dispose() {
    this.map.dispose();
  }
}

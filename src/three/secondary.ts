import { Vec3 } from "./math.ts";
import { Geometry3D } from "./geometry.ts";
import { Mesh3D } from "./scene.ts";
import { Material3D } from "./material.ts";
import { computeNormals } from "./procedural.ts";
import type { Camera3D } from "./camera.ts";
import { decalTexture } from "./surfaces.ts";
import { Rng } from "../core/rng.ts";

export interface ClothSphere3D {
  center: Readonly<Vec3>;
  radius: number;
}
/** A pinned top edge, structural, diagonal and bend constraints. All inputs in cloth local space. */
export class Cloth3D extends Mesh3D {
  private points: Vec3[] = [];
  private old: Vec3[] = [];
  private links: [number, number, number, number][] = [];
  private remainder = 0;
  private stride: number;
  constructor(width: number, length: number, material: Material3D, columns = 7, rows = 12) {
    if (
      !(
        width > 0 &&
        length > 0 &&
        Number.isFinite(width + length) &&
        Number.isInteger(columns) &&
        Number.isInteger(rows) &&
        columns >= 2 &&
        rows >= 2 &&
        columns <= 96 &&
        rows <= 96
      )
    )
      throw RangeError("Invalid cloth mesh");
    const p: number[] = [],
      uv: number[] = [],
      idx: number[] = [],
      stride = columns + 1;
    for (let j = 0; j <= rows; j++)
      for (let i = 0; i <= columns; i++) {
        const u = i / columns,
          v = j / rows,
          k = p.length / 3;
        p.push((u - 0.5) * width, 0, -v * length);
        uv.push(u, v);
        if (i && j) idx.push(k - stride - 1, k - stride, k, k - stride - 1, k, k - 1);
      }
    super(new Geometry3D(p, computeNormals(p, idx), idx, uv), material);
    this.frustumCulled = false;
    this.stride = stride;
    for (let i = 0; i < p.length; i += 3) this.points.push(new Vec3(p[i], p[i + 1], p[i + 2]));
    this.old = this.points.map((p) => p.clone());
    const join = (a: number, b: number, k = 1) => this.links.push([a, b, this.points[a].distanceTo(this.points[b]), k]);
    for (let j = 1; j <= rows; j++)
      for (let i = 0; i <= columns; i++) {
        const at = j * stride + i;
        join(at, at - stride);
        if (i > 0) {
          join(at, at - 1);
          join(at, at - stride - 1, 0.67);
        }
        if (i < columns) join(at, at - stride + 1, 0.67);
        if (i > 1) join(at, at - 2, 0.25);
        if (j > 1) join(at, at - 2 * stride, 0.25);
      }
  }
  simulate(dt: number, force: Readonly<Vec3>, spheres: readonly ClothSphere3D[] = []) {
    if (
      !Number.isFinite(dt) ||
      dt < 0 ||
      !Number.isFinite(force.length) ||
      spheres.some((s) => !(s.radius > 0 && Number.isFinite(s.radius + s.center.length)))
    )
      throw RangeError("Invalid cloth step");
    const h = 1 / 120;
    this.remainder += Math.min(0.1, dt);
    if (this.remainder < h) return;
    while (this.remainder >= h) {
      this.remainder -= h;
      for (let i = this.stride; i < this.points.length; i++) {
        const p = this.points[i],
          q = this.old[i],
          x = p.x,
          y = p.y,
          z = p.z;
        p.set(
          x + (x - q.x) * 0.982 + force.x * h * h,
          y + (y - q.y) * 0.982 + force.y * h * h,
          z + (z - q.z) * 0.982 + force.z * h * h,
        );
        q.set(x, y, z);
      }
      for (let pass = 0; pass < 5; pass++) {
        for (const [a, b, rest, stiffness] of this.links) {
          const p = this.points[a],
            q = this.points[b],
            k = (1 - rest / Math.max(1e-8, p.distanceTo(q))) * stiffness * (b < this.stride ? 1 : 0.5);
          const x = (p.x - q.x) * k,
            y = (p.y - q.y) * k,
            z = (p.z - q.z) * k;
          p.set(p.x - x, p.y - y, p.z - z);
          if (b >= this.stride) q.set(q.x + x, q.y + y, q.z + z);
        }
        for (const { center: c, radius: r } of spheres)
          for (let i = this.stride; i < this.points.length; i++) {
            const p = this.points[i],
              d = p.distanceTo(c);
            if (d < r) {
              if (d < 1e-8) p.set(c.x, c.y, c.z - r);
              else
                p.sub(c)
                  .multiplyScalar(r / d)
                  .add(c);
            }
          }
      }
    }
    const g = this.geometry;
    for (let i = 0; i < this.points.length; i++) {
      const v = this.points[i];
      g.positions[i * 3] = v.x;
      g.positions[i * 3 + 1] = v.y;
      g.positions[i * 3 + 2] = v.z;
    }
    g.normals.set(computeNormals(g.positions, g.indices));
    g.touch(false);
  }
  dispose() {
    this.geometry.dispose();
  }
}

interface Sprite {
  p: Vec3;
  v: Vec3;
  life: number;
  duration: number;
  size: number;
}
/** One bounded dynamic billboard batch. Attach to the untransformed world root.
 * The view basis is rebuilt per draw, so camera motion still works while the clock is paused. */
export class SpriteEmitter3D extends Mesh3D {
  private pool: Sprite[] = [];
  private rng: Rng;
  readonly acceleration = new Vec3(0, -2, 0);
  stretch = 0;
  drag = 0.4;
  constructor(
    private camera: Camera3D,
    capacity = 120,
    color = 0xffcf6a,
    seed: number | string = "glints",
    shape: "spark" | "mist" | "ring" = "spark",
  ) {
    if (!Number.isInteger(capacity) || capacity <= 0 || capacity > 4096) throw RangeError("Invalid emitter capacity");
    const p = new Float32Array(12 * capacity),
      uv: number[] = [],
      indices: number[] = [];
    for (let i = 0; i < capacity; i++) {
      const b = i * 4;
      indices.push(b, b + 1, b + 2, b, b + 2, b + 3);
      uv.push(0, 0, 1, 0, 1, 1, 0, 1);
    }
    const texture = decalTexture(64, (x, y) => {
      const r = Math.hypot(x, y);
      const alpha =
        shape === "ring"
          ? Math.exp(-((r - 0.78) ** 2) * 180)
          : shape === "mist"
            ? Math.max(0, 1 - r * r) ** 3 * 0.29
            : Math.exp(-r * r * 22) + 0.27 * Math.max(0, 1 - r) ** 2;
      return [0xffffff, alpha];
    });
    super(
      new Geometry3D(p, p, indices, uv),
      new Material3D({
        color,
        map: texture,
        alphaMode: "BLEND",
        unlit: true,
        doubleSided: true,
        emissive: color,
        emissiveIntensity: shape === "spark" ? 1.5 : 0,
      }),
    );
    this.castShadow = this.receiveShadow = this.frustumCulled = this.visible = false;
    this.rng = new Rng(seed);
    for (let i = 0; i < capacity; i++) this.pool.push({ p: new Vec3(), v: new Vec3(), life: 0, duration: 1, size: 0 });
  }
  get activeCount() {
    let n = 0;
    for (const p of this.pool) if (p.life > 0) n++;
    return n;
  }
  emit(origin: Readonly<Vec3>, velocity: Readonly<Vec3>, count: number, spread: number, life: number, size: number) {
    if (
      !(
        Number.isInteger(count) &&
        count >= 0 &&
        spread >= 0 &&
        life > 0 &&
        size > 0 &&
        Number.isFinite(origin.length + velocity.length + life + spread + size)
      )
    )
      throw RangeError("Invalid emission");
    let added = 0;
    for (const s of this.pool) {
      if (added >= count) break;
      if (s.life > 0) continue;
      const rand = () => this.rng.range(-spread, spread);
      s.p.copy(origin);
      s.v.set(velocity.x + rand(), velocity.y + rand(), velocity.z + rand());
      s.duration = s.life = life * this.rng.range(0.72, 1.15);
      s.size = size * this.rng.range(0.68, 1.25);
      this.visible = true;
      added++;
    }
    return added;
  }
  override update(dt: number) {
    if (!this.visible || dt <= 0 || !Number.isFinite(dt)) return;
    const drag = Math.exp(-this.drag * dt);
    let count = 0;
    for (const s of this.pool) {
      if (s.life <= 0 || (s.life -= dt) <= 0) continue;
      count++;
      for (const axis of ["x", "y", "z"] as const) {
        s.p[axis] += (s.v[axis] + 0.5 * dt * this.acceleration[axis]) * dt;
        s.v[axis] = (s.v[axis] + this.acceleration[axis] * dt) * drag;
      }
    }
    this.visible = count > 0;
  }
  override prepareRender3D() {
    if (!this.visible) return;
    const g = this.geometry,
      p = g.positions,
      m = this.camera.updateWorldMatrix();
    let i = 0;
    for (const s of this.pool) {
      if (s.life <= 0) continue;
      const age = 1 - s.life / s.duration,
        r = s.size * Math.min(1, 0.15 + age * 7, (1 - age) * 3);
      const x = s.v.x * m[0] + s.v.y * m[1] + s.v.z * m[2],
        y = s.v.x * m[4] + s.v.y * m[5] + s.v.z * m[6];
      const speed = Math.hypot(x, y),
        c = speed > 1e-5 ? x / speed : 1,
        d = speed > 1e-5 ? y / speed : 0;
      for (let j = 0; j < 4; j++) {
        const a = (j === 0 || j === 3 ? -1 : 1) * r * (1 + this.stretch * speed),
          b = (j < 2 ? -1 : 1) * r;
        const u = c * a - d * b,
          v = d * a + c * b;
        p[i++] = s.p.x + m[0] * u + m[4] * v;
        p[i++] = s.p.y + m[1] * u + m[5] * v;
        p[i++] = s.p.z + m[2] * u + m[6] * v;
      }
    }
    p.fill(0, i);
    g.touch(false);
  }
  dispose() {
    this.visible = false;
    this.geometry.dispose();
    this.material.map?.dispose();
  }
}

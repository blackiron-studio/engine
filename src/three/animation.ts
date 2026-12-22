import { Node3D } from "./node.ts";
import { Geometry3D } from "./geometry.ts";
import { Mesh3D } from "./scene.ts";
import { mat4Identity, mat4Invert, mat4Multiply, mat4Point, Vec3, type Mat4 } from "./math.ts";

export type Quaternion = [number, number, number, number];
export function normalizeQuaternion(q: ArrayLike<number>): Quaternion {
  const n = Math.hypot(q[0], q[1], q[2], q[3]);
  if (!Number.isFinite(n) || n < 1e-12) throw new RangeError("Invalid quaternion");
  return [q[0] / n, q[1] / n, q[2] / n, q[3] / n];
}
export function slerp(a: ArrayLike<number>, b: ArrayLike<number>, t: number): Quaternion {
  let dot = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3];
  const sign = dot < 0 ? -1 : 1;
  dot = Math.min(1, Math.abs(dot));
  const theta = Math.acos(dot),
    sin = Math.sin(theta);
  const x = sin < 1e-6 ? 1 - t : Math.sin((1 - t) * theta) / sin;
  const y = (sin < 1e-6 ? t : Math.sin(t * theta) / sin) * sign;
  return normalizeQuaternion([a[0] * x + b[0] * y, a[1] * x + b[1] * y, a[2] * x + b[2] * y, a[3] * x + b[3] * y]);
}
/** glTF-compatible transform node. Euler nodes elsewhere retain their existing behavior. */
export class Transform3D extends Node3D {
  morphWeights: number[] = [];
  morphNames: string[] = [];
  /** Resolve named glTF blend shapes without relying on exporter ordering. */
  setMorph(name: string, value: number): void {
    const index = this.morphNames.indexOf(name);
    if (index < 0 || !Number.isFinite(value)) throw RangeError("Invalid morph " + name);
    this.morphWeights[index] = value;
  }
  quaternion: Quaternion = [0, 0, 0, 1];
  matrix: Mat4 | null = null;
  protected override composeLocal(): void {
    if (this.matrix) {
      this.localMatrix.set(this.matrix);
      return;
    }
    const [x, y, z, w] = normalizeQuaternion(this.quaternion),
      m = this.localMatrix,
      s = this.scale;
    m.set([
      (1 - 2 * (y * y + z * z)) * s.x,
      2 * (x * y + z * w) * s.x,
      2 * (x * z - y * w) * s.x,
      0,
      2 * (x * y - z * w) * s.y,
      (1 - 2 * (x * x + z * z)) * s.y,
      2 * (y * z + x * w) * s.y,
      0,
      2 * (x * z + y * w) * s.z,
      2 * (y * z - x * w) * s.z,
      (1 - 2 * (x * x + y * y)) * s.z,
      0,
      this.x,
      this.y,
      this.z,
      1,
    ]);
  }
}
export interface AnimationChannel3D {
  target: Transform3D;
  path: "translation" | "rotation" | "scale" | "weights";
  times: Float32Array;
  values: Float32Array;
  interpolation: "LINEAR" | "STEP" | "CUBICSPLINE";
}
export class AnimationClip3D {
  readonly duration: number;
  constructor(
    readonly name: string,
    readonly channels: AnimationChannel3D[],
  ) {
    let duration = 0;
    for (const c of channels) {
      const size = c.path === "weights" ? c.target.morphWeights.length : c.path === "rotation" ? 4 : 3;
      if (
        !size ||
        !c.times.length ||
        c.values.length !== c.times.length * size * (c.interpolation === "CUBICSPLINE" ? 3 : 1)
      )
        throw new Error("Invalid animation channel length");
      for (let i = 0; i < c.times.length; i++)
        if (!Number.isFinite(c.times[i]) || c.times[i] < 0 || (i > 0 && c.times[i] <= c.times[i - 1]))
          throw new Error("Animation times must increase");
      if (c.values.some((v) => !Number.isFinite(v))) throw new Error("Invalid animation values");
      duration = Math.max(duration, c.times[c.times.length - 1]);
    }
    this.duration = duration;
  }
  sample(time: number): void {
    if (!Number.isFinite(time)) throw new RangeError("Invalid animation time");
    for (const c of this.channels) {
      let lo = 0,
        hi = c.times.length - 1;
      while (lo < hi) {
        const mid = Math.ceil((lo + hi) / 2);
        if (c.times[mid] <= time) lo = mid;
        else hi = mid - 1;
      }
      const a = lo,
        b = Math.min(a + 1, c.times.length - 1),
        span = c.times[b] - c.times[a];
      const t = span > 0 ? Math.max(0, Math.min(1, (time - c.times[a]) / span)) : 0,
        size = c.path === "weights" ? c.target.morphWeights.length : c.path === "rotation" ? 4 : 3;
      const stride = size * (c.interpolation === "CUBICSPLINE" ? 3 : 1),
        offset = c.interpolation === "CUBICSPLINE" ? size : 0;
      const av = c.values.subarray(a * stride + offset, a * stride + offset + size),
        bv = c.values.subarray(b * stride + offset, b * stride + offset + size);
      let v: number[];
      if (c.interpolation === "STEP" || a === b) v = Array.from(av);
      else if (c.interpolation === "CUBICSPLINE") {
        const t2 = t * t,
          t3 = t2 * t;
        v = Array.from(
          { length: size },
          (_, i) =>
            (2 * t3 - 3 * t2 + 1) * av[i] +
            (t3 - 2 * t2 + t) * span * c.values[a * stride + 2 * size + i] +
            (-2 * t3 + 3 * t2) * bv[i] +
            (t3 - t2) * span * c.values[b * stride + i],
        );
      } else if (c.path === "rotation") v = slerp(av, bv, t);
      else v = Array.from(av, (n, i) => n + (bv[i] - n) * t);
      c.target.matrix = null;
      if (c.path === "weights") c.target.morphWeights = v;
      else if (c.path === "rotation") c.target.quaternion = normalizeQuaternion(v);
      else (c.path === "translation" ? c.target.position : c.target.scale).set(v[0], v[1], v[2]);
    }
  }
}
export class AnimationPlayer3D extends Node3D {
  time = 0;
  speed = 1;
  loop = true;
  playing = false;
  clip: AnimationClip3D | null = null;
  onFinished: (() => void) | null = null;
  private fade?: { elapsed: number; duration: number; blend: (t: number) => void };
  /** The clip has ended but its crossfade has not (a held pose, or a clip shorter than the fade). */
  private settling = false;
  /** Capture the current pose, including any interrupted blend. */
  transition(clip: AnimationClip3D, duration = 0.22, loop = true) {
    if (!Number.isFinite(duration) || duration < 0) throw RangeError("Invalid transition duration");
    const poses = Array.from(new Set(clip.channels.map((c) => c.target)), (node) => ({
      node,
      position: node.position.clone(),
      scale: node.scale.clone(),
      rotation: [...node.quaternion],
      weights: [...node.morphWeights],
    }));
    this.play(clip, loop);
    if (!duration) return;
    const blend = (t: number) => {
      for (const p of poses) {
        const n = p.node;
        n.position.lerp(p.position, 1 - t);
        n.scale.lerp(p.scale, 1 - t);
        n.quaternion = slerp(p.rotation, n.quaternion, t);
        for (let i = 0; i < p.weights.length; i++)
          n.morphWeights[i] = p.weights[i] + (n.morphWeights[i] - p.weights[i]) * t;
      }
    };
    this.fade = { elapsed: 0, duration, blend };
    blend(0);
  }
  play(clip: AnimationClip3D, loop = true): void {
    this.fade = undefined;
    this.settling = false;
    this.clip = clip;
    this.time = 0;
    this.loop = loop;
    this.playing = true;
    clip.sample(0);
  }
  override update(dt: number): void {
    const c = this.clip;
    if (!c || !(this.playing || this.settling)) return;
    if (!Number.isFinite(dt) || dt < 0 || !Number.isFinite(this.speed) || this.speed < 0)
      throw new RangeError("Invalid animation step");
    const ended = !this.playing;
    this.time += dt * this.speed;
    if (this.loop && c.duration > 0) this.time %= c.duration;
    else if (this.time >= c.duration) {
      this.time = c.duration;
      this.playing = false;
    }
    c.sample(this.time);
    if (this.fade) {
      const f = this.fade;
      f.elapsed += dt;
      if (f.elapsed >= f.duration) this.fade = undefined;
      else f.blend(f.elapsed / f.duration);
    }
    this.settling = !this.playing && !!this.fade;
    if (!this.playing && !ended) this.onFinished?.();
  }
}
const identity = mat4Identity();
/** Four influences per vertex. WebGL2 consumes changed palette rows, CPU hosts receive deformed vertices. */
export class Skin3D {
  private readonly inverse = mat4Identity();
  private readonly combined = mat4Identity();
  private readonly scratch = Array.from({length: 4}, () => new Float64Array(8));
  private readonly basePositions: Float32Array;
  private readonly baseNormals: Float32Array;
  private readonly matrices: Mat4[];
  /** Index of each joint's parent when it comes earlier in the list, else -1. */
  private readonly parents: number[];
  private readonly normals: Mat4[];
  constructor(
    readonly mesh: Mesh3D,
    readonly joints: Node3D[],
    readonly inverseBind: Mat4[],
    readonly indices: Float32Array,
    readonly weights: Float32Array,
  ) {
    const g = mesh.geometry,
      count = g.positions.length / 3;
    if (indices.length !== count * 4 || weights.length !== count * 4 || joints.length !== inverseBind.length)
      throw new Error("Invalid skin dimensions");
    for (let i = 0; i < indices.length; i++)
      if (
        !Number.isInteger(indices[i]) ||
        indices[i] < 0 ||
        indices[i] >= joints.length ||
        !Number.isFinite(weights[i]) ||
        weights[i] < 0
      )
        throw new Error("Invalid joint weights");
    for (let i = 0; i < count; i++)
      if (weights.subarray(i * 4, i * 4 + 4).reduce((a, b) => a + b, 0) <= 0) throw new Error("Zero skin weights");
    this.basePositions = g.positions.slice();
    this.baseNormals = g.normals.slice();
    mesh.geometry = new Geometry3D(g.positions, g.normals, g.indices, g.uvs);
    mesh.geometry.uv1 = g.uv1;
    mesh.geometry.skin = { indices, weights, palette: new Float32Array(joints.length * 32), enabled: false, revision: 0 };
    mesh.frustumCulled = false;
    this.matrices = joints.map(() => mat4Identity());
    const at = new Map<unknown, number>();
    this.parents = joints.map((joint, i) => {
      const parent = at.get(joint.parent) ?? -1;
      at.set(joint, i);
      return parent;
    });
    this.normals = joints.map(() => mat4Identity());
  }
  setBindPose(g: Geometry3D) {
    this.basePositions.set(g.positions);
    this.baseNormals.set(g.normals);
    this.mesh.geometry.skin!.enabled = false;
  }
  update(gpu = false): void {
    const inv = this.inverse;
    // Scaled to nothing (a pop-in tween, say): there is nothing to draw or deform this frame.
    if (!mat4Invert(inv, this.mesh.updateWorldMatrix(), this.scratch)) return;
    const skin = this.mesh.geometry.skin!;
    const useGPU = gpu && this.joints.length <= 2048;
    let first = this.joints.length, end = 0;
    for (let i = 0; i < this.joints.length; i++) {
      const m = this.matrices[i];
      const joint = this.joints[i],
        parent = this.joints[this.parents[i]];
      const world = joint.updateWorldMatrix(parent && joint.parent === parent ? parent.worldMatrix : undefined);
      mat4Multiply(this.combined, world, this.inverseBind[i]);
      mat4Multiply(m, inv, this.combined);
      const offset = i * 32;
      if (useGPU && skin.enabled) {
        let c = 0;
        while (c < 16 && skin.palette[offset+c] === m[c]) c++;
        if (c === 16) continue;
      }
      // A joint scaled to zero hides its vertices, whose normals then no longer matter.
      if (!mat4Invert(this.normals[i], m, this.scratch)) this.normals[i].set(identity);
      if (useGPU) {
        first = Math.min(first, i);
        end = i+1;
      }
    }
    if (useGPU) {
      if (!skin.enabled) {
        this.mesh.geometry.positions.set(this.basePositions);
        this.mesh.geometry.normals.set(this.baseNormals);
        this.mesh.geometry.touch(false);
      }
      skin.enabled = true;
      if (end > first) {
        for (let j = first; j < end; j++) {
          skin.palette.set(this.matrices[j], 32 * j);
          skin.palette.set(this.normals[j], 32 * j + 16);
        }
        skin.firstRow = first;
        skin.endRow = end;
        skin.revision++;
      }
      return;
    }
    skin.enabled = false;
    const p = new Vec3(),
      v = new Vec3(),
      g = this.mesh.geometry;
    for (let i = 0; i < g.positions.length / 3; i++) {
      let x = 0,
        y = 0,
        z = 0,
        nx = 0,
        ny = 0,
        nz = 0,
        sum = 0;
      p.set(this.basePositions[i * 3], this.basePositions[i * 3 + 1], this.basePositions[i * 3 + 2]);
      const ax = this.baseNormals[i * 3],
        ay = this.baseNormals[i * 3 + 1],
        az = this.baseNormals[i * 3 + 2];
      for (let j = 0; j < 4; j++) {
        const weight = this.weights[i * 4 + j];
        if (!weight) continue;
        sum += weight;
        const bone = this.indices[i * 4 + j],
          m = this.matrices[bone],
          n = this.normals[bone];
        mat4Point(m, p, v);
        x += weight * v.x;
        y += weight * v.y;
        z += weight * v.z;
        nx += weight * (n[0] * ax + n[1] * ay + n[2] * az);
        ny += weight * (n[4] * ax + n[5] * ay + n[6] * az);
        nz += weight * (n[8] * ax + n[9] * ay + n[10] * az);
      }
      g.positions[i * 3] = x / sum;
      g.positions[i * 3 + 1] = y / sum;
      g.positions[i * 3 + 2] = z / sum;
      const length = Math.hypot(nx, ny, nz) || 1;
      g.normals[i * 3] = nx / length;
      g.normals[i * 3 + 1] = ny / length;
      g.normals[i * 3 + 2] = nz / length;
    }
    g.touch(false); // Skinning only changes positions and normals.
  }
  dispose(): void {
    this.mesh.geometry.dispose();
  }
}

/** Analytic two-link IK. Input positions and returned joint/end are in the same space. */
export function twoBoneIK(root: Vec3, target: Vec3, pole: Vec3, upper: number, lower: number) {
  if (!(upper > 0 && lower > 0 && Number.isFinite(upper + lower))) throw RangeError("Invalid bone lengths");
  const dir = target.clone().sub(root),
    len = dir.length;
  if (len < 1e-8) dir.set(1, 0, 0);
  else dir.normalize();
  const d = Math.min(upper + lower, Math.max(1e-8, Math.abs(upper - lower), len));
  const across = pole.clone().sub(root);
  across.sub(dir.clone().multiplyScalar(dir.dot(across)));
  if (across.length < 1e-8) across.set(0, Math.abs(dir.y) < 0.9 ? 1 : 0, Math.abs(dir.y) < 0.9 ? 0 : 1).cross(dir);
  const a = (upper * upper - lower * lower + d * d) / (2 * d);
  const joint = root
    .clone()
    .add(dir.clone().multiplyScalar(a))
    .add(across.normalize().multiplyScalar(Math.sqrt(Math.max(0, upper * upper - a * a))));
  return {
    joint,
    end: root.clone().add(dir.multiplyScalar(d)),
    reachable: len <= upper + lower && len >= Math.abs(upper - lower),
  };
}

/** Pinned cloth strip. Two rails joined by stretch, shear and bend constraints. */
export class Ribbon3D extends Mesh3D {
  private points: Vec3[] = [];
  private prev: Vec3[] = [];
  private links: [number, number, number][] = [];
  private accumulator = 0;
  constructor(width: number, length: number, material: Mesh3D["material"], segments = 10) {
    if (!(width > 0 && length > 0 && Number.isInteger(segments) && segments >= 2 && segments <= 128))
      throw RangeError("Invalid cloth strip");
    const p: number[] = [],
      n: number[] = [],
      uv: number[] = [],
      ids: number[] = [];
    for (let i = 0; i <= segments; i++) {
      const a = i * 2;
      for (let j = 0; j < 2; j++) {
        p.push((j - 0.5) * width, 0, (-length * i) / segments);
        n.push(0, 1, 0);
        uv.push(j, i / segments);
      }
      if (i) ids.push(a - 2, a - 1, a, a, a - 1, a + 1);
    }
    super(new Geometry3D(p, n, ids, uv), material);
    this.frustumCulled = false;
    for (let i = 0; i < p.length; i += 3) this.points.push(new Vec3(p[i], p[i + 1], p[i + 2]));
    this.prev = this.points.map((v) => v.clone());
    for (let i = 2; i < this.points.length; i++) {
      for (const j of [i - 2, i % 2 ? i - 1 : i + 1, i % 2 ? i - 3 : i - 1, i - 4]) {
        if (j >= 0 && j < i) this.links.push([i, j, this.points[i].distanceTo(this.points[j])]);
      }
    }
  }
  simulate(dt: number, force: Readonly<Vec3>) {
    const h = 1 / 120;
    this.accumulator += Math.max(0, Math.min(dt, 0.1));
    while (this.accumulator >= h) {
      this.accumulator -= h;
      for (let i = 2; i < this.points.length; i++) {
        const p = this.points[i],
          q = this.prev[i],
          x = p.x,
          y = p.y,
          z = p.z;
        p.set(
          x + (x - q.x) * 0.97 + force.x * h * h,
          y + (y - q.y) * 0.97 + force.y * h * h,
          z + (z - q.z) * 0.97 + force.z * h * h,
        );
        q.set(x, y, z);
      }
      for (let k = 0; k < 6; k++)
        for (const [a, b, length] of this.links) {
          const p = this.points[a],
            q = this.points[b],
            d = (1 - length / Math.max(1e-8, p.distanceTo(q))) * (b < 2 ? 1 : 0.5);
          const x = (p.x - q.x) * d,
            y = (p.y - q.y) * d,
            z = (p.z - q.z) * d;
          p.set(p.x - x, p.y - y, p.z - z);
          if (b >= 2) q.set(q.x + x, q.y + y, q.z + z);
        }
    }
    const g = this.geometry;
    for (let i = 0; i < this.points.length; i += 2) {
      const a = this.points[i],
        b = this.points[i + 1],
        normal = b
          .clone()
          .sub(a)
          .cross(i ? a.clone().sub(this.points[i - 2]) : this.points[2].clone().sub(a))
          .normalize();
      g.positions.set([a.x, a.y, a.z, b.x, b.y, b.z], 3 * i);
      g.normals.set([normal.x, normal.y, normal.z, normal.x, normal.y, normal.z], 3 * i);
    }
    g.touch(false);
  }
}

/** Named state changes share the animation player's crossfade and completion lifecycle. */
export class AnimationGraph3D {
  current = "";
  constructor(
    readonly player: AnimationPlayer3D,
    readonly states: Record<string, { clip: AnimationClip3D; loop?: boolean; next?: string }>,
  ) {}
  enter(name: string, fade = 0.18) {
    const state = this.states[name];
    if (!state) throw Error("Unknown animation state " + name);
    this.player.transition(state.clip, this.current ? fade : 0, state.loop ?? !state.next);
    this.current = name;
    this.player.onFinished = state.next ? () => this.enter(state.next!) : null;
  }
}

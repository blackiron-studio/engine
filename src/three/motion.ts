import { AnimationClip3D, Transform3D, slerp, twoBoneIK, type Quaternion } from "./animation.ts";
import { Vec3 } from "./math.ts";
import { Geometry3D } from "./geometry.ts";
import { Mesh3D } from "./scene.ts";
import type { Material3D } from "./material.ts";
import { computeNormals } from "./procedural.ts";

export interface MotionState3D {
  clip: AnimationClip3D;
  loop?: boolean;
  speed?: number;
  events?: readonly { at: number; name: string }[];
}
export interface MotionTransition3D<T> {
  from: string | "*";
  to: string;
  when: (context: T, elapsed: number, finished: boolean) => boolean;
  duration?: number;
}
type Property = "translation" | "scale" | "rotation" | "weights";
function read(n: Transform3D, p: Property) {
  if (p === "rotation") return [...n.quaternion];
  if (p === "weights") return n.morphWeights.slice();
  const v = p === "scale" ? n.scale : n.position;
  return [v.x, v.y, v.z];
}
function write(n: Transform3D, p: Property, v: number[]) {
  if (p === "rotation") n.quaternion = v.slice() as Quaternion;
  else if (p === "weights") n.morphWeights = v.slice();
  else (p === "scale" ? n.scale : n.position).set(v[0], v[1], v[2]);
}

/** A layer owns only the channels in its clips. Routes are evaluated in declaration order.
 * Outgoing and incoming clips both advance. Interruptions blend from the currently displayed pose. */
export class MotionMachine3D<T> {
  private tracks: { node: Transform3D; property: Property; rest: number[] }[] = [];
  private fade?: { duration: number; elapsed: number; previous?: string; time: number; pose: number[][] };
  private name: string;
  private clock = 0;
  private serial = 0;
  get current() {
    return this.name;
  }
  get elapsed() {
    return this.clock;
  }
  get blending() {
    return !!this.fade;
  }
  get finished() {
    const s = this.states[this.name];
    return s.loop === false && this.clock >= s.clip.duration;
  }
  onEvent?: (marker: string, state: string) => void;
  constructor(
    private states: Record<string, MotionState3D>,
    initial: string,
    private transitions: readonly MotionTransition3D<T>[] = [],
  ) {
    for (const state of Object.values(states)) {
      if (!Number.isFinite(state.speed ?? 1) || (state.speed ?? 1) < 0) throw RangeError("Invalid clip speed");
      for (const e of state.events ?? [])
        if (!Number.isFinite(e.at) || e.at < 0 || e.at > state.clip.duration) throw RangeError("Invalid marker");
      for (const c of state.clip.channels)
        if (!this.tracks.some((t) => t.node === c.target && t.property === c.path))
          this.tracks.push({ node: c.target, property: c.path, rest: read(c.target, c.path) });
    }
    for (const edge of transitions) {
      if (edge.from !== "*") this.validate(edge.from);
      this.validate(edge.to, edge.duration);
    }
    this.validate(initial);
    this.name = initial;
    this.sample(initial, 0);
  }
  private validate(name: string, seconds = 0) {
    if (!Object.hasOwn(this.states, name) || !Number.isFinite(seconds) || seconds < 0)
      throw RangeError("Invalid motion state or transition " + name);
  }
  private capture() {
    return this.tracks.map((t) => read(t.node, t.property));
  }
  private sample(name: string, time: number) {
    for (const t of this.tracks) write(t.node, t.property, t.rest);
    const s = this.states[name],
      length = s.clip.duration;
    s.clip.sample(s.loop !== false && length ? time % length : Math.min(length, time));
  }
  enter(name: string, seconds = 0.18) {
    this.validate(name, seconds);
    this.fade = seconds
      ? {
          duration: seconds,
          elapsed: 0,
          previous: this.fade ? undefined : this.name,
          time: this.clock,
          pose: this.capture(),
        }
      : undefined;
    this.name = name;
    this.clock = 0;
    this.serial++;
    if (!this.fade) this.sample(name, 0);
  }
  advance(dt: number, context: T) {
    if (!Number.isFinite(dt) || dt < 0) throw RangeError("Invalid motion delta");
    const edge = this.transitions.find(
      (e) =>
        (e.from === "*" || e.from === this.name) && e.to !== this.name && e.when(context, this.clock, this.finished),
    );
    if (edge) this.enter(edge.to, edge.duration);
    const state = this.states[this.name],
      before = this.clock,
      length = state.clip.duration;
    this.clock += dt * (state.speed ?? 1);
    if (state.loop === false) this.clock = Math.min(length, this.clock);
    const f = this.fade;
    if (f) {
      f.elapsed += dt;
      if (f.elapsed >= f.duration) this.fade = undefined;
      else if (f.previous !== undefined) {
        f.time += dt * (this.states[f.previous].speed ?? 1);
        this.sample(f.previous, f.time);
        f.pose = this.capture();
      }
    }
    this.sample(this.name, this.clock);
    if (this.fade) {
      const k = this.fade.elapsed / this.fade.duration,
        t = k * k * (3 - 2 * k);
      for (let i = 0; i < this.tracks.length; i++) {
        const { node, property } = this.tracks[i],
          a = this.fade.pose[i],
          b = read(node, property);
        write(node, property, property === "rotation" ? slerp(a, b, t) : a.map((v, j) => v + (b[j] - v) * t));
      }
    }
    // Fire markers only on the active clip. Bound catch-up after a long suspension.
    if (this.onEvent && state.events?.length && length > 0 && this.clock > before) {
      const last = state.loop === false ? 0 : Math.floor(this.clock / length),
        serial = this.serial;
      for (let lap = Math.max(Math.floor(before / length), last - 7); lap <= last; lap++) {
        for (const event of state.events) {
          const t = lap * length + event.at;
          if (t <= this.clock && (t > before || (t === 0 && before === 0))) this.onEvent(event.name, this.name);
          if (this.serial !== serial) return;
        }
      }
    }
  }
}

/** Rotate a vector to another using the shortest arc, including opposite directions. */
export function alignVectors(from: Readonly<Vec3>, to: Readonly<Vec3>): Quaternion {
  const a = new Vec3().copy(from),
    b = new Vec3().copy(to);
  if (!(a.length > 1e-8 && b.length > 1e-8 && Number.isFinite(a.length + b.length)))
    throw RangeError("Invalid orientation vectors");
  a.normalize();
  b.normalize();
  const w = 1 + a.dot(b);
  if (w < 1e-7) {
    const axis = a.cross(Math.abs(a.x) < 0.8 ? new Vec3(1, 0, 0) : new Vec3(0, 0, 1)).normalize();
    return [axis.x, axis.y, axis.z, 0];
  }
  const axis = a.cross(b),
    k = 1 / Math.hypot(axis.length, w);
  return [axis.x * k, axis.y * k, axis.z * k, w * k];
}

/** Two sibling bones expressed in the same rig space. Defaults to a downward bind pose. */
export class LimbIK3D {
  readonly upper = new Transform3D();
  readonly lower = new Transform3D();
  readonly tip = new Vec3();
  constructor(
    readonly lengthA: number,
    readonly lengthB: number,
    readonly axis = new Vec3(0, -1, 0),
  ) {
    if (!(lengthA > 0 && lengthB > 0 && Number.isFinite(lengthA + lengthB)))
      throw RangeError("Invalid limb dimensions");
  }
  solve(root: Vec3, target: Vec3, pole: Vec3) {
    if (![root, target, pole].every((p) => Number.isFinite(p.length))) throw RangeError("Non-finite IK input");
    const pose = twoBoneIK(root, target, pole, this.lengthA, this.lengthB);
    this.upper.position.copy(root);
    this.lower.position.copy(pose.joint);
    this.upper.quaternion = alignVectors(this.axis, pose.joint.clone().sub(root));
    this.lower.quaternion = alignVectors(this.axis, pose.end.clone().sub(pose.joint));
    this.tip.copy(pose.end);
    return pose.reachable;
  }
}

/** CPU blend shapes with signed position deltas and refreshed normals. Templates are immutable. */
export class MorphMesh3D extends Mesh3D {
  private last = new Map<string, number>();
  constructor(
    readonly base: Geometry3D,
    material: Material3D,
    readonly shapes: Readonly<Record<string, Float32Array>>,
  ) {
    super(new Geometry3D(base.positions, base.normals, base.indices, base.uvs), material);
    this.geometry.uv1 = base.uv1;
    this.frustumCulled = false;
    for (const delta of Object.values(shapes))
      if (delta.length !== base.positions.length || !delta.every(Number.isFinite))
        throw RangeError("Invalid morph delta");
  }
  apply(weights: Readonly<Record<string, number>>) {
    for (const [name, v] of Object.entries(weights))
      if (!Object.hasOwn(this.shapes, name) || !Number.isFinite(v)) throw RangeError("Invalid morph weight " + name);
    const names = Object.keys(this.shapes);
    if (names.every((key) => this.last.get(key) === (weights[key] ?? 0))) return;
    const g = this.geometry;
    g.positions.set(this.base.positions);
    for (const key of names) {
      const w = weights[key] ?? 0,
        delta = this.shapes[key];
      this.last.set(key, w);
      if (w) for (let i = 0; i < delta.length; i++) g.positions[i] += w * delta[i];
    }
    g.normals.set(computeNormals(g.positions, g.indices));
    g.touch(false);
  }
  dispose() {
    this.geometry.dispose();
  }
}

/** Exact critically damped spring for follow-through, with frame-independent decay. */
export class Spring3D {
  readonly value = new Vec3();
  readonly velocity = new Vec3();
  constructor(readonly frequency = 3) {
    if (!(frequency > 0 && Number.isFinite(frequency))) throw RangeError("Invalid spring frequency");
  }
  reset(at: Readonly<Vec3>) {
    this.value.copy(at);
    this.velocity.set(0, 0, 0);
  }
  step(target: Readonly<Vec3>, dt: number) {
    if (!Number.isFinite(dt) || dt < 0) throw RangeError("Invalid spring step");
    const w = this.frequency * Math.PI * 2,
      k = Math.exp(-w * dt);
    for (const i of ["x", "y", "z"] as const) {
      const d = this.value[i] - target[i],
        v = this.velocity[i] + w * d;
      this.value[i] = target[i] + (d + dt * v) * k;
      this.velocity[i] = (this.velocity[i] - dt * w * v) * k;
    }
    return this.value;
  }
}

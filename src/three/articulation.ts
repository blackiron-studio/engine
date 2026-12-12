import { Transform3D, normalizeQuaternion, slerp, type Quaternion } from "./animation.ts";
import { mat4Identity, mat4Invert, mat4Point, type Mat4, Vec3 } from "./math.ts";
import { Node3D } from "./node.ts";
import { PhysicsWorld3D, type PhysicsBackend3D, type Body3DOptions } from "./physics.ts";
import { NativeBody3D } from "./physics-native.ts";

type Body = ReturnType<PhysicsBackend3D["createBody"]>;
type Vector = Readonly<{ x: number; y: number; z: number }>;
type Pose = { position: Vec3; rotation: Quaternion };
export interface RigPart3D extends Omit<Body3DOptions, "type" | "position"> {
  id: string;
  node: Transform3D;
  /** Collider centre in bone coordinates. */
  center?: Vector;
  fixed?: boolean;
}
export type RigJoint3D = {
  a: string;
  b: string;
  anchorA: Vector;
  anchorB: Vector;
  contacts?: boolean;
} & ({ kind: "ball" | "fixed" } | { kind: "hinge"; axis: Vector; limits?: readonly [number, number] });

function vector(v: Vector) {
  if (![v.x, v.y, v.z].every(Number.isFinite)) throw RangeError("Invalid joint vector");
  return new Vec3(v.x, v.y, v.z);
}
function product([x, y, z, w]: Quaternion, [i, j, k, r]: Quaternion): Quaternion {
  return normalizeQuaternion([
    w * i + x * r + y * k - z * j,
    w * j + y * r + z * i - x * k,
    w * k + z * r + x * j - y * i,
    w * r - x * i - y * j - z * k,
  ]);
}
function inverse([x, y, z, w]: Quaternion): Quaternion {
  return [-x, -y, -z, w];
}
function object([x, y, z, w]: Quaternion) {
  return { x, y, z, w };
}
function rotation(body: Body): Quaternion {
  const { x, y, z, w } = body.rotation();
  return [x, y, z, w];
}
// Extract a unit quaternion using the largest component, including the 180 degree case.
function orientation(m: Mat4): Quaternion {
  const x = new Vec3(m[0], m[1], m[2]),
    y = new Vec3(m[4], m[5], m[6]),
    z = new Vec3(m[8], m[9], m[10]);
  if (Math.max(Math.abs(x.length - 1), Math.abs(y.length - 1), Math.abs(x.dot(y)), x.cross(y).distanceTo(z)) > 1e-4)
    throw RangeError("Rig requires rigid transforms with unit scale");
  const trace = m[0] + m[5] + m[10];
  if (trace > 0) return normalizeQuaternion([m[6] - m[9], m[8] - m[2], m[1] - m[4], trace + 1]);
  const i = m[0] > m[5] ? (m[0] > m[10] ? 0 : 2) : m[5] > m[10] ? 1 : 2,
    j = (i + 1) % 3,
    k = (i + 2) % 3;
  const q: Quaternion = [0, 0, 0, m[j * 4 + k] - m[k * 4 + j]];
  q[i] = 1 + m[i * 5] - m[j * 5] - m[k * 5];
  q[j] = m[i * 4 + j] + m[j * 4 + i];
  q[k] = m[i * 4 + k] + m[k * 4 + i];
  return normalizeQuaternion(q);
}
function local(node: Transform3D): Pose {
  if (node.matrix) throw Error("Rig nodes require editable TRS transforms");
  return { position: node.position.clone(), rotation: normalizeQuaternion(node.quaternion) };
}
function pose(node: Transform3D, center: Vec3): Pose {
  const m = node.updateWorldMatrix();
  return { position: mat4Point(m, center), rotation: orientation(m) };
}
function depth(node: Node3D) {
  let d = 0;
  for (let p = node.parent; p; p = p.parent) d++;
  return d;
}
function connect(world: PhysicsBackend3D, a: Body, b: Body, j: RigJoint3D) {
  if (a === b) throw Error("Joint needs distinct parts");
  const anchorA = vector(j.anchorA),
    anchorB = vector(j.anchorB);
  const axis = j.kind === "hinge" ? vector(j.axis) : undefined;
  if (axis && axis.length < 1e-8) throw RangeError("Zero hinge axis");
  axis?.normalize();
  const limits = j.kind === "hinge" ? j.limits : undefined;
  if (limits && (limits.length !== 2 || !limits.every(Number.isFinite) || limits[0] > limits[1]))
    throw RangeError("Invalid hinge limits");
  if (!(world instanceof PhysicsWorld3D)) {
    world.command("joint", { ...j, a: a.handle, b: b.handle, anchorA, anchorB, axis });
    return;
  }
  if (a instanceof NativeBody3D || b instanceof NativeBody3D) throw Error("Incompatible joint");
  const J = world.api.JointData;
  const data = axis
    ? J.revolute(anchorA, anchorB, axis)
    : j.kind === "ball"
      ? J.spherical(anchorA, anchorB)
      : J.fixed(anchorA, object([0, 0, 0, 1]), anchorB, object(product(inverse(rotation(b)), rotation(a))));
  const joint = world.world.createImpulseJoint(data, a, b, true);
  joint.setContactsEnabled(j.contacts ?? false);
  if (limits && joint instanceof world.api.RevoluteImpulseJoint) joint.setLimits(...limits);
}

type Link = { body: Body; node: Transform3D; center: Vec3; sample: Pose; fixed: boolean };
function target(body: Body, p: Pose) {
  if (body instanceof NativeBody3D) body.world.command("motion", { body: body.handle, mode: "target", ...p });
  else {
    body.setNextKinematicTranslation(p.position);
    body.setNextKinematicRotation(object(p.rotation));
  }
}
export function setBodyMotion3D(
  world: PhysicsBackend3D,
  body: Body,
  mode: "dynamic" | "kinematic" | "enable" | "disable" | "sleep" | "wake",
) {
  if (body instanceof NativeBody3D) {
    if (body.world !== world) throw Error("Body belongs to a different world");
    world.command("motion", { body: body.handle, mode });
    return;
  }
  if (!(world instanceof PhysicsWorld3D) || world.world.getRigidBody(body.handle) !== body)
    throw Error("Body belongs to a different world");
  switch (mode) {
    case "sleep":
      body.sleep();
      break;
    case "wake":
      body.wakeUp();
      break;
    case "enable":
    case "disable":
      body.setEnabled(mode === "enable");
      break;
    default:
      body.setBodyType(
        mode === "dynamic" ? world.api.RigidBodyType.Dynamic : world.api.RigidBodyType.KinematicPositionBased,
        true,
      );
      // Rapier otherwise retains zero effective inverse mass until the next step.
      if (mode === "dynamic") body.recomputeMassPropertiesFromColliders();
  }
}

/** A jointed object or ragdoll. Call prepare, step the shared world once, then sync. */
export class Articulation3D {
  private parts = new Map<string, Link>();
  private ordered: Link[] = [];
  private unbind: () => void;
  private disposed = false;
  private weight: number;
  private goal: number;
  private speed = 0;
  private dynamic: boolean;
  constructor(
    readonly world: PhysicsBackend3D,
    parts: readonly RigPart3D[],
    joints: readonly RigJoint3D[],
    weight = 1,
  ) {
    if (!parts.length || !(weight >= 0 && weight <= 1)) throw RangeError("Invalid rig configuration");
    this.dynamic = weight > 0;
    this.goal = this.weight = weight;
    this.unbind = world.onDispose(() => this.dispose());
    const nodes = new Set<Transform3D>();
    try {
      for (const { node, id, center: offset, fixed = false, ...options } of parts) {
        if (!id || this.parts.has(id) || nodes.has(node)) throw Error("Duplicate or empty rig part");
        nodes.add(node);
        const center = offset ? vector(offset) : new Vec3(),
          sample = local(node),
          p = pose(node, center);
        const proxy = new Transform3D();
        proxy.position.copy(p.position);
        proxy.quaternion = p.rotation;
        const body = world.createBody(
          { ...options, type: fixed ? "fixed" : this.dynamic ? "dynamic" : "kinematic" },
          proxy,
        );
        this.parts.set(id, { body, node, center, sample, fixed });
      }
      this.ordered = [...this.parts.values()].sort((a, b) => depth(a.node) - depth(b.node));
      for (const j of joints) connect(world, this.body(j.a), this.body(j.b), j);
    } catch (e) {
      this.dispose();
      throw e;
    }
  }
  get isDisposed() {
    return this.disposed;
  }
  get physicsWeight() {
    return this.weight;
  }
  get bodies() {
    return this.ordered.map((p) => p.body);
  }
  body(id: string) {
    const p = this.parts.get(id);
    if (!p) throw Error("Unknown rig part " + id);
    return p.body;
  }
  blendTo(weight: number, seconds = 0) {
    if (!(weight >= 0 && weight <= 1 && seconds >= 0 && Number.isFinite(seconds)))
      throw RangeError("Invalid physics blend");
    this.goal = weight;
    this.speed = seconds === 0 ? Infinity : Math.abs(weight - this.weight) / seconds;
  }
  prepare(dt: number, animate?: () => void) {
    if (this.disposed) throw Error("Disposed rig");
    if (!(dt > 0 && dt <= 0.1)) throw RangeError("Invalid rig step");
    // Restore animation inputs before sampling so partial blends never feed back into the next frame.
    for (const { node, sample } of this.ordered) {
      node.position.copy(sample.position);
      node.quaternion = [...sample.rotation];
    }
    animate?.();
    const delta = this.goal - this.weight;
    this.weight = Math.abs(delta) <= dt * this.speed ? this.goal : this.weight + Math.sign(delta) * dt * this.speed;
    for (const part of this.ordered) {
      const { node, body, center, fixed } = part;
      part.sample = local(node);
      if (fixed) continue;
      if (this.dynamic !== this.weight > 0)
        setBodyMotion3D(this.world, body, this.weight > 0 ? "dynamic" : "kinematic");
      if (!this.weight) target(body, pose(node, center));
    }
    this.dynamic = this.weight > 0;
  }
  sync() {
    if (!this.weight) return;
    for (const { body, node, center, sample } of this.ordered) {
      let q = rotation(body);
      const p = vector(body.translation());
      const axis = new Vec3(q[0], q[1], q[2]),
        twice = axis.clone().cross(center).multiplyScalar(2);
      p.sub(center).sub(axis.cross(twice)).sub(twice.multiplyScalar(q[3]));
      let parent = node.parent;
      while (parent && !(parent instanceof Node3D)) parent = parent.parent;
      if (parent instanceof Node3D) {
        const m = parent.updateWorldMatrix(),
          inv = mat4Identity();
        q = product(inverse(orientation(m)), q);
        if (!mat4Invert(inv, m)) throw Error("Singular rig parent");
        mat4Point(inv, p, p);
      }
      node.position.copy(sample.position).lerp(p, this.weight);
      node.quaternion = slerp(sample.rotation, q, this.weight);
    }
  }
  sleep() {
    for (const { body, fixed } of this.ordered) if (!fixed) setBodyMotion3D(this.world, body, "sleep");
  }
  wake() {
    for (const { body, fixed } of this.ordered) if (!fixed) setBodyMotion3D(this.world, body, "wake");
  }
  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this.unbind();
    for (const { body } of this.parts.values()) if (body.isValid()) this.world.removeBody(body);
    this.parts.clear();
    this.ordered = [];
  }
}
export { Articulation3D as Ragdoll3D };

/** Suspend a complete group outside the active radius. Disabled bodies leave collision queries. */
export class PhysicsLod3D {
  private suspended = false;
  private unbind: () => void;
  private bodies: Body[];
  constructor(
    private world: PhysicsBackend3D,
    bodies: readonly Body[],
    readonly distance: number,
    readonly hysteresis = distance * 0.1,
  ) {
    if (!bodies.length || !(Number.isFinite(distance) && distance > hysteresis && hysteresis >= 0))
      throw RangeError("Invalid physics LOD");
    this.bodies = [...new Set(bodies)];
    this.unbind = world.onDispose(() => this.dispose());
  }
  get active() {
    return !this.suspended;
  }
  update(distance: number) {
    if (!(Number.isFinite(distance) && distance >= 0)) throw RangeError("Invalid LOD distance");
    const suspend = distance > (this.suspended ? this.distance - this.hysteresis : this.distance);
    if (suspend !== this.suspended) {
      for (const body of this.bodies)
        if (body.isValid()) setBodyMotion3D(this.world, body, suspend ? "disable" : "enable");
      this.suspended = suspend;
    }
    return !suspend;
  }
  dispose() {
    this.update(0);
    this.bodies = [];
    this.unbind();
  }
}

import { Transform3D, normalizeQuaternion, type Quaternion } from "./animation.ts";
import { setBodyMotion3D } from "./articulation.ts";
import { materialResponse3D, type MaterialResponse3D } from "./deformation.ts";
import { Vec3 } from "./math.ts";
import type { Body3DOptions, PhysicsBackend3D } from "./physics.ts";

export interface Fragment3D {
  node: Transform3D;
  shape: Exclude<Body3DOptions["shape"], { kind: "trimesh" }>;
  /** An intact support holds the connected component in place. */
  support?: boolean;
  strength?: number;
}
export interface FractureLayout3D {
  pieces: readonly Fragment3D[];
  /** Undirected links by piece index. */
  bonds: readonly (readonly [number, number])[];
}
/** Author a rectangular array of colliders. Attach any visual to each returned node. */
export function fractureGrid3D(origin: Vec3, size: Vec3, columns: number, rows: number, gap = 0): FractureLayout3D {
  const w = size.x / columns,
    h = size.y / rows;
  if (
    ![origin.x, origin.y, origin.z, size.x, size.y, size.z, gap].every(Number.isFinite) ||
    gap < 0 ||
    Math.min(w, h) <= gap ||
    size.z <= 0 ||
    !Number.isInteger(columns) ||
    !Number.isInteger(rows) ||
    columns < 1 ||
    rows < 1 ||
    columns * rows > 4096
  )
    throw RangeError("Invalid fracture grid");
  const pieces: Fragment3D[] = [],
    bonds: [number, number][] = [];
  for (let y = 0; y < rows; y++)
    for (let x = 0; x < columns; x++) {
      const i = pieces.length;
      pieces.push({
        node: new Transform3D().setPosition(origin.x + (x + 0.5 - columns / 2) * w, origin.y + (y + 0.5) * h, origin.z),
        shape: { kind: "box", halfExtents: [(w - gap) / 2, (h - gap) / 2, size.z / 2] },
        support: y === 0,
      });
      if (x) bonds.push([i - 1, i]);
      if (y) bonds.push([i - columns, i]);
    }
  return { pieces, bonds };
}
type Piece = Fragment3D & { rest: Vec3; rotation: Quaternion; links: number[]; load: number; free: boolean };
type Body = ReturnType<PhysicsBackend3D["createBody"]>;
/** A supported graph of authored fragments. Accumulated stress releases individual bodies and unsupported islands. */
export class Fracture3D {
  private parts: Piece[];
  private handles: Body[] = [];
  private unbind: () => void;
  private disposed = false;
  private response: Readonly<MaterialResponse3D>;
  constructor(
    private world: PhysicsBackend3D,
    layout: FractureLayout3D,
    response: MaterialResponse3D,
  ) {
    this.response = materialResponse3D(response);
    const nodes = new Set<Transform3D>();
    this.parts = layout.pieces.map((p) => {
      const s = p.strength ?? 1;
      if (p.node.matrix || nodes.has(p.node) || !Number.isFinite(s) || s <= 0)
        throw RangeError("Invalid fracture piece");
      nodes.add(p.node);
      return {
        ...p,
        rest: p.node.position.clone(),
        rotation: normalizeQuaternion(p.node.quaternion),
        load: 0,
        links: [],
        free: false,
      };
    });
    for (const [a, b] of layout.bonds) {
      if (!Number.isInteger(a) || !Number.isInteger(b) || !this.parts[a] || !this.parts[b] || a === b)
        throw RangeError("Invalid bond");
      this.parts[a].links.push(b);
      this.parts[b].links.push(a);
    }
    if (!this.parts.length || this.supported().size !== this.parts.length)
      throw Error("Each component needs a support");
    this.unbind = world.onDispose(() => this.dispose());
    this.reset();
  }
  private supported() {
    const connected = new Set<number>();
    this.parts.forEach((p, i) => {
      if (p.support && !p.free) connected.add(i);
    });
    // Set iterators include newly added elements, so each connected piece is visited once.
    for (const i of connected) for (const j of this.parts[i].links) if (!this.parts[j].free) connected.add(j);
    return connected;
  }
  get bodies(): readonly Body[] {
    return this.handles;
  }
  get released() {
    return this.parts.filter((p) => p.free).length;
  }
  private clear() {
    for (const body of this.handles) if (body.isValid()) this.world.removeBody(body);
    this.handles = [];
  }
  reset() {
    if (this.disposed) throw Error("Disposed fracture");
    this.clear();
    const { density, friction, restitution } = this.response;
    try {
      for (const p of this.parts) {
        p.free = false;
        p.load = 0;
        p.node.position.copy(p.rest);
        p.node.quaternion = [...p.rotation];
        this.handles.push(
          this.world.createBody({ type: "fixed", shape: p.shape, density, friction, restitution }, p.node),
        );
      }
    } catch (e) {
      this.dispose();
      throw e;
    }
  }
  /** Radius measures distance to fragment centres. The impulse is distributed among directly affected pieces. */
  apply(point: Readonly<Vec3>, radius: number, load: number, impulse = new Vec3()) {
    if (this.disposed) throw Error("Disposed fracture");
    if (
      ![point.x, point.y, point.z, radius, load, impulse.x, impulse.y, impulse.z].every(Number.isFinite) ||
      radius <= 0 ||
      load < 0
    )
      throw RangeError("Invalid fracture load");
    const released: number[] = [],
      weights = new Map<number, number>();
    let total = 0;
    this.parts.forEach((p, i) => {
      if (p.free) return;
      const f = 1 - p.rest.distanceTo(point) / radius;
      if (f <= 0) return;
      p.load += load * f;
      if (p.load >= this.response.toughness * (p.strength ?? 1)) {
        p.free = true;
        released.push(i);
        weights.set(i, f);
        total += f;
      }
    });
    if (!released.length) return released;
    const connected = this.supported();
    this.parts.forEach((p, i) => {
      if (!p.free && !connected.has(i)) {
        p.free = true;
        released.push(i);
      }
    });
    for (const i of released) {
      const b = this.handles[i];
      setBodyMotion3D(this.world, b, "dynamic");
      const weight = weights.get(i);
      if (weight) b.applyImpulse(impulse.clone().multiplyScalar(weight / total), true);
    }
    return released;
  }
  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this.unbind();
    this.clear();
  }
}

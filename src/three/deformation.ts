import { Geometry3D } from "./geometry.ts";
import { Material3D } from "./material.ts";
import { Vec3 } from "./math.ts";
import { computeNormals } from "./procedural.ts";
import { Mesh3D } from "./scene.ts";
import { decalTexture, projectDecals, type Decal3D } from "./surfaces.ts";

/** Tunable game units. Yield controls permanent indentation, toughness controls breakable bonds. */
export interface MaterialResponse3D {
  yield: number;
  compliance: number;
  maxDepth: number;
  toughness: number;
  density: number;
  friction: number;
  restitution: number;
  markColor: number;
  pattern: "scuff" | "crack" | "print";
}
export const materialResponses3D = {
  metal: {
    yield: 2,
    compliance: 0.045,
    maxDepth: 0.28,
    toughness: 18,
    density: 4,
    friction: 0.46,
    restitution: 0.21,
    markColor: 0x242834,
    pattern: "scuff",
  },
  stone: {
    yield: 4,
    compliance: 0.008,
    maxDepth: 0.08,
    toughness: 6,
    density: 2,
    friction: 0.8,
    restitution: 0.09,
    markColor: 0x242023,
    pattern: "crack",
  },
  wood: {
    yield: 1,
    compliance: 0.026,
    maxDepth: 0.13,
    toughness: 4,
    density: 0.8,
    friction: 0.65,
    restitution: 0.14,
    markColor: 0x4a2413,
    pattern: "scuff",
  },
  glass: {
    yield: 0,
    compliance: 0,
    maxDepth: 0,
    toughness: 1,
    density: 1.6,
    friction: 0.36,
    restitution: 0.24,
    markColor: 0xd9fbff,
    pattern: "crack",
  },
  snow: {
    yield: 0.1,
    compliance: 0.14,
    maxDepth: 0.38,
    toughness: 0.5,
    density: 0.3,
    friction: 0.84,
    restitution: 0,
    markColor: 0x567c9e,
    pattern: "print",
  },
} as const satisfies Record<string, MaterialResponse3D>;

export function materialResponse3D(m: MaterialResponse3D) {
  if (
    ![m.yield, m.compliance, m.maxDepth, m.toughness, m.density, m.friction, m.restitution, m.markColor].every(
      (n) => Number.isFinite(n) && n >= 0,
    ) ||
    !m.density ||
    !m.toughness ||
    m.restitution > 1 ||
    !Number.isInteger(m.markColor) ||
    m.markColor > 0xffffff ||
    !["crack", "print", "scuff"].includes(m.pattern)
  )
    throw RangeError("Invalid material response");
  return Object.freeze({ ...m });
}

/** Split each indexed triangle into four, sharing midpoints within a UV island. */
export function subdivideSurface3D(source: Geometry3D, levels = 1) {
  if (
    source.disposed ||
    source.skin ||
    !Number.isInteger(levels) ||
    levels < 0 ||
    source.indices.length * 4 ** levels > 3_000_000
  )
    throw RangeError("Invalid or oversized static surface");
  let indices = Array.from(source.indices);
  const positions = Array.from(source.positions),
    normals = Array.from(source.normals),
    uvs = Array.from(source.uvs),
    uv1 = source.uv1 && Array.from(source.uv1);
  for (let level = 0; level < levels; level++) {
    const edges = new Map<number, number>(),
      stride = positions.length / 3,
      output: number[] = [];
    const midpoint = (a: number, b: number) => {
      const key = Math.min(a, b) * stride + Math.max(a, b),
        old = edges.get(key);
      if (old !== undefined) return old;
      const i = positions.length / 3;
      const split = (data: number[], size: number) => {
        for (let j = 0; j < size; j++) data.push((data[a * size + j] + data[b * size + j]) / 2);
      };
      split(positions, 3);
      split(normals, 3);
      split(uvs, 2);
      if (uv1) split(uv1, 2);
      const length = Math.hypot(normals[i * 3], normals[i * 3 + 1], normals[i * 3 + 2]) || 1;
      for (let j = 0; j < 3; j++) normals[i * 3 + j] /= length;
      edges.set(key, i);
      return i;
    };
    for (let i = 0; i < indices.length; i += 3) {
      const a = indices[i],
        b = indices[i + 1],
        c = indices[i + 2],
        x = midpoint(a, b),
        y = midpoint(b, c),
        z = midpoint(c, a);
      output.push(a, x, z, x, b, y, z, y, c, x, y, z);
    }
    indices = output;
  }
  const g = new Geometry3D(positions, normals, indices, uvs);
  if (uv1) g.uv1 = new Float32Array(uv1);
  return g;
}
type Triple = [number, number, number];
type Mark = { point: Triple; normal: Triple; radius: number; angle: number };
export interface SurfaceState3D {
  version: 1;
  mesh: string;
  offsets: [number, number, number, number][];
  marks: Mark[];
}
function signature(g: Geometry3D) {
  let hash = 2166136261;
  for (const buffer of [g.positions, g.indices, g.normals])
    for (const byte of new Uint8Array(buffer.buffer, buffer.byteOffset, buffer.byteLength))
      hash = Math.imul(hash ^ byte, 16777619);
  return [g.positions.length, g.indices.length, hash >>> 0].join("-");
}
function overlayMaterial(m: MaterialResponse3D) {
  const map = decalTexture(96, (x, y) => {
    const r = Math.hypot(x, y),
      a = Math.atan2(y, x);
    const noise = Math.sin(149 * x + 72 * y) * Math.sin(93 * y - x * 25);
    const alpha =
      m.pattern === "print"
        ? 0.45 * (1 - r * r)
        : m.pattern === "crack"
          ? Math.abs(Math.sin(a * 4 + r * 3 + noise * 0.18)) < 0.055 / Math.max(0.05, r)
            ? 1 - r ** 3
            : 0
          : (0.55 + 0.22 * noise + 0.23 * Math.sin(74 * x + 4 * y)) * (1 - r * r);
    return [m.markColor, Math.max(0, Math.min(1, alpha))];
  });
  return new Material3D({ map, alphaMode: "BLEND", roughness: 0.89 });
}
function decal({ point, normal, radius, angle }: Mark, m: MaterialResponse3D): Decal3D {
  if (
    ![...point, ...normal, radius, angle].every(Number.isFinite) ||
    point.length !== 3 ||
    normal.length !== 3 ||
    Math.hypot(...normal) < 1e-8 ||
    radius <= 0
  )
    throw RangeError("Invalid surface stamp");
  return {
    center: new Vec3(...point),
    normal: new Vec3(...normal).normalize(),
    width: 2 * radius,
    height: 2 * radius,
    depth: 2 * (m.maxDepth + radius * 0.2),
    offset: Math.min(0.004, radius * 0.01),
    angle,
  };
}
const owners = new WeakSet<Mesh3D>();
/** Mesh-local persistent edits. The source mesh, other instances and collision proxies are untouched. */
export class DeformableSurface3D {
  readonly geometry: Geometry3D;
  readonly response: Readonly<MaterialResponse3D>;
  private readonly original: Geometry3D;
  private readonly base: Float32Array;
  private readonly normals: Float32Array;
  private readonly key: string;
  private readonly material: Material3D;
  private readonly flags: { frustumCulled: boolean; staticShadow: boolean };
  private readonly limit: number;
  private overlay?: Mesh3D;
  private marks: Mark[] = [];
  private disposed = false;
  constructor(
    readonly mesh: Mesh3D,
    response: MaterialResponse3D,
    options: { subdivisions?: number; maxMarks?: number } = {},
  ) {
    this.limit = options.maxMarks ?? 16;
    if (owners.has(mesh) || !Number.isInteger(this.limit) || this.limit < 0 || this.limit > 128)
      throw RangeError("Invalid surface ownership or mark limit");
    this.response = materialResponse3D(response);
    this.original = mesh.geometry;
    this.geometry = subdivideSurface3D(mesh.geometry, options.subdivisions ?? 0);
    this.base = this.geometry.positions.slice();
    this.normals = this.geometry.normals.slice();
    this.key = signature(this.geometry);
    this.material = overlayMaterial(this.response);
    this.flags = { frustumCulled: mesh.frustumCulled, staticShadow: mesh.staticShadow };
    mesh.geometry = this.geometry;
    mesh.frustumCulled = mesh.staticShadow = false;
    owners.add(mesh);
  }
  get markCount() {
    return this.marks.length;
  }
  private alive() {
    if (this.disposed) throw Error("Disposed surface");
  }
  private refresh() {
    if (this.overlay) {
      this.mesh.remove(this.overlay);
      this.overlay.geometry.dispose();
      this.overlay = undefined;
    }
    if (!this.marks.length) return;
    // Project against the identity so all vertices remain in the receiver's local space.
    const g = projectDecals(
      new Mesh3D(this.geometry),
      this.marks.map((m) => decal(m, this.response)),
    );
    if (g) {
      this.overlay = this.mesh.add(new Mesh3D(g, this.material));
      this.overlay.castShadow = false;
    }
  }
  /** Apply a radial load in receiver coordinates. Returns the number of displaced vertices. */
  stamp(point: Readonly<Vec3>, normal: Readonly<Vec3>, radius: number, load: number, angle = 0) {
    this.alive();
    const mark: Mark = { point: [point.x, point.y, point.z], normal: [normal.x, normal.y, normal.z], radius, angle };
    const m = this.response,
      d = decal(mark, m),
      dir = d.normal!;
    if (!Number.isFinite(load) || load < 0) throw RangeError("Invalid load");
    if (!load) return 0;
    const depth = Math.min(m.maxDepth, Math.max(0, load - m.yield) * m.compliance),
      p = this.geometry.positions;
    let changed = 0;
    if (depth > 0)
      for (let i = 0; i < p.length; i += 3) {
        const x = p[i] - point.x,
          y = p[i + 1] - point.y,
          z = p[i + 2] - point.z;
        const h = x * dir.x + y * dir.y + z * dir.z;
        const r = (x * x + y * y + z * z - h * h) / (radius * radius);
        if (
          r >= 1 ||
          Math.abs(h) > m.maxDepth + radius * 0.2 ||
          this.normals[i] * dir.x + this.normals[i + 1] * dir.y + this.normals[i + 2] * dir.z <= 0.05
        )
          continue;
        const delta = depth * (1 - r) ** 2;
        const dx = p[i] - this.base[i] - delta * dir.x,
          dy = p[i + 1] - this.base[i + 1] - delta * dir.y,
          dz = p[i + 2] - this.base[i + 2] - delta * dir.z;
        const scale = Math.min(1, m.maxDepth / (Math.hypot(dx, dy, dz) || 1));
        p[i] = this.base[i] + dx * scale;
        p[i + 1] = this.base[i + 1] + dy * scale;
        p[i + 2] = this.base[i + 2] + dz * scale;
        changed++;
      }
    if (changed) {
      this.geometry.normals.set(computeNormals(p, this.geometry.indices));
      this.geometry.touch(false);
    }
    if (this.limit) {
      this.marks.push(mark);
      if (this.marks.length > this.limit) this.marks.shift();
      this.refresh();
    }
    return changed;
  }
  snapshot(): SurfaceState3D {
    this.alive();
    const p = this.geometry.positions,
      offsets: SurfaceState3D["offsets"] = [];
    for (let i = 0; i < p.length; i += 3) {
      const x = p[i] - this.base[i],
        y = p[i + 1] - this.base[i + 1],
        z = p[i + 2] - this.base[i + 2];
      if (x || y || z) offsets.push([i / 3, x, y, z]);
    }
    return {
      version: 1,
      mesh: this.key,
      offsets,
      marks: this.marks.map(({ point, normal, ...m }) => ({ ...m, point: [...point], normal: [...normal] })),
    };
  }
  restore(state: SurfaceState3D) {
    this.alive();
    const p = this.base.slice();
    if (
      state.version !== 1 ||
      state.mesh !== this.key ||
      state.marks.length > this.limit ||
      state.offsets.length > p.length / 3
    )
      throw RangeError("Incompatible surface state");
    let previous = -1;
    for (const [index, x, y, z] of state.offsets) {
      if (
        !Number.isInteger(index) ||
        index <= previous ||
        index >= p.length / 3 ||
        ![x, y, z].every(Number.isFinite) ||
        Math.hypot(x, y, z) > this.response.maxDepth + 1e-5
      )
        throw RangeError("Invalid surface offset");
      previous = index;
      p[index * 3] += x;
      p[index * 3 + 1] += y;
      p[index * 3 + 2] += z;
    }
    const marks = state.marks.map((m): Mark => {
      decal(m, this.response);
      return { ...m, point: [...m.point], normal: [...m.normal] };
    });
    this.geometry.positions.set(p);
    this.geometry.normals.set(state.offsets.length ? computeNormals(p, this.geometry.indices) : this.normals);
    this.geometry.touch(false);
    this.marks = marks;
    this.refresh();
  }
  reset() {
    this.restore({ version: 1, mesh: this.key, offsets: [], marks: [] });
  }
  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this.marks = [];
    this.refresh();
    this.material.map?.dispose();
    this.geometry.dispose();
    this.mesh.geometry = this.original;
    Object.assign(this.mesh, this.flags);
    owners.delete(this.mesh);
  }
}

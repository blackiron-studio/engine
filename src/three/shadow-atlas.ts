// Depth tiles shared by the shadowed local lights and by the sun's cascades. Every tile remembers
// what it was last drawn with, so a light that has not moved over scenery that has not moved costs
// no draw calls at all.

import { type Mat4, Vec3, mat4Identity, mat4Invert, mat4LookAt, mat4Multiply, mat4Orthographic, mat4Perspective, mat4Point } from "./math.ts";
import { type Camera3D } from "./camera.ts";
import { type Environment3D, type Mesh3D, type PointLight3D, type RenderFrame3D, SpotLight3D, frustumPlanes, sphereInFrustum } from "./scene.ts";

/** A shadow caster with its world bounds. A negative radius means the bounds are unknown. */
export interface ShadowCaster {
  mesh: Mesh3D;
  center: Vec3;
  radius: number;
}
/** Every opaque caster of a frame, bounded once for all tiles. */
export function shadowCasters(frame: RenderFrame3D): ShadowCaster[] {
  const out: ShadowCaster[] = [];
  for (const mesh of frame.meshes) {
    const g = mesh.geometry,
      m = mesh.worldMatrix,
      material = mesh.material;
    if (!mesh.castShadow || mesh.renderLayer === "viewmodel" || mesh.opacity < 1 || material.opacity < 1 || material.alphaMode === "BLEND" || g.disposed)
      continue;
    const scale = Math.hypot(m[0], m[1], m[2], m[4], m[5], m[6], m[8], m[9], m[10]);
    const center = new Vec3();
    let radius = -1;
    if (g.skin?.enabled) {
      // A skinned vertex is a weighted mean of its joints' images, so it lies inside a ball that
      // holds the rest-pose ball moved by each joint.
      const palette = g.skin.palette;
      mat4Point(palette, g.center, center);
      radius = 0;
      for (let j = 0; j < palette.length; j += 32) {
        const x = palette[j] * g.center.x + palette[j + 4] * g.center.y + palette[j + 8] * g.center.z + palette[j + 12],
          y = palette[j + 1] * g.center.x + palette[j + 5] * g.center.y + palette[j + 9] * g.center.z + palette[j + 13],
          z = palette[j + 2] * g.center.x + palette[j + 6] * g.center.y + palette[j + 10] * g.center.z + palette[j + 14];
        let norm = 0;
        for (let k = 0; k < 11; k++) if (k % 4 !== 3) norm += palette[j + k] ** 2;
        radius = Math.max(radius, Math.hypot(x - center.x, y - center.y, z - center.z) + g.radius * Math.sqrt(norm));
      }
      mat4Point(m, center, center);
      radius *= scale;
    } else {
      mat4Point(m, g.center, center);
      if (mesh.frustumCulled) radius = g.radius * scale;
    }
    out.push({ mesh, center, radius });
  }
  return out;
}

/** Compares a run of numbers with the previous one, without allocating once it has settled. */
class Signature {
  private values: number[] = [];
  private index = 0;
  private dirty = false;
  add(value: number): void {
    if (this.values[this.index] !== value) this.dirty = true;
    this.values[this.index++] = value;
  }
  /** True when anything differed since the last call. */
  changed(): boolean {
    const dirty = this.dirty || this.index !== this.values.length;
    this.values.length = this.index;
    this.index = 0;
    this.dirty = false;
    return dirty;
  }
}
const animated = ({ geometry: g, material: m }: Mesh3D) => !!(g.skin?.enabled || m.grass || m.wind || m.water);
function sign(key: Signature, matrix: Mat4, casters: readonly Mesh3D[], frame: RenderFrame3D): void {
  for (let i = 0; i < 16; i++) key.add(matrix[i]);
  for (const mesh of casters) {
    const { geometry: g, material: m, worldMatrix } = mesh;
    key.add(g.id);
    key.add(g.version);
    key.add(m.doubleSided ? 1 : 0);
    for (let i = 0; i < 16; i++) key.add(worldMatrix[i]);
    if (g.skin?.enabled) key.add(g.skin.revision);
    if (m.alphaMode === "MASK") {
      key.add(m.id);
      key.add(m.alphaCutoff);
      key.add(m.map?.id ?? 0);
      key.add(m.map?.version ?? 0);
      for (const v of mesh.uvRect) key.add(v);
    }
    if (m.grass || m.wind || m.water) {
      const w = frame.environment.wind;
      for (const v of [m.id, m.wind, m.water, frame.environment.windTime ?? 0, w?.x ?? 0, w?.z ?? 0, w?.gust ?? 0]) key.add(v);
      for (const v of [w?.obstacle?.x ?? 0, w?.obstacle?.y ?? 0, w?.obstacle?.z ?? 0, w?.radius ?? 0]) key.add(v);
    }
  }
}

export interface ShadowTile {
  readonly x: number;
  readonly y: number;
  readonly size: number;
  /** World to clip space. */
  readonly matrix: Mat4;
  /** @internal */
  readonly fixed: Signature;
  /** @internal */
  readonly moving: Signature;
  /** @internal The scenery layer of this tile holds what `fixed` describes. */
  stored: boolean;
}
type DrawCasters = (meshes: readonly Mesh3D[], matrix: Mat4) => void;

export class ShadowAtlas {
  readonly texture: WebGLTexture;
  readonly tiles: ShadowTile[];
  private readonly target: WebGLFramebuffer;
  private scenery: { target: WebGLFramebuffer; buffer: WebGLRenderbuffer } | null = null;
  private readonly fixed: Mesh3D[] = [];
  private readonly moving: Mesh3D[] = [];
  get bytes(): number {
    return this.width * this.height * (this.scenery ? 8 : 4);
  }
  constructor(
    private readonly gl: WebGL2RenderingContext,
    readonly width: number,
    readonly height: number,
    layout: readonly (readonly [x: number, y: number, size: number])[],
  ) {
    this.tiles = layout.map(([x, y, size]) => ({
      x,
      y,
      size,
      matrix: mat4Identity(),
      fixed: new Signature(),
      moving: new Signature(),
      stored: false,
    }));
    this.texture = gl.createTexture()!;
    gl.activeTexture(gl.TEXTURE15);
    gl.bindSampler(15, null);
    gl.bindTexture(gl.TEXTURE_2D, this.texture);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, width, height);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL);
    for (const p of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, p, gl.LINEAR);
    for (const p of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, p, gl.CLAMP_TO_EDGE);
    this.target = gl.createFramebuffer()!;
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.target);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, this.texture, 0);
    this.depthOnly();
  }
  private depthOnly(): void {
    const gl = this.gl;
    gl.drawBuffers([gl.NONE]);
    gl.readBuffer(gl.NONE);
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) throw new Error("Blackiron3D shadow atlas incomplete");
  }
  private open(target: WebGLFramebuffer, { x, y, size }: ShadowTile): void {
    const gl = this.gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, target);
    gl.viewport(x, y, size, size);
    gl.enable(gl.SCISSOR_TEST);
    gl.scissor(x, y, size, size);
  }
  /** Bring one tile up to date after its matrix was set. Returns whether anything was drawn. */
  update(tile: ShadowTile, casters: readonly ShadowCaster[], frame: RenderFrame3D, draw: DrawCasters): boolean {
    const { gl, fixed, moving } = this,
      planes = frustumPlanes(tile.matrix);
    fixed.length = moving.length = 0;
    for (const { mesh, center, radius } of casters)
      if (radius < 0 || sphereInFrustum(planes, center, radius)) (mesh.staticShadow && !animated(mesh) ? fixed : moving).push(mesh);
    sign(tile.fixed, tile.matrix, fixed, frame);
    sign(tile.moving, tile.matrix, moving, frame);
    const fixedChanged = tile.fixed.changed(),
      movingChanged = tile.moving.changed();
    if (fixedChanged) tile.stored = false;
    if (!fixedChanged && !movingChanged) return false;
    if (fixed.length && moving.length) {
      if (!this.scenery) {
        this.scenery = { target: gl.createFramebuffer()!, buffer: gl.createRenderbuffer()! };
        gl.bindRenderbuffer(gl.RENDERBUFFER, this.scenery.buffer);
        gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, this.width, this.height);
        gl.bindFramebuffer(gl.FRAMEBUFFER, this.scenery.target);
        gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, this.scenery.buffer);
        this.depthOnly();
      }
      if (!tile.stored) {
        this.open(this.scenery.target, tile);
        gl.clear(gl.DEPTH_BUFFER_BIT);
        draw(fixed, tile.matrix);
        tile.stored = true;
      }
      this.open(this.target, tile);
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, this.scenery.target);
      const x1 = tile.x + tile.size,
        y1 = tile.y + tile.size;
      gl.blitFramebuffer(tile.x, tile.y, x1, y1, tile.x, tile.y, x1, y1, gl.DEPTH_BUFFER_BIT, gl.NEAREST);
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.target);
      draw(moving, tile.matrix);
    } else {
      this.open(this.target, tile);
      gl.clear(gl.DEPTH_BUFFER_BIT);
      if (fixed.length + moving.length) draw(fixed.length ? fixed : moving, tile.matrix);
    }
    gl.disable(gl.SCISSOR_TEST);
    return true;
  }
  destroy(): void {
    const gl = this.gl;
    gl.deleteTexture(this.texture);
    gl.deleteFramebuffer(this.target);
    if (this.scenery) {
      gl.deleteFramebuffer(this.scenery.target);
      gl.deleteRenderbuffer(this.scenery.buffer);
    }
  }
}

// ------------------------------------------------------------------------------ local lights

/** Texels kept free around a tile so filtering never reads its neighbour. */
const GUARD = 4;
const SPOTS = 4,
  POINTS = 2;
/** Cube faces in the order the shader picks them: +X -X +Y -Y +Z -Z. */
const FACES = [
  [new Vec3(1, 0, 0), new Vec3(0, 1, 0)],
  [new Vec3(-1, 0, 0), new Vec3(0, 1, 0)],
  [new Vec3(0, 1, 0), new Vec3(0, 0, 1)],
  [new Vec3(0, -1, 0), new Vec3(0, 0, 1)],
  [new Vec3(0, 0, 1), new Vec3(0, 1, 0)],
  [new Vec3(0, 0, -1), new Vec3(0, 1, 0)],
] as const;
const whole = (value: number | undefined, fallback: number, max: number) =>
  Math.max(0, Math.min(max, Math.floor(Number.isFinite(value) ? value! : fallback)));

/** Chooses which lights get a shadow, and keeps their tiles current. */
export class LocalShadows {
  atlas: ShadowAtlas | null = null;
  /** First tile of each shadowed light: 0-3 for spots, 4 and 10 for the six faces of a point light. */
  readonly slots = new Map<PointLight3D, number>();
  /** World to atlas UV and depth, one matrix per tile. */
  readonly matrices = new Float32Array((SPOTS + POINTS * 6) * 16);
  /** World size of a texel one metre from the light: spots, then point lights. */
  readonly texels = new Float32Array(SPOTS + POINTS);
  private readonly owners: (PointLight3D | null)[] = new Array(SPOTS + POINTS).fill(null);
  private layout = "";
  private idle = 0;
  constructor(
    private readonly gl: WebGL2RenderingContext,
    private readonly maxSize: number,
  ) {}
  /** Refresh every tile this frame needs. Call with the depth program's state set up. */
  render(frame: RenderFrame3D, eye: Readonly<Vec3>, casters: () => readonly ShadowCaster[], draw: DrawCasters): void {
    const { environment: env, camera, lights } = frame,
      options = env.localShadows,
      center = new Vec3(),
      planes = frustumPlanes(camera.viewProjection);
    this.slots.clear();
    const spots: [PointLight3D, number][] = [],
      points: [PointLight3D, number][] = [];
    let present = false;
    for (const light of lights) {
      if (!light.castShadow) continue;
      present = true;
      const radius = lightBounds(light, center);
      if (!sphereInFrustum(planes, center, radius)) continue;
      // Lights that already hold a tile win near ties, so shadows do not flicker between two lamps.
      const held = this.owners.includes(light) ? 1.25 : 1;
      const score = (held * light.intensity) / (1 + Math.max(0, center.distanceTo(eye) - radius) ** 2);
      (light instanceof SpotLight3D ? spots : points).push([light, score]);
    }
    if (!present) {
      if (this.atlas && ++this.idle > 120) this.destroy();
      return;
    }
    this.idle = 0;
    const pick = (list: [PointLight3D, number][], limit: number) =>
      list.sort((a, b) => b[1] - a[1]).slice(0, limit).map(([light]) => light);
    const chosenSpots = pick(spots, whole(options?.spots, SPOTS, SPOTS)),
      chosenPoints = pick(points, whole(options?.points, POINTS, POINTS));
    if (!chosenSpots.length && !chosenPoints.length) return;
    this.allocate(options?.resolution ?? 1024, chosenSpots.length, chosenPoints.length);
    const atlas = this.atlas!;
    for (const [chosen, first, count] of [
      [chosenSpots, 0, SPOTS],
      [chosenPoints, SPOTS, POINTS],
    ] as const) {
      const owners = this.owners;
      for (const light of chosen) {
        let at = owners.indexOf(light);
        if (at < 0) {
          // A free place first, then one whose light is not wanted this frame.
          const usable = (i: number) => i >= first && i < first + count && !!atlas.tiles[tileOf(i)];
          at = owners.findIndex((owner, i) => usable(i) && !owner);
          if (at < 0) at = owners.findIndex((owner, i) => usable(i) && !chosen.includes(owner!));
          owners[at] = light;
        }
        this.slots.set(light, tileOf(at));
        this.refresh(light, at, frame, casters(), draw);
      }
    }
  }
  private allocate(resolution: number, spots: number, points: number): void {
    const wanted = Math.max(256, Math.min(2048, Math.round(resolution / 4) * 4));
    const [oldSize = 0, oldSpots = 0, oldPoints = 0] = this.layout.split(",").map(Number);
    // Grow in place, two spots or one point light at a time; shrinking waits until no light casts.
    const rows = Math.max(Math.ceil(spots / 2), this.atlas && oldSize === wanted ? oldSpots : 0),
      cubes = Math.max(points, this.atlas && oldSize === wanted ? oldPoints : 0);
    const layout = [wanted, rows, cubes].join(",");
    if (this.atlas && layout === this.layout) return;
    this.atlas?.destroy();
    this.owners.fill(null);
    this.layout = layout;
    const units = rows * 2 + Math.ceil((cubes * 6) / 4);
    let face = wanted / 2;
    while (face * Math.max(4, units) > this.maxSize && face > 64) face /= 2;
    const size = face * 2,
      tiles: [number, number, number][] = [];
    // Tiles keep fixed numbers whatever is allocated, so a spot row is always laid out in full.
    for (let i = 0; i < SPOTS; i++) if (i < rows * 2) tiles[i] = [(i % 2) * size, (i >> 1) * size, size];
    for (let i = 0; i < cubes * 6; i++) tiles[SPOTS + i] = [(i % 4) * face, rows * size + (i >> 2) * face, face];
    this.atlas = new ShadowAtlas(this.gl, face * 4, units * face, Array.from({ length: SPOTS + cubes * 6 }, (_, i) => tiles[i] ?? [0, 0, 0]));
    // Rows that were not allocated must never be handed out.
    for (let i = rows * 2; i < SPOTS; i++) delete this.atlas.tiles[i];
  }
  private refresh(light: PointLight3D, at: number, frame: RenderFrame3D, all: readonly ShadowCaster[], draw: DrawCasters): void {
    const atlas = this.atlas!,
      m = light.worldMatrix,
      origin = new Vec3(m[12], m[13], m[14]),
      near = Math.max(0.01, Math.min(light.shadowNear, light.range * 0.5));
    const center = new Vec3(),
      reach = lightBounds(light, center);
    const casters = all.filter((c) => c.radius < 0 || c.center.distanceTo(center) <= c.radius + reach);
    const view = mat4Identity(),
      projection = mat4Identity(),
      bias = mat4Identity();
    const render = (index: number, direction: Readonly<Vec3>, up: Vec3, tangent: number) => {
      const tile = atlas.tiles[index],
        wide = (tangent * tile.size) / (tile.size - GUARD * 2);
      mat4Invert(view, mat4LookAt(view, origin, new Vec3().copy(direction).add(origin), up));
      mat4Multiply(tile.matrix, mat4Perspective(projection, 2 * Math.atan(wide), 1, near, light.range), view);
      atlas.update(tile, casters, frame, draw);
      // Clip space to this tile's part of the atlas, so the shader needs one multiplication.
      const w = tile.size / atlas.width / 2,
        h = tile.size / atlas.height / 2;
      bias[0] = w;
      bias[5] = h;
      bias[10] = bias[14] = 0.5;
      bias[12] = tile.x / atlas.width + w;
      bias[13] = tile.y / atlas.height + h;
      mat4Multiply(this.matrices.subarray(index * 16, index * 16 + 16), bias, tile.matrix);
      this.texels[at] = (2 * wide) / tile.size;
    };
    if (light instanceof SpotLight3D) {
      const direction = light.worldDirection(new Vec3());
      render(at, direction, new Vec3(0, 1, 0), Math.tan(light.halfAngle));
    } else FACES.forEach(([direction, up], i) => render(tileOf(at) + i, direction, up, 1));
  }
  destroy(): void {
    this.atlas?.destroy();
    this.atlas = null;
    this.layout = "";
    this.idle = 0;
    this.owners.fill(null);
    this.slots.clear();
  }
}
const tileOf = (owner: number) => (owner < SPOTS ? owner : SPOTS + (owner - SPOTS) * 6);

/** Sphere around everything a light can reach; a cone's is smaller than its range. */
export function lightBounds(light: PointLight3D, center: Vec3): number {
  const m = light.worldMatrix;
  center.set(m[12], m[13], m[14]);
  if (!(light instanceof SpotLight3D)) return light.range;
  const half = light.halfAngle,
    cos = Math.cos(half),
    along = half > Math.PI / 4 ? light.range * cos : light.range / (2 * cos);
  center.add(light.worldDirection(new Vec3()).multiplyScalar(along));
  return half > Math.PI / 4 ? light.range * Math.sin(half) : along;
}

// ------------------------------------------------------------------------------ sun cascades

export class SunCascades {
  atlas: ShadowAtlas | null = null;
  count = 0;
  /** World to [-1, 1] inside a cascade. */
  readonly matrices = new Float32Array(64);
  /** Tile origin and size in atlas UV. */
  readonly rects = new Float32Array(16);
  /** Texel size in metres, then the depth bias in shadow depth. */
  readonly info = new Float32Array(16);
  /** Where a cascade starts to fade into the next one, and where it ends. */
  readonly edge = [0.8, 0.98];
  constructor(
    private readonly gl: WebGL2RenderingContext,
    private readonly maxSize: number,
  ) {}
  render(frame: RenderFrame3D, sun: Readonly<Vec3>, casters: readonly ShadowCaster[], draw: DrawCasters): void {
    const { environment: env, camera } = frame,
      options = env.shadowCascades!,
      count = Math.max(2, whole(options.count, 3, 4)),
      size = Math.max(256, Math.min(this.maxSize / 2, 2048, Math.round(env.shadowMapSize)));
    const rows = count > 2 ? 2 : 1;
    if (this.count !== count || this.atlas?.width !== size * 2) {
      this.atlas?.destroy();
      this.count = count;
      this.atlas = new ShadowAtlas(this.gl, size * 2, size * rows, Array.from({ length: count }, (_, i) => [(i % 2) * size, (i >> 1) * size, size] as const));
    }
    const blend = Math.max(0.02, Math.min(0.5, options.blend ?? 0.15));
    this.edge[1] = 1 - 6 / size;
    this.edge[0] = this.edge[1] - blend;
    const back = Math.max(1, options.casterDistance ?? 100),
      view = mat4Identity(),
      projection = mat4Identity(),
      world = mat4LookAt(mat4Identity(), sun, new Vec3());
    world[12] = world[13] = world[14] = 0;
    mat4Invert(view, world);
    cascadeSpheres(camera, count, options.distance ?? 120, options.split ?? 0.75).forEach(({ center, radius }, i) => {
      const tile = this.atlas!.tiles[i];
      // Fit the slice inside the part of the map that is not fading out.
      const half = radius / this.edge[0],
        texel = (2 * half) / size,
        c = mat4Point(view, center);
      // Whole texels only: a moving camera then slides the map without changing its samples.
      c.x = Math.round(c.x / texel) * texel;
      c.y = Math.round(c.y / texel) * texel;
      c.z = Math.round(c.z / texel) * texel;
      const shifted = view.slice();
      shifted[12] -= c.x;
      shifted[13] -= c.y;
      shifted[14] -= c.z + half + back;
      mat4Multiply(tile.matrix, mat4Orthographic(projection, half * 2, 1, 0, half * 2 + back), shifted);
      this.atlas!.update(tile, casters, frame, draw);
      this.matrices.set(tile.matrix, i * 16);
      this.rects.set([tile.x / this.atlas!.width, tile.y / this.atlas!.height, size / this.atlas!.width, size / this.atlas!.height], i * 4);
      // shadowBias keeps its meaning as a dial: its default is one texel of depth.
      this.info.set([texel, ((env.shadowBias / 0.0015) * texel) / (half * 2 + back), 0, 0], i * 4);
    });
  }
  destroy(): void {
    this.atlas?.destroy();
    this.atlas = null;
    this.count = 0;
  }
}

/** Spheres around consecutive slices of the view. Their size depends only on the lens, never on where it points. */
export function cascadeSpheres(camera: Camera3D, count: number, distance: number, split: number) {
  const near = camera.near,
    far = Math.min(camera.far, Math.max(near * 2, distance)),
    k = Math.max(0, Math.min(1, split)),
    v = camera.viewMatrix,
    eye = camera.worldMatrix;
  // Squared tangent to a frustum corner.
  const corner = 1 / camera.projectionMatrix[0] ** 2 + 1 / camera.projectionMatrix[5] ** 2;
  const at = (i: number) => (i === 0 ? near : i === count ? far : k * near * (far / near) ** (i / count) + (1 - k) * (near + ((far - near) * i) / count));
  return Array.from({ length: count }, (_, i) => {
    const a = at(i),
      b = at(i + 1),
      // Equidistant from the near and far corners, or centred on the far plane when that is wider.
      depth = Math.min(b, ((a + b) * (1 + corner)) / 2),
      radius = Math.hypot(b - depth, b * Math.sqrt(corner));
    return {
      center: new Vec3(eye[12] - v[2] * depth, eye[13] - v[6] * depth, eye[14] - v[10] * depth),
      radius: Math.ceil(radius * 16) / 16,
      near: a,
      far: b,
    };
  });
}

/** Cascades follow the view of a perspective camera. Orthographic views show one scale throughout. */
export const cascadesActive = (env: Environment3D, camera: Camera3D) =>
  !!env.shadowCascades && env.shadows && camera.projection === "perspective";

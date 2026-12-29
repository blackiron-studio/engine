import type { ArtDirection3D, Outline3D } from "./art.ts";
import type { Articulation3D } from "./articulation.ts";
import { NativePhysicsWorld3D } from "./physics-native.ts";
import { createPhysics3D, type PhysicsBackend3D, type ScenePhysics3D, PhysicsWorld3D } from "./physics.ts";
import { Scene } from "../scene/scene.ts";
import type { DrawContext } from "../scene/draw.ts";
import { Node } from "../scene/node.ts";
import { Camera3D } from "./camera.ts";
import { Geometry3D } from "./geometry.ts";
import { Material3D } from "./material.ts";
import { Node3D } from "./node.ts";
import { Vec3, type Mat4 } from "./math.ts";
import { warmUpRequests, type WarmUpRequest3D } from "./warmup-queue.ts";
export class Mesh3D extends Node3D {
  outlineGroup?: string;
  outline?: Outline3D | false;
  /** WebGL2 first-person geometry drawn after the world in a reserved near depth band. */
  renderLayer: "world" | "viewmodel" = "world";
  /** Per-instance 0xRRGGBB base-color multiplier. Sharing a material still batches different tints. */
  tint = 0xffffff;
  /**
   * Per-instance opacity, multiplied with the material's. Below 1 the mesh draws blended (and casts no
   * shadow); 0 skips it. Sharing a material still batches different opacities.
   */
  opacity = 1;
  /**
   * Per-instance glow: adds the mesh's own colour (material colour × tint × texture) as emission at
   * this strength, after lighting, so it feeds bloom. 0 adds nothing. Sharing a material still batches.
   */
  glow = 0;
  /**
   * Per-instance texture window `[u, v, width, height]` applied to every map: picks a cell of an atlas
   * or a flipbook frame without a material of its own, so the meshes still batch.
   */
  readonly uvRect: [number, number, number, number] = [0, 0, 1, 1];
  /** Opt opaque scenery into a shared depth cache. Moving or replacing a caster invalidates it. */
  staticShadow = false;
  selectDetail(_eye: Readonly<Vec3>, _camera?: Camera3D, _height?: number): void {}
  castShadow = true;
  receiveShadow = true;
  /** Disable bounding-sphere frustum rejection for special procedural geometry. */
  frustumCulled = true;
  constructor(
    public geometry: Geometry3D,
    public material = new Material3D(),
  ) {
    super();
  }
}
export class PointLight3D extends Node3D {
  /**
   * Cast shadows (WebGL2 with HDR, i.e. quality "high" or "cinematic"; ignored elsewhere). A few of
   * the nearest and brightest casters get a shadow each frame, see `Environment3D.localShadows`.
   * A point light costs six shadow tiles, a spot light one.
   */
  castShadow = false;
  /** Anything closer to the light than this casts no shadow, such as the lamp's own housing. */
  shadowNear = 0.1;
  constructor(
    public color = 0xffffff,
    public intensity = 4,
    public range = 8,
  ) {
    super();
  }
}
/**
 * A cone of light. WebGL2 renders the cone at every quality and its shadow in HDR. Native hosts have
 * no cone: they light the scene as a point light at the same place.
 */
export class SpotLight3D extends PointLight3D {
  /** Where it points, in its own space: a lamp mounted on a node turns with it. */
  readonly direction = new Vec3(0, -1, 0);
  constructor(
    color = 0xffffff,
    intensity = 20,
    range = 12,
    /** Full angle in degrees inside which the light is at full strength. */
    public innerAngle = 30,
    /** Full angle in degrees at which it has faded to nothing (up to 160). */
    public outerAngle = 50,
  ) {
    super(color, intensity, range);
  }
  /** Point at `target`, given in the parent's coordinates like `position`. */
  aimAt(x: number | Readonly<Vec3>, y = 0, z = 0): this {
    if (typeof x === "number") this.direction.set(x, y, z);
    else this.direction.copy(x);
    this.direction.sub(this.position);
    this.rotation.set(0, 0, 0);
    return this;
  }
  /** Unit direction in world space as of the last world update. */
  worldDirection(out = new Vec3()): Vec3 {
    const m = this.worldMatrix,
      { x, y, z } = this.direction;
    out.set(m[0] * x + m[4] * y + m[8] * z, m[1] * x + m[5] * y + m[9] * z, m[2] * x + m[6] * y + m[10] * z).normalize();
    return out.length > 0.5 ? out : out.set(0, -1, 0);
  }
  /** Half of `outerAngle` in radians, kept within what one shadow map can cover. */
  get halfAngle(): number {
    return (Math.max(1, Math.min(160, this.outerAngle)) * Math.PI) / 360;
  }
  /**
   * The cone as a plane equation: strength is `clamp(dot(xyz, direction to the point) + w, 0, 1)²`.
   */
  cone(): [number, number, number, number] {
    const outer = (this.halfAngle * 360) / Math.PI,
      cosOuter = Math.cos(this.halfAngle),
      cosInner = Math.cos((Math.max(0, Math.min(outer, this.innerAngle)) * Math.PI) / 360),
      k = 1 / Math.max(1e-4, cosInner - cosOuter),
      d = this.worldDirection();
    return [d.x * k, d.y * k, d.z * k, -cosOuter * k];
  }
}
export interface Environment3D extends ArtDirection3D {
  /** Opt-in lens, tone curve and atmosphere. Explicit portable quality still wins. */
  cinematic?: import("./cinematic.ts").Cinematic3D;
  /** Desktop WebGL enhancements. Missing float support falls back to the portable path. */
  occluders?: { min: Vec3; max: Vec3 }[];
  /** Render the world at this fraction of the output, then temporally resolve before UI. */
  resolutionScale?: number;
  /** Single shadowed local projector in cinematic mode. Positions in world space. */
  projector?: { position: Vec3; target: Vec3; color: number; power: number; range: number; fov: number };
  quality?: "portable" | "high" | "cinematic";
  reflectionMap?: import("./texture.ts").Texture3D;
  indirectIntensity?: number;
  /** Screen-space diffuse bounce. Zero (default) avoids the additional HDR reads. */
  screenBounce?: number;
  /** Screen-space reflection weight in HDR. Defaults to 1 in cinematic and 0 in high. */
  screenReflections?: number;
  contactOcclusion?: number;
  lightShafts?: number;
  colorGrade?: number;
  temporalWeight?: number;
  windTime?: number;
  wind?: import("./weather.ts").WindField3D;
  wetness?: number;
  rain?: number;
  cascadeTarget?: Vec3;
  irradiance?: { map: import("./texture.ts").Texture3D; extent: number; gain?: number };
  ambient: number;
  ambientIntensity: number;
  groundColor: number;
  /** Direction from the world toward the sun. */
  sunDirection: Vec3;
  sunColor: number;
  sunIntensity: number;
  fogColor: number;
  /** Exponential distance fog; 0 disables it. */
  fogDensity: number;
  exposure: number;
  shadows: boolean;
  shadowMapSize: number;
  /** WebGL depth comparison filter. Linear uses one hardware-filtered lookup per pixel. */
  shadowFilter?: "smooth" | "linear";
  /** Half-width of the directional shadow volume in world units. */
  shadowExtent: number;
  shadowTarget: Vec3;
  shadowBias: number;
  /** Move the single sun map in whole texels, so its edges stop crawling when `shadowTarget` moves. */
  stableShadows?: boolean;
  /**
   * Replace the single sun map (and the cinematic near map) by 2 to 4 maps fitted to the view, for
   * large outdoor scenes. WebGL2 with a perspective camera; other views and hosts keep the single
   * map, so leave `shadowTarget` and `shadowExtent` set for them. `shadowMapSize` is per cascade.
   */
  shadowCascades?: {
    /** 2, 3 (default) or 4. */
    count?: number;
    /** How far from the camera shadows reach, in metres (120). */
    distance?: number;
    /** 0 spaces the cascades evenly, 1 logarithmically (0.75). */
    split?: number;
    /** Share of a cascade over which it fades into the next one (0.15). */
    blend?: number;
    /** How far towards the sun, beyond the view, objects still cast into it (100). */
    casterDistance?: number;
  };
  /** Budget for `castShadow` lights: spots (4 at most), point lights (2 at most), and the size of a
   * spot's tile in texels (1024; a point light uses six of half that). */
  localShadows?: { spots?: number; points?: number; resolution?: number };
}
export const defaultEnvironment3D = (): Environment3D => ({
  ambient: 0xb9d5e3,
  ambientIntensity: 0.65,
  groundColor: 0x444150,
  sunDirection: new Vec3(-0.6, 1, 0.4),
  sunColor: 0xffe6bd,
  sunIntensity: 2.6,
  fogColor: 0x728795,
  fogDensity: 0.012,
  exposure: 1,
  shadows: true,
  shadowMapSize: 1024,
  shadowExtent: 28,
  shadowTarget: new Vec3(),
  shadowBias: 0.0015,
});
export interface RenderFrame3D {
  camera: Camera3D;
  meshes: readonly Mesh3D[];
  lights: readonly PointLight3D[];
  environment: Environment3D;
  /** @internal A `warmUp3D` request waiting for the renderer. */
  warmUp?: WarmUpRequest3D;
}
export interface RenderStats3D {
  meshes: number;
  culled: number;
  triangles: number;
  drawCalls: number;
  shadowDrawCalls: number;
}
/**
 * One integrated 3D world with Blackiron's regular 2D HUD, input, saves, lifecycle, and post effects.
 * The renderer draws 3D before this scene's 2D world and overlay. Native/Canvas backends must
 * explicitly advertise support; unsupported backends report an error instead of a blank game.
 */
export class Scene3D extends Scene {
  physics3D: ScenePhysics3D | null = null;
  private rigs = new Map<Articulation3D, ((dt: number) => void) | undefined>();
  /** Built-in backend for systems that require Rapier joints and body controls. */
  get dynamics3D(): PhysicsBackend3D {
    const world = this.physics3D;
    if (world instanceof PhysicsWorld3D || world instanceof NativePhysicsWorld3D) return world;
    throw Error("Enable the built-in physics backend first");
  }
  /** Sample before the scene's single shared step and write poses back before rendering. */
  bindRig3D(rig: Articulation3D, animate?: (dt: number) => void): () => void {
    if (rig.world !== this.dynamics3D || !rig.bodies.length || this.rigs.has(rig)) throw Error("Invalid rig binding");
    this.rigs.set(rig, animate);
    return () => this.rigs.delete(rig);
  }
  private physicsEpoch = 0;
  private physicsPending: Promise<ScenePhysics3D> | null = null;
  enablePhysics3D(gravity = { x: 0, y: -9.81, z: 0 }): Promise<ScenePhysics3D> {
    if (this.physics3D) return Promise.resolve(this.physics3D);
    if (this.physicsPending) return this.physicsPending;
    const epoch = ++this.physicsEpoch;
    const pending = createPhysics3D(gravity)
      .then((physics) => {
        if (epoch !== this.physicsEpoch) {
          physics.dispose();
          throw new Error("Scene detached while initializing 3D physics");
        }
        this.physics3D = physics;
        return physics;
      })
      .finally(() => {
        if (this.physicsPending === pending) this.physicsPending = null;
      });
    this.physicsPending = pending;
    return pending;
  }
  override updateTree(dt: number): void {
    const attached = this.attachedApp;
    super.updateTree(dt);
    if (attached === this.attachedApp && this.worldStep > 0 && !this.world3D.paused && this.physics3D) {
      // Physics accepts at most 0.1 s at a time. Fast-forward and long frames take several steps.
      const steps = Math.ceil(this.worldStep / 0.1),
        step = this.worldStep / steps;
      for (let i = 0; i < steps && this.physics3D; i++) {
        for (const [rig, animate] of this.rigs) {
          if (rig.isDisposed) this.rigs.delete(rig);
          else rig.prepare(step, animate && (() => animate(step)));
        }
        this.physics3D.step(step);
        for (const rig of this.rigs.keys()) rig.sync();
      }
    }
  }
  override detach(): void {
    warmUpRequests.get(this)?.finish(false);
    this.rigs.clear();
    this.physicsEpoch++;
    this.physicsPending = null;
    this.physics3D?.dispose();
    this.physics3D = null;
    super.detach();
  }
  readonly world3D = new Node3D();
  readonly camera3D = new Camera3D();
  environment = defaultEnvironment3D();
  private readonly meshList: Mesh3D[] = [];
  private readonly lightList: PointLight3D[] = [];
  constructor(width = 960, height = 540) {
    super(width, height);
    this.world3D.name = "world3D";
    this.add(this.world3D);
  }
  collectFrame3D(gpuSkinning = false): RenderFrame3D {
    const prepare = (node: Node): void => {
      if (!node.visible) return;
      if (node instanceof Node3D) node.prepareRender3D(gpuSkinning);
      for (const c of node.children) prepare(c);
    };
    prepare(this.world3D);
    this.world3D.updateWorldTree();
    this.camera3D.updateMatrices(this.width / this.height);
    this.meshList.length = 0;
    this.lightList.length = 0;
    const eye = this.camera3D.getWorldPosition();
    const visit = (node: Node): void => {
      if (!node.visible) return;
      if (node instanceof Mesh3D) node.selectDetail(eye, this.camera3D, this.height);
      if (node instanceof Mesh3D && !node.geometry.disposed && node.material.opacity > 0 && node.opacity > 0)
        this.meshList.push(node);
      if (node instanceof PointLight3D && node.intensity > 0 && node.range > 0) this.lightList.push(node);
      for (const child of node.children) visit(child);
    };
    visit(this.world3D);
    return {
      camera: this.camera3D,
      meshes: this.meshList,
      lights: this.lightList,
      environment: this.environment,
      warmUp: warmUpRequests.get(this),
    };
  }
  override drawTree(ctx: DrawContext): void {
    if (!this.visible) return;
    if (!ctx.renderer.features.mesh3D || !ctx.renderer.render3D)
      throw new Error(`Scene3D requires a renderer with mesh3D support; ${ctx.renderer.kind} does not support it`);
    ctx.renderer.render3D(this.collectFrame3D(ctx.renderer.features.gpuSkinning === true));
    super.drawTree(ctx);
  }
}
/** Six normalized view-frustum planes; reusable outside the rendering backend. */
export function frustumPlanes(matrix: Mat4): Float32Array {
  const out = new Float32Array(24);
  for (let axis = 0; axis < 3; axis++)
    for (let side = 0; side < 2; side++) {
      const sign = side === 0 ? 1 : -1,
        offset = (axis * 2 + side) * 4;
      for (let c = 0; c < 4; c++) out[offset + c] = matrix[c * 4 + 3] + sign * matrix[c * 4 + axis];
      const len = Math.hypot(out[offset], out[offset + 1], out[offset + 2]);
      for (let c = 0; c < 4; c++) out[offset + c] /= len;
    }
  return out;
}
export function sphereInFrustum(planes: ArrayLike<number>, center: Readonly<Vec3>, radius: number): boolean {
  for (let p = 0; p < 24; p += 4)
    if (planes[p] * center.x + planes[p + 1] * center.y + planes[p + 2] * center.z + planes[p + 3] < -radius)
      return false;
  return true;
}

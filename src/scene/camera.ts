import { type Rect, clamp, damp } from "../core/math.ts";
import type { ProjectionMatrix } from "../kernel/protocol.ts";
import { type Mat, matIdentity } from "../render/types.ts";
import { type Pose, StepTrack } from "./interpolate.ts";

export interface FollowTarget {
  x: number;
  y: number;
}

/** A 2D camera: centre position, zoom, optional bounds, smoothed follow and shake. */
/**
 * How ground (x, y, z) reaches the screen. Null keeps the flat 2D world; "topDown" adds
 * height (things rise on screen) with a depth sort; "isometric" projects 2:1 diamonds; "tilt"
 * is a three-quarter view where a tile of height y*cos(angle) rises by z*sin(angle).
 */
export type ProjectionSpec =
  | { kind: "topDown" }
  | { kind: "isometric"; tile: { w: number; h: number }; /** World units per cell; defaults to half the tile width. */ cell?: number }
  | { kind: "tilt"; angle: number };

export class Camera2D {
  x = 0;
  y = 0;
  /** Height the camera looks at, in projected worlds. */
  z = 0;
  zoom = 1;
  /** Ground-to-screen projection for the world layer; null keeps the flat 2D world. */
  projection: ProjectionSpec | null = null;
  /** World-space rectangle the view is kept inside, if set. */
  bounds: Rect | null = null;
  target: FollowTarget | null = null;
  /** Follow smoothing per second; higher is tighter. 0 snaps immediately. */
  followRate = 6;
  /** Round the translation to whole pixels so pixel art stays crisp. */
  snap = true;
  /** Multiplies every shake; the App's accessibility setting drives it. */
  shakeScale = 1;
  private shakeAmp = 0;
  private shakeTime = 0;
  private shakeDuration = 0;
  private t = 0;
  shakeX = 0;
  shakeY = 0;
  private _track: StepTrack | null = null;
  private _trackShake: StepTrack | null = null;

  constructor(
    public width: number,
    public height: number,
  ) {}

  /** After a cut: draw the view where it is now rather than sweeping there (see `render.interpolate`). */
  resetInterpolation(): void {
    this._track?.reset();
    this._trackShake?.reset();
  }

  /** @internal Remember the view before (or after) a fixed step. */
  _trackStep(step: number, end: boolean): void {
    const view = (this._track ??= new StepTrack());
    const shake = (this._trackShake ??= new StepTrack());
    if (end) {
      view.end(step, this.viewPose());
      shake.end(step, this.shakePose());
    } else {
      view.begin(step, this.viewPose());
      shake.begin(step, this.shakePose());
    }
  }

  private viewPose(): Pose {
    return { x: this.x, y: this.y, z: this.z, rotation: 0, scaleX: this.zoom, scaleY: this.zoom };
  }

  private shakePose(): Pose {
    return { x: this.shakeX, y: this.shakeY, z: 0, rotation: 0, scaleX: 1, scaleY: 1 };
  }

  /**
   * @internal Take the view to draw between steps while `draw` runs, so all that asks the camera
   * meanwhile agrees with the picture, then put the real one back.
   */
  _drawBetween(draw: () => void): void {
    if (!this._track || !this._trackShake) return draw();
    const real = this.viewPose();
    const realShake = this.shakePose();
    const v = this._track.drawn(real);
    const s = this._trackShake.drawn(realShake);
    const [x, y, z, zoom, sx, sy] = [v.x, v.y, v.z, v.scaleX, s.x, s.y];
    [this.x, this.y, this.z, this.zoom, this.shakeX, this.shakeY] = [x, y, z, zoom, sx, sy];
    try {
      draw();
    } finally {
      // A value the drawing code set itself stays.
      if (this.x === x) this.x = real.x;
      if (this.y === y) this.y = real.y;
      if (this.z === z) this.z = real.z;
      if (this.zoom === zoom) this.zoom = real.scaleX;
      if (this.shakeX === sx) this.shakeX = realShake.x;
      if (this.shakeY === sy) this.shakeY = realShake.y;
    }
  }

  follow(target: FollowTarget | null, rate = this.followRate): void {
    this.target = target;
    this.followRate = rate;
    if (target) {
      this.x = target.x;
      this.y = target.y;
      this.clampToBounds();
    }
  }

  shake(amplitude: number, duration = 0.3): void {
    amplitude *= this.shakeScale;
    if (amplitude <= 0) return;
    this.shakeAmp = Math.max(this.shakeAmp, amplitude);
    this.shakeDuration = Math.max(this.shakeDuration, duration);
    this.shakeTime = this.shakeDuration;
  }

  update(dt: number): void {
    this.t += dt;
    if (this.target) {
      if (this.followRate <= 0) {
        this.x = this.target.x;
        this.y = this.target.y;
      } else {
        this.x = damp(this.x, this.target.x, this.followRate, dt);
        this.y = damp(this.y, this.target.y, this.followRate, dt);
      }
      const tz = this.targetZ() ?? (this.target as { z?: number }).z;
      if (typeof tz === "number") this.z = this.followRate <= 0 ? tz : damp(this.z, tz, this.followRate, dt);
    }
    this.clampToBounds();
    if (this.shakeTime > 0) {
      this.shakeTime = Math.max(0, this.shakeTime - dt);
      const k = this.shakeAmp * (this.shakeTime / Math.max(1e-6, this.shakeDuration));
      this.shakeX = Math.sin(this.t * 71.3) * k;
      this.shakeY = Math.cos(this.t * 53.7) * k;
      if (this.shakeTime === 0) {
        this.shakeAmp = 0;
        this.shakeX = 0;
        this.shakeY = 0;
      }
    }
  }

  /** Height of a followed node including its parents'; as last drawn, unless that was between steps. */
  private targetZ(): number | undefined {
    type Placed = { worldZ?: number; z?: number; parent?: Placed | null };
    const target = this.target as Placed;
    if (!this._track || target.worldZ === undefined) return target.worldZ;
    let z = 0;
    for (let n: Placed | null | undefined = target; n; n = n.parent) z += n.z ?? 0;
    return z;
  }

  clampToBounds(): void {
    const b = this.bounds;
    if (!b) return;
    const hw = this.width / 2 / this.zoom;
    const hh = this.height / 2 / this.zoom;
    this.x = b.w <= hw * 2 ? b.x + b.w / 2 : clamp(this.x, b.x + hw, b.x + b.w - hw);
    this.y = b.h <= hh * 2 ? b.y + b.h / 2 : clamp(this.y, b.y + hh, b.y + b.h - hh);
  }

  /** The projection as the twelve numbers the kernel takes, or null for a flat world. */
  projectionMatrix(): ProjectionMatrix | null {
    const s = this.projection;
    if (!s) return null;
    if (s.kind === "isometric") {
      const cell = s.cell ?? s.tile.w / 2;
      const k = s.tile.w / 2 / cell;
      const kh = s.tile.h / 2 / cell;
      return [k, -k, 0, 0, kh, kh, -1, 0, 1, 1, 0, 0];
    }
    if (s.kind === "tilt") {
      const c = Math.cos(s.angle);
      const sn = Math.sin(s.angle);
      return [1, 0, 0, 0, 0, c, -sn, 0, 0, 1, 0, 0];
    }
    return [1, 0, 0, 0, 0, 1, -1, 0, 0, 1, 0, 0];
  }

  /** A ground point through the projection alone (before the camera). */
  private projected(x: number, y: number, z: number): [number, number] {
    const p = this.projectionMatrix();
    if (!p) return [x, y];
    return [p[0] * x + p[1] * y + p[2] * z + p[3], p[4] * x + p[5] * y + p[6] * z + p[7]];
  }

  /** World-to-screen matrix. */
  matrix(out: Mat = matIdentity()): Mat {
    const [cx, cy] = this.projected(this.x, this.y, this.z);
    let tx = this.width / 2 - cx * this.zoom;
    let ty = this.height / 2 - cy * this.zoom;
    if (this.snap) {
      tx = Math.round(tx);
      ty = Math.round(ty);
    }
    tx += Math.round(this.shakeX);
    ty += Math.round(this.shakeY);
    out[0] = this.zoom;
    out[1] = 0;
    out[2] = 0;
    out[3] = this.zoom;
    out[4] = tx;
    out[5] = ty;
    return out;
  }

  /** World-space rectangle currently visible; under a projection, the ground rectangle around the screen's corners. */
  visibleRect(): Rect {
    if (this.projection) {
      let x0 = Number.POSITIVE_INFINITY;
      let y0 = Number.POSITIVE_INFINITY;
      let x1 = Number.NEGATIVE_INFINITY;
      let y1 = Number.NEGATIVE_INFINITY;
      for (const [sx, sy] of [[0, 0], [this.width, 0], [0, this.height], [this.width, this.height]]) {
        const [wx, wy] = this.screenToWorld(sx, sy, 0);
        x0 = Math.min(x0, wx);
        y0 = Math.min(y0, wy);
        x1 = Math.max(x1, wx);
        y1 = Math.max(y1, wy);
      }
      return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
    }
    const w = this.width / this.zoom;
    const h = this.height / this.zoom;
    return { x: this.x - w / 2, y: this.y - h / 2, w, h };
  }

  /** Ground position under a screen point, at height `z` in projected worlds. */
  screenToWorld(sx: number, sy: number, z = 0): [number, number] {
    const p = this.projectionMatrix();
    if (!p) return [(sx - this.width / 2) / this.zoom + this.x, (sy - this.height / 2) / this.zoom + this.y];
    const m = this.matrix();
    const ux = (sx - m[4]) / m[0];
    const uy = (sy - m[5]) / m[3];
    const a = ux - p[2] * z - p[3];
    const b = uy - p[6] * z - p[7];
    const det = p[0] * p[5] - p[1] * p[4] || 1e-9;
    return [(a * p[5] - p[1] * b) / det, (p[0] * b - p[4] * a) / det];
  }

  /** Screen point of a ground position, at height `z` in projected worlds. */
  worldToScreen(wx: number, wy: number, z = 0): [number, number] {
    const p = this.projectionMatrix();
    if (!p) return [(wx - this.x) * this.zoom + this.width / 2, (wy - this.y) * this.zoom + this.height / 2];
    const m = this.matrix();
    const [px, py] = this.projected(wx, wy, z);
    return [m[0] * px + m[4], m[3] * py + m[5]];
  }

  /**
   * How a world direction looks on screen, in screen pixels: the projection's linear part and
   * the zoom, without the camera's position. A flat world ignores `dz`, as its drawing does.
   */
  screenVector(dx: number, dy: number, dz = 0): [number, number] {
    const p = this.projectionMatrix();
    if (!p) return [dx * this.zoom, dy * this.zoom];
    return [(p[0] * dx + p[1] * dy + p[2] * dz) * this.zoom, (p[4] * dx + p[5] * dy + p[6] * dz) * this.zoom];
  }

  /** On-screen angle of a world direction, in radians (0 points right, positive turns down). */
  screenAngle(dx: number, dy: number, dz = 0): number {
    const [x, y] = this.screenVector(dx, dy, dz);
    return Math.atan2(y, x);
  }

  /** On-screen length of a world direction, in screen pixels. */
  screenLength(dx: number, dy: number, dz = 0): number {
    const [x, y] = this.screenVector(dx, dy, dz);
    return Math.hypot(x, y);
  }

  /** The ground offset that draws (u, v) sprite units away on screen; see `groundDeltaOf`. */
  groundDelta(u: number, v: number, forward = 0): [number, number, number] {
    return groundDeltaOf(this.projectionMatrix(), u, v, forward);
  }
}

/**
 * The ground offset (dx, dy, dz) that draws (u, v) away on screen, in sprite units (screen
 * units before zoom): where a point painted on an upright sprite, such as a muzzle, is in the
 * world. Screen-horizontal offsets slide along the ground and screen-vertical ones become
 * height (or ground depth when the projection shows no height). `forward` first moves the
 * point that many world units toward the camera, so something placed there sorts in front of
 * the figure, and the rest is solved around it. Flat: (u, v, 0).
 */
export function groundDeltaOf(p: ProjectionMatrix | null, u: number, v: number, forward = 0): [number, number, number] {
  if (!p) return [u, v, 0];
  // Toward the camera: the ground direction that raises the depth key fastest.
  const fl = Math.hypot(p[8], p[9]);
  const fx = fl > 1e-9 ? p[8] / fl : 0;
  const fy = fl > 1e-9 ? p[9] / fl : 0;
  const x0 = fx * forward;
  const y0 = fy * forward;
  const ru = u - (p[0] * x0 + p[1] * y0);
  const rv = v - (p[4] * x0 + p[5] * y0);
  // The ground axis with no screen-vertical part, pointing right on screen.
  let gx = p[5];
  let gy = -p[4];
  const gl = Math.hypot(gx, gy);
  if (gl < 1e-9) {
    gx = 1;
    gy = 0;
  } else {
    gx /= gl;
    gy /= gl;
  }
  let gu = p[0] * gx + p[1] * gy;
  if (gu < 0) {
    gx = -gx;
    gy = -gy;
    gu = -gu;
  }
  const gv = p[4] * gx + p[5] * gy;
  // Height for the rest, or the ground axis across it when height does not show.
  let hx = 0;
  let hy = 0;
  let hz = 1;
  let hu = p[2];
  let hv = p[6];
  if (Math.abs(gu * hv - gv * hu) < 1e-9) {
    hx = -gy;
    hy = gx;
    hz = 0;
    hu = p[0] * hx + p[1] * hy;
    hv = p[4] * hx + p[5] * hy;
  }
  const det = gu * hv - gv * hu;
  if (Math.abs(det) < 1e-12) return [x0, y0, 0];
  const s = (ru * hv - hu * rv) / det;
  const t = (gu * rv - gv * ru) / det;
  return [x0 + gx * s + hx * t, y0 + gy * s + hy * t, hz * t];
}

// Animated armour as pixels. A figure is a handful of solids (balls, limbs, boxes, blades) posed in
// space; the kit draws them with a depth buffer at one sample per art pixel, shades each surface in
// flat steps and adds dark lines where one part passes in front of another. Every frame is drawn
// from its own pose, so nothing is ever a rotated or scaled bitmap.

import type { Material } from "./relief.ts";
import { type Baked, Relief, clamp } from "./relief.ts";

export type V3 = readonly [number, number, number];
export type M3Like = readonly [number, number, number, number, number, number, number, number, number];

const mul = (m: M3Like, v: V3): V3 => [m[0] * v[0] + m[1] * v[1] + m[2] * v[2], m[3] * v[0] + m[4] * v[1] + m[5] * v[2], m[6] * v[0] + m[7] * v[1] + m[8] * v[2]];
const mm = (a: M3Like, b: M3Like): M3Like => {
  const o: number[] = [];
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) o.push(a[r * 3] * b[c] + a[r * 3 + 1] * b[c + 3] + a[r * 3 + 2] * b[c + 6]);
  return o as unknown as M3Like;
};
export const rotX = (a: number): M3Like => [1, 0, 0, 0, Math.cos(a), -Math.sin(a), 0, Math.sin(a), Math.cos(a)];
export const rotY = (a: number): M3Like => [Math.cos(a), 0, Math.sin(a), 0, 1, 0, -Math.sin(a), 0, Math.cos(a)];
export const rotZ = (a: number): M3Like => [Math.cos(a), -Math.sin(a), 0, Math.sin(a), Math.cos(a), 0, 0, 0, 1];

export interface Surface {
  mat: number;
  tone?: number;
  /** Keep only points where this is true, in the solid's own space scaled to -1..1. */
  keep?: (x: number, y: number, z: number) => boolean;
  /** Change the material by place on the solid. */
  paint?: (x: number, y: number, z: number) => { mat?: number; tone?: number } | null;
}

/** Model space: x forward, y up, z to the figure's right. The view turns it a little toward us. */
export class Model {
  readonly r: Relief;
  private readonly depth: Float32Array;
  private readonly part: Int16Array;
  private parts = 0;
  private readonly view: M3Like;

  constructor(
    readonly w: number,
    readonly h: number,
    /** Where the model's origin (between the feet) lands. */
    readonly ox: number,
    readonly oy: number,
    readonly scale = 1,
    yaw = 0.55,
    pitch = 0.2,
    roll = 0,
  ) {
    this.r = new Relief(w, h);
    this.depth = new Float32Array(w * h).fill(-1e9);
    this.part = new Int16Array(w * h).fill(-1);
    // Forward (+x) swings toward the viewer (+z on screen).
    this.view = mm(rotZ(roll), mm(rotX(pitch), rotY(-yaw)));
  }

  /** A model point on the canvas, with its depth (toward the viewer is larger). */
  at(p: V3): [number, number, number] {
    const v = mul(this.view, p);
    return [this.ox + v[0] * this.scale, this.oy - v[1] * this.scale, v[2] * this.scale];
  }

  private put(x: number, y: number, d: number, nx: number, ny: number, mat: number, tone: number, part: number): void {
    const i = y * this.w + x;
    if (d <= this.depth[i]) return;
    this.depth[i] = d;
    this.part[i] = part;
    this.r.m[i] = mat;
    this.r.z[i] = d;
    this.r.tone[i] = tone;
    this.r.nx[i] = nx;
    this.r.ny[i] = ny;
  }

  private joined = -1;
  private nextPart(): number {
    return this.joined >= 0 ? this.joined : this.parts++;
  }
  /** Draw several solids as one part, with no contact lines between them: cloth, horns. */
  join(fn: () => void): void {
    this.joined = this.parts++;
    fn();
    this.joined = -1;
  }

  /** An ellipsoid, turned by `rot` in model space. */
  ball(c: V3, rad: V3, s: Surface, rot?: M3Like): void {
    const part = this.nextPart();
    const [cx, cy, cz] = this.at(c);
    const k = this.scale;
    const m = rot ? mm(this.view, rot) : this.view;
    const R = Math.max(...rad) * k + 1;
    for (let y = Math.max(0, Math.floor(cy - R)); y <= Math.min(this.h - 1, Math.ceil(cy + R)); y++) {
      for (let x = Math.max(0, Math.floor(cx - R)); x <= Math.min(this.w - 1, Math.ceil(cx + R)); x++) {
        // The ray through the pixel centre, in the ball's own space (transpose = inverse).
        const px = (x + 0.5 - cx) / k;
        const py = -(y + 0.5 - cy) / k;
        const o: V3 = [(m[0] * px + m[3] * py) / rad[0], (m[1] * px + m[4] * py) / rad[1], (m[2] * px + m[5] * py) / rad[2]];
        const d: V3 = [m[6] / rad[0], m[7] / rad[1], m[8] / rad[2]];
        const A = d[0] * d[0] + d[1] * d[1] + d[2] * d[2];
        const B = o[0] * d[0] + o[1] * d[1] + o[2] * d[2];
        const C = o[0] * o[0] + o[1] * o[1] + o[2] * o[2] - 1;
        const D = B * B - A * C;
        if (D < 0) continue;
        const root = Math.sqrt(D);
        for (const t of [(-B + root) / A, (-B - root) / A]) {
          const q: V3 = [o[0] + d[0] * t, o[1] + d[1] * t, o[2] + d[2] * t];
          if (s.keep && !s.keep(q[0], q[1], q[2])) continue;
          const back = t === (-B - root) / A && D > 0;
          const n = mul(m, [q[0] / rad[0], q[1] / rad[1], q[2] / rad[2]]);
          const l = Math.hypot(n[0], n[1], n[2]) || 1;
          const ov = s.paint?.(q[0], q[1], q[2]);
          // Seen from inside a cut shell: the dark lining.
          this.put(x, y, cz + t * k, n[0] / l, -n[1] / l, ov?.mat ?? s.mat, (s.tone ?? 0) + (ov?.tone ?? 0) - (back && s.keep ? 0.45 : 0), part);
          break;
        }
      }
    }
  }

  /** A limb: balls from a to b with radii ra to rb. */
  limb(a: V3, b: V3, ra: number, rb: number, s: Surface): void {
    const part = this.nextPart();
    const A = this.at(a);
    const B = this.at(b);
    const k = this.scale;
    const n = Math.max(2, Math.ceil(Math.hypot(B[0] - A[0], B[1] - A[1]) / 1.2));
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      const cx = A[0] + (B[0] - A[0]) * t;
      const cy = A[1] + (B[1] - A[1]) * t;
      const cz = A[2] + (B[2] - A[2]) * t;
      const R = (ra + (rb - ra) * t) * k;
      const ov = s.paint?.(t * 2 - 1, 0, 0);
      for (let y = Math.max(0, Math.floor(cy - R)); y <= Math.min(this.h - 1, Math.ceil(cy + R)); y++) {
        for (let x = Math.max(0, Math.floor(cx - R)); x <= Math.min(this.w - 1, Math.ceil(cx + R)); x++) {
          const nx = (x + 0.5 - cx) / R;
          const ny = (y + 0.5 - cy) / R;
          const q = 1 - nx * nx - ny * ny;
          if (q < 0) continue;
          this.put(x, y, cz + Math.sqrt(q) * R, nx, ny, ov?.mat ?? s.mat, (s.tone ?? 0) + (ov?.tone ?? 0), part);
        }
      }
    }
  }

  /** A blade or a shaft: flat, with a light and a dark side along its ridge. */
  blade(a: V3, b: V3, width: number, s: Surface & { point?: number }): void {
    const part = this.nextPart();
    const A = this.at(a);
    const B = this.at(b);
    const dx = B[0] - A[0];
    const dy = B[1] - A[1];
    const L = Math.hypot(dx, dy) || 1;
    const ux = dx / L;
    const uy = dy / L;
    const half = (width * this.scale) / 2;
    const point = s.point ?? 0.25;
    const pad = half + 1;
    for (let y = Math.max(0, Math.floor(Math.min(A[1], B[1]) - pad)); y <= Math.min(this.h - 1, Math.ceil(Math.max(A[1], B[1]) + pad)); y++) {
      for (let x = Math.max(0, Math.floor(Math.min(A[0], B[0]) - pad)); x <= Math.min(this.w - 1, Math.ceil(Math.max(A[0], B[0]) + pad)); x++) {
        const rx = x + 0.5 - A[0];
        const ry = y + 0.5 - A[1];
        const t = (rx * ux + ry * uy) / L;
        if (t < 0 || t > 1) continue;
        const side = rx * -uy + ry * ux;
        const hw = t > 1 - point ? (half * (1 - t)) / point : half;
        if (Math.abs(side) > Math.max(0.5, hw)) continue;
        // The side whose normal turns up is the lit one.
        const up = side * ux < 0 || (Math.abs(ux) < 0.2 && side * uy > 0);
        this.put(x, y, A[2] + (B[2] - A[2]) * t + 1.5, up ? -0.35 : 0.35, up ? -0.5 : 0.5, s.mat, (s.tone ?? 0) + (up ? 0.12 : -0.14), part);
      }
    }
  }

  /** One glowing pixel, or a few, on top of whatever is there. */
  dot(p: V3, mat: number, size = 1): void {
    const [x, y, d] = this.at(p);
    const x0 = Math.floor(x);
    const y0 = Math.floor(y);
    for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) if (x0 + i >= 0 && x0 + i < this.w && y0 + j >= 0 && y0 + j < this.h) this.put(x0 + i, y0 + j, d + 40, 0, 0, mat, 0.4, 999);
  }

  bake(mats: readonly Material[], outline: string): Baked {
    const { w, h, depth, part, r } = this;
    // Contact lines: the farther part goes dark beside a nearer one.
    const cut: number[] = [];
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = y * w + x;
        if (part[i] < 0) continue;
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
          const X = x + dx;
          const Y = y + dy;
          if (X < 0 || Y < 0 || X >= w || Y >= h) continue;
          const j = Y * w + X;
          if (part[j] >= 0 && part[j] !== part[i] && part[i] !== 999 && part[j] !== 999 && depth[j] - depth[i] > 1.6 * this.scale) {
            cut.push(i);
            break;
          }
        }
      }
    }
    for (const i of cut) r.tone[i] = -2;
    return r.finish(mats, { light: [-0.42, -0.72, 0.55], contrast: 0.62, outline });
  }
}

/** Two-bone limb: from `a`, a first bone of length l1 at angle t1, then l2 at t2 (0 hangs down, positive swings forward). */
export function bones(a: V3, t1: number, l1: number, t2: number, l2: number, out = 0): [V3, V3] {
  const j: V3 = [a[0] + Math.sin(t1) * l1, a[1] - Math.cos(t1) * l1, a[2] + out];
  return [j, [j[0] + Math.sin(t2) * l2, j[1] - Math.cos(t2) * l2, j[2] + out * 0.3]];
}
export const mixN = (a: number, b: number, t: number): number => a + (b - a) * clamp(t);

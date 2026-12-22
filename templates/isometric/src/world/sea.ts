// The moving sea: deep water under everything, two nets of light drifting across each other,
// and waves that run up the painted coastline and fall back.

import { type DrawContext, Node2D } from "@blackiron-studio/engine/scene";
import { SEA_TILE } from "../art/sea.ts";
import { coastAt } from "../art/ground.ts";
import { CELL, COLS, ROWS } from "../island.ts";
import type { Daylight } from "./daylight.ts";
import { DEPTH } from "./ground.ts";

const FLAT = [1, 0, 0, 1, 0, 0] as const;

/** The part of the projected picture on screen, in its own units. */
export function viewOf(ctx: DrawContext, margin = 0): { x0: number; y0: number; x1: number; y1: number } {
  const cam = ctx.projection?.cam ?? [1, 0, 0, 1, 0, 0];
  return { x0: -cam[4] / cam[0] - margin, y0: -cam[5] / cam[3] - margin, x1: (ctx.width - cam[4]) / cam[0] + margin, y1: (ctx.height - cam[5]) / cam[3] + margin };
}

export class Sea extends Node2D {
  time = 0;
  constructor(private readonly day: Daylight) { super(); }

  override update(dt: number): void { this.time += dt; }

  override render(ctx: DrawContext): void {
    if (!ctx.projection) return;
    const view = viewOf(ctx), t = this.time, snap = ctx.pixelSnap;
    ctx.setTransform3([...FLAT], 0, 1, DEPTH.sea);
    ctx.pixelSnap = false;
    const cover = (name: string, w: number, h: number, dx: number, dy: number, o: { alpha?: number; additive?: boolean; tint?: number }) => {
      for (let y = Math.floor((view.y0 - dy) / h) * h + dy; y < view.y1; y += h) for (let x = Math.floor((view.x0 - dx) / w) * w + dx; x < view.x1; x += w) ctx.sprite(name, x, y, o);
    };
    cover("sea.deep", SEA_TILE.w, SEA_TILE.h, 0, 0, {});
    cover("sea.light", 256, 128, t * 5, t * 2.4, { alpha: 0.1, additive: true, tint: this.day.water });
    // Two sets of brushed wave crests take turns, so they seem to rise and sink.
    for (const k of [0, 1]) cover("sea.crests", 256, 128, 97 * k + t * (4 + k * 2), 41 * k + t * 1.5, { alpha: 0.12 + 0.3 * Math.max(0, Math.sin(t * 0.7 + k * Math.PI)), tint: this.day.water });
    ctx.pixelSnap = snap;
  }
}

// ------------------------------------------------------------------ surf

/** Points along the waterline in the projected picture, with the direction out to sea; `u` runs along the foam. */
interface Coast { x: number; y: number; nx: number; ny: number; room: number; end: boolean }
let coastCache: Coast[] | null = null;

/** Trace the zero line of `coastAt` (marching squares), join it into loops and space it evenly. */
function traceCoast(): Coast[] {
  if (coastCache) return coastCache;
  const G = 8, lo = -CELL * 2, cols = ((COLS + 4) * CELL) / G, rows = ((ROWS + 4) * CELL) / G;
  const at = (i: number, j: number) => coastAt(lo + i * G, lo + j * G);
  const v = new Float32Array((cols + 1) * (rows + 1));
  for (let j = 0; j <= rows; j++) for (let i = 0; i <= cols; i++) v[j * (cols + 1) + i] = at(i, j);
  const links = new Map<number, number[]>(), where = new Map<number, [number, number]>();
  // Each grid edge crossing gets an id: 2 per grid point, for the edge to the right and the edge below.
  const cross = (i: number, j: number, down: boolean): number => {
    const id = (j * (cols + 1) + i) * 2 + (down ? 1 : 0);
    if (!where.has(id)) {
      const a = v[j * (cols + 1) + i], b = v[(j + (down ? 1 : 0)) * (cols + 1) + i + (down ? 0 : 1)], t = a / (a - b);
      where.set(id, [lo + (i + (down ? 0 : t)) * G, lo + (j + (down ? t : 0)) * G]);
    }
    return id;
  };
  const link = (a: number, b: number) => { (links.get(a) ?? links.set(a, []).get(a)!).push(b); (links.get(b) ?? links.set(b, []).get(b)!).push(a); };
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
    const k = j * (cols + 1) + i, s = [v[k] > 0, v[k + 1] > 0, v[k + cols + 2] > 0, v[k + cols + 1] > 0], hits: number[] = [];
    if (s[0] !== s[1]) hits.push(cross(i, j, false));
    if (s[1] !== s[2]) hits.push(cross(i + 1, j, true));
    if (s[2] !== s[3]) hits.push(cross(i, j + 1, false));
    if (s[3] !== s[0]) hits.push(cross(i, j, true));
    for (let n = 0; n + 1 < hits.length; n += 2) link(hits[n], hits[n + 1]);
  }
  const out: Coast[] = [], seen = new Set<number>();
  for (const start of links.keys()) {
    if (seen.has(start)) continue;
    const loop: [number, number][] = [];
    for (let id: number | undefined = start; id !== undefined && !seen.has(id); id = links.get(id)!.find((n) => !seen.has(n))) { seen.add(id); loop.push(where.get(id)!); }
    if (loop.length < 8) continue;
    loop.push(loop[0]);
    let carry = 0;
    const first = out.length;
    for (let i = 1; i < loop.length; i++) {
      const [ax, ay] = loop[i - 1], [bx, by] = loop[i], px = bx - by - (ax - ay), py = (bx + by - ax - ay) / 2, len = Math.hypot(px, py);
      for (; carry <= len; carry += 8) {
        const t = len ? carry / len : 0, x = ax + (bx - ax) * t, y = ay + (by - ay) * t;
        const gx = coastAt(x + 7, y) - coastAt(x - 7, y), gy = coastAt(x, y + 7) - coastAt(x, y - 7), g = Math.hypot(gx, gy) || 1;
        // How far out the water keeps deepening: a pond's far shore must not get this shore's waves.
        let room = 4;
        while (room < 40 && coastAt(x + (gx / g) * (room + 4), y + (gy / g) * (room + 4)) > coastAt(x + (gx / g) * room, y + (gy / g) * room)) room += 4;
        out.push({ x: x - y, y: (x + y) / 2, nx: (gx - gy) / g, ny: (gx + gy) / 2 / g, room: room - 6, end: false });
      }
      carry -= len;
    }
    // Ease the directions into each other, so waves fan out around a headland instead of kinking.
    const n = out.length - first;
    for (let pass = 0; pass < 5; pass++) {
      const old = out.slice(first).map((p) => [p.nx, p.ny]);
      for (let i = 0; i < n; i++) for (const k of [0, 1] as const) {
        const m = (old[(i + n - 1) % n][k] + old[i][k] * 2 + old[(i + 1) % n][k]) / 4;
        if (k) out[first + i].ny = m; else out[first + i].nx = m;
      }
    }
    if (n) out.push({ ...out[first], end: true });
  }
  return (coastCache = out);
}

export class Surf extends Node2D {
  private time = 0;
  private readonly coast = traceCoast();
  private readonly verts = new Float32Array(this.coast.length * 24);

  override update(dt: number): void { this.time += dt; }

  override render(ctx: DrawContext): void {
    if (!ctx.projection || !ctx.renderer.drawMesh) return;
    const r = ctx.region("sea.foam"), view = viewOf(ctx, 40), v = this.verts, coast = this.coast;
    ctx.setTransform3([...FLAT], 0, 1, DEPTH.surf);
    for (let w = 0; w < 3; w++) {
      // Each wave forms offshore, quickens, runs a little way up the sand and drains.
      const p = (this.time * 0.13 + w / 3) % 1, run = 28 - 35 * Math.sin(Math.min(1, p / 0.72) * Math.PI * 0.5) + (p > 0.72 ? (p - 0.72) * 34 : 0);
      const alpha = Math.min(1, p * 5) * (p > 0.72 ? 1 - (p - 0.72) / 0.28 : 1), width = 9 + 5 * p;
      let n = 0;
      for (let i = 0; i + 1 < coast.length; i++) {
        const a = coast[i], b = coast[i + 1];
        if (a.end || a.x < view.x0 || a.x > view.x1 || a.y < view.y0 || a.y > view.y1) continue;
        const k = (i + w * 3) % 8, u0 = r.u0 + ((r.u1 - r.u0) * k) / 8, u1 = r.u0 + ((r.u1 - r.u0) * (k + 1)) / 8;
        const da = Math.min(a.room, run + Math.sin(i * 0.11 + w * 2) * 5), db = Math.min(b.room, run + Math.sin((i + 1) * 0.11 + w * 2) * 5);
        if (da > 6 && (a.room < 24 || b.room < 24)) continue;
        // The strip's lower edge leads, toward land; its lace trails out to sea.
        const ax = a.x + a.nx * da, ay = a.y + a.ny * da, bx = b.x + b.nx * db, by = b.y + b.ny * db;
        const cx = ax + a.nx * width, cy = ay + a.ny * width, dx = bx + b.nx * width, dy = by + b.ny * width;
        v[n] = ax; v[n + 1] = ay; v[n + 2] = u0; v[n + 3] = r.v1; v[n + 4] = bx; v[n + 5] = by; v[n + 6] = u1; v[n + 7] = r.v1; v[n + 8] = dx; v[n + 9] = dy; v[n + 10] = u1; v[n + 11] = r.v0;
        v[n + 12] = ax; v[n + 13] = ay; v[n + 14] = u0; v[n + 15] = r.v1; v[n + 16] = dx; v[n + 17] = dy; v[n + 18] = u1; v[n + 19] = r.v0; v[n + 20] = cx; v[n + 21] = cy; v[n + 22] = u0; v[n + 23] = r.v0;
        n += 24;
      }
      if (n) ctx.mesh(v, n / 4, { alpha: alpha * 0.9, smooth: true });
    }
  }
}

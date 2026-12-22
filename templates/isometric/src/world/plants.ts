// Plants bend from the root in one shared wind. Trees are nodes of their own, so the game can
// fade the ones that hide the hero; the hundreds of grasses, flowers and wheat are drawn by one
// Meadow node, and lean away from whoever walks through them.

import type { Region } from "@blackiron-studio/engine/art";
import { type DrawContext, Node2D, Sprite } from "@blackiron-studio/engine/scene";
import type { Plant } from "../island.ts";
import { viewOf } from "./sea.ts";

/** The wind: slow gusts that travel across the island. Everything that sways shares it. */
export const wind = {
  time: 0,
  /** 1 is a fresh breeze; the reduced-motion setting turns it down. */
  strength: 1,
  /** Sideways push at a place, about -0.4 to 1.4. */
  at(x: number, y: number): number {
    const t = this.time;
    return (0.45 + 0.5 * Math.sin(t * 0.9 - (x - y) * 0.011) + 0.28 * Math.sin(t * 2.3 - x * 0.05 + y * 0.03) + 0.14 * Math.sin(t * 5.1 + x * 0.4 + y * 0.3)) * this.strength;
  },
};

const quad = new Float32Array(24);
/** Draw a sprite with its top pushed sideways by `lean` units and its foot planted. */
export function drawLeaning(ctx: DrawContext, r: Region, scale: number, lean: number, alpha: number, tint = 0xffffff): void {
  const x0 = -r.ox * scale, x1 = (r.w - r.ox) * scale, y0 = -r.oy * scale, y1 = (r.h - r.oy) * scale, foot = (lean * y1) / y0;
  const put = (i: number, x: number, y: number, u: number, v: number) => { quad[i] = x; quad[i + 1] = y; quad[i + 2] = u; quad[i + 3] = v; };
  put(0, x0 + lean, y0, r.u0, r.v0); put(4, x1 + lean, y0, r.u1, r.v0); put(8, x1 + foot, y1, r.u1, r.v1);
  put(12, x0 + lean, y0, r.u0, r.v0); put(16, x1 + foot, y1, r.u1, r.v1); put(20, x0 + foot, y1, r.u0, r.v1);
  ctx.mesh(quad, 6, { smooth: true, alpha, tint });
}

export class Tree extends Sprite {
  constructor(plant: Plant) {
    super(plant.name, plant.x, plant.y);
    this.z = plant.z;
    this.scaleX = this.scaleY = plant.scale;
  }
  override render(ctx: DrawContext): void {
    if (!ctx.renderer.drawMesh) return super.render(ctx);
    const [, , , , sx, sy] = ctx.transform;
    if (sx < -140 || sy < -20 || sx > ctx.width + 140 || sy > ctx.height + 220) return;
    drawLeaning(ctx, ctx.region(this.sprite), 1, wind.at(this.x, this.y) * 2.6, 1, this.tint);
  }
}

export class Meadow extends Node2D {
  /** Whoever is walking through: plants nearby lean away. */
  walker: { x: number; y: number; z: number } | null = null;
  private readonly plants: (Plant & { px: number; py: number })[];
  private regions: Region[] = [];
  private atlas: unknown = null;

  constructor(plants: readonly Plant[]) {
    super();
    this.plants = plants.map((p) => ({ ...p, px: p.x - p.y, py: (p.x + p.y) / 2 - p.z }));
  }

  override render(ctx: DrawContext): void {
    if (this.atlas !== ctx.atlas) { this.atlas = ctx.atlas; this.regions = this.plants.map((p) => ctx.region(p.name)); }
    const v = viewOf(ctx, 24), w = this.walker, mesh = !!ctx.renderer.drawMesh, ground: [number, number, number, number, number, number] = [1, 0, 0, 1, 0, 0];
    for (let i = 0; i < this.plants.length; i++) {
      const p = this.plants[i];
      if (p.px < v.x0 || p.px > v.x1 || p.py < v.y0 || p.py > v.y1 + 20) continue;
      let lean = wind.at(p.x, p.y) * p.sway * 1.9;
      if (w && p.sway > 0) {
        const dx = p.x - w.x, dy = p.y - w.y, d = Math.hypot(dx, dy);
        if (d < 17 && Math.abs(p.z - w.z) < 10) lean += (dx - dy > 0 ? 1 : -1) * (1 - d / 17) * 8;
      }
      ground[4] = p.x; ground[5] = p.y;
      ctx.setTransform3(ground, p.z, 1);
      if (mesh) drawLeaning(ctx, this.regions[i], p.scale, lean, 1);
      else ctx.sprite(this.regions[i], 0, 0, { sx: p.scale, sy: p.scale });
    }
  }
}

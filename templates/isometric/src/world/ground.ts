// Lays out the painted ground: sea-level chunks flat underneath, then each raised cell's top and
// the cliff faces below it, sorted by depth with everything that stands on them. It is an
// IsoTileMap, so the game keeps heightAt, cellAt, elevationAt and the rest.

import { TileMapData } from "@blackiron-studio/engine/core";
import { BATCH3_STRIDE, type Kernel } from "@blackiron-studio/engine/kernel";
import { type DrawContext, IsoTileMap } from "@blackiron-studio/engine/scene";
import { CHUNKS } from "../art/ground.ts";
import { FACE_VARIANTS } from "../art/cliffs.ts";
import { CELL, COLS, KIND, LEVEL, ROWS, STONE, TILE, cellHash, levelAt, sunlight } from "../island.ts";

/** Depth keys far below anything that stands up: the sea, the flat ground over it, then foam. */
export const DEPTH = { sea: -40000, ground: -30000, surf: -20000 };

/** `part` is a vertical strip of the sprite, [from, to] in 0..1. */
interface Piece { name: string; x: number; y: number; z: number; bias: number; tint: number; part?: readonly [number, number] }
const STRIPS = 8;

function pieces(): Piece[] {
  const out: Piece[] = [];
  // A chunk's corner in the projected picture, turned back into the ground point that lands there.
  for (const { name, left, top } of CHUNKS) out.push({ name, x: top + left / 2, y: top - left / 2, z: 0, bias: DEPTH.ground, tint: 0xffffff });
  const half = CELL / 2;
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
    const level = levelAt(c, r);
    if (!level) continue;
    const x = (c + 0.5) * CELL, y = (r + 0.5) * CELL, wall = KIND[r * COLS + c] === STONE ? "wall" : "turf";
    out.push({ name: `top.${c}.${r}`, x, y, z: level * TILE.rise, bias: -half, tint: 0xffffff });
    for (let k = levelAt(c + 1, r); k < level; k++) out.push({ name: `${wall}.right.${Math.floor(cellHash(c, r, k + 5) * FACE_VARIANTS)}`, x, y, z: (k + 1) * TILE.rise, bias: -half + 0.5, tint: 0xffffff });
    for (let k = levelAt(c, r + 1); k < level; k++) {
      // Left faces are sunny unless something stands in the way. Shadows cross them in strips.
      const name = `${wall}.left.${Math.floor(cellHash(c, r, k + 9) * FACE_VARIANTS)}`;
      for (let i = 0; i < STRIPS; i++) {
        const at = x - half + ((i + 0.5) / STRIPS) * CELL;
        let lit = 0;
        for (const dx of [-5, 0, 5]) for (const dz of [4, 12]) lit += sunlight(at + dx, y + half + 1, k * TILE.rise + dz) / 6;
        const ch = (dark: number) => Math.round(255 * (dark + (1 - dark) * lit));
        out.push({ name, x, y, z: (k + 1) * TILE.rise, bias: -half + 0.5, tint: (ch(0.5) << 16) | (ch(0.6) << 8) | ch(0.86), part: [i / STRIPS, (i + 1) / STRIPS] });
      }
    }
  }
  return out;
}

export class IslandMap extends IsoTileMap {
  private owner: Kernel | null = null;
  private ids = -1;

  constructor() {
    super({ data: new TileMapData(COLS, ROWS, KIND.slice()), elevation: levelAt, tile: TILE, tiles: {} });
    void LEVEL;
  }

  override render(ctx: DrawContext): void {
    const k = ctx.kernel;
    if (!k) {
      // Renderers without a kernel (canvas 2D) draw the pieces back to front.
      for (const p of pieces().sort((a, b) => a.x + a.y + a.bias - b.x - b.y - b.bias)) if (!p.part || p.part[0] === 0) ctx.sprite3(p.name, p.x, p.y, p.z, { tint: p.tint });
      return;
    }
    if (this.owner !== k) {
      this.drop();
      const list = pieces(), id = k.createBatch3(list.length), d = k.batch3Data(id);
      list.forEach((p, n) => {
        const r = ctx.region(p.name), [a, b] = p.part ?? [0, 1], du = r.u1 - r.u0;
        d.set([p.x, p.y, p.z, r.w * (b - a), r.h, r.ox - r.w * a, r.oy, r.u0 + du * a, r.v0, r.u0 + du * b, r.v1, p.tint, 1, p.bias], n * BATCH3_STRIDE);
      });
      k.setBatch3Count(id, list.length);
      this.owner = k;
      this.ids = id;
    }
    ctx.batch3(this.ids, { smooth: true });
  }

  private drop(): void {
    if (this.owner && this.ids >= 0) this.owner.destroyBatch3(this.ids);
    this.owner = null;
    this.ids = -1;
  }

  override exit(): void {
    this.drop();
    super.exit();
  }
}

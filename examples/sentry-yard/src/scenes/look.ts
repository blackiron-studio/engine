// What the yard's tiles look like: which model stands on each cell. The simulation knows walls,
// bricks and crates; the picture picks a variant for each cell, so no two neighbours match.

import { CRATE, CRATE_SPLIT, BRICK, BRICK_CRACKED, PAD, RUBBLE, WALL } from "../yard.ts";
import { padLook, pick, tileAt, wallLook } from "../art/layout.ts";

/** Sprites by picture id; plain ground has none, as the floor is one painting under the map. */
export const ISO_TILES: Record<number, string> = {};
const ids = new Map<string, number>();
const idOf = (sprite: string): number => {
  let id = ids.get(sprite);
  if (id === undefined) {
    id = 100 + ids.size;
    ids.set(sprite, id);
    ISO_TILES[id] = sprite;
  }
  return id;
};
for (const k of ["a", "b", "c", "d", "e", "lamp", "gate"]) idOf(`wall.${k}`);
for (const k of ["nw", "ne", "sw", "se"]) idOf(`pad.${k}`);
for (let v = 0; v < 3; v++) idOf(`brick.${v}`);
for (let v = 0; v < 2; v++) for (const k of ["brick.cracked", "rubble.brick", "rubble.crate"]) idOf(`${k}.${v}`);
for (let v = 0; v < 4; v++) { idOf(`crate.${v}`); idOf(`crate.split.${v}`); }

/** The picture for a tile on a cell: a block's id, or the tile itself when it is only ground. */
export function lookOf(tile: number, c: number, r: number): number {
  switch (tile) {
    case WALL: return idOf(`wall.${wallLook(c, r)}`);
    case PAD: return idOf(`pad.${padLook(c, r)}`);
    case BRICK: return idOf(`brick.${pick(c, r, 3)}`);
    case BRICK_CRACKED: return idOf(`brick.cracked.${pick(c, r, 2, 1)}`);
    case CRATE: return idOf(`crate.${pick(c, r, 4, 2)}`);
    case CRATE_SPLIT: return idOf(`crate.split.${pick(c, r, 4, 2)}`);
    case RUBBLE: return idOf(`rubble.${tileAt(c, r) === CRATE ? "crate" : "brick"}.${pick(c, r, 2, 3)}`);
    default: return tile;
  }
}

// Where the yard's scenery stands, shared by the art that paints ground and light around it and
// the scenes that place it. Nothing here touches the simulation. Positions are ground units.

import { noise } from "@blackiron-studio/engine/art";
import { BRICK, CRATE, LAYOUT, LEGEND, PAD, WALL, levelsOf } from "../yard.ts";
import { CELL } from "../units.ts";

export const COLS = LAYOUT[0].length;
export const ROWS = LAYOUT.length;
export const SIZE = COLS * CELL;

/** The tile a cell starts with; off the map reads 0. */
export const tileAt = (c: number, r: number): number => (c < 0 || r < 0 || c >= COLS || r >= ROWS ? 0 : LEGEND[LAYOUT[r][c]]);
export const solidWall = (c: number, r: number): boolean => tileAt(c, r) === WALL;
export const levelAt = (c: number, r: number): number => levelsOf(tileAt(c, r));

export interface Mast {
  x: number;
  y: number;
  /** Which way the lamps face: 0 +x, 1 +y, 2 -x, 3 -y. */
  face: 0 | 1 | 2 | 3;
  /** Where the pool of light lands, and its reach. */
  tx: number;
  ty: number;
  reach: number;
  color: number;
  /** Strength of the pool. */
  power: number;
  /** Height of the base: masts stand on the wall, or on the ground outside it. */
  foot: number;
}
/** Screen height of a mast's lamps above its foot. */
export const LAMP_Z = 126;
const WARM = 0xffa75c, COOL = 0x82b4ff;
const cell = (c: number, r: number): [number, number] => [(c + 0.5) * CELL, (r + 0.5) * CELL];
const mast = (c: number, r: number, face: Mast["face"], tc: number, tr: number, reach: number, color: number, power: number): Mast => {
  const [x, y] = cell(c, r), [tx, ty] = cell(tc, tr);
  return { x, y, face, tx, ty, reach, color, power, foot: solidWall(c, r) ? 32 : 0 };
};
export const MASTS: readonly Mast[] = [
  mast(0, 6, 0, 5.5, 7.5, 200, WARM, 1),
  mast(0, 18, 0, 6.5, 19.5, 215, WARM, 1),
  mast(7, 0, 1, 6.5, 3, 175, COOL, 0.8),
  mast(17, 0, 1, 16.5, 5, 205, WARM, 1),
  mast(25.4, 11, 2, 18.5, 11, 195, COOL, 0.9),
  mast(14, 25.4, 3, 13.5, 18, 210, WARM, 0.95),
];

/** Street lamps along the road outside. */
export const POSTS: readonly { x: number; y: number }[] = [
  { x: -44, y: 470 }, { x: -44, y: 190 }, { x: -44, y: 760 }, { x: 190, y: -44 }, { x: 470, y: -44 }, { x: 740, y: -44 },
  { x: SIZE + 132, y: 200 }, { x: SIZE + 132, y: 540 }, { x: 180, y: SIZE + 132 }, { x: 520, y: SIZE + 132 },
];

/** Lamps low on the walls: a small warm glow that marks the perimeter. */
export const WALL_LAMPS: readonly { c: number; r: number; side: "x" | "y" }[] = [
  { c: 0, r: 2, side: "x" }, { c: 0, r: 13, side: "x" }, { c: 3, r: 0, side: "y" }, { c: 13, r: 0, side: "y" }, { c: 21, r: 0, side: "y" }, { c: 4, r: 16, side: "x" },
];

/** The gate in the left wall, where the marked road leaves. */
export const GATE = { c: 0, r0: 9, r1: 10 };

/** How a wall cell is dressed. */
export function wallLook(c: number, r: number): string {
  if (c === GATE.c && r >= GATE.r0 && r <= GATE.r1) return "gate";
  if (WALL_LAMPS.some((l) => l.c === c && l.r === r)) return "lamp";
  const h = noise.hash01(c, r, 5);
  return h < 0.3 ? "a" : h < 0.52 ? "b" : h < 0.68 ? "c" : h < 0.84 ? "d" : "e";
}
/** A stable pick of `n` for a cell. */
export const pick = (c: number, r: number, n: number, seed = 0): number => Math.floor(noise.hash01(c + 3, r + 7, 91 + seed) * n);

/** Which quarter of a raised pad a cell is, from its neighbours. */
export function padLook(c: number, r: number): string {
  return `${tileAt(c, r - 1) === PAD ? "s" : "n"}${tileAt(c - 1, r) === PAD ? "e" : "w"}`;
}

/** Things that cast a painted shadow and can be destroyed. */
export const breakable = (tile: number): boolean => tile === BRICK || tile === CRATE;


/** Scenery past the walls: sprite, ground position, and scale. */
export interface Prop {
  sprite: string;
  x: number;
  y: number;
  scale?: number;
  flip?: boolean;
}
export const OUTSIDE: readonly Prop[] = (() => {
  const out: Prop[] = [
    { sprite: "tower", x: -58, y: -58 },
    { sprite: "hangar", x: 330, y: -210 },
    { sprite: "hangar.side", x: -230, y: 500 },
    { sprite: "box.red", x: 560, y: -70 }, { sprite: "box.blue", x: 660, y: -64 }, { sprite: "box.stack", x: 628, y: -128 },
    { sprite: "box.blue", x: -96, y: 700 }, { sprite: "box.side", x: -84, y: 590 },
    { sprite: "tank", x: 160, y: -96 }, { sprite: "tank", x: 102, y: -110 },
  ];
  for (const p of POSTS) out.push({ sprite: "post", ...p });
  // Pines: thick beyond the buildings, thin elsewhere, none on the road from the gate.
  const clear = (x: number, y: number) => {
    if (x > -62 && y > -62 && x < SIZE + 62 && y < SIZE + 62) return false;
    if (x < 0 && Math.abs(y - (GATE.r0 + 1) * CELL) < 74) return false;
    return out.every((p) => Math.hypot(p.x - x, p.y - y) > (p.sprite.startsWith("tree") ? 34 : p.sprite.startsWith("hangar") ? 158 : 72));
  };
  for (let i = 0; i < 900 && out.length < 150; i++) {
    const x = -470 + noise.hash01(i, 1, 40) * (SIZE + 940), y = -470 + noise.hash01(i, 2, 40) * (SIZE + 940);
    const sx = x - y, sy = (x + y) / 2;
    if (Math.abs(sx) > 1250 || sy > 1040) continue;
    // Keep the near side low and sparse so nothing tall stands between the player and the yard.
    if (x + y > SIZE * 1.02 && (x > SIZE + 40 || y > SIZE + 40) && Math.min(x > SIZE ? x - SIZE : 1e9, y > SIZE ? y - SIZE : 1e9) < 150) continue;
    if (clear(x, y)) out.push({ sprite: `tree.${i % 3}`, x, y, scale: 0.8 + noise.hash01(i, 3, 40) * 0.55, flip: noise.hash01(i, 4, 40) > 0.5 });
  }
  return out;
})();

// Where things are in the courtyard, in art pixels. The rules, the painters and the scene all read
// these, so a wall that moves in the picture moves in the game.

/** The courtyard floor runs from FLOOR_TOP down to the bottom of the picture. */
export const FLOOR_TOP = 208;
export const HORIZON = 176;
export const WALL_H = 200;
export const ARENA = {
  w: 1040,
  /** Where feet may go. */
  x0: 46,
  x1: 994,
  y0: 230,
  y1: 338,
} as const;

/** Openings in the wall: centre, half width, and the height at which the point starts. */
export const ARCHES = [
  { x: 142, half: 28, spring: 66 },
  { x: 312, half: 38, spring: 62 },
  { x: 520, half: 42, spring: 62 },
  { x: 742, half: 44, spring: 66 },
  { x: 906, half: 28, spring: 66 },
] as const;
export const GATE_X = 520;
export const TORCH_X = [222, 420, 620, 852] as const;
export const BRAZIERS = [
  { x: 330, y: 246 },
  { x: 716, y: 250 },
] as const;
export const DUMMY = { x: 150, y: 272 } as const;

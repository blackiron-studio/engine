// Sentry Yard's art, all of it made in code. `art/kit.ts` is a small model renderer: soldiers,
// turrets, walls and buildings are built from solids and shaded into sprites and normal maps
// when the atlas bakes. `art/ground.ts` paints the yard's floor as one picture, the land around
// it and the floodlights' light map. `art/fx.ts` computes fire, smoke, marks, rain and icons.
// No image files.

import "./art/fx.ts";
import "./art/ground.ts";
import "./art/soldier.ts";
import "./art/turret.ts";
import "./art/world.ts";

export { CELL, TILE } from "./units.ts";

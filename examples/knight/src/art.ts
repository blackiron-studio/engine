// Everything the game draws. The knight is the example's subject: a generated sheet, imported with
// `blackiron art import` (see package.json) and loaded with one call, and the same knight as a
// cutout rig. Everything else - the courtyard, the Hollow, fire, steel and interface - is painted in
// code under art/.

import { defineRig, defineSpriteSet, defineStyle } from "@blackiron-studio/engine/art";
import "./art/world.ts";
import { FOE_CLIPS, type FoeKind } from "./art/foes.ts";
import { defineRims } from "./art/fx.ts";

// The painted art brings its own ramps, so nothing is snapped to a shared palette.
defineStyle(null);

// Frames "knight.0" … "knight.15"; animations "knight.idle", "knight.walk" (four facings),
// "knight.attack" (right, mirrored for left; fires "hit"), "knight.hurt" (held), "knight.victory",
// "knight.pickup", "knight.guard".
defineSpriteSet("knight", "assets/knight.json", { style: "none", normal: "bevel" });

// Parts "knight-rig.head", ".torso", ".arm.far" (the cape), ".arm.near", ".weapon", ".leg.far",
// ".leg.near" on the humanoid template, with the pivots the cut measured.
defineRig("knight-rig", "assets/knight-rig.json", { style: "none" });

const figures: string[] = [];
for (const kind of ["husk", "lancer", "warden"] as FoeKind[])
  for (const [clip, n] of Object.entries(FOE_CLIPS)) if (kind === "warden" || !clip.startsWith("slam")) for (let i = 0; i < n; i++) figures.push(`${kind}.${clip}.${i}`);
defineRims(figures);

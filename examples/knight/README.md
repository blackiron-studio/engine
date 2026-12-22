# Knight: Vigil

A small game around one generated sprite sheet. A knight holds a ruined courtyard from dusk to dawn
against the Hollow, empty suits of armour that ghost fire holds together. Five bells, a sword, a
shield, a quick step, a warden at the end.

| | Keyboard | Gamepad | Touch |
|---|---|---|---|
| Move | WASD or arrows | Left stick or d-pad | Drag on the left |
| Strike (three cuts in a row) | Space, J or click | A | Sword |
| Guard, and parry | Shift or K | L1 or R1 | Shield |
| Step | L or Q | B | Arrow |
| Take an ember | E | X | Flame, when one is near |
| Pause | Esc or P | Start | Pause |
| Animation lab | T, from the title or a menu | Y | Button |

A guard raised early blocks and costs a pip of poise. Raised as the blow lands, it turns the blow
back and the suit staggers, taking double damage. Red blows go through a guard, not through a parry.
Clean hits raise a multiplier; a wound ends it.

## How it is made

- `src/game.ts` is the rules, with no engine in it, in art pixels and seconds. `tests/` plays them.
- `src/art/relief.ts` and `model.ts` are a bake kit for pixel art in code. Scenery is a height,
  a material and a tone per pixel; armour is a posed model of balls, limbs and blades drawn with a
  depth buffer. Both are shaded in flat ramp steps and write normal maps, so torches light them.
- `src/art/world.ts`, `foes.ts` and `fx.ts` paint the courtyard, the Hollow, fire, steel and the
  interface. No image files but the knight's.
- `src/courtyard.ts` lays out the parallax, wall, floor and lights. `src/stage.ts` draws what
  stands on the floor, with cast shadows and a rim of light from the nearest fire.
- One art pixel is two logical units everywhere, in the world and in the interface.
- With reduced motion there is no shake, no slow motion and no drifting leaves.

## The knight

`assets/knight-source.png` is sixteen poses of a knight as an image model drew them: transparent
ground with a faint halo, pixels that wobble between four and six source pixels, poses wherever
they landed.

- `bun run import` turns it into `assets/knight.png` and `knight.json` through `blackiron art
  import`, with facings (`walk=down:4,5;up:1;left:2,6;right:3,7`), a mirrored attack that
  fires `hit` on its second frame, a held hurt pose and a hitbox. `src/art.ts` loads it with
  one `defineSpriteSet` call.
- `bun run parts` cuts frame 3 into seven parts (head, torso, cape as the far arm, sword arm,
  sword, two legs) with `blackiron art parts`, which packs them and works out the bone pivots.
  `defineRig` loads them and `new Rig2D("knight-rig")` walks, swings and falls with the
  engine's procedural clips.
- The game cuts a few more frames from the same sheet as it loads: a breath for standing poses, the
  other stride of the walk, and rim light for each side.

The Animation lab shows all of it: every imported frame with its number, the sheet's knight beside
the rig, and a suit drawn in code. Space, H, V and E play the one-shots there, the arrows turn and
walk both knights, Shift guards.

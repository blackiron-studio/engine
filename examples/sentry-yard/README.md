# Sentry Yard

An isometric shooting range that fights back. Six sentry turrets guard a walled yard. Three
of them stand on raised pads. Clear all six with a rifle, a shotgun and five grenades. Use
brick walls and crate stacks as cover until they break, and set off fuel barrels near
anything you want gone.

Run `bun run dev` here (or `bun run build` for `dist/`). It shows the combat, line of sight
and aiming modules in one small game.

## Play

| | Keyboard and mouse | Gamepad |
|---|---|---|
| Move | WASD or arrows | Left stick or d-pad |
| Aim | Mouse | Right stick (with aim assist) |
| Fire | Left click or Space | RT |
| Grenade | Hold right-click or G to aim, release to throw | Hold LT, release |
| Reload | R | X |
| Weapons | 1 rifle, 2 shotgun, Q swap | Y or RB |
| Restart / pause | T / Esc | Select / Start |

Sentries sweep a cone of light across the ground: amber while they search, red once they see you. Step into the cone where they can see
you and they turn and fire slow bolts at you. Low cover stops the bolts. You see only what
your operative sees, and the yard you have explored stays dimmed on the map. To hit a turret
up on a pad, aim at the pad, not at the floor in front of it. The reticle snaps up onto the
block under the cursor. The yard saves each time you wreck a sentry and when you quit to the
title, and Continue resumes from that save.

## What it shows

| Engine piece | Where in the game |
|---|---|
| `FogOfWar`, `visibilityField` (core) | The player's sight and explored yard, drawn as one smooth veil over the light |
| `LightLayer`, `Light2D`, normal maps | A baked map of the floodlights' pools, sight cones as real light, and lamps, shots and fires that shade every wall and figure |
| `ctx.mesh` | The fog, each sentry's cone and the operative's lamp: soft fans and veils, one draw each |
| `canSee` with heights | Sentries see over crates but not over brick walls; pads lift their eyes |
| `CombatWorld2D`, `Health`, `gridWalls` | Teams, armour, knockback, hits stopped by tiles of any height |
| `Weapon2D`, `hitscanShot` | Rifle (automatic, bloom) and shotgun (8 pellets, knockback) |
| `Projectiles2D`, `slopeTo` | Sentry bolts arc up or down to their target and hit cover in between |
| `DestructibleGrid` | Bricks crack then fall, crates split, barrels burst and chain |
| `pickGround`, `screenDirToWorld` | Mouse aim onto raised blocks; stick directions follow the screen |
| `TwinStickAim`, `AimAssist` | Mouse or stick, whichever moved last; gentle pull on a stick only |
| `Thrown2D`, `predictThrow`, `launchVelocity` | The grenade arc drawn while aiming is the path it takes |
| `Beams` | Rifle and shotgun tracers that travel from the barrel to the hit |
| `SpritePool` `align` and `stretch`, `Trails` | Sentry bolts and sparks point where they fly; bolts leave a red trail |
| `LightPool` | Muzzle and explosion flashes; bolts, fires and the sentries' eyes carry a moving glow |
| `Decals`, `IsoTileMap.surfaceAt` | Bullet holes and scorch on wall faces, crates and the ground; a broken tile takes its marks |
| `defineDirections`, `Heading`, `AnimatedSprite` turning | The operative turns through 16 views and the sentries through 32, with a short blend at each change; the legs walk the way the body moves while the torso aims |
| `definePoints`, `pointInWorld` | The muzzle flash and tracer leave the painted barrel of whichever view is showing |

`src/yard.ts` is the whole game rule set with no rendering. It runs headless in
`tests/yard.test.ts`. `src/scenes/play.ts` turns its events into sprites, sound and screen
shake. `src/units.ts` holds the tile and cell sizes the two share. That way the
simulation never loads the art.

## Art

Everything is made in code when the atlas bakes. There are no image files and no generated art.

- `src/art/kit.ts` is a small model renderer. Soldiers, turrets, walls, crates and buildings are
  built from balls, limbs, cylinders and chamfered blocks in ground units. It shades them through
  the game's isometric view with occlusion, a cast shadow, worn edges and metal, and writes a
  normal map from the same surfaces so the scene's lights shade them as it plays.
- `src/art/soldier.ts`, `turret.ts` and `world.ts` hold the models.
- `src/art/ground.ts` paints the yard's floor as one picture cut into chunks, so no slab repeats.
  Puddles are transparent: mirrored walls, lamps and figures drawn under the floor show through
  as reflections. It also paints the land outside and traces the floodlights' light map.
- `src/art/fx.ts` computes fire, smoke, marks, rain and the HUD's icons.
- `src/art/layout.ts` says where the scenery stands, for both the painting and the scenes.

`src/scenes/set.ts` builds the stage that the title and the game share, `actors.ts` the figures,
`effects.ts` the shots and blasts, and `hud.ts` the interface. With reduced motion on, the rain
thins out, the camera stops leaning and drifting, and shock rings, steam and flicker are off.

`blackiron build` bakes the atlas once (4088 pixels wide, about 10 MB packed). `dev` paints it at
each load, which takes a few seconds.

## Validation

`bun test` here runs 29 tests:

- The simulation: spotting, cover, barrel chains, raised targets, grenade prediction, saves.
- The scenes headless: the art, the title, retiling, the grenade arc, fog writes, the end card.
- The shot effects: tracers and bullet holes, bolts with a trail and a light, and a broken
  tile clearing its own marks.
- Turning: a half turn passes through the views in between, blends, and fires from the
  painted barrel.

## Not included

There is one yard and one enemy type. Sentries do not move, flank or hear you.

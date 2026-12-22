# Highground

Blackiron's 2.5D example and starter: a small storybook island in late-afternoon sun. Walk its terraces, hop up ledges, find thirty sun coins, throw crates to use as steps, and watch the day turn to dusk as the coins come in. Everything you see is painted in TypeScript when the atlas is baked. There are no image files.

- **WASD / arrow keys / left stick / D-pad:** move relative to the screen. Stick travel controls speed with a radial deadzone.
- **Space:** jump; gamepad A also works.
- **Click:** throw a crate onto a land cell. Crates are one level high: hop onto them to reach higher ledges.
- **Escape:** pause and settings.
- **R:** restart; gamepad Y also works.
- **Touch:** drag on the left to move, Jump on the right, tap elsewhere to throw a crate.

`bun run dev` starts the game, `bun run build` creates the browser build and `bun test` runs the checks.

## Where things are

| File | What it holds |
|---|---|
| `src/island.ts` | The island as plain data: terrain, coins, plants, buildings, paths, lamps, named places and the sun. Start here to make it yours |
| `src/art.ts`, `src/art/*` | The painters: `ground`, `cliffs`, `nature`, `buildings`, `folk`, `sea`, `fx`, `ui` |
| `src/world/scenery.ts` | Builds the living island for any scene; the title and the game both use it |
| `src/world/*` | `ground` lays out the painted pieces, `sea` moves water and surf, `plants` bend in the wind, `life` has animals, islanders, boats and the mill, `folk` poses the puppets, `daylight` runs the afternoon, `effects` has dust and sparkles |
| `src/scenes/play.ts` | The game: movement, jumping, coins, crates, saving |
| `src/scenes/hud.ts`, `src/look.ts` | The HUD pieces and the interface kit |
| `src/scenes/title.ts` | The title over the real island |

## Making it yours

- **A new island:** change `ISLAND_SEED` for new terrain, then move the hand-placed lists under it (`BUILDINGS`, `FIELDS`, `PATHS`, `MOSAICS`, `LAMPS`, `PLACES`, …). The painting, its shadows, the chart and the coins follow by themselves. Old saves from another seed start afresh.
- **Another look:** the ground's palette is at the top of the colour section in `art/ground.ts`, the hours of the day in `world/daylight.ts`. `SUN` in `island.ts` sets the direction and length of every baked shadow.
- **A new person:** add an outfit to `FOLK` in `art/folk.ts` and give them a place in `Islanders` in `world/life.ts`.
- **Less of it:** every line in `Scenery`'s constructor can be deleted without breaking the game.
- **A smaller atlas:** the ground is about two thirds of the atlas (about 2048 × 3800). Set `DENSITY` in `art/ground.ts` to 1.5 to halve its share.

## How it works

**The ground is one picture.** `art/ground.ts` knows where every texel lies on the island, so it can blend sand into grass, wet the beach, wear paths and cast the shadows of trees, houses and terraces over everything. The picture is cut into flat chunks for sea level and one diamond for each raised cell, and `IslandMap` (an `IsoTileMap`) draws the pieces in one depth-sorted batch.

**The light is a multiply.** `Skylight` tints the whole world with the hour's colour, lays drifting cloud shadows over it and adds pools of lamplight at dusk.

**The hero is a puppet.** Head, body, arms, legs and scarf are separate sprites, posed each frame from speed, height and mood. Walking, running, jumping, falling, carrying and cheering blend into each other and work in every direction.

**Height is made readable** by lit lips on every edge, warm left faces and cool right ones, a ring and contact shadow that stay on the ground during a jump, a long shadow that slides away with height, and chevrons over a ledge that one jump can reach.

## Game rules worth keeping

- Jump input has a 120 ms buffer and a 100 ms coyote window. Shadows, the ring and the camera follow the surface below, not the hero in the air.
- Only trees and buildings that cover the hero fade; everything keeps its true depth.
- Coins lie only where the hero can reach them with one-level jumps, without crates.
- The seed, collected coins, crates, player position, explored cells and effect random state are saved. Older count-only saves keep their total by retiring that many coins.
- The reduced-motion setting calms the wind and holds the title's camera still.

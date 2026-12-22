# Wisp Hollow

A 2D lantern adventure through a sleeping forest. Gather embers, step aside when a wisp turns red, and wake the wood place by place until the morning.

Run `bun run dev` here, or `bun run gallery` from the engine. WASD/arrows, gamepad or touch move the lantern keeper. Hold the pointer to walk. Escape pauses, M toggles sound, and K cycles the keeper, the rig, the imported sheet and the painted hero for comparison.

## The run

- Six places stand around the moon shrine, linked by paths: a ruined chapel, a moonlit clearing, an old mill on the stream, a hollow oak, a mushroom ring and a firefly marsh.
- Every ember lights the nearest dark lantern on the paths and leaves flowers where it lay. Three brought to the shrine heal one heart, give three seconds of protection (wisps shrink back) and wake the sleeping place nearest to the last ember: its lights, flowers and creatures, and one more layer of the music.
- Six places awake bring the dawn. Walk on afterwards and the count goes on without an end.
- A wisp close to the keeper turns red and draws its line on the ground for 0.65 seconds before it lunges. The line stops following for the last quarter of a second, so one step aside is enough. The compass marks wisps nearby in red.
- Streams and pools can be waded, a little slower. Bridges are dry.

## How it is made

Everything is painted in code; nothing is downloaded. A shipped build carries the finished atlas, so the painters (`src/art.ts`, `src/art-places.ts`, `src/brush.ts`) load only where that atlas is missing.

| File | What |
|---|---|
| `src/places.ts` | The map as plain numbers: places, paths, stream, pools, lamps. The rules and the scenery both read it |
| `src/game.ts` | The rules, pure and seeded |
| `src/scenery.ts` | What stands, flows and lives there. Still things are records drawn in y order by one node (`Woods`), with wind, canopies that thin out over the keeper and grass that leans away |
| `src/scenes/hollow.ts` | The whole wood, shared by the title, play and the end of a run |
| `src/audio.ts` | Sounds, a tune in four stages, and three loops worked out in code (brook, crickets, chapel) placed in the world |

The lantern throws a soft shadow from every trunk, post and stone near it. Lamps, wisps and windows are mirrored in water as broken dabs of light. Shafts of moonlight, mist sorted between the trees and near leaves that pass faster than the ground give depth.

With the system's reduced-motion setting on, nothing shakes, flickers or sways and the camera keeps still on the keeper. No light in the game flashes more than three times a second either way.

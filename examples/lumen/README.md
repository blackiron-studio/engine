# Lumen Salvage

Play as Pip, a fox courier with a five-joint tail and simulated scarf. Add `?studio=1` to the browser URL to open [Character Studio](../../docs/CHARACTERS.md). Drag to turn Pip, combine motions and expressions, or step through the animation. **Play Lumen** returns to the game title.

A 3D courtyard adventure in a drowned water garden at the end of a golden afternoon. The title shows the garden as it was. Press Enter and the light drains out of it: recover six energy cores, avoid the two wardens and return to the central beacon. Each core wakes its own part of the garden: a tree flowers, the falls run, a spring fills its channel to the sundial, lanterns light, koi and lotuses return, and the sun comes up a step.

Everything except the clockwork bird (`assets/sunbird.glb`, an animated Blender model) is modelled in code:

| File | Holds |
| --- | --- |
| `src/game.ts` | The rules: movement, jump, dash, cores, wardens. No rendering |
| `src/main.ts` | The scene: play, the hour of the light, cameras, moments |
| `src/garden.ts` | Flagstones, pools and channels, arcades, moon gate, beacon, and `Awakening`, which grows and lights things as cores return |
| `src/landscape.ts` | Terrain, lagoon, waterfall, woods, mountain layers |
| `src/flora.ts` | Leaf clumps, trees, cypresses, wisteria, flowers, lotuses |
| `src/patrol.ts`, `src/courier.ts` | The wardens and Pip |
| `src/fx.ts`, `src/hud.ts`, `src/sky.ts`, `src/kit.ts` | Effects, interface, painted sky, shared mesh and texture tools |

Techniques worth copying: opaque leaf geometry shaded by a painted gradient, so no alpha testing is needed; tree shadows cast by separate sun-facing leaves parked towards the sun, so crowns can sway and fade while their shadows stay still and cached; one still 2048 shadow map over the courtyard in play and fitted cascades in the free camera; `warmUp3D` behind the title. Try `?quality=cinematic` or `?quality=portable`. See the [graphics guide](../../docs/GRAPHICS.md).

Press **F** during play to pause the mission and explore the streamed meadows. Fly with WASD, turn with Q/E and change altitude with Space and Shift. Press F again to resume. **G** changes weather. For the waterside view, open the game with `?quality=high&explore=1&weather=blossom` and press Enter. See [Detailed worlds](../../docs/DETAILED-WORLDS.md).

Run `bun run dev` here, or `bun run gallery` from the engine. WebGL2 is required for the 3D renderer.

- WASD/arrows or touch stick: move relative to the camera.
- Space or touch UP: jump over wardens. A warden's eye narrows and turns red and its shell lifts before it rushes; the chevrons on the ground show where it goes.
- Shift or touch DASH: dash with a 1.7-second cooldown; solid cover still blocks movement.
- Q/E: orbit the camera.
- V: switch between perspective 3D and orthographic 2.5D.
- Escape: pause/resume. Enter starts the game and restarts after completion.

Three hits return the courier to its starting point; recovered cores are retained for the current run. Wardens walk a fixed ellipse and rush three times a lap, always slower than Pip runs. The final screen starts a fresh run. Reduced motion skips the camera glide, the camera drift and the shake. Rules are deterministic and tested separately from rendering. Ground movement uses Blackiron's reusable swept-circle controller; jump and objective rules remain game code. This is planar gameplay with real 3D rendering, not a general 3D physics solver.

# Lumen Salvage

Play as Pip, a fox courier with a five-joint tail and simulated scarf. Add `?studio=1` to the browser URL to open [Character Studio](../../docs/CHARACTERS.md). Drag to turn Pip, combine motions and expressions, or step through the animation. **Play Lumen** returns to the game title.

A 3D courtyard adventure combining procedural scenery with an animated Blender model. Recover six energy cores, avoid the patrol drones and return to the central beacon. Each recovered core lights a permanent channel on the sundial. The flowering trees thin when they obscure the courier.

The courtyard streams an animated clockwork bird from `assets/sunbird.glb`. Look for wind in the flowering branches, ripples in the shallows and the pilot’s simulated scarf. Try `?quality=cinematic` for full effects or `?quality=portable` to reduce GPU time. See the [graphics guide](../../docs/GRAPHICS-0.26.md).

Press **F** during play to pause the mission and explore the streamed meadows. Fly with WASD, turn with Q/E and change altitude with Space and Shift. Press F again to resume. **G** changes weather. For the waterside view, open the game with `?quality=high&explore=1&weather=blossom` and press Enter. See [Detailed worlds](../../docs/DETAILED-WORLDS.md).

Run `bun run dev` here, or `bun run gallery` from the engine. WebGL2 is required for the 3D renderer.

- WASD/arrows or touch stick: move relative to the camera.
- Space or touch UP: jump over patrols.
- Shift or touch DASH: dash with a 1.7-second cooldown; solid cover still blocks movement.
- Q/E: orbit the camera.
- V: switch between perspective 3D and orthographic 2.5D.
- Escape: pause/resume. Enter starts the game and restarts after completion.

Three hits return the courier to its starting point; recovered cores are retained for the current run. The final screen starts a fresh run. The example demonstrates Scene3D, primitive geometry, per-instance tint, shared materials, hierarchy animation, ground rings, lighting/shadows, both camera modes, pooled mesh effects, camera shake, canvas UI, synth audio and action input. The opening panel and HUD leave the arena readable; core recovery, patrol contact, landing and dash have distinct feedback. Rules are deterministic and tested separately from rendering. Ground movement uses Blackiron's reusable swept-circle controller; jump and objective rules remain game code. This is planar gameplay with real 3D rendering, not a general 3D physics solver.

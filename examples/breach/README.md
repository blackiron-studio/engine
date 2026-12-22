# Signal Breach

A single-player 3D FPS inside an offshore relay station. Defeat three security waves and reboot three relays to restore the signal. Built with Blackiron's reusable first-person input, capsule controller, weapon, combat, projectile and navigation systems.

The station stands in a night storm: work lamps throw shadowed pools of light on a wet steel deck, the reactor core lights the middle, and storm glass looks out on the sea, the other rigs and the lightning. Desktops run the `high` tier with reflections. `?quality=cinematic` adds shadows from the reactor core and explosions and ambient occlusion, at a higher cost; `?quality=portable` is the light tier that phones use. See the [graphics guide](../../docs/GRAPHICS.md).

The title compiles shaders and uploads the drones behind it ("Preparing"). Starting early is allowed and only skips the wait. With the system's reduced-motion setting on, there is no lightning flicker, camera shake or view punch.

Press **G** during play to change weather. Use `?weather=clear` for a dry start. See [Detailed worlds](../../docs/DETAILED-WORLDS.md).

Run `bun run dev` here, or `bun run gallery` from the engine. This first release targets desktop browsers with WebGL2. Click **Enter the station** to request mouse capture. If the browser cannot capture the mouse, hold the **right mouse button and drag to aim**, and **left-click to fire** (including while aiming). Chrome supports the normal unrestricted FPS mouse controls. Press Enter to start with keyboard aiming; click the game to attempt capture or activate the mouse fallback.

| Control | Action |
|---|---|
| Mouse | Look while captured |
| Left mouse / J | Fire |
| WASD | Move |
| Shift | Sprint |
| Space | Jump |
| 1 / 2 | Pulse rifle / scattergun |
| R | Reload |
| E | Reboot a nearby relay after clearing its security wave |
| Escape | Release capture and pause |
| F1 | Control settings |
| Arrow keys | Keyboard aiming fallback |
| M | Mute |
| Backtick | Engine/game diagnostics |

Sensitivity, inverted vertical look, field of view, forward/jump rebindings and best score persist on the device. A relay restores 30 integrity and ammunition. Drones fire visible projectiles that can be dodged or blocked by cover. The west/east galleries have climbable stairs; the service ramp uses a triangle-mesh collider. Relays must be reached at their actual elevation.

Everything seen and heard is made in code: no image, model or sound file is loaded. Guns, drones and the station are modelled with the engine's `ShapeBuilder3D` (bevelled extrusions and lathes) plus tubes, and the gloved hands are meshed from a distance field. Shots, impacts, drone bolts, explosions and smoke are `Effects3D` sprites from one atlas, with `LightPool3D` flashes and a blast light (it casts shadows in the cinematic tier). Drones lose armour plates as they are hurt, then break into their parts through `Debris3D`. Sounds are rendered to samples while the title shows, placed in the world, and explosions duck the storm and the score.

There is no sun: lamps and the sky's fill light everything, and rain is left out over the gallery roofs. Every pixel inside a lamp's range pays for it, in its cone or not, so lamps hang close to what they light, and dry surfaces stay rougher than the cut-off for screen reflections. Draw calls also cost, so the static station is merged by area and material, small parts share one swatch-sheet material (`trim`), and a drone draws as one model until it breaks up. Internal rendering is 1280×720, avoiding an automatic 4× pixel workload on Retina displays; canvas UI still fits the browser viewport.

- `src/level.ts`: station collision layout, relays, wave composition and weapon definitions.
- `src/station.ts`: the architecture, cover, lamps, relay consoles and the rigs at sea.
- `src/guns.ts`, `src/drones.ts`: the weapons and hands, and the two drones with their armour.
- `src/sculpt.ts`: the modelling kit (tubes, placed slabs, distance-field solids, finishes).
- `src/surfaces.ts`: painted materials, decals, lettering, the storm sky and the reflection map.
- `src/presentation.ts`: gives each finish its material, hangs the lights and moves what moves.
- `src/fx.ts`: the effect recipes. `src/storm.ts`: lightning. `src/sound.ts`: synthesised sound and its mix.
- `src/hud.ts`, `src/overlay.ts`, `src/touch.ts`: the desktop HUD and menus, the shared crosshair and damage marks, and the touch layout.
- `src/main.ts`: mission, enemy behaviour, gun motion and input bindings.
- `src/game.test.ts`: scene lifecycle, modal input and actual ramp traversal.
- [Engine FPS documentation](../../docs/FPS.md): APIs, scope, evidence and limitations.
- [3D effects](../../docs/EFFECTS3D.md): the sprites, flashes, debris, springs and shape builder it uses.

This is a compact complete arena mission, not a large campaign. Mouse capture requires browser/user-gesture support. On phones and tablets the HUD, title and menus use a touch layout (`src/touch.ts`: text of 11 pt or more, 44 pt targets) with a move stick, a look stick under the right thumb and Fire, Jump, Reload, Swap and Pause buttons; it is checked headless with `blackiron screens` and `src/phone.test.ts`, not yet on a real device, and the project's targets do not include iOS or Android. There is no networking, native FPS export, HRTF audio or general navmesh in this release. Gamepad action bindings exist but physical controller validation is outstanding.

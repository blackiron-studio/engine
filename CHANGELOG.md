# Changelog

## Unreleased — A small download for painted art

**New**

- `"render": { "webp": true }`, with `compress`: computers download smooth art as WebP and compress it for the GPU in a worker as it loads. Savate's art went from 54 MB to 14, and from 22 to 6 before the first fight, with the same texture memory. Phones and native builds are unchanged ([docs/HD-ART.md](docs/HD-ART.md)).

**Changes to check when upgrading**

- Run `bun install` in the engine folder before building a game with `webp`: the encoder is a new package, `@jsquash/webp`.

## 0.34.1 — Art downloads that recover (2026-12-29)

**New**

- `app.artProgress(...groups)`: how far along art groups are, from 0 to 1, for a loading bar. In a web build it follows the bytes that have arrived ([docs/HD-ART.md](docs/HD-ART.md)).

**Fixed**

- One failed download of a build's ready-made art made the game fetch all its source pictures instead, often hundreds, and hold them uncompressed. A lost connection or a busy server is now tried again, five times over about eight seconds. The source pictures remain the last resort, with a warning that says so. This covers the art read at start as well as loading groups.

## 0.34.0 — Art by level, two players and rollback (2026-12-28)

Removes the limit that all 2D art had to fit one texture, and fills the gaps that stood in the way of a two-player game with large painted art.

**New**

- Several texture sheets: art that does not fit one 4096 × 4096 texture goes on to the next, up to 64. Games need no change, and those that fit one sheet keep exactly the layout they had.
- Loading groups: define a level's art inside `assetGroup("harbour", …)` and load it with `app.useArt("harbour")`. The old level's art leaves memory first. Builds pack each group into files of its own ([docs/HD-ART.md](docs/HD-ART.md)).
- `"render": { "compress": true }` ships smooth art as BC7 or ETC2, a quarter of the texture memory. `"mipmaps": true` keeps smooth art clean when it is drawn small. Pixel art stays exact under both.
- Controllers by number: `Gamepad1A` and `Gamepad2A` next to the plain `GamepadA`, `playerActions` to bind a set of actions per player, `input.lastPad` for joining, and one stick per controller in the browser ([docs/MULTIPLAYER.md](docs/MULTIPLAYER.md)).
- Rollback play: `RollbackSession` with input delay, prediction, correction, levelling of the two clocks and desync checks, and `Match` with `MatchRooms` for a relay server with room codes, reconnection and rematches. `blackiron relay` runs one.
- `Skin2D` and `ctx.mesh` take a `material`: hit flash, dissolve, outline and silhouette on bent art.
- Smaller builds: a game ships only the engine modules it uses. The example games lose 28 to 53 KB of compressed code each, and load less than they did on 0.33.0.

**Fixed**

- Light on sprites with normal maps was wrong when the sprite was mirrored, turned or bent: a fighter facing left was lit from the wrong side.
- The controls menu could not capture controller buttons in the browser.
- `Sprite` nodes drew high-resolution art with hard pixel edges unless told otherwise. They now filter it the way it was defined, as the guide says; pixel art stays crisp. Set `sprite.smooth = false` for the old look.
- An iPhone with two controllers let go of everything held when either was switched off, and two controllers released each other's buttons.
- Android games lost their normal maps on returning from the background.
- Canvas 2D drew sprite pools and node batches from the wrong place in the atlas.
- App icons picked from high-resolution art were cut from a corner of it.
- Film grain, and the `dissolve` material, could draw parts of the screen black on some drivers, because their noise took the sine of very large numbers at medium precision. Both now use another noise; the grain looks the same, and a half-dissolved sprite has other holes.
- Bloom, grading and the final picture used medium-precision coordinates, which cannot name every pixel of a phone screen over 2048 pixels wide.
- The physics and audio Wasm files came out different on every machine, and held the build machine's folder names. They no longer hold any, and CI can reproduce them.
- On Windows a request that ran out of time was reported as a network error instead of `"timeout"`.
- Skinned 3D characters did not move on the native hosts: every one stood in its resting pose, and Lumen Salvage's fox had no arms or legs.
- A native 3D scene of more than about 400 separate objects crashed on Windows, where each took five of Direct3D's 2,048 sampler slots. Objects with the same textures now share theirs.
- On Windows a GPU needing more than a second a frame let unfinished frames pile up until the same slots ran out, and the game closed. Native games now wait once three frames are unfinished.
- `WorldStream3D`, which loads 3D worlds in cells, needed a browser: on the native hosts it threw, and Lumen Salvage did not start.
- After a lost WebGL context the renderer freed objects of the old one, with warnings.

**Changes to check when upgrading**

- Lit games whose art makes up for the mirrored light, by flipping the light or painting two versions, should stop doing so.
- `Atlas` has `sheets`; `atlas.data` and `atlas.normals` are those of the first. A region's `u0` and `u1` pass 1 on later sheets: their whole part is the sheet. Shaders and tools that read them must take it off.
- `defineSprite` art over the limit no longer throws when it can go on another sheet. `bakeAtlas({ maxSheets: 1 })` keeps the old error.
- Scenes that override `onKey` now hear controller buttons in the browser as well, as they did natively.
- Kernel stream version 6: rebuild native hosts together with the game.

## 0.33.0 — Hardening, local shadows, a sound mixer and rebuilt examples (2026-12-22)

A full review of the engine: about 95 defects fixed, nearly all with a test that failed first (`tests/audit-*.test.ts`), then the largest gaps it found.

**New, all opt-in**

- Local shadows: `SpotLight3D`, and `castShadow` on spot and point lights, share one depth atlas with a fixed budget (4 spots, 2 points). Lights over still scenery redraw nothing. WebGL2 at high and cinematic quality; other tiers and native light without the shadow ([docs/GRAPHICS.md](docs/GRAPHICS.md)).
- Sun shadows: `environment.shadowCascades` (2–4, blended) for perspective cameras, and `stableShadows` for a single map that does not crawl.
- `warmUp3D(scene, …)` compiles shaders and uploads resources before play. Revealing a room went from 50–88 ms to about 3.5 ms.
- A sound mixer: `audio.play` returns a handle (stop, fade, volume, pitch, pan, position), with buses, voice limits, priorities and ducking ([docs/AUDIO.md](docs/AUDIO.md)). The native hosts cannot yet change a sound once it has started.
- Render interpolation: `"render": { "interpolate": true }` draws between fixed steps on 90, 120 and 144 Hz screens ([docs/INTERPOLATION.md](docs/INTERPOLATION.md)).
- `FocusGroup` can move focus in the direction pressed (`directional: true`), and lists scroll to the focused row.

**Fixed, the ones players would notice**

- Saves: a reply that is not a save list (a wifi login page) no longer makes cloud sync delete local saves. A damaged slot index no longer shows good saves as empty. Two devices saving at once no longer lose one silently. A server fault no longer signs players out.
- Input: a cancelled touch no longer presses the button under it. Keys and touches no longer stick after a tab switch, a text field or Command on macOS. Dragging a list no longer presses its rows.
- One exception in a frame no longer freezes the game for good.
- Sound: starting music no longer ignores the master volume, and web audio stops while the tab is hidden and returns after an interruption.
- 3D: shadow caching works for glTF materials without `doubleSided`; see-through meshes sort correctly in orthographic views; crossfades into held poses blend; scaling a skinned character to 0 no longer throws.
- 2D and UI: rotated sprites and tall text no longer vanish at the screen edge; emoji are not cut in half; reused menus and confirm dialogs work; text drawn before its web font loads is redrawn.
- Reduced motion: games follow the system's setting from the start (web and iOS). The player's own choice in the settings still wins.

**Faster**

- Grid paths about 2.5–9 times, y-sorted sprites 1.6 times, native text 2 times, large embedded glTF files 5 times. Turning back to a room not seen for a while no longer uploads its textures again (22–67 ms).

**Examples, rebuilt with art made in code**

- Vigil (`examples/knight`, was a test page), Sentry Yard, Highground, Lumen Salvage, Signal Breach, Lowline, Tidekeep and Wisp Hollow. Each keeps its phone and tablet layouts and has new tests.

**Changes to check when upgrading**

- `Scene.onPointerUp` also fires when a press that began on the world ends over a control.
- glTF materials marked OPAQUE now ignore the alpha of their base colour.
- `Peer` closes connections that send more than 1 MiB in one message (`maxMessageLength`).
- Fractional `Rng` seeds give a new sequence. Integer and text seeds are unchanged.
- Custom service providers must throw `unauthorized` when a session is dead.
- Unused GPU resources are kept longer below 128 MB.
- iOS hosts must be rebuilt to report reduced motion.

## 0.32.4 — Art direction (2026-12-20)

This cumulative 0.32 release delivers five areas of [reusable rendering controls](docs/ART-DIRECTION.md).

- Lighting supports soft diffuse bands, ramps, tinted shadows, material overrides and independent rim and specular controls.
- Colour grading includes trilinear LUTs, fixed palettes, configurable channel precision, ordered or blue-noise dithering, grain and display simulation.
- Depth and normal contours support groups, individual objects, visible highlights and silhouettes behind cover.
- Contact shadows and ambient occlusion work independently of reflections. Local fog volumes and retained drifting particles add atmosphere.
- Five profiles, a browser tuning panel and a standalone Tidekeep benchmark demonstrate the controls. Explicit render scaling also works in portable WebGL2 and native wgpu.

New effects are opt-in. Rebuild native hosts with the matching kernel before enabling extended material settings. Older mesh packets remain readable.

## 0.31.1 — Temporal stability (2026-12-12)

- Stabilized fine details in stationary WebGL2 HDR views with paired subpixel samples and per-pixel motion rejection. Moving cameras use smaller offsets and reproject onto the unjittered history grid.
- Added [FXAA and explicit anti-aliasing controls](docs/CINEMATIC.md#anti-aliasing). Existing temporal settings still work. Stationary TAA uses eight extra bytes per output pixel.
- Added pixel checks for static edge coverage, moving objects, camera pans and switching between TAA, FXAA and no AA.
- Increased the Tidekeep gallery timeout on software-rendered CI workers while retaining full resolution and the same playthrough.

## 0.31.0 — Cinematic rendering (2026-12-12)

- Added [per-scene cinematic settings](docs/CINEMATIC.md) and strategy, portrait, landscape and action presets. Existing scenes retain their defaults.
- Added depth-based focus for perspective and orthographic WebGL2 HDR cameras. The lens reads sharp temporal history before the HUD is drawn.
- Added height fog, distance haze, directional sun scattering, tone curves and scene bloom overrides for WebGL2 and native wgpu. Portable and native rendering skip camera depth blur and TAA.
- Added a bounded bevel cache, detailed Tidekeep geometry and scene presets in Tidekeep, Lumen Salvage and Signal Breach.
- Added WebGL and native pixel checks for focus, atmospheric lighting and tone mapping.

## 0.30.1 — Temporal anti-aliasing (2026-12-12)

- Reduced ghosting on newly exposed surfaces in the WebGL2 HDR renderer. The temporal resolve rejects out-of-view history, fades mismatched depths and checks previous colours against the current pixel and its four neighbours. The default temporal weight remains 0.74.
- Added a WebGL pixel regression for a moving object and a backdrop with similar encoded depths. Fast movement can still shimmer because reprojection uses camera motion.

## 0.30.0 — Dynamics and deformation (2026-12-12)

- Added [articulation and deformation](docs/DYNAMICS.md) to the shared 3D API, including ragdolls, animation blending, distance-based suspension, local marks, serializable mesh edits, material responses and supported fracture graphs.
- Extended the Rust Rapier bridge with joint and motion commands. Added an offline lab for the browser.

- Added [Tidekeep](examples/tidekeep/README.md), a single-player fantasy RTS with settlement building, group orders and a scrollable 3D battlefield. The optional Pearl Isles game includes detailed ships and an interactive fleet viewer.

## 0.29.0 — Lighting, geometry and asset tools (2026-12-12)

- Added dynamic patch radiosity, optional HDR diffuse gathering and refined screen-space reflections.
- Added skin, hair and fabric shading on WebGL2 and native wgpu, with additional skin diffusion in WebGL2 HDR.
- Added streamed static geometry pages, meshlet construction and GPU visibility tests with indirect drawing.
- Added WebGPU particle simulation, a standalone Render Lab and a hardware compute check.
- Added named glTF material replacement, scanned PBR inputs, height displacement and BVH motion binding. See the [rendering guide](docs/RENDERING-0.29.md) for usage and backend limits.

## 0.28.0 — Characters and animation (2026-12-12)

- WebGL2 now skips stationary joint uploads and updates the changed span of each bone texture. CPU deformation remains available.
- Added motion states with interruptible crossfades and timed events, two-bone rig controls, named glTF morph targets and procedural blend shapes.
- Added constrained cloth, damped springs and pooled billboard particles for sparks, rings and mist.
- Lumen Salvage features Pip, a playable fox courier, and an interactive [character studio](docs/CHARACTERS.md). Signal Breach adds wind-driven steam.

## 0.27.0 — Detailed worlds (2026-12-12)

- Generate shared mesh detail levels for static scenery and select them by projected screen size.
- Added instanced grass variation, gusts, local bending, weather transitions, triplanar terrain, water depth fields and projected decals. Blended surfaces preserve underlying HDR normals.
- Added native wgpu wind and wave motion with the existing packet format.
- Added cell retention, centre-first scheduling and streaming statistics. Lumen now streams meadow cells around a free camera. Signal Breach adds rain, worn markings and wet surfaces.
- See [Detailed worlds](docs/DETAILED-WORLDS.md) for controls, API examples and backend coverage.

## 0.26.0 — Cinematic rendering and scene authoring (2026-12-12)

- Added optional High and Cinematic WebGL2 presets with HDR, clustered lighting, temporal accumulation, ambient occlusion and grading. Cinematic adds layered shadows, a projector, shafts and reflections. Existing scenes default to Portable.
- Added distance-based detail, asynchronous cell streaming, opaque box culling, wind and water materials, texture compression, Blender export and optional gzip model loading.
- Added GPU skinning, CPU morph targets, animation transitions and graphs, two-bone IK and flexible strips.
- Extended the editor with materials, lights, prefabs, diagnostics and standalone HTML export.
- Updated Lumen Salvage, Signal Breach, Wisp Hollow, Lowline and Highground. See the [graphics guide](docs/GRAPHICS-0.26.md) for performance tradeoffs and platform boundaries.

## 0.25.0 — Richer showcases and lighter web startup (2026-12-12)

- Web builds split optional physics into a separate module. Keep all generated JavaScript files under assets when deploying. Single-file web and native bundles remain self-contained.
- Prebaked atlases now carry rigs, hitboxes, animation timing, events and points. The manifest, color pack and normal pack share a content hash. Rebuild the page and packs together. Run `bun run check:gallery` to test all 13 packaged games.
- WebGL allocates focus surfaces and normal attachments on demand, tracks memory more fully and skips unchanged UV uploads during skinning. Mesh3D.staticShadow opts opaque scenery into a light-space cache.
- Native hosts can advertise mesh protocol 2 for compact repeated transforms. Older hosts retain protocol 1. NavigationGrid3D.search reports the visit budget separately from an unreachable goal.
- Store.loadResult reports migration, invalid and future data. The desktop host refuses writes to unreadable saves. The audio callback reuses a bounded command queue.
- Wisp Hollow has a shrine blessing, Lumen Salvage a six-channel sundial, Lowline a rainy city with an optional record delivery, Signal Breach illuminated gantries and Highground a working windmill. Highground and Crate Yard have touch movement. Tactics uses the application seed.

## 0.24.0 — Layouts that follow the screen (2026-11-28)

Four things other engines have for small screens and we did not.

- **A tablet tier.** `ui.tabletPoints` is the points-per-unit floor on tablets (touch screens 600 points across or more), next to `ui.minPoints` for phones.
  - An iPad shows a desktop design at 0.92 points per unit, so 9-unit text comes out at 8 points. `"tabletPoints": 1.2` grows the UI there by 1.3.
  - Phones keep `minPoints`; desktops are never grown.
- **Anchors that stretch.** `Anchor` takes `x: "stretch"` and `y: "stretch"` (edge to edge, less `safe` and the insets), `wFrac` and `hFrac` (a fraction of the screen), `minW`, `maxW`, `minH`, `maxH`, and `onLayout(w, h)` to lay the children out when the size changes.
- **Text that fits.**
  - `Label` takes `maxWidth`: wider text shrinks to fit, down to `minScale` (0.7), and is cut with "…" past that. `overflow: "ellipsis"` cuts without shrinking. `fitScale` says how much it shrank.
  - A `Button`'s label does the same inside the button, so a long label never draws over its edges.
  - `ellipsize(text, maxWidth, measure)` is exported.
- **The system's text size.** `app.screen.systemTextScale` is the size the player chose in the system settings: Dynamic Type on iOS (native and Safari), the browser's default font size elsewhere on the web. It is clamped to 0.8–2.
  - `Settings` multiplies its own text size by it, so `app.accessibility.textScale` and the theme font follow, also when it changes while the game runs.
  - `"ui": { "systemText": false }` turns it off. Device presets take `textScale` to try it.
  - Not reported yet by the Rust host (Android, desktop), where it stays 1.
- `TouchControls` takes a `font` for its button labels (the default bitmap face is 8 points on a phone) and reports its buttons as tap targets, so the screens check measures them.
- Every example is laid out for phones and tablets: Wisp Hollow, Signal Breach, Lowline, Lumen Salvage, Sentry Yard, Knight and the bench. Each grows its UI with `ui.minPoints`, keeps text at 11 points and taps at 44, and shows touch controls on touch screens; Signal Breach, Lowline and Sentry Yard gained them. Laptops look as before. Each has a phone test.

## 0.23.2 — The engine's own UI on phones (2026-11-26)

What the Backlane, Moonhorde and Lanternwatch phone passes had to work around, now in the engine.

- Touch screens start in touch mode: `app.input.lastDevice` is `"touch"` from the first frame on a phone or tablet, and on `emulateDevice`. Hints and prompts no longer show key names before the first tap. A key or a controller still switches them; leaving an emulated phone goes back to keys.
- The engine's own UI sizes itself in the `ui` layer's units, so it follows `ui.minPoints` and `fitUI`:
  - `HintLayer` centres and wraps in `uiWidth` and sits above the home bar using `uiInsets`;
  - the menu dim covers the whole screen, even under a letterboxed `fitUI`, and the menu panel is clamped to the UI size;
  - `VirtualSticks` and `TouchControls` read touches in UI units, so their zones, rest positions and `size` grow with the HUD;
  - tooltips stay inside the UI.
- New scene helpers:
  - `scene.toUI(x, y)` turns a pointer or touch position into `ui` units;
  - `scene.inUI(node)` and `scene.areaOf(node)` give the size and insets of the layer a node draws in.
- Menus on small screens:
  - Rows are at least 44 points tall on touch screens (they were 44 units, 35 points on a phone). An explicit `rowHeight` is still used as given.
  - When the rows are taller than the screen, they flow into side-by-side columns, evened out. The settings menu fits an iPhone SE held sideways. Left and right move between the columns, except on sliders.
  - Rows the menu made itself are resized when the screen changes.
  - `rowWidth` keeps 20 units clear of each edge, including an explicit `width`.
- `Row` and `Column` take `wrap` (the longest a line may run) and `lineGap`; `lines` says how many lines the last layout used.
- Sliders leave room for their widest value plus half the knob, so "100%" no longer overlaps the knob with a large font.
- The screen audit:
  - It tells UI text from scenery. Text drawn in the world layer, or with the new `scenery: true` text option, is scenery: street signs, map labels.
  - `smallText` and `ok` count UI text only. Small scenery is listed in `smallWorldText`, and each entry in `text` has a `layer`.
  - `blackiron screens` shows small scenery as a note, not as a failure.
  - `scene.reportTarget(name, x, y, w, h)` reports a tap target a game draws itself, in `ui` units, from `render`. `auditScreen` measures it with the controls, and `blackiron screens` flags it when it is off screen. `scene.reportedTargets` lists the last frame's.
  - `blackiron screens` waits a second (`frames:60`) before the title shot, so titles that fade in are measured.

## 0.23.1 — Scenes keep their own `screen` (2026-11-26)

- The scene's screen getter is now `scene.screenInfo`; `app.screen` is unchanged.
  - Games often keep their menu state in a scene field called `screen`. On 0.23.0 such a scene failed to typecheck (Lanternwatch's `screen: "title" | "play"`).
- A test covers a scene with its own `screen` field.

## 0.23.0 — Small screens (2026-11-26)

- `app.screen` and `scene.screen` describe the physical screen:
  - size in points, pixel ratio and safe-area insets;
  - whether touch is the main input, and the orientation;
  - `sizeClass` (phone, tablet, desktop) and `compact` (short side under 600 points);
  - `pointsPerUnit`, how large one logical unit shows.
  - Touch comes from `(pointer: coarse)` on the web and from the native hosts (iOS, and the Rust host on Android and iOS), which now report `touch` with the screen.
  - Scenes get `onResize` when only the screen changes, even if the logical size stays the same.
- `ui.minPoints` in blackiron.json grows each scene's `ui` layer on small screens until one UI unit shows at least that many points:
  - `ui.maxScale` caps it (2);
  - `uiWidth` and `uiHeight` shrink to match, so anchors and rows follow;
  - desktops and iPads stay at 1;
  - scenes that set `ui.scale` themselves or call `fitUI` keep control.
  - 0.8 is the recommended value (14-unit text at 11 points or more).
- Safe area:
  - `scene.uiInsets` gives the insets in UI units, and `scene.safeRect` the part of the UI clear of the notch and home bar.
  - `Anchor` gains `safeArea: true`, which adds the inset on the edges it is anchored to.
- Devices:
  - `DEVICES` and `devicePreset()` cover the iPhone SE, iPhone 15, iPhone 15 Pro Max, a small Android phone, iPad mini, iPad, a laptop and a desktop, each with insets for both orientations.
  - `app.emulateDevice(name | preset | null)` switches device at run time.
  - `createTestApp({ device })` and `App.create({ device })` start on a device.
  - `?device=iphone-15` on the dev server shows the device outline and its insets.
- Measuring:
  - `app.auditScreen()` reports every piece of text and every control with its size in points.
  - It flags text under `ui.minTextPoints` (11) and, on touch screens, targets under `ui.minTouchPoints` (44).
- `blackiron screens` runs the game headless on several devices (by default the iPhone SE, iPhone 15, iPad and a laptop):
  - it saves a screenshot at each `shot:` step and measures text, touch targets and controls off screen;
  - it writes `report.json` and an `index.html` contact sheet;
  - `--strict` fails the run when anything is too small.
  - `scripts/shoot.ts` uses the same runner and takes `--device`.
- `legibleScale(pointsPerUnit, minPoints, maxScale)` is exported for games that size things themselves.
- Signal Nine now uses `scene.screen` and `legibleScale` instead of reading the window and the native host. Its phone tests run on `createTestApp({ device })`.
- Tests: `tests/screens.test.ts` (8 tests).
- See [docs/SCREENS.md](docs/SCREENS.md).

## 0.22.0 — 3D effects (2026-11-22)

- `Mesh3D` gains per-instance `opacity`, `glow` and `uvRect`, next to `tint`:
  - `opacity` multiplies the material's; a mesh below 1 draws blended, and 0 skips it.
  - `glow` adds the mesh's own colour as emission, so it feeds bloom.
  - `uvRect` is the texture window the mesh shows (u, v, width, height).
- Blended meshes batch: after the back-to-front sort, neighbours with the same geometry, material and flags draw as one instanced call. The same holds on WebGL2 and on the native wgpu renderer:
  - The tint is now RGBA, with new glow and texture-window instance attributes.
  - The native uniform packet grew to 180 floats, and there is an instanced blended pipeline.
- `Effects3D` pools 3D effect sprites:
  - Kinds are `billboard`, `streak` (stretched along the motion, optionally never longer than the path flown) and `flat` (lying on a normal).
  - Over its life a sprite moves through one to three colours, a size curve and a fade in and out.
  - It takes gravity, drag, spin and glow, and can follow a node.
  - `decal` puts long-lived marks in their own ring.
  - `EffectHandle3D` supports `moveTo`, `opacity` and `free`.
  - When the pool is full, sprites that end by themselves are reused first.
  - Sprites face the scene's camera as the frame is drawn, and all of them draw in one call.
- `EffectAtlas3D` packs effect textures painted in code into one image:
  - `standard()` holds glow, dot, smoke ×3, fire ×2, star ×2, flame, ring, scorch and streak.
  - `standardEffectCells` and custom painters extend it.
  - `apply` points any mesh at a cell.
- `LightPool3D` keeps a few point lights for flashes with a falloff curve, optionally riding a node. When all are busy, the light closest to finished gives way.
- `Debris3D` launches a part out of its model, keeping its pose and scale:
  - The part tumbles and falls, bounces off the level through a ray cast (or a flat floor) and scrapes to rest.
  - Emitters let it trail smoke or fire. `onStep` and `onBounce` are hooks.
  - It sinks away at the end of its life. At capacity the oldest piece goes.
- `Spring` (core) is a damped spring on one number:
  - `kick`, `step(dt, target)`, `reset`, `settled` and `Spring.critical`.
  - It is stepped in slices of at most 6 ms, so it moves the same at any frame rate.
- `FirstPersonLook`:
  - `punch(pitch, yaw)` kicks the view, and `land(speed)` dips the eye. Both settle in `update(dt)`.
  - `apply` adds both to the camera, and `viewForward()` gives the punched direction.
  - `forward()`, the aim, is unchanged.
- `ShapeBuilder3D` builds hard-surface parts in one material:
  - `box`, `extrude` (side, plan or front outlines) and `lathe`, with rim bevels, cut or smoothed corners and placement.
  - `build()` returns body and edge-strip geometry, and `buildOne()` merges them.
  - `arcPoints` and `mirrorOutline` help draw outlines.
- `eulerFromBasis` turns an orthonormal basis into `Node3D` Euler angles.
- Signal Breach:
  - The guns, drones and props are modelled with `ShapeBuilder3D` (`src/models.ts`).
  - Its effects are recipes on the new APIs (`src/fx.ts`): muzzle flashes and smoke, tracers, impacts and scorches, drone charges, bolts and muzzle flashes, damage smoke, and explosions that break drones into burning debris.
  - Recoil, sway and hit jolts are springs, and the view punches and dips.
  - Its effects are seeded.
- Tests:
  - `tests/effects3d.test.ts` (17 tests).
  - A WebGL2 check: 242 sprites in one draw, with glow and the texture window checked by pixel.
  - A native batching test.
- See [docs/EFFECTS3D.md](docs/EFFECTS3D.md).

## 0.21.0 — Turning (2026-11-22)

- `defineDirections(name, { views, mirror, deadZone })`:
  - Each painted view names the screen angle it faces; views need not be evenly spaced.
  - With `mirror`, each view also shows flipped at π − its angle.
  - `pickDirection` picks the nearest view, with a dead zone (4° by default) so an angle on a boundary never flickers.
  - `screenAngleOf` turns a world facing into a screen angle through a projection.
- `defineDirectionalAnimation(name, { directions, frames, fps, loop, hold, events, fallback })`:
  - Frames are given per painted view.
  - Views without frames fall back along a chain of animations (`viewFrames`).
- `definePoints` and `pointOf`: named points per sprite frame, in sprite units from the origin.
- `Heading` (core): turns toward a target at a limited rate.
  - The same result at any frame rate.
  - Fast catch-up when far behind.
  - Keeps its turning direction for targets straight behind.
  - `timeToFace`, `towards` and `snap`.
- `AnimatedSprite`:
  - `heading` and `turn` select the view through the layer's projection.
  - `blend` (60 ms) fades the old view out over the new one, just in front in depth.
  - `direction`, `blending` and `refreshView()`.
  - `point(name)` and `pointInWorld(name, forward)` give named points after mirroring.
  - `face(x, y)` also turns the heading.
  - Four-way sprite sets are unchanged.
- `Camera2D.groundDelta` and `groundDeltaOf`: the world offset and height that draw at a screen offset from a sprite.
- Sentry Yard:
  - The operative and the sentries use direction sets and turn instead of snapping between eight views.
  - The operative walks on a directional animation.
  - The muzzle flash and the tracer leave the painted barrel.
  - It has 19 tests.
- See [docs/TURNING.md](docs/TURNING.md).

## 0.20.0 — Shot effects (2026-11-22)

- `SpritePool` takes `align: "velocity"` and `stretch` as pool defaults or per spawn:
  - The kernel turns each node along its velocity as drawn, through the projection, every frame.
  - It lengthens the node by `1 + speed * stretch`.
  - New node word `STRETCH` (29) and flag `ALIGN` (256) carry these, with the same results in the WebAssembly, native and TypeScript kernels. The kernel binaries were rebuilt. `KERNEL_VERSION` is unchanged because older streams leave both at zero.
- `Camera2D.screenVector`, `screenAngle` and `screenLength` return a world direction (with height) as it appears on screen.
- `Beams` draws glowing strips between two world points at their own heights:
  - A core over a glow, emissive and additive.
  - Cut into segments that each sort at their own depth.
  - Whole beams fade and thin over their life; travelling sections move from A to B.
  - Handles support `move`, `free` and `alive`.
- `Trails` draws keyed, tapered ribbons from the last positions pushed:
  - Width, colour and alpha change along the trail, by age and distance.
  - A trail retracts once its key stops being pushed.
- `LightPool` sits inside a `LightLayer` and holds a fixed number of lights:
  - `flash` lights die along a curve.
  - `track` lights follow something and fade once untracked.
  - When full, the dimmest light gives way.
- `Decals` keeps marks in a ring that stay and then fade:
  - Marks lie on the ground or stand on wall faces, squashed by the projection.
  - Rotation and size can be random, from a seed.
  - Marks sort with the tile they lie on.
  - `freeCell` and `freeWhere` remove marks.
- `IsoTileMap.surfaceAt` turns a hit point and face normal into the cell and the point snapped onto that face or top, and reports whether the map draws the face.
- Sentry Yard uses all of them:
  - Travelling rifle and shotgun tracers.
  - Bolts that point where they fly, with trails and a red glow.
  - Muzzle and explosion flashes.
  - Bullet holes and scorch marks on walls, crates and the ground; a broken tile takes its marks with it.
  - The ambient light is a little dimmer and post brightness raised to match, so flashes have room to brighten. Its tests went from 15 to 18.
- See [docs/EFFECTS.md](docs/EFFECTS.md).

## 0.19.0 — Combat, line of sight and aiming (2026-11-22)

- Line of sight in core (`core/sight.ts`):
  - `castGridRay`: a grid DDA with heights and corner rules.
  - `canSee`: range, cone and eye heights.
  - `visibilityField`: symmetric shadowcasting with cones and heights.
  - `inSightCone`.
  - `FogOfWar`: visible and explored cells. It reports only the cells that changed and saves the explored cells as a short string.
- New `@blackiron-studio/engine/combat` module:
  - `Health`: armour pool, resistances by damage kind, grace window.
  - `CombatWorld2D`: teams, traces against targets and walls (with height ranges), damage events, knockback, explosions with falloff and wall shelter, chain blasts on the world clock, `nearestEnemy`. `gridWalls` and `physicsWalls` supply the walls.
  - `Weapon2D`: frame-rate-independent fire with a per-shot age; automatic, semi-automatic, burst, pellets, spread, bloom, recoil, magazines, reload, buffered pulls; seeded spread.
  - `Projectiles2D`: pooled, swept projectiles with `slope` for shots up or down onto ledges; `hitscanShot` and `slopeTo`.
  - `DestructibleGrid`: damage stages, broken tiles, resistances, explosive tiles, change events, save and load, over any tile map's `get`/`set`.
  - Aiming: `pickGround` (height-aware cursor picking), `screenDirToWorld`, `TwinStickAim`, `AimAssist`.
  - Throws: `Thrown2D` at a fixed 1/120 s step with bounces and rest, plus `predictThrow`, `launchVelocity` and `heightField`. A predicted arc matches the real throw at any frame rate.
- Sentry Yard (`examples/sentry-yard`): an isometric example game built on all of the above, with fog of war, sentry cones, cover, breakable bricks and crates, chaining barrels, grenades and mouse or gamepad aim. Its art is painted in code. It has 15 tests.
- Not included yet: perception, AI movement, an encounter director, decals, triggers and interactables. See [docs/COMBAT.md](docs/COMBAT.md).

## 0.18.0 — Networking and player services (2026-11-19)

- `platform.net`: WebSockets and HTTP requests on every host behind one interface. Web and Bun use `WebSocket` and `fetch`; the Rust host (desktop and Android) uses tungstenite and ureq on rustls with bundled roots; iOS uses URLSession. Native answers arrive through `__blackiron.net`.
- `LoopbackNet`: a client and a server in one process with seeded latency, jitter, retransmission delay and disconnects, on a manual clock. `HeadlessPlatform.net` is a loopback, so tests reach only the servers they set up.
- Realtime helpers: `Channel` (typed JSON messages, request/reply, reconnection with backoff, send queue, heartbeat with latency and server-clock estimate), `Peer` for the server's end, `ClockSync`, `SnapshotBuffer` and `InputBuffer`.
- Player services behind a pluggable `ServiceProvider`: `Identity` (silent guest sign-in, account linking, switching, sign-out, deletion, session renewal) and `CloudSaves` (stores stay synchronous and offline-first; changes upload in the background and newer saves come down, with a conflict policy). `App.services` exists when `blackiron.json` has a `services` block; `cloud: true` mirrors every store.
- Providers: `mock` (in memory), `http` (the reference protocol) and `apteva` (Apteva Games v2 player API: guest players and versioned saves). `registerProvider` plugs in any other backend.
- Reference player service: `blackiron services` runs it; `createServiceHandler` mounts it elsewhere. It stores only hashes of secrets and tokens, rotates refresh tokens, and verifies Apple and Google identity tokens with `oidcVerifier`.
- Sign in with Apple on iOS (`ios.signInWithApple`), supplying the identity token to `identity.link("apple")`.
- `blackiron dev --server <script>` runs a game's own server beside the dev server.
- Projects fail to load when `cloud` is on without `services`, when `services.url` is missing, malformed or cleartext to a non-local host, or when the `apteva` provider has no `game`. Android exports request INTERNET when `services` or `network` is set.
- `VERSION` now matches the package version (it had been left at 0.13.0).
- Not included: Google sign-in sheets, Sign in with Apple outside iOS, and an Android device build of the networking code. See [docs/SERVICES.md](docs/SERVICES.md).

## Unreleased (folded into 0.18.0)

- Web builds prebake the atlas: `blackiron build` paints every sprite once and ships `assets/atlas.json` with packed RGBA (`atlas.pack`, PNG's up filter under gzip, exact texels), and the page loads it instead of painting at boot. A stamped id ties atlas and bundle; a missing, stale or undecodable atlas falls back to painting. Single-file exports and the dev server still paint live.
- `App.create` resolves imported images only when it has to paint the atlas.
- Release versions may have one to three integer parts ("1", "1.0", "1.0.0"), matching Apple's marketing-version format, so a build can match an App Store version such as "1.0" exactly.
- Depth of field post effect (`post.focus`, `focusBand`, `focusY`): a half-size blurred copy of the world is mixed in away from a horizontal focus band, on WebGL2 and the native wgpu renderer; the UI stays sharp.

## 0.17.1 (2026-10-14)

- Fix oversized native icon sprites wrapping into adjacent rows; safely downscale to fit while preserving pixel-art enlargement.
- Support dedicated native PNG artwork through `ios.iconFile`, with smooth resizing and opaque compositing outside the gameplay atlas.
- Fail on missing explicit icon sources and support an explicit iOS export-compliance declaration.

## 0.17.0 — Blackiron Engine (2026-10-09)

- Rename the CLI, configuration, imports, scene schemas, generated directories, runtime globals, native hosts, Swift framework, Android JNI and C/Wasm ABI together.
- Add `blackiron migrate`: preview by default, explicit application, complete source backups, cache archival, stale-preview/conflict checks and rollback on write failure.
- Preserve explicit and implicit application identities, release metadata and game save keys during migration. Desktop hosts import existing saves into Blackiron storage once, retaining the originals.
- Build each iOS framework inside its own staged export so concurrent game exports cannot replace a shared framework.
- Remove legacy command and import aliases. Rebuild the shipped Wasm kernels against the canonical ABI.
- Document source pinning and generic Code/Deploy/Games integration without coupling the engine to a build provider.

## Generic iOS export contract (2026-10-08)

- iOS exports accept version, build-number, bundle-ID, team-ID and signing overrides without changing saved configuration. Shared export metadata resolution validates inputs before building or replacing output.
- Exported plists reference Xcode marketing/build settings so archive-time version overrides reach the final binary. Signing is explicit: external, automatic or unsigned; simulator runs remain unsigned.
- Each iOS export includes a portable `blackiron-export.json` manifest with engine identity, project/scheme paths and export defaults. No build-provider variables, credentials or publishing behavior are part of the engine.
- Added export contract regressions and a macOS acceptance command that relocates a real export, builds a simulator app and unsigned device archive, and checks their final identity/version values.

## Post-0.16 engine hardening (2026-09-23)

- Native 3D meshes use 4× MSAA on adapters that support multisampled RGBA8 color, resolve and Depth32, with a single-sample fallback. The 3D pass resolves before 2D/UI composition. The macOS CI run includes a GPU readback test for partially covered edges.
- Compatible consecutive opaque native meshes share an indexed instanced draw, including their shadow pass. Transparent meshes retain ordered individual draws; a hardware GPU readback test checks two independent instance colors.
- glTF textures preserve independent U and V wrap modes and all six core minification filters in WebGL2 and native rendering. Mip chains are generated on both hosts; invalid native sampler values are rejected instead of silently accepted.
- The local 3D scene editor can pick a visible mesh, edit its position, rotation and scale, and Shift-drag it on a horizontal plane. Edits are undoable document changes; Escape cancels a drag.
- Local CI passed 15 jobs and 405 Bun tests on Apple M1 Pro. Browser/native content comparison passed with hardware-only native GPU selection; a four-minute browser soak passed with 120 restarts and stable estimated allocation. See [the current upgrade evidence](docs/ENGINE-HARDENING-2026-09-23.md) for scope and remaining gaps.

## UI layout and theme hardening (2026-09-23)

- Settings sliders now use one measured label column and the same track geometry for
  drawing and pointer input; their fonts and columns update when text size changes.
  Pause and settings menus use an opaque content panel so underlying scenes do not
  visually collide with their controls.
- Existing panels, labels and buttons now follow theme changes while keeping explicit per-widget styling; buttons can use themed nine-slice skins for their normal, hover, pressed and disabled states.
- Fitted UI anchors use design coordinates and recalculate their fit when a scene attaches to the real viewport. Sprite bounds participate in container layout, focus skips unavailable controls, and pointer hit tests use current UI transforms before the first draw.
- Scroll containers measure sprite bounds and update child transforms as soon as their position changes, so pointer hit tests do not wait for a draw.
- Nine-slice corners shrink to fit narrow frames and buttons; frame slice caches refresh when the atlas, sprite or inset changes.
- `auditUILayout(scene)` in the testkit reports visible controls outside the fitted viewport, overlapping controls and invalid hit-target sizes. It respects hidden ancestors and scroll clipping and supports exemptions for intentional overlap.
- The local CI pipeline passed all 14 jobs on this Mac, including Rust, browser GPU, native FPS, exports and native goldens. The final TypeScript and Bun suite checks were rerun after the diagnostic additions.

## Native persistence fix (2026-09-13)

- Rust hosts return storage write/removal failures to the platform adapter, so `Store.save()` reports false to games.
- Save files are written to a temporary sibling and renamed only after a complete write; failed replacement preserves the prior in-memory snapshot and file.
- Existing void-returning hosts remain compatible. This change does not add disk-failure acknowledgment to iOS UserDefaults.
- Covered by native adapter tests, Rust storage failure/retry tests, and a private consumer game's macOS process-restart acceptance.

## Lowline city example

- Added Lowline as a fifth core example: a procedural 2D coastal city with walking, drivable cars, traffic, pedestrians, police pursuit, a courier mission and free roam.
- Added reusable `ArcadeVehicle2D` and `ArcadeWorld2D` APIs for top-down driving, static collision, sliding and actor separation.
- Added city browser regression coverage and included the example in the gallery, local/hosted CI configuration and reproducible web builds. Desktop web scope is documented in the example.


- Fixed Signal Breach mouse controls in embedded browsers without pointer capture: right-drag aiming, left-click firing and buffered short clicks. Added reusable pointer-event fallback and chorded-button regression coverage.

## 0.15.0 — Signal Breach and reusable FPS systems

- Added Signal Breach, a browser FPS with a procedural relay station, two weapons, three security waves, elevated routes, relays, pause/settings and complete win/lose/restart flows.
- Added FirstPersonLook, PointerLockInput, CharacterController3D, CombatWorld3D, Weapon3D, Projectile3D, NavigationGrid3D and camera-relative stereo audio helpers.
- Added a WebGL2 viewmodel depth layer, beveled cuboids, dependent physics cleanup and particle pool disposal. Locked pointer events no longer enter the canvas UI.
- Added mission/GPU, capsule/combat, lifecycle and isolated browser-input tests; added the fourth game to reproducible builds and the gallery.
- See [FPS scope and evidence](docs/FPS.md), including browser input verification and remaining device limits.

## 0.14.0 — Content and native 3D foundation

- Reference-counted resource caches/scopes, robust teardown and faithful Aseprite trim/rotation/timing import.
- Versioned scene/prefab documents, typed codecs/references, undo/redo and persistent local editor; Lumen gate authored as scene data.
- UV textures and material maps, glTF/GLB loading, transform clips and CPU skeletal skinning.
- Scene-owned Rapier 3D on browser and native hosts, including collision events and cleanup.
- Native wgpu mesh/depth/shadow/material pass, PNG/JPEG desktop decoding and iOS bridge.
- GPU timing queries, resource/memory estimates, pinned toolchains, reproducibility, local CI and real-hardware soak harnesses.
- See [Foundation upgrade](docs/FOUNDATION-UPGRADE.md) for executed evidence and remaining limitations.

## 0.12.3

- Atlas edges: sprites whose whole border is opaque (tiles, panels) are extruded one texel into
  the padding, so a tile drawn at any scale never blends with the clear gap at its edge. That
  gap was the dark seam between tiles on the WebGL path. `SpriteSpec.edge` ("auto", "extrude",
  "clear") overrides it per sprite; imported sets take it in their spec.
- `VirtualSticks`: analog touch sticks by screen zone (left, right, any, or a rectangle), read as
  vectors; a survivors game moves with one and aims with the other.
- Desktop host: a scripted run (a snapshot) keeps the size it asked for, counts time and taps
  by the frames the script submitted rather than the frames the GPU showed, and ignores every
  physical input. macOS shrank a phone-tall window to the display now and then, a lost surface
  dropped a frame, and a pad button at startup pressed Play: three ways a golden went wrong.
- Desktop host: a scripted run (a snapshot) shows no window at all, keeps the size it asked
  for, counts time and taps by the frames the script submitted rather than the frames the GPU
  showed, and ignores every physical input. Before, `blackiron verify` popped a window per snapshot
  and took focus; macOS shrank a phone-tall window to the display now and then; a lost surface
  dropped a frame; and a pad button at startup pressed Play. Goldens are stable and silent.
- `SettingsScene.toggleExtra(label, key)` adds a row for a boolean a game keeps in settings, and
  `PauseScene` takes `settingsOptions` so the in-game settings show the same rows.

## 0.12.2

- `Scene.fitUI(designW, designH)`: lay the UI out for a fixed design size; it is scaled to fit and centred, a backdrop fills the rest, and the fit survives every resize. `Scene.wide` and `Scene.orientation` say which layout to use.
- Viewport `landscape` and `portrait` alternates: a different design size when the container is wider than tall (or the reverse), so a phone game can lay out for a desktop; `layoutFor` is exported and pure.
- `UndoStack` in core: a bounded stack of snapshots for undo.
- `ConfirmScene` in the shell: a yes-or-no question over the game that pops itself; the first row or `confirm` says yes, `back` says no.
- `MenuScene` wraps its subtitle to the menu's width, so a `ConfirmScene` message never runs off a phone screen.
- `HintLayer` wraps long hints to its `maxWidth` (the screen less a margin by default), using the scene module's `wrapText`.

## 0.12.1 — Streaming music

- Music streams from the kernel on every host. `audio.loadMusic(name, bytes)` hands the
  encoded file (OGG Vorbis, MP3, FLAC, WAV, AAC in MP4) to the kernel's decoder, built from
  symphonia behind the `codecs` feature; it decodes a packet at a time on the audio thread,
  a few thousand frames ahead of the play head, so a track costs its compressed size plus
  about 40 KB of PCM instead of its whole decoded length. `playMusic(name)` plays it with the
  new `CMD_STREAM`, `unloadMusic` drops it, `isStreamed` says whether it streamed.
- Loops crossfade: the last 512 frames of a pass are held back and blended into the first
  frames of the next, so the seam has no click and no gap; the kernel test plays six loops of
  a short file and checks every block sounds.
- The web loads `audio.wasm` (the codec build, served and bundled next to `physics.wasm`)
  into the worklet when present, and falls back to the plain kernel and whole samples when it
  is not. iOS and the Rust host link the codec build. The Rust host and iOS bridges expose
  `loadStream` and `closeStream`; the C ABI gains `blackiron_audio_stream_begin/write/open/close`.
- Kernel voices read streams with fractional resampling and pitch, so a 44.1 kHz file plays
  right on a 48 kHz device.

## 0.12.0 — Parity pass: lights, materials, audio, tiles, rigs, locale

- Render protocol 5 (`src/kernel/protocol.ts`, both kernels, WebGL2 and wgpu): twelve floats
  per vertex, a flags word of blend (normal, additive, erase), texture slot and material, and
  three ops. `LIGHT` draws a procedural point light shaded against the scene's normals; `QUAD`
  fills four points (shadow geometry erases with it); `MESH` draws textured triangles. A
  fourth pass, `scratch`, is where a shadowed light draws before it is added to the light.
- Normal maps: `defineSprite(…, { normal: "bevel" })` derives one from the sprite's shape and
  shading, or a painter draws it; imported images take `normal: "bevel"` or a normal image's
  URL. The atlas bakes them beside the colour (`atlas.normals`, `atlas_n.bin` for native
  builds); the scene pass writes a normal buffer and lights read it. `Light2D` gained `height`.
- Shadows: `Light2D({ shadows: true, shadowStrength })` is cut by `LightOccluder2D` polygons
  and by tile maps with `occlude: true` (solid-tile edges, merged into runs). Occluders
  register with the `LightLayer` in the scene; segments gather each frame in the layer's space.
- Materials: `Sprite.material` and `SpriteOptions.material`: `flash` (toward white by p0),
  `dissolve` (hash threshold with a burn band in the tint colour), `outline` (one texel in the
  tint colour; the atlas now pads two texels), `silhouette`. The Canvas 2D fallback approximates
  the flash and draws the rest plainly.
- Audio: per-bus effects in the kernel (`CMD_BUS_FX`): a low-pass, a Schroeder reverb and a
  delay line. `audio.setEffects("music", { lowpass, reverb: { mix, size }, echo: { time,
  feedback, mix } })`; effects survive an unlock. Voices now mix into per-bus buffers.
- Physics: `world.shapeCast(shape, x, y, dx, dy, max, mask)` sweeps a rect, circle or capsule;
  `ColliderOptions.oneWay` and `setOneWay` make platforms a character passes through from
  below and when moving up. The character controller moves from the body's live position, so
  several moves between steps compose.
- Tiles: blob autotiles (`defineAutotile(set, spec, paint, { mode: "blob" })`, 47 tiles by
  `BLOB_MASKS`; `autotileMask8`, `blobIndex`); `TileMap.pathfind` (A* with a heap, optional
  diagonals without corner cutting) and `pathPoints`; `TileMap.attachPhysics(world)` builds
  merged box colliders and one-way platforms; `blackiron art tileset <png> --tile 16 --terrain
  blob|edges` slices a sheet, checks the seams a terrain joins, and writes a manifest that
  `defineTileSet` loads as an autotile set.
- Rigs: `crossfade(clip, seconds)` and `blend(a, b, t)` weight base clips (the blend keeps the
  two cycles in phase); `reach(bone, x, y)` solves two-bone IK, `aim(bone, x, y)` turns one
  bone; `Skin2D` cuts a sprite into a weighted triangle grid that bones deform, on its own or
  following a `Rig2D`.
- Localization: `src/i18n` (`@blackiron-studio/engine/i18n`): message tables per locale, `t(key, values)`
  with `{name}`, ICU-style plural and select, Intl numbers and dates, fallbacks by base locale,
  `watch` for re-rendering, `rtl`, `I18n.preferred`. `Row`/`Column` take `reverse`.
- Accessibility and input: `app.accessibility.announce(text)` reaches the web's live region,
  VoiceOver on iOS and TalkBack on Android; `FocusGroup` announces the focused control. Input
  methods compose on the web (`compositionend`, `isComposing`). Containers `Margin`, `Pages`,
  `Tabs`.
- Wisp Hollow: bevel normals on the trees and the knight, trunk occluders, a shadowing lantern.
  The knight example flashes on a hurt.

## 0.11.0 — Sprite sets and rigs

- Sprite sets (`src/art/spritesets.ts`): `defineSpriteSet("knight", "assets/knight.json")`
  reads the manifest `blackiron art import` now writes. Animations carry facings (`down`, `up`,
  `left`, `right`), a `mirror` flag so one side stands for both, per-frame `events`, a `hold`
  for single-frame poses and `hitboxes`. `AnimatedSprite` gained `facing`, `face(x, y)`,
  `onEvent`, `hitbox()`, `mirrored` and `willFinish`: `play("knight.walk")` picks the frames
  for the way it faces, flips a mirrored side, fires "hit" on the frame the sword lands, and a
  held hurt finishes on its own. Plain `defineAnimation` names (`knight.walk.right`) exist too.
- Cutout rigs (`src/scene/rig.ts`, `src/art/rigs.ts`): `Rig2D` builds bones from a template
  (`humanoid`, `quadruped`, `flyer`, `blob` ship) and hangs part sprites on them, drawn in
  the template's order and mirrored by facing. Procedural clips give every rig idle, walk,
  run, swing, thrust, hurt, fall, cast and carry with no keyframes; `clipFromKeys` turns
  keyframed JSON into a clip; `layer("upper", "swing")` swings the arms while the legs walk;
  clips fire events ("step", "hit", "cast") and one-shots report `onFinished`.
- `blackiron art parts <sheet.png> --frame 3 --cut head=x,y,w,h ...` cuts one frame into a rig's
  parts, packs them and works out every bone's pivot from where the parts sat, so the rest
  pose is the drawing. `defineRig("knight-rig", "assets/knight-rig.json")` loads it and
  `new Rig2D("knight-rig")` stands it up.
- `blackiron art import` takes `--anim walk=down:4,5;up:1;left:2,6;right:3,7`, `--mirror`,
  `--event attack:9=hit`, `--hold hurt=0.4`, `--hitbox 9=x,y,w,h`, and records the pitch, the
  cast height and the anchor in the manifest. `blackiron art check` lints imported sheets against
  the style bible (off-palette colours, missing pitch, cast heights that drift). `blackiron art
  brief` prints the prompt to hand an artist or an image model so what comes back imports.
- `registerAssetLoader` lets any module queue work for the App's asset pass.
- `examples/knight` shows the sheet and the rig side by side, moving together; Wisp Hollow's
  hero is the rigged knight by default, K cycles rig, sheet, painted.

## 0.10.2 — The style bible

- `defineStyle({ palette, outline, rim })` in `src/art/style.ts`: the atlas bake snaps every
  sprite to the game's palette and gives sprites styled `"full"` the outline and a rim light.
  Painters compose freely; the bake makes the result one hand's work. `SpriteSpec.style` is
  `"full"`, `"palette"` (default) or `"none"`.
- Pixel art as text in `src/art/rows.ts`: `defineRowSprite`, `defineRowAnimation`,
  `paintRows`, `mirrorRows`, `stackRows`, `placeRows`. Rows plus a legend draw a sprite with
  intent; the same rows under another legend are another character.
- `blackiron art import <sheet.png>`: a generated or scanned sprite sheet becomes game pixels. The
  ground is keyed out, poses are found (or a grid sliced), the source pixel size is measured
  and the image resampled to it, colours snap to the project's palette, and every frame is
  stood on one baseline in a sheet plus an Aseprite-style JSON that `defineSheet` imports.
  `--anim name=0,1` tags animations. The pure pipeline lives in `src/art/normalize.ts`.
- Imported images take the style bible too (`ImageSpriteSpec.style`), and a project's
  `assets/` folder rides along in web and native builds.
- Headless runs read assets from disk under the working directory, decoding PNGs with the
  engine's own decoder (`src/art/png.ts`), so tests and tools see imported sheets.
- The importer reads the pixel grid off the drawing itself: colour edges give the pitch and
  the cell boundaries, so generated art whose pixels wobble between four and six source
  pixels still resamples square. Poses are blobs at least a fifth the size of the largest;
  smaller bits (a sword tip, sparkles) join the nearest pose and poses never merge.
- `examples/knight`: sixteen poses of a generated knight imported with one command and
  driving idle, walk, attack, hurt, victory, pickup and guard in a small scene.
- Native builds and `blackiron atlas` bake imported sheets into the prebaked atlas, so imported
  art reaches iOS, Android and the desktops, not only the browser. Wisp Hollow's hero is the
  imported knight by default; K swaps to the painted lantern-bearer for a side-by-side.
- `--shrink 2` on the importer halves the frames, so a character drawn at sixty pixels can
  join a cast drawn at thirty.

## 0.10.1 — Feel

- `Scene.timeScale` and `Scene.hitStop(seconds)`: the world's time can slow or freeze for a
  moment while the UI layer keeps real time. Tweens, banners and menus keep moving; the
  fight stops on the frame a heavy hit lands.
- `TextPops` (`src/scene/fx.ts`): pooled floating text for damage numbers and pickups, rising
  and fading, recycling the oldest entry when full.
- Moods gain `drums` (kick, snare, hat), `progression` (chord roots per bar), `arp` and
  `drive`, so generated music has a beat and a shape.
- `MenuScene.back()` ignores a second call in the same frame: one key can drive both the
  `back` and `pause` actions, and the second call used to pop the scene under the menu.
- `blackiron new` gives a project its own `typescript` and `@types/bun` dev dependencies and a
  `typecheck` script, so a project typechecks from its own folder.

## 0.10.0 — The shell

Menus, settings, saves and hints as optional modules under `@blackiron-studio/engine/shell`. A game
uses any of them or none; nothing in the engine core depends on them.

### Settings (`src/shell/settings.ts`)
- `createSettings(app)`: one persisted document (master, music and effects volume, mute,
  screen shake, reduced motion, text scale, key bindings, seen hints, a free `extra` bag)
  applied to the engine on load and on every `set`: audio volumes, `app.accessibility`,
  the theme's font size, and `app.input` bindings. `rebind`, `resetBindings`,
  `defaultBindingsOf`, `setExtra`/`get`, `onChange`.

### Save slots (`src/shell/saves.ts`)
- `createSaveSlots<T>({ key, version, slots, initial, summarize, migrate })`: numbered
  slots, each its own versioned store, plus an index with a summary and timestamp per slot.
  `list`, `load`, `save`, `autosave` (the current slot), `delete`, `newest`.

### Hints (`src/shell/hints.ts`)
- `Hints`: a list of specs (`when`, `until`, `action`, `delay`, `duration`, `once`) shown
  one at a time; `{action}` in the text becomes the key or button bound to it on the
  device last used (`app.input.lastDevice`). `HintLayer` draws the current hint in the UI.
  Seen hints persist through the settings.

### Menus (`src/shell/menus.ts`)
- `MenuScene`: a themed, centred column of rows driven by actions and the pointer.
  `TitleScene`, `PauseScene` (overlay that ducks the audio, with Resume, Settings, Quit),
  `SettingsScene` (sliders and toggles bound to the settings), `ControlsScene` (press a key
  or button to rebind, reset to defaults), `SaveSlotsScene`. Stacked menus hide the rows
  under them. `bindShellActions` binds up/down/left/right/confirm/back/pause where a game
  has not.

### Engine
- `Slider` widget; `app.accessibility` (`shakeScale`, `reducedMotion`, `textScale`) honoured
  by camera shake and scene transitions; `audio.masterVolume`, `audio.pause()`/`resume()`.
- `ActionMap.lastDevice` (keyboard, gamepad or touch); `bind` drops routes for codes no
  longer bound.
- Stores now go through the platform's storage on native hosts (they were memory-only
  there, so nothing persisted); scripted runs use memory so goldens start from nothing.

### Highground
- Title screen with Play, Continue (once there is a save) and Settings; Escape pauses;
  walking, jumping, crates and pause each get a hint once; quitting and coins autosave.
  Goldens: `title`, `play` (tap through the title), `jump`.

## 0.9.0 — Isometric and 2.5D worlds

Milestones 1 to 3 of `docs/proposals/0.9-isometric.html`.

### Projected layers (`kernel/src/lib.rs`, `src/kernel/ts.ts`)
- `Camera2D.projection`: `topDown` (height lifts things), `isometric` (2:1 diamonds, any tile
  size) or `tilt` (three-quarter view). The world layer becomes a projected pass: ground
  (x, y, z) goes through one matrix to screen and a depth key, and the kernel sorts the
  pass by that key (stable, ties in stream order), so sprites, tiles, pools and shadows
  order themselves. Flat games are untouched.
- `Node2D.z`, `worldZ`, `castShadow`, `shadowAlpha`, `depthBias`: height on any node, a blob
  shadow the kernel draws from the atlas's `shadow` sprite, shrinking and fading with height.
- `camera.worldToScreen(x, y, z)`, `screenToWorld(sx, sy, z)` and `visibleRect()` work under
  every projection; follow targets carry their height.
- New stream ops: `PROJECTION`, `PROJECTION_END`, `TRANSFORM3` (a node's ground transform and
  height), `BATCH3` (world-space batches). Vertex format unchanged.

### Isometric maps (`src/scene/isotilemap.ts`)
- `IsoTileMap`: a tile grid plus an elevation grid; floors at their height, cliff faces down
  to lower neighbours, per-cell tint and alpha for fog of war, `heightAt`, `cellAt`,
  `setElevation`. It is a world-space batch (14 floats per instance) the kernel projects,
  culls and sorts. Stacked levels are maps at a height.
- Painter helpers: `isoDiamond`, `isoFaceLeft`, `isoFaceRight`, `isoBlock`.

### Pools with height (`src/scene/nodes.ts`, `kernel/src/nodes.rs`)
- Node tables gain `z`, `vz`, a depth bias and a shadow flag, with `gravityZ` and a `floor`
  (stop or bounce) per pool: coins hover and sparks arc and land with no script per node.

### Highground (`templates/isometric`)
- A new starter: an island of plateaus from noise, a four-way hero that walks and jumps onto
  ledges, fog of war revealed as it moves, coins in a pool, sparks that bounce, click to drop
  a crate on the cell under the pointer. Runs in the browser and through the native hosts.

### Host
- Scripted runs (a snapshot or a fixed clock) ignore window occlusion. A covered window used
  to pause the game and stall the harness at random; the loop also wakes on a timer now.
- V8's typed-array copies are alignment-safe and native panics stay out of the engine.

## 0.8.0 — The kernel owns the scene

Phase 3 of the roadmap: the engine core.

### Node tables (`kernel/src/nodes.rs`, `src/scene/nodes.ts`)
- `SpritePool`: sprites that live in the kernel. Spawn once with position, velocity, look,
  lifetime and animation; the kernel integrates, applies gravity and damping, bounces,
  wraps or kills at the bounds, plays frame lists, expires, culls and draws. Read back with
  `get`, change with `set`, follow physics bodies in bulk with `attachPhysics`. A new
  stream op (`NODES`) draws a table; the reference kernel and the Wasm build agree.
- The bench moves its bugs in a pool by default (`?pool=0` for script nodes): 10,000
  sprites cost 0.9 ms of script on the web instead of 3.3 ms, and the Android emulator holds
  60 FPS with QuickJS.

### One renderer (`kernel/src/render/`)
- The wgpu renderer moved from the Rust host into the kernel (feature `render`) with a C
  ABI for surfaces, textures, frames and captures. The Rust host passes winit's raw window
  handles; the Swift host passes a CAMetalLayer. `MetalRenderer.swift` and `Shaders.metal`
  are gone; the iOS host is JavaScriptCore, audio, input and a view.
- Verified on macOS (Metal), the iPhone simulator (Metal) and the Android emulator (OpenGL ES).

### Script engines (`host/src/script/`)
- Host bindings are engine-neutral: natives take and return values, and QuickJS and V8
  implement one interface. V8 (Deno's prebuilt rusty_v8) is a build feature, on by default
  for desktop builds (`BLACKIRON_NO_V8=1` opts out); `blackiron run desktop --js quickjs|v8` and
  `BLACKIRON_JS` choose at run time. Android has no prebuilt V8 and keeps QuickJS.
- The bench's script-heavy mode (10,000 script sprites): 85 ms a frame on QuickJS, 2.7 ms
  on V8, on the same machine.
- Typed arrays cross the boundary through alignment-safe copies, and a panic inside a native
  function is caught and logged instead of unwinding into the engine (an unaligned copy
  under V8 used to leave the event loop silently dead).
- iOS: the JavaScriptCore context is inspectable from Safari's Develop menu.

### Profiler (`src/app/profiler.ts`)
- `app.profiler.enable()` or F4: per-node `update` and `render` time by class or name,
  frame sections (input, update, physics, tweens, draw, present), averaged over a window;
  `report()`, `lines()` and an on-screen panel. Off, it costs one null check per node.

### Visual harness (`blackiron verify`)
- Renders each project's `snapshots` scenarios (`blackiron.json`) with a synthetic 60 Hz clock
  and scripted logical-unit taps on the desktop host, the iOS Simulator (environment
  variables through `simctl launch`) or an Android device (intent extras, the PNG pulled
  with `run-as`), then compares with `<project>/snapshots/<host>/<name>.png`. Failures write
  `.actual.png` and `.diff.png`; `--update` accepts renders. The hosts gained `--fixed-dt`
  and a `pointerLogical` bridge call, and set `deterministic` on the host object under a
  fixed clock: unseeded games then seed from a constant and the FPS pill stays hidden, so
  two runs render the same pixels. The demo's play scene takes its seed from the App's RNG
  for the same reason.

### CI (`.github/workflows/ci.yml`)
- Engine and kernel tests on Linux; host builds with V8 on Linux, Windows and macOS with
  the harness on lavapipe, WARP and Metal; demo builds uploaded as artifacts; an iOS
  simulator build of the demo on macOS.

## 0.7.1 — Loose ends from 0.7

- Android verified with the 0.7 host: physics, stereo audio and scissor clipping run on the
  emulator's OpenGL ES path at 60 FPS (Crate Yard).
- Controllers on Android. gilrs has no backend there, so `blackiron export android` now generates
  `BlackironActivity` (a GameActivity subclass) and `BlackironInput`, which forward controller motion
  and buttons to the host over JNI (`host/src/android.rs`). The host maps Android axes and
  key codes to the same `Gamepad*` codes as the web, event by event, so a press and release
  inside one frame keep both edges. Hot-unplugging releases held keys.
- Haptics on Android go through `BlackironInput.haptic`, which picks a system vibration effect
  (tick, click, heavy click) instead of a raw millisecond buzz.
- `Row` and `Column` place children by their layout box: text aligned "center" or "right"
  draws around its origin, so it now lines up with buttons and panels instead of drifting
  by half its width. Nodes can implement `layoutBox()`; `Label`, `RichText`, `Row` and
  `Column` do. New options: `origin: "center"` makes a stack self-centring under a centred
  `Anchor`, and `auto` (default true) re-runs layout every frame so children added later
  or text that reflows stay placed. The Crate Yard title uses one `Column` instead of
  hand-placed offsets.
- Tests for scene transitions (cover, swap at the midpoint, uncover, every kind covers the
  screen) and for the host text path a phone drives (tap focuses and raises the keyboard,
  typed pieces and edit keys reach the field, a tap away lowers it).

## 0.7.0 — Physics, animation, UI, audio

The second wave of engine features that Godot and Unity have and 0.6 did not.

### Physics (`kernel/src/physics.rs`, `src/physics/`, `src/scene/physics.ts`)
- rapier2d inside the kernel behind one call-style entry point, so every host binds one
  function. Games work in pixels; `pixelsPerMeter` converts. Deterministic and identical
  on every platform.
- `PhysicsWorld`: bodies (static, dynamic, kinematic), colliders (rect, circle, capsule,
  polygon) with friction, restitution, density, sensors and collision layers, joints
  (fixed, revolute, prismatic, spring, rope), raycasts, point and box queries, a
  kinematic character controller with slopes, snapping and autostep.
- Nodes: `RigidBody2D`, `StaticBody2D`, `KinematicBody2D`, `Area2D` (enter and exit),
  `CharacterBody2D` with `velocity` and `moveAndSlide`. Collision events route to the nodes.
- `physics` in `blackiron.json` creates the world at start; `app.enablePhysics()` does it later.
  On the web the physics module (`physics.wasm`, 670 KB) is fetched only by games that
  use it; native hosts have it built in.

### Animation (`src/scene/animation.ts`)
- `AnimationPlayer`: keyframe tracks on any property (dotted paths included), sprite
  frame tracks, callback and sound triggers, easing per key, looping, queueing, blending
  from current values, `onFinished`.
- `StateMachine`: states bound to clips with enter, exit and update hooks, and ordered
  condition transitions (from a state or from `any`).

### UI (`src/scene/widgets.ts`, `src/scene/theme.ts`, `src/scene/transition.ts`)
- `TextInput` with focus, caret, editing keys, placeholder, max length, submit; typed text
  reaches it through a new text event path (browser keys, iOS on-screen keyboard through
  UIKeyInput, desktop key text and IME). Letters no longer fire actions while typing.
- `ScrollContainer` with wheel, drag and fling, a scrollbar, and clipping through a new
  scissor command in the kernel protocol (WebGL2, Metal, wgpu and Canvas 2D).
- `RichText` with `[b]`, `[i]`, `[color=…]`, `[icon=sprite]` and wrapping; `Grid`; `Tooltip`.
- `app.theme` and `app.setTheme`: labels, buttons and the new widgets take their font
  and colours from it when a game passes none.
- Scene transitions: `scenes.change(scene, { transition: "fade" | "wipe" | "slide" | "circle" })`.

### Audio
- The kernel renders stereo with constant-power panning; `play(name, { pan })` or
  `{ x, y }` with `audio.listener` for positional sound, attenuated by distance.
- Music crossfades: `setMood(name, { crossfade })`, `playMusic(sample, { loop, crossfade })`,
  `stopMusic(fade)`, `stop("sfx" | "music" | "all", fade)`; bus fades and looping samples in
  the kernel.
- The generic host decodes OGG Vorbis, MP3, FLAC, AAC and WAV samples through symphonia.

### Starter
- `templates/physics` ("Crate Yard"): a character in a yard of crates and balls, using every
  feature above, with a name field and a scrolling log.

## 0.6.0 — The generic host: desktop and Android

One native host in Rust (`host/`) for every platform that is not Apple-polished by the
Swift host: Windows, Linux, macOS and Android. It shares the kernel, the same protocol and
the same game bundles as the iOS and web builds.

### Host (`host/`)
- winit for windows, input and the Android activity; wgpu for the GPU (Metal, Vulkan,
  DirectX 12, OpenGL) with WGSL ports of the render passes; QuickJS for the game;
  cpal for audio output, pulling from the kernel synthesiser; fontdue for glyphs from the
  bundled fonts, with the platform's sans-serif as fallback; gilrs for controllers.
- The script reaches the kernel and the synthesiser through small copying wrappers, so
  the JavaScript engine is replaceable.
- `--snapshot out.png --snapshot-frame N --exit` and `--tap X,Y:FRAME` make headless
  screenshot tests possible on desktop; `BLACKIRON_SNAPSHOT` does the same through the environment.
- Saves live in the platform's config directory (`Blackiron/<game>.json`) and in the app's data
  directory on Android; WAV samples decode in the host.

### CLI
- `blackiron export desktop [--platform macos|windows|linux]`: a macOS app bundle with an icon,
  or a folder with the executable and the game in `Blackiron/`. `blackiron run desktop` builds and
  opens a window.
- `blackiron export android`: a Gradle project with the host as a shared library behind
  GameActivity, the game as assets and an icon; `blackiron run android` assembles the debug APK,
  installs and launches it on the connected device or emulator.
- `blackiron build --target native` now bundles fonts for every host; the app icon painter is
  shared by all exports (`cli/icon.ts`).
- `android` block in `blackiron.json`: `applicationId`, `orientation`.

## 0.5.0 — iOS parity: sound, fonts, controllers, haptics, icons

Everything a Godot iOS export gives a 2D game, natively: audio, the game's own fonts,
game controllers, haptics, an app icon and launch screen.

### Audio
- The synthesiser moved into the kernel (`kernel/src/audio.rs`): oscillators with
  PolyBLEP, exponential envelopes and sweeps, a low-pass biquad, vibrato, looped noise,
  samples, two buses and a click-free mute, driven by a lock-free command ring. Every
  platform renders the same PCM.
- Web: the kernel runs inside an AudioWorklet (`WorkletBackend`); samples decode with the
  browser and stream to the worklet. iOS: an `AVAudioSourceNode` pulls from the kernel
  (`BlackironAudio.swift`); samples decode with CoreAudio (WAV, AIFF, MP3, AAC, FLAC, CAF).
- `AudioEngine` is now platform-independent over an `AudioBackend`; its API is unchanged.
  `sfxVolume` and `musicVolume` take effect immediately.

### Fonts
- `blackiron export ios` bundles the project's fonts: local `.ttf`/`.otf` paths are copied and
  Google Fonts CSS URLs are resolved to TrueType files (cached in `.blackiron/fonts`). The host
  registers them with CoreText and matches family, weight and style, so `Label.font` looks
  the same on device as on the web.

### Input and feel
- Game controllers on iOS through the GameController framework, mapped to the same
  `Gamepad*` codes the web build uses.
- `app.haptic(kind)` and `Platform.haptic`: UIKit feedback generators on iOS, the Vibration
  API where browsers have it. The demo taps on collect, hurt and game over.

### App bundle
- App icon generated from a sprite (`ios.icon`, or the hero, or the largest sprite) over the
  background colour; the launch screen uses the background colour too.

## 0.4.0 — The compiled kernel

The per-frame heavy loops moved into a small Rust library: machine code in native hosts,
WebAssembly on the web, with a TypeScript reference for tests. Under device conditions on
iOS (no JIT) the bench went from 40 FPS at 20.8 ms to 60 FPS at 6.1 ms.

### Kernel (`kernel/`, `src/kernel/`)
- A command stream per frame (sprite, rect, glyph, transform, pass, batch, particles) that the
  kernel expands into the 0.3 vertex format and BEGIN / PASS / DRAW / END command list.
- Retained batches: `TileMap` writes its tiles once into kernel memory and draws with one
  culled command per frame; animated tiles live in a second small batch.
- Particle emitters live in the kernel; `ParticleEmitter` steps and draws with one command.
- `TsKernel` (reference), `WasmKernel` (web, embedded base64), and the native bridge on iOS;
  `createKernel("auto" | "wasm" | "ts")`, `kernel` and `kernelOptions` in `blackiron.json`, `?kernel=ts`.
- `bun kernel/build.ts` builds the Wasm module and `BlackironKernel.xcframework`; `blackiron export ios`
  links the framework and builds it first when missing.
- `tests/kernel.test.ts` checks the Wasm build against the reference vertex for vertex.

### Renderers
- `WebGL2Renderer` and `NativeRenderer` write the stream and play the kernel's command list
  back; WebGL2 uses 32-bit indices and one vertex upload per frame.
- `Renderer.kernel`, `drawBatch`, `drawParticles`; `DrawContext.batch`, `DrawContext.particles`.
- The Swift host exposes the kernel to the script as no-copy typed arrays and renders from
  kernel memory; `submit` now carries only the post settings and counts.

### Tooling
- `examples/bench`: tiles, sprites, particles, lights and text under one FPS pill, with
  `?n=&p=&cols=&rows=` overrides.
- The FPS pill and frame graph show whole-frame CPU time (`App.cpuMs`), not just the draw phase.
- iOS build products live in `<project>/.blackiron/ios-build`, so `blackiron run ios` stays incremental.

## 0.3.0 — Native iOS

The same game bundle runs natively on iOS: the engine executes in JavaScriptCore and draws
through Metal, with no web view. Web builds are unchanged apart from the entry convention.

### Entry convention
- Games export `default async function main(app: App)`. The CLI writes a bootstrap wrapper
  per target under `.blackiron/` (a canvas on the web, the host bridge natively). The demo and
  all four starters follow it.

### Native protocol
- `NativeRenderer`: one vertex buffer plus begin, pass, draw and end commands per frame,
  post settings as a fixed float array, textures uploaded by slot (atlas, glyph cache, LUT).
- `NativePlatform` and `BlackironHostApi`: time, storage, bundled files, images, glyph
  rasterisation and the screen description come from a host object; `App.bindHost()` installs
  the `__blackiron` bridge the host drives (frame, pointer, key, resize, visibility, capture).
- `App` native mode: letterboxed layout from the screen in points, present rect in device
  pixels, safe-area insets, pointer mapping from touches to logical units.
- `Atlas.fromManifest` restores a prebaked atlas; `blackiron build --target native` writes the
  bundle, atlas bytes, manifest and a project manifest to `dist/native/`.

### iOS host (`native/ios/`)
- Swift + Metal: `BlackironRuntime` (JSContext, bridge, display loop, hardware keys),
  `BlackironHost` (JSExport host, CoreText glyphs, UserDefaults storage, bundle files),
  `MetalRenderer` (scene, light, overlay and bloom targets, composite with LUT, grain,
  scanlines, vignette), `Shaders.metal`.
- `blackiron export ios` generates an XcodeGen project with the host and the native build in a
  `Blackiron/` bundle folder (shaders compile on device, so no Metal toolchain is needed);
  `blackiron run ios` builds it for the simulator, boots the device, installs and launches.
- `ios` block in `blackiron.json`: `bundleId`, `orientation`, `minVersion`, `icon`, `team`.

### Tests
- `tests/native.test.ts` runs the App against a fake host and checks the frame protocol,
  layout, light and glyph uploads, pointer mapping, storage and the atlas round trip.

## 0.2.0 — High-definition presentation

The same pixel-art engine, rendered at the display's native resolution with four times
the art density, real light, sharp text and imported art. Nothing from 0.1 was removed;
0.1 projects run unchanged and get native rendering by default.

### Platform seam
- `Platform` interface (time, frames, pixel ratio, asset bytes, image decoding, storage,
  visibility) with `WebPlatform` and `HeadlessPlatform`. The App and asset loaders go
  through it, which is the seam for future native shells.

### Rendering
- `render.scale: "native"` composes at the canvas backing store's size; numbers still
  multiply the logical size. `render.snap` controls sub-pixel placement.
- Bloom is a two-level chain at a quarter and an eighth of the target.
- Light pass: `LightLayer` and `Light2D` (point and cone, flicker, falloff) multiplied
  into the world; `Sprite.emissive` stays bright and blooms.
- Overlay target: the UI layer is composed last, unlit and ungraded.
- Web-font text through a glyph cache uploaded as a second texture; `Label.font`,
  `Button.style.font`, `renderer.measureText`.
- `Sprite.smooth` for linear-filtered imported art.
- LUT colour grading (`post.lut`: dusk, warm, cool, noir, vivid, faded, or 768 bytes),
  film grain and scanlines.
- Canvas 2D backend keeps sprites, text, tint, lighting and the simple post chain.
- `renderer.snapshot()` and F8 capture a PNG; under `blackiron dev` it is saved to `screenshots/`.

### Art
- `ramp7` seven-tone ramps; painter `noise`, `hatch`, `radial`, `edges`, `lightFrom`,
  `remap`, `scaled`, masks (`mask`, `withMask`, `silhouette`).
- `materials`: bark, stone, cloth, metal, foliage, grass, planks, water.
- `defineAutotile` for sixteen-variant tile sets.
- Imported art: `defineImageSprite`, `defineImageGrid`, `defineSheet` (Aseprite JSON),
  packed into the same atlas at boot. The atlas grows to 2048 and 4096 as needed.

### Scene
- `TileMap` with autotiling, animated tiles and built-in collision (`moveBody`).
- `ParallaxLayer`, `Anchor`, `Row`, `Column`, `NineSlice`, `FocusGroup`, `TouchControls`.
- Overlay scenes: `scenes.push(scene, { overlay: true })`.
- `viewport.scale: "expand"` lets the logical size follow the window; `Scene.onResize`.

### Input and audio
- Gamepads through the standard mapping as key codes (`GamepadA`, `GamepadLeftStickLeft`).
- Multi-touch tracking on `Pointer`; on-screen stick and buttons.
- Audio samples (`app.loadSample`) next to the synth, sharing the mixer.

### Tooling
- `blackiron gallery` serves the demo and every starter behind one menu.
- The dev server re-reads `blackiron.json` on reload.
- Debug overlay shows the target size and a frame-time graph.
- Frame-rate pill in every project (`fps` in `blackiron.json`, F3, `?fps=`), colour-coded by frame rate.
- `?scale=`, `?snap=`, `?renderer=`, `?debug=` URL overrides.

### Demo and starters
- Wisp Hollow and the four starters re-authored at 32 px on 1280×720 with HD text,
  anchored HUDs, touch and gamepad input; the demo adds lights and autotiled paths.

## 0.1.0 — First release

Scene tree, WebGL2 and Canvas 2D renderers with bloom, headless procedural pixel art,
synth audio, input actions, versioned saves, a CLI, the Wisp Hollow demo and four starters.

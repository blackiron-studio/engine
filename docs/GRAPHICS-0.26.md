# Blackiron 0.26 graphics guide

Run `bun run gallery --port 4287` from the engine directory. Try Lumen Salvage in the courtyard and Signal Breach by the illuminated service channels. In the offline gallery, use Compare to drag between the two releases, then pick a graphics preset before launching a game.

## Choose a frame budget

Existing scenes keep the portable path. Set `this.environment.quality` on a Scene3D to opt in. Lumen and Breach call `desktopQuality()` at startup. It picks Portable for small windows and coarse pointers, High for desktop backing widths above 1600 pixels and Cinematic for other desktops. Override with a URL query on either game.

| Query | Rendering |
| --- | --- |
| `?quality=portable` | Single sun shadow volume and up to eight point lights. Start here on battery or slower hardware. |
| `?quality=high` | HDR, clustered lighting, ambient occlusion, grading and temporal accumulation. The default 3D scale targets at most 1440 pixels wide within a 0.5–1 scale range. The interface stays at output resolution. |
| `?quality=cinematic` | Full resolution by default, two blended sun shadow regions, contact shadows, light shafts and short screen-space reflections. Supports one shadowed projector. |
| `?quality=cinematic&detail=ultra` | Stress test with 2048-pixel sun maps and denser Lumen foliage. |

Enhanced rendering requires WebGL2 and EXT_color_buffer_float. Check `renderer.diagnostics.mesh` for `hdr`, `worldResolution`, `clusteredLights` and `clusterOverflow`. The 16 × 9 × 8 grid takes up to 128 ranked lights with a maximum of 24 per cluster. Reduce overlapping ranges if clusters overflow. The native wgpu backend retains its existing renderer.

Tune `resolutionScale`, `exposure` and `temporalWeight` per scene. A temporal weight of zero disables jitter and history blending. Reprojection uses depth and camera motion. Fast moving objects can leave trails. Screen-space effects lose information at the image boundary. Assign an equirectangular `reflectionMap` for indirect reflections and use `bakeIrradiance` for a horizontal bounce field from authored light patches. The field cannot track dynamic indirect lighting.

## Build a scene

- Use `LodMesh3D` with distance thresholds and hysteresis. `WorldStream3D` limits concurrent cell loads and handles cancellation and release. Lumen loads its sunbird this way. Test memory and traversal in the intended level before choosing cell sizes.
- Supply solid world-space boxes in `environment.occluders` for conservative perspective culling. Keep boxes inside opaque structures. A box spanning a doorway can incorrectly hide objects through it.
- Materials support wind, shallow water, shoreline and terrain blending, tiled detail and occlusion maps. See `examples/lumen/src/orchard.ts` and `examples/breach/src/refinery.ts`.
- Use `AnimationPlayer3D.transition` or `AnimationGraph3D` to change motion. `twoBoneIK` solves a two-segment limb. `Ribbon3D` simulates a narrow flexible strip such as Lumen's scarf.
- WebGL2 can skin four-weight meshes on the GPU through Scene3D.drawTree with up to 2048 joints. Native and headless paths keep CPU skinning. Position and normal morph targets blend on the CPU. The second UV set is for occlusion only.

## Import and edit

Export a trusted Blender file to a new GLB, then optionally create a gzip copy for browsers.

```sh
blender --background --factory-startup --disable-autoexec --python scripts/blender/export.py -- Input.blend model.glb
bun scripts/cook-model.ts model.glb model.glb.gz
```

The sample in `scripts/blender/sunbird.py` generates the courtyard model, including two animated wings. It writes to the example asset path. The browser gzip loader requires DecompressionStream. Keep the GLB for native use. To opt in to BC1 on compatible hardware, use `loadGltf(platform, url, { compressColorMaps: true })` or call `Texture3D.compress()` on suitable opaque power-of-two textures. The RGBA fallback remains in memory. Inspect colours and edges before enabling compression widely.

Open `/lumen/dev/editor` on the gallery server to edit scene documents. Alternatively, create a standalone HTML file with a built-in scene.

```sh
bun scripts/export-editor.ts Observatory.blackiron.json editor.html
```

Select a mesh, preview its finish, apply the material and download the scene. The editor supports lights, reusable prefabs, transform edits, undo/redo and renderer diagnostics. The offline edition opens local scene documents and saves a new download. It cannot rewrite game scenes built in TypeScript.

## Validate

Run `bun run typecheck`, `bun test --timeout 60000`, `bun run check:3d`, `bun run check:gallery` and `bun run check:reproducible`. Use `PROFILE_WIDTH=1920 PROFILE_QUALITY=high PROFILE_FRAMES=120 bun run profile:3d` for a desktop sample. Record both internal and output resolutions. Compare GPU p95 against the intended frame budget and test on target devices.

On an M1 Pro in Chrome at 1280 × 720, Cinematic took 13.26 ms median GPU time in Lumen and 10.94 ms in Breach. GPU p95 reached 18.66 and 16.16 ms respectively. These are medians across three 300-frame samples per game. Lumen exceeded the 16.67 ms budget for 60 FPS on slower frames. Treat these short captures as scene-specific measurements.

# Blackiron 0.27 · Detailed worlds

Run `bun run gallery` from the engine directory. On desktop, open Lumen Salvage or Signal Breach and press Enter. Both games accept `?quality=high`, `?quality=portable` and `?quality=cinematic` on their own pages. Add `&weather=storm` to start with rain and strong gusts.

## Inspect the games

In Lumen, press **F** to leave the courier and fly over the shore. **WASD** moves, **Q/E** turns, **Space** raises the camera and **Shift** lowers it. The cell count at lower left follows loaded meadow patches. Fly toward the treeline, change height to inspect the path, then return to the water. Press **F** again to resume the same salvage run. Add `&explore=1` to start in this mode after Enter. This camera stops the mission simulation and permits travel through scenery within a 72-unit radius.

In either game, press **G** to cycle through Clear, Blossom, Mist, Rain, Storm and Snow. In Signal Breach look along the floor near the starting point. Reflections collect in irregular pools around the worn markings. Rain stops before the floor dries. In Lumen look at the petals near the trees, the grazing angle of the wet paving and the band of foam around the plinth.

## Reuse the systems

Import the following classes and helpers from `@blackiron-studio/engine/three`. Examples assume a Scene3D instance.

### Automatic mesh detail

```ts
const shapes = this.resources.own(new AutoLod3D(source, [148, 77, 36]));
for (const point of positions) {
  this.world3D.add(shapes.mesh(material)).position.copy(point);
}
```

Generate each chain once at load time. Spatial clustering averages nearby positions, normals and UVs, keeping sharp normal changes and large UV jumps separate. A level that cannot reduce triangles reuses the previous mesh. Selection uses projected diameter in logical pixels, the camera projection, depth and object scale. A 10% band on either side of each threshold avoids repeated switches. Dispose the source separately. Use static props such as rocks, shrubs and pine crowns. Thin silhouettes, seams, animated geometry and topology-critical assets need authored levels through LodMesh3D.

### Instanced grass and wind

```ts
const tuft = this.resources.own(grassGeometry(96, 42));
const grass = new Material3D({ grass: true, wind: 0.18, doubleSided: true, color: 0x6a9948 });
for (const point of positions) this.world3D.add(new Mesh3D(tuft, grass)).position.copy(point);
```

Share geometry and material across patches. WebGL2 batches them into instanced draws. The vertex shader uses a stable five-vertex blade ID and patch transform to scatter roots, vary height, bend tips in travelling gusts and react to a nearby moving obstacle. Use the same grass topology at every density. Patch placement, visibility and level selection run on the CPU. Higher density costs vertex work even when blades overlap.

### Weather

```ts
const weather = this.resources.own(new Weather3D(this.environment, "blossom", 2400));
for (const layer of weather.meshes) this.world3D.add(layer);
weather.setSky(sky);
weather.wind.obstacle = player.position;
weather.wind.radius = 1.2;
weather.set("rain", 4);
```

Call `weather.advance(dt)` once per simulation step. Keep the instance on the scene. The controller owns sun intensity, fog density, wind and surface moisture until disposal. It blends from the current state when interrupted. The last constructor argument caps rain quads. Set it to zero for lighting and wind only. Precipitation uses repeating camera-centred volumes without roof collision or snow accumulation. Only opt surfaces into wetness where appropriate using `material.wettable = 1`.

### Terrain, water and surface fields

Use `surfaceField(size, span, sample)` to sample a square mask centred on the world origin in XZ. Assign the texture to `material.surfaceField` and set `material.fieldSize` to the same world span. Values are clamped to 0–1. Own the resulting texture in the scene.

- On terrain, assign `terrainLayer` to a repeating rock map and set `shoreline` to the water elevation. The mask paints additional coverage, such as a path. Triplanar projection blends the rock with grass by slope and height.
- On water, provide normalized depth. Zero represents a bank, and one represents deep water. Use a subdivided grid and a nonzero `water` amplitude. Crossing waves displace vertices. The shader adds finer normal variation, shallow colour, caustic highlights and moving foam. The water surface is cosmetic. Dynamic objects do not alter the baked depth map.
- See `examples/lumen/src/orchard.ts` for water and `examples/lumen/src/main.ts` for the terrain field. Cinematic adds screen-space reflections. Offscreen objects can be absent from these reflections.

### Decals and surface wear

```ts
const geometry = projectDecals(receiver, [
  { center: new Vec3(1, 0, 4), width: 1.5, height: 2, depth: 0.15, angle: 0.3 },
]);
if (geometry) {
  const paint = new Material3D({ map, alphaMode: "BLEND", wettable: 1 });
  this.world3D.add(new Mesh3D(this.resources.own(geometry), paint)).castShadow = false;
}
```

The projector clips static triangles against six planes and rejects back faces. Supply the outward normal for a wall. Attach the world-space result below an identity root. A miss returns null. Batch marks using one texture. The `decalTexture` helper creates a mipmapped RGBA texture from a callback over −1 to 1. Reproject if the receiver moves.

### Asynchronous cell streaming

```ts
const stream = this.resources.own(new WorldStream3D(this.world3D, 12, loadCell, reportError, 3));
stream.focus(camera.x, camera.z, 2, 1);
```

Call focus as the player or camera moves. The example requests a 5 × 5 neighbourhood, prioritises the centre, retains one extra ring of previously loaded cells and permits three concurrent loads. At most 49 cells can remain resident. A loader receives integer X/Z coordinates and an AbortSignal and returns a promise for an object with a root and dispose method. Release only cell-owned data on eviction. Stale completions are discarded. The stats getter tracks pending, queued, resident, loaded, released and failed loads.

Lumen schedules deterministic vegetation and flower cells between browser frames and shares their geometry. The base terrain, pavilions and collision stay resident. The sunbird loads as a separate GLB. This example does not test networked terrain paging or worker-based geometry generation.

## Verification and backend limits

Run `bun run typecheck`, `bun test tests/detailed-worlds.test.ts`, `bun run check:showcases`, `bun run check:3d` and `bun run profile:3d`. The real-browser showcase check exercises exploration, weather, the return to gameplay and camera projections. For the native mesh tests use `cargo test --manifest-path kernel/Cargo.toml --features render --lib render::mesh::tests -- --include-ignored` on a machine with a GPU adapter.

WebGL2 has the full visual path. Portable uses simpler lighting and shadows. Rebuild the native host to use the new wgpu wind and wave displacement. Native rendering shares the geometry, streaming and CPU LOD systems but omits WebGL precipitation, field shading and rain puddles. Validate performance on each shipping device.

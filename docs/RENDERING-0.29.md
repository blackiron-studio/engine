# Blackiron 0.29 · Lighting, geometry and asset tools

All public types and functions below come from `@blackiron-studio/engine/three`. Existing projects keep their renderer and PBR materials. Run `bun scripts/export-render-lab.ts lab.html` and open the result in a WebGL2 browser. The WebGPU tab needs a compatible device and secure context. If local files lack GPU access, serve the file on localhost.

The lab renders a procedural trefoil under moving lights. Pause motion before toggling one property at a time. Its 92,160 triangles form 1,205 meshlets. WebGPU mode uses a separate canvas, a simple diffuse pass and 16,384 simulated particles. The occlusion test deliberately omits drawing its occluder to make hidden geometry easy to see.

## Lighting

```ts
const env = scene.environment;
env.quality = "high";
env.screenBounce = 0.75;
env.screenReflections = 0.8;

const field = scene.resources.own(new Radiosity3D([
  { position: new Vec3(-2, 1, 0), normal: new Vec3(1, 0, 0), area: 4, albedo: 0xdd482f },
  { position: new Vec3(2, 1, 0), normal: new Vec3(-1, 0, 0), area: 4, albedo: 0xefdbab },
], 6, 32));
env.irradiance = field;
```

Update the field with `field.update({ environment: env, lights }, 3)` when the selected point lights, sun or emission change. Supply active PointLight3D instances in `lights`. Pass a segment visibility function as the optional fourth constructor argument to prevent transport through solid walls. Rebuild cached transfers with `field.rebuild()` after moving patches or changing occluders. Recreate the field to change patch count. Normals point toward the room.

The CPU solver estimates diffuse transfer across 1–256 authored surface patches and 1–8 bounces. It projects onto a horizontal XZ field centred at the origin with a configurable half-extent. The shader attenuates this field with height. A per-update gain preserves bright lights in a filterable 8-bit texture. Cost grows quadratically with patch count and linearly with texel count. Keep fields small. They replace the previous static irradiance slot.

WebGL2 HDR adds screen-space diffuse gathering from depth, normals and current radiance. Strength defaults to zero. Reflections default to one in Cinematic and zero in High. A depth crossing is refined four times with confidence fading and a roughness filter. Keep an environment map for off-screen reflections. Screen-space effects require floating-point render targets and cannot see hidden geometry. The patch field works independently in WebGL2, including Portable.

## Material models and displacement

```ts
const material = new Material3D({
  surfaceModel: "skin", surfaceStrength: 0.8, thickness: 0.45, roughness: 0.52,
});
const scan = await loadScan3D(platform, {
  baseColor: "oak/color.png", normal: "oak/normal.png", roughness: "oak/roughness.png",
  occlusion: "oak/ao.png", height: "oak/height.png",
});
const relief = displaceGeometry(denseMesh, scan.height!, 0.03);
const panel = new Mesh3D(relief, scan.material);
```

The standard PBR path accepts `skin` for wrapped diffuse and wavelength-dependent transmission, `hair` for dual anisotropic highlights aligned to UV V, and `fabric` for a grazing sheen. Use UV-mapped cards or strand meshes for hair. Larger thickness reduces transmission. WebGL2 HDR also diffuses skin colour over neighbouring tissue samples with depth and normal rejection. Native wgpu/Metal supports the direct shading models using existing packet fields. Native has no screen-space diffusion or HDR resolve.

Scans use sRGB base colour and linear data maps. Set `directX: true` to invert the normal map green channel. AO, roughness and metalness take red from identically sized input images and share one packed texture. The WebGL2 renderer uses AO. Both mesh renderers use normal and metallic/roughness maps. Displacement samples the red height channel bilinearly and moves existing static vertices along their normals, with 0.5 as the default centre. It rebuilds normals and bounds without subdividing the input. Dispose the returned geometry and scan separately.

## Models and motion capture

```ts
const asset = await loadModel3D(platform, {
  url: "actors/runner.glb",
  materials: {
    Face: { options: { surfaceModel: "skin" } },
    Jacket: { maps: { baseColor: "jacket/color.png", normal: "jacket/n.png" },
              options: { surfaceModel: "fabric" } },
  },
  captures: [{ name: "walk", url: "motion/walk.bvh", scale: 0.01,
               names: { Hips: "pelvis", Helper: null }, inPlace: true }],
});
const actor = scene.world3D.add(asset.instantiate());
actor.player.play(actor.clips.find(clip => clip.name === "walk")!);
```

Paths above illustrate a project layout. Supply your own licensed files. The engine includes import tools and a procedural demonstration. It ships no new stock model, scan or motion library.

Material keys match authored glTF names. Providing maps replaces the material, options alone modify the imported material. Read `asset.warnings` after instantiation to inspect missing slots or joints. For lower-level mapping, use `loadGltf` with `materialFor(name, slot, original)`. External replacements remain caller-owned. A recipe owns its scan textures. Dispose all instances before disposing the recipe asset.

The BVH binder accepts Y-up clips with compatible local joint axes, respects rotation channel order and applies deltas to the current rest pose. Call `bindBVH3D(text, root, options)` before playback. Destination offsets and proportions come from the target rig. Missing tracks are reported, or rejected with `strict: true`. Map a name to null to ignore it. This assumes compatible rest orientations. Convert mismatched skeletons before import. Existing glTF limits on compressed primitives and transformed texture coordinates still apply.

## Static geometry and GPU submission

```ts
const device = await requestComputeDevice3D();
const pages = new Set<GPUPage3D>();
const target = { format: "rgba8unorm" as const };
const stream = streamGeometry3D(world, 32, material, async (x, z, signal) => {
  const response = await fetch("/tiles/" + x + "_" + z + ".big", { signal });
  if (!response.ok) throw Error("Missing geometry page");
  return response.arrayBuffer();
}, console.error, {
  concurrency: 3,
  mount(mesh) {
    if (!device) return () => {};
    const page = new GPUPage3D(device, buildMeshlets3D(mesh.geometry), target);
    pages.add(page);
    return () => { pages.delete(page); page.dispose(); };
  },
});
stream.focus(camera.x, camera.z, 1, 1);
```

Use `encodeGeometryPage3D(geometry)` at build time for each world-space tile. The versioned binary layout stores positions, normals, UVs, optional UV1 and indices in little-endian 32-bit words. Each decoded page defaults to a 32 MiB input budget. Reads are asynchronous. Decode, sorting and upload happen on the caller thread. Move preprocessing to a worker for large tiles. Call focus as the player moves. Dispose the stream on exit. The material is caller-owned.

Meshlets group nearby triangles by Morton order, capped by default at 64 distinct vertices and 124 triangles. Use `visibleMeshlets3D` for a CPU visibility query. WebGPU tests cluster spheres against the frustum and up to 64 supplied solid world-space boxes before compacting indices. Only perspective views enable the box test. Conservative occluders must fit entirely inside solid geometry. This is explicit occlusion, without a depth pyramid or automatic scene analysis.

For a WebGPU render target, create `new GPUParticles3D(device, count, target)` once. Each frame use matching colour and depth attachments. Depth defaults to depth24plus. The device and render pass belong to the caller.

```ts
camera.updateMatrices(width / height);
const encoder = device.createCommandEncoder();
for (const page of pages) page.cull(encoder, camera, environment.occluders);
particles.simulate(encoder, camera, dt);
const pass = encoder.beginRenderPass(descriptor);
for (const page of pages) page.draw(pass);
particles.draw(pass);
pass.end();
device.queue.submit([encoder.finish()]);
```

Update each GPU object once per queue submission. Page pipelines are shared by device and attachment formats. The default draw uses opaque diffuse shading. Custom pipelines can reuse `positions`, `normals`, `visibleIndices` and `indirect`. Simulation and draw counts stay on the GPU. Dispose particles and pages and recreate them on device loss. The compute path is opt-in. The engine's existing WebGL2 canvas remains separate. Choose one geometry presentation path per view. Use normal scene meshes and SpriteEmitter3D when GPU compute is unavailable.

## Verification

Run `bun test tests/rendering.test.ts`, `bun run check:3d` and `bun run check:compute`. The latter requires a WebGPU-capable Chrome installation. Browser probes check real pixel changes, indirect index counts against the CPU reference and particle state across frames. The native mesh suite runs from `kernel` with `cargo test --locked --features render --lib render::mesh -- --include-ignored`.

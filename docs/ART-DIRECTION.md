# Art direction in Blackiron 0.32.4

Use the features independently on a scene, material or mesh. A game can keep standard lighting and use only a selection silhouette, or combine a custom ramp with film grain. Existing scenes need no profile.

## Start with a scene

```ts
import {
  applyRenderingProfile3D, createColorLut3D, renderingProfile3D,
  DriftField3D, mountArtPanel3D,
} from "@blackiron-studio/engine/three";

const env = scene.environment;
const profile = renderingProfile3D("illustrated");
profile.lighting = { ...profile.lighting, diffuseBands: 8, bandSoftness: 0.35 };
applyRenderingProfile3D(env, profile);

// Smooth specular highlights on armour. Keep the scene settings for the rest.
armour.material.lighting = { diffuseBands: 0, specularStrength: 1.4 };
shield.material.lighting = false;
```

Each call to `renderingProfile3D` creates fresh settings. `applyRenderingProfile3D` resets the five art fields and the cinematic, resolutionScale and contactOcclusion settings, then assigns your profile. The camera, lights, shadow maps and quality tier stay under game control. To preserve your existing lens settings, include `cinematic: env.cinematic` in the profile or set individual environment properties directly.

| Profile | Starting point |
| --- | --- |
| neutral | Continuous lighting and full resolution with no art passes |
| illustrated | Ten soft bands, warm contours and tinted shadows |
| industrial | Stronger specular response, cool rim light and light grain |
| nocturne | Red rim, violet shadows and the landscape lens |
| limited | Five diffuse levels, RGB565, 4×4 ordered dither and dark lines |

## Light and materials

Set `env.lighting` or override individual properties on `material.lighting`. Standard and Lambert shading accept 2–64 diffuse bands or 0 for continuous light. Softness goes from 0 to 1. Supply two to four packed RGB multipliers in `diffuseRamp` to tint light from grazing to head-on. A ramp also works without bands.

```ts
env.lighting = {
  diffuseBands: 12, bandSoftness: 0.25, contrast: 1.08,
  diffuseRamp: [0x8072aa, 0xffc694, 0xfffada],
  shadowTint: 0xbeb5de, specularStrength: 0.9,
  rimColor: 0xffc391, rimStrength: 0.12, fresnelPower: 4,
};
```

Specular strength controls the standard material's reflections. Existing normal maps, emission and specialised material responses remain available. Unlit surfaces skip lighting. Set `material.lighting = false` to opt out of scene lighting adjustments. A material shared across meshes affects all of them.

For crisp maps use `texture.withSampling("nearest")`. For distant surfaces try `texture.withSampling("linear", "linear-mipmap-linear")`. These create independent copies, preserving the original pixels and wrap settings. Create them once and reuse them.

## Colour management

```ts
const lut = createColorLut3D(16, (r, g, b) => [r, g * 0.95, b * 0.8]);
env.colorGrading = {
  lut, lutStrength: 0.35, contrast: 1.06, saturation: 0.92,
  shadows: 0xddddee, midtones: 0xffffff, highlights: 0xffedd8,
  grain: 0.01, colorDepth: "rgb565",
  dithering: { pattern: "blueNoise", strength: 0.6, shadows: 0.5, midtones: 1, highlights: 0.25 },
};
```

The LUT samples all three colour channels with trilinear interpolation. The callback receives and returns values in [0, 1]. You can supply an RGBA8 Texture3D with side N from 2 to 64 and dimensions N² × N. Red varies across a slice, green down the rows and blue across horizontal slices. Generate it once. Native packets retain unchanged LUTs.

Colour grading runs on the resolved world before 2D composition. Tone tints multiply the shadows, midtones and highlights. Grain and dither use stationary pixel coordinates. Dither options are `bayer4`, `bayer8` and `blueNoise`. Use `rgb555`, `rgb565` or a tuple of 1–8 bits per channel. Optional `scanlines`, `phosphor` and `curvature` range from 0 to 1.

For a fixed palette, set `env.colorGrading = { palette: [0x161523, 0x53303b, 0xd89059, 0xffebcb] }`. The final stage picks the nearest of up to 64 colours using weighted RGB distance. Later game-wide post effects and overlays can still change output pixels. Disable those if you need an exact final palette. Larger palettes require more comparisons per pixel.

## Selection and visibility

```ts
env.outlines = {
  taggedOnly: true,
  groups: {
    ally: { color: 0x8ddedf, thickness: 1.5, strength: 0.75 },
    target: { color: 0xffb03d, thickness: 2, highlight: 0.08, occluded: 0.5 },
  },
};
knight.outlineGroup = "target";
weapon.outlineGroup = "target";
wall.outline = false; // still blocks the knight
```

Set `mesh.outline` for direct overrides, including without a scene outline setting. Use the same group for parts that belong together. Group boundaries, relative axial depth jumps (`depthThreshold`, default 0.012) and geometric normal changes (`normalThreshold`, default 0.35 in 1 − dot units) produce inner contours. The width is 0.25–8 output pixels. Widths below one attenuate the line. Up to 32 distinct group and style combinations can be visible at once.

Opaque and alpha-tested world geometry contributes to a single-sample, unjittered mask. Blended surfaces and first-person viewmodels do not contribute. A nonzero `occluded` tints the silhouette through cover and adds a draw for each marked batch. Where marked silhouettes overlap the last draw wins. The effect requires a submitted mesh. Hidden or streamed-out objects cannot be marked. The mask is composited over the resolved world, so lines can appear over transparent surfaces or weapons.

## Grounding and atmosphere

```ts
env.contactShadows = {
  strength: 0.7, radius: 0.6, falloff: 2, bias: 0.01,
  occlusion: 0.5, color: 0x20182f,
};
env.fogVolumes = [{
  center: { x: 2, y: 0, z: 1 }, radius: 4, density: 0.14, color: 0x8596ac,
}];
const dust = scene.world3D.add(new DriftField3D({
  count: 100, extent: { x: 8, y: 3, z: 8 },
  velocity: { x: 0.04, y: -0.07, z: 0 }, turbulence: 0.16,
  color: 0xf6d8b7, size: 0.012, seed: "hall",
}));
dust.sample(elapsedSeconds); // call each frame with absolute simulation time
```

Contact rays and ambient occlusion operate independently of screen reflections. When configured they replace the legacy HDR contact occlusion term. Use zero strength for ambient occlusion alone or zero occlusion for directional contacts alone. Radius and bias are world distances. Increasing falloff reduces the influence of distant occluders. These screen-space effects cannot see off-screen surfaces or hidden layers. Keep shadow maps for distant shadows.

Up to four spherical fog volumes accumulate in array order. Density is extinction per world unit along the visible ray. A large sphere centred below a floor can form a local mist bank. A material with `fog: false` and first-person viewmodels skip local fog. Use rising velocity for embers and falling velocity for ash. Each field supports 1–4096 retained motes and shares its geometry and material.

## Live tuning and cost

Run `bun scripts/export-art-lab.ts Art-Lab.html` and open the file in a WebGL2 browser. Drag to orbit. Compare the original with the edited scene, mark the ship, or download the edited profile as JSON. To add the same controls to a browser game, use a container in your existing tools UI.

```ts
const panel = mountArtPanel3D(document.getElementById("tools")!, env);
panel.load("industrial");
panel.compare(true);  // show the state at mount time
panel.compare(false); // restore edits
const settings = panel.profile;
panel.dispose();      // remove controls and restore the initial state
```

The lab's benchmark freezes simulation, warms each configuration for five frames and measures the median of 24 frames at 1152 × 768 including one synchronous pixel readback per frame. This measures rendering and synchronization together. Compare settings on the same hardware under similar load.

- Material adjustments and fog require no extra render target. Without a display effect or explicit scaling there is no new full-screen pass.
- Grading needs one scene colour texture. Outlines and contact shading share one auxiliary geometry pass with about 8 extra bytes per output pixel for mask and depth. They can be expensive in dense scenes. Disabling both releases those full-size buffers.
- Explicit `resolutionScale` from 0.5 to 1 reduces the 3D colour resolution independently of the HUD, outlines and display pattern. Portable WebGL2 and native wgpu use nearest sampling for the scaled resolve. WebGL2 HDR keeps its existing film resolve.
- WebGL2 and native wgpu implement these art settings. The live DOM panel is browser-only. Existing backend differences such as HDR lens effects, TAA and FXAA remain. Rebuild the native host and scripts together for the extended material data. The updated host reads legacy mesh packets.

## Verification

Run `bun run typecheck`, `bun test`, `bun run check:3d`, `bun run check:reproducible` and `bun run check:gallery`. With a GPU adapter, run the following in the kernel directory.

```sh
cargo test --locked --lib --features physics,physics3d,render,codecs
cargo test --locked --lib --features physics,physics3d,render,codecs render::mesh::tests -- --ignored --test-threads=1
```

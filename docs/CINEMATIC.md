# Cinematic rendering in Blackiron 0.31

Set `scene.environment.cinematic` per scene. Existing scenes can leave it undefined. Each call to `cinematicPreset3D` creates independent settings, including the nested lens and atmosphere objects.

```ts
import { Scene3D, cinematicPreset3D } from "@blackiron-studio/engine/three";

const scene = new Scene3D();
const env = scene.environment;
env.quality = "high";
env.cinematic = {
  ...cinematicPreset3D("landscape"),
  taa: 0.74,
  bloom: 0.35,
  toneMapping: "aces",
  depthOfField: {
    focus: "cameraTarget",
    focusRange: 1.5,
    aperture: 0.04,
    strength: 0.25,
    maxBlur: 6,
  },
  atmosphere: {
    haze: 0.15,
    density: 0.012,
    baseHeight: 0,
    heightFalloff: 0.45,
    scattering: 0.3,
  },
};
```

| Preset | Starting point | Example |
| --- | --- | --- |
| `strategy` | Broad sharp area, three-pixel blur cap, no temporal jitter | Tidekeep battlefield |
| `portrait` | Narrow focus and stronger background separation | Lumen Salvage studio, opened with `?studio=1` |
| `landscape` | Moderate depth blur and low-lying mist | Elevated outdoor cameras |
| `action` | Light haze and no lens blur, preserving the game's TAA and bloom settings | Signal Breach and Lumen Salvage gameplay |

## Camera and focus

Focus is an axial distance in world units. The default `"cameraTarget"` tracks the distance between the camera and its look-at target each frame. A positive number fixes the focus plane. Set `focusRange` to the desired sharp half-width on either side of the plane. For example, focus 10 and range 2 keep depths 8 through 12 sharp.

`aperture` is a normalized blur scale from 0 to 1. For a perspective camera it describes the radius at infinity as a fraction of image height before multiplying by `strength` (0 to 1). Orthographic cameras scale the depth difference by focus distance. `maxBlur` caps the radius at 0 to 32 output pixels. Start with 3 to 8. Large discs can show grain around small bright lights.

The WebGL2 lens runs after temporal resolve and before the 2D overlay. It reads scene depth and the sharp history texture, avoiding feedback from blurred frames. The extra fullscreen pass skips in-focus pixels and otherwise samples a 20-point disc with depth rejection. First-person geometry in the reserved depth band stays sharp. Translucent effects without depth writes inherit the underlying surface's depth. Thin silhouettes can show artifacts because only the visible depth layer is available.

Use `depthOfField: false` to skip this pass. The independent `post.focus` control still applies a screen-space tilt-shift effect. Leave it disabled when evaluating optical focus.

## Light and air

- `haze` controls uniform distance extinction per 30 world units (0 to 10).
- `density` is the additional layer density per unit at `baseHeight` (0 to 10). Set `heightFalloff` to the inverse scale height (0 to 100). A value of 0 keeps the layer uniform.
- `scattering` (0 to 5) brightens views toward the sun and adds slight extinction. The effect uses the environment's fog color, sun color, intensity and direction.
- The shader integrates an exponential height layer along each viewing ray. This approximates single scattering. It does not simulate multiple scattering or shadowed volumetric clouds.
- Legacy fog still applies. Reduce `fogDensity` when adding haze to an already foggy scene. Set a material's `fog` to false to exempt it from both. The new layer skips viewmodels.

## Quality and cost

| Feature | WebGL2 HDR | Portable WebGL2 | Native wgpu / Metal |
| --- | --- | --- | --- |
| Depth focus and TAA | Yes | Skipped | Skipped |
| Height fog, haze and sun scattering | Yes | Yes | Yes |
| Tone curves, bloom and geometry | Yes | Yes | Yes |

Choose `high` or `cinematic` quality for HDR on supported devices. When quality is unspecified, an active lens or an explicit cinematic TAA weight requests HDR. Explicit `portable` quality takes precedence. Missing floating-point targets also select the portable path.

`taa` (0 to 0.94) overrides `temporalWeight`. Zero disables jitter and history contribution. `bloom` (0 to 10) overrides scene bloom strength while keeping the post settings for threshold and passes. Omitted values retain the game's settings. Tone mapping accepts `"aces"` (default approximation), `"reinhard"` or `"linear"` (clipped). Materials with `toneMapped: false` retain their authored palette response.

## Geometry

Use `Geometry3D.beveledBox(width, height, depth, radius)` for one-off pieces. For repeated components use a bounded cache and form the bevel at the final dimensions so edge widths stay consistent.

```ts
import { BeveledBoxCache3D } from "@blackiron-studio/engine/three";
const shapes = new BeveledBoxCache3D(128);
const stone = shapes.get(1.2, 0.6, 0.75, 0.035);
```

Treat returned geometry as shared. Clearing or evicting entries drops cache references and leaves live meshes intact. Dispose of geometry when all users are finished. Tidekeep batches beveled blocks for medium-sized details and keeps simple geometry for thin trim and large ground pieces.

## Verification

Run `bun test tests/cinematic.test.ts` and `bun run check:3d`. The HDR regression focuses two striped surfaces at the same screen height and switches focus between them. It also checks the HUD, height fog, sun direction, material exclusions and tone curves. Native GPU tests include a pixel readback for height fog and Reinhard output.

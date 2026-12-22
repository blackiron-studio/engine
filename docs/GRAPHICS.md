# Graphics without sprites

`Graphics2D` retains tessellated triangles and draws them through the existing renderer. Build shapes once, then animate the node's transform. It supports simple concave polygons in either winding, ellipses, rounded rectangles and round-capped polylines. Geometry is culled in screen space and uses the atlas white texel; no image assets are needed.

```ts
import { Graphics2D } from "@blackiron-studio/engine/scene";
const badge = scene.world.add(new Graphics2D(100, 120));
badge.roundedRect(-32, -20, 64, 40, 10, 0x284e60);
badge.ellipse(0, 0, 12, 12, { color: 0xf3c775, alpha: 0.9 });
badge.polygon([[-4, 0], [0, -8], [4, 0], [0, 8]], 0xffe6ad);
```

Call `clearGraphics()` to rebuild a shape. `clear()` retains its existing Node meaning: remove child nodes. `triangleCount` reports tessellation size. Polygon holes and intersecting outlines are unsupported. Stroke joins overlap; translucent strokes can darken at joints. These are filled triangles without analytic antialiasing, so inspect the result at your target pixel density.

Wisp Hollow demonstrates this API in an actual game: its hero, trees, shrubs, rocks, shrine, trail and HUD panels use retained geometry. Its existing sprite/rig alternatives remain available with K.

# Choosing a dimension

- Use `Scene` and `Node2D` for flat 2D. Lighting, particles and procedural graphics work alongside imported art.
- Use projected `Camera2D`, node height and `IsoTileMap` for sprite-based 2.5D. Highground demonstrates terrain height, ground picking, jump arcs and depth sorting.
- Use `Scene3D`, `Node3D` and `Mesh3D` for actual 3D. Choose an orthographic camera for geometry-based 2.5D, or perspective for 3D. Lumen Salvage demonstrates the latter.

These modes share the application, scene lifecycle, input and canvas UI. 3D coordinates use Y up and X/Z as the ground plane. Existing projected 2.5D uses X/Y ground plus Z height; conversions must be explicit when mixing data. 2D `PhysicsWorld` must not be treated as a 3D solver.

# Local lights, sun cascades and warm-up (3D)

All of this is off by default. A scene that uses none of it compiles the same shaders, allocates the same targets and renders the same pixels as before.

## Spot lights and local shadows

```ts
const lamp = scene.world3D.add(new SpotLight3D(0xffd9a0, 120, 18, 24, 46)); // colour, intensity, range, inner and outer angle
lamp.setPosition(-7, 6, 5).aimAt(-1, 0, 0);
lamp.castShadow = true;
```

Angles are full cone angles in degrees, like `Camera3D.fov`. `aimAt` takes a point in the parent's space, as `position` does; `direction` is in the lamp's own space, so a lamp mounted on a turning node turns with it. Falloff matches point lights, 1 / (1 + d²), so a lamp several metres up needs an intensity around 100.

Set `castShadow` on a `PointLight3D` too. It needs six tiles against a spot's one. Up to four spots and two point lights cast at a time: the nearest and brightest whose reach is in view win, and the rest still light the scene without a shadow. Lower the budget with `environment.localShadows = { spots: 2, points: 1, resolution: 512 }`. `resolution` is a spot's tile; a point light's faces are half that.

A tile is redrawn only when its light or a caster inside its reach changes. Flag scenery with `staticShadow = true` so a character walking through a light redraws only itself over the stored scenery. Skinned, windblown and water meshes always count as movers. Set `castShadow = false` on a lamp's own housing, or raise `light.shadowNear`.

| Host and quality | Spot cone | Local shadows |
| --- | --- | --- |
| WebGL2 `"high"` and `"cinematic"` | yes | yes |
| WebGL2 portable, or no float targets | yes, among the eight strongest lights | no |
| Native wgpu/Metal | no: lights as a point light of the same colour, intensity and range | no |
| Canvas | `Scene3D` is not supported there | |

On native the light also reaches behind the lamp. Reduce `range` or `intensity` there if it shows. `environment.shadows = false` turns local shadows off as well and frees their memory. `Radiosity3D` respects cones.

## Sun shadows for large scenes

```ts
scene.environment.shadowCascades = { count: 3, distance: 120 };
```

Two to four maps are fitted to the view, each `shadowMapSize` wide (2048 at most), and fade into each other. They move in whole texels, so edges do not crawl as the camera moves. They replace the single sun map and the cinematic near map, so `shadowTarget`, `shadowExtent` and `cascadeTarget` no longer matter in that view. Raise `casterDistance` (100) if tall objects outside the view should throw shadows into it. Works at every WebGL2 quality with a perspective camera. Orthographic views and native hosts keep the single map, so leave its settings in place.

For a single map that follows the player, `environment.stableShadows = true` snaps it to whole texels.

## Warm-up

```ts
override ready() {
  this.loading = true;
  void warmUp3D(this, { looks: [{ outlines: {} }, { quality: "cinematic" }], localLights: true }).then(() => (this.loading = false));
}
```

`warmUp3D` compiles shaders, uploads the geometry and textures of the whole scene (hidden nodes and unused detail levels included) and draws each look once where the next real frame covers it. The scene must be attached and drawing: put a loading panel over it. Work is spread over the following frames, about `budget` milliseconds of uploads each. List later content in `resources`. The promise resolves with `ready: false` when the scene leaves first, or on native hosts, which have nothing to prepare here.

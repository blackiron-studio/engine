# High-resolution procedural art

Blackiron paints art in code. Since the visual upgrade it paints smooth, anti-aliased,
high-resolution illustration as well as pixel art, and bakes textured 3D surfaces, skies and
organic shapes. Everything runs headless and identically on WebGL2 and the native hosts.

## 2D: high-resolution sprites

```ts
import { defineSprite, pen, path, linear, radial, conic, noise } from "@blackiron-studio/engine/art";

defineSprite("ui.coin", { w: 24, h: 24, density: 3 }, (p) => {
  const v = pen(p);                       // draws in logical units (here 24 x 24)
  v.circle(12, 12, 10, radial(9, 8, 12, [[0, "#fff3b0"], [1, "#e09a2c"]]));
  v.ring(12, 12, 8, 1.2, "#b86e14", { opacity: 0.6 });
  p.bevel({ size: 2, strength: 0.5 });
  p.dropShadow({ dy: 1.5, blur: 2, opacity: 0.4 });
});
```

- `density` is texels per logical unit. The sprite's size in the game stays `w` x `h`; the
  painter is `w * density` texels. Use 2 for art drawn near 1:1 on a 2x display, 3-4 for UI
  and small icons that are scaled up. High-resolution sprites sample smoothly and skip the
  palette style bible by default (`smooth`, `style` override).
- `pen(painter)` draws anti-aliased vector shapes in logical units: `fill(path, paint)`,
  `stroke(path, width, paint)`, `circle`, `ellipse`, `rect`, `roundRect`, `ring`, `line`,
  `flood`, with `save/restore/translate/scale/rotate`.
- `path()` builds shapes: `moveTo/lineTo/quadTo/cubicTo/close`, `arc`, `ellipse`, `circle`,
  `rect`, `roundRect(x,y,w,h,r | [tl,tr,br,bl])`, `polygon`, `smoothPolygon` (Catmull-Rom
  blobs for leaves, clouds, hair), `star`.
- Paints: a colour, `linear(x0,y0,x1,y1,stops)`, `radial(cx,cy,r,stops,ry?)`,
  `conic(cx,cy,angle,stops)`, or a function `(x, y) => [r, g, b, a]`.
- Options on every fill: `opacity`, `blend` (`normal`, `multiply`, `screen`, `overlay`,
  `soft-light`, `add`, `darken`, `lighten`, `inside` = paint only on existing pixels,
  `behind`, `erase`), and `rule: "evenodd"` for holes.
- Painter effects (radii in logical units): `blur(r)`, `dropShadow({dx,dy,blur,color,opacity,spread})`,
  `glowOutside(color, blur, opacity)`, `innerShadow({...})`, `bevel({size,strength,lx,ly})`,
  `gradientMap(stops)`, `shade((x,y,u,v) => rgba | null, {mode})`, `layer(fn, {mode, opacity})`,
  `composite(src, {...})`, `bleed()`, `blank()`, `copy()`.
- Noise (`noise.*`): `perlin`, `fbm`, `ridged`, `turbulence`, `worley` (cells: `f1`, `f2`,
  `id`), `warped`, `hash01`, `smoothstep`. Pass `period` to tile seamlessly.
- Tiles: paint them opaque to the edge; the atlas extrudes their edges so they never seam.
  Use the same `density` on every tile of a TileMap and pass `smooth: true` when drawing
  batches, nodes or pools (single sprites pick it up from the region).
- Built-ins `__ring` and `__disc` are now smooth and round at any size; `__blob` and
  `__cone` sample smoothly.

### Several texture sheets, and art by level

Art that does not fit one 4096 × 4096 texture goes on to further sheets by itself; nothing in a
game changes. A single picture must still fit one. What stays loaded all the time still takes
memory all the time, though: 64 MB a full sheet, twice that with normal maps. Put the art of a
level, or of one fighter, in a group, and load it when it is needed:

```ts
import { assetGroup, defineImageSprite } from "@blackiron-studio/engine/art";

assetGroup("harbour", () => {
  defineImageSprite("harbour.back", "assets/harbour.png", { smooth: true });
  defineHarbourProps();
});

app.scenes.change(new LoadingScene());        // first leave the scene that shows the old art
await app.useArt("harbour", "fighter-ada");   // exactly these: the others are let go first
app.scenes.change(new Harbour());
```

- `app.loadArt(...groups)` adds, `app.unloadArt(...groups)` lets go, `app.useArt(...groups)` does
  both. `app.loadedArt` lists what is there. A sprite whose group is not loaded draws the magenta
  placeholder and says which group it is missing.
- A build paints and packs every group ahead of time into files of its own, fetched when asked
  for. Definitions run at start as before, so animations and hitboxes are known at once.
- `app.artProgress(...groups)` says how far along groups are, from 0 to 1, for a loading bar. Read
  it every frame: in a web build it follows the bytes that have arrived, it never goes back, and it
  is 1 only once all of them can be drawn. Native builds and `dev` count whole groups.
- A download that fails is tried again, five times over about eight seconds, when the connection
  dropped or the server was busy. After that, or at once when the file does not exist, the game
  makes the art from its source pictures and says so in the console. That is slower and takes more
  memory. If the pictures cannot be loaded either, `loadArt` rejects and the game can call it again.
- The function given to `assetGroup` must not be `async`: import modules first, then define.
- `blackiron atlas` lists every sheet and group with the memory it takes.

### Smaller in memory, cleaner when shrunk

Two switches in `blackiron.json`, both for `smooth` art only; pixel art stays exact.

```json
{ "render": { "compress": true, "mipmaps": true } }
```

- `compress` ships smooth sheets as BC7 and ETC2 blocks, and each player's GPU gets the one it
  reads: a quarter of the memory. The loss is small and shows most in smooth gradients. Where a
  GPU reads neither, the game still runs, on plain textures. Builds only; `dev` and a
  `--single-file` export, which paint their art at start, show it plain.
  A web download can grow, as blocks pack less well than flat colour does. A native build holds
  both forms.
- `mipmaps` keeps smaller copies of smooth sheets, so art painted at 4K neither shimmers nor breaks
  up when it is drawn small. It takes a third more memory, so together the two take a third of
  plain art. The copies go down to an eighth of the size.

### A small download for painted art

Compressed blocks are small in memory but large to fetch. With `compress` on, `webp` lets
computers download the same art as WebP pictures and compress it for the GPU as it arrives:

```json
{ "render": { "compress": true, "mipmaps": true, "webp": true } }
```

- One game's paintings and their light went from 54 MB to 14. `true` is quality 82; give a number
  from 1 to 100 instead to trade size for detail. Alpha is always exact, and pixel art is untouched.
- The work happens in a worker, so the game keeps running: about a second for a 10-megapixel sheet
  with light. Memory on the GPU is the same as with `compress` alone.
- Phones still fetch the ready-made ETC2 files, as do native builds. So does a browser that has no
  such worker, or that alters what a canvas returns for privacy; it fetches BC7 where it can.
- A build with `webp` leaves out the exact copies of smooth sheets, the largest files of all.
- Building it needs the engine's own packages: run `bun install` once in the engine folder.

### Light on turned and bent sprites

Normal maps follow the sprite: mirrored with `flipX`, turned, or bent by a `Skin2D`, the side
toward the light is the bright one. `Skin2D` takes a `material` like a `Sprite` does, so a bent
painting can flash when hit (`{ kind: "flash", p0: 1 }`), dissolve, or carry an outline. An outline
needs a clear border in the art. The Canvas 2D fallback shows the flash only.

### Art direction that reads as professional

- Draw silhouettes first, then three values of light: a gradient body, a darker occlusion
  where shapes meet, a bright rim or bevel toward the light. Keep one light direction (top
  left) across every sprite.
- Layer soft shadows under objects (`dropShadow`, or an ellipse at low opacity) so things
  sit on the ground.
- Use a restrained palette with one accent colour; tint shadows toward blue or purple and
  lights toward warm.
- Ground and large surfaces need texture: `shade` with `fbm` and `worley`, not flat fills.
- Use 2D lights, bloom and the colour grade (`post`) for mood; keep UI crisp and legible.
- Depth of field: `post.focus` (0-1) blurs the world above and below a sharp horizontal band,
  a tilt shift that makes a top-down scene read as a lit diorama. `focusBand` sets the band's
  half-height (fraction of half the screen, 0.35 by default) and `focusY` its centre from the
  top (0.5). The UI layer is never blurred. Pixel art lit this way, with bloom and soft lights,
  gives the "HD-2D" look.

## 3D: surfaces, sky and shapes

```ts
import { surfaceMaterial, SkyDome3D, terrainGeometry, blobGeometry, texturedBoxGeometry } from "@blackiron-studio/engine/three";

const stone = surfaceMaterial("tiles", { color: "#e2d6bc", repeat: 4, size: 512 });
scene.world3D.add(new SkyDome3D(scene.camera3D, { zenith: "#4f86c4", horizon: "#e4ecea", sunDirection: scene.environment.sunDirection, clouds: 0.4 }));
scene.world3D.add(new Mesh3D(terrainGeometry({ width: 200, depth: 200, height: (x, z) => ..., uvScale: 0.2 }), surfaceMaterial("grass")));
scene.world3D.add(new Mesh3D(texturedBoxGeometry(4, 1, 2, { uvScale: 0.5, bevel: 0.04 }), surfaceMaterial("bricks")));
scene.world3D.add(new Mesh3D(blobGeometry({ radius: 1, roughness: 0.3, flattenBelow: 0.3 }), surfaceMaterial("rock")));
```

- `surface(kind, opts)` / `surfaceMaterial(kind, opts)`: tileable colour, normal and
  metallic-roughness maps for `tiles`, `concrete`, `plaster`, `metal`, `hex`, `grass`, `dirt`,
  `rock`, `sand`, `planks`, `bricks`, `cobbles`. Options: `color`, `accent`, `repeat`,
  `size`, `seed`, `bump`, `variation`, `wear`, plus any Material3D option.
- Textures need world-scaled UVs: `texturedBoxGeometry`, `terrainGeometry({uvScale})`,
  `tiledPlaneGeometry`, `blobGeometry({uvScale})`. Built-in primitives stretch 0..1 per face.
- `SkyDome3D(camera, skyOptions)` follows the camera, unlit and unfogged; set the
  environment fog colour near the sky's horizon colour.
- `Material3D({ fog: false })` excludes a material from distance fog.
- Metals reflect the environment's sky and ground colours (a hemisphere reflection in both
  the WebGL and native shaders), so polished metal no longer goes black away from lights.
- `texturedCylinderGeometry` and `boxUVs(positions, normals, scale)` give world-scaled UVs to
  cylinders and to any geometry you build.
- `skyTexture(options)` caches by options, so scene restarts reuse the baked sky.
- Do not spread a `Material3D` into new options (`{...mat}`): it copies the material's
  `id`. Build materials from plain option objects instead.

## Seeing the result without windows

`bun scripts/shoot.ts <project> --steps "frames:60;shot:title;key:Enter;frames:90;shot:play"`
renders the game in headless Chrome and writes PNGs to `.blackiron/shots/<project>/`. Steps:
`frames:N`, `key:Code`, `hold:Code:N`, `press:action`, `tap:x,y`, `eval:js`, `shot:name`.
Steps split only before a step name, so `eval` code may contain semicolons; `--size WxH`
renders another layout (for example `--size 540x960` for portrait).

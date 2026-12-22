# Drawing between fixed steps

The simulation runs at a fixed 60 steps a second. On a 90, 120 or 144 Hz screen some frames then show the same step twice, and motion judders. With interpolation on, every frame is drawn part of the way between the last two steps, so motion is even. It is off by default.

```json
{ "render": { "scale": "native", "snap": "none", "interpolate": true } }
```

To compare in a running game, set `blackiron.interpolation.enabled` in the browser console. `snap: "none"` matters as much: with the default `"world"`, the camera still moves in whole logical units.

```ts
hero.x = door.x;
hero.resetInterpolation();       // a teleport: show it there, do not sweep across the screen
this.camera.x = room.x;
this.camera.resetInterpolation(); // a cut
cursor.interpolate = false;      // always draw this node at its real position
```

- **What is blended:** position, height, rotation (the short way), scale of every `Node2D`, in the world and the UI, and the camera's position, height, zoom and shake. A scale that changes sign flips at once.
- **What needs no call:** new nodes, nodes moved to another parent, nodes that were hidden, scene changes, `PhysicsBody2D.teleport`, and anything moved outside a step, such as by a pointer drag or a resize.
- **Game logic is not affected.** `x`, `y`, `camera.x`, `toLocal`, `toScreen`, `positionIn` and hit tests give real positions, the same at any refresh rate. Inside `render(ctx)` they, and the camera, give the ones being drawn. `node.world`, `ground` and `worldZ` always hold the last drawn transform, so do not base game logic on them.
- **Cost:** what is on screen is up to one step (17 ms) behind the simulation.
- **Not covered:** opacity, sprite frames, and things a node draws from its own data: `SpritePool`, `ParticleEmitter`, `Trails`, `Beams`, `Decals`, `LightPool`, `TextPops`, `Motes`. They move once a step, as before; a trail can reach up to one step ahead of the sprite it follows. `Node3D` is not covered either.
- **For other renderers and custom drawing:** `app.interpolation.alpha` is how far the frame is from the step before (0) to the last one (1), and is 1 when off. `app.interpolation.step` counts the steps.

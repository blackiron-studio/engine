# Characters and animation · 0.28

## Try the rig

From `examples/lumen`, run `bun run dev` and append `?studio=1` to the game URL. The studio runs in a WebGL2 browser. A useful starting pose is `?studio=1&motion=wave&face=wink&turn=0.45`. Add `&camera=face` to inspect the eyelids. Turn is in radians.

- Drag Pip to inspect the silhouette. Try **Run** and reverse the wind to see the scarf and tail move independently.
- Switch from **Wave** to **Dash** midway through a gesture. Use **Pause** and **Step** to inspect the transition in increments of 1/60 second. The speed slider changes continuous playback.
- Try **Face close-up** and switch between **Grin**, **Surprise**, **Sleepy** and **Wink**. Blinking also runs independently.
- Choose **Play Lumen** or press Escape, then press Enter. The game uses a lighter version of the same rig. Moving, jumping, landing, dashing, getting hit and collecting cores drive poses and effects.

See `examples/lumen/src/courier.ts` for the rig and `studio.ts` for controls, lighting and playback. The eight limb joints and five tail joints feed five independently skinned meshes. The face, ears, props and scarf have separate controls.

## Drive a character

Import the following classes from `@blackiron-studio/engine/three`. Bind clips to the same instance of a rig, establish the rest pose, then create the machine. This example assumes a running cycle with a duration of at least 0.45 seconds.

```ts
import { AnimationClip3D, MotionMachine3D } from "@blackiron-studio/engine/three";

function locomotion(idle: AnimationClip3D, run: AnimationClip3D, onStep: () => void) {
  const machine = new MotionMachine3D<{ speed: number }>(
    {
      idle: { clip: idle },
      run: { clip: run, events: [{ at: 0.15, name: "step" }, { at: 0.45, name: "step" }] },
    },
    "idle",
    [
      { from: "idle", to: "run", when: (s) => s.speed > 0.2, duration: 0.14 },
      { from: "run", to: "idle", when: (s) => s.speed < 0.1, duration: 0.2 },
    ],
  );
  machine.onEvent = (name) => { if (name === "step") onStep(); };
  return machine;
}
```

Call `machine.advance(dt, { speed })` once per simulation tick, with time in seconds. The first matching transition wins. A wildcard source `"*"` matches any state. Use `loop: false` for a one-shot clip and the third guard argument for completion. Call `enter(name, 0)` for a hard cut. Avoid running two players on the same channels.

A crossfade samples both clips, interpolating rotations along the shortest quaternion arc. Unkeyed channels return to their captured rest values. Interrupting a fade captures the displayed pose. Only the active state fires markers. Catch-up covers at most eight loop indices per update.

## Apply constraints and expressions

1. After sampling, call `limb.solve(root, target, pole)` on a `new LimbIK3D(upperLength, lowerLength)`. All three points use the same local space. Parent `upper` and `lower` as siblings under the rig. The default bind axis points down. An unreachable target returns false and leaves the clamped endpoint in `tip`. Supply contact targets from gameplay if the feet need to follow terrain.
2. On imported glTF transforms call `node.setMorph("smile", 0.8)` after any clip writing weights. Names come from `mesh.extras.targetNames`, with decimal index strings as fallback. For custom meshes, pass a base geometry, material and named Float32Array position deltas to `MorphMesh3D`. Calling `apply({ happy: 0.7 })` clears omitted shapes and refreshes normals when weights change. Morph work runs on the CPU.
3. Use `new Spring3D(3).step(target, dt)` with a persistent spring per moving part. Frequency is in Hz. Call `reset(position)` on teleport. Attach `Cloth3D(width, length, material, columns, rows)` to the shoulder or collar. The top edge stays pinned. Supply local acceleration and optional local collision spheres via `simulate(dt, force, [{ center, radius }])`. The cloth uses 120 Hz substeps with a 100 ms catch-up cap. It supports stretch, shear and bend constraints and sphere contacts. Self-collision and arbitrary mesh contacts are outside this solver.
4. In a custom node's `prepareRender3D(gpu)`, pass the renderer flag to `skin.update(gpu)` after solving the pose. Imported rigs handle this step. WebGL2 deforms vertices with up to four influences and 2,048 joints per palette. The CPU evaluates clips, joint transforms and inverse-transpose normal matrices. Stationary palettes skip uploads. A contiguous update sends the span from first through last dirty row. Recreated textures and skipped revisions force a complete upload. Native, headless and oversized rigs use CPU skinning.

## Effects and ownership

Attach a `SpriteEmitter3D(camera, capacity, color, seed, shape)` at the world root. Choose `"spark"`, `"mist"` or `"ring"`. Set `drag`, `acceleration` and velocity `stretch`, then call `emit(origin, velocity, count, spread, life, size)`. The return value is the number admitted. The CPU updates a fixed pool of up to 4,096 sprites and fills one camera-facing mesh per emitter. Keep capacity close to peak demand. Unused quads collapse to zero area.

Register disposable meshes and emitters with the scene resource scope. Keep shared source geometry and textures alive while other instances use them. The courier disposes its own meshes when the studio closes.

## Verify

Run `bun test tests/characters.test.ts tests/horizon.test.ts` and `bun run check:3d`. The browser test compares CPU and GPU pixels after partial palette changes and skipped draws, then renders 64 independent two-joint rigs.

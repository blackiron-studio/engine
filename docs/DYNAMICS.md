# Blackiron 0.30 · Dynamics and deformation

Run `bun scripts/export-dynamics-lab.ts Dynamics-Lab.html` and open the file in a WebGL2 browser. Try the 11-part robot, editable metal sheet and 80-block structure. All three use public exports from `@blackiron-studio/engine/three`. Games decide which events should apply a load or change a pose.

## Articulated objects and ragdolls

Use `Articulation3D` for mechanisms. `Ragdoll3D` is the same API for an animated skeleton. Rebuild native hosts with the `physics3d` feature to use the added Rapier joint and motion commands.

```ts
import { Articulation3D, PhysicsLod3D, Transform3D, Vec3 } from "@blackiron-studio/engine/three";

await scene.enablePhysics3D();
const world = scene.dynamics3D;
const pin = scene.world3D.add(new Transform3D().setPosition(0, 3, 0));
const link = pin.add(new Transform3D().setPosition(0, -0.5, 0));
const rig = new Articulation3D(world, [
  { id: "pin", node: pin, fixed: true, shape: { kind: "sphere", radius: 0.06 } },
  { id: "link", node: link, shape: { kind: "box", halfExtents: [0.08, 0.5, 0.08] } }
], [{
  kind: "hinge", a: "pin", b: "link",
  anchorA: new Vec3(), anchorB: new Vec3(0, 0.5, 0),
  axis: new Vec3(0, 0, 1), limits: [-1.1, 1.1]
}]);
const unbind = scene.bindRig3D(rig);
rig.body("link").applyImpulse({ x: 0.06, y: 0, z: 0 }, true);
const lod = new PhysicsLod3D(world, rig.bodies, 40, 5);
```

Attach visuals beneath each transform or pass existing glTF bones. Bind unit-scale rigid hierarchies with editable local positions and quaternions. The optional `center` is the collider offset from a bone's pivot. Anchors are measured from each collider centre in its own local frame. Both local hinge axes must align in the starting pose. Limits use radians. Ball joints permit free rotation. Fixed joints keep their initial relative rotation. Set `contacts: true` to enable contact between connected parts. Use primitive colliders on moving bodies.

### Handing control between animation and simulation

The fourth constructor argument sets the initial physics weight. Use zero for an animated object. Supply your sampler as the second argument to `scene.bindRig3D(rig, dt => mixer.update(dt))`. The rig restores its previous animation sample before invoking the callback. Sample each skeleton once and keep its hierarchy stable.

Call `rig.blendTo(1, 0.2)` to release the object, then `rig.blendTo(0, 0.8)` to recover. Positive weights run dynamic bodies and blend the displayed local pose using position interpolation and quaternion slerp. At zero, kinematic bodies follow the sampled pose. Set the recovery pose near the resting object to limit collider travel at handoff. This visual crossfade does not simulate muscles or choose a recovery animation.

For a standalone world, call `rig.prepare(dt, sampleAnimation)` on all rigs, call `world.step(dt)` once and then call `rig.sync()` on every rig. A scene binding already handles these steps. Use a fixed timestep such as 1/60 second, up to 0.1 second per step.

### Simulation budget and lifetime

- `rig.sleep()` and `rig.wake()` change the sleeping state of movable parts. Contact can wake sleeping bodies.
- Pass camera distance to `lod.update(distance)` on each update. In the example the entire group leaves simulation above 40 metres and returns at 35 metres. Disabled bodies also leave collision queries. Use one controller per group of enabled bodies. Skip expensive animation sampling when `lod.active` is false.
- Call `unbind()`, `lod.dispose()` and `rig.dispose()` for early teardown. World disposal also releases the physics resources. Keep visual nodes and materials under the scene's normal ownership. Recreate LOD groups after replacing body handles.

## Persistent surface changes

```ts
import { DeformableSurface3D, Geometry3D, Mesh3D, materialResponses3D } from "@blackiron-studio/engine/three";

const metal = scene.world3D.add(new Mesh3D(Geometry3D.plane(4, 4)));
const surface = new DeformableSurface3D(metal, materialResponses3D.metal,
  { subdivisions: 5, maxMarks: 12 });
surface.stamp(new Vec3(0.25, 0, 0), new Vec3(0, 1, 0), 0.55, 7);
const json = JSON.stringify(surface.snapshot());
surface.reset();
surface.restore(JSON.parse(json));
```

Supply a mesh-local point, outward normal, radius, load and optional mark angle in radians. A plane lies on XZ. The projected marks are children of the receiver and follow its transforms. Save the returned JSON with the object's ID in the game's save system. Recreate the same base geometry, subdivision, response and mark budget before restoring. The version and mesh signature guard against mismatched assets. The lab keeps its snapshot in memory for the current page.

The engine clones an indexed static mesh, preserves both UV channels and splits each triangle into four per subdivision level. The cap is one million output triangles. Pick the lowest density that gives several vertices across the smallest impression. A mark can appear even when there are no vertices under it. Older marks leave the bounded overlay batch while their vertex changes remain. Set `maxMarks: 0` for geometry alone.

Stamping visits vertices on the CPU, rebuilds normals for a changed shape and reprojects retained marks. Batch user input into distinct contacts. For large levels, use separate surface tiles. The owner disables static shadow caching and frustum rejection on the edited object. Call `surface.dispose()` to restore the original shared geometry and flags. Stamping does not update physics colliders, deform skinning palettes or cut holes.

## Material response and structural failure

Choose metal, stone, glass, wood or snow. Values use tunable game units. Yield and compliance set the permanent indentation under a load, capped by maximum depth. Toughness controls accumulated fracture load. Density, friction and restitution apply to fragment bodies. Copy a preset to tune it.

```ts
import { Fracture3D, fractureGrid3D } from "@blackiron-studio/engine/three";

const layout = fractureGrid3D(new Vec3(), new Vec3(6, 3.6, 0.38), 10, 8, 0.014);
const block = Geometry3D.box(0.586, 0.436, 0.38);
for (const part of layout.pieces) scene.world3D.add(part.node).add(new Mesh3D(block));
const wall = new Fracture3D(world, layout, materialResponses3D.stone);
const released = wall.apply(new Vec3(0, 1.5, 0), 1.2, 15, new Vec3(0, 1, 3));
```

The grid starts at the bottom centre with a supported first row. You can also supply your own transforms, primitive shapes, support flags, strength multipliers and undirected bonds. Keep each fragment under an identity world parent. The initial graph needs at least one support in each connected component.

Load falls off with distance to each fragment centre. Pieces accumulate stress until they reach their strength. The optional total impulse is distributed among directly released bodies. Disconnected islands fall under gravity as individual pieces. The returned indices include both kinds of release. Use them to trigger your own effects or sound. The layout defines the break lines ahead of time. Arbitrary mesh slicing and automatic persistence of debris motion are outside this API.

`wall.reset()` rebuilds fixed bodies at their starting poses. `wall.dispose()` removes the physics bodies. The scene owns the fragment transforms and meshes.

## Verification

- `bun run typecheck` and `bun test tests/dynamics.test.ts`
- `bun test --timeout 150000` for the whole engine
- From the kernel directory, `cargo test --locked --features physics3d --lib physics3d::`

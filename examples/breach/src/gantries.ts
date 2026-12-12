import { Geometry3D, Material3D, Mesh3D, ShapeBuilder3D, type Scene3D } from "@blackiron-studio/engine/three";

/** Suspended power distribution above the existing pillar grid. No changes to the walkable deck. */
export function buildGantries(scene: Scene3D, steel: Material3D, paint: Material3D) {
  const tau = 2 * Math.PI;
  const frame = new ShapeBuilder3D(0.65),
    casing = new ShapeBuilder3D(0.8);
  const cyan = new ShapeBuilder3D(),
    amber = new ShapeBuilder3D();
  const lamp = (color: number) =>
    new Material3D({ color, emissive: color, emissiveIntensity: 0.65, unlit: true, toneMapped: false });
  const blue = lamp(0x43f4ff),
    orange = lamp(0xff933b);
  const mesh = (g: Geometry3D, m: Material3D, shadow = false) => {
    const node = scene.world3D.add(new Mesh3D(scene.resources.own(g), m));
    node.castShadow = shadow;
    return node;
  };
  // Two trussed bridges with sagging feeder bundles and numbered status banks.
  const relays = [0, 1, 2].map(() => new ShapeBuilder3D());
  for (const z of [2, -16]) {
    for (const y of [7.6, 8.85]) frame.box(26.6, 0.27, 1.34, { at: [0, y, z], bevel: 0.05 });
    for (let i = 0; i < 20; i++) {
      const x = -12.35 + i * 1.3;
      frame.box(0.18, 1.76, 0.38, { at: [x, 8.23, z], rot: [0, 0, i % 2 ? 0.81 : -0.81], bevel: 0.025 });
      (x < 0 ? amber : cyan).box(0.91, 0.092, 0.065, { at: [x, 7.58, z + 0.68] });
    }
    for (const s of [-1, 1]) {
      casing.box(5.2, 0.48, 1.16, { at: [s * 11.2, 5.92, z], rot: [0, 0, -s * 0.72], bevel: 0.085 });
      (s < 0 ? amber : cyan).box(4.6, 0.09, 0.06, { at: [s * 11.2, 5.92, z + 0.6], rot: [0, 0, -s * 0.72] });
      for (let j = 0; j < 3; j++) {
        const drop = (t: number) => 7.61 - (1.14 + j * 0.44) * 4 * t * (1 - t);
        for (let i = 0; i < 24; i++) {
          const a = drop(i / 24),
            b = drop((i + 1) / 24),
            dx = 12 / 24;
          frame.box(Math.hypot(dx, b - a) + 0.02, 0.056, 0.056, {
            at: [s * (0.6 + (i + 0.5) * dx), (a + b) / 2, z + 0.31 * j],
            rot: [0, 0, Math.atan2(b - a, s * dx)],
          });
        }
      }
    }
    casing.box(4.7, 1.25, 1.65, { at: [0, 7.74, z], bevel: 0.14 });
    frame.box(4.36, 0.92, 0.11, { at: [0, 7.74, z + 0.83], bevel: 0.04 });
    relays.forEach((g, i) => {
      for (let j = -2; j <= 2; j++)
        g.box(0.16, 0.49, 0.08, { at: [(i - 1) * 1.31 + j * 0.217, 7.74, z + 0.91], rot: [0, 0, -0.28] });
    });
  }

  // Each restored circuit also illuminates its own gallery or the north sea wall.
  for (const s of [-1, 1]) {
    const strip = relays[s < 0 ? 0 : 1];
    for (let i = 0; i < 12; i++) {
      strip.box(0.08, 0.12, 1.56, { at: [s * 13.4, 6.65, 2 - i * 1.95] });
      strip.box(0.1, 0.12, 1.56, { at: [s * 22.2, 3.21, 2 - i * 1.95] });
      relays[2].box(1.19, 0.12, 0.12, { at: [s * (0.8 + i * 1.55), 6.2, -31] });
    }
  }
  // Ribbed cooling stacks and aviation beacons above the sea wall.
  for (const s of [-1, 1])
    for (let i = 0; i < 2; i++) {
      const x = s * (9 + i * 12),
        z = -37 - i * 5,
        h = 15 + i * 5;
      frame.lathe(
        [
          [0, h],
          [2.5, h],
          [2.65, h - 0.42],
          [2.38, h - 1],
          [2.38, 4],
          [3.3, 1],
          [3.3, -4],
        ],
        { at: [x, 0, z], segments: 48, corner: 0.08 },
      );
      for (let j = 0; j < 24; j++) {
        const a = (j * tau) / 24;
        frame.box(0.19, h - 6, 0.25, {
          at: [x + Math.sin(a) * 2.42, (h + 4) / 2, z + Math.cos(a) * 2.42],
          rot: [0, a, 0],
          bevel: 0.03,
        });
      }
      for (const y of [h - 0.9, h - 2.7, h - 6]) {
        casing.lathe(
          [
            [2.2, y],
            [2.74, y],
            [2.74, y - 0.55],
            [2.2, y - 0.55],
          ],
          { at: [x, 0, z], segments: 48, closed: true, corner: 0.055 },
        );
        (s < 0 ? amber : cyan).lathe(
          [
            [2.76, y - 0.1],
            [2.76, y - 0.29],
          ],
          { at: [x, 0, z], segments: 48 },
        );
      }
      frame.box(0.15, 5, 0.15, { at: [x, h + 2, z] });
      amber.box(0.27, 0.59, 0.27, { at: [x, h + 4.5, z] });
    }
  // Recessed runway lights, spaced to keep the middle of the approach clear.
  for (const s of [-1, 1])
    for (let i = 0; i < 23; i++) {
      const x = 4.8 * s,
        z = 20 - i * 1.84;
      frame.box(0.29, 0.036, 1.6, { at: [x, 0.018, z] });
      (s < 0 ? amber : cyan).box(0.095, 0.02, 1.18, { at: [x, 0.04, z] });
    }
  mesh(frame.buildOne()!, steel, true);
  mesh(casing.buildOne()!, paint, true);
  mesh(cyan.buildOne()!, blue);
  mesh(amber.buildOne()!, orange);
  const banks = relays.map((g) => mesh(g.buildOne()!, orange));
  // One shared mesh for the drifting sea spray under the gantries.
  const drop = Geometry3D.box();
  const silver = new Material3D({ color: 0xbadfff, unlit: true, opacity: 0.37, alphaMode: "BLEND" });
  const rain = Array.from({ length: 72 }, (_, i) => {
    const node = mesh(drop, silver);
    node.setScale(0.012, 0.12 + (i % 5) * 0.024, 0.012);
    node.rotation.z = -0.2;
    return node;
  });
  return {
    activate(i: number) {
      banks[i].material = blue;
    },
    animate(time: number) {
      rain.forEach((n, i) => {
        const y = 9 - ((time * 9.6 + i * 1.239) % 9);
        n.position.set(((i * 9.713) % 26) - 13 + y * 0.2, y, 20 - ((i * 17.115) % 43));
      });
    },
  };
}

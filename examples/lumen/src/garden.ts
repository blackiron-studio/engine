import { Geometry3D, Material3D, Mesh3D, ShapeBuilder3D, type Node3D } from "@blackiron-studio/engine/three";
import { CORES, OBSTACLES } from "./game.ts";

/** A six-channel sundial. Keep the gilding and enamel in two batches, even on the long runs. */
export function sundial(world: Node3D, brass: Material3D, stone: Material3D) {
  const tau = Math.PI * 2;
  const gold = new ShapeBuilder3D(),
    enamel = new ShapeBuilder3D(),
    masonry = new ShapeBuilder3D();
  const lagoon = new Material3D({ color: 0x116c78, roughness: 0.28, metallic: 0.21 });
  const light = new Material3D({ color: 0x80fff3, emissive: 0x39eae0, emissiveIntensity: 1.4 });
  const add = (geometry: Geometry3D, material: Material3D, cast = false) => {
    const mesh = world.add(new Mesh3D(geometry, material));
    mesh.castShadow = cast;
    mesh.staticShadow = cast;
    return mesh;
  };
  function band(builder: ShapeBuilder3D, r: number, w: number, y: number, x = 0, z = 0) {
    builder.lathe(
      [
        [r - w, y],
        [r, y],
        [r, 0],
        [r - w, 0],
      ],
      { at: [x, 0, z], segments: r > 2 ? 96 : 48, closed: true },
    );
  }
  band(enamel, 3.64, 1.32, 0.022);
  for (const r of [2.4, 2.77, 3.54, 3.81]) band(gold, r, 0.07, 0.036);
  for (let i = 0; i < 48; i++) {
    const a = (i * tau) / 48;
    gold.box(i % 4 ? 0.055 : 0.24, 0.025, i % 4 ? 0.26 : 0.55, {
      at: [3.15 * Math.sin(a), 0.042, 3.15 * Math.cos(a)],
      rot: [0, a + (i % 4 ? 0 : 0.45), 0],
    });
  }
  const spark = Geometry3D.sphere(0.09, 12, 8);
  const links = CORES.map(([x, z]) => {
    const r = Math.hypot(x, z),
      a = Math.atan2(x, z);
    const line = (builder: ShapeBuilder3D, w: number, y: number) => {
      const centre = (r + 3.7 - 1) / 2;
      builder.box(w, 0.018, r - 4.7, { at: [(centre * x) / r, y, (centre * z) / r], rot: [0, a, 0] });
    };
    line(gold, 0.43, 0.016);
    line(enamel, 0.28, 0.032);
    band(enamel, 1.25, 0.47, 0.047, x, z);
    band(gold, 1.3, 0.085, 0.056, x, z);
    const connected = new ShapeBuilder3D();
    line(connected, 0.12, 0.055);
    band(connected, 1.13, 0.12, 0.07, x, z);
    return { trace: add(connected.buildOne()!, light), dot: add(spark, light), x, z, r };
  });

  // Twin arcades continue the gate around the far edge. The entrance stays open.
  for (let side = 0; side < 2; side++) {
    for (let i = -3; i <= 3; i++) {
      if (!side && !i) continue;
      const x = side ? -13.1 : i * 4.3,
        z = side ? i * 4.3 : -13.1;
      if (side && i === -3) continue;
      masonry.lathe(
        [
          [0, 4.7],
          [0.59, 4.7],
          [0.59, 4.4],
          [0.34, 4.16],
          [0.32, 1],
          [0.55, 0.79],
          [0.55, -1.3],
          [0, -1.3],
        ],
        { at: [x, 0, z], segments: 24, corner: 0.035 },
      );
      for (let j = 0; j < 12; j++) {
        const a = (j * tau) / 12;
        masonry.box(0.095, 3.06, 0.1, { at: [x + Math.sin(a) * 0.32, 2.59, z + Math.cos(a) * 0.32], rot: [0, a, 0] });
      }
      for (const y of [1.12, 4.08, 4.71]) gold.box(0.95, 0.14, 0.95, { at: [x, y, z], bevel: 0.035 });
      gold.lathe(
        [
          [0, 5.9],
          [0.28, 5.33],
          [0.19, 5.18],
          [0, 5.18],
        ],
        { at: [x, 0, z], segments: 12 },
      );
      if (i < 3 && (side || i !== -1)) {
        const mx = x + (side ? 0 : 2.15),
          mz = z + (side ? 2.15 : 0);
        const rot = side ? Math.PI / 2 : 0;
        enamel.box(4.32, 0.44, 0.78, { at: [mx, 4.98, mz], rot: [0, rot, 0], bevel: 0.04 });
        gold.box(4.31, 0.11, 0.94, { at: [mx, 5.24, mz], rot: [0, rot, 0] });
        for (const d of [-1, 1]) {
          masonry.box(1.95, 0.33, 0.42, {
            at: [mx + (side ? 0 : d * 1.22), 4.09, mz + (side ? d * 1.22 : 0)],
            rot: side ? [d * 0.68, 0, 0] : [0, 0, -d * 0.68],
          });
        }
      }
    }
  }
  add(masonry.buildOne()!, stone, true);
  add(enamel.buildOne()!, lagoon, true);
  add(gold.buildOne()!, brass);
  const petal = Geometry3D.sphere(0.065, 7, 4);
  const peach = new Material3D({ color: 0xff9f9e, emissive: 0xff7766, emissiveIntensity: 0.34 });
  const petals = Array.from({ length: 80 }, () => add(petal, peach).setScale(1.4, 0.29, 0.86));
  return (time: number, collected: boolean[]) => {
    links.forEach(({ trace, dot, x, z, r }, i) => {
      trace.visible = collected[i];
      const k = (3.7 + (r - 4.7) * ((time * 0.48 + i / 6) % 1)) / r;
      dot.position.set(x * k, 0.12, z * k);
      if (collected[i]) dot.position.set(x, 0.35 + ((time + i / 6) % 1) * 1.8, z);
    });
    petals.forEach((petal, i) => {
      const o = OBSTACLES[i % 4],
        f = (i * 0.618 + time * 0.19) % 1;
      petal.position.set(
        o.x + Math.sin(i * 28 + time) * 1.22 + f * 2.7,
        3.6 * (1 - f) + 0.06,
        o.z + Math.cos(i + time * 0.8) * 1.38,
      );
      petal.rotation.set(i + time * 3, i * 2, time + i);
    });
  };
}

import {
  Geometry3D,
  Material3D,
  Mesh3D,
  Node3D,
  ShapeBuilder3D,
  Vec3,
  WorldStream3D,
  type Scene3D,
  grassGeometry,
  LodMesh3D,
  projectDecals,
  decalTexture,
  computeNormals,
} from "@blackiron-studio/engine/three";

type Ground = (x: number, z: number) => number;
const tau = Math.PI * 2;
function generator(seed: number) {
  return () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
}

/** Eaves curve upward at each of the eight corners. Each tier shares the same roof. */
function eaves() {
  const p: number[] = [],
    idx: number[] = [],
    uv: number[] = [];
  const steps = 80;
  for (let j = 0; j <= 9; j++) {
    const t = j / 9;
    for (let i = 0; i <= steps; i++) {
      const a = (tau * i) / steps,
        tip = Math.cos(a * 8),
        r = 0.16 + (2.19 + 0.105 * tip) * t;
      p.push(Math.cos(a) * r, 1.3 * (1 - t) ** 2 + 0.116 * t * t * t * tip + 0.026 * Math.cos(a * 40), Math.sin(a) * r);
      uv.push(i / 4, t * 3);
      const v = p.length / 3 - 1;
      if (i && j) idx.push(v - steps - 2, v - steps - 1, v, v - steps - 2, v, v - 1);
    }
  }
  return new Geometry3D(p, computeNormals(p, idx), idx, uv);
}
function pagodas(scene: Scene3D) {
  const w = scene.world3D,
    wood = new ShapeBuilder3D(),
    gold = new ShapeBuilder3D(),
    stone = new ShapeBuilder3D(),
    paper = new ShapeBuilder3D();
  const roof = scene.resources.own(eaves());
  const tile = new Material3D({ color: 0x17606a, metallic: 0.28, roughness: 0.36, doubleSided: true, wettable: 1 });
  stone.lathe(
    [
      [0, 0.27],
      [2, 0.27],
      [2, 0.04],
      [1.84, -0.16],
      [1.84, -1.7],
      [0, -1.7],
    ],
    { segments: 8, corner: 0.04 },
  );
  for (let j = 0; j < 8; j++) {
    const a = (tau * j) / 8,
      x = Math.cos(a),
      z = Math.sin(a);
    wood.lathe(
      [
        [0, 2.82],
        [0.09, 2.82],
        [0.13, 0.18],
        [0, 0.18],
      ],
      { segments: 8, at: [1.37 * x, 0, 1.37 * z] },
    );
    gold.box(2.35, 0.052, 0.064, { at: [1.15 * x, 2.84, 1.15 * z], rot: [0, -a, 0] });
    gold.lathe(
      [
        [0, 3.24],
        [0.052, 3],
        [0.13, 2.8],
        [0, 2.67],
      ],
      { at: [x * 2.44, 0, z * 2.44], segments: 8 },
    );
    for (const h of [0.41, 2.48, 2.64]) gold.box(0.27, 0.073, 0.27, { at: [x * 1.37, h, z * 1.37] });
    paper.lathe(
      [
        [0, 2.2],
        [0.13, 2.15],
        [0.175, 1.94],
        [0.13, 1.69],
        [0, 1.64],
      ],
      { segments: 10, at: [1.84 * x, 0, 1.84 * z] },
    );
    wood.box(0.037, 0.68, 0.037, { at: [1.84 * x, 2.5, 1.84 * z] });
    for (const h of [1.65, 2.2]) {
      gold.lathe(
        [
          [0, h + 0.033],
          [0.133, h + 0.033],
          [0.133, h - 0.033],
          [0, h - 0.033],
        ],
        { segments: 10, at: [1.84 * x, 0, 1.84 * z] },
      );
    }
    wood.box(0.035, 0.24, 0.035, { at: [1.84 * x, 1.53, 1.84 * z] });
    const b = a + Math.PI / 8;
    for (let r = -2; r <= 2; r++) {
      const dx = Math.cos(b),
        dz = Math.sin(b);
      wood.box(0.053, 0.43, 0.042, {
        at: [1.26 * dx - 0.199 * r * dz, 0.61, 1.26 * dz + 0.199 * r * dx],
        rot: [0, -b, 0],
      });
      gold.box(0.04, 0.18, 0.04, {
        at: [1.26 * dx - 0.199 * r * dz, 2.63, 1.26 * dz + 0.199 * r * dx],
        rot: [0, -b, 0],
      });
    }
    for (const h of [0.42, 0.8, 2.54, 2.71])
      wood.box(0.11, 0.09, 1.09, { at: [1.26 * Math.cos(b), h, 1.26 * Math.sin(b)], rot: [0, -b, 0] });
  }
  gold.lathe(
    [
      [0, 4.99],
      [0.24, 4.29],
      [0.11, 4.14],
      [0.34, 3.8],
      [0, 3.8],
    ],
    { segments: 12 },
  );
  for (const h of [-0.04, 0.22])
    gold.lathe(
      [
        [1.92, h + 0.024],
        [2.015, h + 0.024],
        [2.015, h - 0.024],
        [1.92, h - 0.024],
      ],
      { segments: 8 },
    );
  wood.lathe(
    [
      [0, 2.7],
      [1.59, 2.7],
      [1.59, 2.54],
      [0, 2.54],
    ],
    { segments: 8 },
  );
  const parts = [
    [wood, new Material3D({ color: 0xa33324, roughness: 0.55 })],
    [gold, new Material3D({ color: 0xffbc47, metallic: 0.56, roughness: 0.24 })],
    [stone, new Material3D({ color: 0xbcb197 })],
    [paper, new Material3D({ color: 0xf78423, emissive: 0xff3904, emissiveIntensity: 1.04 })],
  ] as const;
  const kit = parts.map(([b, m]) => [scene.resources.own(b.buildOne()!), m] as const);
  for (const [x, z, k] of [
    [15, -14, 1.12],
    [-15, -14, 1.37],
    [-15, 9, 0.84],
  ]) {
    const tower = w.add(new Node3D()).setPosition(x, 0, z).setScale(k);
    for (const [g, m] of kit) tower.add(new Mesh3D(g, m)).staticShadow = true;
    tower.add(new Mesh3D(roof, tile)).setPosition(0, 2.66, 0).staticShadow = true;
    tower.add(new Mesh3D(roof, tile)).setPosition(0, 3.39, 0).setScale(0.56, 0.63, 0.56).staticShadow = true;
  }
}

function paving(scene: Scene3D, deck: Mesh3D) {
  const rand = generator(752);
  const marks = projectDecals(
    deck,
    Array.from({ length: 34 }, (_, i) => ({
      center: new Vec3((i % 2 ? 5.4 : -5.5) + rand() * 3 - 1.5, 0, (i % 4 < 2 ? -3.2 : 7.3) + rand() * 3 - 1.5),
      width: 2.35,
      height: 1.75,
      depth: 0.11,
      angle: rand() * tau,
      offset: 0.009,
    })),
  );
  if (!marks) return;
  const leaves = Array.from({ length: 34 }, () => [rand() * 1.8 - 0.9, rand() * 1.8 - 0.9, rand() * tau, rand()]);
  const image = scene.resources.own(
    decalTexture(128, (u, v) => {
      for (const [x, y, a, k] of leaves) {
        const dx = u - x,
          dy = v - y;
        if (Math.abs(dx) > 0.09 || Math.abs(dy) > 0.09) continue;
        const r = Math.hypot(
          (dx * Math.cos(a) + dy * Math.sin(a)) / 0.06,
          (dy * Math.cos(a) - dx * Math.sin(a)) / 0.035,
        );
        if (r < 1) return [k < 0.32 ? 0xffcad0 : k < 0.7 ? 0xea6478 : 0xae4952, Math.min(1, (1 - r) * 5)];
      }
      return [0xbf5f60, 0];
    }),
  );
  scene.world3D.add(
    new Mesh3D(scene.resources.own(marks), new Material3D({ map: image, alphaMode: "BLEND", roughness: 0.8 })),
  ).castShadow = false;
}

/** All cells borrow one set of buffers. Only transforms and patch nodes live in each cell. */
export function wilds(scene: Scene3D, ground: Ground, deck: Mesh3D) {
  pagodas(scene);
  paving(scene, deck);
  const rich = scene.environment.quality !== "portable";
  const tuft = scene.resources.own(grassGeometry(rich ? 110 : 52)),
    far = scene.resources.own(grassGeometry(16));
  const flower = scene.resources.own(Geometry3D.sphere(0.078, 6, 4));
  const meadow = new Material3D({ wind: 0.21, grass: true, doubleSided: true, roughness: 0.76, wettable: 0.6 });
  const bloom = new Material3D({ wind: 0.15, emissive: 0xff9865, emissiveIntensity: 0.13 });
  const size = 12;
  const stream = scene.resources.own(
    new WorldStream3D(
      scene.world3D,
      size,
      async (i, j, signal) => {
        // Yield between batches. Avoid a chain of microtasks blocking an entire first frame.
        if (!signal.aborted && typeof requestAnimationFrame === "function")
          await new Promise<void>((resolve) => {
            const done = () => {
              signal.removeEventListener("abort", cancel);
              resolve();
            };
            const id = requestAnimationFrame(done);
            const cancel = () => {
              cancelAnimationFrame(id);
              done();
            };
            signal.addEventListener("abort", cancel, { once: true });
          });
        const root = new Node3D(),
          rand = generator(Math.imul(i, 74213) ^ Math.imul(j, 131071) ^ 365);
        root.name = "Meadow " + i + "," + j;
        for (let q = 0; !signal.aborted && q < (rich ? 17 : 9); q++) {
          const x = (i + rand()) * size,
            z = (j + rand()) * size;
          const r = Math.hypot(x, z);
          if (r < 20 || r > 86 || Math.abs(r - 27 - 1.6 * Math.sin(x * 0.23) - 1.4 * Math.cos(z * 0.27)) < 1.38)
            continue;
          const y = ground(x, z) - 0.06,
            k = 0.69 + rand() * 0.78;
          const m = root.add(
            new LodMesh3D(
              [
                { distance: 0, geometry: tuft },
                { distance: 23, geometry: far },
              ],
              meadow,
            ),
          );
          m.setPosition(x, y, z).setScale(k, 0.47 + rand() * 0.64, k);
          m.rotation.y = rand() * tau;
          m.tint = [0x92ad4c, 0x598845, 0x569561, 0xaac255][q % 4];
          m.castShadow = false;
          if (q % 4 === 0)
            for (let f = 0; f < 5; f++) {
              const a = rand() * tau,
                d = rand() * 0.59;
              const bud = root.add(new Mesh3D(flower, bloom));
              bud
                .setPosition(x + Math.cos(a) * d, y + 0.28 + rand() * 0.23, z + Math.sin(a) * d)
                .setScale(0.88, 1.62, 0.88);
              bud.tint = [0xf1ad35, 0xf5dfcc, 0xa994ed][(q / 4) % 3];
              bud.castShadow = false;
            }
        }
        return {
          root,
          dispose() {
            root.clear();
          },
        };
      },
      (e) => console.warn("Meadow cell failed", e),
      3,
    ),
  );
  return stream;
}

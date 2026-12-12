import {
  Geometry3D, grassGeometry, surfaceField,
  LodMesh3D,
  Material3D,
  Mesh3D,
  PointLight3D,
  ShapeBuilder3D,
  Vec3,
  bakeIrradiance,
  terrainGeometry,
  type Scene3D,
} from "@blackiron-studio/engine/three";
import { CORES } from "./game.ts";
const tau = 2 * Math.PI;
function sequence(seed: number) {
  return () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
}

/** Individually folded leaves. Each patch is one instanced mesh, not a node per blade. */
function spray(n: number, blossom = false) {
  const positions: number[] = [],
    normals: number[] = [],
    indices: number[] = [],
    r = sequence(134);
  for (let i = 0; i < n; i++) {
    const angle = r() * tau,
      s = Math.sin(angle),
      c = Math.cos(angle),
      k = Math.sqrt(r());
    const rad = blossom ? Math.sqrt(1 - k * k) : k;
    const x = s * rad,
      z = c * rad,
      y = blossom ? (k - 0.18) * 0.94 : 0;
    const h = blossom ? 0.05 + r() * 0.16 : 0.16 + r() * 0.54,
      w = blossom ? 0.045 + r() * 0.09 : 0.01 + r() * 0.036;
    const spread = blossom ? 0.19 : 0.05 + 0.21 * r(),
      o = positions.length / 3;
    for (const [t, bend] of [
      [0, 0],
      [0.45, -1],
      [0.5, 0],
      [0.45, 1],
      [1, 0],
    ]) {
      positions.push(
        x + s * t * t * spread + c * w * bend,
        y + h * t - Math.abs(bend) * w * 0.37,
        z + c * t * t * spread - s * w * bend,
      );
      normals.push(s * 0.45 + c * bend * 0.36, blossom ? 0.84 : 0.56, c * 0.45 - s * bend * 0.36);
    }
    indices.push(o, o + 1, o + 2, o, o + 2, o + 3, o + 1, o + 4, o + 2, o + 2, o + 4, o + 3);
  }
  return new Geometry3D(positions, normals, indices);
}

export function orchard(scene: Scene3D, trees: { crowns: Mesh3D[] }[], hill: (x: number, z: number) => number) {
  const w = scene.world3D,
    env = scene.environment,
    rand = sequence(617),
    rich = env.quality !== "portable";
  const marble = new ShapeBuilder3D(),
    rim = new ShapeBuilder3D();
  const green = new Material3D({ wind: 0.085, doubleSided: true, roughness: 0.88 });
  const meadow = new Material3D({ grass: true, wind: .19, doubleSided:true, roughness:.74, wettable:.6 });
  const pink = new Material3D({ wind: 0.035, doubleSided: true, roughness: 0.67, emissive: 0xff6a69, emissiveIntensity: 0.13 });
  const ultra = typeof location !== "undefined" && new URLSearchParams(location.search).get("detail") === "ultra";
  const blades = grassGeometry(ultra ? 720 : rich ? 185 : 60),
    thin = grassGeometry(32),
    mid = grassGeometry(rich ? 82 : 46),
    petals = spray(ultra ? 1150 : rich ? 488 : 90, true),
    leaves = spray(56, true);
  const patch = (x: number, y: number, z: number, k: number, tint: number, flowers = false) => {
    const m = w.add(
      new LodMesh3D(
        [
          { distance: 0, geometry: flowers ? petals : blades },
          { distance: flowers ? 39 : ultra ? 38 : 25, geometry: flowers ? leaves : mid },
          { distance: flowers ? 60 : ultra ? 56 : 39, geometry: flowers ? leaves : thin },
        ],
        flowers ? pink : meadow,
      ),
    );
    m.setPosition(x, y, z).setScale(k, k * (flowers ? 0.77 : 1), k);
    m.rotation.y = rand() * tau;
    m.tint = tint;
    m.castShadow = false;
    return m;
  };
  for (const tree of trees) {
    const fresh: Mesh3D[] = [];
    for (const crown of tree.crowns) {
      const { x, y, z } = crown.position;
      fresh.push(patch(x, y, z, crown.scale.x, [0xffb899, 0xff85a1, 0xffc7ba, 0xfe9b8b][fresh.length % 4], true));
    }
    tree.crowns.push(...fresh);
  }
  const pollen = Geometry3D.sphere(0.06, 6, 4);
  const pollenMat = new Material3D({ emissive: 0xffb048, emissiveIntensity: 0.25 });
  // Water circles the plinth. A broken shoreline gives way to ferns and wildflowers.
  const water = w.add(
    new Mesh3D(
      terrainGeometry({ width: 64, depth: 64, segments: rich ? 145 : 55, height: () => -0.64, uvScale: 0.2 }),
      new Material3D({
        color: 0x076b78,
        roughness: 0.145,
        metallic: 0.29,
        water: 0.063,
        wettable: 1,
        fieldSize: 64,
        surfaceField: scene.resources.own(
          surfaceField(192, 64, (x, z) => {
            const wall = Math.max(Math.abs(x), Math.abs(z)) - 12.5;
            return Math.min(wall * 1.6, (-0.64 - hill(x, z)) * 1.6);
          }),
        ),
      }),
    ),
  );
  water.castShadow = false;
  for (let side = 0; side < 4; side++) {
    const xy = (u: number, v: number) => [side % 2 ? u : v, side % 2 ? v : u].map((n) => n * (side < 2 ? 1 : -1));
    for (let j = 0; j < 68; j++) {
      const [x, z] = xy(rand() * 45 - 22.5, 18 + rand() * 5.6 + Math.sin(j * 0.6));
      const y = Math.max(hill(x, z), -0.8);
      patch(x, y, z, 0.75 + rand() * 1.23, [0x548350, 0x366949, 0x739c42, 0x889c4a][j % 4]);
    }
    for (let j = 0; j < 31; j++) {
      const [x, z] = xy(-11.45 + j * 0.76, 11.42 + rand() * 0.16);
      const k = 0.3 + rand() * 0.39;
      patch(x, 0.02, z, k, j % 2 ? 0x397a54 : 0x7d9e3f);
      for (let q = 0; q < 4; q++) {
        const m = w.add(new Mesh3D(pollen, pollenMat));
        m.setPosition(x + (rand() - 0.5) * k, 0.24 + rand() * 0.26, z + (rand() - 0.5) * k);
        m.tint = [0xffbd3f, 0xfffaf1, 0xff788a][j % 3];
        m.castShadow = false;
      }
    }
    for (let j = -2; j <= 2; j++) {
      const [x, z] = xy(j * 4.8, 12);
      marble.box(0.6, 0.32, 0.6, { at: [x, 0.73, z], bevel: 0.06 });
      rim.box(0.53, 0.07, 0.53, { at: [x, 0.93, z], bevel: 0.02 });
      const lantern = w.add(new Mesh3D(pollen, pollenMat));
      lantern.setPosition(x, 1.1, z).setScale(2.6, 3.8, 2.6);
      lantern.tint = 0xffce6d;
      lantern.glow = 1.5;
      lantern.castShadow = false;
      if (rich) w.add(new PointLight3D(0xffae4a, 3.2, 3.8)).setPosition(x, 1.28, z);
    }
    for (let j = -2; j <= 2; j++) {
      const [x, z] = xy(j * 6, 16.3);
      const pad = w.add(new Mesh3D(leaves, green));
      pad.setPosition(x, -0.57, z).setScale(1.2, 0.08, 1.2);
      pad.tint = 0x519453;
      pad.castShadow = false;
      patch(x, -0.54, z, 0.32, 0xffdac7, true);
    }
  }
  // Trailing clusters of wisteria decorate the shaded arcades.
  for (let side = 0; side < 2; side++)
    for (let j = 0; j < 98; j++) {
      const u = rand() * 25 - 12.5;
      if (!side && Math.abs(u) < 4.4) continue;
      const v = -12.59 + rand() * 0.4,
        x = side ? v : u,
        z = side ? u : v;
      const vine = w.add(new Mesh3D(leaves, green));
      const h = 0.27 + rand() ** 2 * 1.35;
      vine.setPosition(x, 5.08 - h * 0.55, z).setScale(0.24 + rand() * 0.32, h, 0.35);
      vine.rotation.z = Math.PI;
      vine.castShadow = false;
      vine.tint = j % 4 ? 0x548550 : 0xc2a9fa;
    }
  const gilded = new Material3D({ color: 0xf8c575, metallic: 0.66, roughness: 0.33 });
  for (const [x, z] of CORES) {
    for (let j = 0; j < 12; j++) {
      const a = (j * tau) / 12;
      rim.box(0.08, 0.035, j % 3 === 0 ? 0.37 : 0.16, {
        at: [x + Math.sin(a) * 1.48, 0.027, z + Math.cos(a) * 1.48],
        rot: [0, a, 0],
      });
    }
    if (rich) w.add(new PointLight3D(0xffaa44, 2, 2.5)).setPosition(x, 0.9, z);
  }
  for (const [g, m] of [
    [marble, new Material3D({ color: 0xfbe9d1 })],
    [rim, gilded],
  ] as const)
    w.add(new Mesh3D(g.buildOne()!, m)).staticShadow = true;
  env.irradiance = bakeIrradiance(
    64,
    18,
    CORES.map(([x, z]) => ({ position: new Vec3(x, 0.8, z), color: 0xffad48, power: 0.19 })),
  );
}

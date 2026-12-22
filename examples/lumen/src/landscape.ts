// The valley round the courtyard: the lagoon and what lives on it, a terraced cliff with a waterfall
// behind the moon gate, woods, and mountain layers that fade with distance instead of fog.
import {
  AutoLod3D, Geometry3D, LodMesh3D, Material3D, Mesh3D, Node3D, PointLight3D, blobGeometry, computeNormals, grassGeometry,
  surfaceField, Texture3D, type Scene3D,
} from "@blackiron-studio/engine/three";
import { noise } from "@blackiron-studio/engine/art";
import type { Awakening } from "./garden.ts";
import { nearestCore, ripples } from "./garden.ts";
import { barkMaterial, foliage, petalMaterial, shapes, tree } from "./flora.ts";
import { Clay, TAU, clamp01, cliffRock, lerp, meadowGround, mix, mixHex, once, palette, rgb, sequence, smooth, strands, tube } from "./kit.ts";

export const WATER = -0.64;
/** Where the falls land. */
export const FALLS = { x: -1.2, z: -21.6 };

/** The land: a bowl for the lagoon, terraces behind the gate, hills that stay low towards the sun. */
export function ground(x: number, z: number): number {
  const r = Math.hypot(x, z),
    lift = smooth(17, 72, r),
    west = smooth(0.35, 0.95, -x / Math.max(1, r));
  let y =
    -1.45 +
    1.2 * smooth(17.6, 24.5, r + 1.7 * Math.sin(x * 0.41) * Math.sin(z * 0.47) + 0.8 * Math.sin(x * 0.9 + z * 0.4)) +
    lift * lerp(1, 0.42, west) * (5 + noise.fbm(x * 0.03, z * 0.03, { seed: 5, octaves: 4 }) * 9) +
    noise.fbm(x * 0.15, z * 0.15, { seed: 9, octaves: 3 }) * 0.3 * smooth(14, 22, r);
  // Two terraces behind the gate, with ragged fronts and a stream cut through them.
  const span = 1 - smooth(9, 17, Math.abs(x - FALLS.x)),
    rag = noise.fbm(x * 0.5, z * 0.12, { seed: 31, octaves: 3 }) * 1.7,
    cut = Math.exp(-(((x - FALLS.x) / 1.7) ** 2));
  y += span * (2.9 * smooth(-22.4, -23.5, z + rag * (1 - cut)) + 3.9 * smooth(-26, -27.2, z + rag * 1.2 * (1 - cut)));
  y -= cut * 0.5 * smooth(-22, -24, z) * span;
  return y;
}
const depthAt = (x: number, z: number) => {
  const wall = Math.max(Math.abs(x), Math.abs(z)) - 12.6;
  // Under the courtyard and well inland there is no need to ask the terrain.
  if (wall < 0) return wall;
  if (Math.hypot(x, z) > 29) return -1;
  return Math.min(wall * 0.9, WATER - ground(x, z));
};

/** A grid that is fine near the garden and coarse at the horizon. */
function land(segments: number, reach: number): Geometry3D {
  const p: number[] = [], uv: number[] = [], idx: number[] = [];
  const at = (i: number) => {
    const s = (i / segments) * 2 - 1;
    return Math.sign(s) * (Math.abs(s) * 0.36 + 0.64 * Math.abs(s) ** 3) * reach;
  };
  for (let j = 0; j <= segments; j++)
    for (let i = 0; i <= segments; i++) {
      const x = at(i), z = at(j);
      p.push(x, ground(x, z), z);
      uv.push(x * 0.23, z * 0.23);
      if (i && j) {
        const d = j * (segments + 1) + i, b = d - segments - 1;
        idx.push(b - 1, d - 1, b, b, d - 1, d);
      }
    }
  return new Geometry3D(p, computeNormals(p, idx), idx, uv);
}
/** Lagoon colour by depth: wet sand, then green shallows over stones, then a deep blue-green. */
function lagoonMap(): Texture3D {
  const size = 400, data = new Uint8Array(size * size * 4), span = 64;
  for (let j = 0; j < size; j++)
    for (let i = 0; i < size; i++) {
      const x = ((i + 0.5) / size - 0.5) * span, z = ((j + 0.5) / size - 0.5) * span, d = depthAt(x, z);
      const c = noise.worley(x * 1.1, z * 1.1, 5), pebble = smooth(0.1, 0.3, c.f2 - c.f1) * (0.75 + 0.5 * c.id), drift = noise.fbm(x * 0.18, z * 0.18, { seed: 12, octaves: 3 });
      let k = mix(rgb(0xb59c69), rgb(0x4f8c74), smooth(0.02, 0.32, d));
      k = mix(k, rgb(0x14545c), smooth(0.2, 0.72, d + drift * 0.16));
      const light = lerp(0.72 + 0.4 * pebble, 1 + drift * 0.25, smooth(0.2, 0.75, d));
      data.set([clamp01(k[0] * light) * 255, clamp01(k[1] * light) * 255, clamp01(k[2] * light) * 255, 255], (j * size + i) * 4);
    }
  return new Texture3D(size, size, data, "linear", "clamp", "clamp", "linear-mipmap-linear");
}
/** A sheet that follows a falling line; v runs down it. */
function sheet(width: number, line: readonly (readonly [number, number])[], columns = 10): Geometry3D {
  const p: number[] = [], uv: number[] = [], idx: number[] = [];
  let run = 0;
  line.forEach(([y, z], j) => {
    if (j) run += Math.hypot(y - line[j - 1][0], z - line[j - 1][1]);
    for (let i = 0; i <= columns; i++) {
      const t = i / columns, bow = 0.22 * Math.sin(t * Math.PI) + 0.07 * Math.sin(t * 17 + j);
      p.push((t - 0.5) * width * (1 + 0.05 * j), y, z + bow);
      uv.push(t, run * 0.22);
      const k = p.length / 3 - 1;
      if (i && j) idx.push(k - columns - 2, k - 1, k, k - columns - 2, k, k - columns - 1);
    }
  });
  return new Geometry3D(p, computeNormals(p, idx), idx, uv);
}
/** One mountain layer: a ragged crest whose colour fades into mist at its foot. */
function ridge(radius: number, height: number, seed: number): Geometry3D {
  const n = 180, p: number[] = [], nn: number[] = [], uv: number[] = [], idx: number[] = [];
  for (let i = 0; i <= n; i++) {
    const a = (i / n) * TAU, u = (i % n) / n;
    const h = height * (0.34 + 0.5 * noise.ridged(u * 9, 0.5, { seed, period: 9, octaves: 5 }) + 0.36 * noise.fbm(u * 5, 0.2, { seed: seed + 3, period: 5, octaves: 3 }));
    for (const y of [-14, Math.max(4, h)]) {
      p.push(Math.sin(a) * radius, y, Math.cos(a) * radius);
      nn.push(-Math.sin(a), 0, -Math.cos(a));
      uv.push(0.5, clamp01((y + 6) / (height * 1.05)));
    }
    if (i) idx.push(2 * i - 2, 2 * i - 1, 2 * i, 2 * i, 2 * i - 1, 2 * i + 1);
  }
  return new Geometry3D(p, nn, idx, uv);
}
function fade(key: string, low: number, high: number): Texture3D {
  return once("fade:" + key, () => {
    const data = new Uint8Array(64 * 4);
    for (let i = 0; i < 64; i++) {
      const c = mix(rgb(low), rgb(high), smooth(0.2, 0.98, i / 63));
      data.set([c[0] * 255, c[1] * 255, c[2] * 255, 255], i * 4);
    }
    return new Texture3D(1, 64, data, "linear", "clamp");
  });
}
function koiGeometry(): Geometry3D {
  const c = new Clay(3), body = Geometry3D.sphere(1, 12, 8);
  c.add(body, 0, [0, 0, 0], [0.095, 0.02, 0.27]).add(body, 1, [0.012, 0.012, 0.06], [0.07, 0.016, 0.09]).add(body, 1, [-0.01, 0.012, -0.12], [0.05, 0.014, 0.06]);
  c.add(body, 2, [0, 0, -0.33], [0.05, 0.008, 0.11], [0, 0.35, 0]).add(body, 2, [0, 0, -0.33], [0.05, 0.008, 0.11], [0, -0.35, 0]);
  c.add(body, 2, [0.1, 0, 0.1], [0.07, 0.008, 0.035], [0, 0.6, 0]).add(body, 2, [-0.1, 0, 0.1], [0.07, 0.008, 0.035], [0, -0.6, 0]);
  return c.build();
}

export interface Landscape {
  ground(x: number, z: number): number;
  update(time: number, dt: number, life: readonly number[]): void;
  /** Tints the far layers with the light of the hour. */
  hour(warm: number): void;
}
export function landscape(scene: Scene3D, awake: Awakening, rich: boolean): Landscape {
  const w = scene.world3D,
    own = <T extends { dispose(): void }>(v: T) => scene.resources.own(v),
    rand = sequence(4411);
  const rock = once("rockMat", () => new Material3D({ map: cliffRock().map, normalMap: cliffRock().normalMap, roughness: 0.92, wettable: 0.7 }));
  const meadow = meadowGround();
  const grass = new Material3D({
    map: meadow.map, terrainLayer: cliffRock().map, shoreline: WATER + 0.12, fieldSize: 170, roughness: 0.95, wettable: 1,
    surfaceField: once("path", () =>
      surfaceField(256, 170, (x, z) => {
        const r = Math.hypot(x, z), path = Math.abs(r - 27 - 1.6 * Math.sin(x * 0.23) - 1.4 * Math.cos(z * 0.27));
        return (1 - smooth(0.7, 1.45, path + 0.24 * Math.sin(x * 3 + z))) * (z < -20 && Math.abs(x) < 15 ? 0 : 0.85);
      }),
    ),
  });
  const terrain = w.add(new Mesh3D(once("land" + rich, () => land(rich ? 132 : 96, 118)), grass));
  terrain.castShadow = false;

  // ---- water
  const lagoonMaterial = new Material3D({
    map: once("lagoon", lagoonMap), normalMap: null, roughness: 0.09, metallic: 0.04, water: 0.035, fieldSize: 64,
    // Only a hand's breadth of the bank foams; the painted map carries the depth.
    surfaceField: once("shore", () => surfaceField(400, 64, (x, z) => { const d = depthAt(x, z); return d < 0.045 ? d * 4 : 0.3 + (d - 0.045) * 18; })),
  });
  const lagoon = w.add(new Mesh3D(once("lagoonGrid" + rich, () => {
    const s = rich ? 64 : 48, p: number[] = [], n: number[] = [], uv: number[] = [], idx: number[] = [];
    for (let j = 0; j <= s; j++) for (let i = 0; i <= s; i++) {
      const x = (i / s - 0.5) * 64, z = (j / s - 0.5) * 64;
      p.push(x, WATER, z); n.push(0, 1, 0); uv.push(x / 64 + 0.5, z / 64 + 0.5);
      if (i && j) {
        const d = j * (s + 1) + i, b = d - s - 1;
        // Skip what the courtyard covers and what lies far inland.
        if ([i - 1, i].every((q) => Math.abs((q / s - 0.5) * 64) < 12) && [j - 1, j].every((q) => Math.abs((q / s - 0.5) * 64) < 12)) continue;
        idx.push(b - 1, d - 1, b, b, d - 1, d);
      }
    }
    return new Geometry3D(p, n, idx, uv);
  }), lagoonMaterial));
  lagoon.castShadow = false;
  // A clear skin over the painted depth: it breaks the sun into glints.
  const skin = rich
    ? w.add(new Mesh3D(once("skin", () => new Geometry3D(lagoon.geometry.positions, lagoon.geometry.normals, lagoon.geometry.indices, lagoon.geometry.uvs.map((v) => v * 15))),
        new Material3D({ color: 0x0e3c44, normalMap: ripples(), roughness: 0.13, alphaMode: "BLEND", opacity: 0.4, water: 0.035 }))).setPosition(0, 0.012, 0)
    : null;
  if (skin) skin.castShadow = false;

  // ---- the falls behind the gate
  const falling = new Material3D({ map: strands(), alphaMode: "BLEND", roughness: 0.35, doubleSided: true, emissive: 0xbfeee6, emissiveIntensity: 0.12 });
  const upper: [number, number][] = [[6.05, -28.6], [6.0, -27.4], [5.7, -26.75], [4.6, -26.35], [3.2, -26.15], [2.0, -26.05]],
    lower: [number, number][] = [[2.05, -26.1], [1.98, -24.2], [1.8, -23.15], [1.1, -22.65], [0.1, -22.35], [-0.75, -22.2]];
  const fall = [sheet(2.7, upper), sheet(3.5, lower), sheet(2.1, upper), sheet(2.7, lower)].map((g, i) => {
    const m = w.add(new Mesh3D(own(g), falling)).setPosition(FALLS.x, 0, i > 1 ? 0.14 : 0);
    m.castShadow = false;
    return m;
  });
  const foamRing = w.add(new Mesh3D(once("foam", () => {
    const c = new Clay();
    for (let i = 0; i < 40; i++) {
      const a = (i / 40) * TAU, k = 0.7 + 0.5 * noise.hash01(i, 2, 3);
      c.add(Geometry3D.sphere(1, 8, 5), 0, [Math.sin(a) * 2.1 * k, 0, Math.cos(a) * 0.95 * k + 0.25], [0.34 * k, 0.09 * k, 0.24]);
    }
    return c.build();
  }), new Material3D({ color: 0xeafaf5, roughness: 0.9 }))).setPosition(FALLS.x, WATER + 0.02, FALLS.z - 0.2);
  foamRing.castShadow = false;
  awake.add(4, 0.5, (g) => {
    for (const [i, m] of fall.entries()) m.opacity = lerp(0.16, i > 1 ? 0.75 : 1, g);
    foamRing.visible = g > 0.03;
    foamRing.setScale(lerp(0.3, 1, g), Math.max(0.01, g), lerp(0.3, 1, g));
  });

  // ---- stone: boulders on the terraces and along the banks
  const lumps = [0, 1, 2, 3].map((i) =>
    own(new AutoLod3D(once("boulder" + i, () => blobGeometry({ radius: 1, roughness: 0.42, frequency: 1.3, detail: rich ? 3 : 2, seed: 30 + i, scaleY: 0.74, flattenBelow: 0.4, uvScale: 0.55 })), [130, 60, 26])));
  const boulder = (x: number, y: number, z: number, k: number, squash = 1) => {
    const m = w.add(lumps[Math.floor(rand() * 4)].mesh(rock)).setPosition(x, y, z).setScale(k * (0.9 + rand() * 0.4), k * squash, k);
    m.rotation.y = rand() * TAU;
    m.staticShadow = true;
    return m;
  };
  for (const s of [-1, 1]) for (let j = 0; j < 9; j++) {
    const x = FALLS.x + s * (2.1 + j * 1.25 + rand() * 0.6);
    boulder(x, -0.2 + rand() * 0.5, -22.5 - rand() * 0.7, 0.8 + rand() * 0.75, 1.25);
    if (j < 7) boulder(x - s * 0.4, 2.4 + rand() * 0.5, -26.2 - rand() * 0.6, 0.85 + rand() * 0.9, 1.3);
  }
  for (const [x, z, k] of [[-2.9, -21.4, 0.55], [0.8, -21.2, 0.42], [1.5, -21.9, 0.7], [-3.9, -21.9, 0.8]] as const) boulder(x, WATER - 0.05, z, k, 0.8);

  // ---- woods
  const wood = barkMaterial(),
    leaf = foliage("leaf", 0), gold = foliage("gold", 0), dark = foliage("cypress", 0), shrub = foliage("leaf", 0.03);
  const stem = once("spireStem", () => tube([[0, -0.4, 0], [0.02, 0.9, 0]], [0.13, 0.1], 7));
  const plans = [0, 1, 2].map((i) => once("wild" + i, () => tree(40 + i * 7, 3.6 + i * 0.5, 1.9, 5)));
  const lod = (near: Geometry3D, far: Geometry3D, distance: number, m: Material3D) => new LodMesh3D([{ distance: 0, geometry: near }, { distance, geometry: far }], m);
  const sunward = (x: number, z: number) => x < -14 && Math.abs(z - x * -0.1) < 17;
  const cypress = (x: number, z: number, k: number) => {
    const y = ground(x, z), i = Math.floor(rand() * 2);
    w.add(new Mesh3D(stem, wood)).setPosition(x, y, z).setScale(k).castShadow = false;
    const m = w.add(lod(shapes.spire(i, rich ? 0 : 1), shapes.spire(i, 1), 25, dark)).setPosition(x, y, z).setScale(k * 1.15, k, k * 1.15);
    m.rotation.y = rand() * TAU;
    m.tint = [0xffffff, 0xe6f2d8, 0xfff0cc][Math.floor(rand() * 3)];
    m.staticShadow = true;
  };
  const broad = (x: number, z: number, k: number, golden: boolean) => {
    const y = ground(x, z) - 0.1, plan = plans[Math.floor(rand() * 3)], turn = rand() * TAU, c = Math.cos(turn), s = Math.sin(turn);
    const t = w.add(new Mesh3D(plan.wood, wood)).setPosition(x, y, z).setScale(k);
    t.rotation.y = turn;
    t.staticShadow = true;
    plan.crowns.forEach(({ at, r }, j) => {
      const m = w.add(lod(shapes.crown(j % 3, rich ? 0 : 1), shapes.crown(j % 3, rich ? 1 : 2), 25, golden ? gold : leaf));
      m.setPosition(x + (at[0] * c + at[2] * s) * k, y + at[1] * k, z + (at[2] * c - at[0] * s) * k).setScale(r * k * 1.35, r * k * 1.1, r * k * 1.35);
      m.rotation.y = rand() * TAU;
      m.staticShadow = true;
    });
  };
  // Placed by hand where the camera looks; sown by chance beyond.
  for (const [x, z, k] of [[-19.5, -20.5, 1.7], [-21.5, -18.5, 1.35], [-17.6, -22.4, 1.25], [12.2, -20.5, 1.5], [14.4, -19.6, 1.85], [9.6, -23.6, 1.3], [21, -12, 1.4], [22.4, -9.6, 1.75], [-10, -28.8, 1.5], [6.8, -28.6, 1.75], [8.4, -29.6, 1.35], [-12.4, -29.4, 1.8], [20.5, 13, 1.5], [22, 15, 1.2], [-20.6, 18.6, 1.3], [8, 23.5, 1.4], [10, 24.6, 1.1]] as const) cypress(x, z, k);
  for (const [x, z, k, g] of [[18.8, -17.4, 1.35, 1], [-24.5, -25, 1.45, 0], [23.5, 3.2, 1.3, 0], [-7.2, -30.6, 1.25, 1], [3.2, -30.8, 1.35, 0], [17, 21.6, 1.4, 1], [-15.5, 23.4, 1.2, 1], [-3, 26, 1.3, 0], [27, -20, 1.6, 0], [25.4, 11, 1.25, 1]] as const) broad(x, z, k, !!g);
  for (let i = 0; i < (rich ? 170 : 90); i++) {
    const a = rand() * TAU, r = 30 + Math.pow(rand(), 1.2) * 62, x = Math.cos(a) * r, z = Math.sin(a) * r, kind = rand(), k = 0.9 + rand() * 1;
    if (Math.abs(x - FALLS.x) < 3.5 && z < 0) continue;
    if (kind < 0.5) cypress(x, z, (sunward(x, z) && r < 40 ? 0.7 : 1.3) * k);
    else if (kind < 0.7) broad(x, z, 1.2 * k, rand() < 0.45);
    else boulder(x, ground(x, z), z, k * 1.1);
  }
  for (let i = 0; i < 60; i++) {
    const a = rand() * TAU, r = 21 + rand() * 13, x = Math.cos(a) * r, z = Math.sin(a) * r, k = 0.55 + rand() * 0.7;
    if (Math.abs(x - FALLS.x) < 3.4 && z < 0) continue;
    if (Math.hypot(Math.abs(x) - 15, z + 14) < 4 || Math.hypot(x + 15, z - 9) < 3.5) continue;
    const y = ground(x, z);
    if (i % 3 === 0) boulder(x, y - 0.1, z, k);
    else {
      const m = w.add(lod(shapes.crown(i % 3, 1), shapes.crown(i % 3, 2), 28, i % 5 === 1 ? gold : shrub)).setPosition(x, y + 0.25 * k, z).setScale(k * 1.15, k * 0.85, k * 1.15);
      m.castShadow = r < 26;
    }
  }

  // ---- banks and the surface of the lagoon
  const reed = once("reed" + rich, () => grassGeometry(rich ? 96 : 40, 33)),
    thin = once("reedFar", () => grassGeometry(26, 34)),
    blade = new Material3D({ grass: true, wind: 0.19, doubleSided: true, roughness: 0.8, wettable: 0.6 }),
    padMat = foliage("leaf", 0), lotusMat = petalMaterial();
  lotusMat.wind = 0;
  for (let i = 0; i < (rich ? 150 : 80); i++) {
    const a = rand() * TAU, r = 18.5 + rand() * 6.5, x = Math.cos(a) * r, z = Math.sin(a) * r, y = ground(x, z);
    if (y < WATER - 0.42 || (Math.abs(x - FALLS.x) < 4 && z < -17)) continue;
    const near = nearestCore(x, z), k = 0.8 + rand() * 1.1, m = w.add(lod(reed, thin, 26, blade)).setPosition(x, y - 0.03, z).setScale(k, k * (0.8 + rand() * 0.7), k);
    m.rotation.y = rand() * TAU;
    m.castShadow = false;
    const live = [0xa8bd56, 0x8aa84c, 0xc8c866, 0x7d9f52][i % 4];
    awake.add(near.core, near.distance * 0.7, (g) => (m.tint = mixHex(0xc0a366, live, g)));
  }
  const pads: { m: Node3D; y: number; phase: number }[] = [];
  for (let i = 0; i < 26; i++) {
    const s = i % 4, u = rand() * 30 - 15, v = 14.2 + rand() * 3.6, x = s === 0 ? u : s === 1 ? v : s === 2 ? u : -v, z = s === 0 ? v : s === 1 ? u : s === 2 ? -v : u;
    if (depthAt(x, z) < 0.2 || (Math.abs(x - FALLS.x) < 4 && z < -14)) continue;
    const near = nearestCore(x, z), k = 0.75 + rand() * 0.75, m = w.add(new Mesh3D(shapes.pads(), padMat)).setPosition(x, WATER + 0.035, z).setScale(k);
    m.rotation.y = rand() * TAU;
    m.castShadow = false;
    awake.add(near.core, near.distance * 0.6, (g) => {
      m.tint = mixHex(0x9f8f62, 0xffffff, g);
      m.setScale(k * lerp(0.7, 1, g));
    });
    pads.push({ m, y: WATER + 0.035, phase: i });
    for (let q = 0; q < 2; q++) {
      const f = w.add(new Mesh3D(shapes.lotus(), lotusMat)).setPosition(x + (rand() - 0.5) * k * 1.5, WATER + 0.05, z + (rand() - 0.5) * k * 1.5).setScale(0.8 + rand() * 0.6);
      f.tint = [0xffb3c4, 0xffffff, 0xffd0b8][(i + q) % 3];
      f.castShadow = false;
      awake.grow(f, x, z);
      pads.push({ m: f, y: WATER + 0.05, phase: i });
    }
  }
  const koiMat = new Material3D({ map: palette("koi", [0xfff1dd, 0xf2592a, 0xffc9a0]), roughness: 0.4 });
  const koi = Array.from({ length: 11 }, (_, i) => {
    const m = w.add(new Mesh3D(once("koi", koiGeometry), koiMat));
    m.castShadow = false;
    m.tint = [0xffffff, 0xffe0b0, 0xffd2c0][i % 3];
    m.setScale(0.9 + (i % 4) * 0.16);
    const s = i % 4;
    return { m, s, u: rand() * 16 - 8, v: 14.6 + rand() * 1.8, r: 0.9 + rand() * 1.1, speed: 0.35 + rand() * 0.3, phase: rand() * TAU, core: 0 };
  });

  // ---- mountains
  const layers = ([[128, 27, 11, 0xd9b48f, 0x5d6a78], [178, 47, 23, 0xecc9a2, 0x8d8798], [236, 70, 37, 0xf7dab4, 0xb9a5ab]] as const).map(([r, h, seed, low, high]) => {
    const m = w.add(new Mesh3D(once("ridge" + seed, () => ridge(r, h, seed)), new Material3D({ map: fade("r" + seed, low, high), unlit: true, toneMapped: false, fog: false, doubleSided: true })));
    m.castShadow = false;
    return m;
  });
  const glow = rich ? w.add(new PointLight3D(0x9ff3ff, 0, 9)).setPosition(FALLS.x, 1, FALLS.z + 1) : null;

  return {
    ground,
    hour(warm) {
      for (const m of layers) m.tint = mixHex(0x8f93a8, 0xffffff, warm);
    },
    update(t, _dt, life) {
      const flow = life[4];
      fall.forEach((m, i) => {
        const v = -t * (0.34 + 0.3 * flow) * (i > 1 ? 1.35 : 1);
        m.uvRect[1] = v - Math.floor(v);
      });
      if (glow) glow.intensity = flow * 2.4;
      const total = life.reduce((s, v) => s + v, 0) / 6;
      lagoon.tint = mixHex(0x9c9c8c, 0xffffff, total);
      if (skin) {
        skin.uvRect[0] = (t * 0.021) % 1;
        skin.uvRect[1] = (t * 0.034) % 1;
      }
      for (const p of pads) p.m.y = p.y + 0.012 * Math.sin(t * 1.3 + p.phase);
      for (const k of koi) {
        const a = k.phase + t * k.speed, u = k.u + Math.cos(a) * k.r * 1.7, v = k.v + Math.sin(a) * k.r;
        const du = -Math.sin(a) * k.r * 1.7, dv = Math.cos(a) * k.r;
        const spin = (p: number, q: number): [number, number] => (k.s === 0 ? [p, q] : k.s === 1 ? [q, p] : k.s === 2 ? [p, -q] : [-q, p]);
        const [x, z] = spin(u, v), [dx, dz] = spin(du, dv);
        const g = life[nearestCore(x, z).core];
        k.m.visible = g > 0.25;
        if (!k.m.visible) continue;
        k.m.setPosition(x, lerp(WATER - 0.2, WATER + 0.034, smooth(0.25, 0.8, g)), z);
        k.m.rotation.y = Math.atan2(dx, dz) + 0.22 * Math.sin(t * 7 + k.phase * 9);
      }
    },
  };
}

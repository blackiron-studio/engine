// The courtyard: a floor of cut flagstones, six water channels that run from the core pedestals to a
// sundial pool, the arcades, the moon gate, four planted trees and the beacon. Everything that
// sleeps while the cores are gone and wakes when one returns is driven by `life`, one 0..1 value per
// core, so a returned core brings back its own part of the garden.
import {
  Geometry3D, Material3D, Mesh3D, Node3D, PointLight3D, ShapeBuilder3D, Texture3D, arcPoints, computeNormals,
  grassGeometry, type Scene3D,
} from "@blackiron-studio/engine/three";
import { noise } from "@blackiron-studio/engine/art";
import { CORES, OBSTACLES } from "./game.ts";
import { barkMaterial, foliage, petalMaterial, shadowLeaves, shapes, tree } from "./flora.ts";
import {
  Clay, TAU, type V3, caustics, clamp01, curve, flagSheet, lerp, limestone, meadowGround, mixHex, mosaic, moss, once, overshoot, palette,
  sequence, smooth, strands, tube,
} from "./kit.ts";

/** Radii of the sundial pool and of the pool round each pedestal. */
const MOAT = { inner: 2.36, outer: 3.6 },
  DAIS = 1.3;
export const SUN: V3 = [-0.93, 0.47, 0.1];
/** The tree and planter that each of the first four cores wakes. */
const TREE_OF = [0, 1, 2, 3];

export function nearestCore(x: number, z: number): { core: number; distance: number } {
  let core = 0,
    distance = Infinity;
  CORES.forEach(([cx, cz], i) => {
    const d = Math.hypot(x - cx, z - cz);
    if (d < distance) (core = i), (distance = d);
  });
  return { core, distance };
}

/** Things that grow, light up or colour as their nearest core comes home, in a wave from its pedestal. */
export class Awakening {
  private readonly items: { core: number; delay: number; apply: (g: number) => void; at: number }[] = [];
  add(core: number, distance: number, apply: (g: number) => void) {
    this.items.push({ core, delay: Math.min(0.72, distance * 0.055), apply, at: -1 });
    apply(0);
  }
  /** Grows a mesh from nothing at its nearest core's call. */
  grow(mesh: Mesh3D | Node3D, x: number, z: number, from = 0, core?: number) {
    const near = nearestCore(x, z),
      { x: sx, y: sy, z: sz } = mesh.scale;
    this.add(core ?? near.core, core === undefined ? near.distance : Math.hypot(x - CORES[core][0], z - CORES[core][1]) * 0.5, (g) => {
      const k = lerp(from, 1, overshoot(g));
      mesh.visible = k > 0.01;
      mesh.setScale(Math.max(0.001, sx * k), Math.max(0.001, sy * k), Math.max(0.001, sz * k));
    });
  }
  update(life: readonly number[]) {
    for (const item of this.items) {
      const g = clamp01((life[item.core] - item.delay) / (1 - item.delay) * 1.0001);
      if (g === item.at) continue;
      item.at = g;
      item.apply(g);
    }
  }
}

export function stoneMaterial() {
  return new Material3D({ map: moss().map, terrainLayer: limestone().map, roughness: 0.9, wettable: 1 });
}

/** Bevelled stones cut to a plan. Each takes its face from one cell of the flagstone sheet. */
function flagstones(): Geometry3D {
  const p: number[] = [], n: number[] = [], uv: number[] = [], uv1: number[] = [], idx: number[] = [];
  const r = sequence(2027);
  const stone = (corners: [number, number][], top: number) => {
    const cx = corners.reduce((s, c) => s + c[0], 0) / 4, cz = corners.reduce((s, c) => s + c[1], 0) / 4;
    const cell = Math.floor(r() * 16), u0 = (cell % 4) / 4, v0 = Math.floor(cell / 4) / 4, turn = Math.floor(r() * 4) * (Math.PI / 2);
    const tx = (r() - 0.5) * 0.016, tz = (r() - 0.5) * 0.016;
    const ring = (inset: number, y: number, side: number) =>
      corners.map(([x, z]) => {
        const dx = x - cx, dz = z - cz, l = Math.hypot(dx, dz), k = 1 - inset / l;
        const px = cx + dx * k, pz = cz + dz * k;
        p.push(px, y + dx * tx + dz * tz, pz);
        const nx = side ? (dx / l) * 0.8 : -tx, nz = side ? (dz / l) * 0.8 : -tz, m = Math.hypot(nx, 1, nz);
        n.push(nx / m, 1 / m, nz / m);
        const lx = (dx * k * Math.cos(turn) - dz * k * Math.sin(turn)) / 2.5, lz = (dx * k * Math.sin(turn) + dz * k * Math.cos(turn)) / 2.5;
        uv.push(u0 + 0.125 + Math.max(-0.49, Math.min(0.49, lx)) * 0.24, v0 + 0.125 + Math.max(-0.49, Math.min(0.49, lz)) * 0.24);
        uv1.push(px / 25.2 + 0.5, pz / 25.2 + 0.5);
        return p.length / 3 - 1;
      });
    const outer = ring(0.012, top - 0.06, 1), edge = ring(0.03, top - 0.012, 1), face = ring(0.062, top, 0);
    const quad = (a: number, b: number, c: number, d: number) => idx.push(a, b, c, a, c, d);
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4;
      quad(outer[i], outer[j], edge[j], edge[i]);
      quad(edge[i], edge[j], face[j], face[i]);
    }
    quad(face[0], face[1], face[2], face[3]);
  };
  const lump = (x: number, z: number): [number, number] => [
    x + 0.05 * noise.perlin(x * 1.7, z * 1.7, 4), z + 0.05 * noise.perlin(x * 1.7 + 9, z * 1.7, 5),
  ];
  // Two wedge courses round the sundial, then rows of slabs of mixed length.
  for (const [r0, r1, count] of [[3.76, 4.74, 26], [4.78, 5.72, 32]] as const)
    for (let i = 0; i < count; i++) {
      const g = 0.012 / r0, a = (i / count) * TAU + r0 + g, b = ((i + 1) / count) * TAU + r0 - g;
      stone([[Math.sin(a) * r0, Math.cos(a) * r0], [Math.sin(a) * r1, Math.cos(a) * r1], [Math.sin(b) * r1, Math.cos(b) * r1], [Math.sin(b) * r0, Math.cos(b) * r0]], 0.024 + r() * 0.012);
    }
  for (let z = -11.8, row = 0; z < 11.7; row++) {
    const d = Math.min(11.8 - z, 1 + r() * 0.42) ;
    for (let x = -11.8 - r() * 0.8; x < 11.8; ) {
      const w = 0.95 + r() * 1.15, x0 = Math.max(-11.8, x), x1 = Math.min(11.8, x + w);
      x += w;
      if (x1 - x0 < 0.3) continue;
      const cx = (x0 + x1) / 2, cz = z + d / 2;
      if (Math.hypot(cx, cz) + Math.hypot(x1 - x0, d) / 2 < 5.6) continue;
      if (OBSTACLES.some((o) => Math.abs(cx - o.x) + (x1 - x0) / 2 < 1 && Math.abs(cz - o.z) + d / 2 < 1)) continue;
      const g = 0.016;
      stone([lump(x0 + g, z + g), lump(x0 + g, z + d - g), lump(x1 - g, z + d - g), lump(x1 - g, z + g)], (r() - 0.5) * 0.018 - 0.006);
    }
    z += d;
  }
  const g = new Geometry3D(p, n, idx, uv);
  g.uv1 = new Float32Array(uv1);
  return g;
}
/** How much sky each spot of the floor sees: soft contact shade under walls, planters and kerbs. */
function skylight(): Texture3D {
  const size = 256, data = new Uint8Array(size * size * 4);
  for (let j = 0; j < size; j++)
    for (let i = 0; i < size; i++) {
      const x = ((i + 0.5) / size - 0.5) * 25.2, z = ((j + 0.5) / size - 0.5) * 25.2, wall = 11.8 - Math.max(Math.abs(x), Math.abs(z));
      let v = 1 - 0.55 * Math.exp(-Math.max(0, wall) * 2.6);
      for (const o of OBSTACLES) {
        const d = Math.hypot(Math.max(0, Math.abs(x - o.x) - 1), Math.max(0, Math.abs(z - o.z) - 1));
        v *= 1 - 0.62 * Math.exp(-d * 2.3) - 0.22 * Math.exp(-((x - o.x) ** 2 + (z - o.z) ** 2) / 5);
      }
      for (const s of [-1, 1]) v *= 1 - 0.55 * Math.exp(-Math.hypot(Math.max(0, Math.abs(x - s * 3.4) - 0.6), Math.max(0, Math.abs(z + 10.8) - 0.6)) * 2.4);
      const r = Math.hypot(x, z);
      v *= 1 - 0.3 * Math.exp(-Math.abs(r - 3.7) * 6);
      data[(j * size + i) * 4] = 255 * v;
      data[(j * size + i) * 4 + 3] = 255;
    }
  return new Texture3D(size, size, data, "linear", "clamp");
}

/** Water in a pool: a calm sheet that mirrors the sky and lets the mosaic through. */
export function poolMaterial() {
  return new Material3D({ color: 0x2b8f94, normalMap: ripples(), roughness: 0.12, metallic: 0.1, opacity: 0.62, alphaMode: "BLEND", water: 0.004 });
}
export const ripples = () =>
  once("ripples", () => {
    const size = 128, h = new Float32Array(size * size), out = new Uint8Array(size * size * 4);
    for (let y = 0; y < size; y++)
      for (let x = 0; x < size; x++) h[y * size + x] = noise.fbm((x / size) * 5, (y / size) * 5, { seed: 21, octaves: 3, period: 5 });
    const at = (x: number, y: number) => h[((y + size) % size) * size + ((x + size) % size)];
    for (let y = 0; y < size; y++)
      for (let x = 0; x < size; x++) {
        const dx = (at(x + 1, y) - at(x - 1, y)) * 3.2, dy = (at(x, y + 1) - at(x, y - 1)) * 3.2, l = Math.hypot(dx, dy, 1);
        out.set([(-dx / l) * 127 + 128, (dy / l) * 127 + 128, (1 / l) * 127 + 128, 255], (y * size + x) * 4);
      }
    return new Texture3D(size, size, out, "linear", "repeat", "repeat", "linear-mipmap-linear");
  });
/** A flat ring with texture coordinates at true scale. */
function annulus(inner: number, outer: number, uvScale: number, segments = 64): Geometry3D {
  const p: number[] = [], n: number[] = [], uv: number[] = [], idx: number[] = [], rows = 3;
  for (let j = 0; j <= rows; j++)
    for (let i = 0; i <= segments; i++) {
      const a = (i / segments) * TAU, r = lerp(inner, outer, j / rows);
      p.push(Math.sin(a) * r, 0, Math.cos(a) * r);
      n.push(0, 1, 0);
      uv.push((i / segments) * Math.round(TAU * outer * uvScale), r * uvScale);
      if (i && j) {
        const k = j * (segments + 1) + i, q = k - segments - 1;
        idx.push(q - 1, k - 1, k, q - 1, k, q);
      }
    }
  return new Geometry3D(p, n, idx, uv);
}
/** A strip one unit long from the origin along +z, for channels that fill from their spring. */
function strip(width: number, length: number, uvScale: number): Geometry3D {
  const w = width / 2;
  return new Geometry3D(
    [-w, 0, 0, w, 0, 0, w, 0, 1, -w, 0, 1], [0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0], [0, 3, 2, 0, 2, 1],
    [0, 0, width * uvScale, 0, width * uvScale, length * uvScale, 0, length * uvScale],
  );
}
/** A fluted shaft that swells a little, with a base and a leafy capital. */
function column(): Geometry3D {
  const p: number[] = [], idx: number[] = [], uv: number[] = [], sides = 48;
  const rows: [number, number, number][] = [
    [-1.4, 0.62, 0], [0.5, 0.62, 0], [0.52, 0.58, 0], [0.66, 0.58, 0], [0.7, 0.5, 0], [0.8, 0.46, 0], [0.86, 0.38, 0.2], [0.95, 0.365, 1], [2.2, 0.36, 1],
    [3.6, 0.32, 1], [3.72, 0.32, 0.2], [3.76, 0.38, 0], [3.84, 0.38, 0], [3.9, 0.34, 0.6], [4.1, 0.4, 1.6], [4.3, 0.55, 2.2], [4.36, 0.62, 0], [4.52, 0.62, 0], [4.52, 0, 0],
  ];
  rows.forEach(([y, r, flute], j) => {
    for (let i = 0; i <= sides; i++) {
      const a = (i / sides) * TAU, k = r * (1 - 0.075 * flute * Math.abs(Math.cos(a * 6)) ** 0.7);
      p.push(Math.sin(a) * k, y, Math.cos(a) * k);
      uv.push((i / sides) * 2, y * 0.5);
      const v = p.length / 3 - 1;
      if (i && j) idx.push(v - sides - 2, v - sides - 1, v, v - sides - 2, v, v - 1);
    }
  });
  return new Geometry3D(p, computeNormals(p, idx), idx, uv);
}

export interface Garden {
  awake: Awakening;
  /** Crowns fade where they hide the courier. */
  canopies: { x: number; z: number; crowns: Mesh3D[]; fade: number }[];
  casters: Mesh3D[];
  update(time: number, dt: number, life: readonly number[]): void;
  /** Where a core rests round the beacon once it is home. */
  orbit(i: number, time: number, out: { set(x: number, y: number, z: number): unknown }): void;
  beacon: { glow: number };
  /** Height of the paving at a spot, for feet and shadows. */
  ground(x: number, z: number): number;
}

export function garden(scene: Scene3D, rich: boolean): Garden {
  const w = scene.world3D,
    own = <T extends { dispose(): void }>(v: T) => scene.resources.own(v),
    awake = new Awakening(),
    rand = sequence(617);
  const stone = stoneMaterial(),
    brass = new Material3D({ color: 0xd79a45, metallic: 0.82, roughness: 0.3 }),
    bed = new Material3D({ map: mosaic().map, normalMap: mosaic().normalMap, roughness: 0.5, wettable: 0.4 }),
    water = poolMaterial(),
    light = new Material3D({ map: caustics(), color: 0xd8fff0, emissive: 0x8ffbe4, emissiveIntensity: 0.55, alphaMode: "BLEND", unlit: true });
  const still = (g: Geometry3D, m: Material3D, cast = true) => {
    const mesh = w.add(new Mesh3D(own(g), m));
    mesh.castShadow = mesh.staticShadow = cast;
    return mesh;
  };
  const masonry = new ShapeBuilder3D(0.5),
    carved = new ShapeBuilder3D(0.45),
    gilt = new ShapeBuilder3D(1);

  // ---- floor
  const mossy = moss();
  const joints = still(
    new Geometry3D([-12.3, 0, -12.3, -12.3, 0, 12.3, 12.3, 0, 12.3, 12.3, 0, -12.3], [0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0], [0, 1, 2, 0, 2, 3], [0, 0, 0, 14, 14, 14, 14, 0]),
    new Material3D({ map: meadowGround().map, normalMap: mossy.normalMap, color: 0xc4c2a0, roughness: 0.95 }), false,
  );
  joints.y = -0.045;
  const sheet = flagSheet();
  const paving = new Material3D({
    map: sheet.map, normalMap: sheet.normalMap, occlusionMap: once("skylight", skylight), occlusionUV: 1, roughness: 0.84, wettable: 1,
  });
  still(once("flagstones", flagstones), paving, false);
  masonry.box(25, 1.98, 25, { at: [0, -1.05, 0], bevel: 0.03 });
  masonry.box(25.7, 0.34, 25.7, { at: [0, -0.62, 0], bevel: 0.1 });

  // ---- the sundial pool and its beacon
  const kerb = (inner: number, outer: number, h: number, x = 0, z = 0, segments = 64) =>
    carved.lathe([[inner, 0], [inner, h], [outer, h], [outer, -0.02]], { at: [x, 0, z], segments, corner: 0.018 });
  kerb(MOAT.outer, MOAT.outer + 0.17, 0.085);
  kerb(5.72, 5.84, 0.04);
  carved.lathe([[0, 0.14], [1.5, 0.14], [1.5, 0.09], [MOAT.inner, 0.09], [MOAT.inner, -0.02]], { segments: 64, corner: 0.02 });
  still(annulus(MOAT.inner, MOAT.outer, 0.55), bed, false).y = 0.012;
  const moat = w.add(new Mesh3D(own(annulus(MOAT.inner, MOAT.outer, 0.3)), water));
  const moatLight = w.add(new Mesh3D(moat.geometry, light));
  moat.castShadow = moatLight.castShadow = false;
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * TAU, major = i % 4 === 0;
    gilt.box(major ? 0.15 : 0.05, 0.03, major ? 0.62 : 0.3, { at: [Math.sin(a) * 1.9, 0.1, Math.cos(a) * 1.9], rot: [0, a, 0], bevel: 0.01 });
  }
  gilt.lathe([[1.18, 0.14], [1.18, 0.165], [1.26, 0.165], [1.26, 0.14]].map(([a, b]) => [a, b] as [number, number]), { segments: 48 });
  // Three curved arms hold the ring the crystal floats in.
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * TAU + 0.45, c = Math.cos(a), s = Math.sin(a);
    const at = (r: number, y: number): V3 => [c * r, y, s * r];
    still(tube(...curve([at(1.36, 0.05), at(1.5, 0.7), at(1.42, 1.5), at(1.16, 2.5), at(0.88, 3.05)], [0.15, 0.115, 0.095, 0.075, 0.05]), 12), brass);
    still(tube(...curve([at(1.42, 1.5), at(1.64, 2.1), at(1.7, 2.8), at(1.5, 3.35)], [0.07, 0.055, 0.035, 0.008]), 8), brass);
    gilt.lathe([[0, 0.42], [0.12, 0.4], [0.25, 0.2], [0.27, 0.1], [0, 0.1]].map(([r, y]) => [r, y] as [number, number]), { at: [c * 1.38, 0, s * 1.38], segments: 16 });
  }
  const heart = w.add(new Node3D()).setPosition(0, 3.72, 0);
  const crystalMaterial = new Material3D({ color: 0x67d9cf, emissive: 0x4ff0dc, emissiveIntensity: 1, roughness: 0.14, metallic: 0.1 });
  const crystal = heart.add(new Mesh3D(own(gem(6, 0.46, 0.95, 0.62)), crystalMaterial));
  const rings = [0.86, 1.06].map((r) => {
    const m = heart.add(new Mesh3D(own(Geometry3D.torus(r, 0.034, 56, 8)), brass));
    m.castShadow = false;
    return m;
  });
  const heartLight = w.add(new PointLight3D(0x7ff5e2, 3, 9)).setPosition(0, 2.9, 0);

  // ---- six pedestals, each with a spring and a channel to the sundial
  const channels = CORES.map(([x, z], i) => {
    const r = Math.hypot(x, z), a = Math.atan2(x, z), length = r - DAIS - MOAT.outer - 0.14, dx = x / r, dz = z / r, mid = MOAT.outer + 0.15 + length / 2;
    kerb(DAIS - 0.13, DAIS + 0.02, 0.085, x, z, 40);
    carved.lathe([[0, 0.12], [0.56, 0.12], [0.62, 0.07], [0.62, 0]], { at: [x, 0, z], segments: 32, corner: 0.015 });
    for (const s of [-1, 1]) carved.box(0.11, 0.09, length + 0.1, { at: [dx * mid + dz * 0.27 * s, 0.03, dz * mid - dx * 0.27 * s], rot: [0, a, 0], bevel: 0.02 });
    gilt.lathe([[0.4, 0.12], [0.4, 0.145], [0.47, 0.145], [0.47, 0.12]].map(([p, q]) => [p, q] as [number, number]), { at: [x, 0, z], segments: 32 });
    const floor = still(strip(0.46, length, 0.55), bed, false);
    floor.setPosition(dx * (r - DAIS), 0.018, dz * (r - DAIS)).setScale(1, 1, length + 0.1);
    floor.rotation.y = a + Math.PI;
    still(annulus(0.56, DAIS - 0.1, 0.55, 40), bed, false).setPosition(x, 0.014, z);
    const pool = w.add(new Mesh3D(own(annulus(0.6, DAIS - 0.12, 0.4, 40)), water)).setPosition(x, 0.05, z);
    const stream = w.add(new Mesh3D(own(strip(0.44, length, 0.6)), water));
    const glint = w.add(new Mesh3D(own(strip(0.44, length, 0.42)), light));
    for (const m of [stream, glint]) {
      m.setPosition(dx * (r - DAIS), m === stream ? 0.048 : 0.06, dz * (r - DAIS));
      m.rotation.y = a + Math.PI;
    }
    const shimmer = w.add(new Mesh3D(pool.geometry, light)).setPosition(x, 0.062, z);
    // The spring that replaces the core: a bell of water over the pedestal.
    const jet = w.add(new Mesh3D(once("jet", jetGeometry), once("jetWater", () => new Material3D({ map: strands(), color: 0xe9fffb, roughness: 0.2, opacity: 0.8, alphaMode: "BLEND", emissive: 0x9ff2e4, emissiveIntensity: 0.12 })))).setPosition(x, 0.12, z);
    for (const m of [pool, stream, glint, shimmer, jet]) m.castShadow = false;
    return { pool, stream, glint, shimmer, jet, length, i };
  });

  // ---- parapet with lanterns
  const lamps = new Clay(3);
  const lampGlass = new Material3D({ color: 0xffb456, roughness: 0.76 });
  const glass = once("lampGlass", () => Geometry3D.cylinder(0.12, 0.26, 6));
  const lanterns: { mesh: Mesh3D; light?: PointLight3D; g: number }[] = [];
  const side = (k: number, u: number, v: number): [number, number] => (k === 0 ? [u, -v] : k === 1 ? [-v, u] : k === 2 ? [u, v] : [v, u]);
  for (let k = 0; k < 4; k++) {
    for (let j = 0; j < 14; j++) {
      const u = -11.4 + (j + 0.5) * (22.8 / 14), [x, z] = side(k, u, 12.02), turned = k % 2 === 1, wobble = (rand() - 0.5) * 0.02;
      masonry.box(turned ? 0.42 : 1.6, 0.5, turned ? 1.6 : 0.42, { at: [x, 0.22, z], bevel: 0.03, rot: [0, wobble, 0] });
      masonry.box(turned ? 0.6 : 1.61, 0.13, turned ? 1.61 : 0.6, { at: [x, 0.53, z], bevel: 0.035, rot: [0, wobble, wobble * 0.6] });
      // Carved panels on both faces.
      for (const s of [-1, 1]) {
        const [px, pz] = side(k, u, 12.02 + s * 0.215);
        gilt.box(turned ? 0.02 : 0.2, 0.2, turned ? 0.2 : 0.02, { at: [px, 0.22, pz], rot: turned ? [Math.PI / 4, 0, 0] : [0, 0, Math.PI / 4], bevel: 0.005 });
      }
    }
    for (let j = -2; j <= 2; j++) {
      const [x, z] = side(k, j * 4.8, 12.02);
      masonry.box(0.62, 0.2, 0.62, { at: [x, 0.66, z], bevel: 0.04 });
      masonry.lathe([[0, 0.96], [0.2, 0.96], [0.2, 0.9], [0.1, 0.86], [0.12, 0.76], [0, 0.76]], { at: [x, 0, z], segments: 6 });
      masonry.lathe([[0, 1.56], [0.05, 1.5], [0.13, 1.38], [0.34, 1.27], [0.34, 1.22], [0, 1.22]], { at: [x, 0, z], segments: 6, corner: 0.01 });
      for (let q = 0; q < 6; q++) {
        const a = (q / 6) * TAU;
        lamps.add(Geometry3D.box(), 0, [x + Math.sin(a) * 0.14, 1.09, z + Math.cos(a) * 0.14], [0.025, 0.27, 0.025], [0, a, 0]);
      }
      const mesh = w.add(new Mesh3D(glass, lampGlass)).setPosition(x, 1.09, z);
      mesh.castShadow = false;
      const lamp: (typeof lanterns)[number] = { mesh, g: 0 };
      if (rich && j === 0) lamp.light = w.add(new PointLight3D(0xff9a48, 0, 5.5)).setPosition(x * 0.965, 1.3, z * 0.965);
      lanterns.push(lamp);
      const near = nearestCore(x, z);
      awake.add(near.core, near.distance, (g) => (lamp.g = g));
    }
  }
  for (const x of [-12.02, 12.02]) for (const z of [-12.02, 12.02]) {
    masonry.box(0.86, 0.92, 0.86, { at: [x, 0.4, z], bevel: 0.05 });
    masonry.lathe([[0, 1.36], [0.22, 1.2], [0.3, 1.02], [0.2, 0.9], [0.46, 0.86], [0, 0.86]], { at: [x, 0, z], segments: 12 });
  }

  // ---- arcades along the two far sides
  const shaft = once("column", column),
    tiles = new Clay(1),
    tile = tileGeometry();
  for (let k = 0; k < 2; k++)
    for (let i = -3; i <= 3; i++) {
      if (!k && !i) continue;
      if (k && i === -3) continue;
      const x = k ? -13.35 : i * 4.3, z = k ? i * 4.3 : -13.35;
      const c = w.add(new Mesh3D(shaft, stone)).setPosition(x, 0, z);
      c.rotation.y = (i * 7 + k) * 0.61;
      c.staticShadow = true;
      if (i === 3 || (!k && i === -1)) continue;
      const mx = x + (k ? 0 : 2.15), mz = z + (k ? 2.15 : 0), rot = k ? Math.PI / 2 : 0;
      masonry.box(4.34, 0.4, 0.62, { at: [mx, 4.72, mz], rot: [0, rot, 0], bevel: 0.04 });
      masonry.box(4.34, 0.14, 0.92, { at: [mx, 4.98, mz], rot: [0, rot, 0], bevel: 0.04 });
      for (let d = 0; d < 9; d++) {
        const o = -1.95 + d * 0.4875;
        for (const s of [-1, 1]) masonry.box(0.2, 0.15, 0.13, { at: [mx + (k ? s * 0.36 : o), 4.86, mz + (k ? o : s * 0.36)], rot: [0, rot, 0], bevel: 0.015 });
      }
      // Arch braces: a quarter ring each side of the bay.
      for (const s of [-1, 1]) {
        const arc = arcPoints(0, 0, 1.15, 0, Math.PI / 2, 8), inner = arcPoints(0, 0, 0.86, Math.PI / 2, 0, 8);
        const outline = [...arc, ...inner].map(([a, b]) => [s * (a + 0.68), b] as [number, number]);
        masonry.extrude(outline, 0.34, { at: [mx, 3.48, mz], rot: [0, rot, 0], bevel: 0.03 });
      }
      for (let j = 0; j < 16; j++) for (const s of [-1, 1]) {
        const o = -2.02 + j * 0.27;
        tiles.add(tile, 0, [mx + (k ? s * 0.3 : o), 5.19, mz + (k ? o : s * 0.3)], [1, 1, 1], [0, rot + (s > 0 ? 0 : Math.PI), 0]);
      }
      masonry.box(4.32, 0.13, 0.2, { at: [mx, 5.4, mz], rot: [0, rot, 0], bevel: 0.05 });
      gilt.lathe([[0, 5.86], [0.04, 5.74], [0.13, 5.6], [0.08, 5.46], [0, 5.44]], { at: [mx + (k ? 0 : -2.15), 0, mz + (k ? -2.15 : 0)], segments: 12 });
    }
  // The gate wears the same roof.
  for (let j = 0; j < 32; j++) for (const s of [-1, 1]) tiles.add(tile, 0, [-4.185 + j * 0.27, 5.08, -10.8 + s * 0.36], [1, 1, 1.2], [0, s > 0 ? 0 : Math.PI, 0]);
  masonry.box(8.7, 0.15, 0.24, { at: [0, 5.31, -10.8], bevel: 0.06 });
  for (const s of [-1, 1]) gilt.lathe([[0, 5.86], [0.05, 5.74], [0.17, 5.56], [0.1, 5.38], [0, 5.36]], { at: [s * 4.25, 0, -10.8], segments: 12 });
  still(tiles.build(), new Material3D({ color: 0x2a7f83, roughness: 0.34, metallic: 0.12, wettable: 1 }));

  // ---- moon gate, set between the pillars of the scene document
  const moon = (inner: number, outer: number, depth: number, z: number, b: ShapeBuilder3D) =>
    b.lathe([[inner, -depth / 2], [inner, depth / 2], [outer, depth / 2], [outer, -depth / 2]], { axis: "z", closed: true, segments: 56, at: [0, 2.1, z], corner: 0.04 });
  moon(2.22, 2.62, 0.62, -10.8, masonry);
  moon(2.6, 2.7, 0.7, -10.8, gilt);
  moon(2.16, 2.23, 0.7, -10.8, gilt);

  // ---- four planters and their trees
  const wood = barkMaterial(),
    petalMat = foliage("blossom", 0.022),
    leafMat = foliage("leaf", 0.022),
    dryMat = foliage("dry", 0.03);
  petalMat.emissive = 0xff9a86;
  petalMat.emissiveIntensity = 0.035;
  const canopies: Garden["canopies"] = [],
    casters: Mesh3D[] = [];
  OBSTACLES.forEach((o, i) => {
    const { x, z } = o, core = TREE_OF[i];
    masonry.box(1.72, 0.96, 1.72, { at: [x, 0.48, z], bevel: 0.03 });
    masonry.box(2, 0.17, 2, { at: [x, 0.07, z], bevel: 0.04 });
    for (const [px, pz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) masonry.box(0.3, 0.98, 0.3, { at: [x + px * 0.85, 0.49, z + pz * 0.85], bevel: 0.035 });
    for (const s of [-1, 1]) {
      masonry.box(2, 0.16, 0.34, { at: [x, 1.0, z + s * 0.83], bevel: 0.05 });
      masonry.box(0.34, 0.16, 1.4, { at: [x + s * 0.83, 1.0, z], bevel: 0.05 });
      for (const t of [0, 1]) {
        const at = (d: number, y: number): V3 => (t ? [x + s * d, y, z] : [x, y, z + s * d]);
        gilt.lathe([[0.2, -0.015], [0.2, 0.015], [0.26, 0.015], [0.26, -0.015]], { axis: t ? "x" : "z", closed: true, segments: 24, at: at(0.87, 0.5) });
        gilt.box(t ? 0.03 : 0.16, 0.16, t ? 0.16 : 0.03, { at: at(0.87, 0.5), rot: t ? [Math.PI / 4, 0, 0] : [0, 0, Math.PI / 4], bevel: 0.006 });
      }
    }
    const soil = w.add(new Mesh3D(once("soil", () => Geometry3D.sphere(1, 18, 8)), once("soilMat", () => new Material3D({ map: moss().map, color: 0x9a9a80, roughness: 1 })))).setPosition(x, 0.86, z).setScale(0.86, 0.2, 0.86);
    soil.castShadow = false;
    const plan = once(`tree${i}`, () => tree(5 + i * 3, 3.0 + (i % 2) * 0.25, 1.62, 7));
    const trunk = w.add(new Mesh3D(plan.wood, wood)).setPosition(x, 1.0, z);
    trunk.staticShadow = true;
    const crowns: Mesh3D[] = [];
    plan.crowns.forEach(({ at, r }, j) => {
      const put = (m: Mesh3D, k: number, dy = 0) => {
        m.setPosition(x + at[0], 1.0 + at[1] + dy, z + at[2]).setScale(k * 1.12, k, k * 1.12);
        m.rotation.y = j * 1.7 + i;
        m.castShadow = false;
        crowns.push(m);
        return m;
      };
      const flowers = put(w.add(new Mesh3D(shapes.bloom(j % 3, rich), petalMat)), r);
      awake.grow(flowers, x, z, 0, core);
      if (j % 2 === 0) awake.grow(put(w.add(new Mesh3D(shapes.crown(j % 3, rich ? 1 : 2), leafMat)), r * 0.84, -0.14), x, z, 0, core);
      // What is left of the leaves while the garden sleeps.
      const dry = put(w.add(new Mesh3D(shapes.crown(j % 3, 1), dryMat)), r * 0.74);
      const { x: sx, y: sy, z: sz } = dry.scale;
      awake.add(core, 1, (g) => {
        dry.visible = g < 0.6;
        const k = 1 - smooth(0.1, 0.6, g);
        dry.setScale(Math.max(0.001, sx * k), Math.max(0.001, sy * k), Math.max(0.001, sz * k));
      });
      const shade = w.add(new Mesh3D(once(`shade${j % 3}`, () => shadowLeaves(rich ? 190 : 110, 1, 0.76, SUN, 9 + (j % 3))), stone));
      const far = 24 / Math.hypot(...SUN);
      shade.setPosition(x + at[0] + SUN[0] * far, 1.0 + at[1] + SUN[1] * far, z + at[2] + SUN[2] * far).setScale(r * 0.8, r * 0.72, r * 0.8);
      shade.staticShadow = true;
      shade.receiveShadow = false;
      const s0 = r * 1.06;
      awake.add(core, 1, (g) => shade.setScale(lerp(0.62, s0, smooth(0.1, 1, g))));
      casters.push(shade);
    });
    canopies.push({ x, z, crowns, fade: 1 });
    // Flowers spill over the coping.
    for (let j = 0; j < 9; j++) {
      const a = (j / 9) * TAU + i, d = 0.62 + 0.1 * (j % 2);
      const f = w.add(new Mesh3D(shapes.flowers(), blooms)).setPosition(x + Math.cos(a) * d, 1.0, z + Math.sin(a) * d).setScale(0.86);
      f.tint = [0xffd36e, 0xffffff, 0xff9a8c][j % 3];
      f.rotation.y = a * 5;
      f.castShadow = false;
      awake.grow(f, x, z, 0, core);
      const s = w.add(new Mesh3D(shapes.stems(), stems)).setPosition(f.x, 1.0, f.z);
      s.castShadow = false;
      colour(s, core, 1);
    }
  });

  // ---- planted beds, tufts in the joints, cushions of moss and wisteria
  function colour(mesh: Mesh3D, core: number, distance: number, from = 0xb8a77c, to = 0xffffff) {
    const { x: sx, y: sy, z: sz } = mesh.scale;
    awake.add(core, distance, (g) => {
      mesh.tint = mixHex(from, to, g);
      const k = lerp(0.62, 1, g);
      mesh.setScale(sx * lerp(0.85, 1, g), sy * k, sz * lerp(0.85, 1, g));
    });
  }
  const tuft = once("tuft" + rich, () => grassGeometry(rich ? 46 : 22, 91)),
    blade = new Material3D({ grass: true, wind: 0.16, doubleSided: true, color: 0x9fb154, roughness: 0.8 }),
    green = foliage("leaf", 0.012),
    violet = foliage("wisteria", 0.05);
  for (let k = 0; k < 4; k++)
    for (let j = 0; j < 19; j++) {
      const [x, z] = side(k, -11.1 + j * 1.235 + rand() * 0.4, 11.42 + rand() * 0.12), near = nearestCore(x, z);
      if (Math.abs(x) < 4.2 && z < -10) continue;
      const g = w.add(new Mesh3D(tuft, blade)).setPosition(x, 0, z).setScale(0.34 + rand() * 0.2, 0.42 + rand() * 0.25, 0.34 + rand() * 0.2);
      g.rotation.y = rand() * TAU;
      g.castShadow = false;
      colour(g, near.core, near.distance, 0xc9a86a, 0xe9ffb0);
      const f = w.add(new Mesh3D(shapes.flowers(), blooms)).setPosition(x + rand() * 0.3, 0, z).setScale(0.8 + rand() * 0.5);
      f.tint = [0xffffff, 0xffc24d, 0xc7a8ff, 0xff8f7d, 0xfff0c4][Math.floor(rand() * 5)];
      f.rotation.y = rand() * TAU;
      f.castShadow = false;
      awake.grow(f, x, z);
      const s = w.add(new Mesh3D(shapes.stems(), stems)).setPosition(f.x, 0, z).setScale(1.1);
      s.castShadow = false;
      colour(s, near.core, near.distance);
      if (j % 3 === 0) {
        const c = w.add(new Mesh3D(shapes.cushion(j % 2), green)).setPosition(x, 0, z).setScale(0.24 + rand() * 0.14);
        c.castShadow = false;
        colour(c, near.core, near.distance, 0xa39c78, 0xffffff);
      }
    }
  // Weeds in the joints, away from the pools and paths of play they stay ankle high.
  for (let j = 0; j < 46; j++) {
    const x = rand() * 22 - 11, z = rand() * 22 - 11;
    if (Math.hypot(x, z) < 4 || CORES.some(([a, b]) => Math.hypot(x - a, z - b) < 1.5) || OBSTACLES.some((o) => Math.max(Math.abs(x - o.x), Math.abs(z - o.z)) < 1.05)) continue;
    const near = nearestCore(x, z),
      g = w.add(new Mesh3D(tuft, blade)).setPosition(x, -0.03, z).setScale(0.13 + rand() * 0.12, 0.16 + rand() * 0.14, 0.13 + rand() * 0.12);
    g.castShadow = false;
    colour(g, near.core, near.distance, 0xc9a86a, 0xdcf5a0);
    if (j % 3 === 0) {
      const f = w.add(new Mesh3D(shapes.flowers(), blooms)).setPosition(x, -0.08, z).setScale(0.55);
      f.tint = [0xfff3d0, 0xffd36e, 0xd9c2ff][j % 3 ? 1 : Math.floor(rand() * 3)];
      f.castShadow = false;
      awake.grow(f, x, z);
    }
  }
  // Last year's leaves lie in drifts under the trees and along the walls.
  const litter = new Clay(4);
  for (let j = 0; j < 190; j++) {
    const o = OBSTACLES[j % 4], wall = j % 3 === 0, a = rand() * TAU, d = 1.3 + rand() ** 2 * 2.4, u = rand() * 22 - 11, v = 11.1 - rand() ** 2 * 1.6;
    const [x, z] = wall ? side(j % 4, u, v) : [o.x + Math.cos(a) * d, o.z + Math.sin(a) * d], r = Math.hypot(x, z), s = 0.05 + rand() * 0.05, b = rand() * TAU;
    if (Math.max(Math.abs(x), Math.abs(z)) > 11.4 || r < 3.9 || CORES.some(([p, q]) => Math.hypot(x - p, z - q) < 1.45)) continue;
    const c = Math.cos(b) * s, q = Math.sin(b) * s, y = 0.03 + rand() * 0.02, tone = (Math.floor(rand() * 4) + 0.5) / 4;
    litter.face([[x - c, y, z - q], [x - q * 0.55, y + 0.02, z + c * 0.55], [x + c, y, z + q], [x + q * 0.55, y + 0.012, z - c * 0.55]], [q * 2, 1, -c * 2], [[tone, 0.5], [tone, 0.5], [tone, 0.5], [tone, 0.5]]);
  }
  still(litter.build(), new Material3D({ map: palette("litter", [0x9a5a2e, 0xc98a3c, 0x7c4a34, 0xb8743a]), roughness: 0.9 }), false);
  // Moss and leaves collect at the feet of the planters, the gate and the wall.
  for (const o of OBSTACLES)
    for (let j = 0; j < 7; j++) {
      const s = Math.floor(rand() * 4), u = rand() * 2 - 1, x = o.x + (s < 2 ? (s ? 1.04 : -1.04) : u), z = o.z + (s < 2 ? u : s === 2 ? 1.04 : -1.04), near = nearestCore(x, z);
      const c = w.add(new Mesh3D(shapes.cushion(j % 2), green)).setPosition(x, 0, z).setScale(0.13 + rand() * 0.13);
      c.castShadow = false;
      colour(c, near.core, near.distance, 0xa39c78, 0xffffff);
    }
  for (let k = 0; k < 2; k++)
    for (let j = 0; j < (rich ? 44 : 26); j++) {
      const u = rand() * 25.4 - 12.9;
      if (!k && Math.abs(u) < 4.4) continue;
      const d = -12.82 - rand() * 0.2, x = k ? d : u, z = k ? u : d;
      const leaf = w.add(new Mesh3D(shapes.crown(j % 3, rich ? 1 : 2), green)).setPosition(x, 4.95 + rand() * 0.25, z).setScale(0.36 + rand() * 0.3, 0.28 + rand() * 0.16, 0.34);
      leaf.castShadow = false;
      const near = nearestCore(x, z);
      colour(leaf, near.core, near.distance, 0x9a8f6a, 0xffffff);
      if (j % 4 === 3) continue;
      const v = w.add(new Mesh3D(shapes.raceme(), violet)).setPosition(x, 4.85, z).setScale(0.8 + rand() * 0.5, 1 + rand() * 0.9, 0.9);
      v.rotation.y = k ? Math.PI / 2 : 0;
      v.castShadow = false;
      awake.grow(v, x, z, 0.0, k ? near.core : 4);
    }
  // Vines climb some of the columns.
  for (const [x, z, seed] of [[-13.35, 4.3, 3], [-13.35, -4.3, 5], [-8.6, -13.35, 8], [8.6, -13.35, 2], [-3.4, -10.8, 6], [3.4, -10.8, 9]] as const) {
    const r = sequence(seed * 97), path: V3[] = [], big = z === -10.8 ? 0.62 : 0.42;
    for (let q = 0; q <= 12; q++) {
      const a = seed + q * 0.52, y = q * 0.36;
      path.push([x + Math.cos(a) * big, y, z + Math.sin(a) * big]);
    }
    still(tube(path, path.map((_, q) => 0.035 * (1 - q / 15)), 5), wood, false);
    for (let q = 1; q < 12; q++) {
      const c = w.add(new Mesh3D(shapes.cushion(q % 2), green)).setPosition(path[q][0], path[q][1], path[q][2]).setScale(0.12 + r() * 0.14);
      c.rotation.set(r() * 3, r() * 3, r() * 3);
      c.castShadow = false;
      const near = nearestCore(x, z);
      colour(c, near.core, near.distance + q * 0.3, 0x9a8f6a, 0xffffff);
    }
  }
  still(masonry.buildOne()!, stone);
  const face = limestone();
  still(carved.buildOne()!, new Material3D({ map: face.map, normalMap: face.normalMap, roughness: 0.84, wettable: 1 }));
  still(gilt.buildOne()!, brass, false);
  still(lamps.build(), new Material3D({ map: palette("lamp", [0x4a3a2c, 0xd79a45, 0xffffff]), roughness: 0.5, metallic: 0.4 }), false);

  const beacon = { glow: 0 };
  return {
    awake, canopies, casters, beacon,
    ground(x, z) {
      const r = Math.hypot(x, z);
      return r < 1.5 ? 0.14 : r < MOAT.inner ? 0.09 : 0;
    },
    orbit(i, t, out) {
      const a = t * 0.7 + (i / CORES.length) * TAU;
      out.set(Math.sin(a) * 1.5, 3.7 + 0.22 * Math.sin(a * 2 + t), Math.cos(a) * 1.5);
    },
    update(t, _dt, life) {
      awake.update(life);
      const total = life.reduce((s, v) => s + v, 0) / life.length,
        home = beacon.glow;
      const breathe = 0.5 + 0.5 * Math.sin(t * 1.7);
      heart.y = 3.72 + 0.07 * Math.sin(t * 1.3);
      crystal.rotation.y = t * (0.25 + total * 0.5);
      crystalMaterial.emissiveIntensity = 0.16 + total * 0.5 + home * 0.22 + 0.08 * breathe * total;
      rings[0].rotation.set(t * 0.31 + 0.6, t * 0.5, 0);
      rings[1].rotation.set(-t * 0.23 + 1.9, t * 0.2, 0.5);
      heartLight.intensity = 1.2 + total * 5 + home * 9;
      heartLight.range = 7 + total * 3 + home * 5;
      for (const lamp of lanterns) {
        const f = lamp.g * (0.94 + 0.06 * Math.sin(t * 9 + lamp.mesh.x * 3 + lamp.mesh.z));
        lamp.mesh.tint = mixHex(0x5a5048, 0xffffff, lamp.g);
        lamp.mesh.glow = f * 1.5;
        if (lamp.light) lamp.light.intensity = f * 3.6;
      }
      // Water: the sundial fills with every core, a channel fills from its own spring.
      const drift = (m: Mesh3D, u: number, v: number) => {
        m.uvRect[0] = u - Math.floor(u);
        m.uvRect[1] = v - Math.floor(v);
      };
      moat.visible = moatLight.visible = total > 0.01;
      moat.y = 0.02 + 0.034 * smooth(0, 0.3, total);
      moat.opacity = smooth(0, 0.35, total);
      moatLight.y = moat.y + 0.014;
      moatLight.opacity = 0.08 + total * 0.17;
      drift(moat, t * 0.02, t * 0.013);
      drift(moatLight, t * 0.03, t * 0.021);
      for (const c of channels) {
        const g = life[c.i], fill = smooth(0.08, 0.6, g), on = g > 0.02;
        c.pool.visible = c.shimmer.visible = c.jet.visible = on;
        c.stream.visible = c.glint.visible = fill > 0.01;
        if (!on) continue;
        c.pool.opacity = smooth(0, 0.3, g);
        c.shimmer.opacity = 0.24 * g;
        const flash = 1 + 2.2 * Math.max(0, 1 - Math.abs(g - 0.55) * 2.4);
        c.stream.setScale(1, 1, Math.max(0.001, c.length * fill + 0.06));
        c.glint.setScale(1, 1, Math.max(0.001, c.length * fill + 0.06));
        c.glint.opacity = Math.min(1, 0.42 * g * flash);
        drift(c.stream, 0, -t * 0.5);
        drift(c.glint, t * 0.03, -t * 0.62);
        drift(c.pool, t * 0.05 + c.i * 0.3, 0);
        drift(c.shimmer, t * 0.06, t * 0.05 + c.i * 0.17);
        const h = overshoot(smooth(0.1, 0.8, g)) * (0.94 + 0.06 * Math.sin(t * 11 + c.i));
        c.jet.setScale(0.9 + 0.1 * h, Math.max(0.001, h), 0.9 + 0.1 * h);
        drift(c.jet, 0, t * 0.9);
      }
    },
  };
}
const blooms = petalMaterial(),
  stems = foliage("leaf", 0.05);

/** A cut stone: two pyramids on a prism with flat facets. */
export function gem(sides: number, radius: number, up: number, down: number, waist = 0.16): Geometry3D {
  const c = new Clay();
  for (let i = 0; i < sides; i++) {
    const a = (i / sides) * TAU, b = ((i + 1) / sides) * TAU, m = (a + b) / 2;
    const at = (t: number, r: number, y: number): V3 => [Math.sin(t) * r, y, Math.cos(t) * r];
    const flat = (pts: V3[], ny: number) => c.face(pts, [Math.sin(m) * Math.sqrt(1 - ny * ny), ny, Math.cos(m) * Math.sqrt(1 - ny * ny)], pts.map(() => [0.5, 0.5] as const));
    flat([at(a, radius, waist), at(b, radius, waist), at(m, 0.02, up)], radius / Math.hypot(radius, up - waist));
    flat([at(a, radius, waist), at(b, radius, waist), at(b, radius * 0.94, -waist), at(a, radius * 0.94, -waist)], -0.12);
    flat([at(a, radius * 0.94, -waist), at(b, radius * 0.94, -waist), at(m, 0.02, -down)], -radius / Math.hypot(radius, down - waist));
  }
  return c.build();
}
/** A bell of water: up the middle, over and down into the pool. */
function jetGeometry(): Geometry3D {
  const p: number[] = [], idx: number[] = [], uv: number[] = [], sides = 20;
  const rows = [[0.045, 0], [0.05, 0.5], [0.06, 0.95], [0.12, 1.08], [0.21, 1.03], [0.31, 0.8], [0.39, 0.46], [0.44, 0]];
  rows.forEach(([r, y], j) => {
    for (let i = 0; i <= sides; i++) {
      const a = (i / sides) * TAU, k = r * (1 + (j > 3 ? 0.1 * Math.sin(a * 6) : 0));
      p.push(Math.sin(a) * k, y, Math.cos(a) * k);
      uv.push(0.12 + 0.76 * Math.abs(((i / sides) * 4) % 2 - 1), -j * 0.16);
      const v = p.length / 3 - 1;
      if (i && j) idx.push(v - sides - 2, v - sides - 1, v, v - sides - 2, v, v - 1);
    }
  });
  return new Geometry3D(p, computeNormals(p, idx), idx, uv);
}
/** One glazed roof tile: half a barrel that slopes to the eave. */
function tileGeometry(): Geometry3D {
  const p: number[] = [], idx: number[] = [], n = 7;
  for (let j = 0; j < 3; j++)
    for (let i = 0; i <= n; i++) {
      const a = (i / n) * Math.PI, z = -0.32 + j * 0.34, y = 0.17 - j * 0.115 - (j === 2 ? 0.02 : 0);
      p.push(-Math.cos(a) * 0.132, y + Math.sin(a) * 0.085, z);
      const v = p.length / 3 - 1;
      if (i && j) idx.push(v - n - 2, v - 1, v, v - n - 2, v, v - n - 1);
    }
  // The rounded end that faces out.
  const front = p.length / 3;
  p.push(0, -0.06, 0.36);
  for (let i = 0; i <= n; i++) p.push(p[(2 * (n + 1) + i) * 3], p[(2 * (n + 1) + i) * 3 + 1], p[(2 * (n + 1) + i) * 3 + 2]);
  for (let i = 0; i < n; i++) idx.push(front, front + 2 + i, front + 1 + i);
  return new Geometry3D(p, computeNormals(p, idx), idx);
}

import { Geometry3D as G, Material3D, Texture3D, Mesh3D, Vec3, type Scene3D } from "@blackiron-studio/engine/three";
import { Batch, dice, tau } from "./craft.ts";
import { Masonry } from "./gothic.ts";
import { copse, masonrySpan } from "./wildwood.ts";
import { bridges, clamp, river, thickets, woods, onBridge } from "./realm.ts";

function road(x: number, z: number) {
  const u = Math.abs(x);
  const a = Math.abs(z + 5 - 2.69 * Math.exp(-((u - 9) ** 2) / 11) - 1.51 * Math.sin(u * 0.63) * Math.min(u / 13, 1));
  const b = Math.abs(z - 4 + 0.46 * Math.sin(u * 0.59));
  const c = Math.abs(u - 10.14 + 0.52 * Math.sin(z * 1.22));
  const d = Math.abs(u - 6.57 - 1.11 * Math.sin(z * 0.78));
  return Math.min(Math.max(a, u - 16), Math.max(b, u - 16), Math.max(c, Math.abs(z) - 3), Math.max(d, Math.abs(z) - 4));
}
function ground() {
  const W = 1152,
    H = 768;
  const col = new Uint8ClampedArray(W * H * 4);
  const rand = dice(722);
  const lattice = Float32Array.from({ length: 65536 }, () => rand() - 0.5);
  function noise(x: number, y: number) {
    const i = Math.floor(x),
      j = Math.floor(y),
      u = x - i,
      v = y - j;
    const k = (i + j * 256) & 65535;
    return (
      (lattice[k] * (1 - u) + lattice[(k + 1) & 65535] * u) * (1 - v) +
      (lattice[(k + 256) & 65535] * (1 - u) + lattice[(k + 257) & 65535] * u) * v
    );
  }
  for (let j = 0; j < H; j++) {
    const z = (j / H - 0.5) * 36,
      bank = river(z);
    for (let i = 0; i < W; i++) {
      const x = (i / W - 0.5) * 54,
        k = (i + j * W) * 4;
      const grain = (rand() - 0.5) * 16 + noise(i * 0.31, j * 0.31) * 18;
      const patch =
        noise(i * 0.012, j * 0.012) * 52 + noise(i * 0.039, j * 0.039) * 27 + noise(i * 0.107, j * 0.107) * 13;
      const t = patch + grain;
      const p = clamp((1.159 - road(x, z) + patch * 0.014 + grain * 0.027) * 1.69, 0, 1);
      const bankShade = Math.abs(x - bank);
      const edge = clamp((2.26 - bankShade + patch * 0.007) * 2.1, 0, 1);
      const f = clamp(p + edge, 0, 1);
      const shadow = clamp((Math.abs(z) - 6) * 0.115, 0, 0.36) + clamp((Math.abs(x) - 17) * 0.085, 0, 0.29);
      const rust = Math.max(0, noise(i * 0.016, j * 0.016) - 0.046) * 0.95;
      col[k] = (85 + t * 0.94 + f * (49 - t * 0.24) + rust * 68 - edge * 29) * (1 - shadow);
      col[k + 1] = (82 + t * 0.89 + f * (41 - t * 0.26) - rust * 57 - edge * 22) * (1 - shadow);
      col[k + 2] = (79 + t * 0.71 + f * 34 - rust * 39 - edge * 11) * (1 - shadow * 0.7);
      col[k + 3] = 255;
    }
  }
  return new Mesh3D(G.plane(54, 36), new Material3D({ map: new Texture3D(W, H, col), roughness: 0.98 }));
}
export const deck = (x: number, z: number) =>
  onBridge(z) && Math.abs(x) < 3.15 ? 0.19 + 0.192 * Math.max(0, 1 - (x / 3.15) ** 2) : 0;
export function woodland(scene: Scene3D) {
  const w = scene.world3D,
    rand = dice(8123);
  w.add(ground()).castShadow = false;
  const bank = new Masonry();
  // A ribbon with shallow edges follows the navigable channel.
  const points: number[] = [],
    ns: number[] = [],
    uv: number[] = [],
    idx: number[] = [];
  for (let j = 0; j <= 216; j++) {
    const z = j / 6 - 18;
    for (let k = 0; k <= 8; k++) {
      const x = river(z) + (k - 4) * (0.425 + 0.019 * Math.cos(z * 2.7));
      points.push(x, 0.039, z);
      ns.push(0, 1, 0);
      uv.push(k / 8, j / 108);
      const i = j * 9 + k;
      if (j && k) idx.push(i - 10, i - 1, i, i - 10, i, i - 9);
    }
    for (const dir of [-1, 1]) {
      const x = river(z) + dir * (1.71 + rand() * 0.22);
      if (onBridge(z)) continue;
      const r = 0.092 + rand() ** 3 * 0.315;
      bank.crag([0x393844, 0x55525d, 0x736570, 0x44424a][j % 4], x, 0.076, z, r, 0.12 + rand() * 0.216, r * 0.8, j);
      if (rand() < 0.38)
        for (let k = 0; k < 4; k++) {
          const a = (k * tau) / 4 + 0.72 * j;
          bank.face(
            k % 2 ? 0x6a483d : 0x846154,
            new Vec3(x + 0.14, 0.01, z),
            new Vec3(x + 0.04, 0.01, z + 0.164),
            new Vec3(x + 0.27 * Math.sin(a), 0.34 + rand() * 0.325, z + 0.28 * Math.cos(a)),
          );
        }
    }
  }
  const pixels = new Uint8ClampedArray(128 * 512 * 4);
  for (let i = 0; i < 128 * 512; i++) {
    const x = (i % 128) / 64 - 1,
      z = i >> 7;
    const phase = (z * tau) / 512;
    const f =
      11 * Math.sin(x * 11 + phase * 6) +
      6 * Math.cos(x * 24 - phase * 9) +
      rand() * 9 +
      12 * Math.sin(phase * 23 + 4 * Math.sin(x * 8)) * Math.sin(phase * 41 + x * 3);
    const k = x * x;
    pixels.set([29 + f * 0.48 + 23 * k, 54 + f + 19 * k, 65 + f + 17 * k, 255], i * 4);
  }
  const water = w.add(
    new Mesh3D(
      new G(points, ns, idx, uv),
      new Material3D({
        map: new Texture3D(128, 512, pixels),
        water: 0.023,
        roughness: 0.39,
        metallic: 0.12,
        doubleSided: true,
      }),
    ),
  );
  water.castShadow = false;
  for (const z of bridges) masonrySpan(bank, z, deck);
  w.add(bank.build()).staticShadow = true;
  const groundCover = new Batch();
  for (let j = 0; j < 3900; j++) {
    const x = rand() * 41 - 20.5,
      z = rand() * 20 - 10;
    if (Math.abs(x - river(z)) < 1.88 || woods(x, z)) continue;
    const a = rand() * tau,
      d = road(x, z);
    if (d < 0.89) {
      const size = 0.048 + rand() * 0.084;
      groundCover.block([0x766761, 0x665c5b, 0x9a8b7b, 0x554b49][j % 4], x, 0.012, z, size * 1.78, 0.033, size, a);
      continue;
    }
    for (let k = 0; k < 4; k++) {
      const u = x + 0.102 * Math.cos(a + k * 2),
        v = z + 0.11 * Math.sin(a + k * 2);
      groundCover.face(
        [0x40393e, 0x5c513f, 0x816755, 0x453e41][k],
        new Vec3(u, 0.004, v),
        new Vec3(u + 0.068, 0.004, v + 0.041),
        new Vec3(u + 0.087 * Math.sin(a), 0.096 + rand() * 0.113, v + 0.051),
      );
    }
    if (j % 6 === 0) {
      const c = [0x89101d, 0xd21c26, 0x8c4c42, 0x661721][(j / 6) % 4];
      for (let k = 0; k < 3; k++) {
        const u = x + Math.sin(k * 2) * 0.13,
          v = z + Math.cos(k * 2) * 0.13;
        groundCover.crag(c, u, 0.114 + 0.034 * k, v, 0.058, 0.046, 0.069, k);
      }
    }
  }
  // Wheat and split-rail fences around each farmstead.
  for (const [x, z] of [
    [-5.31, -6.79],
    [16.21, -6.48],
  ]) {
    groundCover.block(0x453234, x, 0.021, z, 3.55, 0.059, 1.66);
    for (let i = -7; i <= 7; i++)
      for (let j = -3; j <= 3; j++) {
        const a = x + i * 0.218,
          c = z + j * 0.213;
        const h = 0.318 + rand() * 0.146;
        groundCover.round(j % 2 ? 0x805740 : 0x795742, a, h / 2, c, 0.085, h, 0.661, 5);
        groundCover.crag(j % 2 ? 0xa1714c : 0xab825b, a, h, c, 0.102, 0.136, 0.099);
      }
    for (const d of [-1, 1])
      for (let j = -2; j <= 2; j++) {
        groundCover.block(0x392c2a, x + j * 0.9, 0.266, z + d * 0.85, 0.106, 0.596, 0.116);
        if (j < 2)
          for (const y of [0.21, 0.413])
            groundCover.block(0x594138, x + j * 0.9 + 0.45, y, z + d * 0.85, 0.927, 0.082, 0.078);
      }
  }
  w.add(groundCover.build()).staticShadow = true;
  const forest = (x: number, z: number, r: number, dense = false) => {
    w.add(copse(x, z, r, dense)).staticShadow = true;
  };
  for (const [x, z, r] of thickets) forest(x, z, r);
  for (const d of [-1, 1]) {
    for (let x = -22; x < 23; x += 4.13) if (Math.abs(x) > 1.85) forest(x, 13.63 * d, 2.64, true);
    for (let z = -9; z < 11; z += 4.33) forest(22.71 * d, z, 2.325, true);
  }
  const flecks: Mesh3D[] = [],
    g = G.sphere(1, 6, 3),
    shine = new Material3D({ unlit: true, color: 0x8597ae });
  for (let i = 0; i < 88; i++) {
    const p = w.add(new Mesh3D(g, shine));
    p.castShadow = false;
    flecks.push(p);
  }
  return (time: number) => {
    scene.environment.windTime = time;
    water.uvRect[1] = -time * 0.04;
    flecks.forEach((p, i) => {
      const z = ((i * 0.333 + time * 0.87) % 28) - 14;
      p.setPosition(river(z) + 1.55 * Math.cos(i * 13.4), 0.088, z);
      const f = Math.max(0.001, Math.sin(i + time * 2.5) ** 6);
      p.setScale(0.078 * f, 0.008, 0.035 * f);
    });
  };
}

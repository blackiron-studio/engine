import { Geometry3D as G, Material3D, Texture3D, Mesh3D, Vec3, type Scene3D } from "@blackiron-studio/engine/three";
import { Batch, brass, dice, ivory, oak, sand, tau, timber, tree } from "./craft.ts";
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
      col[k] = (94 + 1.23 * t + f * (97 - t * 0.47) - edge * 35) * (1 - shadow);
      col[k + 1] = (144 + t + f * (2 - t * 0.4) - edge * 39) * (1 - shadow);
      col[k + 2] = (54 + 0.52 * t + f * 32 - edge * 18) * (1 - shadow * 0.38);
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
  const bank = new Batch();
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
      bank.crag([0x4b6560, 0x829377, 0x9ca188, 0x676f68][j % 4], x, 0.076, z, r, 0.12 + rand() * 0.216, r * 0.8, j);
      if (rand() < 0.38)
        for (let k = 0; k < 4; k++) {
          const a = (k * tau) / 4 + 0.72 * j;
          bank.face(
            k % 2 ? 0x608139 : 0x9bad36,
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
    pixels.set([15 + f * 0.42 + 43 * k, 104 + f + 82 * k, 138 + f + 29 * k, 255], i * 4);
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
  for (const z of bridges) {
    for (let j = -13; j <= 13; j++) {
      const x = j * 0.229;
      bank.block(
        [0x9d542b, 0xb97136, 0xd18c45][Math.floor(rand() * 3)],
        x,
        deck(x, z) - 0.079,
        z,
        0.22,
        0.151,
        2.38 + rand() * 0.11,
        0,
        0,
        -0.041 * x,
      );
      for (let k = 0; k < 4; k++) {
        const s = 0.26 + rand() * 0.53;
        bank.block(
          k % 2 ? 0xa86637 : 0xdf9c53,
          x - 0.088 + k * 0.052,
          deck(x, z) + 0.001,
          z + (rand() - 0.5) * 1.44,
          0.011,
          0.012,
          s,
        );
      }
      for (const d of [-1, 1]) bank.round(0x46322a, x, deck(x, z) + 0.007, z + d * 0.886, 0.038, 0.025, 1, 6);
    }
    for (const d of [-1, 1])
      for (let i = -2; i <= 2; i++) {
        const x = i * 1.406,
          h = deck(x, z),
          v = z + d * 1.124;
        bank.block(timber, x, h * 0.5 + 0.231, v, 0.236, h + 0.67, 0.254);
        bank.block(0x4a4250, x, h + 0.414, v, 0.255, 0.135, 0.277);
        bank.block(sand, x, h + 0.58, v, 0.25, 0.085, 0.29);
        if (i < 2) {
          for (const y of [0.158, 0.298]) {
            const a = new Vec3(x, h + y, v),
              c = new Vec3(x + 1.406, deck(x + 1.406, z) + 0.59 - y, v);
            bank.beam(timber, a, c, 0.043, 5);
          }
          for (const y of [0.23, 0.493])
            bank.beam(oak, new Vec3(x, h + y, v), new Vec3(x + 1.406, deck(x + 1.406, z) + y, v), 0.064);
        }
        if (Math.abs(i) === 2) {
          bank.round(0x413334, x, h + 0.666, v, 0.163, 0.157, 1, 6);
          bank.round(0xffcb55, x, h + 0.85, v, 0.145, 0.266, 0.795, 6);
          bank.round(0x514345, x, h + 1.044, v, 0.221, 0.219, 0.06, 6);
        }
      }
  }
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
      groundCover.block([0xb99065, 0xa67c4e, 0xd5a968, 0xc19057][j % 4], x, 0.012, z, size * 1.78, 0.033, size, a);
      continue;
    }
    for (let k = 0; k < 4; k++) {
      const u = x + 0.102 * Math.cos(a + k * 2),
        v = z + 0.11 * Math.sin(a + k * 2);
      groundCover.face(
        [0x4b842a, 0x749d2b, 0x93af35, 0x508531][k],
        new Vec3(u, 0.004, v),
        new Vec3(u + 0.068, 0.004, v + 0.041),
        new Vec3(u + 0.087 * Math.sin(a), 0.096 + rand() * 0.113, v + 0.051),
      );
    }
    if (j % 6 === 0) {
      const c = [0xffda49, 0xfffcce, 0x9c7bea, 0xff8a30][(j / 6) % 4];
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
    groundCover.block(0x905227, x, 0.021, z, 3.55, 0.059, 1.66);
    for (let i = -7; i <= 7; i++)
      for (let j = -3; j <= 3; j++) {
        const a = x + i * 0.218,
          c = z + j * 0.213;
        const h = 0.318 + rand() * 0.146;
        groundCover.round(j % 2 ? 0xc58524 : 0xd9a438, a, h / 2, c, 0.085, h, 0.661, 5);
        groundCover.crag(j % 2 ? 0xffce52 : 0xffdd66, a, h, c, 0.102, 0.136, 0.099);
      }
    for (const d of [-1, 1])
      for (let j = -2; j <= 2; j++) {
        groundCover.block(timber, x + j * 0.9, 0.266, z + d * 0.85, 0.106, 0.596, 0.116);
        if (j < 2)
          for (const y of [0.21, 0.413])
            groundCover.block(oak, x + j * 0.9 + 0.45, y, z + d * 0.85, 0.927, 0.082, 0.078);
      }
  }
  w.add(groundCover.build()).staticShadow = true;
  const forest = (x: number, z: number, r: number, dense = false) => {
    const b = new Batch();
    const count = Math.floor((dense ? 1.32 : 2.81) * r * r) + 4;
    for (let j = 0; j < count; j++) {
      const a = j * 2.3999,
        rad = r * Math.sqrt(j / count),
        u = rad * Math.sin(a),
        v = rad * Math.cos(a);
      const h = (dense ? 2.28 : r < 1.2 ? 1.17 : 1.665) + rand() * 0.751 + (1 - rad / r) * 0.64;
      tree(b, u, v, h, j % 7 === 1 && !dense ? 3 : j % 2, 0);
      if (j % 3 === 0) b.crag(0x677062, u + 0.32, 0.23, v + 0.173, 0.363, 0.41, 0.42, a);
    }
    for (let j = 0; j < 18; j++) {
      const a = j * 2.4;
      b.crag(j % 2 ? 0x3e712f : 0x527f30, Math.sin(a) * r, 0.107, Math.cos(a) * r, 0.374, 0.304, 0.461, a);
    }
    const canopy = w.add(b.build());
    canopy.setPosition(x, 0, z).staticShadow = true;
    canopy.tint = dense ? 0x889c9b : z > 6 || x < -17 ? 0xa9d0b1 : 0xd9eda9;
  };
  for (const [x, z, r] of thickets) forest(x, z, r);
  for (const d of [-1, 1]) {
    for (let x = -22; x < 23; x += 4.13) if (Math.abs(x) > 1.85) forest(x, 13.63 * d, 2.64, true);
    for (let z = -9; z < 11; z += 4.33) forest(22.71 * d, z, 2.325, true);
  }
  const flecks: Mesh3D[] = [],
    g = G.sphere(1, 6, 3),
    shine = new Material3D({ unlit: true, color: 0xbbfffb });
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
      p.setScale(0.117 * f, 0.008, 0.035 * f);
    });
  };
}

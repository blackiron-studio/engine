import {
  EffectAtlas3D,
  Geometry3D as G,
  Material3D,
  Mesh3D,

  type Scene3D,
  type Texture3D,
} from "@blackiron-studio/engine/three";
import { Batch, dice, tau } from "./craft.ts";
import { Masonry, v } from "./gothic.ts";
import { ground, road, waterway } from "./terrain.ts";
import { hamlet } from "./hamlet.ts";
import { copse, masonrySpan } from "./wildwood.ts";
import { bridges, river, thickets, woods, onBridge } from "./realm.ts";

export const deck = (x: number, z: number) =>
  onBridge(z) && Math.abs(x) < 3.15 ? 0.19 + 0.192 * Math.max(0, 1 - (x / 3.15) ** 2) : 0;

// Broken strata at the northern edge. Tall fractured columns catch the moon on top.
function cliffs() {
  const b = new Masonry(),
    rand = dice(2207);
  const tones = [0x30323e, 0x3a3d4a, 0x454957, 0x2a2b36];
  for (let i = 0; i < 74; i++) {
    const x = -29 + i * 0.8 + rand() * 0.4;
    if (Math.abs(x - river(-16)) < 2.2) continue;
    for (let row = 0; row < 2; row++) {
      const z = -15.6 - row * 1.5 - rand() * 0.8,
        h = 1.5 + row * 1.5 + 1.1 * Math.sin(x * 0.41 + 1) + rand() * 1.3,
        s = 0.95 + rand() * 0.6;
      const y0 = -0.3;
      let bottom = y0,
        turn = rand() * 1.4;
      for (let k = 0; k < 3; k++) {
        const t = h * [0.5, 0.32, 0.22][k],
          size = s * [1, 0.86, 0.66][k];
        b.round(tones[(i + k + row) % 4], x + (rand() - 0.5) * 0.2, bottom + t / 2, z, size, t, 0.88, 6, turn);
        b.round(0x5e6577, x, bottom + t, z, size * 0.87, 0.07, 0.8, 6, turn);
        bottom += t * 0.94;
        turn += 0.5;
      }
    }
  }
  // The drowned abbey above the falls. Two candles still burn in its nave.
  for (const [x, h, broken] of [
    [-3.9, 5.2, 0],
    [3.1, 4.1, 1],
  ]) {
    const z = -15.7;
    b.block(0x3a3b47, x, h / 2, z, 1.5, h, 1.3);
    for (let k = 0; k < 6; k++) b.block(0x545766, x + (k % 2 ? 0.7 : -0.7), h * (0.1 + k * 0.15), z + 0.62, 0.26, h * 0.12, 0.28);
    b.lancet(x, h * 0.52, z + 0.67, 0.62, h * 0.34, 0, 0xffc270);
    if (!broken) {
      b.round(0x24242f, x, h + 0.75, z, 0.95, 1.6, 0.03, 6, 0.5);
      b.finial(x, h + 1.4, z, 0.08, 0.7);
    } else for (let k = 0; k < 5; k++) b.block(0x474a58, x - 0.6 + k * 0.3, h + 0.16 * (k % 3), z, 0.27, 0.5, 1.1);
  }
  return b.build();
}

/** Sheets of vapour that lie flat over the river and under the tree line. */
class Mist {
  private banks: { m: Mesh3D; x: number; z: number; phase: number; far: number; k: number }[] = [];
  private sheet = G.plane(1, 1);
  constructor(scene: Scene3D) {
    const atlas = EffectAtlas3D.standard(),
      rand = dice(660);
    const add = (x: number, y: number, z: number, w: number, d: number, k: number, far: number) => {
      const m = scene.world3D.add(new Mesh3D(this.sheet, atlas.material));
      atlas.apply(m, "smoke", this.banks.length % 3);
      m.castShadow = m.receiveShadow = false;
      m.tint = 0x8fa6cc;
      m.setPosition(x, y, z).setScale(w, 1, d);
      m.rotation.y = rand() * 0.6 - 0.3;
      this.banks.push({ m, x, z, phase: rand() * tau, far, k });
    };
    // Below the parapets, so the crossings stay clear.
    for (let z = -13; z <= 13; z += 2.3) {
      if (bridges.some((b) => Math.abs(z - b) < 1.7)) continue;
      add(river(z) + (rand() - 0.5) * 1.1, 0.15 + rand() * 0.06, z, 4.6, 2.9, 0.15, 0.5);
    }
    for (let x = -26; x <= 26; x += 4.2) {
      add(x, 0.55 + rand() * 0.5, -11.9 - rand() * 0.6, 8.5, 3.6, 0.24, 1.6);
      add(x + 2, 1.6 + rand() * 0.5, -14.2, 9.5, 4.2, 0.34, 1.6);
    }
    for (const d of [-1, 1])
      for (let z = -9; z <= 11; z += 4.4) add(21.6 * d, 0.5, z, 5, 6, 0.17, 1);
  }
  update(t: number) {
    for (const b of this.banks) {
      b.m.x = b.x + Math.sin(t * 0.11 + b.phase) * b.far;
      b.m.z = b.z + Math.cos(t * 0.13 + b.phase * 2) * b.far * 0.25;
      b.m.opacity = b.k * (0.78 + 0.22 * Math.sin(t * 0.35 + b.phase * 3));
    }
  }
}

export function woodland(scene: Scene3D) {
  const w = scene.world3D,
    rand = dice(8123);
  const floor = w.add(ground());
  // Bare rock beyond the painted land, for views that reach past it.
  const beyond = w.add(new Mesh3D(G.plane(150, 110), new Material3D({ color: 0x23262f, roughness: 1 })));
  beyond.setPosition(0, -0.06, 0);
  beyond.castShadow = beyond.receiveShadow = false;
  const flow = waterway(scene);
  const bank = new Masonry();
  for (let j = 0; j <= 216; j++) {
    const z = j / 6 - 18;
    for (const dir of [-1, 1]) {
      const x = river(z) + dir * (1.74 + rand() * 0.24);
      if (onBridge(z)) continue;
      const r = 0.07 + rand() ** 3 * 0.33;
      bank.crag([0x3d404c, 0x5b5e6b, 0x6d6c76, 0x494c59][j % 4], x, 0.06, z, r, 0.08 + r * 0.7, r * 0.85, j);
      // Reeds in loose beds rather than an even fringe.
      if (Math.sin(z * 1.9 + dir) > 0.35)
        for (let k = 0; k < 5; k++) {
          const a = k * 1.9 + 0.72 * j,
            h = 0.3 + rand() * 0.36,
            u = x - dir * 0.12 + Math.sin(a) * 0.13,
            q = z + Math.cos(a) * 0.12;
          bank.leaf(
            k % 2 ? 0x55604f : 0x7b7d66,
            v(0, 1, 0),
            v(u - 0.018, 0.02, q),
            v(u + 0.018, 0.02, q),
            v(u + Math.sin(a) * 0.12, h, q + Math.cos(a) * 0.1),
          );
          if (k === 2) bank.round(0x4a3230, u + Math.sin(a) * 0.1, h * 0.9, q + Math.cos(a) * 0.08, 0.022, 0.12, 1, 5);
        }
    }
  }
  for (const z of bridges) masonrySpan(bank, z, deck);
  w.add(bank.build()).staticShadow = true;
  const cover = new Masonry(),
    grass = new Batch();
  for (let j = 0; j < 5200; j++) {
    const x = rand() * 43 - 21.5,
      z = rand() * 22 - 11;
    if (Math.abs(x - river(z)) < 1.95 || woods(x, z)) continue;
    const a = rand() * tau,
      d = road(x, z);
    if (d < 1.05) {
      // Kicked aside from the ruts, stones gather along the verge.
      if (d > 0.72 && j % 3 === 0) {
        const r = 0.03 + rand() ** 2 * 0.075;
        cover.crag([0x666670, 0x7a7780, 0x565660][j % 3], x, r * 0.3, z, r, r * 0.7, r * 0.86, a);
      }
      continue;
    }
    // Tufts crowd round stones and tree lines. Open ground stays calm.
    const shelter = thickets.some(([p, q, r]) => Math.hypot(x - p, z - q) < r + 1.1);
    const field = Math.sin(x * 0.9 + 1.3 * Math.sin(z * 0.7)) + Math.sin(z * 1.3 - x * 0.4);
    if (!shelter && field < 0.95) continue;
    const tone = [0x4d5854, 0x5a6660, 0x6a766e, 0x525d56][j % 4];
    for (let k = 0; k < 6; k++) {
      const c = a + k * 1.05,
        u = x + 0.07 * Math.cos(c),
        q = z + 0.07 * Math.sin(c),
        h = 0.1 + rand() * 0.13,
        l = 0.05 + rand() * 0.07;
      grass.leaf(
        tone,
        v(0.1 * Math.cos(c), 1, 0.1 * Math.sin(c)).normalize(),
        v(u - 0.016 * Math.sin(c), 0.004, q + 0.016 * Math.cos(c)),
        v(u + 0.016 * Math.sin(c), 0.004, q - 0.016 * Math.cos(c)),
        v(u + l * Math.cos(c), h, q + l * Math.sin(c)),
      );
    }
    if (shelter && j % 9 === 0)
      for (let k = 0; k < 3; k++)
        cover.crag(
          [0xb4202a, 0x7d1420, 0xd8493c][k],
          x + Math.sin(k * 2 + a) * 0.1,
          0.13 + 0.03 * k,
          z + Math.cos(k * 2 + a) * 0.1,
          0.036,
          0.03,
          0.036,
          k,
        );
  }
  hamlet(cover, rand);
  w.add(cover.build()).staticShadow = true;
  const sward = w.add(grass.build());
  sward.castShadow = false;
  sward.material.wind = 0.05;
  const forest = (x: number, z: number, r: number, dense = false) => {
    const { body, crown } = copse(x, z, r, dense);
    w.add(body).staticShadow = true;
    if (crown) w.add(crown);
  };
  for (const [x, z, r] of thickets) forest(x, z, r);
  for (const d of [-1, 1]) {
    for (let x = -26; x < 27; x += 4.13) if (Math.abs(x - river(13.6 * d)) > 3.2) forest(x, 13.63 * d, 2.64, true);
    for (let z = -9; z < 11; z += 4.33) forest(23.1 * d, z, 2.325, true);
  }
  w.add(cliffs()).staticShadow = true;
  const mist = new Mist(scene);
  const glints: Mesh3D[] = [],
    atlas = EffectAtlas3D.standard(),
    quad = G.plane(1, 1);
  for (let i = 0; i < 54; i++) {
    const p = w.add(new Mesh3D(quad, atlas.material));
    atlas.apply(p, "dot");
    p.castShadow = p.receiveShadow = false;
    p.tint = 0xcfe2ff;
    p.glow = 0.7;
    glints.push(p);
  }
  return {
    map: floor.material.map as Texture3D,
    update(time: number) {
      scene.environment.windTime = time;
      flow(time);
      mist.update(time);
      glints.forEach((p, i) => {
        const z = ((i * 0.533 + time * 0.72) % 28) - 14;
        p.setPosition(river(z) + 1.45 * Math.cos(i * 13.4), 0.095, z);
        p.opacity = Math.max(0, Math.sin(i * 1.7 + time * 2.2)) ** 5 * 0.8;
        p.setScale(0.3, 1, 0.075);
      });
    },
  };
}
export type Land = ReturnType<typeof woodland>;

import { Geometry3D as G, Material3D, Mesh3D, Texture3D } from "@blackiron-studio/engine/three";
import { dice } from "./craft.ts";
import { clamp } from "./realm.ts";
import { lattice } from "./terrain.ts";

/** Azimuth of the moon in the painted sky, measured from north towards the east. */
const moonAt = -0.4,
  moonUp = 0.172;
/** Night sky with a hunter's moon, torn cloud and three ranges of hills. Only the opening shot sees it. */
export function heavens() {
  const W = 1024,
    H = 384,
    px = new Uint8ClampedArray(W * H * 4),
    noise = lattice(1204),
    rand = dice(31);
  const top = [10, 13, 28],
    low = [74, 78, 112],
    glow = [150, 104, 112];
  // Only the northern half circle is painted. The camera never turns away from it.
  const ridge = (a: number, k: number) =>
    [0.1, 0.066, 0.036][k] +
    0.05 * noise(a * (4 + k * 3) + k * 50, 3) +
    0.03 * noise(a * (13 + k * 6), k * 9) +
    0.012 * noise(a * 47, k * 5);
  for (let i = 0; i < W; i++) {
    const a = (i / W - 0.5) * Math.PI * 1.2,
      hills = [0, 1, 2].map((k) => ridge(a, k));
    for (let j = 0; j < H; j++) {
      const up = (1 - j / H) * 0.72 - 0.06,
        t = clamp(up / 0.5, 0, 1) ** 0.62,
        dx = (a - moonAt) * Math.cos(up),
        dy = up - moonUp,
        d = Math.hypot(dx, dy);
      const cloud = clamp(noise(a * 3.4, up * 17) + 0.6 * noise(a * 9, up * 40 + 7) + 0.3 * noise(a * 23, up * 80) + 0.14, 0, 1);
      const halo = Math.exp(-d * 7) * 0.9 + Math.exp(-d * 2.6) * 0.32;
      const k = (i + j * W) * 4;
      for (let c = 0; c < 3; c++) {
        let n = low[c] + (top[c] - low[c]) * t;
        n += (glow[c] - n) * 0.32 * Math.exp(-(((up - 0.05) / 0.06) ** 2));
        n += [150, 160, 196][c] * halo * (0.55 + cloud * 0.9);
        n += [70, 74, 98][c] * cloud * (0.14 + halo) * (1 - t * 0.6);
        if (d < 0.034) {
          const crater = noise(dx * 90 + 9, dy * 90) * 26 + noise(dx * 210, dy * 210) * 14;
          n += ([246, 242, 226][c] + crater - n) * clamp((0.034 - d) / 0.003, 0, 1);
        }
        for (let q = 0; q < 3; q++)
          if (up < hills[q]) {
            const tone = [
              [62, 68, 98],
              [42, 47, 72],
              [25, 28, 46],
            ][q];
            // Moonlight on the windward side of each ridge.
            const slope = clamp((ridge(a + 0.012, q) - ridge(a - 0.012, q)) * 26, -1, 1);
            n = tone[c] * (1 + 0.3 * slope) + (low[c] - tone[c]) * clamp((hills[q] - up) * 5, 0, 0.6);
          }
        px[k + c] = n;
      }
      px[k + 3] = 255;
    }
  }
  for (let n = 0; n < 260; n++) {
    const x = Math.floor(rand() * W),
      y = Math.floor(rand() ** 1.4 * H * 0.62),
      k = (x + y * W) * 4,
      b = 60 + rand() * 150;
    for (let c = 0; c < 3; c++) px[k + c] = Math.min(255, px[k + c] + b * [0.9, 0.95, 1][c]);
  }
  const p: number[] = [],
    uv: number[] = [],
    ns: number[] = [],
    idx: number[] = [],
    R = 90;
  for (let i = 0; i <= 48; i++)
    for (let j = 0; j <= 12; j++) {
      const a = (i / 48 - 0.5) * Math.PI * 1.2,
        // The lowest row drops far below the horizon to close the gap under the ground.
        up = j ? (j / 12) * 0.72 - 0.06 : -0.7;
      p.push(R * Math.sin(a) * Math.cos(up), R * Math.sin(up), -R * Math.cos(a) * Math.cos(up));
      ns.push(0, 1, 0);
      uv.push(i / 48, j ? 1 - j / 12 : 0.995);
      const o = i * 13 + j;
      if (i && j) idx.push(o - 14, o - 1, o, o - 14, o, o - 13);
    }
  const sky = new Mesh3D(
    new G(p, ns, idx, uv),
    new Material3D({
      map: new Texture3D(W, H, px, "linear", "clamp"),
      unlit: true,
      fog: false,
      toneMapped: false,
      doubleSided: true,
    }),
  );
  sky.castShadow = sky.receiveShadow = sky.frustumCulled = false;
  return sky;
}

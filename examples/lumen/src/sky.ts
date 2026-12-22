// The evening sky, painted once: peach at the horizon, rose, then a clear blue, with banks of cloud
// lit from the low sun. Laid out as the engine's sky dome expects: u round the compass, v from the
// zenith down.
import { noise } from "@blackiron-studio/engine/art";
import { Texture3D } from "@blackiron-studio/engine/three";
import { SUN } from "./garden.ts";
import { TAU, clamp01, mix, rgb, smooth, type RGB } from "./kit.ts";

export function eveningSky(): Texture3D {
  const W = 1024, H = 512, data = new Uint8Array(W * H * 4);
  const l = Math.hypot(SUN[0], SUN[1] * 0.55, SUN[2]), sun = [SUN[0] / l, (SUN[1] * 0.55) / l, SUN[2] / l];
  const peach = rgb(0xffdca6), rose = rgb(0xf7b9a0), pale = rgb(0xb9cfe4), blue = rgb(0x5f93d2), earth = rgb(0xb49a7c), gold = rgb(0xffe2a0);
  for (let y = 0; y < H; y++) {
    const theta = ((y + 0.5) / H) * Math.PI, dy = Math.cos(theta), s = Math.sin(theta);
    for (let x = 0; x < W; x++) {
      const phi = ((x + 0.5) / W) * TAU, dx = s * Math.sin(phi), dz = s * Math.cos(phi), mu = dx * sun[0] + dy * sun[1] + dz * sun[2], near = 0.5 + 0.5 * mu;
      let c: RGB = dy < 0 ? mix(peach, earth, smooth(0, 0.3, -dy)) : mix(mix(peach, rose, smooth(0.03, 0.2, dy) * (1 - near * 0.7)), mix(pale, blue, smooth(0.25, 0.85, dy)), smooth(0.08, 0.46 + near * 0.16, dy));
      const halo = Math.max(0, mu) ** 9 * 0.34 + Math.max(0, mu) ** 90 * 0.6;
      c = [c[0] + gold[0] * halo, c[1] + gold[1] * halo * 0.92, c[2] + gold[2] * halo * 0.7];
      if (dy > 0.01) {
        // Heaped banks low down, thin streaks above.
        const u = x / W, bank = noise.fbm(u * 10, dy * 7.5, { seed: 14, octaves: 5, period: 10 }), over = noise.fbm(u * 10 + 0.12 * Math.sign(sun[0]), dy * 7.5 + 0.2, { seed: 14, octaves: 3, period: 10 });
        const body = smooth(0.02, 0.24, bank - Math.abs(dy - 0.2) * 1.15 + 0.12), lit = clamp01(0.55 + (bank - over) * 2.6 + (near - 0.5) * 0.7);
        const k = 0.42 / Math.max(0.14, dy), wisp = smooth(0.1, 0.5, noise.fbm(dx * k * 1.3 + 4, dz * k * 3.4, { seed: 6, octaves: 4 })) * smooth(0.2, 0.42, dy) * 0.5;
        c = mix(c, mix(rgb(0xa99cc4), rgb(0xfff0d6), lit), body * 0.94 * smooth(0.01, 0.08, dy));
        c = mix(c, rgb(0xffe9d8), wisp);
      }
      if (mu > 0.9991) c = mix(c, [1, 0.98, 0.9], smooth(0.9991, 0.9995, mu));
      const i = (y * W + x) * 4;
      data[i] = clamp01(c[0]) * 255;
      data[i + 1] = clamp01(c[1]) * 255;
      data[i + 2] = clamp01(c[2]) * 255;
      data[i + 3] = 255;
    }
  }

  return new Texture3D(W, H, data, "linear", "repeat", "clamp", "linear-mipmap-linear");
}

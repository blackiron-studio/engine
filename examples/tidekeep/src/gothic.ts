import { Material3D, Texture3D, Vec3 } from "@blackiron-studio/engine/three";
import { Batch, tau } from "./craft.ts";

export const iron = 0x26232a,
  stone = 0x555360,
  ash = 0x85808a,
  bronze = 0xac7850,
  black = 0x17141c;
export const colors = [0x94442c, 0xc41224, 0xa0bdd9],
  fold = [0x442329, 0x640714, 0x3f506b];
export const fire = 0xff7228,
  candle = 0xffc270,
  frost = 0x8bcfff,
  blood = 0xff172d;
export const v = (x: number, y: number, z: number) => new Vec3(x, y, z);
const emissive = new Set([fire, candle, frost, blood]);
// Keep windows, coals and gemstones in the same draw as the masonry.
export class Masonry extends Batch {
  override build() {
    const m = super.build();
    const texels = new Uint8Array(1024);
    let lit = false;
    for (const [color, id] of this.colors)
      if (emissive.has(color)) {
        texels.set([color >> 16, (color >> 8) & 255, color & 255, 255], id * 4);
        lit = true;
      }
    if (lit) {
      m.material.emissiveMap = new Texture3D(256, 1, texels, "nearest", "clamp");
      m.material.emissive = 0xffffff;
      m.material.emissiveIntensity = 2.2;
    }
    return m;
  }
  finial(x: number, y: number, z: number, r: number, h: number) {
    this.round(black, x, y + 0.1 * h, z, r, 0.2 * h, 1, 8);
    this.round(ash, x, y + 0.21 * h, z, r * 1.12, h * 0.068, 1, 8);
    this.round(stone, x, y + 0.61 * h, z, r * 0.89, h * 0.76, 0.016, 8);
    this.round(bronze, x, y + 0.87 * h, z, r * 0.215, h * 0.29, 0.01, 6);
  }
  // Polygonal lancet and a second nested arch, oriented about the vertical.
  lancet(x: number, y: number, z: number, w: number, h: number, a: number, glass: number) {
    const place = (u: number, t: number, d: number) =>
      v(x + u * Math.cos(a) + d * Math.sin(a), y + t, z - u * Math.sin(a) + d * Math.cos(a));
    const corner = place(0, h * 0.36, 0.006);
    for (const side of [-1, 1]) {
      const at = (i: number) => place(side * w * 0.5 * (1 - (i / 6) ** 1.68), h * (0.62 + (0.38 * i) / 6), 0.007);
      const foot = place(side * w * 0.5, 0, 0.007);
      this.face(glass, place(0, 0, 0.006), foot, at(0), place(0, 0.62 * h, 0.007));
      this.beam(ash, foot, at(0), w * 0.095);
      for (let i = 0; i < 6; i++) {
        this.face(glass, corner, at(i), at(i + 1));
        this.beam(i === 5 ? bronze : ash, at(i), at(i + 1), w * 0.104, 5);
      }
    }
    this.beam(iron, place(0, 0, 0.019), place(0, h, 0.019), 0.016);
    this.beam(iron, place(-w * 0.5, h * 0.6, 0.019), place(w * 0.5, h * 0.6, 0.019), 0.015);
    this.block(ash, x, y, z, w * 1.4, 0.052, 0.109, a);
  }
  standard(x: number, y: number, z: number, w: number, h: number, s: number) {
    const pos = (i: number, t: number) =>
      v(
        x + w * (i / 8 - 0.5),
        y - h * t * (1 - (0.18 * Math.abs(i - 4)) / 4),
        z + 0.035 * Math.cos(i * 1.71) + 0.087 * t * t,
      );
    for (let i = 0; i < 8; i++) {
      for (let k = 0; k < 6; k++) {
        this.face(
          i === 0 || i === 7 ? bronze : i % 3 === 0 ? fold[s] : colors[s],
          pos(i, k / 6),
          pos(i, (k + 1) / 6),
          pos(i + 1, (k + 1) / 6),
          pos(i + 1, k / 6),
        );
      }
    }
    this.beam(bronze, v(x - w * 0.67, y, z), v(x + w * 0.67, y, z), 0.029);
    this.block(0xeee1be, x, y - 0.38 * h, z + 0.085, w * 0.098, h * 0.49, 0.015);
    this.block(0xeee1be, x, y - 0.34 * h, z + 0.084, w * 0.38, w * 0.38, 0.026, 0, 0, 0.785);
    this.block(fold[s], x, y - 0.34 * h, z + 0.101, w * 0.21, w * 0.21, 0.025, 0, 0, 0.785);
  }
  brazier(x: number, y: number, z: number, r: number, side = 1) {
    this.round(black, x, y + 0.124, z, r * 0.75, 0.25, 0.5, 8);
    this.round(iron, x, y + 0.276, z, r * 0.76, 0.19, 1.42, 10);
    this.round(bronze, x, y + 0.351, z, r * 1.099, 0.044, 1, 10);
    this.round(side === 1 ? fire : frost, x, y + 0.388, z, r * 0.984, 0.104, 0.68, 9);
    for (let i = 0; i < 9; i++) {
      const a = (i * tau) / 9,
        u = Math.sin(a) * r,
        v = Math.cos(a) * r;
      this.round(i % 2 ? stone : iron, x + u, y + 0.408, z + v, r * 0.105, 0.214, 0.19, 5);
      const h = (1.34 + 0.67 * Math.cos(12.39 * i)) * r;
      this.round(
        side === 2 ? frost : i % 2 ? fire : candle,
        x + u * 0.58,
        y + 0.382 + h / 2,
        z + v * 0.58,
        r * 0.324,
        h,
        0.01,
        6,
      );
    }
  }
}

// A woven lozenge on crimson, a saltire on blue. The insignia move with the cloth.
export function banner(side: number) {
  const pixels = new Uint8Array(96 * 48 * 4);
  for (let y = 0; y < 48; y++)
    for (let x = 0; x < 96; x++) {
      const u = Math.abs(x - 37),
        v = Math.abs(y - 23.5),
        d = u + v * 0.78;
      const emblem = side === 1 ? (d < 14 && d > 8) || d < 4 : Math.abs(u - v) < 3 && u < 15;
      const trim = (v >= 20 && v < 22) || x === 4 || x === 91;
      const c = emblem || trim ? (side === 1 ? 0xffd798 : 0xf9fcff) : x % 9 === 1 ? fold[side] : colors[side];
      pixels.set([c >> 16, (c >> 8) & 255, c & 255, 255], (y * 96 + x) * 4);
    }
  const map = new Texture3D(96, 48, pixels, "linear", "clamp");
  return new Material3D({ doubleSided: true, map, emissiveMap: map, emissive: 0xffffff, emissiveIntensity: 0.235 });
}

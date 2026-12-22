import { Geometry3D } from "@blackiron-studio/engine/three";
import { tau, type Batch } from "./craft.ts";
import { candle, v } from "./gothic.ts";

const oak = 0x5d4238,
  dark = 0x33262a,
  straw = 0xa98352,
  rope = 0x9d8a6a,
  iron = 0x2f2e37,
  stone = 0x6c6b77;
function fence(b: Batch, x0: number, z0: number, x1: number, z1: number) {
  const n = Math.max(1, Math.round(Math.hypot(x1 - x0, z1 - z0) / 0.8)),
    a = -Math.atan2(z1 - z0, x1 - x0);
  for (let i = 0; i <= n; i++) {
    const t = i / n,
      x = x0 + (x1 - x0) * t,
      z = z0 + (z1 - z0) * t;
    b.block(dark, x, 0.25, z, 0.09, 0.54 + 0.05 * (i % 2), 0.09, a);
    if (i < n)
      for (const y of [0.2, 0.4])
        b.block(oak, x + (x1 - x0) / n / 2, y, z + (z1 - z0) / n / 2, 0.82, 0.07, 0.05, a, 0, (i % 2 ? 1 : -1) * 0.04);
  }
}
/** Position and the direction of the arm. */
export const lanterns = [
  [-13.1, -0.75, 0],
  [-5.1, 1.02, 2.4],
  [-5.2, -2.3, 0.6],
  [-12.7, 5.2, 0.4],
];
/** Working yards around the houses. All of it stays off the routes the armies use. */
export function hamlet(b: Batch, rand: () => number) {
  // Barley behind each homestead, cut into rows with a gate and a scarecrow.
  for (const [x, z] of [
    [-5.31, -6.86],
    [16.21, -6.56],
  ]) {
    b.block(0x3f3335, x, 0.02, z, 3.6, 0.05, 1.7);
    for (let i = -8; i <= 8; i++)
      for (let j = -3; j <= 3; j++)
        for (let k = 0; k < 3; k++) {
          const u = x + i * 0.2 + (rand() - 0.5) * 0.1,
            w = z + j * 0.22 + (rand() - 0.5) * 0.08,
            h = 0.3 + rand() * 0.16,
            s = (rand() - 0.3) * 0.12;
          b.leaf(0x8a6b45, v(0, 1, 0), v(u - 0.018, 0.03, w), v(u + 0.018, 0.03, w), v(u + s, h, w));
          b.leaf(
            k ? 0xb98f55 : 0xd9b06c,
            v(0, 1, 0.2).normalize(),
            v(u + s - 0.034, h, w),
            v(u + s, h - 0.07, w),
            v(u + s + 0.034, h, w),
            v(u + s, h + 0.1, w),
          );
        }
    fence(b, x - 1.9, z - 0.9, x + 1.9, z - 0.9);
    fence(b, x - 1.9, z - 0.9, x - 1.9, z + 0.8);
    fence(b, x + 1.9, z - 0.9, x + 1.9, z + 0.8);
    b.beam(dark, v(x + 0.7, 0, z), v(x + 0.7, 1.05, z), 0.035, 5);
    b.beam(dark, v(x + 0.32, 0.78, z), v(x + 1.08, 0.82, z), 0.028, 5);
    b.block(0x54242b, x + 0.7, 0.66, z, 0.42, 0.42, 0.12, 0.1);
    b.crag(straw, x + 0.7, 1.03, z, 0.12, 0.13, 0.12);
    b.round(dark, x + 0.7, 1.16, z, 0.2, 0.05, 0.7, 7);
    b.round(dark, x + 0.7, 1.26, z, 0.11, 0.2, 0.3, 7);
  }
  // Lantern posts mark the village street.
  for (const [x, z, a] of lanterns) {
    b.beam(dark, v(x, 0, z), v(x, 1.24, z), 0.04, 6);
    b.beam(dark, v(x, 1.18, z), v(x + 0.32 * Math.cos(a), 1.24, z + 0.32 * Math.sin(a)), 0.026, 5);
    b.round(iron, x + 0.3 * Math.cos(a), 1.16, z + 0.3 * Math.sin(a), 0.085, 0.05, 0.4, 6);
    b.round(candle, x + 0.3 * Math.cos(a), 1.07, z + 0.3 * Math.sin(a), 0.052, 0.13, 0.85, 6);
    b.round(iron, x + 0.3 * Math.cos(a), 0.99, z + 0.3 * Math.sin(a), 0.066, 0.03, 1, 6);
    b.round(iron, x, 0.05, z, 0.12, 0.1, 0.8, 7);
  }
  // The well, a carter's load and cut logs.
  const well = [-12.75, 1.25];
  for (let i = 0; i < 11; i++) {
    const a = (i * tau) / 11;
    for (let k = 0; k < 3; k++)
      b.block(
        [stone, 0x595965, 0x7a7985][(i + k) % 3],
        well[0] + 0.34 * Math.sin(a + k * 0.28),
        0.08 + k * 0.14,
        well[1] + 0.34 * Math.cos(a + k * 0.28),
        0.2,
        0.135,
        0.14,
        a + k * 0.28,
      );
  }
  b.round(0x10151d, well[0], 0.3, well[1], 0.3, 0.02, 1, 10);
  for (const d of [-1, 1]) b.beam(dark, v(well[0] + d * 0.36, 0, well[1]), v(well[0] + d * 0.36, 1, well[1]), 0.035, 5);
  b.beam(oak, v(well[0] - 0.4, 0.86, well[1]), v(well[0] + 0.4, 0.86, well[1]), 0.045, 7);
  for (const d of [-1, 1]) for (let k = 0; k < 5; k++)
      b.block(k % 2 ? 0x6b4a3e : 0x7d5a49, well[0] - 0.4 + k * 0.2, 1.07, well[1] + d * 0.15, 0.19, 0.045, 0.4, 0, d * 0.7);
  b.round(oak, well[0] + 0.08, 0.56, well[1], 0.08, 0.13, 1.2, 8);
  const cart = [-8.2, 5.45];
  b.block(oak, cart[0], 0.36, cart[1], 1.05, 0.09, 0.62, 0.35);
  for (const [u, w] of [
    [-0.42, 0.36],
    [0.32, 0.5],
    [-0.2, -0.36],
    [0.52, -0.22],
  ])
    b.beam(dark, v(cart[0] + u, 0.24, cart[1] + w), v(cart[0] + u + 0.03, 0.24, cart[1] + w + 0.08), 0.23, 10);
  for (let i = 0; i < 5; i++)
    b.round(i % 2 ? straw : 0x8c6a46, cart[0] - 0.32 + i * 0.16, 0.5 + (i % 2) * 0.05, cart[1] - 0.05 * i + 0.1, 0.15, 0.26, 0.82, 8);
  b.beam(oak, v(cart[0] + 0.5, 0.35, cart[1] - 0.2), v(cart[0] + 1.25, 0.1, cart[1] - 0.45), 0.03, 5);
  for (let i = 0; i < 9; i++) {
    const row = i < 4 ? 0 : i < 7 ? 1 : 2,
      n = i - [0, 4, 7][row];
    const z = 5.35 + n * 0.23 + row * 0.115,
      y = 0.12 + row * 0.2;
    b.beam(oak, v(-17.6, y, z), v(-16.4, y, z + 0.05), 0.115, 8);
    b.beam(0xb08a60, v(-16.4, y, z + 0.05), v(-16.37, y, z + 0.05), 0.095, 8);
  }
  // Palisade stakes face the river on both banks.
  for (const side of [-1, 1])
    for (const z0 of [-2.4, 1.35, 6.6])
      for (let i = 0; i < 5; i++) {
        const x = side * (3.55 + 0.1 * (i % 2)),
          z = z0 + i * 0.27;
        b.beam(i % 2 ? oak : dark, v(x, 0, z), v(x - side * 0.32, 0.62, z + 0.03), 0.045, 5);
        b.add(tipCone, 0x9d7f66, x - side * 0.37, 0.7, z + 0.035, 0.045, 0.2, 0.045, 0, 0, side * 0.47);
        if (i === 2) b.beam(rope, v(x - side * 0.16, 0.32, z0 - 0.1), v(x - side * 0.16, 0.32, z0 + 1.2), 0.025, 5);
      }
  // Practice yard beside the garrison.
  for (const [x, z] of [
    [-12.75, 3.3],
    [-13.35, 4.05],
  ]) {
    b.beam(dark, v(x, 0, z), v(x, 0.95, z), 0.05, 6);
    b.beam(dark, v(x - 0.36, 0.7, z), v(x + 0.36, 0.72, z), 0.04, 5);
    b.round(straw, x, 0.62, z, 0.17, 0.46, 0.85, 8);
    b.round(rope, x, 0.62, z, 0.175, 0.05, 1, 8);
    b.crag(straw, x, 1.03, z, 0.12, 0.14, 0.12);
    b.round(0x7c1523, x + 0.02, 0.62, z + 0.17, 0.13, 0.03, 1, 9);
  }
}
const tipCone = Geometry3D.cylinder(1, 1, 5, 0.02);

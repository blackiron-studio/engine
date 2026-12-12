import { Vec3 } from "@blackiron-studio/engine/three";
import { Batch, brass, dice, ivory, oak, sand, slate, tau, timber } from "./craft.ts";
import type { Kind } from "./realm.ts";
const iron = 0x293342,
  stone = 0x9d998e,
  cream = 0xeed494,
  beam = 0x512d25,
  wood = 0x995024,
  gold = 0xffc33e;
export const colors = [0xe99a26, 0x1956bc, 0xc5331e];
const base = [0x875024, 0x1b2c5e, 0x562034],
  ridge = [0xffcf60, 0x4a95ed, 0xf9692a];
const vector = (x: number, y: number, z: number) => new Vec3(x, y, z);

function tower(b: Batch, x: number, z: number, h: number, r: number, s: number) {
  b.round(iron, x, 0.18, z, r * 1.14, 0.36, 1, 12);
  b.round(stone, x, h * 0.5, z, r, h, 0.85, 12);
  b.round(cream, x, 0.37, z, r * 1.075, 0.125, 0.92, 12);
  const rand = dice(72);
  for (let j = 0; j < 4; j++)
    for (let k = 0; k < 10; k++) {
      const a = ((k + 0.5 * (j % 2)) * tau) / 10,
        u = Math.sin(a),
        v = Math.cos(a);
      const y = 0.46 + ((h - 0.53) * (j + 0.5)) / 4;
      b.block(
        [0xbeb39a, 0xd4c59f, 0xaaa79a, 0xbfb8a7][Math.floor(rand() * 4)],
        x + r * (0.915 - j * 0.034) * u,
        y,
        z + r * (0.915 - j * 0.034) * v,
        0.516 * r,
        (h - 0.51) * 0.233,
        0.12 * r,
        a,
      );
      if (k % 2 === 0 && j === 2) {
        b.block(iron, x + r * 0.925 * u, y, z + r * 0.925 * v, r * 0.28, h * 0.226, 0.048, a);
        b.block(0xffad33, x + r * 0.96 * u, y, z + r * 0.96 * v, r * 0.132, h * 0.151, 0.034, a);
        b.block(cream, x + r * 0.95 * u, y + h * 0.12, z + r * 0.95 * v, r * 0.38, 0.065, 0.114, a);
      }
      if (j === 3) b.block(beam, x + r * 0.893 * u, h - 0.1, z + r * 0.893 * v, 0.29 * r, 0.27, 0.39 * r, a);
    }
  b.round(beam, x, h, z, r * 1.21, 0.19, 1, 12);
  b.round(gold, x, h + 0.126, z, r * 1.23, 0.071, 1, 12);
  for (let k = 0; k < 5; k++) {
    const width = r * (1.34 - 0.244 * k);
    b.round(k === 0 ? base[s] : colors[s], x, h + 0.19 + k * 0.29 * r, z, width, 0.36 * r, 0.62, 12);
    b.round(k === 0 ? colors[s] : ridge[s], x, h + 0.2 + k * 0.29 * r, z, width + 0.005, 0.05, 1, 12);
  }
  b.round(gold, x, h + 0.14 + 1.51 * r, z, r * 0.26, 0.48 * r, 0.13, 9);
  b.dot(brass, x, h + 0.14 + 1.78 * r, z, 0.076);
}
function wallFront(b: Batch, x: number, y: number, z: number, w: number, h: number, s: number) {
  b.block(beam, x, y + h * 0.5, z, w, h, 0.14);
  for (let j = -2; j <= 2; j++)
    b.block(j % 2 ? wood : 0xb76c31, x + j * w * 0.168, y + h * 0.47, z + 0.088, w * 0.151, h * 0.89, 0.06);
  for (const k of [-1, 1]) {
    b.block(cream, x + k * w * 0.563, y + h * 0.52, z, 0.15, h * 1.04, 0.235);
    b.block(gold, x + k * 0.087, y + 0.47 * h, z + 0.144, 0.075, 0.16, 0.069);
    b.block(colors[s], x + k * w * 0.823, y + 0.805 * h, z, 0.273, 0.66, 0.072);
    b.block(gold, x + k * w * 0.823, y + 0.777 * h, z + 0.046, 0.13, 0.13, 0.035, 0, 0, 0.785);
    for (const v of [0.18, 0.773]) b.block(iron, x + k * w * 0.297, y + h * v, z + 0.124, w * 0.295, 0.063, 0.029);
  }
  for (let j = -4; j <= 4; j++) {
    const a = j * 0.34;
    b.block(
      j === 0 ? gold : cream,
      x + 0.55 * w * Math.sin(a),
      y + h + 0.254 * Math.cos(a),
      z + 0.056,
      0.168,
      0.251,
      0.24,
      0,
      0,
      -a,
    );
  }
  for (let j = 0; j < 3; j++) b.block(stone, x, y - 0.167 + j * 0.091, z + 0.48 - 0.138 * j, w * 1.27, 0.1, 0.2);
}
function cottage(b: Batch, x: number, z: number, w: number, d: number, h: number, s: number) {
  b.block(iron, x, 0.143, z, w + 0.14, 0.3, d + 0.13);
  b.block(cream, x, h * 0.51 + 0.127, z, w, h, d);
  for (const sign of [-1, 1]) {
    b.block(beam, x, 0.35, z + sign * d * 0.5, w + 0.08, 0.176, 0.141);
    b.block(beam, x + sign * w * 0.5, 0.35, z, 0.116, 0.176, d + 0.074);
    for (let j = -1; j <= 1; j++) {
      b.block(beam, x + sign * w * 0.496, h * 0.5 + 0.116, z + j * d * 0.493, 0.134, h + 0.13, 0.118);
      if (j !== 0) {
        const px = x + j * w * 0.326,
          pz = z + sign * d * 0.506;
        b.block(beam, px, h * 0.67 + 0.095, pz, 0.329, 0.394, 0.071);
        b.block(0xffaf3e, px, h * 0.67 + 0.095, pz + sign * 0.046, 0.237, 0.28, 0.05);
        b.block(beam, px, h * 0.67 + 0.095, pz + sign * 0.078, 0.034, 0.3, 0.04);
        b.block(beam, px, h * 0.67 + 0.095, pz + sign * 0.078, 0.237, 0.041, 0.045);
        b.block(wood, px, h * 0.67 - 0.111, pz + sign * 0.047, 0.42, 0.071, 0.156);
      }
    }
    // Shingle courses follow the roof pitch and overhang the timber at the eaves.
    for (let j = 0; j < 6; j++) {
      const dz = (d * 0.5 + 0.211) / 6,
        y = h + 0.166 + j * dz * 0.89;
      const pz = z + sign * (6 - j) * dz;
      const c =
        s === 0
          ? [0xc47521, 0xe19325, 0xe6a43b]
          : s === 1
            ? [0x184ca3, 0x2969c1, 0x2458ad]
            : [0xad3121, 0xcc4427, 0xba3822];
      b.block(base[s], x, y, pz, w + 0.412, 0.1, dz * 1.66, 0, sign * 0.71);
      for (let k = 0; k < 10; k++) {
        b.block(
          c[(j * 19 + k * 7 + k * j) % 3],
          x + ((k - 4.5 + (j % 2) * 0.22) * (w + 0.36)) / 10,
          y + 0.067,
          pz + sign * 0.069,
          (w + 0.36) * 0.096,
          0.111,
          dz * 1.51,
          0,
          sign * 0.71,
        );
      }
    }
    for (let i = 0; i < 6; i++)
      b.block(
        base[s],
        x,
        h + 0.105 + ((i * (d * 0.5 + 0.211)) / 6) * 0.89,
        z + (sign * (6.47 - i) * (d * 0.5 + 0.211)) / 6,
        w + 0.41,
        0.049,
        0.067,
      );
    for (const end of [-1, 1]) {
      const x0 = x + end * (w * 0.5 + 0.18);
      b.beam(wood, vector(x0, h + 0.075, z + sign * (d * 0.5 + 0.35)), vector(x0, h + 0.24 + d * 0.46, z), 0.084, 6);
    }
  }
  const ridgeY = h + 0.24 + d * 0.46;
  b.block(wood, x, ridgeY, z, w + 0.58, 0.135, 0.224);
  b.block(gold, x, ridgeY + 0.064, z, w + 0.5, 0.057, 0.127);
  b.block(stone, x + w * 0.31, ridgeY - 0.12, z - 0.234, 0.293, 0.8, 0.294);
  b.block(beam, x + w * 0.31, ridgeY + 0.28, z - 0.234, 0.379, 0.135, 0.377);
  // Gabled dormer over the door with a luminous mullioned window.
  const gableZ = z + d * 0.49,
    eave = h + 0.215;
  b.block(beam, x, eave, gableZ, 0.524, 0.445, 0.495);
  b.block(0xffc248, x, eave, gableZ + 0.254, 0.341, 0.268, 0.044);
  b.block(timber, x, eave, gableZ + 0.28, 0.048, 0.29, 0.04);
  b.block(timber, x, eave, gableZ + 0.28, 0.36, 0.044, 0.038);
  for (const sign of [-1, 1]) {
    b.block(base[s], x + sign * 0.173, eave + 0.274, gableZ, 0.527, 0.114, 0.718, 0, 0, -sign * 0.781);
    b.block(0xffc45b, x + sign * 0.173, eave + 0.27, gableZ + 0.364, 0.552, 0.068, 0.071, 0, 0, -sign * 0.781);
  }
  wallFront(b, x, 0.207, z + d * 0.52, 0.521, h * 0.78, s);
}
function crest(b: Batch, x: number, y: number, z: number, s: number, r: number) {
  for (const [color, depth, size] of [
    [brass, 0.012, 1],
    [colors[s], 0.038, 0.843],
    [base[s], 0.049, 0.621],
  ]) {
    const edge = (a: number) =>
      vector(x + Math.sin(a) * r * size, y + Math.cos(a) * r * size * (Math.cos(a) < 0 ? 1.18 : 1), z + depth);
    for (let k = 0; k < 8; k++) b.face(color, vector(x, y, z + depth), edge(((k + 1) * tau) / 8), edge((k * tau) / 8));
  }
  b.block(gold, x, y, z + 0.065, r * 0.67, r * 0.67, 0.03, 0, 0, 0.785);
  b.block(ivory, x, y, z + 0.08, r * 0.18, r * 1.13, 0.027);
}
function barrel(b: Batch, x: number, z: number, r = 0.207) {
  b.round(wood, x, 0.27, z, r, 0.51, 0.96, 10);
  b.round(0xc08a44, x, 0.54, z, r * 0.87, 0.033, 1, 9);
  for (const y of [0.128, 0.43]) b.round(iron, x, y, z, r * 1.04, 0.053, 1, 10);
}
export function structure(kind: Kind, s: number) {
  const b = new Batch();
  if (kind === "keep") {
    b.block(iron, 0, 0.171, 0, 3.21, 0.365, 2.4);
    b.block(stone, 0, 0.872, 0, 3.08, 1.353, 2.23);
    for (let j = 0; j < 4; j++)
      for (let i = -5; i <= 5; i++)
        b.block(
          j % 2 === 0 ? 0xc1bba8 : 0xb2ad9e,
          i * 0.274 + (j % 2) * 0.128,
          0.515 + j * 0.28,
          1.125,
          0.262,
          0.256,
          0.068,
        );
    b.block(cream, 0, 1.55, 0, 3.17, 0.169, 2.36);
    for (let j = -5; j <= 5; j++) b.block(cream, j * 0.296, 1.73, 1.08, 0.165, 0.25, 0.237);
    for (const dir of [-1, 1]) {
      tower(b, 1.373 * dir, -0.935, 2.23, 0.483, s);
      tower(b, 1.373 * dir, 1.031, 1.894, 0.464, s);
    }
    cottage(b, 0, -0.135, 1.94, 1.52, 2.335, s);
    wallFront(b, 0, 0.251, 1.195, 0.94, 1.031, s);
    tower(b, -0.421, -0.655, 2.963, 0.527, s);
    crest(b, 0, 2.12, 0.837, s, 0.334);
  } else if (kind === "tower") {
    tower(b, 0, 0, 1.956, 0.629, s);
    crest(b, 0, 1.56, 0.54, s, 0.256);
  } else if (kind === "barracks") {
    cottage(b, 0, -0.136, 2.346, 1.61, 1.299, s);
    tower(b, -1.053, -0.437, 1.722, 0.377, s);
    for (const dir of [-1, 1]) {
      const x = dir * 0.943;
      b.block(beam, x, 0.4, 1.02, 0.083, 0.792, 0.154);
      crest(b, x, 0.576, 1.12, s, 0.281);
    }
    for (let k = 0; k < 3; k++) barrel(b, 1.317, 0.733 - k * 0.41, 0.169);
    b.block(base[s], -0.12, 0.084, 1.304, 0.65, 0.023, 0.738);
    for (const dir of [-1, 1]) b.block(brass, -0.12 + dir * 0.28, 0.104, 1.304, 0.054, 0.021, 0.73);
  } else if (kind === "farm") {
    cottage(b, -0.2, 0, 1.53, 1.261, 1.05, 0);
    b.round(wallColor, 0.693, 0.67, -0.39, 0.373, 1.361, 1, 12);
    b.round(colors[s], 0.693, 1.572, -0.39, 0.46, 0.58, 0.144, 12);
    barrel(b, 0.83, 0.496);
    for (let j = 0; j < 3; j++)
      b.block(j % 2 ? sand : 0xe49928, -1.1, 0.194 + 0.266 * j, 0.625, 0.535, 0.295, 0.46, j * 0.26);
  } else if (kind === "mine") {
    const rand = dice(145);
    for (let i = 0; i < 32; i++) {
      const a = i * 2.39,
        d = 0.2 + rand() * 1.23;
      b.crag(
        [0x675c57, 0x968473, 0x7d7770, 0xa19a8a][i % 4],
        Math.sin(a) * d,
        0.48 + (1.35 - d) * 0.61,
        Math.cos(a) * d - 0.154,
        0.434 + rand() * 0.223,
        0.617,
        0.543,
        a,
      );
    }
    for (let i = 0; i < 18; i++) {
      const a = i * 2.399,
        d = rand() * 1.365;
      b.round(
        i % 2 ? gold : 0xff9a0d,
        Math.sin(a) * d,
        1.21 + (1.33 - d) * 0.647,
        Math.cos(a) * d - 0.13,
        0.114 + rand() * 0.159,
        0.282 + rand() * 0.537,
        0.15,
        5,
        a,
      );
    }
    b.block(0x261a21, 0, 0.58, 1.078, 1, 1.16, 0.551);
    for (const sign of [-1, 1]) {
      b.block(beam, 0.546 * sign, 0.569, 1.37, 0.154, 1.3, 0.231);
      b.block(iron, 0.269 * sign, 0.08, 1.765, 0.057, 0.089, 1.09);
      b.block(gold, 0.549 * sign, 0.738, 1.49, 0.156, 0.188, 0.086);
    }
    for (let i = 0; i < 5; i++) b.block(wood, 0, 0.042, 1.37 + i * 0.222, 0.792, 0.083, 0.122);
    b.block(wood, 0, 1.241, 1.39, 1.55, 0.222, 0.227);
    crest(b, 0, 1.328, 1.536, 0, 0.23);
    barrel(b, 0.936, 1.171);
    // Mine cart loaded with ore on the short spur.
    b.block(wood, 0, 0.309, 1.992, 0.74, 0.315, 0.514);
    for (const dir of [-1, 1]) {
      for (const y of [0.219, 0.421]) b.block(iron, 0, y, 1.992, 0.774, 0.049, 0.542);
      for (const z of [1.813, 2.139]) {
        b.dot(iron, dir * 0.327, 0.154, z, 0.064, 0.108, 0.108);
        b.dot(gold, dir * 0.381, 0.154, z, 0.04, 0.05, 0.05);
      }
    }
    for (let i = 0; i < 11; i++)
      b.crag(
        i % 2 ? 0xffdb4d : 0xf0a127,
        rand() * 0.543 - 0.268,
        0.514 + rand() * 0.104,
        1.833 + rand() * 0.294,
        0.11,
        0.119,
        0.1,
        i,
      );
  } else {
    cottage(b, -0.185, -0.118, 1.41, 1.061, 0.942, 0);
    for (let j = 0; j < 3; j++)
      for (let k = 0; k < 3 - j; k++) {
        const z = 0.9 - 0.29 * (k + j * 0.5);
        b.beam(wood, vector(0.27, 0.161 + 0.248 * j, z), vector(1.43, 0.161 + 0.248 * j, z), 0.155, 10);
        b.beam(sand, vector(1.417, 0.161 + 0.248 * j, z), vector(1.455, 0.161 + 0.248 * j, z), 0.12, 9);
      }
    barrel(b, -1, 0.621);
  }
  return b.build();
}
const wallColor = 0xe6c385;

export function figure(kind: Kind, s: number) {
  const b = new Batch(),
    cloth = colors[s],
    skin = 0xe69d61,
    sage = kind === "sage",
    guard = kind === "guard";
  if (sage) {
    b.round(base[s], 0, 0.375, 0, 0.366, 0.65, 0.437, 10);
    b.round(cloth, 0, 0.408, 0, 0.35, 0.627, 0.5, 10);
    b.round(brass, 0, 0.151, 0, 0.361, 0.057, 0.95, 10);
    b.dot(base[s], 0, 0.975, -0.011, 0.299, 0.338, 0.294);
    b.round(cloth, 0, 1.291, -0.04, 0.349, 0.517, 0.033, 9);
    b.round(gold, 0, 1.139, -0.04, 0.328, 0.085, 0.744, 10);
    b.dot(iron, 0, 0.997, 0.193, 0.236, 0.195, 0.109);
    b.round(ivory, 0, 0.743, 0.25, 0.051, 0.365, 3.1, 7);
    b.beam(wood, vector(0.364, 0.05, 0.14), vector(0.4, 1.123, 0.203), 0.034);
    b.round(brass, 0.4, 1.107, 0.203, 0.093, 0.132, 1.37, 7);
    b.dot(s === 1 ? 0x4cffff : 0xff7252, 0.4, 1.269, 0.203, 0.139, 0.194, 0.139);
    b.dot(ivory, 0.374, 1.305, 0.31, 0.043);
  } else {
    b.round(cloth, 0, 0.466, 0, 0.235, 0.449, 0.943, 9);
    b.round(beam, 0, 0.456, 0, 0.245, 0.096, 1, 10);
    b.block(gold, 0, 0.462, 0.232, 0.109, 0.088, 0.051);
    b.dot(skin, 0, 0.91, 0.018, 0.267, 0.277, 0.266);
    if (guard) {
      b.block(base[s], 0, 0.513, -0.202, 0.511, 0.622, 0.14, 0, 0.31);
      b.round(0xafc2ce, 0, 0.675, 0, 0.22, 0.29, 1.2, 8);
      b.dot(0xcbd6d3, 0, 1.068, -0.011, 0.321, 0.307, 0.324);
      b.round(iron, 0, 0.981, 0, 0.319, 0.214, 1, 12);
      b.round(gold, 0, 1.1, 0, 0.34, 0.05, 1, 12);
      b.block(cream, 0, 0.962, 0.309, 0.057, 0.255, 0.043);
      for (let j = 0; j < 6; j++)
        b.dot(j % 2 ? cloth : ridge[s], 0, 1.37 + 0.089 * Math.sin(j * 0.72), 0.116 - j * 0.097, 0.074, 0.121, 0.113);
      crest(b, -0.266, 0.652, 0.325, s, 0.299);
      b.round(iron, 0.311, 0.528, 0.138, 0.093, 0.216, 0.86, 7);
    } else {
      b.dot(wood, 0, 1, -0.09, 0.29, 0.26, 0.235);
      b.dot(cloth, 0, 1.116, -0.027, 0.307, 0.162, 0.286);
      b.round(base[s], 0, 1.058, 0, 0.318, 0.074, 1, 9);
      b.dot(sand, 0.041, 1.263, -0.102, 0.07);
      b.block(wood, 0, 0.625, -0.241, 0.449, 0.531, 0.245);
      b.block(sand, 0, 0.73, -0.376, 0.451, 0.08, 0.04);
      b.dot(0x743c26, 0, 0.805, 0.222, 0.192, 0.162, 0.102);
    }
  }
  for (const dir of [-1, 1]) {
    b.dot(sage ? gold : iron, dir * 0.102, 0.994, 0.284, 0.029, 0.045, 0.02);
    b.dot(guard ? 0x677895 : cloth, dir * 0.262, 0.763, 0.029, 0.162, 0.17, 0.169);
    if (guard) b.round(brass, dir * 0.262, 0.771, 0.029, 0.174, 0.059, 1, 9);
    b.dot(sage || !guard ? skin : slate, dir * 0.324, 0.618, 0.161, 0.093, 0.111, 0.094);
  }
  return b.build();
}
export function boots() {
  const b = new Batch();
  b.round(beam, 0, 0.208, 0, 0.082, 0.256, 1, 7);
  b.block(0x392325, 0, 0.088, 0.052, 0.186, 0.162, 0.281);
  return b.build();
}

import { regionTags } from "./regions.ts";
import { dice, tau } from "./craft.ts";
import type { Kind } from "./realm.ts";
import { Masonry, ash, black, stone, iron, colors, fold, bronze, candle, frost, fire, blood, v } from "./gothic.ts";
const wood = 0x533733,
  beam = 0x31252a,
  timber = 0x362322,
  sand = 0x96714d,
  gold = 0xc79654;
const slate = [0x5a5c69, 0x696b79, 0x51525f, 0x747582, 0x605d6a];
const basalt = [0x67646f, 0x595963, 0x75737b, 0x7a7783, 0x8c858c, 0x66616a];
const glass = (s: number) => (s === 2 ? frost : fire);

function tower(b: Masonry, x: number, z: number, h: number, r: number, s: number) {
  const rand = dice(82);
  b.round(iron, x, h * 0.48, z, r, h, 0.85, 16);
  for (let j = 0; j < 9; j++)
    for (let k = 0; k < 14; k++) {
      const a = ((k + 0.5 * (j % 2)) * tau) / 14,
        u = Math.sin(a),
        d = Math.cos(a);
      b.block(
        basalt[Math.floor(rand() * 6)],
        x + u * r * (0.98 - 0.015 * j),
        h * (0.053 + j * 0.104),
        z + d * r * (0.98 - 0.015 * j),
        0.422 * r,
        h * 0.101,
        r * 0.132,
        a,
      );
    }
  for (const [y, w, c] of [
    [0.126, 1.15, stone],
    [h * 0.18, 1.07, iron],
    [h * 0.205, 1.077, ash],
    [h * 0.53, 1.02, iron],
    [h * 0.573, 1.02, stone],
    [h * 0.93, 1.18, iron],
    [h * 0.983, 1.205, ash],
    [h, 1.227, black],
  ]) {
    b.round(c, x, y, z, r * w, y === 0.126 ? 0.232 : 0.081, 1, 16);
  }
  for (let k = 0; k < 8; k++) {
    const a = (k * tau) / 8,
      u = Math.sin(a),
      d = Math.cos(a);
    if (k % 2 === 0) b.lancet(x + r * u, h * 0.607, z + r * d, r * 0.423, h * 0.244, a, glass(s));
    else {
      for (let j = 0; j < 6; j++) {
        const w = 0.41 - 0.037 * j,
          offset = r * (1.042 - j * 0.013);
        b.block(
          j % 2 ? stone : ash,
          x + u * offset,
          h * (0.079 + j * 0.146),
          z + d * offset,
          w * r,
          h * 0.145,
          r * 0.35,
          a,
        );
      }
      b.finial(x + u * r * 1.225, h * 0.843, z + d * r * 1.225, 0.083, 0.574);
    }
    for (let q = 0; q < 2; q++) {
      const a2 = a + (q * Math.PI) / 8;
      b.block(stone, x + r * Math.sin(a2), h * 0.89, z + r * Math.cos(a2), r * 0.183, 0.183, r * 0.295, a2);
    }
  }
  // Steep, flared slate spire with individual courses and raised lead ribs.
  const height = r * 2.7;
  const roof = (a: number, t: number) => {
    const w = r * (1.29 * (1 - t) ** 1.43 + 0.021);
    return v(x + w * Math.sin(a), h + 0.032 + height * t, z + w * Math.cos(a));
  };
  for (let j = 0; j < 10; j++)
    for (let k = 0; k < 16; k++) {
      const a = (k * tau) / 16,
        c = ((k + 1) * tau) / 16,
        t = j / 10;
      b.face(slate[(j + k * 3) % 5], roof(a, t), roof(c, t), roof(c, t + 0.1), roof(a, t + 0.1));
      if (k % 2 === 0) b.beam(k % 4 ? stone : bronze, roof(a, t), roof(a, t + 0.1), 0.012, 5);
    }
  for (let j = 1; j < 9; j++) {
    const w = r * (1.29 * (1 - j / 10) ** 1.43 + 0.021);
    b.round(iron, x, h + 0.031 + height * j * 0.1, z, w + 0.013, 0.032, 0.941, 16);
  }
  b.finial(x, h + height - 0.064, z, 0.054, 0.4);
}

function portal(b: Masonry, x: number, y: number, z: number, w: number, h: number, s: number) {
  b.block(black, x, y + h * 0.417, z, w * 1.07, h * 0.84, 0.165);
  for (let i = -5; i <= 5; i++) {
    const a = (i * w) / 11,
      dh = h * (1.1 - 0.39 * (Math.abs(i) / 5) ** 1.5);
    b.block(i % 2 ? wood : beam, x + a, y + dh * 0.5, z + 0.091, w * 0.085, dh, 0.045);
  }
  for (const sign of [-1, 1]) {
    const at = (t: number) => v(x + sign * w * 0.568 * (1 - t ** 1.49), y + h * (0.741 + 0.447 * t), z + 0.117);
    for (let k = 0; k < 7; k++) {
      b.block(basalt[k % 6], x + sign * w * 0.581, y + (0.052 + k * 0.106) * h, z + 0.069, w * 0.204, h * 0.104, 0.246);
      b.beam(k === 6 ? bronze : ash, at(k / 7), at((k + 1) / 7), 0.088 * w, 7);
    }
    for (const f of [0.21, 0.59]) {
      b.block(iron, x + sign * 0.29 * w, y + f * h, z + 0.134, 0.443 * w, 0.059, 0.041);
      for (const i of [1, 2, 3]) b.dot(bronze, x + sign * 0.131 * i * w, y + f * h, z + 0.16, 0.018);
    }
    b.dot(gold, x + sign * 0.085 * w, y + 0.431 * h, z + 0.157, 0.039);
  }
  for (let j = 0; j < 3; j++) b.block(stone, x, y - 0.182 + j * 0.079, z + 0.493 - 0.133 * j, w * 1.476, 0.104, 0.192);
}
function roofHouse(b: Masonry, x: number, z: number, w: number, d: number, h: number, s: number) {
  const rand = dice(189);
  b.block(iron, x, 0.18, z, w + 0.133, 0.36, d + 0.12);
  b.block(0x696064, x, h * 0.5 + 0.102, z, w, h, d);
  for (const dir of [-1, 1]) {
    for (let k = 0; k < 7; k++) {
      const dx = w * (k / 6 - 0.5);
      b.block(beam, x + dx, h * 0.5, z + dir * d * 0.5, 0.065, h + 0.138, 0.116);
      if (k % 2 === 1 && k !== 3)
        b.lancet(x + dx, h * 0.27, z + dir * (d * 0.5 + 0.07), w * 0.114, h * 0.56, dir === 1 ? 0 : Math.PI, glass(s));
    }
    for (let j = 0; j < 5; j++) {
      const pz = z + d * (j / 4 - 0.5);
      b.block(beam, x + dir * w * 0.5, 0.51 * h, pz, 0.106, h, 0.092);
      if (j % 2)
        b.lancet(x + dir * (w * 0.5 + 0.031), h * 0.32, pz, d * 0.162, h * 0.51, (dir * Math.PI) / 2, glass(s));
    }
    b.block(stone, x, h, z + dir * d * 0.5, w + 0.237, 0.131, 0.187);
    const rz = d / 2 + 0.184,
      ry = d * 0.727;
    const at = (u: number, t: number) => v(x + u, h + 0.084 + ry * t, z + dir * rz * (1 - t));
    b.face(beam, at(-w * 0.531, 0), at(w * 0.531, 0), at(w * 0.531, 1), at(-w * 0.531, 1));
    b.face(
      wood,
      v(x + dir * w * 0.5, h, z - d * 0.5),
      v(x + dir * w * 0.5, h + ry, z),
      v(x + dir * w * 0.5, h, z + d * 0.5),
    );
    const span = w + 0.274;
    for (let j = 0; j < 10; j++)
      for (let k = 0; k < 14; k++) {
        const c = at(((k - 6.5) * span) / 14, (j + 0.46) / 10);
        b.block(
          slate[Math.floor(rand() * 5)],
          c.x,
          c.y + 0.03,
          c.z + dir * 0.043,
          (span / 14) * 1.004,
          0.062,
          Math.hypot(rz, ry) * 0.111,
          0,
          dir * Math.atan2(ry, rz),
        );
      }
    for (const m of [-1, 0, 1])
      b.beam(m ? stone : bronze, at(m * span * 0.5, -0.06), at(m * span * 0.5, 1.05), m ? 0.071 : 0.047, 7);
    for (const m of [-1, 1]) {
      const px = x + m * w * 0.341,
        pz = z + dir * 0.401 * d;
      b.block(iron, px, h + 0.31, pz, 0.283, 0.481, 0.409);
      b.lancet(px, h + 0.172, pz + dir * 0.213, 0.167, 0.296, dir > 0 ? 0 : Math.PI, glass(s));
      b.finial(px, h + 0.494, pz, 0.19, 0.427);
    }
  }
  const top = h + 0.103 + d * 0.727;
  b.block(iron, x, top, z, w + 0.495, 0.137, 0.161);
  for (let j = -4; j <= 4; j++) b.finial(x + w * j * 0.135, top, z, j % 4 ? 0.03 : 0.061, j % 4 ? 0.173 : 0.385);
  b.block(stone, x + w * 0.31, top - 0.187, z - 0.271, 0.258, 0.825, 0.236);
  b.block(iron, x + w * 0.31, top + 0.223, z - 0.271, 0.33, 0.13, 0.311);
  portal(b, x, 0.216, z + d * 0.535, 0.482, h * 0.771, s);
}
function rose(b: Masonry, x: number, y: number, z: number, s: number, r: number) {
  const p = (a: number, k: number, d = 0) => v(x + r * k * Math.cos(a), y + r * k * Math.sin(a), z + d);
  for (let i = 0; i < 32; i++) {
    const a = (i * tau) / 32,
      c = ((i + 1) * tau) / 32;
    b.face(s === 2 ? frost : i % 4 < 2 ? blood : fire, v(x, y, z), p(a, 1), p(c, 1));
    for (const k of [0.31, 0.86, 1.03])
      b.beam(k === 1.03 ? bronze : iron, p(a, k, 0.016), p(c, k, 0.016), r * 0.063, 5);
    if (i % 4 === 0) {
      b.beam(iron, p(a, 0.26, 0.02), p(a, 0.9, 0.02), r * 0.055);
      for (const sign of [-1, 1]) b.beam(iron, p(a, 0.483, 0.01), p(a + (sign * tau) / 16, 0.859, 0.01), r * 0.046);
    }
  }
  b.dot(candle, x, y, z + 0.04, r * 0.12);
}
function barrel(b: Masonry, x: number, z: number, r = 0.207) {
  b.round(wood, x, 0.27, z, r, 0.51, 0.96, 10);
  b.round(0x78504a, x, 0.54, z, r * 0.87, 0.033, 1, 9);
  for (const y of [0.128, 0.43]) b.round(iron, x, y, z, r * 1.04, 0.053, 1, 10);
}
export function structure(kind: Kind, s: number) {
  const b = new Masonry();
  b.bevelFrom = 0.27;
  if (kind === "keep") {
    b.block(iron, 0, 0.16, 0, 3.54, 0.324, 2.733);
    b.block(stone, 0, 0.88, 0, 3.22, 1.331, 2.39);
    for (let j = 0; j < 8; j++)
      for (let i = -5; i <= 5; i++)
        b.block(
          basalt[(i + 7 + j * 3) % 6],
          i * 0.262 + (j % 2) * 0.128,
          0.382 + j * 0.159,
          1.205,
          0.257,
          0.152,
          0.094,
        );
    for (const sign of [-1, 1]) {
      tower(b, 1.4 * sign, -0.924, 2.295, 0.419, s);
      tower(b, 1.4 * sign, 1.031, 1.968, 0.438, s);
      b.standard(sign * 0.887, 1.71, 1.294, 0.381, 1.106, s);
      b.brazier(sign * 0.814, 0.21, 1.673, 0.168, s);
      b.round(iron, sign * 0.814, 0.106, 1.673, 0.183, 0.21);
    }
    roofHouse(b, 0, -0.191, 1.82, 1.433, 2.165, s);
    // Chapel front and the rose above the vaulted gate.
    b.block(iron, 0, 1.865, 0.891, 1.41, 1.019, 0.41);
    for (let j = 0; j < 8; j++) b.block(stone, 0, 2.384 + j * 0.083, 1.025, 1.43 - j * 0.171, 0.09, 0.19);
    rose(b, 0, 2.135, 1.149, s, 0.424);
    for (const sign of [-1, 1]) {
      b.beam(ash, v(0, 3.129, 1.118), v(sign * 0.843, 2.308, 1.118), 0.055, 7);
      b.block(ash, sign * 0.687, 1.869, 1.14, 0.134, 1.334, 0.165);
      b.finial(sign * 0.687, 2.501, 1.14, 0.111, 0.747);
    }
    portal(b, 0, 0.24, 1.281, 1.035, 1.187, s);
    tower(b, -0.421, -0.655, 2.824, 0.448, s);
  } else if (kind === "tower") {
    tower(b, 0, 0, 1.956, 0.57, s);
    b.standard(0, 1.291, 0.602, 0.43, 0.861, s);
  } else if (kind === "barracks") {
    roofHouse(b, 0, -0.136, 2.346, 1.61, 1.299, s);
    tower(b, -1.053, -0.437, 1.72, 0.34, s);
    for (const dir of [-1, 1]) {
      const x = dir * 0.943;
      b.block(beam, x, 0.535, 1.02, 0.087, 1.121, 0.105);
      b.standard(x, 1.085, 1.084, 0.428, 0.792, s);
      b.finial(x, 1.076, 1.02, 0.074, 0.271);
    }
    for (let k = 0; k < 3; k++) barrel(b, 1.317, 0.733 - k * 0.41, 0.169);
    b.block(fold[s], 0, 0.067, 1.39, 0.608, 0.023, 0.738);
    b.brazier(0.586, 0, 1.269, 0.142, s);
  } else if (kind === "farm") {
    roofHouse(b, -0.2, 0, 1.53, 1.261, 1.05, s);
    b.round(stone, 0.693, 0.67, -0.39, 0.373, 1.361, 1, 12);
    b.finial(0.693, 1.265, -0.39, 0.405, 1.116);
    barrel(b, 0.83, 0.496);
    for (let j = 0; j < 3; j++)
      b.block(j % 2 ? sand : 0x705038, -1.1, 0.194 + 0.266 * j, 0.625, 0.535, 0.295, 0.46, j * 0.26);
  } else if (kind === "mine") {
    const rand = dice(145);
    for (let i = 0; i < 32; i++) {
      const a = i * 2.39,
        d = 0.2 + rand() * 1.23;
      b.crag(
        [0x403842, 0x56545b, 0x393843, 0x6a6061][i % 4],
        Math.sin(a) * d,
        0.48 + (1.35 - d) * 0.61,
        Math.cos(a) * d - 0.154,
        0.434 + rand() * 0.223,
        0.617,
        0.543,
        a,
      );
    }
    // Faults in the rock, broken by narrow seams of exposed ore.
    for (let i = 0; i < 38; i++) {
      const a = i * 2.399,
        d = rand() * 1.281;
      const x = Math.sin(a) * d,
        z = Math.cos(a) * d - 0.13;
      const y = 1.023 + (1.33 - d) * 0.634;
      b.crag(i % 2 ? stone : iron, x, y, z, 0.27, 0.325 + rand() * 0.21, 0.301, a);
      b.crag(i % 3 ? gold : bronze, x + 0.084, y + 0.298, z + 0.126, 0.091, 0.119, 0.162, a);
    }
    for (const dir of [-1, 1]) {
      const x = dir * 0.56;
      b.beam(wood, v(x, 0.836, 1.444), v(0, 1.844, 1.359), 0.104, 6);
      b.beam(iron, v(x * 1.41, 1.26, 1.407), v(0, 1.86, 1.36), 0.082, 6);
      for (let j = 0; j < 4; j++) b.round(iron, x, 0.156 + 0.324 * j, 1.379, 0.143, 0.066, 1, 8);
      b.beam(iron, v(x, 1.337, 1.545), v(x, 0.98, 1.545), 0.017, 5);
      b.round(candle, x, 0.87, 1.548, 0.061, 0.215, 1, 6);
      for (const y of [0.741, 0.993]) b.round(iron, x, y, 1.548, 0.093, 0.069, 1, 6);
    }
    b.block(iron, 0, 1.477, 1.51, 0.381, 0.381, 0.097, 0, 0, Math.PI / 4);
    b.block(gold, 0, 1.477, 1.57, 0.246, 0.246, 0.049, 0, 0, Math.PI / 4);
    b.block(0x261a21, 0, 0.58, 1.078, 1, 1.16, 0.551);
    for (const sign of [-1, 1]) {
      b.block(beam, 0.546 * sign, 0.569, 1.37, 0.154, 1.3, 0.231);
      b.block(iron, 0.269 * sign, 0.08, 1.765, 0.057, 0.089, 1.09);
      b.block(gold, 0.549 * sign, 0.738, 1.49, 0.156, 0.188, 0.086);
    }
    for (let i = 0; i < 5; i++) b.block(wood, 0, 0.042, 1.37 + i * 0.222, 0.792, 0.083, 0.122);
    b.block(wood, 0, 1.241, 1.39, 1.55, 0.222, 0.227);
    b.brazier(-0.997, 0, 1.214, 0.172);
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
        i % 2 ? candle : gold,
        rand() * 0.543 - 0.268,
        0.514 + rand() * 0.104,
        1.833 + rand() * 0.294,
        0.11,
        0.119,
        0.1,
        i,
      );
  } else {
    roofHouse(b, -0.185, -0.118, 1.41, 1.061, 0.942, 0);
    for (let j = 0; j < 3; j++)
      for (let k = 0; k < 3 - j; k++) {
        const z = 0.9 - 0.29 * (k + j * 0.5);
        b.beam(wood, v(0.27, 0.161 + 0.248 * j, z), v(1.43, 0.161 + 0.248 * j, z), 0.155, 10);
        b.beam(sand, v(1.417, 0.161 + 0.248 * j, z), v(1.455, 0.161 + 0.248 * j, z), 0.12, 9);
      }
    barrel(b, -1, 0.621);
  }
  return b.build();
}
const steel = 0x9a9ba7;
export function figure(kind: Kind, s: number) {
  const b = new Masonry(),
    guard = kind === "guard",
    sage = kind === "sage",
    // Settlers wear homespun under a crimson hood. Only soldiers carry full colours.
    plain = kind === "worker",
    cloth = plain ? 0x74543f : colors[s],
    lining = plain ? 0x4a332e : fold[s];
  const tags = regionTags(b);
  const rim = s === 1 ? 0xd9a46c : 0xd9e6f4;
  // Pleats flare away from the back and break into separate tails at the hem.
  const mantle = (j: number, t: number) => {
    const a = (j / 24 - 0.5) * Math.PI * 1.36;
    const r = 0.205 + 0.21 * t + 0.024 * Math.cos(j * Math.PI);
    return v(r * Math.sin(a), 1.279 - t * (1.166 - 0.043 * (j % 4)), -r * Math.cos(a) - 0.196 * t);
  };
  for (let i = 0; i < 24; i++)
    for (let j = 0; j < 6; j++) {
      const k = j / 6,
        q = (j + 1) / 6;
      b.face(
        j === 5 && i % 3 === 0 ? bronze : i % 2 ? lining : cloth,
        mantle(i, k),
        mantle(i + 1, k),
        mantle(i + 1, q),
        mantle(i, q),
      );
      tags.finish(j < 3 ? "Back" : "Lower body");
    }
  for (let j = 0; j < 6; j++)
    b.round(j % 2 ? iron : stone, 0, 0.617 + j * 0.095, 0, 0.179 + 0.017 * Math.abs(j - 2), 0.135, 0.91, 12);
  b.round(black, 0, 0.807, 0, 0.218, 0.088, 1, 16);
  b.block(rim, 0, 0.809, 0.22, 0.102, 0.069, 0.036);
  tags.finish("Torso");
  for (const dir of [-1, 1]) {
    // The Warden's right arm moves separately from the armoured torso.
    if (!guard || dir < 0) {
      b.beam(iron, v(dir * 0.231, 1.14, 0), v(dir * 0.319, 0.862, 0.066), 0.084, 8);
      b.beam(iron, v(dir * 0.319, 0.862, 0.066), v(dir * 0.267, 0.809, 0.196), 0.071, 8);
      b.dot(stone, dir * 0.289, 0.812, 0.189, 0.081, 0.099, 0.075);
    }
    tags.finish(dir < 0 ? "Left shoulder" : "Right shoulder");
    if (guard) {
      for (let j = 0; j < 3; j++) {
        const x = dir * (0.286 - j * 0.024),
          y = 1.018 + 0.079 * j;
        b.round(j === 2 ? steel : stone, x, y, 0, 0.15 + j * 0.012, 0.127, 0.65, 9);
        b.round(rim, x, y - 0.048, 0, 0.158 + j * 0.012, 0.028, 1, 9);
      }
      b.finial(dir * 0.316, 1.21, 0.007, 0.054, 0.21);
      tags.finish(dir < 0 ? "Left shoulder" : "Right shoulder");
      b.block(cloth, dir * 0.07, 0.57, 0.232, 0.124, 0.502, 0.029);
      b.block(rim, dir * 0.119, 0.57, 0.252, 0.016, 0.507, 0.015);
      tags.finish("Lower body");
    } else {
      b.dot(cloth, dir * 0.226, 1.12, -0.009, 0.136, 0.152, 0.173);
      b.round(lining, dir * 0.286, 0.93, 0.051, 0.121, 0.254, 0.78, 9);
      tags.finish(dir < 0 ? "Left shoulder" : "Right shoulder");
    }
  }
  b.round(black, 0, 1.269, 0, 0.139, 0.197, 1, 12);
  tags.finish("Torso");
  if (guard) {
    // Fluted great helm and brass-edged kite shield.
    b.round(iron, 0, 1.449, 0, 0.157, 0.315, 1.15, 12);
    b.round(steel, 0, 1.676, 0, 0.193, 0.195, 0.211, 12);
    b.round(rim, 0, 1.585, 0, 0.204, 0.039, 1, 12);
    for (const dir of [-1, 1]) {
      b.block(steel, dir * 0.092, 1.402, 0.132, 0.145, 0.186, 0.087, dir * 0.445);
      b.block(blood, dir * 0.081, 1.526, 0.183, 0.105, 0.022, 0.021);
      b.beam(bronze, v(dir * 0.17, 1.536, 0), v(dir * 0.263, 1.761, -0.069), 0.032, 8);
      b.finial(dir * 0.263, 1.74, -0.069, 0.036, 0.139);
    }
    b.block(rim, 0, 1.508, 0.197, 0.038, 0.265, 0.042);
    for (let j = 0; j < 7; j++)
      b.dot(j % 2 ? cloth : lining, 0, 1.769 + 0.078 * Math.sin(j * 0.68), -0.079 * j, 0.054, 0.108, 0.098);
    tags.finish("Helm");
    const p = (u: number, t: number) => v(-0.324 + 0.279 * u, 0.348 + t * 0.908, 0.364 - 0.087 * Math.abs(u));
    for (const dir of [-1, 1]) {
      const a = p(0, 0),
        c = p(dir, 0.414),
        d = p(dir, 0.859),
        e = p(0, 1);
      b.face(dir < 0 ? lining : cloth, a, c, d, e);
      b.beam(rim, a, c, 0.026);
      b.beam(rim, c, d, 0.026);
      b.beam(rim, d, e, 0.026);
      b.beam(rim, p(0, 0.333), p(dir * 0.478, 0.561), 0.026);
      b.beam(rim, p(dir * 0.478, 0.561), p(0, 0.791), 0.026);
    }
    b.beam(rim, p(0, 0.202), p(0, 0.907), 0.022);
    b.dot(s === 1 ? blood : frost, -0.324, 0.868, 0.388, 0.058);
    tags.finish("Shield");
  } else {
    b.round(lining, 0, 0.393, 0, 0.298, 0.69, 0.693, 12);
    b.round(black, 0, 0.079, 0, 0.324, 0.092, 0.962, 12);
    for (let i = 0; i < 12; i++) {
      const a = (tau * i) / 12;
      b.beam(
        i === 0 ? rim : cloth,
        v(0.294 * Math.sin(a), 0.13, 0.294 * Math.cos(a)),
        v(0.174 * Math.sin(a), 0.747, 0.174 * Math.cos(a)),
        0.03,
      );
    }
    tags.finish("Lower body");
    b.dot(plain ? colors[s] : lining, 0, 1.415, -0.045, 0.216, 0.263, 0.222);
    b.round(plain ? colors[s] : cloth, 0, 1.615, -0.052, 0.179, 0.213, 0.023, 10);
    b.dot(black, 0, 1.399, 0.103, 0.155, 0.196, 0.134);
    for (const dir of [-1, 1]) {
      b.beam(sage ? rim : wood, v(0, 1.63, 0.151), v(dir * 0.18, 1.355, 0.159), 0.029);
      b.dot(sage ? candle : bronze, dir * 0.063, 1.413, 0.232, 0.03, 0.017, 0.021);
    }
    tags.finish("Hood");
    if (sage) {
      b.beam(iron, v(0.326, 0.047, 0.19), v(0.371, 1.618, 0.19), 0.034);
      b.dot(s === 1 ? blood : frost, 0.371, 1.729, 0.189, 0.085, 0.134, 0.085);
      for (const dir of [-1, 1]) {
        b.beam(bronze, v(0.371, 1.469, 0.19), v(0.371 + dir * 0.152, 1.719, 0.19), 0.024);
        b.finial(0.371 + dir * 0.152, 1.71, 0.19, 0.035, 0.231);
      }
    } else {
      b.block(wood, 0, 0.93, -0.292, 0.411, 0.527, 0.247);
      for (const dir of [-1, 1]) b.block(bronze, dir * 0.123, 0.935, -0.431, 0.04, 0.528, 0.032);
      b.block(gold, 0, 1.046, 0.237, 0.152, 0.133, 0.061, 0, 0, 0.78);
    }
  }
  const m = b.build();
  tags.attach(m.geometry);
  m.material.roughness = 0.54;
  return m;
}
export function boots() {
  const b = new Masonry();
  b.round(black, 0, 0.344, 0, 0.089, 0.51, 0.91, 9);
  for (let j = 0; j < 4; j++)
    b.round(j % 2 ? stone : iron, 0, 0.15 + 0.076 * j, 0, 0.082 + j * 0.006, 0.096, 1.042, 10);
  b.dot(ash, 0, 0.438, 0.073, 0.105, 0.14, 0.077);
  b.block(iron, 0, 0.072, 0.062, 0.157, 0.144, 0.271);
  return b.build();
}

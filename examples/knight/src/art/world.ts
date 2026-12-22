// The courtyard and everything behind it, painted in code: three skies for the hours of the vigil,
// the hills and the old castle, one long ruined wall with its gate and broken arches, the flagged
// floor with the order's sun set into it, and the props that stand on it.

import { type Painter, defineVariants, mix } from "@blackiron-studio/engine/art";
import { ARENA, ARCHES, FLOOR_TOP, HORIZON, TORCH_X, WALL_H } from "../layout.ts";
import { Model } from "./model.ts";
import { type Material, Relief, bayer, clamp, defineRelief, definePixels, fbm, hash, masonry, smooth, vnoise } from "./relief.ts";

const INK = "#0d0916";
export const STONE: Material = { ramp: ["#1c1830", "#302b4a", "#494565", "#67607f", "#8b8299", "#b5a9b3", "#e2d6cd"] };
const MORTAR: Material = { ramp: ["#120e20", "#1c1730", "#282340", "#353051"] };
const MOSS: Material = { ramp: ["#161d28", "#23343c", "#36504a", "#547054", "#80955f"] };
const GOLD: Material = { ramp: ["#2a1826", "#573230", "#8f5d38", "#c69248", "#f0cc7a"], gloss: 0.12 };
const WATER: Material = { ramp: ["#1a1836", "#2b2a54", "#454a7c", "#7480b0"], flat: true };
const DARK: Material = { ramp: ["#0a0714", "#130e20", "#1d162e"], flat: true };
const WOOD: Material = { ramp: ["#150e18", "#2c1e28", "#4c3534", "#745141", "#a0774f"] };
const IRON: Material = { ramp: ["#0f0c18", "#211e30", "#3a3950", "#5d5f7c", "#8d92ac"], gloss: 0.2 };
const MATS = [STONE, MORTAR, MOSS, GOLD, WATER, DARK, WOOD, IRON];
const ST = 0, MO = 1, MS = 2, GO = 3, WA = 4, DK = 5, WD = 6, IR = 7;

// --- Sky ---------------------------------------------------------------------------------------

/** Skies are 64 pixels wide and repeat; they start 130 above the arena so a tall screen is covered. */
export const SKY_TOP = -130;
const SKY_H = FLOOR_TOP - SKY_TOP;
const skies: Record<string, [number, string][]> = {
  dusk: [[0, "#120f2c"], [0.22, "#211a48"], [0.4, "#3d2563"], [0.54, "#663374"], [0.66, "#9a4675"], [0.76, "#cf6168"], [0.85, "#ee8c5c"], [0.92, "#ffbd70"], [1, "#ffdc96"]],
  night: [[0, "#070817"], [0.25, "#0d1129"], [0.45, "#161e42"], [0.62, "#232f60"], [0.76, "#37477c"], [0.87, "#546796"], [0.95, "#7c8bb0"], [1, "#9aa4c0"]],
  dawn: [[0, "#26305f"], [0.25, "#45508a"], [0.45, "#7a76a8"], [0.6, "#b58fae"], [0.74, "#e6a79c"], [0.86, "#ffc994"], [0.94, "#ffe6ae"], [1, "#fff4cc"]],
};
for (const [name, stops] of Object.entries(skies)) {
  definePixels(`sky.${name}`, 64, SKY_H, [0, 0], (p) => {
    const horizon = HORIZON - SKY_TOP;
    const at = (t: number): string => {
      let i = 0;
      while (i < stops.length - 2 && stops[i + 1][0] < t) i++;
      const [a, ca] = stops[i];
      const [b, cb] = stops[i + 1];
      return mix(ca, cb, clamp((t - a) / (b - a)));
    };
    // 26 flat bands with a dithered seam between them.
    const N = 26;
    for (let y = 0; y < SKY_H; y++) for (let x = 0; x < 64; x++) p.px(x, y, at(clamp(Math.floor(clamp(y / horizon) * N + bayer(x, y) * 0.95 + 0.5) / N)));
  });
}

/** The moon: a disc with seas and a lit limb. */
definePixels("moon", 60, 60, [0.5, 0.5], (p) => {
  const c = ["#a898b4", "#c4b4bf", "#dccfca", "#efe4d4"];
  for (let y = 0; y < 60; y++) {
    for (let x = 0; x < 60; x++) {
      const dx = (x - 29.5) / 27;
      const dy = (y - 29.5) / 27;
      const d = dx * dx + dy * dy;
      if (d > 1) continue;
      const sea = fbm(x * 0.085 + 3, y * 0.085 + 8, 4);
      const t = 0.92 - d * 0.28 - (dx - dy) * 0.12 - (sea > 0.54 ? 0.3 : sea > 0.47 ? 0.16 : 0);
      p.px(x, y, c[clamp(Math.floor(t * 4 + bayer(x, y) * 0.5), 0, 3)]);
    }
  }
});

/** Long flat clouds, lit from below by the horizon. Drawn tinted, so grey levels carry the light. */
defineVariants("cloud", 4, { w: 220, h: 34, style: "none", origin: [0.5, 0.5] }, (p, { index }) => {
  for (let x = 0; x < 220; x++) {
    const env = Math.sin((x / 219) * Math.PI) ** 0.7;
    const top = 15 - env * (4 + 11 * fbm(x * 0.05, index * 7, 2));
    const bot = 15 + env * (2 + 9 * fbm(x * 0.035 + 50, index * 5, 3));
    for (let y = Math.round(top); y <= bot; y++) {
      const t = (y - top) / Math.max(1, bot - top);
      const wisp = fbm(x * 0.045, y * 0.28 + index * 9, 6);
      if (wisp < 0.36 - env * 0.12) continue;
      const v = t > 0.8 ? 1 : t > 0.52 + bayer(x, y) * 0.2 ? 0.8 : t > 0.25 ? 0.62 : 0.5;
      const g = Math.round(v * 255);
      p.px(x, y, (g << 16) | (g << 8) | g);
    }
  }
});

// --- Distance ----------------------------------------------------------------------------------

const ridge = (name: string, w: number, h: number, seed: number, rough: number, cols: string[], snow = false) =>
  definePixels(name, w, h, [0, 1], (p) => {
    const top = (x: number) => {
      const a = (x / w) * Math.PI * 2;
      // Sums of whole waves, so the strip repeats without a seam.
      const s = Math.sin(a * 2 + seed) * 0.32 + Math.sin(a * 5 + seed * 2.1) * 0.22 + Math.abs(Math.sin(a * 4.5 + seed)) * 0.3 + Math.sin(a * 13 + seed * 3) * 0.09 * rough + Math.sin(a * 31 + seed) * 0.045 * rough;
      return h * (0.52 - s * 0.42);
    };
    for (let x = 0; x < w; x++) {
      const t0 = top(x);
      const slope = top((x + 3) % w) - top((x - 3 + w) % w);
      for (let y = Math.max(0, Math.round(t0)); y < h; y++) {
        const d = y - t0;
        const face = slope + (vnoise(x * 0.16 + y * 0.09, y * 0.1, seed) - 0.5) * 9;
        let k = face < -1.5 ? 2 : face < 2.5 ? 1 : 0;
        if (snow && d < 5 + vnoise(x * 0.3, 1, seed) * 9 && face < 1.5) k = 3;
        // Haze gathers at the foot.
        const haze = smooth(0.45, 1, y / h) * 3 + bayer(x, y) * 0.8;
        p.px(x, y, haze > 1.2 ? cols[haze > 2.2 ? 5 : 4] : cols[k]);
      }
    }
  });
ridge("ridge.far", 512, 96, 1.7, 1, ["#7a4a80", "#935a8a", "#b26e8e", "#e0a0a0", "#b4708c", "#cc8490"], true);
ridge("ridge.mid", 512, 80, 4.2, 0.6, ["#472e62", "#563870", "#6b467c", "#6b467c", "#6a4478", "#80527e"]);

/** Pines on the near hill. */
definePixels("pines", 512, 74, [0, 1], (p) => {
  const cols = ["#1b1534", "#271d44", "#362754"];
  const ground = (x: number) => 44 + Math.sin((x / 512) * Math.PI * 4 + 1) * 7 + Math.sin((x / 512) * Math.PI * 10) * 3;
  for (let x = 0; x < 512; x++) for (let y = Math.round(ground(x)); y < 74; y++) p.px(x, y, cols[y - ground(x) < 3 ? 1 : 0]);
  for (let i = 0; i < 74; i++) {
    const x0 = Math.floor((i / 74) * 512 + hash(i, 2) * 6);
    const hgt = 14 + Math.floor(hash(i, 5) * 22);
    const base = Math.round(ground(x0)) + 5;
    for (let k = 0; k < hgt; k++) {
      const tier = k % 6;
      const half = Math.round((k / hgt) * hgt * 0.2 + tier * 0.5);
      for (let q = -half; q <= half; q++) p.px((x0 + q + 512) % 512, base - hgt + k, cols[q < -half * 0.3 ? 2 : q < half * 0.5 ? 1 : 0]);
    }
  }
});

/** The castle that fell: towers, a keep, a few windows still burning. */
definePixels("castle", 250, 190, [0.5, 1], (p) => {
  const c = ["#2a1c48", "#3a2759", "#4e346a", "#6b4579", "#9a5f80"];
  const tower = (x: number, w: number, top: number, roof: number, lean = 0) => {
    for (let y = top; y < 190; y++) {
      const flare = y < top + 7 ? 2 : 0;
      for (let q = -flare; q < w + flare; q++) {
        const u = q / w;
        if (y < top + 3 && (q + flare) % 5 > 2) continue;
        const brick = hash(Math.floor((x + q) / 4), Math.floor(y / 3), 3) > 0.86 ? 1 : 0;
        p.px(x + q, y, c[clamp((u < 0.16 ? 1 : u < 0.62 ? 0 : u < 0.88 ? 2 : 4) + brick, 0, 4)]);
      }
    }
    for (let k = 0; k < roof; k++) {
      const half = ((k + 1) / roof) * (w / 2 + 3);
      const cx = x + w / 2 + ((roof - k) / roof) * lean;
      for (let q = Math.floor(-half); q <= half; q++) p.px(cx + q, top - roof + k, c[q / half > 0.72 ? 4 : q / half > 0.2 ? 2 : k % 4 === 3 ? 1 : 0]);
    }
  };
  const wall = (x0: number, x1: number, top: number) => {
    for (let x = x0; x < x1; x++) for (let y = top + ((x >> 2) % 2 ? 0 : 4); y < 190; y++) p.px(x, y, c[y < top + 6 ? 3 : hash(x >> 2, Math.floor(y / 3), 8) > 0.85 ? 1 : 0]);
  };
  tower(118, 17, 42, 30);
  tower(92, 13, 78, 22);
  wall(60, 190, 118);
  tower(140, 24, 74, 34);
  tower(66, 18, 92, 26);
  tower(172, 16, 104, 0);
  tower(40, 15, 128, 20);
  wall(20, 236, 146);
  tower(208, 17, 122, 24, 3);
  tower(12, 13, 150, 12);
  // The broken tower's bite.
  for (let y = 96; y < 118; y++) for (let x = 170; x < 192; x++) if (x - 170 > (y - 96) * 1.1 + vnoise(x * 0.4, y * 0.4, 2) * 8 - 3) p.data.fill(0, (y * 250 + x) * 4, (y * 250 + x) * 4 + 4);
  // Mist takes its feet.
  for (let y = 150; y < 190; y++) for (let x = 0; x < 250; x++) if (p.opaque(x, y) && (y - 150) / 40 + bayer(x, y) * 0.5 > 0.45) p.px(x, y, (y - 150) / 40 + bayer(x, y) * 0.4 > 0.8 ? "#6a4478" : "#54386c");
});
/** Its lit windows, drawn apart so they can glow. */
export const WINDOWS: [number, number][] = [[125, 60], [127, 88], [149, 92], [156, 108], [150, 126], [73, 108], [98, 96], [214, 138], [46, 142], [112, 132], [185, 134]];

// --- Wall --------------------------------------------------------------------------------------

/** Signed distance to a pointed arch: negative inside the opening. */
function archDistance(a: (typeof ARCHES)[number], x: number, y: number): number {
  const spring = FLOOR_TOP - a.spring;
  if (y >= spring) return Math.abs(x + 0.5 - a.x) - a.half;
  const R = a.half * 2;
  return Math.max(Math.hypot(x + 0.5 - (a.x + a.half), y - spring), Math.hypot(x + 0.5 - (a.x - a.half), y - spring)) - R;
}

const wallTop = (x: number): number => {
  // Towers close both ends, the curtain wall dips where it fell.
  const edge = Math.min(x, ARENA.w - x);
  if (edge < 74) return 14 + (Math.floor(edge / 9) % 2 ? 0 : 9);
  let y = 66 + (Math.floor(x / 11) % 2 ? 0 : 9);
  const fall = (cx: number, w: number, depth: number) => {
    const d = Math.abs(x - cx) / w;
    if (d < 1) y = Math.max(y, 66 + (1 - d ** 1.7) * depth + (vnoise(x * 0.16, cx, 3) - 0.5) * 22);
  };
  fall(742, 96, 122);
  fall(258, 42, 42);
  fall(604, 26, 26);
  return Math.floor(y / 5) * 5 + (hash(Math.floor(x / 7), 1) > 0.5 ? 2 : 0);
};

export const WALL_TOP = FLOOR_TOP - WALL_H;
function buildWall(): Relief {
  const r = new Relief(ARENA.w, WALL_H + 6);
  const W = (y: number) => y + WALL_TOP;
  const open = (x: number, y: number): boolean => {
    for (const a of ARCHES) if (Math.abs(x - a.x) < a.half + 1 && archDistance(a, x, W(y)) < 0) return true;
    return false;
  };
  const solid = (x: number, y: number): boolean => W(y) >= wallTop(x) && !open(x, y);
  const foot = (x: number, y: number) => {
    const edge = Math.min(x, ARENA.w - x);
    return (edge < 74 ? 0.02 : 0) - smooth(FLOOR_TOP - 30, FLOOR_TOP + 4, W(y)) * 0.16 + (fbm(x * 0.018, y * 0.03, 21) - 0.5) * 0.26 - (W(y) < wallTop(x) + 2 ? -0.14 : 0);
  };
  const mossAt = (x: number, y: number) => 0.3 + smooth(FLOOR_TOP - 34, FLOOR_TOP, W(y)) * 0.2 + smooth(16, 0, W(y) - wallTop(x)) * 0.22 + (fbm(x * 0.012, 3, 8) - 0.5) * 0.35;
  masonry(r, 0, 0, ARENA.w, WALL_H + 6, solid, { rowH: 10, minW: 13, maxW: 25, seed: 5, stone: ST, mortar: MO, moss: MS, mossAt, tone: foot });

  // Dressed stones around every opening.
  for (const a of ARCHES) {
    const spring = FLOOR_TOP - a.spring;
    for (let y = 0; y < WALL_H + 6; y++) {
      for (let x = Math.floor(a.x - a.half - 14); x < a.x + a.half + 14; x++) {
        const wy = W(y);
        const d = archDistance(a, x, wy);
        if (d < 0 || d > 11 || !r.has(x, y)) continue;
        const side = x < a.x ? -1 : 1;
        const run = wy >= spring ? wy - spring : -Math.atan2(spring - wy, Math.abs(x - (a.x - side * a.half))) * a.half * 2;
        const id = Math.floor(run / 10);
        const fy = run - id * 10;
        const joint = fy < 1 || d > 10;
        const cut = d < 2;
        r.set(x, y, joint ? MO : ST, joint ? 1.5 : 3.4 + hash(id, side, a.x) * 0.6 - (cut ? 1.6 : 0), joint ? 0 : 0.12 + (hash(id, side, a.x + 1) - 0.5) * 0.16 + (cut ? -0.18 : 0) - smooth(FLOOR_TOP - 24, FLOOR_TOP, wy) * 0.12);
      }
    }
    // Inside the reveal: a thin dark thickness on the left, so the wall has depth.
    for (let y = 0; y < WALL_H; y++) for (let x = Math.floor(a.x - a.half); x < a.x + a.half; x++) {
      const d = archDistance(a, x, W(y));
      if (d < 0 && d > -6 && x < a.x && W(y) > wallTop(x) && !r.has(x, y)) r.set(x, y, Math.floor(W(y) / 10) !== Math.floor((W(y) + 1) / 10) ? MO : ST, 0, -0.26);
    }
  }
  // Buttresses carry the torches.
  for (const bx of TORCH_X) {
    const top = Math.max(WALL_TOP + 40, 84);
    masonry(r, bx - 11, top - WALL_TOP, bx + 11, WALL_H + 6, (x, y) => (W(y) > FLOOR_TOP - 16 || Math.abs(x - bx) < 9) && W(y) >= wallTop(x), { rowH: 12, minW: 10, maxW: 13, seed: bx, stone: ST, mortar: MO, moss: MS, mossAt: (_x, y) => 0.24 + smooth(FLOOR_TOP - 24, FLOOR_TOP, W(y)) * 0.25, tone: (x, y) => 0.1 + (x < bx - 6 ? 0.1 : x > bx + 5 ? -0.16 : 0) - (W(y) > FLOOR_TOP - 16 ? 0.02 : 0) });
    for (let x = bx - 12; x < bx + 12; x++) for (let y = 0; y < 5; y++) if (W(top - WALL_TOP) >= wallTop(x)) r.set(x, top - WALL_TOP + y, ST, 4 - y * 0.4, y === 0 ? 0.36 : y > 3 ? -0.25 : 0.16);
  }
  // Drip stains and cracks.
  for (let i = 0; i < 26; i++) {
    let x = hash(i, 1, 4) * ARENA.w;
    let y = wallTop(Math.floor(x)) - WALL_TOP + hash(i, 2, 4) * 30;
    for (let k = 0; k < 26 + hash(i, 3) * 40; k++) {
      r.carve(Math.round(x), Math.round(y), 1.4, -0.3);
      x += (hash(i, k, 5) - 0.5) * 2.2;
      y += 0.5 + hash(i, k, 6);
    }
  }
  // Ivy, falling from the top in ropes.
  for (let i = 0; i < 46; i++) {
    const x0 = 20 + hash(i, 7) * (ARENA.w - 40);
    if (vnoise(x0 * 0.013, 5, 2) < 0.42) continue;
    const len = 22 + hash(i, 8) * 78;
    let x = x0;
    const y0 = wallTop(Math.floor(x0)) - WALL_TOP - 2;
    for (let k = 0; k < len; k++) {
      x += (vnoise(k * 0.2, i, 9) - 0.5) * 1.6;
      const wide = 1 + (1 - k / len) * 4.5 * hash(i, 9);
      for (let q = -wide; q <= wide; q++) {
        const X = Math.round(x + q);
        const Y = Math.round(y0 + k);
        if (!r.has(X, Y) && !(k < 6 && r.has(X, Y + 6 - k))) continue;
        if (hash(X >> 1, Y >> 1, i) > 0.62) continue;
        r.set(X, Y, MS, 4 + hash(X, Y) * 2.4, -0.06 + (hash(X >> 1, Y >> 1, 3) - 0.35) * 0.55);
      }
    }
  }
  return r;
}
let wallCache: ReturnType<Relief["finish"]> | null = null;
const wall = () => (wallCache ??= buildWall().finish(MATS, { dither: 0.25, contrast: 0.5, steep: 0.55, outline: INK }));
/** Cut in pieces so what is off screen is not drawn, and the atlas stays square. */
export const WALL_PIECES = 4;
for (let i = 0; i < WALL_PIECES; i++) {
  const w = ARENA.w / WALL_PIECES;
  defineRelief(`wall.${i}`, w, WALL_H + 6, [0, 0], () => cut(wall(), i * w, 0, w, WALL_H + 6));
}

function cut(b: ReturnType<Relief["finish"]>, x: number, y: number, w: number, h: number): ReturnType<Relief["finish"]> {
  const take = (p: Painter): Painter => {
    const o = new (p.constructor as typeof Painter)(w, h);
    for (let row = 0; row < h; row++) o.data.set(p.data.subarray(((y + row) * p.width + x) * 4, ((y + row) * p.width + x + w) * 4), row * w * 4);
    return o;
  };
  return { color: take(b.color), normal: take(b.normal) };
}

// --- Floor -------------------------------------------------------------------------------------

export const FLOOR_H = 168;
const ROWS = [8, 9, 11, 13, 15, 17, 19, 22, 25, 29];
function buildFloor(): Relief {
  const r = new Relief(ARENA.w, FLOOR_H);
  let y0 = 0;
  ROWS.forEach((rh, row) => {
    let x0 = -Math.floor(hash(row, 1, 9) * rh * 2);
    let k = 0;
    while (x0 < ARENA.w) {
      const w = Math.round(rh * (1.7 + hash(k, row, 12) * 1.5));
      const id = hash(k, row, 13);
      const broken = hash(k, row, 14) > 0.82;
      const slant = (hash(k, row, 15) - 0.5) * 0.5;
      for (let y = y0; y < y0 + rh; y++) {
        for (let x = x0; x < x0 + w; x++) {
          const fx = x - x0;
          const fy = y - y0;
          const g = fbm(x * 0.13, y * 0.24, 31);
          const e = Math.min(fx, w - 1 - fx, fy * 1.3, (rh - 1 - fy) * 1.3);
          const shade = -smooth(20, 0, y) * 0.3 + (fbm(x * 0.011, y * 0.02, 41) - 0.5) * 0.3;
          if (fx === 0 || fy === 0) {
            r.set(x, y, fbm(x * 0.06, y * 0.1, 51) > 0.5 ? MS : MO, -1.4, shade - 0.05);
            continue;
          }
          let z = Math.min(1, e * 0.6) + id * 0.5 + g * 0.9 + (fx / w) * slant;
          let t = shade + (id - 0.5) * 0.17 + (g - 0.5) * 0.24 + (fy === 1 ? 0.1 : 0);
          if (broken && Math.abs(fx - w * 0.5 - (fy - rh / 2) * (slant * 3 + 0.4) - (vnoise(y * 0.5, k, 3) - 0.5) * 5) < 0.8) {
            z -= 1.6;
            t -= 0.3;
          }
          if (fbm(x * 0.4, y * 0.55, 61) > 0.73) {
            z -= 0.6;
            t -= 0.1;
          }
          r.set(x, y, fbm(x * 0.045 + 7, y * 0.085, 71) > 0.69 && g > 0.46 ? MS : ST, z, t + 0.06);
        }
      }
      x0 += w;
      k++;
    }
    y0 += rh;
  });
  // The order's sun, set in worn bronze.
  const cx = ARENA.w / 2;
  const cy = 76;
  for (let y = cy - 46; y < cy + 46; y++) {
    for (let x = cx - 112; x < cx + 112; x++) {
      const u = (x + 0.5 - cx) / 108;
      const v = (y + 0.5 - cy) / 43;
      const d = Math.hypot(u, v);
      if (d > 1) continue;
      const a = Math.atan2(v, u);
      const wear = fbm(x * 0.09, y * 0.16, 81);
      const i = y * r.w + x;
      const ray = Math.abs(((a / (Math.PI * 2)) * 16 + 16.5) % 1 - 0.5) * 2;
      const long = Math.round((a / (Math.PI * 2)) * 16 + 16) % 2 === 0;
      const inRay = d > 0.4 && d < (long ? 0.86 : 0.7) && ray < 0.62 * (1 - (d - 0.4) / (long ? 0.5 : 0.36));
      const ring = (d > 0.93 && d < 0.985) || (d > 0.3 && d < 0.36) || d < 0.2;
      if ((ring || inRay) && wear < 0.66) {
        r.m[i] = GO;
        r.z[i] = 1.8 + wear * 0.5;
        r.tone[i] = -0.1 + (0.5 - wear) * 0.5;
      } else if (d < 0.985) {
        r.tone[i] -= 0.07;
      }
    }
  }
  // Rain left in the hollows.
  for (const [px, py, rx, ry] of PUDDLES) {
    for (let y = Math.floor(py - ry); y <= py + ry; y++) for (let x = Math.floor(px - rx); x <= px + rx; x++) {
      const d = Math.hypot((x - px) / rx, (y - py) / ry) + (fbm(x * 0.07, y * 0.16, 91) - 0.5) * 0.9;
      if (d < 0.78) r.set(x, y, WA, 0, -0.32 + smooth(0.2, 0.75, d) * 0.12 + (vnoise(x * 0.05, y * 0.5, 7) > 0.68 ? 0.2 : 0));
      else if (d < 0.86) r.carve(x, y, 0.8, -0.16);
    }
  }
  return r;
}
/** Puddles in floor space: centre and radii. */
export const PUDDLES: [number, number, number, number][] = [[212, 66, 54, 11], [372, 124, 66, 14], [704, 48, 48, 8], [812, 116, 62, 14], [590, 134, 40, 8], [96, 122, 40, 10]];
let floorCache: ReturnType<Relief["finish"]> | null = null;
const floor = () => (floorCache ??= buildFloor().finish(MATS, { dither: 0.25, contrast: 0.45, steep: 0.5, light: [-0.35, -0.5, 0.8] }));
for (let i = 0; i < WALL_PIECES; i++) {
  const w = ARENA.w / WALL_PIECES;
  defineRelief(`floor.${i}`, w, FLOOR_H, [0, 0], () => cut(floor(), i * w, 0, w, FLOOR_H));
}

// --- Gate --------------------------------------------------------------------------------------

/** The passage behind the gate, with the raised portcullis in its throat. */
definePixels("gate.dark", 92, 132, [0.5, 1], (p) => {
  const c = DARK.ramp;
  for (let y = 0; y < 132; y++) for (let x = 0; x < 92; x++) p.px(x, y, c[clamp(Math.floor(1.6 + Math.abs(x - 46) / 26 - y / 130 + bayer(x, y) * 0.7), 0, 2)]);
});
defineRelief("gate.bars", 92, 62, [0.5, 0], () => {
  const r = new Relief(92, 62);
  for (let x = 2; x < 90; x++) for (let y = 0; y < 62; y++) {
    const u = (x - 2) % 11;
    const v = (y + 4) % 14;
    const spike = y > 50 ? 1.6 - (y - 50) * 0.13 : 2;
    if (Math.abs(u - 5) <= spike && y < 61) r.set(x, y, IR, 2 - Math.abs(u - 5) * 0.7, 0);
    else if (v < 3 && y < 50) r.set(x, y, IR, 1 - v * 0.3, -0.06);
  }
  return r.finish(MATS, { outline: INK });
});

// --- Props -------------------------------------------------------------------------------------

/** A torch bracket: an iron cup on an arm. */
defineRelief("sconce", 18, 24, [0.5, 0.25], () => {
  const r = new Relief(18, 24);
  for (let y = 0; y < 24; y++) for (let x = 0; x < 18; x++) {
    const d = Math.abs(x - 8.5);
    if (y < 7 && d < 6.5 - y * 0.55) r.set(x, y, IR, 4 - d * 0.5, y === 0 ? 0.25 : y === 4 ? 0.15 : 0);
    else if (y >= 7 && y < 21 && d < 2) r.set(x, y, WD, 2 - d * 0.6, 0);
    else if (y > 14 && y < 18 && d < 4) r.set(x, y, IR, 2, 0);
  }
  return r.finish(MATS, { outline: INK });
});

/** A standing brazier. */
defineRelief("brazier", 40, 46, [0.5, 0.93], () => {
  const m = new Model(40, 46, 20, 42, 1, 0.4, 0.26);
  for (const a of [0.4, 2.5, 4.6]) m.limb([Math.cos(a) * 11, 0, Math.sin(a) * 11], [Math.cos(a) * 3, 22, Math.sin(a) * 3], 1.7, 1.5, { mat: IR });
  m.ball([0, 11, 0], [6.6, 1.2, 6.6], { mat: IR });
  m.ball([0, 31, 0], [14, 11, 14], { mat: IR, keep: (_x, y) => y < 0.06, paint: (x, y, z) => (y > -0.14 ? { mat: GO } : Math.abs(Math.sin(Math.atan2(z, x) * 4)) < 0.16 ? { mat: GO, tone: -0.1 } : null) });
  m.ball([0, 31, 0], [11, 3, 11], { mat: DK });
  return m.bake(MATS, INK);
});

/** Columns: one whole drum high, one snapped, one fallen. */
const column = (name: string, h: number, snapped: boolean) =>
  defineRelief(name, 52, h + 18, [0.5, (h + 8) / (h + 18)], () => {
    const r = new Relief(52, h + 18);
    const cx = 26;
    const H = h + 12;
    for (let x = 0; x < 52; x++) {
      for (let y = 0; y < h + 18; y++) {
        const base = y > H - 16;
        const half = base ? (y > H - 8 ? 21 : 18) : !snapped && y < 13 ? (y < 6 ? 20 : 17) : 14;
        const d = (x + 0.5 - cx) / half;
        if (Math.abs(d) > 1) continue;
        const curve = Math.sqrt(1 - d * d);
        if (y > H - 4 + curve * 6) continue;
        if (snapped && y < 9 + vnoise(x * 0.22, 3, h) * 14 - (d + 1) * 3) continue;
        const flute = base || (!snapped && y < 13) ? 0 : Math.cos(Math.asin(clamp(d, -1, 1)) * 7);
        const course = base ? (y === H - 16 || y === H - 8 ? 1 : 0) : (y + 5) % 23 === 0 ? 1 : 0;
        const g = fbm(x * 0.16, y * 0.14, h);
        const mossy = fbm(x * 0.1, y * 0.09 + 5, h + 2) > 0.62;
        r.set(x, y, course ? MO : mossy ? MS : ST, curve * 13 + flute * 0.55 + g * 1.2, -0.04 - Math.max(0, d) * 0.2 + (g - 0.5) * 0.2 + flute * 0.07);
      }
    }
    return r.finish(MATS, { outline: INK, contrast: 0.42, steep: 0.5, dither: 0.2 });
  });
column("column.tall", 176, false);
column("column.broken", 66, true);
column("column.stub", 30, true);
defineRelief("column.fallen", 112, 44, [0.5, 0.86], () => {
  const r = new Relief(112, 44);
  for (let x = 0; x < 112; x++) for (let y = 0; y < 44; y++) {
    const cy = 21 + x * 0.03;
    const d = (y + 0.5 - cy) / 15;
    if (Math.abs(d) > 1) continue;
    const c = Math.sqrt(1 - d * d);
    if (x < 5 + (1 - c) * 6 + vnoise(y * 0.3, 1, 5) * 6 || x > 100 + c * 7 - 2) continue;
    const end = x > 97 + c * 4;
    const flute = Math.cos(Math.asin(d) * 7);
    const g = fbm(x * 0.14, y * 0.16, 77);
    r.set(x, y, (x + 7) % 31 === 0 ? MO : fbm(x * 0.07, y * 0.1, 78) > 0.6 ? MS : ST, c * 13 + flute * 0.5 + g, 0.08 + (g - 0.5) * 0.2 + flute * 0.08 + (end ? 0.16 : 0));
  }
  return r.finish(MATS, { outline: INK, contrast: 0.45, steep: 0.5, dither: 0.2 });
});
/** Loose blocks: each shows its top and its front, chipped at the corners. */
for (let v = 0; v < 4; v++) {
  defineRelief(`rubble.${v}`, 54, 30, [0.5, 0.86], () => {
    const r = new Relief(54, 30);
    const blocks = Array.from({ length: 4 + (v % 3) }, (_, i) => ({ x: 8 + hash(i, v, 2) * 30, y: 15 + hash(i, v, 4) * 11, w: 8 + hash(i, v, 3) * 9, h: 4 + hash(i, v, 5) * 6, id: i }));
    blocks.sort((a, b) => a.y - b.y);
    for (const b of blocks) {
      const lid = 3 + Math.round(b.w * 0.16);
      const skew = (hash(b.id, v, 7) - 0.5) * 0.8;
      for (let y = Math.floor(b.y - b.h - lid); y <= b.y; y++) {
        const top = y < b.y - b.h;
        const sx = b.x + (top ? (b.y - b.h - y) * skew : 0);
        for (let x = Math.round(sx); x < Math.round(sx + b.w); x++) {
          const e = Math.min(x - sx, sx + b.w - 1 - x);
          if (e < 1 && (y > b.y - 1 || y < b.y - b.h - lid + 1)) continue;
          const g = fbm(x * 0.3, y * 0.3, v + b.id);
          const rim = Math.floor(b.y - b.h) === y;
          r.set(x, y, g > 0.62 && b.id % 2 ? MS : ST, b.id * 2 + g, (top ? 0.06 : -0.2) + (rim ? 0.14 : 0) + (g - 0.5) * 0.25 - (e < 1 ? 0.12 : 0));
        }
      }
    }
    return r.finish(MATS, { outline: INK, steep: 0.12 });
  });
}

/** A stone knight, sword point down, keeping the same watch. */
defineRelief("statue", 60, 122, [0.5, 116 / 122], () => {
  const m = new Model(60, 122, 30, 114, 1, 0.85, 0.12);
  const s = (tone = 0) => ({ mat: ST, tone, paint: (x: number, y: number, z: number) => (vnoise(x * 4 + 9, y * 4 + z * 3, 5) > 0.74 ? { mat: MS } : { tone: (vnoise(x * 5, y * 5 + z * 4, 6) - 0.5) * 0.25 }) });
  for (const [y, hgt, rad, tone] of [[4, 4, 20, -0.12], [14, 7, 15.5, -0.04], [23, 3, 18, 0.02]] as const) m.ball([0, y, 0], [rad, 40, rad], { ...s(tone), keep: (_x: number, v: number) => Math.abs(v) < hgt / 40 });
  for (const [y, rad] of [[8, 19.6], [26, 17.8]] as const) m.ball([0, y, 0], [rad, 1.2, rad], s(0.1));
  m.limb([0, 26, -5], [0, 46, -4], 5, 4.6, s(-0.1));
  m.limb([0, 26, 5], [0, 46, 4], 5, 4.6, s());
  m.ball([0, 48, 0], [10, 11, 10.5], { ...s(), keep: (_x: number, y: number) => y < 0.5 });
  m.ball([0, 62, 0], [10, 12, 11], s(0.04));
  m.ball([0, 72, -12], [6, 6, 6], s(-0.08));
  m.ball([0, 72, 12], [6.5, 6, 6], s(0.08));
  m.limb([0, 70, 12], [8, 58, 8], 3.6, 3.2, s(0.05));
  m.limb([8, 58, 8], [14, 60, 1], 3.2, 3, s(0.08));
  m.limb([0, 70, -12], [8, 58, -7], 3.6, 3.2, s(-0.08));
  m.limb([8, 58, -7], [14, 61, -1], 3.2, 3, s());
  m.limb([14, 66, 0], [14, 58, 0], 1.8, 1.8, s(0.1));
  m.limb([14, 56, -8], [14, 56, 8], 1.8, 1.8, s(0.1));
  m.blade([14, 55, 0], [14, 25, 0], 6, { mat: ST, tone: -0.12, point: 0.2 });
  m.ball([0, 87, 0], [10, 11.4, 10], { mat: ST, tone: 0.06, paint: (x, y, z) => (x > 0.2 && Math.abs(y - 0.02) < 0.1 && Math.abs(z) < 0.8 ? { mat: DK } : null) });
  m.ball([-1, 97, 0], [8, 5, 1.5], s(0.1));
  return m.bake(MATS, INK);
});

/** Grass and weeds: eight kinds, five frames of sway each. */
export const GRASS_KINDS = 8;
export const GRASS_FRAMES = 5;
for (let kind = 0; kind < GRASS_KINDS; kind++) {
  for (let f = 0; f < GRASS_FRAMES; f++) {
    definePixels(`grass.${kind}.${f}`, 30, 26, [0.5, 0.94], (p) => {
      const cols = ["#14202a", "#1f3a3a", "#2f5a48", "#4f8054", "#86a860"];
      const n = 6 + (kind % 4) * 3;
      const sway = (f - (GRASS_FRAMES - 1) / 2) * 1.1;
      for (let i = 0; i < n; i++) {
        const x0 = 15 + (hash(i, kind, 1) - 0.5) * (12 + (kind % 3) * 5);
        const hgt = 5 + hash(i, kind, 2) * (kind < 5 ? 9 : 17);
        const bend = (hash(i, kind, 3) - 0.5) * 7 + sway * (0.6 + hash(i, kind, 4));
        for (let k = 0; k <= hgt; k++) {
          const t = k / hgt;
          const x = Math.round(x0 + bend * t * t);
          const y = 24 - k;
          p.px(x, y, cols[clamp(Math.floor(t * 3 + hash(i, kind, 5) * 1.6), 0, 4)]);
          if (t < 0.45) p.px(x + 1, y, cols[clamp(Math.floor(t * 2.4), 0, 4)]);
        }
        // Small pale flowers on two kinds.
        if (kind >= 6 && i % 3 === 0) {
          const x = Math.round(x0 + bend);
          const y = 24 - Math.floor(hgt);
          const c = kind === 6 ? "#e8d8ff" : "#ffd98a";
          p.px(x, y - 1, c);
          p.px(x - 1, y, c);
          p.px(x + 1, y, c);
          p.px(x, y, "#fff6e0");
        }
      }
    });
  }
}

/** The order's banner, sixteen frames of cloth: each column of the flag is shifted and lit by the wave. */
export const BANNER_FRAMES = 12;
for (const [name, tones] of [["teal", ["#0e1f30", "#173a4c", "#23586a", "#3a7f8c", "#6cb0b0"]], ["red", ["#240c1e", "#4c1526", "#7c2430", "#ae3c3c", "#df7258"]]] as const) {
  for (let f = 0; f < BANNER_FRAMES; f++) {
    definePixels(`banner.${name}.${f}`, 46, 92, [0.5, 0], (p) => {
      const ph = (f / BANNER_FRAMES) * Math.PI * 2;
      const gold = ["#4d2c2c", "#8f5d38", "#c69248", "#f0cc7a"];
      for (let y = 0; y < 86; y++) {
        const loose = (y / 86) ** 1.3;
        const shift = Math.sin(ph - y * 0.075) * 4.2 * loose + loose * 2;
        for (let u = 0; u < 34; u++) {
          const fold = Math.sin(ph * 1 - y * 0.075 + u * 0.19) * loose + Math.sin(u * 0.55 + 1) * 0.35;
          const swallow = 72 + Math.abs(u - 17) * 0.75 + (hash(u >> 1, 3) > 0.7 ? -4 : 0);
          if (y > swallow) continue;
          if (hash(u >> 1, y >> 1, name.length) > 0.97 && y > 40) continue;
          const x = Math.round(6 + u + shift);
          let t = 2 + Math.round(fold * 1.35 + (bayer(x, y) * 0.4));
          const edge = u < 2 || u > 31 || y > swallow - 3 || y < 2;
          const d = Math.hypot(u - 16.5, y - 34);
          const a = Math.atan2(y - 34, u - 16.5);
          const sun = d < 5.4 || (d > 6.6 && d < 13 && Math.abs(Math.sin(a * 4 + Math.PI / 2)) > 0.8 + (d - 6.6) * 0.03);
          t = clamp(t, 0, 4);
          p.px(x, y, edge ? gold[clamp(t - 1, 0, 3)] : sun ? gold[clamp(t, 1, 3)] : tones[t]);
        }
      }
      p.outline(INK);
    });
  }
}
definePixels("banner.rod", 50, 7, [0.5, 0.5], (p) => {
  p.rect(2, 2, 46, 3, "#2c1e28");
  p.rect(2, 2, 46, 1, "#745141");
  for (const x of [0, 46]) {
    p.rect(x, 1, 4, 5, "#8f5d38");
    p.rect(x, 1, 3, 2, "#f0cc7a");
  }
});

/** A bough that hangs into the top corner of the picture, nearer than the yard. */
definePixels("bough", 210, 92, [0, 0], (p) => {
  const leaf = (x: number, y: number, k: number) => {
    const c = k > 0.8 ? "#3a2a52" : k > 0.45 ? "#1f1836" : "#110c22";
    p.rect(x, y, 3, 2, c);
    p.px(x + (k > 0.5 ? 3 : -1), y + 1, c);
    p.px(x + 1, y - 1, c);
  };
  for (let i = 0; i < 7; i++) {
    let x = -6;
    let y = 4 + i * 4;
    const len = 90 + hash(i, 1, 40) * 110 - i * 7;
    for (let k = 0; k < len; k++) {
      x += 1;
      y += (vnoise(k * 0.05, i, 41) - 0.42) * 1.1 + (k / len) * 0.22 - 0.1;
      const th = Math.max(1, Math.round((1 - k / len) * 4));
      p.rect(Math.round(x), Math.round(y), 1, th, "#0d0919");
      if (k > 12 && hash(k, i, 42) > 0.52) {
        const drop = hash(k, i, 43) * (10 + (k / len) * 14);
        leaf(Math.round(x + hash(k, i, 44) * 4), Math.round(y + drop - 5), hash(k, i, 45));
        if (hash(k, i, 46) > 0.4) leaf(Math.round(x - 2), Math.round(y + drop * 0.6), hash(k, i, 47));
      }
    }
  }
});
/** Dark weeds along the bottom of the frame, nearer than the action. */
for (let v = 0; v < 3; v++) {
  definePixels(`near.${v}`, 150, 54, [0.5, 1], (p) => {
    for (let i = 0; i < 60; i++) {
      const x0 = 12 + hash(i, v, 1) * 126;
      const hgt = 10 + hash(i, v, 2) * 34 * Math.sin((x0 / 150) * Math.PI);
      const bend = (hash(i, v, 3) - 0.5) * 22;
      for (let k = 0; k < hgt; k++) {
        const t = k / hgt;
        const x = Math.round(x0 + bend * t * t);
        p.px(x, 53 - k, t > 0.75 ? "#1d1832" : "#0d0a1a");
        if (t < 0.6) p.px(x + 1, 53 - k, "#0a0715");
      }
    }
    for (let x = 0; x < 150; x++) for (let y = 53 - Math.round(Math.sin((x / 150) * Math.PI) * 8); y < 54; y++) p.px(x, y, "#0a0715");
  });
}

/** A bank of ground mist: three flat levels of alpha with ragged edges. */
for (let v = 0; v < 3; v++) {
  definePixels(`mist.${v}`, 240, 40, [0.5, 0.5], (p) => {
    for (let y = 0; y < 40; y++) for (let x = 0; x < 240; x++) {
      const e = Math.sin((x / 239) * Math.PI) * Math.sin((y / 39) * Math.PI);
      const n = e * 1.15 + (fbm(x * 0.03, y * 0.12, v + 3) - 0.5) * 1.1 + bayer(x, y) * 0.12;
      const a = n > 0.86 ? 0.5 : n > 0.62 ? 0.34 : n > 0.4 ? 0.18 : 0;
      if (a) p.px(x, y, `rgba(255,255,255,${a})`);
    }
  });
}

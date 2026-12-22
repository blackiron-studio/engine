// Fire, steel and dust: every effect is a short strip of hard-edged pixel frames, plus the few soft
// sprites that stand for light. The interface and the title are painted here as well.

import { type Painter, getSpriteDef, registerAssetLoader } from "@blackiron-studio/engine/art";
import { type Material, Relief, bayer, clamp, defineRelief, definePixels, fbm, hash, smooth, vnoise } from "./relief.ts";

const INK = "#0d0916";
const TAU = Math.PI * 2;

// --- Fire --------------------------------------------------------------------------------------

export const FLAME_FRAMES = 10;
const FIRE = ["#a8301e", "#e8622a", "#ff9e3c", "#ffd36a", "#fff6cc"];
const GHOST = ["#1f5f8c", "#2fa0c4", "#5fdcec", "#b4fbff", "#ffffff"];
function flame(name: string, w: number, h: number, cols: string[]): void {
  for (let f = 0; f < FLAME_FRAMES; f++) {
    definePixels(`${name}.${f}`, w, h, [0.5, 0.94], (p) => {
      const ph = (f / FLAME_FRAMES) * TAU;
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          const t = 1 - y / (h - 1);
          // Whole turns of phase, so the strip loops; the bands climb as the phase grows.
          const sway = (Math.sin(ph - t * 5) * 0.16 + Math.sin(ph * 2 - t * 9 + 1) * 0.08) * t;
          const u = ((x + 0.5) / w - 0.5) * 2 - sway * 1.8;
          const body = (t < 0.24 ? Math.sqrt(Math.max(0, 1 - ((0.24 - t) / 0.27) ** 2)) : (1 - (t - 0.24) / 0.76) ** 0.8) * 0.72;
          const lick = Math.sin(u * 7 + ph) * 0.1 + Math.sin(t * 13 - ph * 2 + u * 3) * 0.17 * (0.3 + t) + Math.sin(u * 13 - ph * 3 + t * 6) * 0.07;
          const v = body - Math.abs(u) + lick - Math.max(0, t - 0.75) * 0.5;
          if (v <= 0.02) continue;
          const heat = v * 1.35 + (0.42 - t) * 0.55;
          p.px(x, y, cols[clamp(Math.floor(heat * 4.6 + 0.6), 0, 4)]);
        }
      }
    });
  }
}
flame("flame", 18, 28, FIRE);
flame("blaze", 34, 44, FIRE);
flame("ghost", 18, 28, GHOST);
flame("wisp", 9, 12, GHOST);

// --- Steel -------------------------------------------------------------------------------------

export const ARC_FRAMES = 5;
/** A sword's path as a tapering crescent. `from` and `to` are its angles, seen side on. */
function arc(name: string, w: number, h: number, rx: number, ry: number, from: number, to: number, thick: number, cols: string[]): void {
  for (let f = 0; f < ARC_FRAMES; f++) {
    definePixels(`${name}.${f}`, w, h, [0.5, 0.5], (p) => {
      const head = [0.55, 0.92, 1, 1, 1][f];
      const tail = [0, 0.08, 0.34, 0.62, 0.84][f];
      const slim = [1, 1, 0.72, 0.4, 0.2][f];
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          const dx = (x + 0.5 - w / 2) / rx;
          const dy = (y + 0.5 - h / 2) / ry;
          const r = Math.hypot(dx, dy);
          let a = Math.atan2(dy, dx) - from;
          while (a < 0) a += TAU;
          const s = a / (to - from);
          if (s < tail || s > head) continue;
          const k = (s - tail) / Math.max(1e-3, head - tail);
          const tk = (thick / rx) * k ** 1.3 * slim * (k > 0.84 ? Math.sqrt((1 - k) / 0.16) : 1);
          const depth = (1 - r) / Math.max(1e-4, tk);
          if (depth < 0 || depth > 1) continue;
          const v = (1 - depth) * 0.62 + k * 0.5 + bayer(x, y) * 0.16;
          p.px(x, y, cols[clamp(Math.floor(v * cols.length), 0, cols.length - 1)]);
        }
      }
    });
  }
}
const STEEL_ARC = ["#7a4a8a", "#d8794a", "#ffbf62", "#ffe9a8", "#ffffff"];
const COLD_ARC = ["#2a3f7a", "#3f86b8", "#74d8ee", "#c8fbff", "#ffffff"];
const HOT_ARC = ["#5a1230", "#b82a30", "#f0643c", "#ffb878", "#ffffff"];
arc("arc.down", 124, 104, 56, 46, -1.95, 1.05, 21, STEEL_ARC);
arc("arc.up", 124, 104, 56, 42, -2.6, 0.7, 17, STEEL_ARC);
arc("arc.great", 164, 132, 77, 60, -2.9, 1.35, 31, STEEL_ARC);
arc("arc.cold", 116, 100, 52, 44, -1.9, 1.0, 17, COLD_ARC);
arc("arc.hot", 210, 176, 98, 80, -2.2, 1.15, 34, HOT_ARC);
/** A thrust: a long lens of light with a bright spine. */
for (const [name, cols] of [["lance", STEEL_ARC], ["lance.cold", COLD_ARC]] as const) {
  for (let f = 0; f < ARC_FRAMES; f++) {
    definePixels(`${name}.${f}`, 92, 22, [0, 0.5], (p) => {
      const head = [0.7, 1, 1, 1, 1][f];
      const tail = [0, 0.05, 0.35, 0.62, 0.85][f];
      for (let y = 0; y < 22; y++) for (let x = 0; x < 92; x++) {
        const s = x / 91;
        if (s < tail || s > head) continue;
        const k = (s - tail) / (head - tail);
        const half = Math.sin(Math.min(1, k * 1.08) * Math.PI * 0.94) * [7, 9, 6, 3.4, 1.8][f] * (0.4 + k * 0.6);
        const d = Math.abs(y - 10.5) / Math.max(0.4, half);
        if (d > 1) continue;
        p.px(x, y, cols[clamp(Math.floor(((1 - d) * 0.75 + k * 0.4) * 5 + bayer(x, y) * 0.5), 0, 4)]);
      }
    });
  }
}

export const HIT_FRAMES = 5;
/** Impact: a star that snaps open and breaks into slivers. */
for (const [name, cols, size] of [["hit", ["#ffb04a", "#ffe08a", "#ffffff"], 58], ["parry", ["#5fdcec", "#c8fbff", "#ffffff"], 96]] as const) {
  for (let f = 0; f < HIT_FRAMES; f++) {
    definePixels(`${name}.${f}`, size, size, [0.5, 0.5], (p) => {
      const c = size / 2;
      const R = c - 1;
      const n = name === "hit" ? 8 : 12;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * TAU + 0.2 + (hash(i, 3) - 0.5) * 0.35;
        const long = (i % 2 ? 0.62 : 1) * (0.75 + hash(i, 4) * 0.25) * R;
        const r0 = long * [0, 0.12, 0.42, 0.66, 0.84][f];
        const r1 = long * [0.55, 0.96, 1, 1, 1][f];
        const wide = [4.4, 3.6, 2.2, 1.3, 0.7][f] * (size / 58);
        for (let r = r0; r < r1; r += 0.5) {
          const k = (r - r0) / (r1 - r0);
          const half = wide * (f < 2 ? 1 - k : Math.sin(k * Math.PI));
          for (let q = -half; q <= half; q += 0.5) p.px(Math.floor(c + Math.cos(a) * r - Math.sin(a) * q), Math.floor(c + Math.sin(a) * r + Math.cos(a) * q), cols[f < 2 ? (Math.abs(q) < half * 0.5 ? 2 : 1) : f < 4 ? 1 : 0]);
        }
      }
      if (f < 2) p.circle(c, c, (f ? 6 : 9) * (size / 58), cols[2]);
      if (name === "parry" && f > 0) {
        const rr = [0, 0.4, 0.62, 0.8, 0.92][f] * R;
        const th = [0, 4, 3, 2, 1][f];
        for (let a = 0; a < TAU; a += 0.012) for (let q = 0; q < th; q++) p.px(Math.floor(c + Math.cos(a) * (rr - q)), Math.floor(c + Math.sin(a) * (rr - q) * 0.92), cols[q === 0 ? 2 : 1]);
      }
    });
  }
}
/** Dust: three round puffs that thin into crumbs. */
export const DUST_FRAMES = 6;
for (let f = 0; f < DUST_FRAMES; f++) {
  definePixels(`dust.${f}`, 30, 22, [0.5, 0.9], (p) => {
    const t = f / (DUST_FRAMES - 1);
    const cols = ["#5d5674", "#8d859e", "#c3bac6"];
    for (let i = 0; i < 5; i++) {
      const a = hash(i, 1) * 18 - 9;
      const cx = 15 + a * (0.5 + t * 0.8);
      const cy = 17 - hash(i, 2) * 5 - t * 6;
      const r = (2.4 + hash(i, 3) * 2.8) * (0.7 + Math.sin(Math.min(1, t * 1.5) * Math.PI * 0.6) * 0.7);
      for (let y = 0; y < 22; y++) for (let x = 0; x < 30; x++) {
        const d = Math.hypot(x - cx, (y - cy) * 1.15) / r;
        if (d > 1 || vnoise(x * 0.6 + i, y * 0.6, 3) < t * 0.95 - 0.08) continue;
        p.px(x, y, cols[d < 0.5 && y < cy ? 2 : y < cy + 1 ? 1 : 0]);
      }
    }
  });
}
/** A cracked ring on the flags where the great sword lands. */
for (let f = 0; f < 5; f++) {
  definePixels(`shock.${f}`, 190, 76, [0.5, 0.5], (p) => {
    const R = [0.35, 0.6, 0.8, 0.92, 1][f];
    const th = [0.2, 0.17, 0.11, 0.06, 0.03][f];
    const cols = ["#7c2430", "#e8622a", "#ffd36a", "#ffffff"];
    for (let y = 0; y < 76; y++) for (let x = 0; x < 190; x++) {
      const d = Math.hypot((x - 95) / 93, (y - 38) / 36) + (fbm(x * 0.12, y * 0.2, 5) - 0.5) * 0.1;
      const q = (R - d) / th;
      if (q < 0 || q > 1) continue;
      p.px(x, y, cols[clamp(Math.floor((1 - q) * 4 + bayer(x, y)), 0, 3)]);
    }
  });
}

/** An ember of the old fire: what the knight picks up to mend. */
for (let f = 0; f < 6; f++) {
  definePixels(`ember.${f}`, 16, 20, [0.5, 0.8], (p) => {
    const ph = (f / 6) * TAU;
    for (let y = 0; y < 20; y++) for (let x = 0; x < 16; x++) {
      const dx = x - 7.5 - Math.sin(ph + y * 0.5) * (y < 9 ? 1.2 : 0);
      const dy = y - 12;
      const r = dy > 0 ? 5 : 5 * Math.max(0, 1 - (-dy / 11) ** 1.4);
      const d = Math.hypot(dx, Math.max(0, dy)) / Math.max(0.3, r);
      if (d > 1) continue;
      p.px(x, y, FIRE[clamp(Math.floor((1 - d) * 4.6 + (dy > -1 ? 1 : 0)), 0, 4)]);
    }
  });
}
definePixels("star", 9, 9, [0.5, 0.5], (p) => {
  p.hline(1, 4, 7, "#ffd36a");
  p.vline(4, 1, 7, "#ffd36a");
  p.rect(3, 3, 3, 3, "#fff6cc");
});
definePixels("shade", 48, 15, [0.5, 0.5], (p) => {
  for (let y = 0; y < 15; y++) for (let x = 0; x < 48; x++) {
    const d = Math.hypot((x - 23.5) / 23.5, (y - 7) / 7);
    if (d < 1) p.px(x, y, `rgba(8,5,18,${d < 0.72 ? 0.62 : 0.34})`);
  }
});
/** A slanting beam of moonlight. It is light, so it may be soft. */
definePixels("shaft", 190, 190, [0, 0], (p) => {
  for (let y = 0; y < 190; y++) for (let x = 0; x < 190; x++) {
    const u = x - (190 - y) * 0.62 - 6;
    const w = 46 + y * 0.12;
    if (u < 0 || u > w) continue;
    const e = Math.sin((u / w) * Math.PI);
    const streak = 0.6 + vnoise(u * 0.16, 1, 3) * 0.55;
    const a = e * streak * smooth(0, 40, y) * smooth(190, 90, y);
    p.px(x, y, `rgba(255,255,255,${(Math.round(a * 14) / 14).toFixed(3)})`);
  }
});

// --- Interface ---------------------------------------------------------------------------------

const PLATE: Material = { ramp: ["#120d22", "#1c1532", "#291f45", "#3a2d5a"], bias: -0.1 };
const GILT: Material = { ramp: ["#321a28", "#6a3c30", "#a56c38", "#dba24c", "#ffe08e"], gloss: 0.2 };
const DIM: Material = { ramp: ["#1a1428", "#30283f", "#4c425a", "#6d6278"] };

/** Nine-slice frames, painted at half size and doubled so their pixels match the world's. */
const twice = (r: { color: Painter }): Painter => r.color.scaled(2);
for (const [name, fill, edge] of [["ui.plate", 0, 0], ["ui.plate.hot", 0.16, 0.25], ["ui.plate.down", -0.2, -0.1]] as const) {
  definePixels(name, 64, 64, [0, 0], (p) => {
    const r = new Relief(32, 32);
    for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) {
      const e = Math.min(x, y, 31 - x, 31 - y);
      const c = Math.min(x, 31 - x) + Math.min(y, 31 - y);
      if (c < 3) continue;
      const rim = c === 3 || e === 0;
      if (rim) r.set(x, y, 2, 0, -0.5);
      else if (e === 1 || c === 4) r.set(x, y, 1, 0, edge + (y < 16 ? 0.22 : -0.12));
      else if (e === 2) r.set(x, y, 2, 0, -0.5);
      else r.set(x, y, 0, 0, fill + (y < 12 ? 0.14 : 0) - (y > 24 ? 0.1 : 0));
    }
    p.data.set(twice(r.finish([PLATE, GILT, DIM])).data);
  });
}
/** Life as little flames, whole or spent. */
definePixels("ui.life", 13, 17, [0.5, 0.5], (p) => {
  const rows = ["......1......", ".....11......", ".....121.....", "....1221.....", "....12221....", "...1223221.1.", "..12233221121", "..1233432221.", ".12234443221.", ".12344544321.", ".12345554321.", ".12345554321.", "..123454321..", "..112333211..", "....11111...."];
  rows.forEach((row, y) => [...row].forEach((c, x) => c !== "." && p.px(x, y + 1, FIRE[Number(c) - 1])));
  p.outline(INK);
});
definePixels("ui.life.off", 13, 17, [0.5, 0.5], (p) => {
  const rows = ["......1......", ".....11......", ".....111.....", "....1121.....", "....11211....", "...1122111.1.", "..11222111111", "..1122221111.", ".11222221111.", ".11222222111.", ".11222222111.", ".11222222111.", "..112222111..", "..111111111..", "....11111...."];
  rows.forEach((row, y) => [...row].forEach((c, x) => c !== "." && p.px(x, y + 1, c === "1" ? "#2b2340" : "#1b1530")));
  p.outline(INK);
});
for (const [name, on] of [["ui.guard", true], ["ui.guard.off", false]] as const) {
  definePixels(name, 13, 14, [0.5, 0.5], (p) => {
    for (let y = 0; y < 13; y++) for (let x = 0; x < 13; x++) {
      const half = y < 6 ? 5 : 5 - (y - 5) * 0.85;
      const d = Math.abs(x - 6);
      if (d > half || y > 11) continue;
      const rim = d > half - 1.2 || y === 0;
      p.px(x, y + 1, on ? (rim ? (x < 6 ? "#ffe08e" : "#a56c38") : Math.hypot(x - 6, y - 5) < 1.8 ? "#ffd36a" : x < 6 ? "#a83a3a" : "#7c2430") : rim ? "#3d3352" : "#1f1835");
    }
    p.outline(INK);
  });
}
/** The hour bells: one for each wave. */
for (const [name, cols] of [["ui.bell", ["#6a3c30", "#a56c38", "#dba24c", "#ffe08e"]], ["ui.bell.off", ["#1f1835", "#2b2340", "#3a3050", "#4c425a"]], ["ui.bell.now", ["#a5522e", "#ff9e3c", "#ffd36a", "#ffffff"]]] as const) {
  definePixels(name, 15, 17, [0.5, 0.5], (p) => {
    const half = [1, 1, 3, 4, 4, 4, 5, 5, 5, 6, 7];
    half.forEach((h, y) => {
      for (let q = -h; q <= h; q++) p.px(7 + q, y + 2, cols[y === 9 ? 0 : q < -h * 0.3 ? 3 : q < h * 0.35 ? 2 : 1]);
    });
    p.rect(6, 13, 3, 2, cols[1]);
    p.outline(INK);
  });
}
/** The round frame that holds the knight's portrait. */
defineRelief("ui.ring", 44, 44, [0.5, 0.5], () => {
  const r = new Relief(44, 44);
  for (let y = 0; y < 44; y++) for (let x = 0; x < 44; x++) {
    const d = Math.hypot(x - 21.5, y - 21.5);
    if (d > 20.5) continue;
    const a = Math.atan2(y - 21.5, x - 21.5);
    const stud = Math.abs((((a / TAU) * 8 + 8) % 1) - 0.5) > 0.42;
    if (d > 16) r.set(x, y, d > 19.5 || d < 17 ? 2 : 1, 3 - Math.abs(d - 18.2) * 1.2 + (stud ? 1.2 : 0), d > 19.5 || d < 17 ? -0.5 : 0);
  }
  return r.finish([PLATE, GILT, DIM], { outline: INK, steep: 0.7 });
});
definePixels("ui.ring.back", 44, 44, [0.5, 0.5], (p) => {
  for (let y = 0; y < 44; y++) for (let x = 0; x < 44; x++) if (Math.hypot(x - 21.5, y - 21.5) < 17) p.px(x, y, y + bayer(x, y) * 8 < 20 ? "#3a2563" : y + bayer(x, y) * 8 < 30 ? "#7a3a72" : "#c9596a");
});
/** Touch buttons: a painted disc with a sign on it. */
const signs: Record<string, string[]> = {
  attack: ["..........##", ".........###", "........###.", ".......###..", "......###...", "#....###....", "##..###.....", ".#####......", "..###.......", ".#####......", "###.###.....", "##...##....."],
  guard: ["############", "#.........##", "#....#....##", "#..#.#.#..##", "#...###...##", "#..#####..##", "#...###...##", ".#.#.#.#.##.", ".#...#...##.", "..#.....##..", "...#...##...", "....####...."],
  step: ["............", "......##....", ".......##...", "#..#....##..", "##.##....##.", ".##.########", ".##.########", "##.##....##.", "#..#....##..", ".......##...", "......##....", "............"],
  take: [".....##.....", "....###.....", "....####....", "...##.##....", "..###..##.#.", ".###...####.", ".##.....###.", "###..#...##.", "##..###..##.", "##..###..##.", ".##.....##..", "..#######..."],
  pause: ["............", ".###....###.", ".###....###.", ".###....###.", ".###....###.", ".###....###.", ".###....###.", ".###....###.", ".###....###.", ".###....###.", ".###....###.", "............"],
};
for (const [name, rows] of Object.entries(signs)) {
  for (const held of [false, true]) {
    defineRelief(`pad.${name}${held ? ".held" : ""}`, 40, 40, [0.5, 0.5], () => {
      const r = new Relief(40, 40);
      for (let y = 0; y < 40; y++) for (let x = 0; x < 40; x++) {
        const d = Math.hypot(x - 19.5, y - 19.5);
        if (d > 18.5) continue;
        if (d > 16) r.set(x, y, 1, 2 - Math.abs(d - 17.2), held ? 0.2 : -0.1);
        else r.set(x, y, 0, 0, (held ? 0.3 : 0) + (y < 14 ? 0.12 : 0));
      }
      rows.forEach((row, j) => [...row].forEach((c, i) => c === "#" && r.set(14 + i, 14 + j, 1, 2, 0.42)));
      return r.finish([PLATE, GILT, DIM], { outline: INK });
    });
  }
}

// The title, cut from capital letters on a 20 x 30 grid and gilded.
const letters: Record<string, { w: number; ink: (x: number, y: number) => number }> = {};
/** Distance to a stroke, positive inside, so the letters can be bevelled. */
const stroke = (x: number, y: number, x0: number, y0: number, x1: number, y1: number, w0: number, w1 = w0): number => {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const t = clamp(((x - x0) * dx + (y - y0) * dy) / (dx * dx + dy * dy));
  return (w0 + (w1 - w0) * t) / 2 - Math.hypot(x - x0 - dx * t, y - y0 - dy * t);
};
const serif = (x: number, y: number, cx: number, cy: number, half: number): number => Math.min(half - Math.abs(x - cx), 2 - Math.abs(y - cy) + (1 - Math.abs(x - cx) / half) * 1.4);
letters.V = { w: 38, ink: (x, y) => Math.max(stroke(x, y, 8, 3, 19, 41, 9, 5), stroke(x, y, 30, 3, 19, 41, 5, 3.4), serif(x, y, 8, 3, 8), serif(x, y, 30, 3, 7)) };
letters.I = { w: 20, ink: (x, y) => Math.max(stroke(x, y, 10, 3, 10, 39, 8.4), serif(x, y, 10, 3, 8), serif(x, y, 10, 40, 8)) };
letters.G = {
  w: 38,
  ink: (x, y) => {
    const d = Math.hypot((x - 19) / 17, (y - 21.5) / 20.5);
    const a = Math.atan2(y - 21.5, x - 19);
    const thick = 0.24 + Math.abs(Math.cos(a)) * 0.24;
    const ring = a > -0.72 && a < 0.12 ? -9 : Math.min(1 - d, d - (1 - thick)) * 17;
    return Math.max(ring, stroke(x, y, 31, 25, 31, 37, 7), serif(x, y, 30, 24, 7), stroke(x, y, 31, 4, 31, 12, 3.4));
  },
};
letters.L = { w: 32, ink: (x, y) => Math.max(stroke(x, y, 10, 3, 10, 39, 8.4), serif(x, y, 10, 3, 8), stroke(x, y, 6, 40, 27, 40, 4.4), stroke(x, y, 28, 32, 28, 40, 3.4), serif(x, y, 9, 40, 7)) };
const oval = (x: number, y: number, cx: number, cy: number, rx: number, ry: number, from = -9, to = 9): number => {
  const d = Math.hypot((x - cx) / rx, (y - cy) / ry);
  const a = Math.atan2(y - cy, x - cx);
  if (a < from || a > to) return -9;
  return Math.min(1 - d, d - (1 - (0.22 + Math.abs(Math.cos(a)) * 0.26))) * rx;
};
letters.O = { w: 40, ink: (x, y) => oval(x, y, 20, 21.5, 18, 20.5) };
letters.D = { w: 38, ink: (x, y) => Math.max(stroke(x, y, 10, 3, 10, 40, 8.4), x > 10 ? oval(x, y, 13, 21.5, 23, 20) : -9, serif(x, y, 9, 3, 7), serif(x, y, 9, 40, 7)) };
letters.A = { w: 40, ink: (x, y) => Math.max(stroke(x, y, 20, 3, 8, 40, 3.4, 5), stroke(x, y, 20, 3, 32, 40, 5, 9), stroke(x, y, 13, 28, 28, 28, 3.6), serif(x, y, 8, 40, 6), serif(x, y, 32, 40, 7)) };
letters.W = { w: 54, ink: (x, y) => Math.max(stroke(x, y, 8, 3, 18, 41, 8.4, 5), stroke(x, y, 27, 6, 18, 41, 4, 3.4), stroke(x, y, 27, 6, 37, 41, 8, 5), stroke(x, y, 46, 3, 37, 41, 4.4, 3.4), serif(x, y, 8, 3, 7), serif(x, y, 46, 3, 7)) };
letters.N = { w: 40, ink: (x, y) => Math.max(stroke(x, y, 9, 3, 9, 40, 4.4), stroke(x, y, 9, 4, 31, 40, 8.4), stroke(x, y, 31, 3, 31, 40, 4.4), serif(x, y, 7, 3, 6), serif(x, y, 9, 40, 6), serif(x, y, 31, 3, 7)) };
letters.F = { w: 32, ink: (x, y) => Math.max(stroke(x, y, 10, 3, 10, 39, 8.4), serif(x, y, 10, 40, 8), stroke(x, y, 6, 3.4, 27, 3.4, 4.4), stroke(x, y, 27, 4, 27, 11, 3.4), stroke(x, y, 10, 21, 22, 21, 4), serif(x, y, 22, 21, 2.4)) };
letters.E = { w: 32, ink: (x, y) => Math.max(letters.F.ink(x, y), stroke(x, y, 6, 40, 27, 40, 4.4), stroke(x, y, 28, 33, 28, 40, 3.4)) };
letters.H = { w: 40, ink: (x, y) => Math.max(stroke(x, y, 10, 3, 10, 40, 8.4), stroke(x, y, 30, 3, 30, 40, 8.4), stroke(x, y, 10, 21, 30, 21, 4.4), serif(x, y, 10, 3, 7), serif(x, y, 10, 40, 7), serif(x, y, 30, 3, 7), serif(x, y, 30, 40, 7)) };
letters.B = { w: 34, ink: (x, y) => Math.max(stroke(x, y, 10, 3, 10, 40, 8.4), x > 9 ? oval(x, y, 12, 11.5, 15, 10) : -9, x > 9 ? oval(x, y, 12, 30.5, 18, 11) : -9, serif(x, y, 8, 3, 6), serif(x, y, 8, 40, 6)) };
letters[" "] = { w: 18, ink: () => -9 };

/** Words set in the title's face. `size` 1 is 46 art pixels tall. */
const GILDED = ["#4a1e30", "#7e3c34", "#b8703a", "#e8a94e", "#ffd97e", "#fff6cf"];
const COLD = ["#20203c", "#3a4468", "#5f7398", "#93abc6", "#c8dcea", "#f6fdff"];
function word(name: string, text: string, size: number, ramp: string[]): void {
  const W = Math.ceil([...text].reduce((n, c) => n + (letters[c].w - 1) * size, 0)) + 16;
  const H = Math.ceil(46 * size) + 10;
  defineRelief(name, W, H, [0.5, 0.5], () => {
    const r = new Relief(W, H);
    let x0 = 8;
    [...text].forEach((ch, n) => {
      const l = letters[ch];
      for (let y = 0; y < H - 6; y++) for (let x = -2; x < l.w * size + 3; x++) {
        const X = Math.round(x0) + x;
        const d = l.ink((x + 0.5) / size, (y + 0.5) / size) * size;
        if (d <= 0 || X < 1 || X >= W - 1) continue;
        const worn = fbm(X * 0.16, y * 0.16, n + 2);
        if (vnoise(X * 0.35, y * 0.35, n) > 0.88 && d < 1.6) continue;
        r.set(X, y + 4, 0, Math.min(d, 1 + size * 1.7) * 1.5 + worn * 0.8, 0.13 - (y / (46 * size)) * 0.26 + (worn - 0.5) * 0.16);
      }
      x0 += (l.w - 1) * size;
    });
    const b = r.finish([{ ramp, gloss: 0.2 }], { outline: INK, contrast: 0.7, steep: 0.7 });
    b.color.outline(INK);
    return b;
  });
}
word("logo", "VIGIL", 1.5, GILDED);
word("word.dawn", "DAWN", 1.25, GILDED);
word("word.fallen", "FALLEN", 1, COLD);
word("word.hold", "HOLD", 1, GILDED);
["I", "II", "III", "IV", "V"].forEach((n, i) => word(`word.bell.${i}`, `BELL ${n}`, 0.62, GILDED));
definePixels("ui.rule", 120, 9, [0.5, 0.5], (p) => {
  for (let x = 0; x < 120; x++) {
    const d = Math.abs(x - 59.5);
    if (d < 7) continue;
    if (d < 59 - ((x * 7) % 3 ? 0 : 6)) p.px(x, 4, d < 28 ? "#ffd97e" : d < 46 ? "#b8703a" : "#7e3c34");
  }
  p.polygon([[60, 0], [64, 4], [60, 9], [55, 4]], "#ffd97e");
  p.rect(58, 3, 3, 3, "#fff6cf");
});

// --- From the knight's own sheet -----------------------------------------------------------------

// Frames the game adds, all cut from the sheet: a breath for standing poses and the other stride.
registerAssetLoader(async (platform) => {
  const json = await platform.loadJson<{ frames: { frame: { x: number; y: number; w: number; h: number } }[]; meta: { image: string } }>("assets/knight.json");
  const img = await platform.loadImage(`assets/${json.meta.image}`);
  const items: { name: string; w: number; h: number; data: Uint8ClampedArray; origin: [number, number]; style: "none"; normal?: "bevel" }[] = [];
  const frame = (i: number): Uint8ClampedArray => {
    const { x, y, w, h } = json.frames[i].frame;
    const out = new Uint8ClampedArray(w * h * 4);
    for (let r = 0; r < h; r++) out.set(img.data.subarray(((y + r) * img.width + x) * 4, ((y + r) * img.width + x + w) * 4), r * w * 4);
    return out;
  };
  const { w, h } = json.frames[0].frame;
  const add = (name: string, data: Uint8ClampedArray) => {
    items.push({ name: `hero.${name}`, w, h, data, origin: [0.5, 1], style: "none", normal: "bevel" });
    // Rim light as its own sprites, one per side: the first lit pixels in from the edge.
    for (const side of [-1, 1]) {
      const rim = new Uint8ClampedArray(w * h * 4);
      const solid = (x: number, y: number) => x >= 0 && y >= 0 && x < w && y < h && data[(y * w + x) * 4 + 3] > 127;
      const dark = (x: number, y: number) => {
        const i = (y * w + x) * 4;
        return data[i] + data[i + 1] + data[i + 2] < 120;
      };
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        if (!solid(x, y) || dark(x, y)) continue;
        let edge = false;
        for (let k = 1; k <= 2 && !edge; k++) edge = !solid(x + side * k, y) || !solid(x + side * k, y - k);
        if (!edge) continue;
        const i = (y * w + x) * 4;
        rim[i] = rim[i + 1] = rim[i + 2] = 255;
        rim[i + 3] = 255;
      }
      items.push({ name: `hero.${name}.${side < 0 ? "l" : "r"}`, w, h, data: rim, origin: [0.5, 1], style: "none" });
    }
  };
  const shift = (src: Uint8ClampedArray, below: number): Uint8ClampedArray => {
    // Everything above the belt settles one pixel; the row at the belt gives way.
    const out = new Uint8ClampedArray(src);
    for (let y = below; y > 0; y--) out.set(src.subarray((y - 1) * w * 4, y * w * 4), y * w * 4);
    out.fill(0, 0, w * 4);
    return out;
  };
  for (let i = 0; i < 16; i++) add(String(i), frame(i));
  for (const i of [0, 3, 11, 12, 14]) add(`${i}b`, shift(frame(i), 56));
  // The other stride: the same upper body over the legs in mirror.
  const stride = frame(7);
  const other = new Uint8ClampedArray(stride);
  const cut = 61;
  let sum = 0;
  let count = 0;
  for (let y = cut; y < h; y++) for (let x = 0; x < w; x++) if (stride[(y * w + x) * 4 + 3] > 127) (sum += x), count++;
  const mid = Math.round(sum / Math.max(1, count));
  for (let y = cut; y < h; y++) for (let x = 0; x < w; x++) {
    const sx = mid * 2 - x;
    const j = (y * w + x) * 4;
    if (sx < 0 || sx >= w) other.fill(0, j, j + 4);
    else other.set(stride.subarray((y * w + sx) * 4, (y * w + sx) * 4 + 4), j);
  }
  add("7m", other);
  // The portrait: the head of the first frame.
  const face = new Uint8ClampedArray(34 * 32 * 4);
  const front = frame(0);
  for (let y = 0; y < 32; y++) face.set(front.subarray(((y + 12) * w + 21) * 4, ((y + 12) * w + 55) * 4), y * 34 * 4);
  items.push({ name: "ui.face", w: 34, h: 32, data: face, origin: [0.5, 0.5], style: "none" });
  return items;
});

/** Rim light for painted figures, from their own pixels. Call once, after every figure is defined. */
export function defineRims(names: readonly string[]): void {
  for (const name of names) {
    const def = getSpriteDef(name);
    if (!def) throw new Error(`No sprite ${name} to rim`);
    for (const side of [-1, 1]) {
      definePixels(`${name}.${side < 0 ? "l" : "r"}`, def.w, def.h, def.origin, (p, ctx) => {
        const src = p.blank();
        def.paint(src, ctx);
        const dark = (x: number, y: number) => {
          const c = src.get(x, y);
          return !c || c.r + c.g + c.b < 100;
        };
        for (let y = 0; y < def.h; y++) for (let x = 0; x < def.w; x++) {
          if (!src.opaque(x, y) || dark(x, y)) continue;
          let edge = false;
          for (let k = 1; k <= 2 && !edge; k++) edge = !src.opaque(x + side * k, y) || !src.opaque(x + side * k, y - k);
          if (edge) p.px(x, y, "#ffffff");
        }
      });
    }
  }
}

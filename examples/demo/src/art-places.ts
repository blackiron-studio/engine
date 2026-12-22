// The trees of the wood and the landmarks of the six places, painted in code like the rest of
// the art. art.ts calls `paintPlaces` once, so everything registers together.

import { FOLIAGE, TAU, barkGrain, blade, crown, h01, leaf, lumpy, masonry, rgb, shadeInside, ss, trunk, type CrownSpec, type Foliage } from "./brush.ts";
import { TREE_BOX } from "./look.ts";
import { defineSprite, defineVariants, linear, noise, path, pen, radial, type Painter, type Path, type Pen } from "@blackiron-studio/engine/art";

const BARK = ["#6e5a58", "#45363c", "#1d1720"] as const;
const PALE = ["#b9b8bd", "#7c7988", "#3a3646"] as const;
const DEAD = ["#8b87a0", "#565069", "#262234"] as const;

/** The dark where something meets the ground. */
function contact(v: Pen, x: number, y: number, rx: number, ry: number): void {
  v.ellipse(x, y, rx, ry, radial(x, y, rx, [[0, "#040c12dd"], [0.6, "#040c1277"], [1, "#040c1200"]], ry));
}

/** Tiers of drooping needles, wide at the foot, lit from the left. */
function fir(p: Painter, cx: number, base: number, top: number, half: number, tiers: number, pal: Foliage, seed: number): void {
  p.layer((l) => {
    const v = pen(l);
    for (let i = 0; i < tiers; i++) {
      const f = 1 - i / tiers;
      const y = top + (base - top) * (0.1 + 0.9 * f), w = half * (0.16 + 0.84 * f ** 0.9), rise = ((base - top) / tiers) * 2.1;
      const n = 7 + Math.round(f * 6);
      const skirt = path().moveTo(cx, y - rise);
      for (let j = 0; j <= n; j++) {
        const u = (j / n) * 2 - 1;
        const hx = cx + u * w * (1 + (h01(i, j, seed) - 0.5) * 0.16), hy = y - Math.abs(u) ** 1.6 * 4 + h01(j, i, seed) * 5;
        if (j === 0) skirt.quadTo(cx - w * 0.35, y - rise * 0.4, hx, hy);
        else skirt.quadTo(cx + ((j - 0.5) / n * 2 - 1) * w, hy - 7, hx, hy);
      }
      skirt.quadTo(cx + w * 0.35, y - rise * 0.4, cx, y - rise).close();
      v.fill(skirt, linear(cx - w, 0, cx + w, 0, [[0, pal.mid], [0.4, pal.dark], [1, pal.deep]]));
      for (let j = 0; j < 10 + f * 26; j++) {
        const u = h01(j, i, seed + 3) * 2 - 1, t = 0.35 + h01(j, i, seed + 4) * 0.65;
        const x = cx + u * w * t * 0.94, yy = y - rise * (1 - t) * 0.9 - 2;
        const lit = -u * 0.7 + (1 - t) * 0.2 + h01(j, i, seed + 5) * 0.5 - 0.1;
        leaf(v, x, yy, 4 + f * 4, 1.2, Math.PI / 2 - u * 0.95, lit > 0.62 ? pal.tip : lit > 0.3 ? pal.light : lit > -0.05 ? pal.mid : pal.dark, 0.9);
      }
    }
    l.innerShadow({ dx: -2, dy: -2, blur: 4, color: "#020b12", opacity: 0.4 });
    l.bevel({ size: 2, lx: -0.7, ly: -0.7, highlight: pal.rim, shadow: "#020a10", strength: 0.55 });
  });
}

/** Bare forked limbs. */
function limbs(v: Pen, x: number, y: number, a: number, len: number, w: number, depth: number, seed: number, out: [number, number][]): void {
  const bend = (h01(depth, seed, 1) - 0.5) * 0.7;
  const mx = x + Math.cos(a) * len * 0.5, my = y + Math.sin(a) * len * 0.5;
  const ex = mx + Math.cos(a + bend) * len * 0.5, ey = my + Math.sin(a + bend) * len * 0.5;
  v.stroke(path().moveTo(x, y).quadTo(mx, my, ex, ey), w, linear(x - w, y, x + w, y + 2, [[0, DEAD[0]], [0.5, DEAD[1]], [1, DEAD[2]]]));
  if (depth === 0) {
    out.push([ex, ey]);
    return;
  }
  for (let i = 0; i < 2 + (depth > 2 ? 1 : 0); i++) limbs(v, ex, ey, a + bend + (i - (depth > 2 ? 1 : 0.5)) * 0.95 + (h01(i, seed, depth) - 0.5) * 0.4, len * (0.68 + h01(i, seed, depth + 9) * 0.2), w * 0.6, depth - 1, seed * 3 + i + 1, out);
}

/** A curtain of hanging leaves. */
function strand(v: Pen, x: number, y: number, len: number, sway: number, tones: readonly string[], size = 4): void {
  const n = Math.round(len / 5.5);
  for (let k = 0; k < n; k++) {
    const t = k / n;
    leaf(v, x + sway * t * t, y + t * len, size * (1.1 - t * 0.45), size * 0.36, Math.PI / 2 + (k % 2 ? -0.6 : 0.6), tones[Math.min(tones.length - 1, Math.floor(t * tones.length))], 0.95);
  }
}

function paintTree(p: Painter, i: number, w: number, base: number): void {
  const cx = w / 2, v = pen(p);
  const pal = FOLIAGE[[0, 2, 1, 0, 2, 1, 3, 2][i]];
  contact(v, cx + 3, base - 1, 24 + w * 0.03, 7);
  const spec = (dx: number, cy: number, rx: number, ry: number, clumps: number, seed: number): CrownSpec => ({ cx: cx + dx, cy, rx, ry, clumps, seed, pal });
  if (i === 2 || i === 3) {
    trunk(p, cx, base, base - 60, i === 2 ? 9 : 6, 0, BARK, 300 + i);
    fir(p, cx, base - 16, 8, w / 2 - 6, i === 2 ? 9 : 11, i === 2 ? pal : { ...pal, tip: "#8fd0c0" }, 40 + i);
  } else if (i === 4) {
    trunk(p, cx, base, 46, 6.5, 5, PALE, 304);
    for (let k = 0; k < 13; k++) v.ellipse(cx + 2 + (h01(k, 4, 1) - 0.5) * 7, 92 + k * 8, 2.6, 0.8, "#2a2530", { opacity: 0.85 });
    crown(p, spec(-22, 92, 28, 24, 5, 81), spec(24, 78, 30, 26, 5, 82), spec(-12, 52, 32, 28, 6, 83), spec(12, 30, 26, 22, 5, 84));
  } else if (i === 5) {
    trunk(p, cx, base, 70, 13, -5, BARK, 305);
    const tones = [pal.dark, pal.mid, pal.light, pal.tip];
    for (let k = 0; k < 20; k++) strand(v, 18 + h01(k, 5, 1) * (w - 36), 62 + h01(k, 5, 2) * 20, 58 + h01(k, 5, 3) * 34, 4, [pal.deep, pal.dark, pal.mid], 6);
    crown(p, spec(0, 56, w / 2 - 14, 44, 12, 91));
    for (let k = 0; k < 78; k++) {
      const u = h01(k, 6, 1) * 2 - 1;
      strand(v, cx + u * (w / 2 - 14), 44 + Math.abs(u) * 26 + h01(k, 6, 2) * 24, 48 + h01(k, 6, 3) * 62, u * 7, h01(k, 6, 4) > 0.3 + u * 0.4 ? tones : [pal.deep, pal.dark, pal.mid, pal.light], 5.6);
    }
  } else if (i === 6) {
    trunk(p, cx, base, 118, 12, 3, DEAD, 306, 1);
    p.layer((l) => {
      const ends: [number, number][] = [];
      limbs(pen(l), cx + 3, 122, -Math.PI / 2 - 0.12, 32, 12.5, 4, 7, ends);
      barkGrain(l, 307);
      l.bevel({ size: 1.4, lx: -0.7, ly: -0.6, highlight: "#c4dcf0", shadow: "#05080e", strength: 0.6 });
      const t = pen(l);
      ends.forEach(([x, y], k) => k % 3 === 0 && strand(t, x, y, 14 + h01(k, 7, 1) * 22, 2, ["#2c5a4c", "#4a8468", "#6aa582"], 2.6));
    });
  } else {
    trunk(p, cx, base, 110, i === 7 ? 17 : 12.5, i === 1 ? -3 : 3, BARK, 300 + i);
    if (i === 0) crown(p, spec(0, 84, 70, 64, 10, 11));
    else if (i === 1) crown(p, spec(8, 54, 48, 42, 8, 25), spec(26, 100, 46, 38, 7, 23), spec(-24, 92, 50, 42, 8, 24));
    else crown(p, spec(-58, 96, 52, 42, 7, 53), spec(60, 92, 50, 44, 7, 54), spec(0, 74, 78, 62, 12, 55));
  }
}

function stoneFill(v: Pen, shape: Path, x0: number, x1: number, tone = 1): void {
  const c = (hex: string) => `rgb(${rgb(hex).map((q) => Math.round(Math.min(255, q * tone))).join(",")})`;
  v.fill(shape, linear(x0, 0, x1, 0, [[0, c("#c3d0d2")], [0.45, c("#8d9ca4")], [1, c("#48566a")]]));
}
const arch = (x: number, y: number, hw: number, h: number): Path => path().moveTo(x - hw, y).lineTo(x - hw, y - h * 0.55).quadTo(x - hw, y - h * 0.86, x, y - h).quadTo(x + hw, y - h * 0.86, x + hw, y - h * 0.55).lineTo(x + hw, y).close();

/** Ivy scrambling up from a point. */
function ivy(v: Pen, x: number, y: number, n: number, lean: number, seed: number): void {
  for (let i = 0; i < n; i++) {
    x += lean + (h01(i, seed, 1) - 0.5) * 5;
    y -= 1.6 + h01(i, seed, 2) * 2.4;
    leaf(v, x + (h01(i, seed, 3) - 0.5) * 9, y, 3.6, 1.7, h01(i, seed, 4) * 6, ["#1c443c", "#2f6650", "#4f9068"][i % 3]);
  }
}
function grassLine(v: Pen, x0: number, x1: number, y: number, seed: number): void {
  for (let x = x0, i = 0; x < x1; x += 3.4, i++) blade(v, x, y + h01(i, seed, 1) * 5, 7 + h01(i, seed, 2) * 13, (h01(i, seed, 3) - 0.5) * 11, 1.1, FOLIAGE[0].deep, i % 3 ? FOLIAGE[0].mid : FOLIAGE[1].light);
}

export function paintPlaces(): void {
  TREE_BOX.forEach(({ w, h }, i) => defineSprite(`tree.${i}`, { w, h, origin: [0.5, (h - 12) / h], density: 1.6, normal: "bevel" }, (p) => paintTree(p, i, w, h - 12)));

  // --- The ruined chapel ---
  const WIN: readonly [number, number, number, number] = [160, 170, 40, 118];
  defineSprite("chapel", { w: 320, h: 270, origin: [0.5, 250 / 270], density: 1.35 }, (p) => {
    const v = pen(p);
    v.ellipse(166, 252, 154, 15, radial(166, 252, 154, [[0, "#040c12ee"], [0.7, "#040c1288"], [1, "#040c1200"]], 15));
    p.layer((l) => {
      const s = pen(l);
      // A tower stub on the left, the gable, and a right wall fallen in steps.
      stoneFill(s, path().polygon([[24, 250], [26, 92], [34, 84], [38, 96], [48, 74], [58, 80], [62, 66], [74, 70], [80, 250]]), 20, 90, 0.92);
      stoneFill(s, path().polygon([[72, 250], [74, 96], [104, 66], [128, 36], [150, 16], [160, 8], [172, 20], [188, 34], [196, 30], [214, 60], [222, 58], [238, 92], [236, 118], [250, 124], [252, 158], [270, 166], [274, 196], [292, 204], [298, 250]]), 70, 300);
      masonry(l, 31, 22, 11, 250, 64);
      s.fill(arch(160, 250, 26, 62), linear(0, 190, 0, 250, [[0, "#070d18"], [1, "#16202c"]]));
      s.fill(arch(WIN[0], WIN[1], WIN[2], WIN[3]), linear(0, 60, 0, 170, [[0, "#16243c"], [1, "#0a1220"]]));
      s.fill(arch(52, 150, 8, 40), "#0a1220");
      for (const [w, a] of [[7, arch(WIN[0], WIN[1] + 3, WIN[2] + 5, WIN[3] + 9)], [6, arch(160, 252, 30, 68)], [4, arch(52, 151, 10, 44)]] as const) {
        s.stroke(a, w, "#a9babd");
        s.stroke(a, 1, "#e4f0ee", { opacity: 0.5 });
      }
      s.stroke(path().moveTo(96, 78).lineTo(128, 42).lineTo(158, 14), 5, "#c2d0ce");
      l.innerShadow({ dx: -3, dy: -4, blur: 7, color: "#02060e", opacity: 0.55 });
      l.bevel({ size: 2, highlight: "#e0f0f4", shadow: "#03070c", strength: 0.55 });
      const t = pen(l);
      for (const [x, y, n, k] of [[82, 246, 66, 0.1], [240, 246, 44, -0.4], [280, 248, 22, 0.3], [30, 248, 40, 0.25], [214, 120, 26, -0.7]] as const) ivy(t, x, y, n, k, x);
    });
    grassLine(v, 16, 132, 252, 5);
    grassLine(v, 188, 304, 252, 6);
    // Steps to the door.
    for (let i = 0; i < 3; i++) v.roundRect(130 - i * 6, 247 + i * 5, 60 + i * 12, 6, 2, linear(120, 0, 200, 0, [[0, "#9fb0b2"], [1, "#4c5a68"]]));
  });
  // The window's glass: a crescent moon over blue and violet panes. Drawn emissive.
  defineSprite("chapel.glow", { w: 320, h: 270, origin: [0.5, 250 / 270], density: 1, smooth: true }, (p) => {
    const v = pen(p), [x, y, hw, h] = WIN;
    v.fill(arch(x, y, hw - 2, h - 3), radial(x, y - 66, 74, [[0, "#e8f4ff"], [0.3, "#9cc4ff"], [0.65, "#6a72e8"], [1, "#5a3aa8"]]));
    const mask = p.silhouette();
    p.withMask(mask, () => {
      for (let i = 0; i < 12; i++) v.fill(path().moveTo(x, y - 66).lineTo(x + Math.cos((i / 12) * TAU) * 120, y - 66 + Math.sin((i / 12) * TAU) * 120).lineTo(x + Math.cos(((i + 1) / 12) * TAU) * 120, y - 66 + Math.sin(((i + 1) / 12) * TAU) * 120).close(), ["#ffd98a", "#8fd8ff", "#b48cff"][i % 3], { opacity: 0.28 });
      for (let i = 0; i < 12; i++) v.line(x, y - 66, x + Math.cos((i / 12) * TAU) * 120, y - 66 + Math.sin((i / 12) * TAU) * 120, 1.4, "#141c38");
      for (const q of [-13, 13]) v.line(x + q, y, x + q, y - h, 1.6, "#141c38");
      v.circle(x, y - 66, 24, "#141c38");
      v.circle(x, y - 66, 22, "#3a4cb8");
      v.circle(x, y - 66, 18, "#fff6d8");
      v.circle(x + 7, y - 70, 15, "#3a4cb8");
    });
    p.glowOutside("#7fa4ff", 4, 0.7);
  });
  defineVariants("pillar", 3, { w: 58, h: 112, origin: [0.5, 0.94], density: 1.5, normal: "bevel" }, (p, { index: i }) => {
    const v = pen(p), top = [16, 58, 84][i];
    contact(v, 31, 105, 25, 7);
    p.layer((l) => {
      const s = pen(l);
      if (i < 2) {
        stoneFill(s, path().polygon([[17, 100], [18, top + 6], [23, top], [29, top + 7], [35, top - 3], [41, top + 4], [42, 100]]), 14, 46);
        if (i === 0) stoneFill(s, path().roundRect(11, 10, 37, 11, 2), 10, 50, 1.05);
        for (const x of [23, 29.5, 36]) s.line(x, top + 10, x, 98, 1.5, "#3a4656", { opacity: 0.6 });
        stoneFill(s, path().roundRect(11, 95, 37, 11, 2), 10, 50);
      } else {
        // A fallen drum and rubble.
        stoneFill(s, path().roundRect(8, 84, 34, 20, 6), 4, 46);
        s.ellipse(42, 94, 6, 10, "#7d8d94");
        stoneFill(s, lumpy(52, 102, 6, 4.5, 7, 3), 46, 58);
      }
      masonry(l, 60 + i, 60, 22, 106, 34);
      l.bevel({ size: 1.8, highlight: "#e0f0f4", shadow: "#03070c", strength: 0.55 });
      if (i < 2) ivy(pen(l), 18, 100, 22, 0.5, i + 40);
    });
  });
  /** Worn flagstones, laid on the ground in front of the chapel and at the mill. */
  defineSprite("flags", { w: 220, h: 120, density: 1, smooth: true }, (p) => {
    p.shade((x, y, u, v) => {
      const c = noise.worley(x / 23, y / 15, 77);
      const a = ss(1, 0.6, Math.hypot(u - 0.5, v - 0.5) * 2 + noise.fbm(u * 5, v * 4, { seed: 78, octaves: 3 }) * 0.7) * ss(0.02, 0.13, c.f2 - c.f1);
      if (a <= 0.01 || c.id > 0.88) return null;
      const k = 0.7 + c.id * 0.4 + noise.perlin(x / 4, y / 4, 79) * 0.12;
      return [112 * k, 130 * k, 136 * k, a * 235];
    });
  });

  // --- The old mill ---
  defineSprite("mill", { w: 270, h: 250, origin: [0.5, 232 / 250], density: 1.35 }, (p) => {
    const v = pen(p);
    v.ellipse(140, 234, 126, 13, radial(140, 234, 126, [[0, "#040c12ee"], [0.7, "#040c1288"], [1, "#040c1200"]], 13));
    p.layer((l) => {
      const s = pen(l);
      stoneFill(s, path().polygon([[36, 232], [38, 158], [236, 158], [240, 232]]), 30, 250);
      masonry(l, 90, 20, 12, 232, 30);
    });
    p.layer((l) => {
      const s = pen(l);
      s.rect(42, 104, 190, 58, linear(42, 0, 232, 0, [[0, "#b8ab92"], [0.5, "#8d836f"], [1, "#4a4750"]]));
      shadeInside(l, (x, y) => (noise.fbm(x / 13, y / 9, { seed: 91, octaves: 4 }) > 0.12 ? [70, 66, 62, 90] : null));
      for (const [a, b, c, d] of [[42, 106, 232, 106], [42, 160, 232, 160], [45, 104, 45, 162], [106, 104, 106, 162], [168, 104, 168, 162], [229, 104, 229, 162], [47, 158, 104, 110], [227, 158, 170, 110]]) s.line(a, b, c, d, 6, "#33262a");
      l.bevel({ size: 1.4, highlight: "#d8e8e8", shadow: "#03070c", strength: 0.4 });
    });
    p.layer((l) => {
      // Mossy shingles in a sagging roof, and the chimney.
      const s = pen(l);
      stoneFill(s, path().rect(186, 16, 24, 50), 184, 214, 0.8);
      masonry(l, 93, 12, 9, 250, 20);
      s.fill(path().moveTo(18, 114).quadTo(36, 78, 58, 32).quadTo(136, 42, 214, 32).quadTo(236, 78, 254, 114).quadTo(136, 126, 18, 114).close(), linear(30, 30, 240, 110, [[0, "#6d7f98"], [0.5, "#42506e"], [1, "#222a44"]]));
      const roof = l.silhouette();
      l.withMask(roof, () => {
        for (let r = 0; r < 10; r++) for (let c = -1; c < 24; c++) {
          const x = 10 + c * 11 + (r & 1) * 5.5, y = 34 + r * 9;
          if (y < 40 && x > 180 && x < 214) continue;
          const k = h01(c, r, 95);
          s.fill(path().roundRect(x, y, 10.4, 11, [0, 0, 4, 4]), k > 0.72 ? "#5c8468" : k > 0.4 ? "#5a6c8a" : "#3c4866", { opacity: 0.6 });
          s.stroke(path().moveTo(x, y + 8).quadTo(x + 5, y + 12.5, x + 10.4, y + 8), 1.1, "#141a2c", { opacity: 0.8 });
        }
      });
      l.innerShadow({ dx: -2, dy: -4, blur: 6, color: "#02060e", opacity: 0.5 });
      l.bevel({ size: 2, highlight: "#d6ecff", shadow: "#03070c", strength: 0.55 });
    });
    shadeInside(p, (_x, y) => (y > 114 && y < 134 ? [6, 10, 22, ss(134, 114, y) * 170] : null));
    // Windows and the door, dark until the mill wakes.
    for (const [x, y] of [[62, 122], [122, 122], [182, 122]]) v.roundRect(x, y, 28, 28, 3, "#0d1626");
    v.fill(arch(136, 232, 17, 56), "#2b1d20");
    for (const x of [126, 136, 146]) v.line(x, 190, x, 231, 1, "#120c12");
    v.circle(147, 208, 1.8, "#e0b060");
    v.stroke(arch(136, 233, 20, 61), 4, "#94a4a8");
    grassLine(v, 28, 112, 233, 8);
    grassLine(v, 160, 250, 233, 9);
    ivy(v, 232, 230, 48, -0.35, 12);
  });
  defineSprite("mill.glow", { w: 270, h: 250, origin: [0.5, 232 / 250], density: 1, smooth: true }, (p) => {
    const v = pen(p);
    for (const [x, y] of [[62, 122], [122, 122], [182, 122]]) {
      v.roundRect(x + 1, y + 1, 26, 26, 2, radial(x + 14, y + 17, 20, [[0, "#fff6cc"], [0.6, "#ffc262"], [1, "#e87a30"]]));
      v.line(x + 14, y, x + 14, y + 28, 2, "#33262a");
      v.line(x, y + 14, x + 28, y + 14, 2, "#33262a");
    }
    p.glowOutside("#ff9a40", 4, 0.7);
  });
  defineSprite("mill.wheel", { w: 124, h: 124, density: 1.5 }, (p) => {
    p.layer((l) => {
      const v = pen(l);
      v.translate(62, 62);
      for (let i = 0; i < 12; i++) {
        v.save().rotate((i / 12) * TAU);
        v.line(0, 0, 50, 0, 3.4, "#5a4238");
        v.roundRect(42, -7, 17, 14, 1.5, linear(42, -7, 42, 7, [[0, "#a07a58"], [1, "#46302c"]]));
        v.restore();
      }
      for (const r of [50, 40]) {
        v.ring(0, 0, r, 4.4, "#3c2a2a");
        v.ring(0, 0, r + 1, 1.4, "#a88464");
      }
      v.circle(0, 0, 9, radial(-3, -3, 12, [[0, "#c09a70"], [1, "#3c2a2a"]]));
      v.circle(0, 0, 3, "#1c1418");
      barkGrain(l, 97, 0.4, 0.4);
    });
  });
  defineSprite("bridge", { w: 176, h: 88, density: 1.5 }, (p) => {
    const v = pen(p);
    v.roundRect(12, 22, 152, 58, 8, "#030a10", { opacity: 0.6 });
    p.blur(3);
    p.layer((l) => {
      const s = pen(l);
      for (let i = 0; i < 17; i++) {
        const x = 8 + i * 9.5, u = i / 8 - 1, y = 18 + u * u * 5 + (h01(i, 1, 3) - 0.5) * 3, k = h01(i, 2, 3);
        s.roundRect(x, y, 8.8, 50 + (h01(i, 3, 3) - 0.5) * 4, 1.6, linear(0, y, 0, y + 50, [[0, k > 0.5 ? "#b49a7c" : "#a08468"], [1, k > 0.5 ? "#7a5f50" : "#664c44"]]));
      }
      barkGrain(l, 98, 0.8, 0.12);
      l.bevel({ size: 1, highlight: "#f0e4d0", shadow: "#0a0608", strength: 0.5 });
    });
    p.layer((l) => {
      const s = pen(l);
      for (const y of [14, 66]) {
        s.stroke(path().moveTo(8, y + 4).quadTo(88, y - 8, 168, y + 4), 4, "#7a5e4c");
        s.stroke(path().moveTo(8, y + 3).quadTo(88, y - 9, 168, y + 3), 1.2, "#cdb394");
        for (const x of [10, 62, 114, 166]) s.roundRect(x - 3, y - 8, 6, 19, 2, linear(x - 3, 0, x + 3, 0, [[0, "#b0906e"], [1, "#4a3634"]]));
      }
    });
  });

  // --- The hollow oak ---
  defineSprite("oak", { w: 440, h: 400, origin: [0.5, 372 / 400], density: 1.2 }, (p) => {
    const v = pen(p), cx = 220, base = 372;
    v.ellipse(cx + 8, base + 2, 196, 22, radial(cx + 8, base + 2, 196, [[0, "#040c12ee"], [0.6, "#040c1288"], [1, "#040c1200"]], 22));
    p.layer((l) => {
      const t = pen(l);
      const wood = linear(cx - 100, 0, cx + 110, 0, [[0, "#9a7c68"], [0.4, "#5f4644"], [1, "#241a26"]]);
      // Roots first, then the great trunk with its limbs.
      for (const [x, y, w] of [[-172, 8, 15], [-128, 20, 18], [-60, 24, 20], [66, 24, 20], [134, 18, 18], [178, 6, 14]] as const) t.stroke(path().moveTo(cx + x * 0.3, base - 62).quadTo(cx + x * 0.56, base - 8, cx + x, base + y - 6), w, wood);
      t.fill(path().moveTo(cx - 96, base + 2).quadTo(cx - 72, base - 70, cx - 78, 150).lineTo(cx - 40, 110).lineTo(cx + 40, 104).lineTo(cx + 80, 150).quadTo(cx + 70, base - 70, cx + 100, base + 2).quadTo(cx, base + 18, cx - 96, base + 2).close(), wood);
      for (const [x, y, w] of [[-150, 116, 30], [146, 108, 28], [-70, 60, 26], [76, 56, 24]] as const) t.stroke(path().moveTo(cx + x * 0.3, 190).quadTo(cx + x * 0.5, 140, cx + x, y), w, wood);
      barkGrain(l, 120, 0.22, 0.02);
      barkGrain(l, 121, 0.6, 0.05);
      shadeInside(l, (_x, y) => (y < 226 ? [6, 12, 24, ss(226, 140, y) * 205] : null));
      l.bevel({ size: 3, lx: -0.7, ly: -0.5, highlight: "#c4e0dc", shadow: "#05080e", strength: 0.55 });
      // The hollow, with a lip of old wood.
      const hole = path().moveTo(cx - 34, base - 2).cubicTo(cx - 48, base - 70, cx - 30, base - 122, cx + 4, base - 124).cubicTo(cx + 38, base - 118, cx + 44, base - 60, cx + 32, base - 2).quadTo(cx, base + 6, cx - 34, base - 2).close();
      t.stroke(hole, 9, "#a5876c");
      t.stroke(hole, 4, "#3a282a");
      t.fill(hole, linear(0, base - 120, 0, base, [[0, "#070610"], [1, "#22140f"]]));
    });
    // Shelf fungus and moss.
    for (const [x, y, r] of [[-66, 262, 12], [-58, 282, 9], [70, 246, 11], [74, 270, 8]] as const) {
      v.ellipse(cx + x, y, r, r * 0.42, "#2a4a58");
      v.ellipse(cx + x, y - 2, r, r * 0.38, linear(0, y - 5, 0, y + 3, [[0, "#d8fff0"], [1, "#58a8a8"]]));
    }
    ivy(v, cx + 78, base - 8, 60, -0.12, 31);
    ivy(v, cx - 84, base - 4, 38, 0.2, 32);
    const pal: Foliage = { deep: "#141d20", dark: "#26382e", mid: "#46613a", light: "#7e8c46", tip: "#cdb968", rim: "#f0e4a8" };
    crown(p, ...([[-138, 138, 72, 50, 8, 1], [140, 132, 70, 52, 8, 2], [-72, 82, 86, 62, 11, 3], [80, 76, 84, 60, 11, 4], [0, 66, 88, 58, 12, 5]] as const).map(([x, y, rx, ry, clumps, seed]) => ({ cx: cx + x, cy: y, rx, ry, clumps, seed: 130 + seed, pal, leaves: 20 })));
    grassLine(v, 40, 176, base + 4, 14);
    grassLine(v, 262, 400, base + 4, 15);
  });
  defineSprite("oak.glow", { w: 110, h: 150, origin: [0.5, 0.94], density: 1, smooth: true }, (p) => {
    const v = pen(p);
    v.fill(path().moveTo(23, 140).cubicTo(11, 74, 28, 26, 58, 22).cubicTo(88, 28, 94, 84, 84, 140).quadTo(55, 147, 23, 140).close(), linear(0, 22, 0, 142, [[0, "#a03c1400"], [0.35, "#d8641ecc"], [0.8, "#ffbe5a"], [1, "#fff0b8"]]));
    // A stair of light going down inside.
    for (let i = 0; i < 4; i++) v.ellipse(54, 136 - i * 13, 28 - i * 5, 4, "#fff6d0", { opacity: 0.55 - i * 0.11 });
    p.glowOutside("#ff8a30", 5, 0.5);
  });

  // --- The mushroom ring ---
  const CAPS = [[45, 34, 36, 24], [40, 48, 30, 19], [48, 26, 32, 25]] as const;
  const bigCap = (v: Pen, i: number, glow: boolean): void => {
    const [x, y, rx, ry] = CAPS[i];
    const dome = path().moveTo(x - rx, y + 4).cubicTo(x - rx, y - ry * 1.35, x + rx, y - ry * 1.35, x + rx, y + 4).quadTo(x, y + 14, x - rx, y + 4).close();
    const tones = [["#ffd0f4", "#d068d8", "#6a3aa8"], ["#c8f4ff", "#62a8f0", "#3a48a8"], ["#e8d0ff", "#9a70f0", "#46349a"]][i];
    if (glow) v.fill(dome, radial(x, y + 8, rx * 1.1, [[0, "#ffffffdd"], [0.4, `${tones[1]}99`], [1, `${tones[1]}00`]], ry * 1.2));
    else {
      v.ellipse(x, y + 6, rx * 0.94, 7, "#241a48");
      for (let k = -8; k <= 8; k++) v.line(x + k * 1.6, y + 9, x + k * rx * 0.11, y + 5 + (1 - Math.abs(k) / 9) * 6, 0.8, "#b89af0", { opacity: 0.6 });
      v.fill(dome, radial(x - rx * 0.35, y - ry * 0.7, rx * 1.6, [[0, tones[0]], [0.4, tones[1]], [1, tones[2]]]));
    }
    for (const [dx, dy, r] of [[-0.45, -0.35, 0.13], [0.1, -0.68, 0.15], [0.5, -0.22, 0.12], [-0.08, -0.12, 0.09], [-0.72, 0, 0.07]] as const) v.ellipse(x + dx * rx, y + dy * ry, r * rx, r * rx * 0.72, "#fff2ff", { opacity: glow ? 0.95 : 0.85 });
  };
  const CAP = { w: 92, h: 112, origin: [0.5, 0.92] as [number, number] };
  defineVariants("cap", 3, { ...CAP, density: 1.75, normal: "bevel" }, (p, { index: i }) => {
    const v = pen(p), [x, y] = CAPS[i];
    contact(v, 47, 103, 26, 7);
    v.fill(path().moveTo(x - 7, y).quadTo(x - 9, 74, 34, 102).quadTo(46, 107, 58, 102).quadTo(x + 8, 74, x + 7, y).close(), linear(34, 0, 58, 0, [[0, "#f0ecff"], [0.5, "#a8a0d0"], [1, "#4c4680"]]));
    v.ellipse(x, y + 24, 13, 4, "#d8d0f4");
    bigCap(v, i, false);
    grassLine(v, 28, 64, 103, 20 + i);
    p.bevel({ size: 1.4, highlight: "#f4ecff", shadow: "#080414", strength: 0.35 });
  });
  defineVariants("cap.glow", 3, { ...CAP, density: 0.75, smooth: true }, (p, { index: i }) => bigCap(pen(p), i, true));

  // --- Water, marsh and clearing ---
  defineVariants("water", 2, { w: 96, h: 96, density: 0.75, smooth: true }, (p, { index: i }) => {
    p.shade((x, y, u, v) => {
      const r = Math.hypot(u - 0.5, v - 0.5) * 2 + noise.fbm(u * 3, v * 3, { seed: 140 + i, octaves: 3 }) * 0.22;
      const a = ss(1, 0.72, r);
      return a > 0.004 ? [255, 255, 255, a * 255] : null;
    });
  });
  /** Short bright strokes that ride on water: ripples, moonlight, reflections. */
  defineSprite("glint", { w: 48, h: 7, density: 1.5 }, (p) => {
    pen(p).fill(path().moveTo(0, 3.5).quadTo(24, 0, 48, 3.5).quadTo(24, 7, 0, 3.5).close(), linear(0, 0, 48, 0, [[0, "#ffffff00"], [0.5, "#ffffff"], [1, "#ffffff00"]]));
  });
  defineSprite("moon", { w: 120, h: 50, density: 1, smooth: true }, (p) => {
    const v = pen(p);
    v.ellipse(60, 25, 58, 23, radial(60, 25, 58, [[0, "#dff0ff88"], [0.5, "#a8d0ff33"], [1, "#a8d0ff00"]], 23));
    v.ellipse(60, 25, 34, 12.5, "#f2f8ff");
    for (const [x, y, r] of [[50, 22, 7], [68, 27, 9], [60, 19, 4], [76, 21, 4]] as const) v.ellipse(x, y, r, r * 0.36, "#b8d0ec", { opacity: 0.7 });
    for (const y of [16, 29, 33]) v.rect(20, y, 80, 1.1, "#4a7898", { opacity: 0.7, blend: "inside" });
  });
  defineVariants("reed", 3, { w: 48, h: 74, origin: [0.5, 0.93], density: 1.75 }, (p, { index: i }) => {
    const v = pen(p);
    contact(v, 24, 69, 15, 3.4);
    for (let k = 0; k < 15; k++) blade(v, 10 + h01(k, i, 1) * 28, 69, 30 + h01(k, i, 2) * 32, (h01(k, i, 3) - 0.5) * 22, 1.5, "#16302c", ["#5c8a58", "#88a45c", "#3f7060"][k % 3]);
    if (i < 2) for (let k = 0; k < 4; k++) {
      const x = 13 + k * 7.5, y = 8 + h01(k, i, 4) * 16;
      v.line(x, y, x + 1, 66, 1, "#6a8a58");
      v.roundRect(x - 1.9, y + 3, 4, 13, 2, linear(x - 2, 0, x + 2, 0, [[0, "#b8845c"], [1, "#4a2c26"]]));
    }
  });
  defineVariants("lily", 2, { w: 46, h: 24, density: 2 }, (p, { index: i }) => {
    const v = pen(p);
    for (const [x, y, r] of [[16, 14, 13], [34, 10, 9]] as const) {
      v.ellipse(x + 1, y + 1.4, r, r * 0.46, "#04141c", { opacity: 0.5 });
      v.fill(path().ellipseArc(x, y, r, r * 0.46, 0.5, 5.9).lineTo(x, y).close(), radial(x - r * 0.4, y - r * 0.3, r * 1.6, [[0, "#9ad08a"], [0.5, "#3f8462"], [1, "#1d4c48"]]));
    }
    if (i) {
      for (let k = -3; k <= 3; k++) leaf(v, 16 + k * 2, 9 - Math.abs(k) * 0.4, 5, 1.7, -Math.PI / 2 + k * 0.38, k % 2 ? "#ffc4dc" : "#fff2f6");
      v.circle(16, 10, 1.6, "#ffe08a");
    }
  });
  defineVariants("log", 3, { w: 128, h: 58, origin: [0.5, 0.82], density: 1.6, normal: "bevel" }, (p, { index: i }) => {
    const v = pen(p);
    contact(v, 65, 48, i === 2 ? 30 : 58, 8);
    p.layer((l) => {
      const s = pen(l);
      if (i === 2) {
        // A stump, rings showing.
        s.fill(path().moveTo(44, 24).quadTo(46, 40, 34, 50).quadTo(64, 56, 94, 50).quadTo(82, 40, 84, 24).close(), linear(40, 0, 90, 0, [[0, BARK[0]], [0.5, BARK[1]], [1, BARK[2]]]));
        barkGrain(l, 150);
        s.ellipse(64, 24, 20, 7.5, "#c0a07c");
        for (const r of [15, 10, 5]) s.stroke(path().ellipse(64, 24, r, r * 0.38), 0.9, "#7c5c48");
      } else {
        s.fill(path().moveTo(14, 22).quadTo(64, 14 + i * 6, 112, 20).quadTo(120, 32, 112, 46).quadTo(64, 52, 14, 46).close(), linear(0, 16, 0, 50, [[0, "#86706a"], [0.5, "#4c3c42"], [1, "#1d1720"]]));
        barkGrain(l, 151 + i, 0.05, 0.6);
        s.ellipse(14, 34, 7, 12, "#a88a6c");
        s.ellipse(14, 34, 4.4, 8, "#1c1418");
        if (i) s.stroke(path().moveTo(84, 24).quadTo(90, 12, 100, 8), 6, BARK[0]);
      }
      shadeInside(l, (x, y) => {
        const a = ss(0.1, 0.5, noise.fbm(x / 9, y / 7, { seed: 155 + i, octaves: 4 }) + (30 - y) / 26);
        return a > 0 ? [66, 118, 76, a * 225] : null;
      });
      l.bevel({ size: 1.6, highlight: "#d4ecd8", shadow: "#03070c", strength: 0.5 });
    });
    if (i < 2) for (const [x, y, r] of [[44, 40, 5], [52, 36, 3.6], [88, 38, 4.6]] as const) {
      v.ellipse(x, y, r, r * 0.5, "#e8a45c");
      v.ellipse(x, y - 1, r * 0.8, r * 0.3, "#ffe0a8");
    }
    grassLine(v, i === 2 ? 38 : 16, i === 2 ? 92 : 112, 50, 24 + i);
  });

  // --- Lantern posts, flowers ---
  const post = (v: Pen): void => {
    contact(v, 17, 91, 11, 3.4);
    v.roundRect(11.5, 14, 5, 78, 1.6, linear(11, 0, 17, 0, [[0, "#9a8478"], [0.5, "#5a4640"], [1, "#2a1e22"]]));
    v.stroke(path().moveTo(14, 26).quadTo(14, 9, 31, 11), 3, "#6a5248");
    v.stroke(path().moveTo(14, 25).quadTo(15, 9, 31, 10), 0.9, "#c8b09c");
    for (const y of [30, 84]) v.roundRect(10.4, y, 7.2, 3, 1, "#8c9aa0");
    v.line(31, 11, 31, 17, 1, "#c8b09c");
  };
  const lamp = (v: Pen, lit: boolean): void => {
    v.fill(path().moveTo(23.5, 22).lineTo(31, 15.5).lineTo(38.5, 22).close(), "#5a4640");
    v.roundRect(25, 22, 12, 15, 2.4, lit ? radial(31, 31, 10, [[0, "#ffffff"], [0.35, "#fff0b0"], [0.75, "#ffb84e"], [1, "#e8782a"]]) : linear(25, 22, 37, 37, [[0, "#4a6674"], [0.5, "#1c2c3a"], [1, "#101a26"]]));
    for (const x of [25, 37]) v.line(x, 22, x, 37, 1.3, "#3a2c2a");
    v.roundRect(23.8, 36.4, 14.4, 2.8, 1, "#6a5248");
  };
  const POST = { w: 46, h: 98, origin: [14 / 46, 92 / 98] as [number, number], density: 2 };
  defineSprite("post", POST, (p) => { const v = pen(p); post(v); lamp(v, false); p.bevel({ size: 1, highlight: "#d8e8e8", strength: 0.4 }); });
  defineSprite("post.lit", { ...POST, density: 1.5 }, (p) => lamp(pen(p), true));
  // Star flowers, white so a place can tint them.
  defineVariants("star", 3, { w: 40, h: 26, origin: [0.5, 0.85], density: 1.75 }, (p, { index: i }) => {
    const v = pen(p);
    for (let k = 0; k < 7; k++) {
      const x = 5 + h01(k, i, 5) * 30, y = 5 + h01(k, i, 6) * 14, r = 2.6 + h01(k, i, 7) * 1.7;
      v.line(x, y, x + 1, 23, 0.7, "#6a9a88", { opacity: 0.7 });
      v.fill(path().star(x, y, r * 1.25, r * 0.5, 5, h01(k, i, 8) * 6), "#ffffff");
      v.circle(x, y, r * 0.32, "#d8b070");
    }
  });

  /** Small crisp things that give the ground its grain: grass flecks, clover, fallen leaves. */
  defineVariants("fleck", 6, { w: 44, h: 28, density: 2 }, (p, { index: i }) => {
    const v = pen(p);
    for (let k = 0; k < (i < 3 ? 13 : 7); k++) {
      const x = 4 + h01(k, i, 11) * 36, y = 5 + h01(k, i, 12) * 19, q = h01(k, i, 13);
      if (i < 3) blade(v, x, y + 3, 4 + q * 5, (h01(k, i, 14) - 0.5) * 6, 0.6, "#2c5c4a", ["#7cb884", "#5a9a78", "#a0c878"][(k + i) % 3]);
      else if (i === 3) for (let j = 0; j < 3; j++) v.circle(x + Math.cos(j * 2.1 + q) * 1.7, y + Math.sin(j * 2.1 + q) * 1.3, 1.5, j ? "#4c8c64" : "#6cac78");
      else leaf(v, x, y, 2.6 + q * 1.6, 1.2, q * 6.3, i === 4 ? ["#c08048", "#a05c38", "#d8a860"][k % 3] : ["#5c7c88", "#3c5c6c", "#8098a0"][k % 3]);
    }
    p.dropShadow({ dx: 0.4, dy: 0.7, blur: 0.5, color: "#030a0e", opacity: 0.5 });
  });

  // --- Light and air ---
  defineVariants("wash", 2, { w: 320, h: 220, density: 0.25, smooth: true }, (p, { index: i }) => {
    p.shade((_x, _y, u, v) => {
      const n = noise.fbm(u * 3.4, v * 2.6, { seed: 160 + i, octaves: 2 });
      const a = ss(1, 0.3, Math.hypot(u - 0.5, v - 0.5) * 2 + n * 0.5) * (0.85 + noise.perlin(u * 5, v * 4, 162) * 0.3);
      return a > 0.004 ? [255, 255, 255, Math.min(1, a) * 255] : null;
    });
  });
  /** A thread of light rising from an ember. */
  defineSprite("rise", { w: 30, h: 110, origin: [0.5, 1], density: 1, smooth: true }, (p) => {
    p.shade((_x, _y, u, v) => {
      const across = Math.max(0, 1 - Math.abs(u - 0.5) * 2 * (1.9 - v * 0.9)), a = across * across * ss(0, 0.75, v) * ss(1, 0.93, v);
      return a > 0.004 ? [255, 255, 255, a * 255] : null;
    });
  });
  /** A soft ring of light on the ground. */
  defineSprite("wave", { w: 120, h: 80, density: 1.5 }, (p) => {
    p.shade((_x, _y, u, v) => {
      const r = Math.hypot(u - 0.5, v - 0.5) * 2, a = ss(0.55, 0.9, r) * ss(1, 0.92, r) + ss(0, 0.9, r) * ss(1, 0.9, r) * 0.18;
      return a > 0.004 ? [255, 255, 255, Math.min(1, a) * 255] : null;
    });
  });
  /** A shadow thrown along +x from its foot, widening and fading. */
  defineSprite("cast", { w: 160, h: 64, origin: [0.04, 0.5], density: 0.5, smooth: true }, (p) => {
    p.shade((_x, _y, u, v) => {
      const half = 0.16 + u * 0.3;
      const a = ss(half + 0.03 + u * 0.12, half * 0.45, Math.abs(v - 0.5)) * ss(1, 0.1, u) * ss(0, 0.05, u);
      return a > 0.004 ? [4, 10, 20, a * 235] : null;
    });
  });
  /** Near leaves, out of focus, that pass between the eye and the wood. */
  defineVariants("near", 2, { w: 400, h: 230, density: 0.6, smooth: true }, (p, { index: i }) => {
    const v = pen(p);
    for (let k = 0; k < 8; k++) v.stroke(path().moveTo(200, i ? 4 : 116).quadTo(200 + Math.cos(k * 0.8) * 90, 100 + Math.sin(k * 1.7) * 50, 200 + Math.cos(k * 0.8) * 165, 115 + Math.sin(k * 0.8) * 86), 5, "#04101a");
    for (let k = 0; k < 260; k++) {
      const a = h01(k, i, 171) * TAU, d = Math.sqrt(h01(k, i, 172)) * (0.8 + noise.fbm(Math.cos(a) * 1.5 + 4, Math.sin(a) * 1.5, { seed: 175 + i, octaves: 2 }) * 0.5);
      const x = 200 + Math.cos(a) * d * 178, y = 115 + Math.sin(a) * d * 98;
      leaf(v, x, y, 17 + h01(k, i, 173) * 9, 6, h01(k, i, 174) * 6, k % 9 === 0 ? "#123a44" : k % 3 ? "#061622" : "#0a222e", 0.97);
    }
    p.blur(0.9);
  });

  // --- The small lives of the wood ---
  defineVariants("hare", 2, { w: 40, h: 34, origin: [0.5, 0.9], density: 2.5 }, (p, { index: i }) => {
    const v = pen(p), fur = linear(8, 8, 30, 32, [[0, "#d8dce8"], [0.5, "#9098b0"], [1, "#4c5470"]]);
    contact(v, 20, 30.5, 12, 2.4);
    if (i) {
      v.ellipse(18, 19, 11, 6, fur);
      for (const [x, y] of [[4, 25], [8, 27], [31, 25], [34, 22]]) v.line(x > 20 ? 26 : 11, 21, x, y, 2.6, "#8088a4");
    } else {
      v.ellipse(17, 23, 9.5, 7.5, fur);
      v.ellipse(14, 28, 7, 2.6, "#7880a0");
      v.line(25, 24, 26, 30, 2.6, "#9098b0");
    }
    const hx = i ? 30 : 26, hy = i ? 14 : 15;
    for (const [dx, a] of [[-2, -0.35], [1, -0.02]]) leaf(v, hx + dx - (i ? 5 : 1), hy - 8 + (i ? 2 : 0), 6.5, 1.5, -Math.PI / 2 + a - (i ? 0.7 : 0), dx > 0 ? "#c8cede" : "#7c84a0");
    v.ellipse(hx, hy, 5, 4.3, fur);
    v.circle(hx + 2, hy - 0.8, 0.9, "#0c1020");
    v.circle(i ? 7 : 8, i ? 16 : 22, 2.6, "#f4f8ff");
  });
  defineVariants("frog", 2, { w: 28, h: 22, origin: [0.5, 0.86], density: 2.5 }, (p, { index: i }) => {
    const v = pen(p), skin = linear(4, 4, 22, 20, [[0, "#c8f088"], [0.5, "#5ca05c"], [1, "#204c44"]]);
    if (i) for (const s of [-1, 1]) v.stroke(path().moveTo(9, 12).quadTo(3, 12 + s * 4, 2, 17 + s), 2, "#4c9054");
    else for (const x of [6, 21]) v.ellipse(x, 16, 4, 2.4, "#3c7c50");
    v.ellipse(14, i ? 11 : 13, 8, i ? 4.6 : 5.6, skin);
    for (const x of [11, 18]) {
      v.circle(x, i ? 6.6 : 7.6, 2.5, "#8cc86c");
      v.circle(x + 0.4, i ? 6.4 : 7.4, 1.3, "#0c1810");
      v.circle(x, i ? 6 : 7, 0.5, "#ffffff");
    }
  });
  defineVariants("deer", 2, { w: 88, h: 96, origin: [0.5, 0.95], density: 1.75 }, (p, { index: i }) => {
    const v = pen(p), coat = linear(16, 30, 66, 80, [[0, "#f4fbff"], [0.5, "#b4cce8"], [1, "#6c86b8"]]);
    contact(v, 42, 91, 26, 4);
    for (const [x, t] of [[24, 0], [32, 1], [52, 0], [59, 1]]) v.stroke(path().moveTo(x, 62).quadTo(x + (t ? 2 : -2), 76, x, 90), 3.4, t ? "#8ca4cc" : "#c8dcf0");
    v.fill(path().smoothPolygon([[16, 54], [24, 46], [44, 47], [60, 44], [66, 54], [60, 66], [40, 67], [22, 67]]), coat);
    leaf(v, 15, 52, 5, 2, 1.1, "#ffffff");
    const [hx, hy] = i ? [73, 72] : [72, 28];
    v.stroke(path().moveTo(58, 53).quadTo(66, i ? 56 : 46, hx - 3, hy + 2), 9, coat);
    v.fill(path().smoothPolygon([[hx - 7, hy - 4], [hx, hy - 5], [hx + 8, hy + 2], [hx + 7, hy + 6], [hx - 2, hy + 5]]), coat);
    leaf(v, hx - 9, hy - 5, 5, 1.8, 0.5, "#dcecff");
    v.circle(hx + 0.5, hy - 0.6, 1.1, "#10182c");
    for (const s of [-1, 1]) {
      const b = path().moveTo(hx - 3, hy - 5).quadTo(hx - 6 + s * 9, hy - 14, hx - 4 + s * 7, hy - 25);
      v.stroke(b, 1.6, "#fff2c0");
      for (const [t, l] of [[-12, 6], [-19, 7]]) v.line(hx - 4 + s * 6, hy + t, hx - 4 + s * (6 + l), hy + t - 7, 1.2, "#fff2c0");
    }
    for (const [x, y] of [[30, 53], [38, 51], [46, 54], [35, 58]]) v.circle(x, y, 1.3, "#ffffff", { opacity: 0.8 });
  });
  defineVariants("owl", 2, { w: 30, h: 36, origin: [0.5, 0.95], density: 2.5 }, (p, { index: i }) => {
    const v = pen(p);
    v.fill(path().smoothPolygon([[15, 4], [25, 8], [26, 22], [20, 33], [10, 33], [4, 22], [5, 8]]), linear(4, 4, 26, 32, [[0, "#c8b498"], [0.5, "#84705f"], [1, "#3a3038"]]));
    for (const x of [6, 24]) leaf(v, x, 6, 4, 1.6, x < 15 ? 0.9 : 2.2, "#a08c78");
    for (let k = 0; k < 9; k++) v.stroke(path().moveTo(10 + (k % 3) * 4, 20 + Math.floor(k / 3) * 4).quadTo(12 + (k % 3) * 4, 22.5 + Math.floor(k / 3) * 4, 14 + (k % 3) * 4, 20 + Math.floor(k / 3) * 4), 0.8, "#f0dcc0", { opacity: 0.6 });
    for (const x of [10, 20]) {
      v.circle(x, 12, 5, "#e8d8c0");
      if (i) v.line(x - 3, 12.6, x + 3, 12.6, 1.2, "#3a3038");
      else {
        v.circle(x, 12, 3.8, "#ffcc50");
        v.circle(x, 12, 2, "#140c10");
        v.circle(x - 1, 11, 0.8, "#ffffff");
      }
    }
    v.fill(path().moveTo(13.4, 14).lineTo(16.6, 14).lineTo(15, 18).close(), "#e8a040");
  });
}

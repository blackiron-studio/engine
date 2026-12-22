// Trees, bushes, flowers, grasses, wheat and rocks. Everything is lit by the same low sun from
// the left: silhouette first, then clumps with their own light, then warm and cool sides.
// Plants stand on their origin, so the scene can bend them in the wind from the root.

import { type Painter, defineSprite, defineVariants, linear, path, pen, radial } from "@blackiron-studio/engine/art";
import { D, fbm, overlay, sstep, sunlit, worley } from "./kit.ts";

interface Rng { range(a: number, b: number): number; next(): number }

const wobbly = (cx: number, cy: number, r: number, ry: number, rng: Rng, n = 10, rough = 0.1) => {
  const pts: [number, number][] = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2, k = 1 + rng.range(-rough, rough);
    pts.push([cx + Math.cos(a) * r * k, cy + Math.sin(a) * ry * k]);
  }
  return path().smoothPolygon(pts);
};

interface Leaves { deep: string; dark: string; mid: string; light: string; sun: string }
const OAK: Leaves = { deep: "#28502f", dark: "#3f7a35", mid: "#74a53b", light: "#b4cc52", sun: "#eef08c" };
const OLIVE: Leaves = { deep: "#3a5228", dark: "#5f8030", mid: "#95a83c", light: "#ccc95a", sun: "#f7ec96" };
const BIRCH: Leaves = { deep: "#4a5d25", dark: "#81912f", mid: "#bab43f", light: "#e6cf57", sun: "#fff0a0" };

/** A canopy from leafy clumps, back to front: each has a ragged edge, a lit crown and shade beneath. */
function canopy(p: Painter, rng: Rng, clumps: readonly (readonly [number, number, number])[], c: Leaves): void {
  const layer = p.blank(), v = pen(layer);
  for (const [x, y, r] of clumps) {
    // Shade the clumps behind, then ragged leaves round the rim, then the body.
    v.fill(wobbly(x + 1.2, y + 2, r * 1.02, r * 0.92, rng), c.deep, { opacity: 0.55, blend: "inside" });
    const n = Math.round(r * 2.6);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + rng.range(-0.1, 0.1), lit = -Math.cos(a) * 0.75 - Math.sin(a) * 0.6;
      const lx = x + Math.cos(a) * r * rng.range(0.9, 1.02), ly = y + Math.sin(a) * r * 0.88 * rng.range(0.9, 1.02);
      v.ellipse(lx, ly, rng.range(1.3, 2.3), rng.range(1, 1.7), lit > 0.45 ? c.light : lit > -0.1 ? c.mid : c.dark);
    }
    v.fill(wobbly(x, y, r * 0.95, r * 0.86, rng), radial(x - r * 0.45, y - r * 0.45, r * 1.5, [[0, c.light], [0.35, c.mid], [0.8, c.dark], [1, c.deep]]));
    // Loose dabs of leaves: bright toward the sun, dark away from it.
    for (let i = 0; i < r * 5; i++) {
      const a = rng.range(0, Math.PI * 2), k = Math.sqrt(rng.next()) * 0.92, dx = Math.cos(a) * k, dy = Math.sin(a) * k;
      const lit = -dx * 0.8 - dy * 0.7 + rng.range(-0.25, 0.25);
      v.ellipse(x + dx * r, y + dy * r * 0.86, rng.range(0.9, 1.9), rng.range(0.6, 1.1), lit > 0.55 ? c.sun : lit > 0.15 ? c.light : lit > -0.35 ? c.mid : c.deep, { opacity: lit > 0.55 ? 0.85 : 0.55 });
    }
  }
  sunlit(layer, 0.9);
  p.composite(layer);
}

const TREE = { w: 60, h: 78, origin: [0.5, 0.945] as [number, number], density: D };

defineVariants("tree.oak", 2, TREE, (p, { rng, index }) => {
  const v = pen(p), bark = linear(25, 0, 36, 0, [[0, "#d29a63"], [0.4, "#8f5f3d"], [1, "#4a3240"]]);
  v.fill(path().moveTo(24.5, 74.4).quadTo(28.4, 70, 28, 60).lineTo(28.2, 44).lineTo(32, 44).lineTo(32.4, 60).quadTo(32.4, 70, 36, 74.2).quadTo(30, 75.8, 24.5, 74.4).close(), bark);
  v.line(30, 55, 21, 42, 2.4, "#8a5c3c"); v.line(30.6, 53, 39.5, 42, 2, "#5e4038");
  canopy(p, rng, index ? [[30, 42, 17], [17, 41, 10.5], [43, 41, 10], [22, 29, 11.5], [39, 28, 11], [30, 21, 12.5], [28, 37, 11]] : [[30, 43, 18], [16, 38, 11], [44, 39, 10.5], [21, 26, 10.5], [36, 24, 13], [27, 17, 9.5], [30, 37, 12]], index ? OLIVE : OAK);
});

defineSprite("tree.birch", TREE, (p, { rng }) => {
  const v = pen(p);
  v.fill(path().moveTo(27.4, 74.2).quadTo(29, 66, 28.6, 40).lineTo(31.6, 40).quadTo(31.6, 66, 33, 74.2).quadTo(30, 75.4, 27.4, 74.2).close(), linear(27, 0, 33, 0, [[0, "#fff8e2"], [0.5, "#dccfbd"], [1, "#7f7a94"]]));
  for (let i = 0; i < 6; i++) v.line(28.8, 46 + i * 4.7 + rng.range(-1, 1), 30.2 + rng.range(0, 1), 46.4 + i * 4.7, 0.8, "#4b3c40", { opacity: 0.75 });
  canopy(p, rng, [[30, 45, 11], [22, 39, 8.5], [38, 40, 8.5], [24, 28, 9], [36, 28, 9], [30, 17, 9], [30, 33, 9.5]], BIRCH);
});

defineSprite("tree.pine", TREE, (p, { rng }) => {
  const v = pen(p);
  v.fill(path().moveTo(27, 74.2).lineTo(28.4, 58).lineTo(31.8, 58).lineTo(33.4, 74.2).quadTo(30, 75.4, 27, 74.2).close(), linear(27, 0, 34, 0, [[0, "#bf8a5a"], [1, "#46303a"]]));
  const layer = p.blank(), q = pen(layer);
  // Seven whorls of drooping boughs, each needle clump painted on its own.
  for (let i = 0; i < 7; i++) {
    const base = 64 - i * 8.2, half = 20.5 - i * 2.65;
    q.ellipse(31, base - 1, half * 0.86, 4.2, "#17372f", { opacity: 0.75 });
    const n = 11 - i;
    for (const row of [0, 1]) for (let k = 0; k < n; k++) {
      const t = (k + 0.5 + rng.range(-0.2, 0.2)) / n * 2 - 1, x = 30 + t * half * (row ? 0.8 : 1), y = base - (1 - t * t) * -2.4 - row * 3.6 - Math.abs(t) * 1.5;
      const shade = t < -0.35 ? "#a5bf55" : t < 0.1 ? "#6d9a47" : t < 0.5 ? "#3f7341" : "#28543f";
      q.fill(path().moveTo(x - 2.4, y - 4.6).quadTo(x + t * 3.4 + 2.4, y - 2, x + t * 3.6, y + 2.6).quadTo(x + t * 2 - 2.4, y + 0.6, x - 2.4, y - 4.6).close(), shade);
      if (t < 0 && rng.next() < 0.6) q.line(x - 1.6, y - 2.6, x + t * 2.6, y + 0.8, 0.7, "#e4e58c", { opacity: 0.7 });
    }
  }
  q.fill(path().moveTo(30, 2.5).quadTo(32, 10, 34, 15).quadTo(30, 17, 26, 15).quadTo(28.6, 9, 30, 2.5).close(), linear(26, 0, 34, 0, [[0, "#c6d268"], [1, "#2f6040"]]));
  sunlit(layer, 0.8);
  p.composite(layer);
});

defineSprite("tree.palm", TREE, (p, { rng }) => {
  const v = pen(p);
  // A leaning ringed trunk, then fronds from the back round to the front.
  for (let i = 0; i < 15; i++) {
    const t = i / 14, x = 30 + Math.sin(t * 1.5) * 5.5, y = 73 - t * 42;
    v.ellipse(x, y, 3.1 - t * 1.1, 2.1, linear(x - 3, 0, x + 3, 0, [[0, "#e4b478"], [0.5, "#a87647"], [1, "#5b4046"]]));
  }
  const cx = 35.4, cy = 31, layer = p.blank(), q = pen(layer);
  const fronds: [number, number][] = [[-2.7, 21], [-0.45, 21], [-2.05, 20], [-1.15, 19], [2.9, 23], [0.25, 22], [2.35, 20], [0.85, 19]];
  for (const [a, len] of fronds) {
    const ex = cx + Math.cos(a) * len, ey = cy + Math.sin(a) * len * 0.62 + 7, mx = cx + Math.cos(a) * len * 0.55, my = cy + Math.sin(a) * len * 0.75 - 6;
    const sunny = Math.cos(a) < 0;
    for (let i = 1; i <= 15; i++) {
      const t = i / 15, u = 1 - t, x = u * u * cx + 2 * u * t * mx + t * t * ex, y = u * u * cy + 2 * u * t * my + t * t * ey;
      const drop = 7.5 * Math.sin(Math.min(1, t * 1.15) * Math.PI * 0.86) + 1.4;
      for (const side of [-1, 1]) q.line(x, y, x + Math.cos(a) * 2.6 + side * drop * 0.32, y + drop * (side < 0 ? 0.62 : 1), 1.15, sunny ? (side < 0 ? "#cbd45c" : "#86aa42") : side < 0 ? "#6f9c45" : "#31684a");
    }
    q.stroke(path().moveTo(cx, cy).quadTo(mx, my, ex, ey), 0.9, sunny ? "#eee28a" : "#7fa04a");
  }
  sunlit(layer, 0.5);
  p.composite(layer);
  for (const [x, y] of [[33.4, 33.4], [37.4, 34], [35.2, 35.6]]) v.circle(x, y, 2, radial(x - 0.8, y - 0.8, 2.8, [[0, "#d99a58"], [1, "#5a3a30"]]));
  void rng;
});

defineSprite("bush", { w: 32, h: 24, origin: [0.5, 0.88], density: D }, (p, { rng }) => {
  canopy(p, rng, [[16, 14, 7.6], [9.6, 15.2, 5], [22.6, 15, 5.2], [16, 9.6, 5.8]], OAK);
  const v = pen(p);
  for (let i = 0; i < 9; i++) {
    const x = rng.range(6, 25), y = rng.range(6, 18);
    v.circle(x, y, 1.15, i % 3 ? "#ffe9e0" : "#ff9d86"); v.circle(x, y, 0.45, "#ffc44e");
  }
});

const BLOOMS = [["#fff4dc", "#ffb938"], ["#ff8d6b", "#ffe07a"], ["#c79af0", "#fff0b0"]] as const;
defineVariants("flowers", 3, { w: 18, h: 16, origin: [0.5, 0.92], density: D }, (p, { rng, index }) => {
  const v = pen(p);
  for (let i = 0; i < 9; i++) {
    const x = rng.range(3, 15), lean = rng.range(-3, 3);
    v.fill(path().moveTo(x - 0.6, 15).quadTo(x, 11, x + lean, 15 - rng.range(4, 7)).quadTo(x + 0.8, 11, x + 0.6, 15).close(), i % 2 ? "#6d9a3c" : "#9cba4c");
  }
  const spots: [number, number][] = [[4, 7.4], [9.2, 4], [14, 7], [6.8, 10.6], [11.8, 10.8]];
  spots.forEach(([x, y], i) => {
    const [petal, eye] = BLOOMS[(index + (i === 3 ? 1 : 0)) % 3];
    v.line(x, y, x * 0.8 + 1.8, 15, 0.6, "#5d8a3a");
    for (let k = 0; k < 5; k++) {
      const a = (k / 5) * Math.PI * 2 + i;
      v.ellipse(x + Math.cos(a) * 1.35, y + Math.sin(a) * 1.05, 1.15, 0.95, petal);
    }
    v.circle(x, y, 0.8, eye);
  });
});

// Grasses: green, dry gold, and the wiry kind that holds a dune together.
const GRASSES = [["#41702f", "#86aa3e", "#d9dc72"], ["#64792f", "#b3ab48", "#f0dc86"], ["#7d8245", "#c3b56a", "#f3e4a8"]] as const;
defineVariants("tuft", 3, { w: 22, h: 17, origin: [0.5, 0.93], density: D }, (p, { rng, index }) => {
  const v = pen(p), [low, mid, tip] = GRASSES[index];
  for (let i = 0; i < 13; i++) {
    const x = 11 + (i - 6) * 0.95 + rng.range(-0.5, 0.5), lean = (i - 6) * 0.75 + rng.range(-1.5, 1.5), h = rng.range(6.5, 12) + (index === 2 ? 2 : 0), foot = 16.4 - Math.abs(i - 6) * 0.42 - rng.range(0, 1);
    v.fill(path().moveTo(x - 0.75, foot).quadTo(x + lean * 0.15, foot - h * 0.6, x + lean, foot - h).quadTo(x + lean * 0.35 + 0.5, foot - h * 0.5, x + 0.75, foot).close(), linear(0, foot, 0, foot - h, [[0, low], [0.55, mid], [1, tip]]));
  }
});

defineVariants("wheat", 3, { w: 20, h: 30, origin: [0.5, 0.95], density: D }, (p, { rng }) => {
  const v = pen(p);
  for (let i = 0; i < 9; i++) {
    const x = 3 + i * 1.75 + rng.range(-0.6, 0.6), lean = rng.range(-1.2, 2.6), top = rng.range(4, 10), warm = i % 3;
    v.stroke(path().moveTo(x, 28.6).quadTo(x + lean * 0.2, 18, x + lean, top + 4), 0.9, linear(0, 28, 0, 8, [[0, "#8a6a2c"], [0.5, "#c69a3c"], [1, "#e6be55"]]));
    if (i % 2) v.stroke(path().moveTo(x, 22).quadTo(x - 2.6, 17, x - 3.4, 19.4), 0.7, "#bda044");
    for (let k = 0; k < 4; k++) {
      const y = top + k * 1.75, cx = x + lean - k * lean * 0.05;
      v.ellipse(cx - 0.75, y + 0.5, 0.95, 1.25, warm ? "#ffd45f" : "#ffe58d");
      v.ellipse(cx + 0.75, y, 0.95, 1.25, warm === 1 ? "#d98f2b" : "#eaa83a");
    }
    v.line(x + lean, top, x + lean * 1.25, top - 3, 0.45, "#fff0ae");
  }
});

defineSprite("rock", { w: 28, h: 20, origin: [0.5, 0.86], density: D }, (p, { rng }) => {
  const v = pen(p);
  const stone = (pts: [number, number][], cx: number, cy: number, r: number) => v.fill(path().smoothPolygon(pts, 0.7), radial(cx, cy, r, [[0, "#fff0d0"], [0.35, "#cdb896"], [0.7, "#8b7d80"], [1, "#4f4a66"]]));
  stone([[3, 15.6], [4, 9], [8.6, 4.4], [14, 3.4], [18.6, 6.4], [20.6, 12], [19.6, 16.6], [11, 17.8]], 7, 6, 16);
  stone([[17.6, 17.4], [18.4, 13.2], [22, 11.6], [25.4, 14], [25.6, 17.4], [21.6, 18.6]], 19.6, 12.6, 8);
  overlay(p, (x, y) => [122, 146, 58, sstep(0.05, 0.28, fbm(x * 0.2, y * 0.3, { seed: 5, octaves: 3 })) * (1 - sstep(5, 11, y)) * 0.8]);
  overlay(p, (x, y) => { const w = worley(x * 0.13, y * 0.17, 9); return [60, 50, 70, (1 - sstep(0.01, 0.05, w.f2 - w.f1)) * (w.id < 0.4 ? 0.22 : 0)]; });
  p.bevel({ size: 1.4, strength: 0.35, highlight: "#fff6da", shadow: "#33304a" });
  void rng;
});

defineSprite("driftwood", { w: 38, h: 18, origin: [0.5, 0.8], density: D }, (p) => {
  const v = pen(p);
  v.stroke(path().moveTo(4, 13).quadTo(17, 15.6, 33, 8.4), 4.6, linear(0, 6, 0, 17, [[0, "#fff0d2"], [0.5, "#c9ae8c"], [1, "#6c5a66"]]));
  v.line(15, 13, 10, 5.4, 2.3, "#dcc6a2"); v.line(24, 11.6, 29.4, 4, 1.8, "#c4aa88");
  v.stroke(path().moveTo(6, 12.6).quadTo(18, 14.6, 31, 8.6), 0.5, "#7d6a66", { opacity: 0.7 });
  v.circle(33, 8.4, 2, "#e8d3ae"); v.ring(33, 8.4, 1.1, 0.4, "#8a7262");
  // A starfish keeps it company.
  v.fill(path().star(8, 15.4, 2.8, 1.1, 5), "#ff8a5c");
});

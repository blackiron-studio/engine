// The open sea: one large tile of deep colour, one of drifting light, the strip of foam that laps
// the coast, and the rings and glints on top. world/sea.ts moves them.

import { defineSprite, defineVariants, path, pen, radial } from "@blackiron-studio/engine/art";
import { NoiseTile, clamp01, mixc, paintAll, rgb, sstep, worley } from "./kit.ts";

export const SEA_TILE = { w: 256, h: 128 };
const DEEP = rgb("#12647f"), MID = rgb("#1b8397"), PALE = rgb("#3aa9ab");

let swell: NoiseTile | null = null;
defineSprite("sea.deep", { ...SEA_TILE, origin: [0, 0], density: 1, smooth: true, style: "none", edge: "extrude" }, (p) => {
  const n = (swell ??= new NoiseTile(3, 6, 5, 51)), chop = new NoiseTile(10, 40, 3, 52);
  paintAll(p, (x, y) => {
    const v = n.at(x, y * 2), c = chop.at(x + v * 14, y * 2), t = clamp01(0.42 + v * 0.55 + c * 0.16);
    const m = mixc(DEEP, MID, sstep(0.1, 0.75, t)), q = mixc(m, PALE, sstep(0.62, 1, t) * 0.55 + sstep(0.35, 0.6, c) * 0.16);
    return [q[0], q[1], q[2], 1];
  });
});

// A net of light, squashed to the angle we look from. Drawn twice, drifting apart, it shimmers.
defineSprite("sea.light", { w: 256, h: 128, origin: [0, 0], density: 1, smooth: true, style: "none", edge: "extrude" }, (p) => {
  const bend = new NoiseTile(6, 6, 3, 61), patch = new NoiseTile(4, 4, 3, 64);
  paintAll(p, (x, y) => {
    const u = (x / 256) * 9 + bend.at(x, y * 2) * 0.55, v = (y / 128) * 9 + bend.at(x + 90, y * 2 + 40) * 0.55, w = worley(u, v, 62, 9);
    return [190, 255, 238, (1 - sstep(0.02, 0.2, w.f2 - w.f1)) * sstep(-0.5, 0.5, patch.at(x, y * 2))];
  });
});

// Wave crests: short, curved brush strokes, thick in the middle, each with a darker back.
defineSprite("sea.crests", { w: 256, h: 128, origin: [0, 0], density: 1.5, smooth: true, style: "none", edge: "extrude" }, (p, { rng }) => {
  const v = pen(p);
  for (let i = 0; i < 30; i++) {
    const x = rng.range(26, 230), y = rng.range(8, 120), w = rng.range(7, 22), h = rng.range(1.2, 2.4), lift = rng.range(2, 4.5);
    v.fill(path().moveTo(x - w, y + 2.4).quadTo(x, y - lift + 2.4, x + w, y + 2.4).quadTo(x, y - lift + h + 5, x - w, y + 2.4).close(), "#0c4f6c", { opacity: 0.55 });
    v.fill(path().moveTo(x - w, y).quadTo(x, y - lift, x + w, y).quadTo(x, y - lift + h * 2, x - w, y).close(), "#c9fbee", { opacity: rng.range(0.5, 1) });
  }
});

/** One period of foam: solid at the leading (lower) edge, lace behind it. */
defineSprite("sea.foam", { w: 64, h: 12, origin: [0, 0], density: 4, edge: "extrude" }, (p) => {
  const lace = new NoiseTile(20, 40, 3, 71), edge = new NoiseTile(8, 8, 2, 72);
  paintAll(p, (x, y) => {
    const u = (x / 64) * 256, front = 9.4 + edge.at(u, 10) * 1.6, d = front - y;
    if (d < 0) return null;
    const a = Math.max(sstep(0, 0.5, d) * sstep(2.6, 0.6, d), sstep(9, 1, d) * sstep(-0.05, 0.5, lace.at(u, y * 9)) * 0.75);
    return [255, 252, 240, a * 0.95];
  });
});

defineSprite("sea.ring", { w: 40, h: 20, density: 3 }, (p) => { const v = pen(p); v.stroke(path().ellipse(20, 10, 17.6, 8), 1.4, "#f4fff4"); v.stroke(path().ellipse(20, 10, 12, 5.2), 0.8, "#e4fff6", { opacity: 0.6 }); });
defineSprite("sea.wake", { w: 88, h: 30, origin: [0.5, 0.5], density: 2 }, (p) => {
  const v = pen(p);
  v.ellipse(44, 15, 36, 9.5, "#0c4a62", { opacity: 0.42 }); p.blur(1.6);
  v.stroke(path().ellipseArc(44, 14, 40, 11, 0.1, 3.04), 1.5, "#f4fff4", { opacity: 0.85 }); v.stroke(path().ellipseArc(44, 15, 43, 13.6, 0.5, 1.5), 0.9, "#f4fff4", { opacity: 0.5 });
});
defineSprite("glint", { w: 14, h: 14, density: 3 }, (p) => { const v = pen(p); v.circle(7, 7, 4.4, radial(7, 7, 4.4, [[0, "#fff6d8aa"], [1, "#ffe9b800"]])); v.fill(path().star(7, 7, 7, 0.8, 4, 0), "#fffbe8"); });
defineVariants("drop", 1, { w: 5, h: 5, density: 3 }, (p) => { pen(p).circle(2.5, 2.5, 2.1, radial(2, 1.8, 3, [[0, "#ffffff"], [1, "#a8e6e0"]])); });

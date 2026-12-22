// Coins, sparkles, dust, soft shadows, lamplight, smoke and clouds.

import { defineSprite, defineVariants, linear, path, pen, radial } from "@blackiron-studio/engine/art";
import { TILE } from "../island.ts";
import { D, NoiseTile, clamp01, paintAll, sstep } from "./kit.ts";

/** The coin turning, from face-on to edge-on; the game plays them back and forth. */
export const COIN_FRAMES = 6;
defineVariants("coin", COIN_FRAMES, { w: 20, h: 20, density: 4 }, (p, { index }) => {
  const v = pen(p), a = (index / (COIN_FRAMES - 1)) * Math.PI * 0.5 * 0.96, k = Math.cos(a), t = Math.sin(a) * 2.6, r = 8.6;
  // The rim's thickness shows as the coin turns.
  v.ellipse(10 + t / 2, 10, Math.max(0.8, r * k), r, "#a85a1c"); v.rect(10 - t / 2, 10 - r, t, r * 2, linear(0, 1, 0, 19, [[0, "#ffe389"], [0.5, "#d98a2a"], [1, "#8a4218"]]));
  const cx = 10 - t / 2;
  v.ellipse(cx, 10, Math.max(0.8, r * k), r, linear(cx - r * k, 2, cx + r * k, 18, [[0, "#fff6bf"], [0.45, "#ffc93f"], [1, "#d9801f"]]));
  if (k < 0.2) return;
  v.ellipse(cx, 10, 6.6 * k, 6.6, linear(cx - 6 * k, 4, cx + 6 * k, 16, [[0, "#f5ab2c"], [1, "#ffda62"]]));
  // A sun face: rays and a round smile.
  for (let i = 0; i < 8; i++) { const b = (i / 8) * Math.PI * 2; v.line(cx + Math.cos(b) * 3.9 * k, 10 + Math.sin(b) * 3.9, cx + Math.cos(b) * 5.7 * k, 10 + Math.sin(b) * 5.7, 1.2 * k + 0.2, "#fff3b4"); }
  v.ellipse(cx, 10, 3.2 * k, 3.2, "#fff0a6"); v.circle(cx - 1.1 * k, 9.4, 0.5, "#b5651f"); v.circle(cx + 1.1 * k, 9.4, 0.5, "#b5651f"); v.stroke(path().moveTo(cx - 1.2 * k, 10.8).quadTo(cx, 12, cx + 1.2 * k, 10.8), 0.55, "#b5651f");
  v.ellipse(cx - 4 * k, 5, 2 * k, 1.1, "#ffffff", { opacity: 0.8 });
});

defineSprite("halo", { w: 48, h: 48, density: 2 }, (p) => { pen(p).circle(24, 24, 24, radial(24, 24, 24, [[0, "#ffe9a2b0"], [0.3, "#ffcf6a48"], [1, "#ffcf6a00"]])); });
defineSprite("rays", { w: 64, h: 64, density: 2 }, (p) => { const v = pen(p); for (let i = 0; i < 8; i++) v.with(() => { v.translate(32, 32).rotate((i / 8) * Math.PI * 2); v.fill(path().moveTo(-0.6, -8).lineTo(-3, i % 2 ? -24 : -31).lineTo(3, i % 2 ? -24 : -31).lineTo(0.6, -8).close(), radial(0, 0, 31, [[0, "#fff3c080"], [1, "#fff3c000"]])); }); });
defineSprite("spark", { w: 6, h: 6, density: D }, (p) => { pen(p).circle(3, 3, 3, radial(3, 3, 3, [[0, "#fffbe6"], [0.35, "#ffe08a"], [1, "#ffc85a00"]])); });
defineSprite("star", { w: 12, h: 12, density: D }, (p) => { const v = pen(p); v.fill(path().star(6, 6, 5.8, 1.5, 4), "#fff6cf"); v.circle(6, 6, 2, "#ffffff"); });
defineSprite("puff", { w: 20, h: 18, density: 2 }, (p) => { const v = pen(p); for (const [x, y, r] of [[7, 10, 5], [12.6, 10.6, 5], [10, 7, 5]]) v.circle(x, y, r, radial(x - 1.6, y - 2, r * 1.5, [[0, "#fff7e2"], [0.7, "#ecd4ae"], [1, "#d0b094"]])); });
defineSprite("smoke", { w: 28, h: 26, density: 1.5 }, (p) => { const v = pen(p); for (const [x, y, r] of [[10, 14, 8], [18, 14, 8], [14, 10, 8]]) v.circle(x, y, r, radial(x - 2, y - 3, r * 1.2, [[0, "#fffaf0c0"], [0.6, "#f3e4d870"], [1, "#e6d6d800"]])); });
defineSprite("leaf", { w: 9, h: 6, density: 3 }, (p) => { const v = pen(p); v.fill(path().moveTo(0.6, 3).quadTo(4, -0.4, 8.4, 3).quadTo(4, 6.4, 0.6, 3).close(), linear(0, 0, 0, 6, [[0, "#f4e27a"], [1, "#c98a3a"]])); v.line(1.4, 3, 7.4, 3, 0.4, "#8a6a30"); });

// Shadows of things that move; everything that stands still has its shadow painted into the ground.
defineSprite("contact", { w: 38, h: 19, density: 2 }, (p) => { pen(p).ellipse(19, 9.5, 18.5, 9, radial(19, 9.5, 18.5, [[0, "#1c2a50d0"], [0.5, "#1c2a5090"], [1, "#1c2a5000"]], 9)); });
defineSprite("cast", { w: 72, h: 24, origin: [0.12, 0.42], density: 2 }, (p) => { const v = pen(p); v.with(() => { v.translate(8, 10).rotate(0.16); v.fill(path().moveTo(-4, 0).quadTo(0, -5, 12, -3.6).quadTo(26, -4, 34, -7.4).quadTo(52, -10, 56, 0).quadTo(52, 9, 34, 7).quadTo(26, 4, 12, 3.6).quadTo(0, 5, -4, 0).close(), linear(0, 0, 58, 0, [[0, "#1c2a50b0"], [0.6, "#1c2a5080"], [1, "#1c2a5038"]])); }); p.blur(1.1); });

defineSprite("ring", { w: 60, h: 30, density: D }, (p) => { const v = pen(p); v.stroke(path().ellipse(30, 15, 25, 11.4), 1.3, linear(4, 0, 56, 0, [[0, "#fff0b8"], [0.5, "#fffdf0"], [1, "#ffd884"]])); p.glowOutside("#ffe2a0", 1.6, 0.55); });
defineSprite("hop", { w: 20, h: 16, density: D }, (p) => { const v = pen(p); for (const y of [7.6, 13]) v.stroke(path().moveTo(4.4, y).lineTo(10, y - 4.6).lineTo(15.6, y), 2.4, y < 10 ? "#fffbe6" : "#ffd978"); p.dropShadow({ dx: 0, dy: 0, blur: 0.8, spread: 0.4, color: "#5a3a30", opacity: 0.7 }); });
const M = 1, hw = TILE.w / 2 - 3, hh = TILE.h / 2 - 1.5, cx = TILE.w / 2 + M, cy = TILE.h / 2 + M;
defineSprite("marker", { w: TILE.w + M * 2, h: TILE.h + M * 2, density: D }, (p) => {
  const v = pen(p), diamond = (k: number) => path().polygon([[cx, cy - hh * k], [cx + hw * k, cy], [cx, cy + hh * k], [cx - hw * k, cy]]);
  v.fill(diamond(1), "#fff4c4", { opacity: 0.16 });
  // Four corner brackets rather than a full outline.
  for (const [sx, sy] of [[0, -1], [1, 0], [0, 1], [-1, 0]]) { const x = cx + sx * hw, y = cy + sy * hh, a = 9, b = 4.5; if (sx) { v.line(x, y, x - sx * a, y - b, 1.6, "#fffaf0"); v.line(x, y, x - sx * a, y + b, 1.6, "#fffaf0"); } else { v.line(x, y, x - a, y - sy * b, 1.6, "#fffaf0"); v.line(x, y, x + a, y - sy * b, 1.6, "#fffaf0"); } }
  p.glowOutside("#fff0c0", 1.2, 0.6);
});

// Lamplight, warm windows and the shadows of clouds, for the light pass and the evening.
defineSprite("glow", { w: 96, h: 96, density: 1, smooth: true, style: "none" }, (p) => { pen(p).circle(48, 48, 48, radial(48, 48, 48, [[0, "#ffffffff"], [0.18, "#ffffffa8"], [0.5, "#ffffff40"], [1, "#ffffff00"]])); });
defineSprite("cloud", { w: 256, h: 160, density: 0.5, smooth: true, style: "none" }, (p) => {
  const n = new NoiseTile(3, 3, 4, 91);
  paintAll(p, (x, y) => { const d = Math.hypot((x - 128) / 122, (y - 80) / 74); return [255, 255, 255, sstep(0, 1, clamp01(1 - d) * 1.5 + n.at(x * 0.8, y * 1.2) * 0.3 * sstep(1, 0.7, d))]; });
});
defineSprite("beam", { w: 260, h: 48, origin: [0, 0.5], density: 0.5, smooth: true, style: "none" }, (p) => { paintAll(p, (x, y) => [255, 255, 255, sstep(0, 30, x) * sstep(260, 90, x) * sstep(24, 4, Math.abs(y - 24))]); });

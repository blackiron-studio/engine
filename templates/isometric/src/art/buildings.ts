// The village: windmill, cottages, well, market stall, lamps, bunting, pots, boats and crates.
// Solid shapes are drawn in the map's own projection: `iso` turns a point in the building's own
// space (x down-right, y down-left, z up, in ground units) into its place in the sprite.

import { type Painter, type Paint, defineSprite, linear, path, pen, radial } from "@blackiron-studio/engine/art";
import { D, fbm, hash01, mixc, overlay, rgb, sunlit } from "./kit.ts";

type Point = [number, number];
const iso = (ox: number, oy: number) => (x: number, y: number, z = 0): Point => [ox + x - y, oy + (x + y) / 2 - z];

const PLASTER_SUN = "#fff0cc", PLASTER_SHADE = "#8f8ba6", TIMBER = "#7c4c32", TIMBER_DARK = "#4d3440";

/** Rows of rounded tiles over a roof slope, from the ridge `a`-`b` down to the eaves `d`-`c`. */
function tiles(p: Painter, a: Point, b: Point, c: Point, d: Point, light: string, mid: string, dark: string, rows: number, cols: number): void {
  const v = pen(p), at = (s: number, t: number): Point => { const x0 = a[0] + (d[0] - a[0]) * t, y0 = a[1] + (d[1] - a[1]) * t, x1 = b[0] + (c[0] - b[0]) * t, y1 = b[1] + (c[1] - b[1]) * t; return [x0 + (x1 - x0) * s, y0 + (y1 - y0) * s]; };
  v.fill(path().polygon([a, b, c, d]), dark);
  for (let r = 0; r < rows; r++) for (let k = -1; k < cols; k++) {
    const off = r % 2 ? 0.5 : 0, s0 = Math.max(0, (k + off) / cols), s1 = Math.min(1, (k + 1 + off) / cols), t0 = r / rows, t1 = Math.min(1.03, (r + 1.12) / rows);
    if (s1 <= s0) continue;
    const q = [at(s0, t0), at(s1, t0), at(s1, t1), at(s0, t1)], tone = hash01(r, k, 5);
    const [mx, my] = at((s0 + s1) / 2, t1 + 0.25 / rows);
    // Most tiles stay near the roof's own colour; a few lean light or dark.
    const c = mixc(rgb(mid), rgb(tone < 0.5 ? light : dark), Math.abs(tone - 0.5) * 0.75);
    v.fill(path().moveTo(...q[0]).lineTo(...q[1]).lineTo(...q[2]).quadTo(mx, my, ...q[3]).close(), () => [c[0], c[1], c[2], 255]);
    v.line(...q[3], mx, my - 0.4, 0.45, dark, { opacity: 0.6 });
  }
}

function plaster(p: Painter): void {
  overlay(p, (x, y) => { const n = fbm(x * 0.12, y * 0.12, { seed: 31, octaves: 3 }); return n > 0 ? [255, 250, 225, n * 0.5] : [150, 96, 70, -n * 0.32]; });
}

/** A window with a warm pane; the scene draws `glow.window` over it at dusk. */
function windowOn(v: ReturnType<typeof pen>, at: (s: number, z: number) => Point, s: number, z: number, w: number, h: number, frame: string): void {
  const quad = (g: number, paint: Paint) => v.fill(path().polygon([at(s - w - g, z + h + g), at(s + w + g, z + h + g), at(s + w + g, z - g), at(s - w - g, z - g)]), paint);
  quad(1.1, frame); quad(0, linear(0, at(s, z + h)[1], 0, at(s, z)[1], [[0, "#3c6a7c"], [0.6, "#7fb0a8"], [1, "#f3c774"]]));
  v.line(...at(s, z), ...at(s, z + h), 0.7, frame); v.line(...at(s - w, z + h * 0.52), ...at(s + w, z + h * 0.52), 0.7, frame);
  v.line(...at(s - w - 1.6, z - 1.4), ...at(s + w + 1.6, z - 1.4), 1.5, "#f6dfae");
}

function cottage(name: string, roof: readonly [string, string, string], door: string): void {
  defineSprite(name, { w: 92, h: 92, origin: [0.5, 66 / 92], density: D }, (p) => {
    const at = iso(46, 66), v = pen(p), X = 21, Y = 17, WALL = 21, RIDGE = 45, OUT = 4;
    const left = (s: number, z: number) => at(s, Y, z), right = (s: number, z: number) => at(X, s, z);
    // Stone footing, then the sunny long wall and the shaded gable.
    v.fill(path().polygon([left(-X, WALL), left(X, WALL), left(X, 0), left(-X, 0)]), linear(...at(-X, Y, 10), ...at(X, Y, 10), [[0, PLASTER_SUN], [1, "#f3d3a0"]]));
    v.fill(path().polygon([right(Y, WALL), right(0, RIDGE - 1), right(-Y, WALL), right(-Y, 0), right(Y, 0)]), linear(...at(X, Y, 10), ...at(X, -Y, 10), [[0, "#aca0ae"], [1, PLASTER_SHADE]]));
    plaster(p);
    for (let i = 0; i < 9; i++) {
      const s = -X + (i + 0.5) * (2 * X / 9);
      v.fill(path().polygon([left(s - 2.2, 4.4), left(s + 2, 4.6), left(s + 2.2, 0), left(s - 2.2, 0)]), i % 3 ? "#d9bd90" : "#c2a379");
      if (i < 7) v.fill(path().polygon([right(Y - i * 4.86 - 0.3, 4.6), right(Y - i * 4.86 - 4.4, 4.3), right(Y - i * 4.86 - 4.6, 0), right(Y - i * 4.86, 0)]), i % 2 ? "#7a7288" : "#6b647e");
    }
    // Timber frame.
    for (const s of [-X + 0.6, X - 0.6]) v.line(...left(s, 0), ...left(s, WALL), 2, TIMBER);
    v.line(...left(-X, 13.4), ...left(X, 13.4), 1.4, TIMBER);
    for (const s of [-Y + 0.6, Y - 0.6]) v.line(...right(s, 0), ...right(s, WALL), 1.8, TIMBER_DARK);
    v.line(...right(-Y, WALL - 0.5), ...right(Y, WALL - 0.5), 1.8, TIMBER_DARK); v.line(...right(0, WALL), ...right(0, RIDGE - 4), 1.4, TIMBER_DARK);
    // Door with a step, two windows with flower boxes, one in the gable.
    v.fill(path().polygon([left(-4.6, 15.6), left(4.6, 15.6), left(4.6, 0), left(-4.6, 0)]), TIMBER);
    v.fill(path().polygon([left(-3.4, 14.4), left(3.4, 14.4), left(3.4, 0), left(-3.4, 0)]), door);
    for (const s of [-1.2, 1.2]) v.line(...left(s, 0.5), ...left(s, 14), 0.5, "#00000055");
    v.circle(...left(2.2, 6.4), 0.8, "#ffd35c");
    v.fill(path().polygon([at(-5, Y, 0), at(5, Y, 0), at(5, Y + 4, 0), at(-5, Y + 4, 0)]), "#f0dbb0"); v.fill(path().polygon([at(-5, Y + 4, 0), at(5, Y + 4, 0), at(5, Y + 4, -1.6), at(-5, Y + 4, -1.6)]), "#c9a878");
    windowOn(v, left, -12.6, 7.4, 2.9, 6.6, TIMBER); windowOn(v, left, 12.6, 7.4, 2.9, 6.6, TIMBER); windowOn(v, right, 0, 8, 3.2, 7, TIMBER_DARK);
    for (const s of [-12.6, 12.6]) for (let k = 0; k < 7; k++) { const [x, y] = left(s - 3.8 + k * 1.25, 5.2 + (k % 2)); v.circle(x, y, 1.15, k % 3 === 0 ? "#fff0d0" : k % 3 === 1 ? "#ff7f63" : "#79a43f"); }
    // Chimney, then the roof: the sunny slope faces us on the left.
    const cx = -9, cy = -7;
    v.fill(path().polygon([at(cx - 3.4, cy + 3.4, 54), at(cx + 3.4, cy + 3.4, 54), at(cx + 3.4, cy + 3.4, 30), at(cx - 3.4, cy + 3.4, 30)]), "#dca77a");
    v.fill(path().polygon([at(cx + 3.4, cy + 3.4, 54), at(cx + 3.4, cy - 3.4, 54), at(cx + 3.4, cy - 3.4, 30), at(cx + 3.4, cy + 3.4, 30)]), "#7d5a63");
    v.fill(path().polygon([at(cx - 4.4, cy + 4.4, 55), at(cx + 4.4, cy + 4.4, 55), at(cx + 4.4, cy - 4.4, 55), at(cx - 4.4, cy - 4.4, 55)]), "#f2cf9d"); v.fill(path().polygon([at(cx - 2, cy + 2, 55), at(cx + 2, cy + 2, 55), at(cx + 2, cy - 2, 55), at(cx - 2, cy - 2, 55)]), "#3d2c33");
    const eave = WALL - 4, slope = (y: number) => RIDGE - ((RIDGE - eave) * Math.abs(y)) / (Y + OUT);
    tiles(p, at(-X - OUT, 0, RIDGE), at(X + OUT, 0, RIDGE), at(X + OUT, Y + OUT, slope(Y + OUT)), at(-X - OUT, Y + OUT, slope(Y + OUT)), roof[0], roof[1], roof[2], 6, 13);
    v.fill(path().polygon([at(X + OUT, 0, RIDGE + 0.8), at(X + OUT, -Y - OUT, eave), at(X + OUT, -Y - OUT, eave - 2.4), at(X + OUT, 0, RIDGE - 2)]), "#5b3c4c");
    v.fill(path().polygon([at(X + OUT, 0, RIDGE + 0.8), at(X + OUT, Y + OUT, eave), at(X + OUT, Y + OUT, eave - 2.4), at(X + OUT, 0, RIDGE - 2)]), "#8a5a4e");
    v.line(...at(-X - OUT, 0, RIDGE + 0.4), ...at(X + OUT, 0, RIDGE + 0.4), 2.4, roof[0]);
  });
}
cottage("cottage.red", ["#ffab6b", "#e2683f", "#a83f35"], "#2f7f84");
cottage("cottage.blue", ["#8fd0c4", "#3f979d", "#256677"], "#c9512f");

defineSprite("mill.tower", { w: 112, h: 156, origin: [0.5, 0.905], density: 2.5 }, (p) => {
  const v = pen(p), cx = 56, base = 141;
  // A round stone foot, a tapering plastered drum, a balcony, then the cap.
  v.fill(path().moveTo(22, base - 12).quadTo(cx, base - 30, 90, base - 12).lineTo(92, base).quadTo(cx, base + 18, 20, base).close(), linear(20, 0, 92, 0, [[0, "#f6dcab"], [0.45, "#c9a67c"], [1, "#5d5470"]]));
  for (let row = 0; row < 3; row++) for (let k = 0; k < 11; k++) { const a = ((k + (row % 2) * 0.5) / 11) * Math.PI, x = cx - Math.cos(a) * (36 - row * 0.6), y = base - row * 5.4 + Math.sin(a) * 8.6; v.stroke(path().roundRect(x - 4 * Math.sin(a) - 0.6, y - 4.6, 8 * Math.sin(a) + 1.2, 4.6, 1.4), 0.5, "#5a4652", { opacity: 0.45 }); }
  v.fill(path().moveTo(27, base - 13).lineTo(36, 46).lineTo(76, 46).lineTo(85, base - 13).quadTo(cx, base + 3, 27, base - 13).close(), linear(28, 0, 85, 0, [[0, "#fff3cf"], [0.3, "#ffe6b2"], [0.62, "#cda98d"], [1, "#6f6787"]]));
  overlay(p, (x, y) => { const n = fbm(x * 0.09, y * 0.09, { seed: 8, octaves: 4 }); return y > base - 12 ? null : n > 0 ? [255, 250, 225, n * 0.45] : [140, 84, 66, -n * 0.36]; });
  // Patches where the plaster has fallen from the brick.
  for (const [x, y, n] of [[38, 100, 5], [70, 74, 4], [47, 62, 3], [66, 116, 4]]) for (let i = 0; i < n * 2; i++) v.roundRect(x + (i % 3) * 5.4 - (Math.floor(i / 3) % 2) * 2.4, y + Math.floor(i / 3) * 3, 4.8, 2.5, 0.6, x > 60 ? "#8a6272" : "#d99a6c", { opacity: 0.8 });
  // Balcony.
  v.fill(path().moveTo(24, 92).quadTo(cx, 112, 88, 92).lineTo(88, 95.4).quadTo(cx, 116, 24, 95.4).close(), linear(24, 0, 88, 0, [[0, "#e2a76a"], [1, "#4e3845"]]));
  for (let i = 0; i <= 12; i++) { const t = i / 12, x = 25 + t * 62, y = 92.6 + Math.sin(t * Math.PI) * 10; v.line(x, y, x, y - 8.6, 1.2, t < 0.5 ? "#c98c56" : "#6a4745"); }
  v.stroke(path().moveTo(25, 84).quadTo(cx, 103.6, 87, 84), 1.6, linear(25, 0, 87, 0, [[0, "#ffcf92"], [1, "#6a4745"]]));
  // Door and windows.
  const arch = (x: number, y: number, w: number, h: number, frame: string, fill: Paint) => { v.roundRect(x - w / 2 - 1.8, y - h - 1.8, w + 3.6, h + 1.8, [w / 2 + 1, w / 2 + 1, 0, 0], frame); v.roundRect(x - w / 2, y - h, w, h, [w / 2, w / 2, 0, 0], fill); };
  arch(50, base - 0.6, 15, 25, "#7c4c32", linear(43, 0, 58, 0, [[0, "#3c9a98"], [1, "#256677"]])); v.line(50, base - 24, 50, base - 1, 0.6, "#174c58"); v.circle(54, base - 11, 1.1, "#ffd35c");
  const pane = linear(0, 60, 0, 86, [[0, "#3c6a7c"], [0.5, "#7fb0a8"], [1, "#f3c774"]]);
  arch(45, 82, 8, 13, "#8a5636", pane); arch(69, 80, 7, 12, "#54394a", pane);
  // The cap: shingled, with an eave that overhangs all round.
  const cap = path().moveTo(29, 50).quadTo(31, 24, cx - 2, 11).quadTo(80, 22, 83, 50).quadTo(cx, 63, 29, 50).close();
  v.fill(cap, linear(29, 0, 83, 0, [[0, "#ffa866"], [0.4, "#e0633d"], [1, "#7a2f45"]]));
  for (let r = 0; r < 6; r++) for (let k = 0; k < 13 - r; k++) { const y = 49 - r * 6.6, half = 26.5 - r * 3.7 - r * r * 0.12, t = (k + (r % 2) * 0.5) / (12.5 - r), x = cx - half + t * half * 2; if (t > 1) continue; v.stroke(path().ellipseArc(x, y + Math.sin(t * Math.PI) * 5.4 - 1.4, half / (12 - r), 3, 0.1, Math.PI - 0.1), 0.6, t < 0.45 ? "#b94632" : "#54213a", { opacity: 0.6 }); }
  v.stroke(path().moveTo(29, 50.4).quadTo(cx, 63.4, 83, 50.4), 2.2, linear(29, 0, 83, 0, [[0, "#ffd298"], [1, "#5e3040"]]));
  v.line(cx - 2, 12, cx - 2, 3, 1.4, "#7c4c32"); v.circle(cx - 2, 3.4, 2.6, radial(cx - 3, 2.6, 3.4, [[0, "#fff4bc"], [1, "#e79a2c"]]));
});

/** One sail, pointing up from the hub: lattice and cloth. The scene turns four of them. */
defineSprite("mill.sail", { w: 26, h: 72, origin: [0.3, 68 / 72], density: D }, (p) => {
  const v = pen(p), x = 7.8;
  v.fill(path().moveTo(x, 50).lineTo(x, 4).lineTo(23.6, 6).quadTo(21, 28, 19, 50).close(), linear(x, 0, 24, 0, [[0, "#fffbe6"], [0.6, "#ffeec2"], [1, "#e6b988"]]));
  v.fill(path().moveTo(x, 13).lineTo(x, 4).lineTo(23.6, 6).lineTo(22.6, 14).close(), "#e2683f");
  for (let i = 0; i < 6; i++) v.line(x, 14 + i * 7.2, 22.6 - i * 0.7, 14.6 + i * 7.1, 0.9, "#a9683e", { opacity: 0.8 });
  v.line(15, 5, 13.6, 50, 0.8, "#a9683e", { opacity: 0.7 }); v.stroke(path().moveTo(23.6, 6).quadTo(21, 28, 19, 50), 1.3, "#8a5636");
  v.line(x, 68, x, 2.4, 2.6, linear(6, 0, 9.4, 0, [[0, "#d08c55"], [1, "#6d432f"]]));
});
defineSprite("mill.hub", { w: 14, h: 14, density: D }, (p) => { const v = pen(p); v.circle(7, 7, 6.2, radial(5, 5, 8, [[0, "#c98a56"], [1, "#4d2d2a"]])); v.circle(7, 7, 3.2, radial(6, 6, 4, [[0, "#fff4bc"], [1, "#e79a2c"]])); });

defineSprite("well", { w: 40, h: 48, origin: [0.5, 0.86], density: D }, (p) => {
  const v = pen(p);
  v.fill(path().moveTo(6, 32).lineTo(6, 41).quadTo(20, 51, 34, 41).lineTo(34, 32).close(), linear(6, 0, 34, 0, [[0, "#fbe5ba"], [0.5, "#c9aa80"], [1, "#605672"]]));
  for (let r = 0; r < 2; r++) for (let k = 0; k < 6; k++) v.roundRect(7 + k * 4.6 + r * 1.6, 36 + r * 4.4 + Math.sin(((k + 0.5) / 6) * Math.PI) * 3.6, 4, 3.6, 1, k > 3 ? "#5b4c66" : "#a07c58", { opacity: 0.3 });
  v.ellipse(20, 32, 14, 6, "#f5dcae"); v.ellipse(20, 32.4, 10.6, 4.2, "#1f3d52"); v.ellipse(18, 33.4, 6, 1.8, "#4f97a4", { opacity: 0.7 });
  v.line(8.6, 32, 8.6, 13, 2.2, "#c08551"); v.line(31.4, 32, 31.4, 13, 2.2, "#5e4048"); v.line(8, 19, 32, 19, 1.6, "#8a5a3c"); v.line(20, 19, 20, 27, 0.7, "#e9d3a2");
  v.roundRect(17, 26, 6, 5, [0.6, 0.6, 1.8, 1.8], linear(17, 0, 23, 0, [[0, "#e0a263"], [1, "#6d432f"]]));
  tiles(p, [12, 3], [30, 5], [38, 16], [3, 14], "#ffab6b", "#e2683f", "#a83f35", 3, 7);
});

defineSprite("stall", { w: 60, h: 56, origin: [0.5, 0.82], density: D }, (p) => {
  const at = iso(30, 46), v = pen(p), X = 15, Y = 9;
  for (const [x, y] of [[-X, -Y], [X, -Y]]) v.line(...at(x, y, 0), ...at(x, y, 30), 1.8, "#6d4a42");
  v.fill(path().polygon([at(-X, Y, 11), at(X, Y, 11), at(X, Y, 0), at(-X, Y, 0)]), "#d99a5c"); v.fill(path().polygon([at(X, Y, 11), at(X, -Y, 11), at(X, -Y, 0), at(X, Y, 0)]), "#6a4a55");
  for (let i = 1; i < 6; i++) v.line(...at(-X + i * 5, Y, 0), ...at(-X + i * 5, Y, 11), 0.5, "#8a5636");
  v.fill(path().polygon([at(-X, Y, 12), at(X, Y, 12), at(X, -Y, 12), at(-X, -Y, 12)]), "#f4d199");
  const fruit = ["#ff7a4a", "#ffc94a", "#8db63f", "#d6485a"];
  for (let i = 0; i < 4; i++) for (let k = 0; k < 9; k++) { const [x, y] = at(-X + 3.6 + i * 7.6 + (k % 3) * 1.9, -3 + Math.floor(k / 3) * 3, 13 + (k === 4 ? 2 : 0)); v.circle(x, y, 1.8, radial(x - 0.7, y - 0.7, 2.4, [[0, "#fff0c0"], [0.35, fruit[i]], [1, "#7a3040"]])); }
  for (const [x, y] of [[-X, Y], [X, Y]]) v.line(...at(x, y, 0), ...at(x, y, 25), 1.8, x < 0 ? "#d99a5c" : "#8a5a48");
  for (let i = 0; i < 8; i++) {
    const s0 = -X - 3 + i * 4.5, s1 = s0 + 4.5, stripe = i % 2 ? "#fff1cf" : "#e2683f";
    const [ax, ay] = at(s0, Y + 5, 21), [bx, by] = at(s1, Y + 5, 21);
    v.fill(path().polygon([at(s0, -Y - 2, 36), at(s1, -Y - 2, 36), [bx, by], [ax, ay]]), stripe);
    v.fill(path().moveTo(ax, ay).lineTo(bx, by).lineTo(bx, by + 2.4).quadTo((ax + bx) / 2, (ay + by) / 2 + 5, ax, ay + 2.4).close(), i % 2 ? "#e9cfa2" : "#b9472f");
  }
  sunlit(p, 0.5);
});

defineSprite("lamp", { w: 18, h: 44, origin: [0.5, 0.955], density: D }, (p) => {
  const v = pen(p), iron = linear(6, 0, 12, 0, [[0, "#6f8a90"], [0.4, "#35505c"], [1, "#1c2c40"]]);
  v.roundRect(5, 37.6, 8, 4.4, 1.4, linear(5, 0, 13, 0, [[0, "#f7e2b8"], [1, "#6f6480"]])); v.roundRect(8, 15, 2, 23, 0.8, iron); v.ellipse(9, 29, 1.9, 1.1, iron);
  v.fill(path().polygon([[5.4, 6], [12.6, 6], [11.4, 15], [6.6, 15]]), linear(5, 0, 13, 0, [[0, "#fff0b8"], [0.5, "#ffe09a"], [1, "#b98a5a"]]));
  for (const x of [5.4, 9, 12.6]) v.line(x, 6, 9 + (x - 9) * 0.66, 15, 0.7, "#24384a");
  v.fill(path().moveTo(3.6, 6.4).quadTo(9, 1, 14.4, 6.4).close(), iron); v.circle(9, 2.4, 1.1, "#e9b04a"); v.line(6.2, 15.2, 11.8, 15.2, 1.4, "#24384a");
});

defineSprite("bunting", { w: 104, h: 62, origin: [0.5, 0.93], density: 2 }, (p) => {
  const v = pen(p);
  for (const x of [5, 99]) { v.line(x, 8, x, 58, 2.6, x < 50 ? "#c58850" : "#8f5f45"); v.circle(x, 6.4, 2.6, radial(x - 0.8, 5.6, 3.4, [[0, "#fff4bc"], [1, "#e79a2c"]])); }
  v.stroke(path().moveTo(5, 9).quadTo(52, 34, 99, 9), 0.9, "#6d432f");
  for (let i = 0; i < 9; i++) {
    const t = (i + 0.7) / 9.4, x = 5 + t * 94, y = 9 + 25 * 2 * t * (1 - t);
    v.fill(path().moveTo(x - 4.2, y - 0.4).lineTo(x + 4.2, y - 0.4).quadTo(x + 1.2, y + 6, x + 0.8, y + 11).quadTo(x - 1.8, y + 6, x - 4.2, y - 0.4).close(), ["#e2583c", "#ffc24a", "#3f979d", "#fff1cf"][i % 4]);
  }
});

defineSprite("pots", { w: 28, h: 26, origin: [0.5, 0.86], density: D }, (p, { rng }) => {
  const v = pen(p);
  for (const [x, y, k] of [[9, 20, 1], [19, 22, 0.8]] as const) {
    for (let i = 0; i < 14; i++) v.ellipse(x + rng.range(-5, 5) * k, y - 10 * k + rng.range(-5, 2) * k, 2 * k, 1.5 * k, i % 3 ? "#7fa83f" : "#4d7c36");
    for (let i = 0; i < 6; i++) v.circle(x + rng.range(-5, 5) * k, y - 11 * k + rng.range(-4, 1) * k, 1.3 * k, i % 2 ? "#ff8d6b" : "#fff0d0");
    v.fill(path().moveTo(x - 5 * k, y - 8 * k).lineTo(x + 5 * k, y - 8 * k).lineTo(x + 3.6 * k, y + 1).quadTo(x, y + 2.6, x - 3.6 * k, y + 1).close(), linear(x - 5, 0, x + 5, 0, [[0, "#ffb77c"], [0.5, "#d27449"], [1, "#6b3b48"]]));
    v.ellipse(x, y - 8 * k, 5.4 * k, 1.6 * k, "#f0a26c");
  }
});

for (const dhow of [true, false]) defineSprite(dhow ? "boat.dhow" : "boat.row", { w: 90, h: 104, origin: [0.5, 0.85], density: 2.5 }, (p) => {
  const v = pen(p), wood = linear(0, 66, 0, 96, [[0, "#d58a4e"], [0.5, "#9a5733"], [1, "#4a2c38"]]);
  if (dhow) {
    v.line(44, 84, 47, 6, 2.8, linear(43, 0, 48, 0, [[0, "#c98c56"], [1, "#5e3a34"]]));
    v.fill(path().moveTo(44.6, 11).quadTo(12, 32, 10, 68).quadTo(26, 76, 43, 72).quadTo(38, 40, 44.6, 11).close(), linear(10, 30, 45, 44, [[0, "#fff6d6"], [0.6, "#ffe7b4"], [1, "#d9a273"]]));
    for (const t of [0.3, 0.55, 0.78]) v.stroke(path().moveTo(44 - t * 2, 14 + t * 56).quadTo(28, 20 + t * 60, 38 - t * 27, 24 + t * 42), 0.7, "#c99a68", { opacity: 0.8 });
    v.stroke(path().moveTo(38, 25).quadTo(20, 42, 19, 70), 5, "#e2583c", { opacity: 0.9 });
    v.fill(path().moveTo(48.4, 20).quadTo(66, 38, 79, 66).quadTo(62, 72, 49, 70).quadTo(52, 44, 48.4, 20).close(), linear(48, 0, 80, 0, [[0, "#f6d7a2"], [1, "#b98a86"]]));
    v.fill(path().moveTo(47, 5).quadTo(56, 2, 64, 7).quadTo(56, 9, 47, 12).close(), "#e2583c");
  }
  const s = dhow ? 0 : 6;
  v.fill(path().moveTo(4 + s, 70 + s / 2).quadTo(44, 92, 87 - s, 65 + s / 2).quadTo(80, 86, 66, 91).quadTo(44, 98, 24, 91).quadTo(10, 85, 4 + s, 70 + s / 2).close(), wood);
  v.fill(path().moveTo(4 + s, 70 + s / 2).quadTo(44, 92, 87 - s, 65 + s / 2).quadTo(46, 78, 4 + s, 70 + s / 2).close(), "#4e3038");
  v.stroke(path().moveTo(4 + s, 70 + s / 2).quadTo(44, 92, 87 - s, 65 + s / 2), 2.8, "#ffcf8e"); v.stroke(path().moveTo(9 + s, 77).quadTo(46, 96, 82 - s, 74), 1.2, "#f0a85e", { opacity: 0.8 });
  if (!dhow) { v.line(30, 80, 38, 75.4, 2.4, "#e0a263"); v.line(52, 81, 60, 75, 2.4, "#e0a263"); v.line(24, 74, 10, 90, 1.6, "#c98c56"); v.line(66, 73, 82, 86, 1.6, "#8a5a48"); }
});

defineSprite("crate", { w: 34, h: 34, origin: [0.5, 0.74], density: D }, (p) => {
  const v = pen(p), cx = 17, cy = 9, hw = 15, hh = 7.5, rise = 15.4;
  type Face = (s: number, t: number) => Point;
  const L: Face = (s, t) => [cx - hw + s * hw, cy + s * hh + t * rise], Rt: Face = (s, t) => [cx + s * hw, cy + hh - s * hh + t * rise], T: Face = (a, b) => [cx + (a - b) * hw, cy - hh + (a + b) * hh];
  const quad = (f: Face, s0: number, t0: number, s1: number, t1: number, paint: Paint) => v.fill(path().polygon([f(s0, t0), f(s1, t0), f(s1, t1), f(s0, t1)]), paint);
  quad(L, 0, 0, 1, 1, "#e9ae69"); quad(Rt, 0, 0, 1, 1, "#7c5250"); quad(T, 0, 0, 1, 1, "#ffdf9f");
  for (let i = 0; i < 4; i++) { quad(L, 0, i / 4, 1, (i + 0.9) / 4, i % 2 ? "#e0a05c" : "#f0ba75"); quad(Rt, 0, i / 4, 1, (i + 0.9) / 4, i % 2 ? "#744a4b" : "#855a54"); quad(T, i / 4, 0, (i + 0.92) / 4, 1, i % 2 ? "#ffd68e" : "#ffe6ae"); }
  const frame = (f: Face, light: string, dark: string) => { v.line(...f(0.12, 0.86), ...f(0.88, 0.14), 2, dark); quad(f, 0, 0, 1, 0.15, light); quad(f, 0, 0.85, 1, 1, dark); quad(f, 0, 0, 0.13, 1, light); quad(f, 0.87, 0, 1, 1, light); for (const [s, t] of [[0.065, 0.075], [0.935, 0.075], [0.065, 0.925], [0.935, 0.925]]) v.circle(...f(s, t), 0.6, "#43313a"); };
  frame(L, "#cf8a48", "#b5743c"); frame(Rt, "#643f47", "#553541");
  for (const [a, b, c, d] of [[0, 0, 1, 0.1], [0, 0, 0.1, 1], [0.9, 0, 1, 1], [0, 0.9, 1, 1]]) quad(T, a, b, c, d, "#f3bd74");
  v.fill(path().star(cx, cy, 5.4, 2.6, 8), "#e2683f", { opacity: 0.75 }); v.line(...L(0, 0), ...L(1, 0), 0.7, "#fff5d0"); v.line(...L(1, 0), ...L(1, 1), 0.6, "#ffe9b8", { opacity: 0.7 });
  p.dropShadow({ dx: 0, dy: 0, blur: 0.3, spread: 0.3, color: "#3d2432", opacity: 0.7 });
});

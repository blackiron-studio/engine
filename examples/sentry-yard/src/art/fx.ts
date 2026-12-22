// Effects and interface art: fireballs and smoke computed frame by frame, sparks, flashes,
// marks, rain, light beams, and the HUD's icons.

import { type Painter, defineAnimation, defineSprite, linear, path, pen, radial } from "@blackiron-studio/engine/art";
import { blotch, cloud, fine, grit, vein } from "./noise.ts";
import { type Mat, hex, sprite3, step, times, move, turnX, turnY, turnZ } from "./kit.ts";
import { CELL } from "../units.ts";

/** Fill every texel from a function of (x, y) in units from the sprite's centre. */
function texels(p: Painter, fn: (x: number, y: number) => readonly [number, number, number, number] | null): void {
  const k = p.density, d = p.data, cx = p.width / 2, cy = p.height / 2;
  for (let ty = 0; ty < p.height; ty++) for (let tx = 0; tx < p.width; tx++) {
    const c = fn((tx + 0.5 - cx) / k, (ty + 0.5 - cy) / k);
    if (!c || c[3] <= 0) continue;
    const i = (ty * p.width + tx) * 4;
    d[i] = c[0] * 255; d[i + 1] = c[1] * 255; d[i + 2] = c[2] * 255; d[i + 3] = c[3] * 255;
  }
}
const soft = (name: string, size: number, density: number, fn: (x: number, y: number, r: number) => readonly [number, number, number, number] | null) =>
  defineSprite(name, { w: size, h: size, density, smooth: true, style: "none" }, (p) => texels(p, (x, y) => fn(x, y, (Math.hypot(x, y) * 2) / size)));

// ----------------------------------------------------------------------------- shadows

/** Soft round contact, for anything standing. The kernel also uses a sprite named "shadow". */
for (const [name, w, h, a] of [["shadow", 28, 14, 0.6], ["contact", 44, 22, 0.78]] as const) {
  defineSprite(name, { w, h, density: 2 }, (p) => texels(p, (x, y) => { const r = Math.hypot((x * 2) / w, (y * 2) / h); return [0.02, 0.03, 0.05, a * (1 - step(0.15, 1, r))]; }));
}
/** Shadow under and beside a block, away from the masts: laid flat, seen straight on. */
for (const [name, len] of [["cast.2", 30], ["cast.1", 15]] as const) {
  const s = CELL + len * 2 + 12;
  defineSprite(name, { w: s, h: s, density: 1, smooth: true, style: "none" }, (p) => texels(p, (x, y) => {
    // The footprint swept `len` units along +x, softer with distance.
    const t = Math.max(0, Math.min(1, x / len)), dx = Math.max(0, Math.abs(x - t * len) - CELL / 2), dy = Math.max(0, Math.abs(y) - CELL / 2);
    const d = Math.hypot(dx, dy), blur = 3 + Math.max(0, x) * 0.16;
    return [0.02, 0.03, 0.05, 0.62 * (1 - step(0, blur, d)) * (1 - 0.35 * step(0, len + CELL / 2, x))];
  }));
}
/** A long body shadow, for figures: points along +x from the feet. */
defineSprite("cast.body", { w: 64, h: 30, origin: [0.2, 0.5], density: 1.5, smooth: true, style: "none" }, (p) => texels(p, (x, y) => {
  const u = (x + 19) / 46, w = 7.5 - 2 * Math.abs(u - 0.55);
  const a = step(-0.22, 0.05, u) * (1 - step(0.5, 1.05, u)) * (1 - step(w * 0.5, w * (1.05 + u * 0.5), Math.abs(y)));
  return [0.02, 0.03, 0.05, a * 0.62];
}));

// ----------------------------------------------------------------------------- aiming

defineSprite("reticle", { w: 44, h: 24, density: 3 }, (p) => {
  const v = pen(p);
  const arc = (a: number) => path().moveTo(22 + Math.cos(a - 0.42) * 17, 12 + Math.sin(a - 0.42) * 8.5).lineTo(22 + Math.cos(a - 0.2) * 17, 12 + Math.sin(a - 0.2) * 8.5).lineTo(22 + Math.cos(a) * 17, 12 + Math.sin(a) * 8.5).lineTo(22 + Math.cos(a + 0.2) * 17, 12 + Math.sin(a + 0.2) * 8.5).lineTo(22 + Math.cos(a + 0.42) * 17, 12 + Math.sin(a + 0.42) * 8.5);
  for (const [w, c] of [[3.4, "#04101499"], [1.7, "#d8fbff"]] as const) {
    for (let i = 0; i < 4; i++) v.stroke(arc((i * Math.PI) / 2 + Math.PI / 4), w, c);
    v.ellipse(22, 12, w * 0.75, w * 0.6, c);
  }
});
defineSprite("lock", { w: 56, h: 30, density: 2.5 }, (p) => {
  const v = pen(p);
  for (const [w, c] of [[4, "#1a060488"], [2, "#ff6a48"]] as const) for (const [x, y, dx, dy] of [[4, 15, 1, 0], [52, 15, -1, 0], [28, 3, 0, 1], [28, 27, 0, -1]] as const) {
    v.stroke(path().moveTo(x + (dy ? -9 : 9 * dx), y + (dx ? -4.6 : 4.6 * dy)).lineTo(x, y).lineTo(x + (dy ? 9 : 9 * dx), y + (dx ? 4.6 : 4.6 * dy)), w, c);
  }
});
// A ground circle of radius 48 units, projected: 2*sqrt(2)*48 wide.
defineSprite("blast.ring", { w: 144, h: 74, density: 2 }, (p) => {
  const v = pen(p);
  v.ellipse(72, 37, 67.9, 33.9, radial(72, 37, 68, [[0, "#ff8a3a00"], [0.72, "#ff7a2a20"], [1, "#ffb05a66"]], 34));
  v.stroke(path().ellipse(72, 37, 67.9, 33.9), 2.6, "#1a0a0488");
  v.stroke(path().ellipse(72, 37, 67.9, 33.9), 1.4, "#ffc987");
  for (let i = 0; i < 12; i++) { const a = (i * Math.PI) / 6; v.line(72 + Math.cos(a) * 62, 37 + Math.sin(a) * 31, 72 + Math.cos(a) * 67, 37 + Math.sin(a) * 33.5, 1.6, "#ffc987"); }
});
defineSprite("dot", { w: 6, h: 6, density: 3 }, (p) => { pen(p).circle(3, 3, 2.4, radial(3, 3, 2.4, [[0, "#ffffff"], [0.6, "#ffe0a0"], [1, "#ffb04a00"]])); });

// ----------------------------------------------------------------------------- fire and smoke

const heat = (t: number): [number, number, number] => [Math.min(1, t * 2.1), Math.min(1, Math.max(0, t * 1.75 - 0.32)), Math.min(1, Math.max(0, t * 1.9 - 0.95))];
/** Fireball: a boiling ball that swells, cools from white to red and tears into smoke. */
export const FIRE_FRAMES = 9;
for (let i = 0; i < FIRE_FRAMES; i++) {
  const t = i / (FIRE_FRAMES - 1), size = 84;
  soft(`fire.${i}`, size, 1.5, (x, y, r) => {
    const swell = 0.42 + 0.5 * (1 - (1 - t) ** 2.4), a = Math.atan2(y, x);
    const bump = cloud(Math.cos(a) * 26 + 60, Math.sin(a) * 26 + 60 + t * 24) - 0.5, tear = blotch(x * 1.6 + 30, y * 1.6 + 90 - t * 40) - 0.5, fineT = grit(x * 1.3 + 9, y * 1.3 - t * 20) - 0.5;
    const d = r / (swell * (1 + bump * 0.7)) + tear * (0.35 + t * 1.5) + fineT * 0.25;
    if (d > 1) return null;
    const core = Math.max(0, 1 - d) * (1.28 - t * 0.85) + (tear + 0.1) * 0.35 * (1 - t * 0.4), c = heat(Math.max(0.12, Math.min(1, core + 0.26 * (1 - t))));
    return [c[0], c[1], c[2], step(1, 0.72, d) * (1 - step(0.55, 1, t) * 0.9)];
  });
}
defineAnimation("fire", Array.from({ length: FIRE_FRAMES }, (_, i) => `fire.${i}`), 24, false);
for (let v = 0; v < 3; v++) {
  soft(`smoke.${v}`, 48, 1.5, (x, y, r) => {
    const a = Math.atan2(y, x), b = cloud(Math.cos(a) * 22 + 40 + v * 70, Math.sin(a) * 22 + 40) - 0.5, q = blotch(x * 1.9 + v * 60, y * 1.9 + 20);
    const d = r * (1 + b * 0.7) + (q - 0.5) * 0.6;
    const lit = 0.42 + 0.3 * (-y / 24) + (q - 0.5) * 0.5;
    return d > 1 ? null : [lit * 0.94, lit * 0.97, lit * 1.04, step(1, 0.2, d) * 0.85];
  });
}
soft("steam", 56, 1, (x, y, r) => { const q = blotch(x * 1.4 + 100, y * 1.4 + 40); return [1, 0.96, 0.96, step(1, 0.1, r + (q - 0.5) * 0.7) * 0.5]; });
soft("flame", 22, 2, (_x, _y, r) => { const c = heat(1.1 - r * 0.85); return [c[0], c[1], c[2], (1 - Math.min(1, r)) ** 1.3]; });
soft("glow", 64, 1, (_x, _y, r) => [1, 1, 1, Math.max(0, 1 - r) ** 2.2]);
/** A flare seen through wet air: a hot core with faint long spokes. */
soft("flare", 128, 1, (x, y, r) => { const s = Math.max(0, 1 - Math.abs(y) / 2.2) * Math.max(0, 1 - Math.abs(x) / 62) ** 2 + Math.max(0, 1 - Math.abs(x) / 1.6) * Math.max(0, 1 - Math.abs(y) / 30) ** 2; return [1, 1, 1, Math.min(1, Math.max(0, 1 - r) ** 3.4 * 0.8 + s * 0.5)]; });
soft("shock", 128, 1, (_x, _y, r) => [1, 0.9, 0.75, r > 1 ? 0 : step(0.6, 0.9, r) * (1 - step(0.92, 1, r)) * 0.8]);

// ----------------------------------------------------------------------------- sparks and flashes

const streak = (name: string, w: number, h: number, stops: [number, string][]) => defineSprite(name, { w, h, origin: [0.78, 0.5], density: 3 }, (p) => {
  pen(p).fill(path().moveTo(0, h / 2).lineTo(w * 0.78, h * 0.12).ellipseArc(w * 0.78, h / 2, h * 0.38, h * 0.38, -Math.PI / 2, Math.PI / 2).lineTo(0, h / 2).close(), linear(0, 0, w, 0, stops));
});
streak("spark.streak", 13, 2.2, [[0, "#ff7a2000"], [0.5, "#ff9a30dd"], [1, "#fff0c0"]]);
streak("spark.cool", 12, 2, [[0, "#6ab0ff00"], [0.5, "#a8dcffcc"], [1, "#ffffff"]]);
defineSprite("spark", { w: 6, h: 6, density: 3 }, (p) => { pen(p).circle(3, 3, 3, radial(3, 3, 3, [[0, "#fffbe6"], [0.35, "#ffb84a"], [1, "#ff6a1a00"]])); });
defineSprite("bolt.streak", { w: 26, h: 12, origin: [0.72, 0.5], density: 2.5 }, (p) => {
  const v = pen(p);
  v.ellipse(13, 6, 13, 6, radial(18, 6, 14, [[0, "#ff8a6acc"], [0.5, "#ff3a2255"], [1, "#ff201000"]], 6));
  v.ellipse(17.5, 6, 7, 2.5, radial(19, 6, 7, [[0, "#ffffff"], [0.5, "#ffd0b8"], [1, "#ff6a4a00"]], 2.5));
});
// Muzzle flashes point along +x from the barrel's end.
for (let v = 0; v < 3; v++) {
  defineSprite(v ? `muzzle.${v}` : "muzzle", { w: 44, h: 28, origin: [0.14, 0.5], density: 2 }, (p) => texels(p, (x0, y) => {
    const x = x0 + 16, a = Math.atan2(y, x), r = Math.hypot(x, y);
    const petals = Math.max(0, Math.cos(a)) ** 7 * 34 + Math.max(0, Math.cos(a - 1.05 + v * 0.12)) ** 26 * 18 + Math.max(0, Math.cos(a + 1.0 + v * 0.1)) ** 26 * 17 + 6;
    const reach = petals * (0.78 + 0.45 * cloud(Math.cos(a) * 20 + v * 50 + 30, Math.sin(a) * 20 + 30)), d = r / reach;
    if (d > 1) return null;
    const c = heat(1.12 - d * 0.66);
    return [c[0], c[1], c[2], step(1, 0.5, d)];
  }));
}

// ----------------------------------------------------------------------------- debris

const chunk = (name: string, mat: Mat, s: [number, number, number], a: number) => sprite3(name, (m) => m.in(times(turnZ(a), times(turnX(0.5), turnY(0.4)))
, (q) => q.block([0, 0, 0], s, mat, { bevel: 0.5 })), { density: 3, shadow: false });
chunk("chip", { color: hex("#9aa0a4"), grain: 0.4 }, [3.4, 2.6, 2], 0.6);
chunk("chip.brick", { color: hex("#a65a42"), grain: 0.4 }, [3.8, 2.6, 2.2], 0.9);
chunk("splinter", { color: hex("#c39a5f"), grain: 0.3 }, [6.4, 1.2, 0.8], 0.4);
chunk("shard", { color: hex("#aab4bb"), metal: 0.7, spec: 0.6, gloss: 30 }, [5, 3, 0.6], 0.2);
sprite3("casing", (m) => m.in(turnZ(-Math.PI / 4), (q) => q.rod([-2, 0, 0], [2, 0, 0], 0.7, 0.6, { color: hex("#d9a544"), metal: 0.9, spec: 0.8, gloss: 40 }, 0.2)), { density: 4, shadow: false });
sprite3("shell", (m) => m.in(turnZ(-Math.PI / 4), (q) => q.rod([-2.2, 0, 0], [1.4, 0, 0], 1, 1, { color: hex("#c8452c"), spec: 0.3 }, 0.2).rod([-2.6, 0, 0], [-1.4, 0, 0], 1.1, 1.1, { color: hex("#d9a544"), metal: 0.9, spec: 0.8 }, 0.2)), { density: 4, shadow: false });
sprite3("grenade", (m) => m.ball([0, 0, 3], [2.9, 2.9, 3.6], { color: hex("#5f6e49"), spec: 0.3, wear: 0.3 }).rod([0, 0, 6], [0, 0, 8], 1.1, 1, { color: hex("#b7bdc0"), metal: 0.7, spec: 0.6 }).block([1.6, 0, 6], [0.8, 1.2, 4], { color: hex("#b7bdc0"), metal: 0.7 }), { density: 4 });

// ----------------------------------------------------------------------------- marks (seen straight on)

for (let v = 0; v < 2; v++) soft(v ? `hole.${v}` : "hole", 13, 3, (x, y, r) => {
  const a = Math.atan2(y, x), ray = cloud(Math.cos(a) * 30 + v * 80 + 40, Math.sin(a) * 30 + 40), d = r * (1.25 - (ray - 0.5) * 1.7);
  if (d > 1) return null;
  if (d < 0.26) return [0.03, 0.03, 0.035, 0.96];
  const lip = d < 0.5 && y > 0 ? 0.78 : 0.34;
  return [lip, lip, lip * 0.98, step(1, 0.4, d) * 0.7];
});
soft("splint", 14, 3, (x, y, r) => { const d = Math.hypot(x * 0.55, y * 1.5) / 4 + (grit(x * 2, y * 5) - 0.5) * 0.9; return d > 1 || r > 1 ? null : d < 0.4 ? [0.05, 0.035, 0.02, 0.95] : [0.8, 0.62, 0.38, step(1, 0.5, d) * 0.85]; });
for (let v = 0; v < 2; v++) soft(v ? `scorch.${v}` : "scorch.flat", 96, 1.25, (x, y, r) => {
  const a = Math.atan2(y, x), ray = cloud(Math.cos(a) * 44 + v * 90 + 60, Math.sin(a) * 44 + 60) - 0.5, q = blotch(x * 1.6 + v * 40, y * 1.6) - 0.5;
  const d = r * (1 - ray * 1.1) + q * 0.35;
  if (d > 1 || r > 1) return null;
  const ash = step(0.3, 0.05, d) * 0.12 + fine(x * 2, y * 2) * 0.03;
  return [0.035 + ash, 0.032 + ash, 0.036 + ash, step(1, 0.15, d) * 0.88];
});
/** Glowing cracks at the heart of a fresh scorch, added over it and left to cool. */
soft("ember", 64, 1.25, (x, y, r) => { const k = vein(x * 4 + 30, y * 4 + 60) - 0.7 + (cloud(x * 2.6, y * 2.6) - 0.5) * 0.7; const q = Math.max(0, k * 2.4) * step(1, 0.2, r); return [1, 0.34 + q * 0.3, 0.08, Math.min(1, q)]; });
soft("oil", 60, 1.25, (x, y, r) => { const d = r + (blotch(x * 1.3 + 77, y * 1.3 + 9) - 0.5) * 1.1; return d > 0.95 ? null : [0.03, 0.035, 0.05, step(0.95, 0.72, d) * 0.8]; });

// ----------------------------------------------------------------------------- weather

defineSprite("rain", { w: 15, h: 1.2, origin: [1, 0.5], density: 3 }, (p) => { pen(p).rect(0, 0.1, 15, 1, linear(0, 0, 15, 0, [[0, "#a8c4e000"], [1, "#d8ecffb0"]])); });
export const RIPPLE_FRAMES = 6;
for (let i = 0; i < RIPPLE_FRAMES; i++) defineSprite(`ripple.${i}`, { w: 20, h: 10, density: 2.5 }, (p) => {
  const t = i / (RIPPLE_FRAMES - 1), v = pen(p), a = Math.round((1 - t) * 210).toString(16).padStart(2, "0");
  v.stroke(path().ellipse(10, 5, 1.4 + t * 7.6, 0.7 + t * 3.8), 0.9 - t * 0.45, `#cfe6ff${a}`);
  if (i > 1) v.stroke(path().ellipse(10, 5, 0.6 + t * 4, 0.3 + t * 2), 0.5, `#cfe6ff${a}`);
});

/** A floodlight's beam in wet air, from the lamp at its left end spreading along +x. */
defineSprite("beam", { w: 300, h: 150, origin: [0, 0.5], density: 0.75, smooth: true, style: "none" }, (p) => texels(p, (x0, y) => {
  const x = x0 + 150, u = x / 300, half = 7 + x * 0.24, v = Math.abs(y) / half;
  if (v > 1) return null;
  const veil = 0.72 + 0.56 * blotch(x * 0.42, y * 0.9 + 50);
  const shaft = 0.75 + 0.25 * Math.cos(v * 9);
  return [1, 1, 1, (1 - v * v) ** 1.6 * (1 - u) ** 1.35 * step(0, 0.03, u) * veil * shaft * 0.9];
}));

// ----------------------------------------------------------------------------- strips and icons

/** Alpha rising left to right: meshes pick a strength with u. */
defineSprite("ramp", { w: 64, h: 4, density: 1, smooth: true, style: "none", edge: "extrude" }, (p) => texels(p, (x) => [1, 1, 1, Math.max(0.0001, (x + 31.5) / 63)]));
/** Alpha rising bottom to top, for panels and veils. */
defineSprite("fade", { w: 4, h: 64, density: 1, smooth: true, style: "none", edge: "extrude" }, (p) => texels(p, (_x, y) => [1, 1, 1, Math.max(0.0001, (31.5 - y) / 63)]));

const icon = (name: string, w: number, h: number, draw: (v: ReturnType<typeof pen>) => void) => defineSprite(name, { w, h, density: 3 }, (p) => draw(pen(p)));
icon("icon.rifle", 96, 30, (v) => {
  const c = "#ffffff";
  v.fill(path().polygon([[2, 9], [14, 9], [19, 11], [30, 11], [30, 17], [24, 17], [20, 19], [6, 21], [2, 20]]), c);
  v.rect(30, 9, 26, 8, c); v.rect(56, 10, 20, 5.4, c); v.rect(76, 11.4, 9, 2.6, c); v.rect(84, 10.2, 11, 5, c);
  v.fill(path().polygon([[36, 17], [42, 17], [39, 27], [33.5, 27]]), c); v.fill(path().polygon([[46, 17], [54, 17], [58, 28], [51, 28]]), c);
  v.roundRect(36, 3, 18, 4.6, 2, c); v.rect(40, 7, 2, 3, c); v.rect(49, 7, 2, 3, c);
  for (let i = 0; i < 4; i++) v.rect(58.5 + i * 4.4, 11.6, 2.2, 2, "#000000", { blend: "erase" });
});
icon("icon.shotgun", 96, 30, (v) => {
  const c = "#ffffff";
  v.fill(path().polygon([[2, 13], [22, 9], [32, 9], [32, 17], [24, 17], [20, 20], [4, 25], [2, 23]]), c);
  v.rect(32, 8, 20, 9.4, c); v.rect(52, 8, 42, 3.6, c); v.rect(52, 12.8, 36, 3.2, c);
  v.roundRect(58, 11, 20, 7.4, 2, c); v.fill(path().polygon([[33, 17], [39, 17], [36, 26], [31, 26]]), c);
  for (let i = 0; i < 5; i++) v.rect(60.5 + i * 3.4, 13, 1.3, 4, "#000000", { blend: "erase" });
});
icon("icon.grenade", 14, 18, (v) => { v.ellipse(7, 11.4, 5, 6, "#ffffff"); v.rect(5, 2.4, 4, 3.6, "#ffffff"); v.stroke(path().moveTo(9, 3.4).lineTo(12.4, 5).lineTo(12.6, 9), 1.5, "#ffffff"); v.rect(2.4, 10.8, 9.2, 1, "#000000", { blend: "erase" }); });
icon("icon.sentry", 18, 18, (v) => { v.roundRect(3.4, 4, 9, 6.6, 1.6, "#ffffff"); v.rect(11.6, 5, 6, 1.6, "#ffffff"); v.rect(11.6, 8, 6, 1.6, "#ffffff"); v.stroke(path().moveTo(3, 17).lineTo(8, 10.6).lineTo(13, 17), 1.7, "#ffffff"); v.line(8, 10, 8, 16.6, 1.7, "#ffffff"); });
icon("icon.shield", 14, 16, (v) => { v.fill(path().moveTo(7, 0.6).lineTo(13, 3).lineTo(13, 8).quadTo(12.4, 13, 7, 15.6).quadTo(1.6, 13, 1, 8).lineTo(1, 3).close(), "#ffffff"); });
icon("icon.heart", 14, 14, (v) => { v.rect(5, 1, 4, 12, "#ffffff"); v.rect(1, 5, 12, 4, "#ffffff"); });


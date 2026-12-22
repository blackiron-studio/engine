// People and animals. A person is a small puppet: head, body, arms, legs and scarf are separate
// sprites that world/folk.ts poses every frame, so walking, jumping, carrying and cheering blend
// smoothly and every direction works. The head is painted from five sides, front to back, and
// mirrored for the rest. Add a person by adding an entry to FOLK.

import { type Paint, defineSprite, defineVariants, linear, path, pen, radial } from "@blackiron-studio/engine/art";
import { sunlit } from "./kit.ts";

interface Outfit {
  skin: readonly [string, string, string];
  hair: readonly [string, string, string];
  coat: readonly [string, string, string];
  scarf: readonly [string, string];
  legs: string;
  boots: string;
  hat?: "straw" | "cap";
  beard?: boolean;
}

const FOLK = {
  hero: { skin: ["#ffe9cf", "#f9c79a", "#c98572"], hair: ["#c97d45", "#8a4a30", "#4a2732"], coat: ["#5fd0c0", "#238e96", "#1c5470"], scarf: ["#ffdc6b", "#f08f35"], legs: "#4a4f74", boots: "#7d4a35" },
  miller: { skin: ["#ffe3c4", "#eeb48a", "#b8766a"], hair: ["#fff6e4", "#d9cbc0", "#8d86a0"], coat: ["#fff3d4", "#dcc39c", "#8d7f94"], scarf: ["#ff9a68", "#c94f3a"], legs: "#7a5a4c", boots: "#5a3b36", hat: "cap", beard: true },
  fisher: { skin: ["#e9b98c", "#b97d58", "#75484a"], hair: ["#6a5148", "#3b2a30", "#201a2a"], coat: ["#ffb25e", "#d9713a", "#8a3f45"], scarf: ["#8fd0c4", "#3f979d"], legs: "#3f5a70", boots: "#4a3a40", hat: "straw" },
  child: { skin: ["#ffe9cf", "#f7c294", "#c5806e"], hair: ["#ffdb7a", "#e09a3a", "#91533a"], coat: ["#ff9d86", "#d9515a", "#7d3357"], scarf: ["#fff1cf", "#e6c790"], legs: "#5b6a8a", boots: "#7d4a35" },
} satisfies Record<string, Outfit>;
export type Person = keyof typeof FOLK;

const INK = "#2b2238", DENSITY = 3;

function head(who: string, o: Outfit, view: number, mood: "calm" | "glad"): void {
  defineSprite(`${who}.head.${view}${mood === "glad" ? ".glad" : ""}`, { w: 32, h: 33, origin: [0.5, 28 / 33], density: DENSITY }, (p) => {
    const v = pen(p), cx = 16, cy = 17;
    // How far the face has turned: 0 looks at us, 1 to the right, 2 away.
    const turn = view / 2, face = Math.sin((turn * Math.PI) / 2), front = Math.cos((turn * Math.PI) / 2);
    const hair = radial(cx - 5, cy - 8, 20, [[0, o.hair[0]], [0.5, o.hair[1]], [1, o.hair[2]]]);
    const blob = (pts: [number, number][], paint: Paint) => v.fill(path().smoothPolygon(pts), paint);
    // Hair at the back of the head.
    v.ellipse(cx - face * 1.8, cy - 0.6, 10.8, 10.6, hair);
    if (view < 4) {
      const fx = cx + face * 2.4;
      v.ellipse(fx, cy + 1.6, 9.2 - face * 0.8, 8.9, radial(fx - 4, cy - 2, 14, [[0, o.skin[0]], [0.55, o.skin[1]], [1, o.skin[2]]]));
      // Ears.
      if (view < 3) v.circle(cx - 9 * front + face * -1.5, cy + 2.6, 2.1, o.skin[1]);
      if (view === 0) v.circle(cx + 9, cy + 2.6, 2.1, o.skin[2]);
    }
    if (view < 3) {
      const ex = cx + face * 5.6, gap = 4 - face * 1.2, ey = cy + 2.4;
      const eyes: [number, number][] = [[ex - gap, 1], [ex + gap, view === 2 ? 0.72 : 1]];
      for (const [x, k] of eyes) {
        if (mood === "glad") v.stroke(path().moveTo(x - 1.7 * k, ey + 0.6).quadTo(x, ey - 1.9, x + 1.7 * k, ey + 0.6), 0.95, INK);
        else {
          v.ellipse(x, ey, 1.5 * k, 2.15, INK); v.ellipse(x, ey + 0.8, 1 * k, 1, "#6a4a58", { opacity: 0.7 });
          v.circle(x - 0.45 * k, ey - 0.8, 0.62, "#ffffff");
        }
        v.stroke(path().moveTo(x - 1.6 * k, ey - 3.9).quadTo(x, ey - 5, x + 1.6 * k, ey - 3.9), 0.7, o.hair[2], { opacity: 0.7 });
      }
      v.ellipse(ex - gap - 1.4, ey + 3.1, 1.7, 1.05, "#ff7f66", { opacity: 0.42 }); if (view < 2) v.ellipse(ex + gap + 1.4, ey + 3.1, 1.6, 1.05, "#ff7f66", { opacity: 0.42 });
      v.ellipse(ex + face, ey + 1.7, 0.75, 0.5, o.skin[2], { opacity: 0.8 });
      if (o.beard) blob([[ex - 6, ey + 1.6], [ex - 2.6, ey + 2.8], [ex, ey + 2.2], [ex + 2.6, ey + 2.8], [ex + 5.4, ey + 1.4], [ex + 4.4, ey + 6.6], [ex, ey + 9.4], [ex - 4.6, ey + 6.8]], radial(ex - 3, ey + 2, 9, [[0, o.hair[0]], [0.6, o.hair[1]], [1, o.hair[2]]]));
      else if (mood === "glad") { v.fill(path().moveTo(ex - 2, ey + 3.2).lineTo(ex + 2, ey + 3.2).quadTo(ex + 1.6, ey + 6, ex, ey + 6).quadTo(ex - 1.6, ey + 6, ex - 2, ey + 3.2).close(), "#8d3a44"); v.ellipse(ex, ey + 5.2, 1, 0.6, "#ff9d86"); }
      else v.stroke(path().moveTo(ex - 1.4, ey + 3.7).quadTo(ex, ey + 4.9, ex + 1.4, ey + 3.7), 0.7, "#8d4a4a");
    }
    // The fringe: tousled locks swept toward the face, longer at the sides.
    if (view === 0) blob([[5.4, 19], [5, 11], [9, 5.6], [16, 3.8], [23, 5.4], [27, 11], [26.8, 19], [25, 14.6], [22.4, 11.8], [20.4, 14.2], [17.6, 11.2], [14.4, 14.6], [12.2, 11.6], [9, 15], [7, 15]], hair);
    if (view === 1) blob([[5.2, 21], [4.6, 11], [9, 5], [17, 3.6], [24.4, 6], [27.6, 11.6], [26.8, 15.4], [24.6, 12], [22.6, 14.4], [20.2, 11.4], [17.4, 14.8], [15, 12], [12.6, 16.6], [10.4, 20], [8, 22.4]], hair);
    if (view === 2) blob([[6, 23], [4.4, 14], [7.6, 6.6], [15, 3.6], [23, 5], [27.6, 11], [26.6, 14.2], [24, 11.6], [21.6, 13.8], [19, 11.6], [17, 16], [15.4, 20], [12.6, 23.6], [9, 24.8]], hair);
    if (view === 3) blob([[7, 24.6], [4.8, 16], [6.6, 8], [14, 3.8], [22, 4.6], [27, 10], [26.8, 15], [24.6, 17], [23, 21], [20, 25], [13.6, 26.4]], hair);
    if (view === 4) blob([[7.4, 24.4], [5, 16], [7, 8], [13, 4], [19, 4], [25, 8], [27, 16], [24.6, 24.4], [20.6, 26.6], [16, 25.4], [11.4, 26.6]], hair);
    // A cowlick, and light along the locks.
    if (!o.hat) blob([[15, 5], [17, 1.4], [21, 0.8], [19.4, 2.8], [20, 5.2]], o.hair[1]);
    for (const [x, y, l] of [[8.2, 10.4, 4], [11, 7.6, 5], [15, 6.2, 5]] as const) v.stroke(path().moveTo(x, y + l * 0.6).quadTo(x + 0.6, y, x + l * 0.7, y - 0.8), 0.9, o.hair[0], { opacity: 0.8 });
    if (o.hat === "straw") {
      v.ellipse(cx, cy - 5.4, 14.6, 4.8, linear(2, 0, 30, 0, [[0, "#ffeeb0"], [0.6, "#e6b95c"], [1, "#8d6448"]])); blob([[8, 11.6], [9, 5.4], [16, 2.6], [23, 5.4], [24, 11.6], [16, 13.8]], linear(8, 0, 24, 0, [[0, "#fff3bf"], [0.6, "#edc56a"], [1, "#96704c"]]));
      v.stroke(path().moveTo(8, 11).quadTo(16, 14.4, 24, 11), 2, "#d9515a");
    }
    if (o.hat === "cap") blob([[5, 12.4], [5.4, 6.4], [12, 2], [21, 2], [26.8, 6.6], [27.2, 12.4], [16, 14.4]], linear(5, 0, 27, 0, [[0, "#ffffff"], [0.6, "#e9dcc6"], [1, "#9a90a8"]]));
    sunlit(p, 0.55);
    // A soft dark rim keeps the face clear of whatever is behind it.
    p.dropShadow({ dx: 0, dy: 0, blur: 0.5, spread: 0.55, color: INK, opacity: 0.75 });
  });
}

function outfit(who: string, o: Outfit): void {
  for (let view = 0; view < 5; view++) { head(who, o, view, "calm"); if (view < 3) head(who, o, view, "glad"); }
  const rim = { dx: 0, dy: 0, blur: 0.4, spread: 0.45, color: INK, opacity: 0.7 };
  for (const side of ["front", "side", "back"] as const) defineSprite(`${who}.body.${side}`, { w: 24, h: 24, origin: [0.5, 21 / 24], density: DENSITY }, (p) => {
    const v = pen(p), w = side === "side" ? 6.4 : 7.6;
    // A coat with a flared hem and a belt.
    v.fill(path().moveTo(12 - w * 0.72, 5).quadTo(12, 2.6, 12 + w * 0.72, 5).quadTo(12 + w, 12, 12 + w * 1.16, 20.4).quadTo(12, 23.4, 12 - w * 1.16, 20.4).quadTo(12 - w, 12, 12 - w * 0.72, 5).close(), radial(7, 6, 19, [[0, o.coat[0]], [0.5, o.coat[1]], [1, o.coat[2]]]));
    if (side === "front") { v.line(12, 7, 12, 21.6, 0.7, o.coat[2], { opacity: 0.8 }); for (const y of [9, 12]) v.circle(13.5, y, 0.75, "#ffdc6b"); }
    if (side === "back") v.line(12, 15, 12, 21.6, 0.7, o.coat[2], { opacity: 0.7 });
    v.stroke(path().moveTo(12 - w * 0.98, 14.4).quadTo(12, 16.8, 12 + w * 0.98, 14.4), 1.9, "#7a472f"); if (side !== "back") v.roundRect(side === "front" ? 10.7 : 14.6, 14.4, 2.8, 2.6, 0.6, "#ffd35c");
    v.stroke(path().moveTo(12 - w * 1.1, 20).quadTo(12, 22.8, 12 + w * 1.1, 20), 0.9, o.coat[0], { opacity: 0.55 });
    p.dropShadow(rim);
  });
  // Limbs hang straight down from their origin; the puppet turns and stretches them.
  defineSprite(`${who}.arm`, { w: 10, h: 18, origin: [0.5, 3 / 18], density: DENSITY }, (p) => {
    const v = pen(p);
    v.circle(5, 13.6, 2.35, radial(4.2, 12.8, 3.4, [[0, o.skin[0]], [0.6, o.skin[1]], [1, o.skin[2]]]));
    v.fill(path().moveTo(2.6, 2.8).quadTo(5, -0.4, 7.4, 2.8).lineTo(8, 11.4).quadTo(5, 13.4, 2, 11.4).close(), linear(2, 0, 8, 0, [[0, o.coat[0]], [0.55, o.coat[1]], [1, o.coat[2]]]));
    v.stroke(path().moveTo(2.2, 10.8).quadTo(5, 12.8, 7.8, 10.8), 1, o.scarf[1]);
    p.dropShadow(rim);
  });
  defineSprite(`${who}.leg`, { w: 9, h: 14, origin: [0.5, 2.5 / 14], density: DENSITY }, (p) => { pen(p).roundRect(2, 0.8, 5, 12, 2.3, linear(2, 0, 7, 0, [[0, "#ffffff"], [0.02, o.legs], [1, INK]])); p.dropShadow(rim); });
  defineSprite(`${who}.boot`, { w: 15, h: 10, origin: [0.4, 0.42], density: DENSITY }, (p) => {
    const v = pen(p);
    v.fill(path().moveTo(3, 1.4).lineTo(8.6, 1.4).quadTo(8.8, 4, 11.4, 4.6).quadTo(13.6, 5.4, 13, 8.2).lineTo(2.8, 8.2).quadTo(2.2, 4.6, 3, 1.4).close(), radial(5, 2.6, 10, [[0, "#d39a68"], [0.5, o.boots], [1, "#3b2632"]]));
    v.roundRect(2.4, 7.3, 11, 1.4, 0.6, "#33222c"); v.roundRect(2.6, 0.9, 6.4, 1.7, 0.8, "#e0b27c");
    p.dropShadow(rim);
  });
  defineSprite(`${who}.scarf`, { w: 18, h: 9, density: DENSITY }, (p) => { const v = pen(p); v.fill(path().moveTo(2, 2.6).quadTo(9, 5, 16, 2.6).quadTo(17, 5, 15.4, 6.4).quadTo(9, 9, 2.6, 6.4).quadTo(1, 5, 2, 2.6).close(), linear(2, 0, 16, 0, [[0, o.scarf[0]], [1, o.scarf[1]]])); v.stroke(path().moveTo(3, 4.8).quadTo(9, 7.2, 15, 4.8), 0.6, o.scarf[1], { opacity: 0.8 }); p.dropShadow(rim); });
  defineSprite(`${who}.tail`, { w: 9, h: 6, origin: [0.18, 0.5], density: DENSITY }, (p) => { const v = pen(p); v.roundRect(0.8, 1.2, 7.4, 3.6, 1.2, linear(0, 1, 0, 5, [[0, o.scarf[0]], [1, o.scarf[1]]])); p.dropShadow({ dx: 0, dy: 0, blur: 0.3, spread: 0.3, color: "#6a3a34", opacity: 0.6 }); });
}
for (const [who, o] of Object.entries(FOLK)) outfit(who, o);

defineSprite("hero.pack", { w: 18, h: 18, density: DENSITY }, (p) => {
  const v = pen(p);
  v.roundRect(3.4, 1.4, 11.2, 4.6, 2.2, linear(0, 1, 0, 6, [[0, "#ffe0a0"], [1, "#c9804a"]]));
  v.roundRect(2.6, 4.6, 12.8, 11.6, 3.4, radial(6, 7, 13, [[0, "#e3a868"], [0.6, "#a86a42"], [1, "#5b3540"]])); v.roundRect(3.4, 4.8, 11.2, 5, [3, 3, 1.4, 1.4], "#d3955a"); v.circle(9, 9.6, 1.1, "#ffdc6b");
  p.dropShadow({ dx: 0, dy: 0, blur: 0.4, spread: 0.4, color: INK, opacity: 0.7 });
});

// ---------------------------------------------------------------- animals

// Sheep: grazing and looking up, two steps each. Drawn facing right.
defineVariants("sheep", 4, { w: 34, h: 28, origin: [0.45, 0.92], density: 3 }, (p, { rng, index }) => {
  const v = pen(p), graze = index < 2, step = index % 2 ? 1.2 : -1.2;
  for (const [x, d] of [[10, step], [13, -step], [21, step], [18, -step]]) v.roundRect(x + d, 18, 2.4, 8, 1, x > 14 ? "#5b4650" : "#7d5f5c");
  const hx = graze ? 28.4 : 26.6, hy = graze ? 19.6 : 9.4;
  if (!graze) v.ellipse(24, 12, 4, 4.6, "#f3e2c4");
  for (let i = 0; i < 26; i++) { const a = (i / 26) * Math.PI * 2; v.circle(15 + Math.cos(a) * 9.6, 14 + Math.sin(a) * 6.8, 2.6, Math.cos(a) < 0.2 && Math.sin(a) < 0.4 ? "#fff8e6" : "#cdbfc0"); }
  v.ellipse(15, 14, 10, 7.4, radial(10, 9, 17, [[0, "#fffdf0"], [0.5, "#f6e6c8"], [1, "#a596ac"]]));
  for (let i = 0; i < 14; i++) v.stroke(path().ellipseArc(rng.range(8, 22), rng.range(10, 18), 1.6, 1.2, 0.2, 2.9), 0.5, "#d3bfa6", { opacity: 0.8 });
  v.ellipse(hx, hy, 3.6, 4.2, radial(hx - 1.4, hy - 1.6, 5.6, [[0, "#8a6a66"], [1, "#3d2c3a"]])); v.ellipse(hx - 3, hy - 2.4, 2.2, 1.1, "#6d5052"); v.circle(hx - 0.6, hy - 3.8, 2.2, "#fff6e0"); v.circle(hx + 1.2, hy - 0.8, 0.7, "#fff0d0");
});

// A gull banking overhead: three wing positions, flying right.
defineVariants("gull", 3, { w: 50, h: 44, density: 3 }, (p, { index }) => {
  const v = pen(p), beat = [-8, 0, 7][index], x = 26, y = 22;
  // Far wing up the screen, near wing down it, each bent at the wrist with a dark tip.
  for (const [side, light, dark] of [[-1, "#ddd3dc", "#4a4460"], [1, "#fffaf0", "#5a5068"]] as const) {
    const wx = x - 5, wy = y + side * 10 + beat * 0.7, tx = x - 17, ty = y + side * 18 + beat * 1.3;
    v.fill(path().moveTo(x + 5, y).quadTo(wx + 9, wy - side * 2, wx + 3, wy).quadTo(tx + 8, ty - side * 3, tx, ty).quadTo(tx + 5, wy + side * 1.6, wx - 4, wy - side * 3).quadTo(x - 6, y + side * 3, x - 6, y).close(), light);
    v.fill(path().moveTo(tx + 5, ty - side * 3.6).quadTo(tx + 3, ty - side * 1.4, tx, ty).quadTo(tx + 3.4, ty - side * 4.6, tx + 2.4, ty - side * 5).close(), dark);
  }
  v.fill(path().moveTo(x - 13, y - 2.4).quadTo(x - 9, y, x - 13, y + 2.4).quadTo(x - 4, y + 4, x + 6, y + 2.6).quadTo(x + 12, y + 1.6, x + 12, y).quadTo(x + 11, y - 2.4, x + 6, y - 2.6).quadTo(x - 4, y - 3.4, x - 13, y - 2.4).close(), linear(0, y - 3, 0, y + 3, [[0, "#ffffff"], [1, "#d5c8d2"]]));
  v.fill(path().moveTo(x + 11, y - 1).lineTo(x + 16.4, y + 0.6).lineTo(x + 11, y + 1.4).close(), "#ffa23a"); v.circle(x + 9.4, y - 0.8, 0.7, INK);
});

defineVariants("butterfly", 2, { w: 12, h: 10, density: 4 }, (p, { index }) => {
  const v = pen(p), k = index ? 0.62 : 1;
  for (const s of [-1, 1]) { v.ellipse(6 + s * 2.6 * k, 3.6, 2.5 * k, 2.6, "#fff2c8"); v.ellipse(6 + s * 2 * k, 6.8, 1.8 * k, 1.8, "#ffd2a0"); v.circle(6 + s * 3.1 * k, 3, 0.6 * k + 0.1, "#ff8a5c"); }
  v.line(6, 3, 6, 7.4, 0.55, "#6a4a50");
});

defineSprite("fish", { w: 20, h: 12, density: 3 }, (p) => {
  const v = pen(p);
  v.fill(path().moveTo(3, 2).quadTo(5, 6, 3, 10).quadTo(6.4, 8.6, 8, 6.8).quadTo(13, 11, 18.4, 6).quadTo(13, 1, 8, 5.2).quadTo(6.4, 3.4, 3, 2).close(), linear(0, 1, 0, 11, [[0, "#ffb066"], [0.5, "#ffe0a4"], [1, "#f4f2ea"]])); v.circle(15.6, 5.4, 0.8, INK);
});

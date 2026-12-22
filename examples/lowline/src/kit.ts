// The rest of the city kit, painted in code: building facades, the elevated line and its train,
// the patrol helicopter, people, signals, and the sprites behind rain, smoke, light and sparks.
import { pen, path, linear, radial } from "@blackiron-studio/engine/art";
import { clamp, css, defineSprite, defineVariants, fbmG, fillTex, hash, hex, raised, setRGB, shadeRGB, type RGB } from "./paint.ts";

// --- Facades: 8 bays by 3 floors, stretched up a building's walls -----------------------------

interface Facade {
  wall: RGB;
  /** Lit window colours, and the share of windows lit. */
  glow: string[];
  lit: number;
  /** Window inset in a 12 x 12 bay: x0, y0, x1, y1. */
  win: [number, number, number, number];
}
const FACADES: Facade[] = [
  { wall: hex("#33475f"), glow: ["#bfe6ff", "#8fd0ff", "#fff2cf"], lit: 0.42, win: [0.7, 2, 11.3, 11] }, // curtain wall
  { wall: hex("#6d4b44"), glow: ["#ffc877", "#ffb35e", "#ffe2a6"], lit: 0.5, win: [3, 3, 9, 10] }, // brick flats
  { wall: hex("#7d6a55"), glow: ["#ffd994", "#ffc56e"], lit: 0.78, win: [2.4, 1.6, 9.6, 11] }, // hotel
  { wall: hex("#5a6070"), glow: ["#d6f7ff", "#9beee6", "#ffe9bd"], lit: 0.6, win: [0, 4, 12, 9] }, // ribbon windows
  { wall: hex("#4b4a52"), glow: ["#ffb060", "#ff9450"], lit: 0.24, win: [2, 4, 10, 9] }, // warehouse
];
export const WALLS = FACADES.length;
FACADES.forEach((f, n) => {
  const cell = (x: number, y: number): { c: RGB; lit: boolean } => {
    const bx = Math.floor(x / 12),
      by = Math.floor(y / 12),
      fx = x - bx * 12,
      fy = y - by * 12,
      [x0, y0, x1, y1] = f.win;
    if (fx < x0 || fx > x1 || fy < y0 || fy > y1) {
      let k = 0.86 + hash(x * 2, y * 2, n) * 0.12;
      if (fy < 1) k *= 1.35; // floor slab catches the light
      if (n === 1 && fy > 10 && fx > 1.5 && fx < 10.5) k *= 0.45; // balcony shadow
      return { c: shadeRGB(f.wall, k), lit: false };
    }
    const h = hash(bx, by, 40 + n),
      on = h < f.lit;
    const frame = Math.abs(fx - 6) < 0.45 || fy - y0 < 0.6;
    if (!on) return { c: shadeRGB([30, 44, 66], frame ? 0.5 : 0.7 + (fy / 12) * 0.7), lit: false };
    const g = hex(f.glow[Math.floor(hash(bx, by, 60 + n) * f.glow.length)]),
      // Curtains and people break up the light.
      k = (frame ? 0.55 : 1) * (hash(bx, by, 80) < 0.3 && fx > 6 ? 0.55 : 1) * (0.75 + 0.25 * hash(bx, by, 90));
    return { c: shadeRGB(g, k), lit: true };
  };
  defineSprite(`ll.wall.${n}`, { w: 96, h: 36, density: 1.5, smooth: true, edge: "extrude" }, (p) => fillTex(p, (x, y, out) => setRGB(out, cell(x, y).c, 1)));
  defineSprite(`ll.wall.${n}.lit`, { w: 96, h: 36, density: 1.5, smooth: true, edge: "extrude" }, (p) =>
    fillTex(p, (x, y, out) => {
      const q = cell(x, y);
      setRGB(out, q.lit ? q.c : [0, 0, 0], 1);
    }),
  );
});

// --- The elevated line -------------------------------------------------------------------------

defineSprite("ll.rail", { w: 64, h: 40, density: 2, origin: [0, 0.5], edge: "extrude" }, (p) => {
  const v = pen(p),
    g = fbmG(8, 201, 3);
  fillTex(p, (x, y, out) => setRGB(out, [104, 112, 126], 0.85 + g.at(x * 2, y * 2) * 0.15 + (hash(x * 4, y * 4) - 0.5) * 0.12));
  for (const y of [0, 36.5]) {
    v.rect(0, y, 64, 3.5, linear(0, y, 0, y + 3.5, [[0, "#a3adbb"], [1, "#4b5361"]]));
    for (let x = 4; x < 64; x += 8) v.circle(x, y + 1.7, 0.7, "#2a303a");
  }
  for (let x = 2; x < 64; x += 6.4) v.roundRect(x, 8, 3.4, 24, 0.6, "#4a3d34");
  for (const y of [12, 27]) {
    v.rect(0, y - 1, 64, 2.2, "#14171d");
    v.rect(0, y - 0.7, 64, 1, "#cfd8e2");
  }
  v.rect(0, 19, 64, 1.4, "#d8a13a");
});
defineSprite("ll.train", { w: 112, h: 30, density: 2.5 }, (p) => {
  const v = pen(p);
  v.roundRect(1, 1, 110, 28, 5, linear(0, 1, 0, 29, [[0, "#7f8b99"], [0.2, "#f2f6f8"], [0.55, "#ccd5dc"], [1, "#59636f"]]));
  v.rect(1, 3.4, 110, 2.6, "#f2a33c");
  v.rect(1, 24, 110, 2.6, "#f2a33c");
  for (const x of [16, 60]) {
    v.roundRect(x, 8, 34, 14, 2, "#8f9ba8");
    for (let i = 0; i < 9; i++) v.line(x + 3 + i * 3.4, 10, x + 3 + i * 3.4, 20, 1, "#48525e");
  }
  v.roundRect(102, 4, 7, 22, 3, "#101722");
  v.roundRect(3, 4, 4, 22, 2, "#101722");
  p.bevel({ size: 2, strength: 0.4 });
});
defineSprite("ll.signal", { w: 9, h: 20, density: 3 }, (p) => {
  raised(p, (v) => {
    v.roundRect(0.8, 0.8, 7.4, 18.4, 2, "#12161d");
    v.stroke(path().roundRect(1.2, 1.2, 6.6, 17.6, 1.8), 0.5, "#5b6675");
    for (const y of [4.4, 10, 15.6]) v.circle(4.5, y, 2.1, "#232a34");
  }, 1.4, 1, 0.8, 0.5);
});

// --- The patrol helicopter ----------------------------------------------------------------------

defineSprite("ll.heli", { w: 122, h: 60, density: 2.5, origin: [0.64, 0.5] }, (p) => {
  const v = pen(p);
  for (const y of [11, 49]) {
    v.roundRect(56, y - 1.2, 50, 2.4, 1.2, "#0c1017");
    for (const x of [66, 92]) v.line(x, y, x, 30, 1.4, "#0c1017");
  }
  v.fill(path().moveTo(8, 28.4).lineTo(62, 24).lineTo(62, 36).lineTo(8, 31.6).close(), linear(0, 24, 0, 36, [[0, "#5e6e88"], [0.4, "#1d2738"], [1, "#0b0f18"]]));
  v.roundRect(4, 18, 8, 24, 2, "#1d2738");
  v.roundRect(4, 18, 8, 4, 1.5, "#ff4a5c");
  v.roundRect(4, 38, 8, 4, 1.5, "#ff4a5c");
  v.roundRect(52, 14, 60, 32, 15, linear(0, 14, 0, 46, [[0, "#8fa3c2"], [0.25, "#2d3c56"], [0.7, "#141c2b"], [1, "#070a11"]]));
  v.roundRect(56, 26, 34, 8, 3, "#eef3f8", { opacity: 0.92 });
  v.fill(path().moveTo(92, 16).quadTo(111, 18, 111, 30).quadTo(111, 42, 92, 44).quadTo(96, 30, 92, 16).close(), linear(92, 16, 110, 44, [[0, "#7fc4ea"], [0.4, "#1d3a52"], [1, "#081320"]]));
  v.line(93, 30, 111, 30, 1, "#0c1017");
  v.circle(78, 30, 6, "#20293a");
  v.circle(78, 30, 3, "#a9b9cc");
  p.bevel({ size: 1.6, strength: 0.35 });
});

// --- People -------------------------------------------------------------------------------------

/** Coats facing +x, tinted: a raincoat, a jacket with a rucksack, a puffer. */
defineVariants("ll.ped.body", 3, { w: 17, h: 17, density: 3.5 }, (p, { index }) => {
  const v = pen(p);
  v.translate(8.5, 8.5);
  const w = index === 2 ? 6.7 : 5.9;
  v.fill(path().roundRect(-3.7, -w, 7.4, w * 2, [3.2, 3.6, 3.6, 3.2]), linear(-3, -w, 2, w, [[0, "#ffffff"], [0.5, "#dcdcdc"], [1, "#7d7d7d"]]));
  if (index === 2) for (const y of [-4, -1.4, 1.4, 4]) v.line(-3.2, y, 3.2, y, 0.6, "#000000", { opacity: 0.28 });
  if (index === 0) v.line(0.8, 0, 3.6, 0, 0.6, "#000000", { opacity: 0.4 });
  p.bevel({ size: 1, strength: 0.5 });
  if (index === 1) {
    v.roundRect(-6, -3.2, 4.4, 6.4, 1.6, linear(-6, -3, -2, 3, [[0, "#4c5a6e"], [1, "#161c26"]]));
    v.line(-5, 0, -2.4, 0, 0.6, "#c9a24a");
  }
});
defineSprite("ll.ped.arm", { w: 8, h: 4, density: 3.5 }, (p) => {
  const v = pen(p);
  v.roundRect(0.5, 0.6, 6.5, 2.8, 1.4, linear(0, 0, 0, 4, [[0, "#f2f2f2"], [1, "#8a8a8a"]]));
  v.circle(6.4, 2, 1.1, "#c99a78");
});
defineSprite("ll.ped.foot", { w: 6, h: 4, density: 3 }, (p) => {
  pen(p).roundRect(0.5, 0.8, 5, 2.4, 1.2, "#14161b");
});
defineVariants("ll.ped.head", 7, { w: 11, h: 11, density: 4 }, (p, { index }) => {
  const v = pen(p),
    skin = ["#d9ab88", "#a8704a", "#e3bd9c", "#7a4c31", "#d5a582", "#c08a63", "#8a583a"][index],
    hair = ["#1b1714", "#120f0e", "#c9a15e", "#2a1d17", "#c23a3a", "#e8e4da", "#3a63a8"][index];
  v.circle(5.8, 5.5, 3.1, skin);
  if (index >= 4) {
    // Cap, beanie and hood.
    v.circle(5.2, 5.5, 3.4, radial(4, 4.2, 4.6, [[0, css(shadeRGB(hex(hair), 1.5))], [1, css(shadeRGB(hex(hair), 0.6))]]));
    if (index === 4) v.ellipse(8.6, 5.5, 1.7, 2.6, "#7a1515");
    if (index === 5) v.circle(5.2, 5.5, 1.1, "#ff8f6b");
  } else v.ellipse(4.8, 5.5, 3.4, 3.4, radial(3.8, 4.2, 4.2, [[0, css(shadeRGB(hex(hair), 1.8))], [1, hair]]));
  p.bevel({ size: 0.8, strength: 0.4 });
});

// --- Weather and light ----------------------------------------------------------------------------

/** Falling rain as a seamless tile; drawn in layers that scroll at different speeds. */
defineVariants("ll.rain", 2, { w: 128, h: 128, density: 1, smooth: true, edge: "extrude" }, (p, { rng, index }) => {
  const v = pen(p);
  for (let i = 0; i < (index ? 16 : 26); i++) {
    const x = rng.range(0, 128),
      y = rng.range(0, 128),
      l = index ? rng.range(20, 34) : rng.range(9, 17),
      a = rng.range(0.35, 0.9);
    for (const ox of [-128, 0, 128])
      for (const oy of [-128, 0]) {
        const X = x + ox,
          Y = y + oy;
        v.line(X, Y, X + l * 0.25, Y + l, index ? 1 : 0.7, linear(X, Y, X + l * 0.25, Y + l, [[0, "#b6e6ff00"], [1, "#d9f4ff"]]), { opacity: a });
      }
  }
});
defineSprite("ll.ripple", { w: 28, h: 20, density: 1.5 }, (p) => {
  const v = pen(p);
  v.stroke(path().ellipse(14, 10, 11.5, 7.5), 0.9, "#d2f3ff");
  v.stroke(path().ellipse(14, 10, 6.5, 4), 0.6, "#d2f3ff", { opacity: 0.5 });
});
/** Standing water: a dark mirror with a pale far rim. Tinted by what it reflects. */
defineVariants("ll.puddle", 3, { w: 84, h: 44, density: 1.5, smooth: true }, (p, { rng }) => {
  const pts: [number, number][] = [];
  for (let i = 0; i < 11; i++) {
    const a = (i / 11) * Math.PI * 2,
      r = rng.range(0.66, 1);
    pts.push([42 + Math.cos(a) * 38 * r, 22 + Math.sin(a) * 18 * r]);
  }
  const v = pen(p);
  v.fill(path().smoothPolygon(pts), linear(0, 4, 0, 40, [[0, "#7f9fc4b0"], [0.35, "#1c2a44b8"], [1, "#0b1222c8"]]));
  for (let i = 0; i < 9; i++) v.ellipse(rng.range(18, 66), rng.range(12, 32), rng.range(5, 14), 0.8, "#cfe6ff", { opacity: rng.range(0.1, 0.4), blend: "inside" });
  p.blur(0.7);
});
/** Dipped headlights on the road: two overlapping lobes with a hot centre, pointing +x. */
defineSprite("ll.fx.beam", { w: 260, h: 150, density: 0.75, smooth: true, origin: [0, 0.5] }, (p) => {
  const d = p.data,
    k = 1 / p.density;
  for (let ty = 0; ty < p.height; ty++)
    for (let tx = 0; tx < p.width; tx++) {
      const x = (tx + 0.5) * k,
        y = (ty + 0.5) * k - 75;
      let l = 0;
      for (const s of [-10, 10]) {
        const a = Math.atan2(y - s - s * 0.1, x + 6),
          r = x / 260;
        l += Math.exp(-((a / 0.23) ** 2)) * Math.min(1, x / 18) * (1 - r) ** 1.4 * (0.62 + 0.38 * Math.exp(-(((r - 0.28) / 0.16) ** 2)));
      }
      const i = (ty * p.width + tx) * 4;
      d[i] = d[i + 1] = d[i + 2] = 255;
      d[i + 3] = clamp(l * 190);
    }
});
defineVariants("ll.fx.smoke", 2, { w: 40, h: 40, density: 1.2, smooth: true }, (p, { index }) => {
  const g = fbmG(4, 230 + index, 4),
    d = p.data;
  for (let ty = 0; ty < p.height; ty++)
    for (let tx = 0; tx < p.width; tx++) {
      const x = tx / p.width - 0.5,
        y = ty / p.height - 0.5,
        n = g.at(tx * 1.6, ty * 1.6),
        r = Math.hypot(x, y) * 2 + n * 0.45,
        i = (ty * p.width + tx) * 4,
        l = 214 + n * 70 - (x + y) * 40;
      d[i] = d[i + 1] = d[i + 2] = clamp(l);
      d[i + 3] = clamp((1 - r) * 330) * 0.7;
      if (Math.hypot(x, y) > 0.49) d[i + 3] = 0;
    }
});
defineSprite("ll.fx.spark", { w: 14, h: 3, density: 2 }, (p) => {
  const v = pen(p);
  v.ellipse(7, 1.5, 6.8, 1.3, linear(0, 0, 14, 0, [[0, "#ffffff00"], [1, "#ffffff"]]));
});
defineSprite("ll.fx.shard", { w: 5, h: 4, density: 3 }, (p) => {
  pen(p).fill(path().polygon([[0.4, 3.4], [2, 0.4], [4.6, 2.6]]), linear(0, 0, 5, 4, [[0, "#ffffff"], [1, "#8fb6cc"]]));
});
/** A road chevron for the route, pointing +x. */
defineSprite("ll.fx.route", { w: 18, h: 26, density: 2 }, (p) => {
  pen(p).fill(path().polygon([[2, 2], [8, 2], [16, 13], [8, 24], [2, 24], [10, 13]]), "#ffffff");
  p.blur(0.5);
});

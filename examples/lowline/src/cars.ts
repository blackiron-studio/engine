// Vehicles, modelled as height fields and lit once from the top left: each body is a shape in
// metres-ish units (length, width, bonnet, glass, roof), its normals give the paint its shading
// and a sharp reflection band, and glass, lamps and trim are laid over it. `paint` is greyscale
// and tinted with the car's colour; `trim` carries everything else.
import { pen, path, linear, type Pen } from "@blackiron-studio/engine/art";
import { BODIES, MODELS, type Body } from "./looks.ts";
import { clamp, defineSprite, defineVariants, hash } from "./paint.ts";

const smooth = (a: number, b: number, v: number) => {
  const t = Math.max(0, Math.min(1, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
/** Distance inside the outline (positive) at (x, y). */
function inside(b: Body, x: number, y: number) {
  const w = b.W - b.waist * smooth(b.axles[0] + 6, b.axles[0] + 13, x) * (1 - smooth(b.axles[1] - 13, b.axles[1] - 6, x)) - (x > 0 ? smooth(b.L - 14, b.L, x) * 1.2 : 0);
  const r = x > 0 ? b.nose : b.tail,
    qx = Math.abs(x) - (b.L - r),
    qy = Math.abs(y) - (w - r);
  return r - Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) - Math.min(Math.max(qx, qy), 0);
}
/** Cabin ramp: 0 at the glass base, 1 on the roof; also which way the glass faces. */
function cabin(b: Body, x: number, y: number): [number, boolean] {
  const [x0, x1, x2, x3] = b.cab,
    rx = x < x1 ? (x - x0) / (x1 - x0) : x > x2 ? (x3 - x) / (x3 - x2) : 9,
    // The greenhouse narrows toward the front and the rear.
    taper = 1 - 0.12 * smooth(x2, x3, x) - 0.12 * (1 - smooth(x0, x1, x)),
    ry = (b.wb * taper - Math.abs(y)) / (b.wb - b.wr);
  return [Math.min(rx, ry), rx < ry];
}
function height(b: Body, x: number, y: number) {
  const d = inside(b, x, y);
  if (d <= 0) return 0;
  const e = Math.min(1, d / 5.5),
    ay = Math.abs(y);
  let base = 8.4 - 2.2 * smooth(b.cab[3], b.L, x) - 1.2 * (1 - smooth(-b.L, b.cab[0], x));
  // Bonnet bulge, shoulder crease and swollen arches.
  base += 0.55 * smooth(8, 5.5, ay) * smooth(b.cab[3] - 2, b.cab[3] + 3, x);
  for (const a of b.axles) base += 0.9 * Math.exp(-(((x - a) / 6) ** 2)) * smooth(b.W - 6, b.W - 2, ay);
  let z = base * Math.sqrt(1 - (1 - e) ** 2);
  const [t] = cabin(b, x, y);
  if (b.bed !== undefined && x < b.bed && x > -b.L + 2.5 && ay < b.W - 3) return 3;
  if (t > 0) z += b.hc * Math.sin((Math.min(1, t) * Math.PI) / 2) - (t >= 1 ? 0.012 * (y * y) : 0.012 * b.wr * b.wr);
  return z;
}
/** Surface shading for a slope: [diffuse, gloss 0..1]. */
function light(nx: number, ny: number): [number, number] {
  const k = 1 / Math.hypot(nx, ny, 1.5),
    X = nx * k,
    Y = ny * k,
    Z = 1.5 * k;
  const diff = Math.max(0, X * -0.4 + Y * -0.55 + Z * 0.73);
  // Reflect the view ray and look up a night sky: one long soft tube overhead, a low city glow.
  const rx = 2 * Z * X,
    ry = 2 * Z * Y,
    rz = 2 * Z * Z - 1;
  const band = Math.exp(-(((ry + rx * 0.35 + 0.42) / 0.13) ** 2)),
    low = smooth(0.45, 0.0, rz) * (ry < 0.1 ? 0.5 : 0.16),
    top = Math.exp(-(((rx + 0.1) / 0.1) ** 2)) * smooth(0.5, 0.95, rz) * 0.16;
  return [0.3 + 0.78 * diff, Math.min(1, band * 0.85 + low + top)];
}

function lamps(v: Pen, b: Body, m: string) {
  const { L, W } = b,
    slim = m === "coupe" || m === "sport";
  for (const s of [-1, 1]) {
    // Headlamp housings with a bright signature, tail lamps, mirrors and door handles.
    const y = s * (W - 5.4);
    v.save();
    v.translate(L - 4.4, y);
    v.rotate(s * (slim ? 0.42 : 0.2));
    v.roundRect(-2.6, -2.9, slim ? 4.4 : 5, 5.8, 1.6, "#10151d");
    v.roundRect(-1.6, -2.1, 2.9, 1.7, 0.8, "#fff8e2");
    v.roundRect(-1.6, 0.4, 2.9, 1.7, 0.8, "#f7e6c0");
    v.restore();
    v.roundRect(-L + 0.7, s * (W - 4.4) - 2.9, 2.1, 5.8, 0.9, "#5d0b16");
    v.roundRect(-L + 0.9, s * (W - 4.4) - 2.3, 1.1, 4.6, 0.5, "#e02a3a");
    const mx = b.cab[3] - 3.4;
    v.roundRect(mx - 1.6, s * (W + 0.9) - 1.3, 3.2, 2.6, 1, "#161b23");
    v.line(mx - 1.2, s * (W + 1.7), mx + 1, s * (W + 1.7), 0.4, "#8fa2b8", { opacity: 0.7 });
    if (m !== "van") for (const dx of [-3, 7.5]) v.roundRect(mx - 11 - dx, s * (W - 1.35) - 0.35, 2.6, 0.7, 0.35, "#dfe6ee", { opacity: 0.55 });
  }
  // Panel gaps, plate, grille.
  v.line(b.cab[3] + 1.4, -W + 3, b.cab[3] + 1.4, W - 3, 0.35, "#05070b", { opacity: 0.45 });
  for (const s of [-1, 1]) v.line(b.cab[3] + 1.4, s * (W - 3.4), L - 6, s * (W - 5), 0.3, "#05070b", { opacity: 0.35 });
  v.roundRect(L - 1.6, -4.6, 1.2, 9.2, 0.5, "#0b0e14");
  v.roundRect(-L + 0.4, -3, 0.9, 6, 0.3, "#d8dccf");
}
function dress(v: Pen, b: Body, m: string) {
  const { L, W } = b,
    [, x1, x2] = b.cab;
  // Wipers.
  v.line(b.cab[3] - 1, -5, x2 + 2.4, -1, 0.4, "#07090d", { opacity: 0.8 });
  v.line(b.cab[3] - 1, 2, x2 + 2.4, 6, 0.4, "#07090d", { opacity: 0.8 });
  if (m === "coupe") {
    // Twin racing stripes over bonnet, roof and boot, and a black boot lip.
    for (const y of [-3.9, 1.3]) {
      v.rect(b.cab[3] + 1.8, y, L - b.cab[3] - 4.4, 2.6, "#141821", { opacity: 0.88 });
      v.rect(x1 + 0.8, y, x2 - x1 - 1.6, 2.6, "#141821", { opacity: 0.88 });
      v.rect(-L + 3.4, y, b.cab[0] + L - 4, 2.6, "#141821", { opacity: 0.88 });
    }
    v.roundRect(-L + 1.8, -W + 3.4, 1.9, W * 2 - 6.8, 0.9, "#10141b");
  } else if (m === "sport") {
    for (const s of [-1, 1]) {
      v.fill(path().polygon([[16, s * 3.4], [23, s * 2.6], [23, s * 6.4], [17, s * 7.4]]), "#0b0e14");
      v.line(-L + 4.4, s * 7, -L + 2, s * 7, 1.2, "#10141b");
    }
    v.roundRect(-L - 0.6, -W + 1.2, 3.6, W * 2 - 2.4, 1.2, linear(-L, 0, -L + 3, 0, [[0, "#262d38"], [1, "#0b0e13"]]));
    for (let i = 0; i < 4; i++) v.line(-18 + i * 2.6, -5, -18 + i * 2.6, 5, 0.9, "#0a0d12");
  } else if (m === "suv" || m === "hatch") {
    for (const s of [-1, 1]) v.roundRect(x1 + 1.5, s * (b.wr - 1) - 0.45, x2 - x1 - 3, 0.9, 0.45, "#c4ccd6");
    v.roundRect(x2 - 13, -5.4, 9, 10.8, 1.2, linear(x2 - 13, -5, x2 - 4, 5, [[0, "#2d4058"], [0.5, "#0e141f"], [1, "#0a0f17"]]));
    if (m === "suv") for (const x of [x1 + 5, x1 + 11]) v.roundRect(x, -b.wr + 1, 1.2, b.wr * 2 - 2, 0.5, "#20262f");
  } else if (m === "pickup") {
    const bx = b.bed!;
    v.roundRect(-L + 2.6, -W + 3.1, bx + L - 2.8, W * 2 - 6.2, 1, linear(0, -W, 0, W, [[0, "#0a0d12"], [0.25, "#1d232c"], [1, "#2b323d"]]));
    for (let y = -9; y <= 9; y += 3) v.line(-L + 4, y, bx - 1, y, 0.5, "#0b0e13");
    v.roundRect(-L + 6, -8, 9, 8, 0.8, linear(-L + 6, -8, -L + 15, 0, [[0, "#b98a55"], [1, "#6d4a2a"]]));
    v.line(-L + 10.5, -8, -L + 10.5, 0, 0.7, "#e3cfa2", { opacity: 0.6 });
    v.roundRect(-L + 17, 1, 5, 7, 2.4, linear(0, 1, 0, 8, [[0, "#e35a3a"], [1, "#7d2013"]]));
    v.roundRect(bx - 1.4, -W + 3, 1.4, W * 2 - 6, 0.6, "#11151c");
  } else if (m === "van") {
    for (let x = x1 + 4; x < x2 - 3; x += 6.4) v.line(x, -b.wr + 1.6, x, b.wr - 1.6, 0.55, "#000000", { opacity: 0.2 });
    v.roundRect(x2 - 13, -6, 10, 12, 1.4, linear(x2 - 13, -6, x2 - 3, 6, [[0, "#c9d2dc"], [1, "#6f7985"]]));
    for (let i = 0; i < 4; i++) v.line(x2 - 11.4 + i * 2.2, -4.4, x2 - 11.4 + i * 2.2, 4.4, 0.7, "#2a313b");
    for (const s of [-1, 1]) v.line(x1 + 2, s * (b.wr - 0.7), x2 - 2, s * (b.wr - 0.7), 0.7, "#2a2f38");
  } else if (m === "taxi") {
    for (const s of [-1, 1]) for (let i = 0; i < 9; i++) v.rect(-14 + i * 2.6, s * (W - 2.2) - (i % 2 ? 0 : 1), 1.3, 1, "#0f1218");
    v.roundRect(-6.4, -5.6, 4.6, 11.2, 1.4, "#fff3c6");
    v.roundRect(-5.8, -5, 3.4, 10, 1, "#ffc93c");
  } else if (m === "police") {
    for (const s of [-1, 1]) {
      v.line(-15, s * (W - 1), 13, s * (W - 1), 1, "#2f78ff");
      v.line(-15, s * (W - 2.2), 13, s * (W - 2.2), 0.5, "#f3c24a");
    }
    v.roundRect(-6.6, -9.8, 6, 19.6, 1.8, "#0f131a");
    v.roundRect(-5.7, -9, 4.2, 8, 1.2, linear(-6, -9, -2, -1, [[0, "#ff8a8a"], [1, "#b3141e"]]));
    v.roundRect(-5.7, 1, 4.2, 8, 1.2, linear(-6, 1, -2, 9, [[0, "#8ac6ff"], [1, "#1440b3"]]));
    v.roundRect(-5.2, -0.8, 3.2, 1.6, 0.6, "#dfe8f2");
    // Push bar and boot aerial.
    v.roundRect(L - 0.6, -7.4, 1.7, 14.8, 0.8, "#232a34");
    for (const y of [-4, 4]) v.roundRect(L - 3, y - 0.7, 3.4, 1.4, 0.5, "#232a34");
    v.circle(-L + 6, 6, 1, "#0b0e13");
  }
  if (m === "sedan" || m === "taxi") v.line(-9, 0, -6.4, 0, 0.8, "#10141b", { opacity: 0.7 });
}

const PAD = 4;
/** Everything both layers need, sampled twice per texel each way so glass and panel edges are smooth. */
function survey(b: Body, w: number, h: number, density: number) {
  const s = density * 2,
    W = Math.round(w * s),
    H = Math.round(h * s),
    z = new Float32Array(W * H);
  const at = (i: number, j: number): [number, number] => [(i + 0.5) / s - b.L - PAD, (j + 0.5) / s - b.W - PAD];
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) z[j * W + i] = height(b, ...at(i, j));
  /** Average `f` over a texel's four samples; f returns [r, g, b, a]. */
  return (d: Uint8ClampedArray, f: (x: number, y: number, diff: number, gloss: number, e: number) => [number, number, number, number]) => {
    for (let ty = 0; ty < H / 2; ty++)
      for (let tx = 0; tx < W / 2; tx++) {
        let r = 0,
          g = 0,
          u = 0,
          o = 0;
        for (let q = 0; q < 4; q++) {
          const i = tx * 2 + (q & 1),
            j = ty * 2 + (q >> 1),
            [x, y] = at(i, j),
            e = inside(b, x, y);
          if (e <= 0 || i < 2 || j < 2 || i > W - 3 || j > H - 3) continue;
          const n = j * W + i,
            [diff, gloss] = light(((z[n - 2] - z[n + 2]) * s) / 4, ((z[n - 2 * W] - z[n + 2 * W]) * s) / 4),
            c = f(x, y, diff, gloss, e);
          r += c[0] * c[3];
          g += c[1] * c[3];
          u += c[2] * c[3];
          o += c[3];
        }
        if (!o) continue;
        const n = (ty * (W / 2) + tx) * 4;
        d[n] = clamp(r / o);
        d[n + 1] = clamp(g / o);
        d[n + 2] = clamp(u / o);
        d[n + 3] = o / 4;
      }
  };
}
const surveys = new Map<string, ReturnType<typeof survey>>();
for (const [m, name] of Object.entries(MODELS)) {
  const b = BODIES[name] as Body,
    w = (b.L + PAD) * 2,
    h = Math.round((b.W + PAD) * 2),
    cx = b.L + PAD,
    cy = b.W + PAD,
    paint = () => {
      let q = surveys.get(name);
      if (!q) surveys.set(name, (q = survey(b, w, h, 3)));
      return q;
    };
  defineSprite(`ll.car.${m}.paint`, { w, h, density: 3 }, (p) =>
    paint()(p.data, (x, y, diff, _gloss, e) => {
      const [t] = cabin(b, x, y),
        // Soft contact shade where the glass meets the body; darker sills.
        c = 285 * Math.min(0.9, diff * (0.82 + 0.18 * smooth(0, -0.7, t)) * (0.62 + 0.38 * smooth(0, 2.6, e))) + (hash(x * 3, y * 3, 4) - 0.5) * 5;
      // The patrol livery is two-tone: black ends, white doors and roof.
      return m === "police" && (x < -15 || x > 13) ? [c * 0.17, c * 0.19, c * 0.25, 255] : [c, c, c, 255];
    }),
  );
  defineSprite(`ll.car.${m}.trim`, { w, h, density: 3 }, (p) => {
    const mid = (b.cab[1] + b.cab[2]) / 2;
    paint()(p.data, (x, y, diff, gloss, e) => {
      const [t, ends] = cabin(b, x, y);
      // Clear coat over the paint, unless this is glass.
      if (t <= 0 || t >= 0.9 || (m === "van" && x < b.cab[2] - 14)) return [255, 255, 255, gloss * 135 * smooth(0, 1.2, e)];
      const corner = Math.abs((b.wb - Math.abs(y)) / (b.wb - b.wr) - (x > 0 ? (b.cab[3] - x) / (b.cab[3] - b.cab[2]) : (x - b.cab[0]) / (b.cab[1] - b.cab[0])));
      if ((corner < 0.2 && (x > b.cab[2] || x < b.cab[1])) || (!ends && Math.abs(x - mid) < 0.9) || t < 0.07 || t > 0.84) return [12, 15, 21, 255];
      const g = gloss * 150,
        deep = 0.5 + diff * 0.8;
      return [16 * deep + g * 0.8, 27 * deep + g * 0.95, 44 * deep + g * 1.15, 255];
    });
    const v = pen(p);
    v.translate(cx, cy);
    lamps(v, b, m);
    dress(v, b, m);
  });
}
/** Every body's soft shadow, stretched to size, and a crisp one for lamps to throw. */
defineSprite("ll.car.shadow", { w: 80, h: 48, density: 1, smooth: true }, (p) => {
  pen(p).roundRect(10, 10, 60, 28, 8, "#000000");
  p.blur(3.4);
});
defineSprite("ll.car.wheel", { w: 10, h: 5.5, density: 4 }, (p) => {
  const v = pen(p);
  v.roundRect(0.3, 0.3, 9.4, 4.9, 1.4, "#0b0d11");
  for (let x = 1.6; x < 9; x += 1.5) v.line(x, 0.6, x, 4.9, 0.4, "#2a2f38");
  v.line(1, 2.7, 9, 2.7, 0.5, "#050608");
});
/** Crumpled panels: creased facets, scratched to primer. Drawn over the paint where a car was hit. */
defineVariants("ll.car.dent", 3, { w: 16, h: 16, density: 3 }, (p, { rng }) => {
  const v = pen(p);
  for (let i = 0; i < 7; i++) {
    const a = rng.range(0, 6.28),
      r = rng.range(2, 6),
      x = 8 + Math.cos(a) * r * 0.5,
      y = 8 + Math.sin(a) * r * 0.5;
    v.fill(path().polygon([[x, y], [x + rng.range(-5, 5), y + rng.range(-5, 5)], [x + rng.range(-5, 5), y + rng.range(-5, 5)]]), i % 2 ? "#e8eef4" : "#05070b", { opacity: i % 2 ? 0.3 : 0.6 });
  }
  for (let i = 0; i < 6; i++) {
    const x = rng.range(3, 13),
      y = rng.range(3, 13);
    v.line(x, y, x + rng.range(-5, 5), y + rng.range(-2, 2), 0.4, "#c9d0d8", { opacity: 0.6 });
  }
});

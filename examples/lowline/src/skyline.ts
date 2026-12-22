// Everything above the kerb, seen in perspective: buildings with walls that lean away from the
// camera, towers on podiums, the elevated line and its train, trees, lamps, signals and signs.
// Heights are in world units; `Lens` pushes a point at height z away from the view's centre.
// The same shapes are drawn twice: once in colour, once in the light pass, where each wall and
// roof hides the street light behind it and brings its own windows and glows.
import { Node2D, type DrawContext, type Camera2D } from "@blackiron-studio/engine/scene";
import { Rng } from "@blackiron-studio/engine/core";
import { XS, YS, SIZE, buildings, signalAt, type Building } from "./city.ts";
import { TREES, PALMS, ROOF_LIGHTS, SHADOWS, shadowName, LIGHT, type RoofLight } from "./looks.ts";
import { C, text, LAMPS, line, mix, mul, type Mood } from "./presentation.ts";

const DEPTH = 0.00125;
export class Lens {
  x = 0;
  y = 0;
  view = { x: 0, y: 0, w: 0, h: 0 };
  look(c: Camera2D) {
    this.x = c.x;
    this.y = c.y;
    this.view = c.visibleRect();
  }
  k(z: number) {
    return 1 + z * DEPTH;
  }
  px(x: number, z: number) {
    return this.x + (x - this.x) * (1 + z * DEPTH);
  }
  py(y: number, z: number) {
    return this.y + (y - this.y) * (1 + z * DEPTH);
  }
  near(x: number, y: number, m = 60) {
    const v = this.view;
    return x > v.x - m && x < v.x + v.w + m && y > v.y - m && y < v.y + v.h + m;
  }
}
/** Neon with a personality: steady, humming, or with a dying transformer. Under three dips a second. */
export function neon({ t, calm }: Mood, seed: number) {
  const s = (seed * 7.13) % 1;
  if (calm || s < 0.55) return calm ? 0.94 : 0.94 + 0.06 * Math.sin(t * 9 + seed * 40);
  if (s < 0.8) return (t + seed * 9) % 5.5 < 0.7 ? (Math.sin(t * 16 + seed) > 0 ? 1 : 0.25) : 1;
  const q = Math.sin(t * 3.1 + seed * 11) + Math.sin(t * 7.7 + seed * 5);
  return q > 0.9 ? 0.55 + 0.35 * Math.sin(t * 16) : q < -1.8 ? 0.1 : 0.85;
}

interface Tier {
  x: number;
  y: number;
  w: number;
  h: number;
  z0: number;
  z1: number;
  roof: string;
  flip: boolean;
  wall: number;
  tint: number;
  seed: number;
}
interface Sign {
  x: number;
  y: number;
  w: number;
  label: string;
  color: number;
  seed: number;
  /** A tall blade sign on a corner instead of a marquee over the door. */
  blade?: boolean;
}
interface Screen {
  x: number;
  y: number;
  w: number;
  h: number;
  z: number;
  ads: [string, string, number][];
}

/** The elevated line runs over the alley of the third column. */
export const RAIL = { x: 1514, z: 46, half: 20 };
const TRAIN_LEN = 116;
export class Train {
  t = 5;
  cars: { y: number }[] = Array.from({ length: 5 }, () => ({ y: -9999 }));
  dir = 1;
  update(dt: number) {
    this.t += dt;
    const period = 15,
      n = Math.floor(this.t / period),
      s = (this.t % period) * 430 - 300;
    this.dir = n % 2 ? -1 : 1;
    this.cars.forEach((c, i) => {
      const d = s - i * TRAIN_LEN;
      c.y = this.dir > 0 ? d : SIZE.h - d;
    });
  }
  /** Distance from y to the nearest carriage. */
  distance(y: number) {
    return Math.min(...this.cars.map((c) => Math.abs(c.y - y)));
  }
}

/** Per block: podium height, roof and facade, an optional tower, and the slim building beside it. */
const PLAN: { z: number; roof: string; wall: number; tint: number; tower?: [roof: string, z: number, wall: number, dy: number]; small: [z: number, roof: string, wall: number] }[] = [
  { z: 46, roof: "b", wall: 0, tint: 0xc4d4f2, tower: ["t1", 128, 0, 26], small: [30, "s2", 1] },
  { z: 58, roof: "a", wall: 1, tint: 0xf4c9ae, small: [44, "s1", 3] },
  { z: 38, roof: "d", wall: 3, tint: 0xd8f0ee, small: [30, "s0", 4] },
  { z: 40, roof: "c", wall: 2, tint: 0xffdca4, tower: ["t0", 118, 2, 110], small: [52, "s2", 1] },
  { z: 52, roof: "c", wall: 3, tint: 0xe4dcff, small: [36, "s0", 1] },
  { z: 0, roof: "", wall: 0, tint: 0, small: [0, "", 0] },
  { z: 34, roof: "a", wall: 4, tint: 0xdcd2c0, small: [38, "s1", 4] },
  { z: 60, roof: "b", wall: 4, tint: 0xd0dcf0, tower: ["t2", 112, 0, 108], small: [28, "s0", 1] },
  { z: 32, roof: "d", wall: 1, tint: 0xffc8a4, small: [48, "s1", 2] },
  { z: 50, roof: "a", wall: 1, tint: 0xe8d4e4, tower: ["t0", 104, 1, 24], small: [34, "s2", 1] },
  { z: 36, roof: "b", wall: 0, tint: 0xd4ecff, small: [40, "s0", 3] },
  { z: 44, roof: "c", wall: 3, tint: 0xf2d9ae, tower: ["t1", 134, 3, 28], small: [56, "s1", 0] },
];
const BLADES: [number, number, string, number][] = [
  [0, 1, "HOTEL", C.coral], [1, 0, "BAR", C.cyan], [2, 1, "GARAGE", C.gold], [3, 0, "KARAOKE", C.pink], [0, 2, "OPEN", 0x7dff9a], [1, 2, "NOODLES", C.coral], [2, 2, "RADIO", C.cyan], [3, 2, "PLAY", 0xb48cff],
];

export class Skyline extends Node2D {
  readonly lens = new Lens();
  readonly train = new Train();
  readonly podiums: Tier[] = [];
  readonly towers: Tier[] = [];
  readonly signs: Sign[] = [];
  readonly screens: Screen[] = [];
  readonly shadows: { s: string; x: number; y: number }[] = [];
  readonly trees: { s: string; x: number; y: number; rot: number; z: number; north: boolean; k: number }[] = [];
  readonly props: { s: string; x: number; y: number; rot?: number; sx?: number }[] = [];
  /** The car or person to keep in view under the elevated line. */
  focus = { x: 0, y: 0 };
  t = 0;
  private readonly verts = new Float32Array(6 * 4 * 48);
  constructor(readonly mood: Mood) {
    super();
    const rng = new Rng(311);
    const tree = (s: string, x: number, y: number, rot: number, north = false) => this.trees.push({ s, x, y, rot, north, z: s.includes("palm") ? 34 : 22, k: s.includes("palm") ? 1.2 : 1 });
    const blockOf = (b: Building) => Math.round((b.x - 352) / 480) + Math.round((b.y - 352) / 480) * 4;
    buildings.forEach((b, n) => {
      const big = b.w > 100,
        block = blockOf(b),
        p = PLAN[block],
        [sz, sroof, swall] = p.small,
        z = big ? p.z : sz;
      this.podiums.push({ x: b.x, y: b.y, w: b.w, h: b.h, z0: 0, z1: z, roof: "ll.roof." + (big ? p.roof : sroof), flip: (block * 3 + n) % 4 > 1, wall: big ? p.wall : swall, tint: big ? p.tint : mix(p.tint, 0xc8b8b0, 0.6), seed: rng.next() });
      const [w, h, len] = SHADOWS.filter(([w]) => w === b.w)[big ? (p.tower ? 2 : z > 45 ? 1 : 0) : z > 40 ? 1 : 0];
      this.shadows.push({ s: shadowName(w, h, len), x: b.x, y: b.y });
      if (big && p.tower) {
        const [roof, tz, wall, dy] = p.tower;
        this.towers.push({ x: b.x + 25, y: b.y + dy, w: 140, h: 150, z0: z, z1: tz, roof: "ll.roof." + roof, flip: block % 2 === 1, wall, tint: p.tint, seed: rng.next() });
      }
      if (b.label) this.signs.push({ x: b.x + b.w / 2, y: b.y + b.h + 5, w: Math.min(184, b.label.length * 10.5 + 32), label: b.label, color: [C.cyan, C.pink, C.gold, 0xb48cff, 0xff7a5c][block % 5], seed: rng.next() });
      if (!big) this.props.push({ s: `ll.awning.${rng.int(0, 3)}`, x: b.x + b.w / 2, y: b.y + b.h, sx: 1.25 });
      if (big) for (let k = 0; k < 2; k++) tree(PALMS[(k + n) % 3], b.x + 34 + k * 122, b.y - 18, rng.range(0, 6), true);
      else tree(TREES[n % 3], b.x + 45, b.y - 18, rng.range(0, 6), true);
      this.props.push({ s: "ll.bin", x: b.x + 8, y: b.y + b.h + 30 });
      if (big) this.props.push({ s: "ll.bench", x: b.x + b.w - 30, y: b.y + b.h + 40 });
      if (rng.chance(0.6)) this.props.push({ s: "ll.hydrant", x: b.x + b.w - 8, y: b.y - 30 });
    });
    for (const [i, j, label, color] of BLADES) this.signs.push({ x: XS[i] + (i % 2 ? 402 : 86), y: YS[j] + 250, w: 0, label, color, seed: rng.next(), blade: true });
    this.signs.push({ x: 2286, y: 1606, w: 104, label: "PIER 09", color: C.gold, seed: 0.02 });
    this.screens.push(
      { x: XS[1] + 104, y: YS[0] + 230, w: 166, h: 54, z: 76, ads: [["NIGHT SHIFT", "FM 98.4 ALL CITY", C.pink], ["DRIVE SOFT", "TYRES THAT FORGIVE", C.cyan], ["KOI & SONS", "BROTH SINCE 1961", C.gold]] },
      { x: XS[1] + 104, y: YS[2] + 270, w: 166, h: 50, z: 62, ads: [["SLOW NOODLES", "OPEN UNTIL SUNRISE", C.coral], ["HARBOUR LINE", "EVERY 9 MINUTES", 0x7dff9a]] },
      { x: XS[2] + 104, y: YS[1] + 110, w: 166, h: 54, z: 50, ads: [["PAY NOTHING", "UNTIL MORNING", 0xb48cff], ["AMBER ALE", "FOR THE LONG ROAD", C.gold]] },
      { x: XS[2] + 104, y: YS[2] + 268, w: 166, h: 50, z: 50, ads: [["98.4", "YOU ARE LISTENING", C.cyan], ["ORPHEUS", "LATE FILM 01:10", C.pink]] },
    );
    this.props.push({ s: "ll.park", x: 812, y: 812 });
    for (let i = 0; i < 8; i++) tree(TREES[i % 3], 855 + (i % 2) * 250, 855 + Math.floor(i / 2) * 76, i);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + 0.39;
      tree(PALMS[i % 3], 980 + Math.cos(a) * 92, 980 + Math.sin(a) * 92, i * 1.3);
    }
    for (let y = 300; y < 1960; y += 150) if (y < 1480 || y > 1800) tree(PALMS[(y / 150) % 3 | 0], 2300, y, y);
    for (let x = 320; x < 2200; x += 160) tree(PALMS[(x / 160) % 3 | 0], x, 1985, x);
    for (let x = 400; x < 2200; x += 480) tree(TREES[1], x, 172, x);
    for (let x = 300; x < 2200; x += 240) {
      this.props.push({ s: "ll.planter", x, y: 1846 }, { s: "ll.bench", x: x + 120, y: 1830 }, { s: "ll.bin", x: x + 150, y: 1830 }, { s: "ll.bench", x: x + 10, y: 1972 });
      tree(TREES[(x / 240) % 3 | 0], x, 1846, x * 0.7);
    }
  }
  override update(dt: number) {
    this.t += dt;
    // Carriages and gaps go by slowly enough not to flicker when motion is reduced.
    this.train.update(this.mood.calm ? dt * 0.2 : dt);
  }

  // --- Shapes ---------------------------------------------------------------------------------

  /** A textured wall from (ax, ay) to (bx, by), z0 to z1, repeated every 96 units and 3 floors. */
  private wall(ctx: DrawContext, sprite: string, ax: number, ay: number, bx: number, by: number, z0: number, z1: number, o: { tint?: number; alpha?: number; additive?: boolean }) {
    const L = this.lens,
      r = ctx.region(sprite),
      len = Math.abs(bx - ax) + Math.abs(by - ay),
      v = this.verts;
    let n = 0;
    for (let z = z0; z < z1; z += 36) {
      const zt = Math.min(z1, z + 36),
        vt = r.v1 - ((zt - z) / 36) * (r.v1 - r.v0);
      for (let s = 0; s < len; s += 48) {
        const e = Math.min(len, s + 48),
          X0 = ax + ((bx - ax) * s) / len,
          Y0 = ay + ((by - ay) * s) / len,
          X1 = ax + ((bx - ax) * e) / len,
          Y1 = ay + ((by - ay) * e) / len,
          u0 = r.u0 + ((s % 96) / 96) * (r.u1 - r.u0),
          u1 = u0 + ((e - s) / 96) * (r.u1 - r.u0);
        const put = (x: number, y: number, h: number, u: number, w: number) => {
          v[n++] = L.px(x, h);
          v[n++] = L.py(y, h);
          v[n++] = u;
          v[n++] = w;
        };
        put(X0, Y0, z, u0, r.v1);
        put(X1, Y1, z, u1, r.v1);
        put(X1, Y1, zt, u1, vt);
        put(X0, Y0, z, u0, r.v1);
        put(X1, Y1, zt, u1, vt);
        put(X0, Y0, zt, u0, vt);
      }
    }
    if (n) ctx.mesh(v.subarray(0, n), n / 4, { smooth: true, ...o });
  }
  /** A flat-coloured panel between two heights. */
  private panel(ctx: DrawContext, ax: number, ay: number, bx: number, by: number, z0: number, z1: number, color: number, alpha = 1) {
    const L = this.lens;
    ctx.quad([L.px(ax, z0), L.py(ay, z0), L.px(bx, z0), L.py(by, z0), L.px(bx, z1), L.py(by, z1), L.px(ax, z1), L.py(ay, z1)], color, alpha);
  }
  /** Light climbing a wall from the street: full at z0, gone at z1. */
  private climb(ctx: DrawContext, ax: number, ay: number, bx: number, by: number, z0: number, z1: number, tint: number, alpha: number) {
    const L = this.lens,
      r = ctx.region("ll.ui.fadeV"),
      u = (r.u0 + r.u1) / 2,
      p = [ax, ay, z0, r.v0, bx, by, z0, r.v0, bx, by, z1, r.v1, ax, ay, z0, r.v0, bx, by, z1, r.v1, ax, ay, z1, r.v1],
      v = this.verts;
    for (let i = 0; i < 6; i++) {
      v[i * 4] = L.px(p[i * 4], p[i * 4 + 2]);
      v[i * 4 + 1] = L.py(p[i * 4 + 1], p[i * 4 + 2]);
      v[i * 4 + 2] = u;
      v[i * 4 + 3] = p[i * 4 + 3];
    }
    ctx.mesh(v.subarray(0, 24), 6, { tint, alpha, additive: true, smooth: true });
  }
  /** The walls of a box that face the camera, with how much sky light each side gets. */
  private sides(t: Tier, fn: (ax: number, ay: number, bx: number, by: number, shade: number, south: boolean) => void) {
    const L = this.lens;
    if (L.y > t.y + t.h) fn(t.x, t.y + t.h, t.x + t.w, t.y + t.h, 0.74, true);
    if (L.y < t.y) fn(t.x + t.w, t.y, t.x, t.y, 0.95, false);
    if (L.x > t.x + t.w) fn(t.x + t.w, t.y + t.h, t.x + t.w, t.y, 0.62, false);
    if (L.x < t.x) fn(t.x, t.y, t.x, t.y + t.h, 0.86, false);
  }
  private farFirst(list: Tier[]) {
    const L = this.lens,
      d = (t: Tier) => Math.hypot(t.x + t.w / 2 - L.x, t.y + t.h / 2 - L.y);
    return list.filter((t) => L.near(t.x + t.w / 2, t.y + t.h / 2, 260)).sort((a, b) => d(b) - d(a));
  }
  private roofLights(t: Tier): RoofLight[] {
    return ROOF_LIGHTS[t.roof] ?? [];
  }

  // --- Colour ---------------------------------------------------------------------------------

  private tier(ctx: DrawContext, t: Tier) {
    const L = this.lens,
      k = L.k(t.z1),
      x = L.px(t.x, t.z1),
      y = L.py(t.y, t.z1);
    this.sides(t, (ax, ay, bx, by, shade) => this.wall(ctx, `ll.wall.${t.wall}`, ax, ay, bx, by, t.z0, t.z1, { tint: mul(t.tint, shade) }));
    ctx.sprite(t.roof, t.flip ? L.px(t.x + t.w, t.z1) : x, y, { sx: t.flip ? -k : k, sy: k, tint: t.tint });
    // A bright lip where the roof meets a lit wall.
    const w = t.w * k,
      h = t.h * k;
    if (L.y > t.y + t.h) ctx.rect(x, y + h - 1.6, w, 1.6, 0xffe2c0, 0.4);
    if (L.y < t.y) ctx.rect(x, y, w, 1.6, 0xffe2c0, 0.4);
    if (L.x > t.x + t.w) ctx.rect(x + w - 1.6, y, 1.6, h, 0xffe2c0, 0.4);
    if (L.x < t.x) ctx.rect(x, y, 1.6, h, 0xffe2c0, 0.4);
    const fan = (dx: number, dy: number, s: number) => ctx.sprite("ll.extractor", L.px(t.x + (t.flip ? t.w - dx : dx), t.z1), L.py(t.y + dy, t.z1), { rot: this.t * 2.7 + dx, sx: s * k, sy: s * k });
    if (t.roof === "ll.roof.b") for (const fx of [129, 159]) for (const fy of [210, 236]) fan(fx, fy, 0.77);
    if (t.roof === "ll.roof.d") for (const fx of [40, 80, 120]) fan(fx, 240, 1);
    // A mast on every tower and taller roof: parallax makes its height plain.
    if (t.z1 > 55) {
      const mx = t.x + t.w * (t.flip ? 0.16 : 0.84),
        my = t.y + t.h * 0.14,
        top = t.z1 + 46,
        x0 = L.px(mx, t.z1),
        y0 = L.py(my, t.z1),
        x1 = L.px(mx, top),
        y1 = L.py(my, top);
      ctx.sprite("ll.fx.dot", x0, y0, { sx: 0.7, sy: 0.7, tint: 0x1a202b });
      line(ctx, x0, y0, x1, y1, 1.4, 0x8f9bab);
      ctx.sprite("ll.fx.dot", x1, y1, { sx: 0.5, sy: 0.5, tint: 0xff5060 });
    }
  }
  private deck(ctx: DrawContext, light: number | null) {
    const L = this.lens,
      { x, z, half } = RAIL,
      v = L.view;
    if (!L.near(x, L.y, 120)) return;
    const k = L.k(z),
      y0 = Math.floor((v.y - 80) / 64) * 64;
    for (let y = y0; y < v.y + v.h + 80; y += 64) {
      // Glass where the player passes beneath, so the car is never lost.
      const hide = Math.abs(this.focus.x - x) < 78 ? Math.max(0, 1 - Math.max(0, Math.abs(this.focus.y - y - 32) - 60) / 70) : 0,
        alpha = 1 - hide * 0.72;
      if (light === null) {
        const side = L.x < x ? x - half : x + half;
        this.panel(ctx, side, y, side, y + 64, z - 12, z, L.x < x ? 0x55606f : 0x3c4552, alpha);
        ctx.sprite("ll.rail", L.px(x, z), L.py(y, z), { rot: Math.PI / 2, sx: k * 1.01, sy: k, alpha });
        for (const e of [-half + 2, half - 2]) for (const q of [y, y + 32]) ctx.sprite("ll.fx.dot", L.px(x + e, z), L.py(q, z), { sx: 0.36, sy: 0.36, tint: 0xcaf6ff, alpha });
      } else {
        const a = L.px(x - half, z),
          b = L.px(x + half, z),
          c = L.py(y, z),
          d = L.py(y + 64, z);
        ctx.quad([a, c, b, c, b, d, a, d], light, alpha);
        for (const e of [a + 3, b - 3]) for (const q of [c, (c + d) / 2]) ctx.sprite("ll.fx.glow", e, q, { sx: 0.3, sy: 0.3, tint: 0x7fe6ff, alpha: 0.8 * alpha, additive: true });
      }
    }
  }
  private trainCars(ctx: DrawContext, light: boolean) {
    const L = this.lens,
      { x, z } = RAIL,
      zt = z + 16,
      k = L.k(zt);
    for (const c of this.train.cars) {
      if (!L.near(x, c.y, 120)) continue;
      const X = L.px(x, zt),
        Y = L.py(c.y, zt),
        side = L.x < x ? x - 15 : x + 15,
        // A carriage over the player turns to glass, like the track.
        alpha = Math.abs(this.focus.x - x) < 78 ? Math.min(1, 0.25 + Math.max(0, Math.abs(this.focus.y - c.y) - 95) / 60) : 1;
      if (!light) {
        this.panel(ctx, side, c.y - 54, side, c.y + 54, z, zt, 0x39434f, alpha);
        for (let i = -4; i <= 4; i++) this.panel(ctx, side, c.y + i * 11.4 - 4, side, c.y + i * 11.4 + 4, z + 5, zt - 3, 0xffe9b8, alpha);
        ctx.sprite("ll.train", X, Y, { rot: (Math.PI / 2) * this.train.dir, sx: k, sy: k, alpha });
      } else {
        ctx.sprite("ll.train", X, Y, { rot: Math.PI / 2, sx: k, sy: k, tint: mul(this.mood.ambient, 1.5), alpha });
        for (const s of [-1, 1]) ctx.sprite("ll.fx.softbox", L.px(x + s * 19, z + 8), Y, { sx: 0.55, sy: 4.2 * k, tint: 0xffd48a, alpha: 0.75 * alpha, additive: true });
        ctx.sprite("ll.fx.softbox", X, Y + this.train.dir * 50 * k, { sx: 0.7, sy: 0.24, tint: 0xfff4d8, alpha: 0.9, additive: true });
      }
    }
  }
  private sign(ctx: DrawContext, s: Sign, light: boolean) {
    const on = neon(this.mood, s.seed),
      L = this.lens,
      z = s.blade ? 26 : 13,
      k = L.k(z),
      x = L.px(s.x, z),
      y = L.py(s.y, z);
    if (s.blade) {
      const n = s.label.length,
        h = n * 13 + 10;
      if (!light) {
        ctx.sprite("ll.ui.shadow", s.x + 14, s.y + h / 2 + 12, { sx: 30 / 36, sy: (h + 6) / 36, alpha: 0.5 });
        ctx.rect(x - 10 * k, y, 20 * k, h * k, 0x0b0f18);
        ctx.frame(x - 10 * k, y, 20 * k, h * k, s.color, 0.35 + on * 0.6, 1.4);
      } else ctx.sprite("ll.fx.softbox", x, y + (h * k) / 2, { sx: 40 / 32, sy: (h + 24) / 32, tint: s.color, alpha: 0.55 * on, additive: true });
      for (let i = 0; i < n; i++) {
        // One tube at a time goes on the bad ones.
        const dead = s.seed > 0.7 && i === Math.floor(s.seed * 97) % n ? neon(this.mood, s.seed + 0.31) * 0.6 : 1;
        text(ctx, s.label[i], x, y + (6 + i * 13) * k, 12 * k, light ? s.color : mix(s.color, 0xffffff, 0.65), "center", 900, on * dead);
      }
      return;
    }
    const w = s.w * k,
      h = 21 * k;
    if (!light) {
      ctx.sprite("ll.ui.shadow", s.x + 6, s.y + 20, { sx: (s.w + 14) / 36, sy: 30 / 36, alpha: 0.6 });
      ctx.rect(x - w / 2, y, w, h, 0x0b0f18);
      ctx.rect(x - w / 2, y, w, h, s.color, 0.12 + 0.1 * on);
      ctx.frame(x - w / 2, y, w, h, s.color, 0.3 + 0.7 * on, 1.5);
    } else {
      ctx.sprite("ll.fx.softbox", x, y + h / 2, { sx: (w + 26) / 32, sy: 44 / 32, tint: s.color, alpha: 0.6 * on, additive: true });
      // Running bulbs around the marquee.
      const n = Math.floor(w / 12);
      for (let i = 0; i < n; i++) if (this.mood.calm || (i + Math.floor(this.t * 7)) % 4 === 0) for (const dy of [0, h]) ctx.sprite("ll.fx.dot", x - w / 2 + (i + 0.5) * (w / n), y + dy, { sx: 0.4, sy: 0.4, tint: 0xffffff, alpha: on, additive: true });
    }
    text(ctx, s.label, x, y + 4 * k, 12 * k, light ? s.color : mix(s.color, 0xffffff, 0.7), "center", 900, on);
  }
  private screen(ctx: DrawContext, s: Screen, light: boolean) {
    const L = this.lens;
    if (!L.near(s.x + s.w / 2, s.y, 160)) return;
    const k = L.k(s.z),
      x = L.px(s.x, s.z),
      y = L.py(s.y, s.z),
      w = s.w * k,
      h = s.h * k,
      cycle = this.t / 4.2 + s.x * 0.01,
      ad = s.ads[Math.floor(cycle) % s.ads.length],
      u = cycle % 1,
      wipe = Math.min(1, u * 5),
      glitch = u > 0.965 && !this.mood.calm ? (Math.sin(this.t * 80) > 0 ? 5 : -4) : 0;
    if (!light) {
      ctx.sprite("ll.ui.shadow", L.px(s.x + s.w / 2, s.z - 20) + 12, L.py(s.y + s.h / 2, s.z - 20) + 12, { sx: (w + 10) / 36, sy: (h + 10) / 36, alpha: 0.6 });
      ctx.rect(x - 4, y - 4, w + 8, h + 8, 0x10141d);
      ctx.rect(x, y, w, h, mul(ad[2], 0.28));
    }
    const a = light ? 0.8 : 1;
    if (light) ctx.rect(x, y, w, h, 0xffffff, 1);
    for (let i = 0; i < 12; i++) {
      const bh = (0.2 + 0.8 * Math.abs(Math.sin(i * 1.7 + (this.mood.calm ? 0 : this.t * 2.2)))) * h * 0.42;
      ctx.rect(x + (i * w) / 12, y + h - bh, w / 12 - 2, bh, ad[2], 0.3 * a);
    }
    ctx.rect(x, y, w * wipe, 2.4, ad[2], 1);
    if (!light) {
      text(ctx, ad[0], x + 10 + glitch, y + 9 * k, 19 * k, 0xffffff, "left", 900, wipe);
      text(ctx, ad[1], x + 10 - glitch, y + 34 * k, 9.5 * k, mix(ad[2], 0xffffff, 0.5), "left", 800, wipe);
    }
    ctx.rect(x, y + ((this.mood.calm ? 0 : this.t * 26) % h), w, 1.5, 0xffffff, 0.12);
  }

  override render(ctx: DrawContext) {
    const L = this.lens;
    L.look(this.scene!.camera);
    for (const s of this.shadows) if (L.near(s.x + 100, s.y + 140, 360)) ctx.sprite(s.s, s.x, s.y, { tint: 0x060a1a, alpha: 0.5 });
    if (L.near(RAIL.x, L.y, 160)) for (const Y of [170, ...YS, 1960]) ctx.sprite("ll.fx.softbox", RAIL.x + 24, Y + 14, { sx: 1.5, sy: 4.6, tint: 0x04060f, alpha: 0.7 });
    for (const p of this.props) if (L.near(p.x, p.y, 340)) ctx.sprite(p.s, p.x, p.y, { rot: p.rot, sx: p.sx });
    for (const t of this.trees) if (L.near(t.x, t.y)) ctx.sprite(t.s, t.x + LIGHT.x * 24, t.y + LIGHT.y * 24, { rot: t.rot, tint: 0x060a1a, alpha: 0.42, sx: t.k, sy: t.k });
    for (const t of this.trees) if (!t.north || L.y > t.y) this.tree(ctx, t);
    for (const l of LAMPS) this.lamp(ctx, l);
    this.signals(ctx, false);
    for (const s of this.signs) if (L.near(s.x, s.y, 120) && L.y < s.y) this.sign(ctx, s, false);
    // Pillars of the elevated line, one pair each side of every street.
    if (L.near(RAIL.x, L.y, 120))
      for (const Y of YS)
        for (const dy of [-68, 68]) {
          ctx.sprite("ll.fx.softbox", RAIL.x, Y + dy, { sx: 0.8, sy: 0.5, tint: 0x05070f, alpha: 0.8 });
          this.panel(ctx, RAIL.x - 9, Y + dy, RAIL.x + 9, Y + dy, 0, RAIL.z - 8, 0x4a5462);
          this.panel(ctx, RAIL.x - 9, Y + dy, RAIL.x - 5, Y + dy, 0, RAIL.z - 8, 0x7d8999);
        }
    for (const t of this.farFirst(this.podiums)) this.tier(ctx, t);
    this.deck(ctx, null);
    this.trainCars(ctx, false);
    for (const s of this.screens) this.screen(ctx, s, false);
    for (const t of this.farFirst(this.towers)) this.tier(ctx, t);
    for (const s of this.signs) if (L.near(s.x, s.y, 120) && L.y >= s.y) this.sign(ctx, s, false);
    for (const t of this.trees) if (t.north && L.y <= t.y) this.tree(ctx, t);
  }
  private tree(ctx: DrawContext, t: (typeof this.trees)[number]) {
    const L = this.lens;
    if (!L.near(t.x, t.y)) return;
    const wind = Math.sin(this.t * (1.3 + this.mood.storm) + t.x * 0.05 + t.y * 0.03) * (0.025 + this.mood.rain * 0.05);
    // Leaves thin out over the player, so nobody loses their car under a palm.
    const veil = Math.min(1, 0.35 + Math.max(0, Math.hypot(t.x - this.focus.x, t.y - this.focus.y) - 44) / 30);
    // A shaded under-storey, then the crown, higher and so further from the centre.
    ctx.sprite(t.s, L.px(t.x, t.z * 0.5), L.py(t.y, t.z * 0.5), { rot: t.rot + 0.4 - wind, sx: t.k * 0.9, sy: t.k * 0.9, tint: 0x62708a, alpha: veil });
    const k = t.k * L.k(t.z);
    ctx.sprite(t.s, L.px(t.x, t.z), L.py(t.y, t.z), { rot: t.rot + wind, sx: k, sy: k, alpha: veil });
  }
  private lamp(ctx: DrawContext, l: (typeof LAMPS)[number]) {
    const L = this.lens;
    if (!L.near(l.x, l.y)) return;
    const z = 40,
      x0 = l.x,
      y0 = l.y,
      x1 = L.px(l.x, z),
      y1 = L.py(l.y, z);
    ctx.sprite("ll.fx.dot", x0, y0, { sx: 0.8, sy: 0.8, tint: 0x0b0e15 });
    line(ctx, x0, y0, x1, y1, 2, 0x5b6573);
    ctx.sprite("ll.lamp", x1, y1, { rot: l.rot });
    const hx = L.px(l.hx, z),
      hy = L.py(l.hy, z);
    ctx.sprite("ll.fx.dot", hx, hy, { sx: 0.8, sy: 0.8, tint: 0xfff0c8, emissive: true, additive: true });
    ctx.sprite("ll.fx.glow", hx, hy, { sx: 0.8 + this.mood.rain * 0.4, sy: 0.8 + this.mood.rain * 0.4, tint: 0xffb35e, alpha: 0.4, emissive: true, additive: true });
  }
  /** Four sets of lights a crossing, with their colour thrown on the stop line. */
  signals(ctx: DrawContext, light: boolean) {
    const L = this.lens;
    for (let i = 0; i < XS.length; i++)
      for (let j = 0; j < YS.length; j++) {
        if (!L.near(XS[i], YS[j], 100)) continue;
        for (let q = 0; q < 4; q++) {
          // q: traffic arriving from the west, north, east, south; each keeps to its right.
          const a = (q * Math.PI) / 2,
            c = Math.round(Math.cos(a)),
            s = Math.round(Math.sin(a)),
            bx = XS[i] - c * 64 - s * 64,
            by = YS[j] - s * 64 + c * 64,
            state = signalAt(i, j, q % 2 === 0, this.mood.clock),
            color = state === "go" ? 0x4dffa0 : state === "amber" ? 0xffc14a : 0xff4048,
            lane = 25;
          if (light) {
            ctx.light(XS[i] - c * 84 - s * lane, YS[j] - s * 84 + c * lane, 48, { color, intensity: 0.75 });
            continue;
          }
          ctx.sprite("ll.wet.1", XS[i] - c * 92 - s * lane, YS[j] - s * 92 + c * lane, { rot: a, sx: 0.4, sy: 0.4, tint: color, alpha: 0.45 * this.mood.wet, additive: true, emissive: true });
          const z = 32,
            x = L.px(bx, z),
            y = L.py(by, z);
          line(ctx, bx, by, x, y, 2, 0x434d5b);
          ctx.sprite("ll.signal", x, y, { rot: a + Math.PI / 2 });
          const o = state === "stop" ? -5.6 : state === "amber" ? 0 : 5.6;
          ctx.sprite("ll.fx.dot", x + Math.cos(a + Math.PI) * o, y + Math.sin(a + Math.PI) * o, { sx: 0.62, sy: 0.62, tint: color, additive: true, emissive: true });
          ctx.sprite("ll.fx.glow", x + Math.cos(a + Math.PI) * o, y + Math.sin(a + Math.PI) * o, { sx: 0.36, sy: 0.36, tint: color, alpha: 0.7, additive: true, emissive: true });
        }
      }
  }

  // --- Light ----------------------------------------------------------------------------------

  /** `strobe` is the colour patrol lights throw on walls right now, by position. */
  drawLight(ctx: DrawContext, strobe: (x: number, y: number) => [number, number]) {
    const L = this.lens,
      amb = this.mood.ambient;
    const one = (t: Tier) => {
      const roof = mul(amb, 1.12 + t.z1 * 0.0022);
      this.sides(t, (ax, ay, bx, by, shade, south) => {
        this.panel(ctx, ax, ay, bx, by, t.z0, t.z1, mul(amb, shade * 1.55));
        if (t.z0 === 0) {
          const [sc, sa] = strobe((ax + bx) / 2, (ay + by) / 2);
          this.climb(ctx, ax, ay, bx, by, 0, Math.min(t.z1, 40), south ? 0xffa060 : 0xc88aff, 0.55);
          if (sa > 0) this.climb(ctx, ax, ay, bx, by, 0, t.z1, sc, sa);
        }
        this.wall(ctx, `ll.wall.${t.wall}.lit`, ax, ay, bx, by, t.z0, t.z1, { alpha: 1.5, additive: true });
      });
      const k = L.k(t.z1),
        x = L.px(t.x, t.z1),
        y = L.py(t.y, t.z1);
      ctx.rect(x, y, t.w * k, t.h * k, roof);
      const step = this.roofLights(t);
      for (const g of step) {
        const gx = L.px(t.x + (t.flip ? t.w - g.x - g.w / 2 : g.x + g.w / 2), t.z1),
          gy = L.py(t.y + g.y + g.h / 2, t.z1);
        if (g.kind === "neon") ctx.light(gx, gy, Math.max(g.w, g.h) * 0.95, { color: g.color, intensity: 0.8, falloff: 1.6 });
        ctx.sprite("ll.fx.softbox", gx, gy, { sx: ((g.w + 10) / 32) * k, sy: ((g.h + 10) / 32) * k, tint: g.color, alpha: g.kind === "panel" ? 0.62 : g.kind === "blink" ? 0.95 * this.mood.wave(0.45, t.x + g.x) : 0.95, additive: true });
      }
      if (t.z1 > 55) {
        const mx = L.px(t.x + t.w * (t.flip ? 0.16 : 0.84), t.z1 + 46),
          my = L.py(t.y + t.h * 0.14, t.z1 + 46);
        ctx.sprite("ll.fx.glow", mx, my, { sx: 0.55, sy: 0.55, tint: 0xff3048, alpha: this.mood.wave(0.4, t.seed * 9), additive: true });
      }
    };
    for (const s of this.signs) if (L.near(s.x, s.y, 120) && L.y < s.y) this.sign(ctx, s, true);
    for (const t of this.farFirst(this.podiums)) one(t);
    this.deck(ctx, mul(amb, 1.6));
    this.trainCars(ctx, true);
    for (const s of this.screens) this.screen(ctx, s, true);
    for (const t of this.farFirst(this.towers)) one(t);
    for (const s of this.signs) if (L.near(s.x, s.y, 120) && L.y >= s.y) this.sign(ctx, s, true);
  }
}

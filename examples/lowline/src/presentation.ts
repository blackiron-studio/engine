// Lowline's presentation at street level: colours and text, the city's mood, the ground with its
// markings and wet reflections, the harbour and the objective beacon. Buildings are in
// skyline.ts, cars in vehicles.ts, people, weather and effects in life.ts. Nothing here touches
// game logic.
import { Node2D, type DrawContext } from "@blackiron-studio/engine/scene";
import { Rng } from "@blackiron-studio/engine/core";
import { SIZE, XS, YS, buildings } from "./city.ts";
import { ASPHALT_TILES, PAVING_TILES } from "./looks.ts";

export const C = {
  ink: 0x0d1724,
  ink2: 0x16243a,
  paper: 0xf6ecd8,
  muted: 0x93a4b4,
  mint: 0x7ce8cf,
  gold: 0xf3b863,
  coral: 0xff6f6a,
  pink: 0xff4fa0,
  cyan: 0x45e3f0,
};
/**
 * The smallest size HUD text is drawn at, in UI units. 0 on a desktop; on phones and tablets
 * the HUD raises it so nothing reads under 11 points. World text (street signs) is never
 * drawn inside `withTextFloor`, so it keeps its painted size.
 */
let textFloor = 0;
/** Run `draw` with HUD text no smaller than `floor` units, then restore the old floor. */
export function withTextFloor(floor: number, draw: () => void) {
  const old = textFloor;
  textFloor = floor;
  try {
    draw();
  } finally {
    textFloor = old;
  }
}
/** The size `size` is drawn at under the current floor. */
export const textSize = (size: number) => Math.max(size, textFloor);

export function text(
  ctx: DrawContext,
  s: string,
  x: number,
  y: number,
  size = 14,
  color = C.paper,
  align: "left" | "center" | "right" = "left",
  weight = 600,
  alpha = 1,
) {
  ctx.text(s, x, y, { font: { family: "Arial", size: textSize(size), weight }, color, align, alpha });
}

const LAND = { x0: 140, y0: 140, x1: 2328, y1: 2008 };
const ROAD = 56; // half width
const hash = (a: number, b: number) => {
  const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
  return s - Math.floor(s);
};

/** Street lamps on the sidewalks, each arm reaching over its road. */
export const LAMPS: { x: number; y: number; rot: number; hx: number; hy: number }[] = [];
{
  const add = (x: number, y: number, rot: number) => LAMPS.push({ x, y, rot, hx: x - Math.cos(rot) * 27, hy: y - Math.sin(rot) * 27 });
  for (let i = 0; i < 18; i++) add(XS[i % 5] + 62, YS[Math.floor(i / 5)] + 110, 0);
  for (let i = 0; i < XS.length; i++)
    for (let j = 0; j < YS.length - 1; j++) if ((i + j) % 2 === 0) add(XS[i] - 62, YS[j] + 330, Math.PI);
  for (let j = 0; j < YS.length; j++)
    for (let i = 0; i < XS.length - 1; i++) {
      add(XS[i] + 300, YS[j] - 62, -Math.PI / 2);
      if ((i + j) % 2) add(XS[i] + 180, YS[j] + 62, Math.PI / 2);
    }
}

/** a and b blended by t, and a colour scaled by k; 0xRRGGBB. */
export function mix(a: number, b: number, t: number) {
  const f = (s: number) => Math.round(((a >> s) & 255) + (((b >> s) & 255) - ((a >> s) & 255)) * t);
  return (f(16) << 16) | (f(8) << 8) | f(0);
}
export function mul(a: number, k: number) {
  const f = (s: number) => Math.min(255, Math.round(((a >> s) & 255) * k));
  return (f(16) << 16) | (f(8) << 8) | f(0);
}
export function line(ctx: DrawContext, x0: number, y0: number, x1: number, y1: number, w: number, tint: number, alpha = 1, additive = false) {
  const len = Math.hypot(x1 - x0, y1 - y0);
  if (len > 0.3) ctx.sprite("__white", (x0 + x1) / 2, (y0 + y1) / 2, { sx: len / 4, sy: w / 4, rot: Math.atan2(y1 - y0, x1 - x0), tint, alpha, additive });
}

/**
 * The night's three moods: calm drizzle, a hard red-blue pursuit, and the storm of the final
 * run. Everything that sets a tone (rain, ambient light, grade, wind) reads it from here.
 */
export class Mood {
  chase = 0;
  storm = 0;
  rain = 0.3;
  /** Lightning, 1 at the strike. */
  flash = 0;
  t = 0;
  /** The simulation's clock, for the traffic lights. */
  clock = 0;
  /**
   * Reduced motion: nothing in the city may flash. Whatever strobes, flickers or strikes asks
   * `wave` for its brightness, and here `wave` always answers "steadily on".
   */
  calm = false;
  /** Turn of the patrol beacons; every patrol keeps the same time, so strobes never add up. */
  beacon = Math.PI / 2;
  private next = 4;
  private pair = false;
  thunder = false;
  /** Brightness from 0 to 1 of something that pulses `hz` times a second. */
  wave(hz: number, phase = 0) {
    return this.calm ? 1 : 0.5 + 0.5 * Math.sin(this.t * hz * Math.PI * 2 + phase);
  }
  get wet() {
    return 0.55 + this.rain * 0.45;
  }
  get ambient() {
    const base = mix(mix(0x5f6a9c, 0x50527f, this.chase), 0x5f78b4, this.storm);
    return mix(base, 0xd4e2ff, this.flash * 0.5);
  }
  update(dt: number, heat: boolean, final: boolean) {
    this.t += dt;
    const go = (v: number, to: number, s: number) => v + (to - v) * (1 - Math.exp(-dt / s));
    this.chase = go(this.chase, heat ? 1 : 0, heat ? 0.6 : 1.6);
    this.storm = go(this.storm, final ? 1 : 0, 2.2);
    this.rain = go(this.rain, final ? 1 : heat ? 0.7 : 0.22 + 0.1 * Math.sin(this.t * 0.1), 2.5);
    // Red to the left and blue to the right when calm; otherwise a turn every 1.2 seconds.
    this.beacon = this.calm ? Math.PI / 2 : this.beacon + dt * 5.2;
    this.flash = this.calm ? 0 : Math.max(0, this.flash - dt * (this.flash > 0.6 ? 6 : 2.2));
    this.thunder = false;
    this.next -= dt * (this.storm > 0.5 ? 1 : this.chase > 0.5 ? 0.35 : 0);
    if (this.next <= 0) {
      // Some strikes come in pairs, never more, then a long gap.
      this.pair = !this.pair && this.t % 1 < 0.6;
      this.next = this.pair ? 0.2 : 4.5 + ((this.t * 7) % 5);
      this.flash = this.calm ? 0 : 1;
      this.thunder = this.next > 1;
    }
  }
}

// --- Ground ---------------------------------------------------------------------------

interface Decal {
  s: string;
  x: number;
  y: number;
  rot: number;
  sx?: number;
  sy?: number;
  alpha?: number;
  tint?: number;
}

/** Water, sidewalks, roads, kerbs, markings and decals, drawn as culled tiles every frame. */
export class Ground extends Node2D {
  t = 0;
  readonly decals: Decal[] = [];
  readonly kerbs: Decal[] = [];
  readonly marks: Decal[] = [];
  readonly boards: { x0: number; y0: number; x1: number; y1: number }[] = [
    { x0: 2262, y0: LAND.y0, x1: LAND.x1, y1: LAND.y1 },
    { x0: LAND.x0, y0: 1950, x1: 2262, y1: LAND.y1 },
  ];
  readonly puddles: Decal[] = [];
  /** The route to the objective, as points along the streets; chevrons run along it. */
  route: { x: number; y: number }[] = [];
  /** Neon over each south door: [x, y, width, colour, brightness now]. */
  signs: () => Iterable<[number, number, number, number, number]> = () => [];
  constructor(readonly mood: Mood) {
    super();
    const rng = new Rng(907);
    const segs = (list: number[], lo: number, hi: number) => {
      const out: [number, number][] = [];
      let a = lo;
      for (const v of list) {
        out.push([a, v - ROAD]);
        a = v + ROAD;
      }
      out.push([a, hi]);
      return out;
    };
    // Kerbs along every road edge; local +y of a kerb points at the road.
    const kerbRun = (x0: number, y0: number, x1: number, y1: number, nx: number, ny: number) => {
      const len = Math.hypot(x1 - x0, y1 - y0);
      let dx = ny,
        dy = -nx;
      // Start so the run moves along (dx, dy) and covers the segment.
      let sx = (x1 - x0) * dx + (y1 - y0) * dy > 0 ? x0 : x1,
        sy = (x1 - x0) * dx + (y1 - y0) * dy > 0 ? y0 : y1;
      sx -= nx * 5;
      sy -= ny * 5;
      const rot = Math.atan2(dy, dx);
      for (let d = 0; d < len; d += 64) {
        const k = Math.min(64, len - d) / 64;
        this.kerbs.push({ s: "ll.kerb", x: sx + dx * d, y: sy + dy * d, rot, sx: k });
      }
    };
    for (const X of XS)
      for (const [a, b] of segs(YS, LAND.y0, LAND.y1)) {
        kerbRun(X - ROAD, a, X - ROAD, b, 1, 0);
        kerbRun(X + ROAD, a, X + ROAD, b, -1, 0);
      }
    for (const Y of YS)
      for (const [a, b] of segs(XS, LAND.x0, LAND.x1)) {
        kerbRun(a, Y - ROAD, b, Y - ROAD, 0, 1);
        kerbRun(a, Y + ROAD, b, Y + ROAD, 0, -1);
      }
    // Markings: centre lines, edge lines, crosswalks, stop lines, arrows.
    const roadMarks = (horizontal: boolean, c: number, a: number, b: number, atStart: boolean, atEnd: boolean) => {
      const P = (along: number, across: number) => (horizontal ? { x: along, y: c + across } : { x: c + across, y: along });
      const rot = horizontal ? 0 : Math.PI / 2;
      const s = a + (atStart ? 34 : 0),
        e = b - (atEnd ? 34 : 0);
      for (let d = s; d < e; d += 64) {
        const k = Math.min(64, e - d) / 64;
        const p0 = P(d, 0),
          p1 = P(d, -47),
          p2 = P(d, 47);
        this.marks.push({ s: "ll.mark.center", ...p0, rot, sx: k });
        this.marks.push({ s: "ll.mark.edge", ...p1, rot, sx: k });
        this.marks.push({ s: "ll.mark.edge", ...p2, rot, sx: k });
      }
      if (atStart) {
        this.marks.push({ s: "ll.mark.zebra", ...P(a + 14, 0), rot: rot + Math.PI / 2 });
        this.marks.push({ s: "ll.mark.stop", ...P(a + 32, -25), rot: rot + Math.PI / 2 });
        this.marks.push({ s: "ll.mark.arrow", ...P(a + 62, -24), rot: rot - Math.PI / 2 });
      }
      if (atEnd) {
        this.marks.push({ s: "ll.mark.zebra", ...P(b - 14, 0), rot: rot + Math.PI / 2 });
        this.marks.push({ s: "ll.mark.stop", ...P(b - 32, 25), rot: rot + Math.PI / 2 });
        this.marks.push({ s: "ll.mark.arrow", ...P(b - 62, 24), rot: rot + Math.PI / 2 });
      }
      // Wear and utilities.
      const len = b - a;
      for (let i = 0; i < Math.round(len / 130); i++) {
        const along = a + rng.range(20, len - 20),
          across = rng.range(-44, 44);
        const pick = rng.int(0, 9);
        if (pick < 3) this.decals.push({ s: `ll.decal.crack.${rng.int(0, 3)}`, ...P(along, across), rot: rng.range(0, 6.28), alpha: 0.8 });
        else if (pick < 5) this.decals.push({ s: `ll.decal.patch.${rng.int(0, 2)}`, ...P(along, across * 0.6), rot: rot + rng.range(-0.05, 0.05), alpha: 0.35 });
        else if (pick < 8) this.decals.push({ s: `ll.decal.oil.${rng.int(0, 2)}`, ...P(along, rng.pick([-24, 24]) + rng.range(-4, 4)), rot, alpha: 0.9 });
      }
      if (len > 200) this.decals.push({ s: "ll.decal.manhole", ...P(a + len * rng.range(0.3, 0.7), rng.pick([-24, 24])), rot: 0 });
      for (let d = a + 50; d < b - 30; d += 150) {
        this.decals.push({ s: "ll.decal.grate", ...P(d, -51.5), rot });
        this.decals.push({ s: "ll.decal.grate", ...P(d + 75, 51.5), rot });
      }
    };
    const xs = segs(XS, LAND.x0, LAND.x1),
      ys = segs(YS, LAND.y0, LAND.y1);
    for (const X of XS) ys.forEach(([a, b], i) => roadMarks(false, X, a, b, i > 0, i < ys.length - 1));
    for (const Y of YS) xs.forEach(([a, b], i) => roadMarks(true, Y, a, b, i > 0, i < xs.length - 1));
    for (let i = 0; i < 74; i++) {
      // Water gathers in the gutters and in worn wheel tracks.
      const along = rng.chance(0.55),
        side = rng.pick([-43, 43, 43, -43, 24, -24]);
      this.puddles.push({ s: `ll.puddle.${i % 3}`, x: along ? rng.range(200, 2280) : rng.pick(XS) + side, y: along ? rng.pick(YS) + side : rng.range(200, 1950), rot: along ? 0 : Math.PI / 2, sx: rng.range(0.6, 1.25), sy: Math.abs(side) > 30 ? 0.5 : 0.75 });
    }
    for (const X of XS) for (const Y of YS) this.decals.push({ s: "ll.decal.manhole", x: X + rng.range(-20, 20), y: Y + rng.range(-20, 20), rot: 0 });
  }
  override update(dt: number) {
    this.t += dt;
  }
  private view() {
    const r = this.scene!.camera.visibleRect();
    return { x0: r.x - 140, y0: r.y - 140, x1: r.x + r.w + 140, y1: r.y + r.h + 140 };
  }
  /** Paint on the south promenade: a compass, a ball court, parking bays and a wave mosaic. */
  private promenade(ctx: DrawContext, inside: (x: number, y: number) => boolean) {
    const y0 = 1764,
      y1 = 1944,
      white = 0xe6e2d4;
    if (!inside(XS[1], y0) && !inside(XS[2], y0) && !inside(XS[3], y0) && !inside(XS[4], y0) && !inside(XS[0], y0)) return;
    const wave = (x0: number, w: number, tint: number) => {
      for (let r = 0; r < 5; r++) for (let x = 0; x < w; x += 12) line(ctx, x0 + x, 1786 + r * 32 + Math.sin(x * 0.05 + r) * 9, x0 + x + 12, 1786 + r * 32 + Math.sin((x + 12) * 0.05 + r) * 9, 7, r % 2 ? tint : 0x2b3a52, 0.55);
    };
    wave(XS[0] + 66, 348, 0x4fa7a0);
    // The court.
    const cx = XS[1] + 240,
      cy = 1854;
    ctx.rect(cx - 150, cy - 82, 300, 164, 0x9a4f3a, 0.6);
    ctx.rect(cx - 150, cy - 34, 62, 68, 0x35608a, 0.75);
    ctx.rect(cx + 88, cy - 34, 62, 68, 0x35608a, 0.75);
    ctx.frame(cx - 150, cy - 82, 300, 164, white, 0.6, 2.4);
    ctx.rect(cx - 1.2, cy - 82, 2.4, 164, white, 0.6);
    ctx.sprite("__ring", cx, cy, { sx: 1.7, sy: 1.7, tint: white, alpha: 0.6 });
    for (const s of [-1, 1]) ctx.sprite("__ring", cx + s * 88, cy, { sx: 1.9, sy: 1.9, tint: white, alpha: 0.5 });
    // Parking bays.
    for (let i = 0; i <= 9; i++) for (const [a, b] of [[y0, y0 + 66], [y1 - 66, y1]]) line(ctx, XS[2] + 78 + i * 36, a, XS[2] + 78 + i * 36, b, 2, white, 0.55);
    text(ctx, "P", XS[2] + 240, cy - 20, 38, 0x6fb6ff, "center", 900, 0.6);
    // The compass by the pier.
    const px = XS[3] + 240;
    ctx.sprite("__disc", px, cy, { sx: 5, sy: 5, tint: 0x22344e, alpha: 0.85 });
    ctx.sprite("__ring", px, cy, { sx: 5, sy: 5, tint: C.gold, alpha: 0.6 });
    for (let i = 0; i < 16; i++) {
      const a = (i * Math.PI) / 8,
        r = i % 4 === 0 ? 74 : i % 2 ? 34 : 54;
      line(ctx, px, cy, px + Math.cos(a) * r, cy + Math.sin(a) * r, i % 4 === 0 ? 7 : 4, i % 2 ? 0x7f94ad : C.gold, 0.7);
    }
    text(ctx, "N", px, cy - 100, 18, C.gold, "center", 900, 0.8);
  }
  /** Amber chevrons running along the next stretch of the route. */
  private chevrons(ctx: DrawContext, inside: (x: number, y: number) => boolean) {
    let left = 460,
      phase = this.mood.calm ? 46 : 46 - ((this.t * 70) % 46),
      done = 0;
    for (let i = 0; i + 1 < this.route.length && left > 0; i++) {
      const a = this.route[i],
        b = this.route[i + 1],
        len = Math.hypot(b.x - a.x, b.y - a.y);
      if (len < 1) continue;
      const rot = Math.atan2(b.y - a.y, b.x - a.x);
      let d = phase;
      for (; d < len && d < left; d += 46) {
        const x = a.x + ((b.x - a.x) * d) / len,
          y = a.y + ((b.y - a.y) * d) / len,
          far = done + d;
        if (far > 54 && inside(x, y)) ctx.sprite("ll.fx.route", x, y, { rot, tint: C.gold, alpha: 0.62 * Math.min(1, (far - 54) / 40) * (1 - far / 520), emissive: true });
      }
      phase = d - len;
      done += len;
      left -= len;
    }
  }
  override render(ctx: DrawContext) {
    const v = this.view();
    const inside = (x: number, y: number) => x > v.x0 && x < v.x1 && y > v.y0 && y < v.y1;
    // Water with two drifting layers of glints.
    const T = 128;
    for (let y = Math.floor(Math.max(0, v.y0) / T) * T; y < Math.min(SIZE.h + T, v.y1); y += T)
      for (let x = Math.floor(Math.max(0, v.x0) / T) * T; x < Math.min(SIZE.w + T, v.x1); x += T) {
        if (x >= LAND.x0 && x + T <= LAND.x1 && y >= LAND.y0 && y + T <= LAND.y1) continue;
        ctx.sprite(`ll.water.base.${(x / T + y / T) % 2}`, x + 64, y + 64);
      }
    const g = (this.t * 7) % T,
      g2 = (this.t * 4.3) % T;
    for (let y = Math.floor(Math.max(-T, v.y0 - T) / T) * T; y < Math.min(SIZE.h + T, v.y1); y += T)
      for (let x = Math.floor(Math.max(-T, v.x0 - T) / T) * T; x < Math.min(SIZE.w + T, v.x1); x += T) {
        if (x >= LAND.x0 && x + T <= LAND.x1 && y >= LAND.y0 && y + T <= LAND.y1) continue;
        ctx.sprite("ll.water.glint.0", x + 64 + g, y + 64 + g * 0.3, { additive: true, alpha: 0.2 });
        ctx.sprite("ll.water.glint.1", x + 64 - g2 * 0.4, y + 64 + g2, { additive: true, alpha: 0.14 });
      }
    // Sidewalk paving across all land.
    const P = 64;
    for (let y = LAND.y0; y < LAND.y1; y += P)
      for (let x = LAND.x0; x < LAND.x1; x += P) {
        if (!inside(x, y)) continue;
        const sx = Math.min(P, LAND.x1 - x) / P,
          sy = Math.min(P, LAND.y1 - y) / P;
        ctx.sprite(PAVING_TILES[Math.floor(hash(x, y) * 4)], x, y, { sx, sy, ox: 0, oy: 0 });
      }
    // Waterfront boardwalks.
    for (const b of this.boards)
      for (let y = b.y0; y < b.y1; y += P)
        for (let x = b.x0; x < b.x1; x += P) {
          if (!inside(x, y)) continue;
          ctx.sprite(`ll.ground.boards.${Math.floor(hash(y, x) * 2)}`, x, y, { sx: Math.min(P, b.x1 - x) / P, sy: Math.min(P, b.y1 - y) / P, ox: 0, oy: 0 });
        }
    // Alleys between buildings: darker, older asphalt.
    for (const b of buildings)
      if (b.w === 90 && inside(b.x, b.y)) {
        for (let y = b.y; y < b.y + b.h; y += 112)
          ctx.sprite(ASPHALT_TILES[2], b.x - 24, y, { sx: 24 / 128, sy: Math.min(112, b.y + b.h - y) / 128, ox: 0, oy: 0, tint: 0xa8a8b0 });
      }
    this.promenade(ctx, inside);
    // Roads.
    const A = 112;
    for (const X of XS)
      for (let y = LAND.y0; y < LAND.y1; y += A)
        if (inside(X, y)) ctx.sprite(ASPHALT_TILES[(X + y) % 4], X - ROAD, y, { sx: A / 128, sy: Math.min(A, LAND.y1 - y) / 128, ox: 0, oy: 0 });
    for (const Y of YS)
      for (let x = LAND.x0; x < LAND.x1; x += A)
        if (inside(x, Y)) ctx.sprite(ASPHALT_TILES[(x + Y * 3) % 4], x, Y - ROAD, { sx: Math.min(A, LAND.x1 - x) / 128, sy: A / 128, ox: 0, oy: 0 });
    for (const d of this.decals) if (inside(d.x, d.y)) ctx.sprite(d.s, d.x, d.y, { rot: d.rot, alpha: d.alpha });
    const wet = this.mood.wet,
      add = { additive: true, emissive: true };
    for (const d of this.puddles) if (inside(d.x, d.y)) ctx.sprite(d.s, d.x, d.y, { rot: d.rot, sx: d.sx, sy: d.sy, alpha: 0.35 + wet * 0.45, tint: mix(0xffffff, 0xcfe0ff, this.mood.flash) });
    // Neon and lamps smeared over the wet asphalt; kept off the junctions so the lines stay clear.
    for (const [j, y] of YS.entries())
      for (let i = 0; i < 16; i++) {
        const x = 211 + 132 * i;
        if (!inside(x, y)) continue;
        ctx.sprite("ll.wet." + (i % 3), x, y + 5 * Math.sin(i), { ...add, tint: [C.cyan, 0x5388ff, C.pink, 0xab65ff, C.gold][(i + j * 3) % 5], alpha: wet * (0.17 + 0.04 * Math.sin(this.t * 1.6 + i)) });
      }
    for (const [x, y, w, tint, on] of this.signs()) {
      if (!inside(x, y)) continue;
      // Each sign's own reflection, stretched toward the viewer and rippling.
      for (let i = 0; i < 4; i++) ctx.sprite("ll.wet." + (i % 3), x + Math.sin(this.t * 2.2 + i * 2 + x) * 3, y + 78 + i * 20, { ...add, tint, sx: (w / 136) * (1 - i * 0.12), sy: 0.42, alpha: on * wet * (0.5 - i * 0.09) });
    }
    for (const l of LAMPS) if (inside(l.x, l.y)) ctx.sprite("ll.wet.2", l.hx, l.hy + 20, { ...add, sx: 0.44, sy: 0.69, alpha: 0.42 * wet, tint: 0xffba70 });
    for (const d of this.marks) if (inside(d.x, d.y)) ctx.sprite(d.s, d.x, d.y, { rot: d.rot, sx: d.sx });
    for (const d of this.kerbs) if (inside(d.x, d.y)) ctx.sprite(d.s, d.x, d.y, { rot: d.rot, sx: d.sx });
    this.chevrons(ctx, inside);
    // The sea wall around the island, foam lapping at its foot.
    const wall = (x0: number, y0: number, x1: number, y1: number) => {
      const len = Math.hypot(x1 - x0, y1 - y0),
        dx = (x1 - x0) / len,
        dy = (y1 - y0) / len,
        rot = Math.atan2(dy, dx);
      for (let d = 0; d < len; d += 64) {
        const x = x0 + dx * d,
          y = y0 + dy * d;
        if (inside(x, y)) ctx.sprite("ll.seawall", x, y, { rot, sx: Math.min(64, len - d) / 64 });
      }
    };
    wall(LAND.x0, LAND.y0, LAND.x1, LAND.y0);
    wall(LAND.x1, LAND.y0, LAND.x1, LAND.y1);
    wall(LAND.x1, LAND.y1, LAND.x0, LAND.y1);
    wall(LAND.x0, LAND.y1, LAND.x0, LAND.y0);
    // Street names stencilled on the asphalt.
    for (const [s, x, y] of [
      ["PALM BOULEVARD", 980, 1250],
      ["NORTH QUAY", 1930, 284],
      ["THE LOWLINE", 498, 1730],
    ] as const)
      if (inside(x, y)) text(ctx, s, x, y - 7, 13, 0xe6e2d4, "center", 800, 0.2);
  }
}

// --- The harbour ---------------------------------------------------------------------------

/** Piers, moored boats and buoys on the harbour; drawn over the water, under everything else. */
export class Harbour extends Node2D {
  t = 0;
  override update(dt: number) {
    this.t += dt;
  }
  override render(ctx: DrawContext) {
    for (let i = 0; i < 3; i++) ctx.sprite("ll.pier", 2315, 1520 + i * 100);
    const boats: [number, number, number, number][] = [
      [2440, 1490, 0, 0],
      [2470, 1596, 1, 0.04],
      [2420, 1700, 0, -0.03],
      [2440, 1810, 1, 0.02],
      [2440, 700, 0, 1.4],
    ];
    for (const [x, y, k, r] of boats) {
      const bob = Math.sin(this.t * 1.3 + x * 0.1 + y) * 0.04;
      ctx.sprite(`ll.boat.${k}`, x + 4, y + 4, { rot: r + bob, tint: 0x000000, alpha: 0.35 });
      ctx.sprite(`ll.boat.${k}`, x, y, { rot: r + bob });
    }
    for (const [x, y] of [
      [2420, 400],
      [2460, 1100],
      [2400, 2080],
      [1200, 2090],
      [500, 2080],
      [60, 900],
    ])
      ctx.sprite("ll.buoy", x, y + Math.sin(this.t * 2 + x) * 1.2);
    // A harbour launch crosses the south channel, trailing two lines of foam.
    const boatX = ((this.t * 68) % (SIZE.w + 360)) - 80;
    for (let i = 1; i <= 16; i++)
      for (const side of [-1, 1]) {
        ctx.sprite("ll.splash", boatX - 20 - i * 6, 2110 + side * (12 + i * 1.4) + Math.sin(i + this.t * 4) * 2, {
          sx: 1.6,
          sy: 0.55,
          alpha: 0.7 * (1 - i / 17),
          emissive: true,
        });
      }
    ctx.sprite("ll.boat.1", boatX, 2110);
    ctx.sprite("ll.kiosk", 2262, 1474);
  }
}
export class HarbourGlow extends Node2D {
  constructor(readonly mood: Mood) {
    super();
  }
  override render(ctx: DrawContext) {
    for (const [x, y] of [[2420, 400], [2460, 1100], [2400, 2080], [1200, 2090], [500, 2080], [60, 900]])
      ctx.light(x, y, 40, { color: 0xff5040, intensity: 1.2 * this.mood.wave(0.35, x) });
  }
}

/** The objective beacon: a pulsing ring on the ground and a bobbing chevron. */
export class Beacon extends Node2D {
  constructor(readonly mood: Mood) {
    super();
  }
  t = 0;
  override update(dt: number) {
    this.t += dt;
  }
  override render(ctx: DrawContext) {
    const k = this.mood.calm ? 0.3 : (this.t * 0.8) % 1;
    ctx.sprite("ll.fx.ring", 0, 0, { sx: 1.45, sy: 1.45, tint: C.gold, alpha: 0.5, emissive: true, additive: true });
    ctx.sprite("ll.fx.ring", 0, 0, { sx: 1.45 + k * 0.9, sy: 1.45 + k * 0.9, tint: C.gold, alpha: (1 - k) * 0.4, emissive: true, additive: true });
    ctx.sprite("ll.fx.chevron", 0, -52 + Math.sin(this.t * 4) * 4, { emissive: true });
  }
}

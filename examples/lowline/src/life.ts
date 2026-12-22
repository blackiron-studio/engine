// What moves in the city besides cars: pedestrians who dodge, stare and lose umbrellas, the
// patrol helicopter and its searchlight, rain, tyre marks, and one small particle system for
// smoke, steam, spray, sparks and glass. All of it is looks; the simulation never reads it.
import { Node2D, LightLayer, type DrawContext } from "@blackiron-studio/engine/scene";
import { Rng } from "@blackiron-studio/engine/core";
import { XS, YS, SIZE } from "./city.ts";
import { HEADS, LIGHT } from "./looks.ts";
import { C, LAMPS, mix, text, type Mood } from "./presentation.ts";
import { fromLamps, type CarNode } from "./vehicles.ts";
import { neon, RAIL, type Skyline } from "./skyline.ts";

// --- Particles and tyre marks ---------------------------------------------------------------------

interface Bit {
  s: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  t: number;
  life: number;
  size: number;
  grow: number;
  rot: number;
  vr: number;
  tint: number;
  alpha: number;
  add: boolean;
  /** Draw along its flight, this long per unit of speed. */
  streak: number;
  drag: number;
}
export class Fx extends Node2D {
  readonly bits: Bit[] = [];
  private readonly rng = new Rng(77);
  emit(s: string, x: number, y: number, o: Partial<Bit> = {}) {
    if (this.bits.length > 420) this.bits.shift();
    this.bits.push({ s, x, y, vx: 0, vy: 0, t: 0, life: 1, size: 1, grow: 0, rot: 0, vr: 0, tint: 0xffffff, alpha: 1, add: false, streak: 0, drag: 0, ...o });
  }
  smoke(x: number, y: number, tint: number, size: number, life: number, vx = 0, vy = 0, alpha = 0.4) {
    const r = this.rng;
    this.emit(`ll.fx.smoke.${r.int(0, 1)}`, x + r.range(-2, 2), y + r.range(-2, 2), { vx: vx + r.range(-9, 9), vy: vy + r.range(-9, 9), life: life * r.range(0.8, 1.2), size, grow: size * 1.7, rot: r.range(0, 6), vr: r.range(-0.8, 0.8), tint, alpha, drag: 1.2 });
  }
  sparks(x: number, y: number, dx: number, dy: number, n: number) {
    const r = this.rng;
    for (let i = 0; i < n; i++) {
      const a = Math.atan2(dy, dx) + r.range(-1.3, 1.3),
        v = r.range(90, 420);
      this.emit("ll.fx.spark", x, y, { vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: r.range(0.18, 0.6), size: 0.8, tint: r.pick([0xffd27a, 0xff9a3c, 0xfff2cc]), add: true, streak: 0.006, drag: 3.2 });
    }
  }
  crash(x: number, y: number, dx: number, dy: number, force: number, calm: boolean) {
    const r = this.rng,
      n = Math.min(34, 8 + force / 9);
    this.sparks(x, y, -dx, -dy, n);
    this.sparks(x, y, -dy, dx, n / 2);
    for (let i = 0; i < n * 0.8; i++) {
      const a = r.range(0, 6.28),
        v = r.range(30, 170);
      this.emit("ll.fx.shard", x, y, { vx: Math.cos(a) * v - dx * 40, vy: Math.sin(a) * v - dy * 40, life: r.range(1.2, 4), size: r.range(0.5, 1.1), rot: a, vr: r.range(-9, 9), tint: r.pick([0xdff4ff, 0xffffff, 0xff8a7a]), drag: 4.5 });
    }
    for (let i = 0; i < 6; i++) this.smoke(x, y, 0xb9c2cf, 0.5, 0.9, -dx * 30, -dy * 30, 0.4);
    if (!calm) this.emit("ll.fx.glow", x, y, { life: 0.22, size: 1.2, grow: 4, tint: 0xffe0a0, add: true });
  }
  override update(dt: number) {
    for (let i = this.bits.length - 1; i >= 0; i--) {
      const b = this.bits[i];
      b.t += dt;
      if (b.t >= b.life) {
        this.bits[i] = this.bits[this.bits.length - 1];
        this.bits.pop();
        continue;
      }
      const k = Math.exp(-b.drag * dt);
      b.vx *= k;
      b.vy *= k;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.size += b.grow * dt;
      b.rot += b.vr * dt * k;
    }
  }
  override render(ctx: DrawContext) {
    for (const b of this.bits) {
      const u = b.t / b.life,
        alpha = b.alpha * (u < 0.12 && !b.add ? u / 0.12 : 1 - (u - 0.12) / 0.88);
      if (b.streak) ctx.sprite(b.s, b.x, b.y, { rot: Math.atan2(b.vy, b.vx), sx: 0.4 + Math.hypot(b.vx, b.vy) * b.streak, sy: b.size, tint: b.tint, alpha, additive: true, emissive: true });
      else ctx.sprite(b.s, b.x, b.y, { rot: b.rot, sx: b.size, sy: b.size, tint: b.tint, alpha, additive: b.add, emissive: b.add });
    }
  }
}
interface Mark {
  x: number;
  y: number;
  rot: number;
  len: number;
  t: number;
  k: number;
}
export class TyreMarks extends Node2D {
  readonly marks: Mark[] = [];
  private readonly last = new Map<object, [number, number, number, number]>();
  /** Rubber from both rear wheels, from where they were last frame to here. */
  lay(n: CarNode, k: number) {
    const c = Math.cos(n.rotation),
      s = Math.sin(n.rotation),
      bx = n.x + c * n.body.axles[0],
      by = n.y + s * n.body.axles[0],
      w = n.body.W - 1.5,
      now: [number, number, number, number] = [bx - s * w, by + c * w, bx + s * w, by - c * w],
      was = this.last.get(n);
    if (was && Math.hypot(now[0] - was[0], now[1] - was[1]) < 6) return;
    this.last.set(n, now);
    if (!was || Math.hypot(now[0] - was[0], now[1] - was[1]) > 40) return;
    for (const i of [0, 2]) {
      const dx = now[i] - was[i],
        dy = now[i + 1] - was[i + 1];
      this.marks.push({ x: was[i] + dx / 2, y: was[i + 1] + dy / 2, rot: Math.atan2(dy, dx), len: Math.hypot(dx, dy) + 1.5, t: 0, k });
    }
    while (this.marks.length > 520) this.marks.shift();
  }
  lift(n: CarNode) {
    this.last.delete(n);
  }
  override update(dt: number) {
    for (const m of this.marks) m.t += dt;
    while (this.marks.length && this.marks[0].t > 14) this.marks.shift();
  }
  override render(ctx: DrawContext) {
    for (const m of this.marks) ctx.sprite("ll.fx.skid", m.x, m.y, { rot: m.rot, sx: m.len / 20, sy: 1.15, alpha: 0.85 * m.k * Math.min(1, (14 - m.t) / 5) });
  }
}

// --- People -----------------------------------------------------------------------------------------

/** A person seen from above: feet and arms swing with the distance walked. */
export class PersonNode extends Node2D {
  phase = 0;
  private px = NaN;
  private py = NaN;
  constructor(
    public color: number,
    public head: number,
    readonly player = false,
    public coat = 0,
  ) {
    super();
    this.scale = 1.25;
  }
  override update() {
    this.phase += Number.isNaN(this.px) ? 0 : Math.hypot(this.x - this.px, this.y - this.py) * 0.32;
    this.px = this.x;
    this.py = this.y;
  }
  override render(ctx: DrawContext) {
    drawPerson(ctx, 0, 0, this.rotation, this.x, this.y, this, 1);
  }
}
function drawPerson(ctx: DrawContext, x: number, y: number, spin: number, wx: number, wy: number, p: { phase: number; color: number; head: number; coat: number; player?: boolean }, k: number, rot = 0) {
  const c = Math.cos(rot),
    s = Math.sin(rot),
    at = (lx: number, ly: number): [number, number] => [x + (lx * c - ly * s) * k, y + (lx * s + ly * c) * k],
    put = (n: string, lx: number, ly: number, tint = 0xffffff) => {
      const [X, Y] = at(lx, ly);
      ctx.sprite(n, X, Y, { rot, sx: k, sy: k, tint });
    };
  if (p.player) ctx.sprite("ll.fx.ring", x, y, { sx: 0.42, sy: 0.42, tint: C.gold, alpha: 0.6, emissive: true });
  // Long shadows away from each lamp, in the space the node turns with.
  const cs = Math.cos(-spin),
    ss = Math.sin(-spin),
    shadow = (dx: number, dy: number, len: number, alpha: number) => {
      const lx = dx * cs - dy * ss,
        ly = dx * ss + dy * cs;
      ctx.sprite("ll.fx.shadow", x + lx * len * 0.5, y + ly * len * 0.5, { rot: Math.atan2(ly, lx), sx: (0.4 + len / 32) * k, sy: 0.36 * k, tint: 0x02040b, alpha });
    };
  shadow(LIGHT.x, LIGHT.y, 5, 0.5);
  fromLamps(wx, wy, 170, (dx, dy, f, d) => shadow(dx, dy, Math.min(26, d * 0.22), 0.55 * f));
  const w = Math.sin(p.phase);
  put("ll.ped.foot", w * 3.4, -2.4);
  put("ll.ped.foot", -w * 3.4, 2.4);
  put("ll.ped.arm", -w * 2.8, -5.8, p.color);
  put("ll.ped.arm", w * 2.8, 5.8, p.color);
  put(`ll.ped.body.${p.coat}`, 0, 0, p.color);
  put(HEADS[p.head % HEADS.length], 0.6, 0);
}
interface Walker {
  phase: number;
  color: number;
  head: number;
  coat: number;
  col: number;
  row: number;
  s: number;
  dir: number;
  lane: number;
  pace: number;
  brolly: number;
  x: number;
  y: number;
  rot: number;
  /** Thrown off line by a near miss, springing back. */
  ox: number;
  oy: number;
  stare: number;
  shout: number;
}
const COATS = [0xc6a281, 0x3f7f8a, 0xb8505a, 0x6f6fa8, 0xe2ddd2, 0x33415c, 0x7fae7a, 0xd98f3e, 0x20262f, 0x8a4b74];
const SHOUTS = ["HEY!", "WHOA!", "WATCH IT!", "MANIAC!"];
export class Crowd extends Node2D {
  readonly people: Walker[] = [];
  private t = 0;
  /** One voice at a time. */
  private hush = 0;
  constructor(
    readonly mood: Mood,
    readonly fx: Fx,
    readonly cars: () => Iterable<CarNode>,
  ) {
    super();
    const r = new Rng(51);
    for (let i = 0; i < 168; i++)
      this.people.push({ phase: r.range(0, 6), color: r.pick(COATS), head: r.int(0, 6), coat: r.int(0, 2), col: i % 4, row: Math.floor(i / 4) % 3, s: r.range(0, 1400), dir: r.chance(0.5) ? 1 : -1, lane: r.range(66, 87), pace: r.range(20, 36), brolly: r.chance(0.5) ? r.pick([0xff6682, 0x52d6d3, 0xf5c256, 0x8782c2, 0x2c3650, 0xe9eef4]) : 0, x: 0, y: 0, rot: 0, ox: 0, oy: 0, stare: 0, shout: 0 });
  }
  /** Turn heads near (x, y): a crash, a siren. */
  startle(x: number, y: number, r: number) {
    for (const p of this.people) if (Math.hypot(p.x - x, p.y - y) < r) p.stare = 2 + (p.phase % 2);
  }
  override update(dt: number) {
    if (dt <= 0) return;
    this.t += dt;
    this.hush -= dt;
    const v = this.scene!.camera.visibleRect(),
      fast = [...this.cars()].filter((n) => Math.abs(n.car.motor.speed) > 60 && n.x > v.x - 80 && n.x < v.x + v.w + 80 && n.y > v.y - 80 && n.y < v.y + v.h + 80);
    for (const p of this.people) {
      const x0 = XS[p.col] + p.lane,
        y0 = YS[p.row] + p.lane,
        w = XS[p.col + 1] - p.lane - x0,
        h = YS[p.row + 1] - p.lane - y0,
        run = Math.hypot(p.ox, p.oy);
      if (p.stare > 0 && run < 4) p.stare -= dt;
      else p.s += dt * p.pace * p.dir * (run > 4 ? 2.6 : 1 + this.mood.rain * 0.6);
      let d = ((p.s % (2 * (w + h))) + 2 * (w + h)) % (2 * (w + h)),
        a = 0,
        x = x0,
        y = y0;
      if (d < w) x += d;
      else if ((d -= w) < h) [x, y, a] = [x0 + w, y0 + d, Math.PI / 2];
      else if ((d -= h) < w) [x, y, a] = [x0 + w - d, y0 + h, Math.PI];
      else [x, y, a] = [x0, y0 + h - (d - w), -Math.PI / 2];
      const px = p.x,
        py = p.y;
      p.x = x + p.ox;
      p.y = y + p.oy;
      const back = Math.exp(-dt * 1.4);
      p.ox *= back;
      p.oy *= back;
      p.shout = Math.max(0, p.shout - dt);
      const seen = p.x > v.x - 40 && p.x < v.x + v.w + 40 && p.y > v.y - 40 && p.y < v.y + v.h + 40;
      if (!seen) continue;
      const want = p.dir > 0 ? a : a + Math.PI;
      p.rot += Math.atan2(Math.sin(want - p.rot), Math.cos(want - p.rot)) * Math.min(1, dt * 8);
      for (const n of fast) {
        const dx = p.x - n.x,
          dy = p.y - n.y,
          q = Math.hypot(dx, dy);
        if (q > 62 || q < 0.1) continue;
        // Dive clear: sideways off the car's line, harder the closer it came.
        const push = ((62 - q) / 62) * 420 * dt;
        p.ox += (dx / q) * push;
        p.oy += (dy / q) * push;
        p.stare = 1.6;
        if (this.hush <= 0 && q < 52 && n.lit && Math.abs(n.car.motor.speed) > 120) {
          p.shout = 1.5;
          this.hush = 0.7;
        }
        if (p.brolly && q < 42) {
          this.fx.emit("ll.umbrella", p.x, p.y, { vx: n.car.motor.vx * 0.5, vy: n.car.motor.vy * 0.5 - 20, life: 2.4, size: 0.95, rot: p.rot, vr: 9, tint: p.brolly, drag: 1.6 });
          p.brolly = 0;
        }
      }
      if (Math.abs(p.x - px) < 20) p.phase += Math.hypot(p.x - px, p.y - py) * 0.32;
    }
  }
  override render(ctx: DrawContext) {
    const v = this.scene!.camera.visibleRect(),
      seen = this.people.filter((p) => p.x > v.x - 30 && p.x < v.x + v.w + 30 && p.y > v.y - 30 && p.y < v.y + v.h + 30);
    for (const p of seen) drawPerson(ctx, p.x, p.y, 0, p.x, p.y, p, 1.2, p.rot);
    for (const p of seen)
      if (p.brolly) {
        const r = Math.sin(this.t * 2 + p.phase) * 0.15 + p.phase * 0.2;
        ctx.sprite("ll.umbrella", p.x + 5, p.y + 6, { tint: 0x05070f, alpha: 0.4, rot: r });
        ctx.sprite("ll.umbrella", p.x + 1, p.y - 1, { tint: p.brolly, rot: r, sx: 1.05, sy: 1.05 });
      }
  }
}

/** What startled people say, above the rooftops so it can be read. */
export class Shouts extends Node2D {
  constructor(readonly crowd: Crowd) {
    super();
  }
  override render(ctx: DrawContext) {
    for (const p of this.crowd.people) if (p.shout > 0) text(ctx, SHOUTS[p.head % 4], p.x, p.y - 26 - (1.5 - p.shout) * 9, 12, 0xffffff, "center", 900, Math.min(1, p.shout * 2));
  }
}

// --- The helicopter -----------------------------------------------------------------------------------

export class Helicopter extends Node2D {
  /** 0 off duty to 1 overhead. */
  duty = 0;
  readonly spot = { x: 0, y: 0 };
  private t = 0;
  private vx = 0;
  private vy = 0;
  constructor(readonly sky: Skyline) {
    super();
    this.y = -600;
  }
  fly(dt: number, on: boolean, target: { x: number; y: number }, seen: boolean) {
    this.t += dt;
    this.duty = Math.max(0, Math.min(1, this.duty + (on ? dt * 0.7 : -dt * 0.45)));
    if (this.duty === 0) {
      this.x = target.x + 700;
      this.y = target.y - 620;
      this.spot.x = this.x;
      this.spot.y = this.y;
      this.vx = this.vy = 0;
      return;
    }
    const a = this.t * 0.35,
      tx = on ? target.x + Math.cos(a) * 170 : this.x + 500,
      ty = on ? target.y + Math.sin(a) * 120 - 40 : this.y - 420;
    this.vx += ((tx - this.x) * 1.6 - this.vx * 1.9) * dt;
    this.vy += ((ty - this.y) * 1.6 - this.vy * 1.9) * dt;
    this.x += this.vx * dt;
    this.y += this.vy * dt;
    const want = Math.atan2(target.y - this.y, target.x - this.x) + Math.sin(this.t * 0.7) * 0.25;
    this.rotation += Math.atan2(Math.sin(want - this.rotation), Math.cos(want - this.rotation)) * Math.min(1, dt * 1.8);
    // Locked on while a patrol can see you; hunting in wide sweeps once you slip away.
    const wide = seen ? 8 : 130,
      k = 1 - Math.exp(-dt * (seen ? 5 : 1.5));
    this.spot.x += (target.x + Math.sin(this.t * 1.3) * wide - this.spot.x) * k;
    this.spot.y += (target.y + Math.cos(this.t * 1.7) * wide * 0.8 - this.spot.y) * k;
  }
  override render(ctx: DrawContext) {
    if (this.duty <= 0) return;
    // Drawn in world space from this node's own frame: undo its turn for the shadow and the beam.
    const c = Math.cos(-this.rotation),
      s = Math.sin(-this.rotation),
      local = (x: number, y: number): [number, number] => [x * c - y * s, x * s + y * c],
      [hx, hy] = local(78, 62),
      dx = this.spot.x - this.x,
      dy = this.spot.y - this.y,
      // It thins to glass rather than hide the car it is chasing.
      // Blades chop the picture at speed; with reduced motion they only drift.
      spin = this.t * (this.sky.mood.calm ? 1 : 17),
      a = this.duty * Math.min(1, 0.3 + Math.max(0, Math.hypot(this.sky.focus.x - this.x, this.sky.focus.y - this.y) - 70) / 80);
    ctx.sprite("ll.heli", hx, hy, { sx: 1.15, sy: 1.15, tint: 0x02040b, alpha: 0.42 * a });
    ctx.sprite("ll.rotor", hx, hy, { rot: spin * 0.76, sx: 1.2, sy: 1.2, tint: 0x02040b, alpha: 0.2 * a });
    ctx.sprite("ll.fx.beam", 0, 0, { rot: Math.atan2(dy, dx) - this.rotation, sx: Math.max(30, Math.hypot(dx, dy) + 70) / 260, sy: 0.85, tint: 0xd8ecff, alpha: 0.42 * a, additive: true, emissive: true });
    ctx.sprite("ll.heli", 0, 0, { sx: 1.35, sy: 1.35, alpha: a });
    ctx.sprite("ll.rotor", 0, 0, { rot: spin, sx: 1.45, sy: 1.45, alpha: 0.55 * a });
    const { mood } = this.sky;
    ctx.sprite("ll.fx.glow", -70, 0, { sx: 0.5, sy: 0.5, tint: 0xff3048, alpha: mood.wave(1.2), additive: true, emissive: true });
    ctx.sprite("ll.fx.glow", 10, 0, { sx: 0.6, sy: 0.6, alpha: mood.wave(1.2, Math.PI) * 0.8, additive: true, emissive: true });
  }
  drawLight(ctx: DrawContext) {
    if (this.duty <= 0) return;
    ctx.light(this.spot.x, this.spot.y, 130, { color: 0xdcecff, intensity: 2.1 * this.duty, falloff: 0.9 });
    // The machine itself, lit from below by the city so it reads against dark roofs.
    ctx.light(this.x, this.y, 110, { color: 0x9fb4e0, intensity: 0.75 * this.duty, falloff: 1.4 });
  }
}

// --- Weather --------------------------------------------------------------------------------------------

/** Rings on the road, under the cars, wherever a drop lands. */
export class Drops extends Node2D {
  private t = 0;
  constructor(readonly mood: Mood) {
    super();
  }
  override update(dt: number) {
    this.t += dt;
  }
  override render(ctx: DrawContext) {
    const r = this.scene!.camera.visibleRect(),
      n = Math.round(20 + this.mood.rain * 90);
    for (let j = Math.floor(r.y / 512); j <= Math.floor((r.y + r.h) / 512); j++)
      for (let k = Math.floor(r.x / 512); k <= Math.floor((r.x + r.w) / 512); k++)
        for (let i = 0; i < n; i++) {
          const q = i * 0.64 + this.t * 1.9,
            f = q % 1,
            m = Math.floor(q),
            x = k * 512 + ((i * 215.4 + m * 73) % 512),
            y = j * 512 + ((i * 387.2 + m * 113) % 512);
          if (x < r.x || y < r.y || x > r.x + r.w || y > r.y + r.h) continue;
          if (!XS.some((v) => Math.abs(x - v) < 56) && !YS.some((v) => Math.abs(y - v) < 56)) continue;
          ctx.sprite("ll.ripple", x, y, { sx: 0.2 + f * 0.8, sy: 0.2 + f * 0.8, emissive: true, alpha: 0.4 * (1 - f) });
        }
  }
}
/** Three sheets of rain between the lens and the city; nearer ones are larger and slide faster. */
export class Rain extends Node2D {
  constructor(readonly mood: Mood) {
    super();
  }
  override render(ctx: DrawContext) {
    const s = this.scene!,
      cam = s.camera,
      { rain, flash, t, calm } = this.mood,
      z = cam.zoom / (s.ui.scaleX || 1);
    for (const [near, scale, v, alpha, i] of [[1.05, 1.5, 640, 0.34, 0], [1.2, 2, 900, 0.36, 0], [1.5, 2.9, 1300, 0.26, 1]] as const) {
      const a = alpha * Math.max(0, Math.min(1, rain * 1.7 - (near - 1) * 0.6)) * (1 + flash) * (calm ? 0.5 : 1);
      if (a < 0.02) continue;
      const T = 128 * scale,
        wrap = (q: number) => (((q % T) + T) % T) - T,
        x0 = wrap(t * v * 0.25 - cam.x * near * z),
        y0 = wrap(t * v - cam.y * near * z);
      for (let y = y0; y < s.uiHeight; y += T) for (let x = x0; x < s.uiWidth; x += T) ctx.sprite(`ll.rain.${i}`, x, y, { ox: 0, oy: 0, sx: scale, sy: scale, alpha: a, additive: true });
    }
  }
}

// --- Light ----------------------------------------------------------------------------------------------

/** The light pass: street lamps, neon, signals and cars, then the skyline that hides them, then the air. */
export class CityLights extends LightLayer {
  /** Lights that die away: crashes, flames, flares. */
  private readonly flashes: { x: number; y: number; color: number; radius: number; intensity: number; life: number; t: number }[] = [];
  flash(x: number, y: number, color: number, radius: number, life: number, intensity: number) {
    // None at all with reduced motion, and never two bright ones close together without it.
    if (this.mood.calm || this.flashes.some((f) => f.t < 0.4 && radius > 100)) return;
    if (this.flashes.length < 20) this.flashes.push({ x, y, color, radius, intensity, life, t: 0 });
  }
  constructor(
    readonly mood: Mood,
    readonly sky: Skyline,
    readonly heli: Helicopter,
    readonly cars: () => Iterable<CarNode>,
  ) {
    super();
    const street = new Painted((ctx) => this.street(ctx)),
      above = new Painted((ctx) => {
        sky.drawLight(ctx, (x, y) => this.strobe(x, y));
        heli.drawLight(ctx);
      });
    this.add(street);
    this.add(above);
  }
  override update(dt: number) {
    this.ambient = this.mood.ambient;
    for (const f of this.flashes) f.t += dt;
    for (let i = this.flashes.length - 1; i >= 0; i--) if (this.flashes[i].t >= this.flashes[i].life) this.flashes.splice(i, 1);
  }
  /** Patrol colours on a wall at (x, y). */
  private strobe(x: number, y: number): [number, number] {
    let tint = 0,
      best = 0;
    for (const n of this.cars()) {
      if (!n.police || !n.lit) continue;
      const k = 1 - Math.hypot(n.x - x, n.y - y) / 330;
      if (k > best) [best, tint] = [k, mix(0x2a6bff, 0xff2a3a, this.mood.calm ? 0.5 : 0.5 + 0.5 * Math.sin(this.mood.beacon))];
    }
    return [tint, best * 1.2];
  }
  private street(ctx: DrawContext) {
    const { sky } = this;
    for (const l of LAMPS) ctx.light(l.hx, l.hy, 170, { color: 0xffb35e, intensity: 1.9, falloff: 2.5 });
    for (let y = 380; y < 1960; y += 300) ctx.light(2300, y, 150, { color: 0xffd9a0, intensity: 0.8 });
    for (let i = 0; i < 3; i++) ctx.light(2500, 1543 + i * 100, 120, { color: 0x9fe8ff, intensity: 0.6 });
    ctx.light(980, 980, 260, { color: 0x7fd6ff, intensity: 0.7 });
    for (const s of sky.signs) {
      const on = neon(this.mood, s.seed);
      ctx.light(s.x, s.y + (s.blade ? 40 : 34), s.blade ? 105 : 150, { color: s.color, intensity: 0.95 * on, falloff: 2.3 });
    }
    sky.signals(ctx, true);
    for (const c of sky.train.cars) {
      // Carriage windows sweep the street below.
      if (c.y < -200 || c.y > SIZE.h + 200) continue;
      for (const s of [-1, 1]) for (const e of [-29, 29]) ctx.light(RAIL.x + s * 44, c.y + e, 86, { color: 0xffd48a, intensity: 0.5 });
    }
    for (const n of this.cars()) n.drawLight(ctx);
    for (const f of this.flashes) ctx.light(f.x, f.y, f.radius, { color: f.color, intensity: f.intensity * (1 - f.t / f.life) ** 2 });
  }
}
class Painted extends Node2D {
  constructor(readonly paint: (ctx: DrawContext) => void) {
    super();
  }
  override render(ctx: DrawContext) {
    this.paint(ctx);
  }
}

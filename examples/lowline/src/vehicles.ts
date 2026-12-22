// Cars as drawn: wheels that steer, lamps that do their job (dip, brake, reverse, indicate,
// strobe), shadows thrown by the nearest street lamps, highlights that slide over the paint as
// lamps pass, and the damage each one has taken. The simulation only knows the motor.
import { Node2D, type DrawContext } from "@blackiron-studio/engine/scene";
import { LIGHT, modelBody, type Body } from "./looks.ts";
import { LAMPS, mix, type Mood } from "./presentation.ts";
import type { Car } from "./city.ts";

/** Calls `fn` for street lamps within `r`, with the unit vector away from the lamp and its strength. */
export function fromLamps(x: number, y: number, r: number, fn: (dx: number, dy: number, k: number, d: number) => void) {
  for (const l of LAMPS) {
    const dx = x - l.hx,
      dy = y - l.hy;
    if (dx > r || dx < -r || dy > r || dy < -r) continue;
    const d = Math.hypot(dx, dy);
    if (d < r) fn(dx / (d || 1), dy / (d || 1), 1 - d / r, d);
  }
}

export interface Impact {
  x: number;
  y: number;
  dx: number;
  dy: number;
  force: number;
}
export class CarNode extends Node2D {
  readonly body: Body;
  lit = false;
  /** The player is driving: amber light under the sills marks it out of any crowd. */
  mine = false;
  steer = 0;
  braking = 0;
  reversing = false;
  /** -1 left, 1 right, 0 off. */
  indicate = 0;
  hazard = 0;
  /** Front lamps still working: left, right. */
  readonly lamps = [true, true];
  readonly dents: { x: number; y: number; rot: number; s: string }[] = [];
  /** 0 pristine to 1 wrecked; the player's follows the health bar. */
  hurt = 0;
  /** Set on the frame a crash happens, for the effects to pick up. */
  impact: Impact | null = null;
  t = 0;
  slip = 0;
  private last = { v: 0, vx: 0, vy: 0, a: 0, speed: 0 };
  private quiet = 0;
  constructor(
    readonly car: Car,
    readonly mood: Mood,
  ) {
    super();
    this.body = modelBody(car.model);
    this.last.a = car.motor.angle;
    this.t = (car.motor.x * 7 + car.motor.y) % 10;
  }
  get police() {
    return this.car.model === "police";
  }
  override update(dt: number) {
    if (dt <= 0) return;
    this.t += dt;
    const m = this.car.motor,
      p = this.last,
      v = Math.hypot(m.vx, m.vy),
      turn = Math.atan2(Math.sin(m.angle - p.a), Math.cos(m.angle - p.a)) / dt;
    this.impact = null;
    this.quiet -= dt;
    this.hazard = Math.max(0, this.hazard - dt);
    if (p.v > 80 && p.v - v > 28 && this.quiet <= 0) this.hit(p.vx / p.v, p.vy / p.v, p.v);
    this.steer += (Math.max(-1, Math.min(1, (turn / 2.5) * (m.speed < 0 ? -1 : 1))) - this.steer) * Math.min(1, dt * 12);
    const s = Math.abs(m.speed);
    this.braking += ((s < Math.abs(p.speed) - 1.2 * dt * 60 || (this.car.kind === "traffic" && s < 8) ? 1 : 0) - this.braking) * Math.min(1, dt * 10);
    this.reversing = m.speed < -4;
    this.slip = Math.abs(-Math.sin(m.angle) * m.vx + Math.cos(m.angle) * m.vy);
    const aim = this.car.route[this.car.waypoint];
    this.indicate = this.car.kind === "traffic" && aim && Math.hypot(aim.x - m.x, aim.y - m.y) < 190 ? 1 : 0;
    this.last = { v, vx: m.vx, vy: m.vy, a: m.angle, speed: m.speed };
  }
  private hit(dx: number, dy: number, force: number) {
    this.quiet = 0.35;
    const m = this.car.motor,
      c = Math.cos(m.angle),
      s = Math.sin(m.angle),
      // The way it was going, in the car's own frame, finds the panel that took it.
      lx = dx * c + dy * s,
      ly = -dx * s + dy * c,
      side = Math.sin(this.t * 91) * 0.6,
      x = lx * (this.body.L - 5) + ly * 3,
      y = Math.max(-1, Math.min(1, ly * 1.4 + side)) * (this.body.W - 4);
    if (this.dents.length < 7) this.dents.push({ x, y, rot: this.t * 3, s: `ll.car.dent.${this.dents.length % 3}` });
    if (force > 150 && lx > 0.4) this.lamps[y < 0 ? 0 : 1] = false;
    this.hurt = Math.min(1, this.hurt + force / 1400);
    this.hazard = this.car.kind === "traffic" ? 7 : 0;
    this.impact = { x: this.x + c * x - s * y + dx * 6, y: this.y + s * x + c * y + dy * 6, dx, dy, force };
  }
  override render(ctx: DrawContext) {
    const a = this.rotation,
      c = Math.cos(a),
      s = Math.sin(a),
      { L, W, axles } = this.body,
      wet = this.mood.wet,
      // World offsets turned into this car's own frame.
      local = (x: number, y: number): [number, number] => [x * c + y * s, -x * s + y * c],
      sx = (L * 2 + 2) / 60,
      sy = (W * 2 + 2) / 28;
    if (this.lit) {
      // The beam itself, caught by rain and wet tar, and patrol colours sweeping the road.
      if (this.lamps[0] || this.lamps[1]) ctx.sprite("ll.fx.beam", L - 5, 0, { tint: 0xffeccb, alpha: 0.2 + this.mood.rain * 0.08, additive: true });
      if (this.police)
        for (const k of [0, 1]) {
          const q = this.mood.beacon + (k + 1) * Math.PI;
          ctx.sprite("ll.fx.glow", Math.cos(q) * 62, Math.sin(q) * 62, { sx: 4.2, sy: 4.2, tint: k ? 0x1f5cff : 0xff1c34, alpha: 0.24, additive: true });
        }
      if (this.mine) ctx.sprite("ll.fx.softbox", 0, 0, { sx: (L * 2 + 14) / 32, sy: (W * 2 + 14) / 32, tint: 0xffa52e, alpha: 0.75, emissive: true, additive: true });
      // Lamps mirrored in the wet road.
      for (const k of [0, 1]) {
        const y = (k ? 1 : -1) * (W - 5);
        if (this.lamps[k]) ctx.sprite("ll.wet.0", L + 36, y, { sx: 0.6, sy: 0.24, tint: 0xcfeeff, emissive: true, additive: true, alpha: 0.34 * wet });
        ctx.sprite("ll.wet.1", -L - 14, y, { sx: 0.36 + this.braking * 0.16, sy: 0.24, tint: 0xff183c, emissive: true, additive: true, alpha: (0.4 + this.braking * 0.5) * wet });
      }
    }
    // One soft shadow from the sky, and a harder one from each lamp nearby.
    const [ox, oy] = local(LIGHT.x * 5, LIGHT.y * 5);
    ctx.sprite("ll.car.shadow", ox, oy, { sx, sy, tint: 0x03060f, alpha: 0.6 });
    fromLamps(this.x, this.y, 190, (dx, dy, k, d) => {
      const n = Math.min(17, d * 0.13),
        [lx, ly] = local(dx * n, dy * n);
      ctx.sprite("ll.car.shadow", lx, ly, { sx: sx * 0.97, sy: sy * 0.94, tint: 0x02040b, alpha: 0.52 * k });
    });
    // The body mirrored faintly under itself on the wet road.
    const [rx, ry] = local(0, 12);
    ctx.sprite(`ll.car.${this.car.model}.paint`, rx, ry, { tint: this.police ? 0x7f8ba0 : mix(this.car.color, 0x1a2440, 0.35), alpha: 0.2 * wet });
    for (const y of [-W + 1.1, W - 1.1]) {
      ctx.sprite("ll.car.wheel", axles[0], y);
      ctx.sprite("ll.car.wheel", axles[1], y * 1.02, { rot: this.steer * 0.5 });
    }
    ctx.sprite(`ll.car.${this.car.model}.paint`, 0, 0, { tint: this.police ? 0xffffff : this.car.color });
    for (const d of this.dents) ctx.sprite(d.s, d.x, d.y, { rot: d.rot, alpha: 0.95 });
    ctx.sprite(`ll.car.${this.car.model}.trim`, 0, 0);
    // Highlights: each lamp's image slides over the clear coat as the car passes it.
    fromLamps(this.x, this.y, 170, (dx, dy, k, d) => {
      const n = Math.min(1, d / 120),
        [lx, ly] = local(-dx * n, -dy * n);
      ctx.sprite("ll.fx.glow", lx * (L - 9), ly * (W - 5), { sx: 0.36, sy: 0.1, tint: 0xffe2b0, alpha: k * 0.85, additive: true });
      ctx.sprite("ll.fx.dot", lx * (L - 9), ly * (W - 5), { sx: 0.34, sy: 0.16, tint: 0xffffff, alpha: k * 0.8, additive: true });
    });
    if (this.mood.flash > 0.05) ctx.sprite("ll.fx.glow", -4, -3, { sx: 0.8, sy: 0.22, tint: 0xdfeaff, alpha: this.mood.flash, additive: true });
    const lamp = (x: number, y: number, k: number, tint: number, alpha = 1) => ctx.sprite("ll.fx.dot", x, y, { sx: k, sy: k * 1.2, tint, alpha, emissive: true, additive: true });
    if (this.lit) {
      for (const k of [0, 1]) {
        const y = (k ? 1 : -1) * (W - 5.2);
        if (this.lamps[k]) lamp(L - 3.6, y, 0.58, 0xfff4d8);
        lamp(-L + 1.6, y, 0.42 + this.braking * 0.5, 0xff2238, 0.75 + this.braking * 0.25);
        if (this.braking > 0.3) ctx.sprite("ll.fx.glow", -L - 1, y, { sx: 0.34, sy: 0.34, tint: 0xff1c30, alpha: this.braking * 0.8, emissive: true, additive: true });
        if (this.reversing) lamp(-L + 1.6, y * 0.62, 0.5, 0xf4f8ff);
      }
      if (this.car.model === "taxi") lamp(-4, 0, 0.5, 0xffd264, 0.5);
    }
    if (this.indicate || this.hazard > 0)
      for (const y of this.hazard > 0 ? [-1, 1] : [this.indicate]) for (const x of [L - 5, -L + 3]) lamp(x, y * (W - 1.6), 0.6, 0xffa028, Math.round(this.mood.wave(1.4)));
    if (this.police && this.lit) {
      for (const k of [-1, 1]) {
        // The two halves of the bar trade places; both stay lit when motion is reduced.
        const hot = this.mood.wave(1.4, k > 0 ? 0 : Math.PI),
          tint = k < 0 ? 0xff2438 : 0x3a7dff;
        lamp(-3.6, k * 5, 0.35 + hot * 0.55, mix(tint, 0xffffff, hot * 0.2));
        ctx.sprite("ll.fx.glow", -3.6, k * 5, { sx: 0.8, sy: 0.8, tint, alpha: 0.6 * hot, emissive: true, additive: true });
      }
    }
  }
  /** This car's part of the light pass, in world space. */
  drawLight(ctx: DrawContext) {
    const { x, y } = this,
      a = this.rotation,
      c = Math.cos(a),
      s = Math.sin(a),
      { L, W } = this.body;
    if (!this.lit) return;
    const both = this.lamps[0] && this.lamps[1];
    if (this.lamps[0] || this.lamps[1]) {
      const off = both ? 0 : this.lamps[0] ? -W + 5 : W - 5;
      ctx.sprite("ll.fx.beam", x + c * (L - 4) - s * off, y + s * (L - 4) + c * off, { rot: a, sy: both ? 1 : 0.6, tint: 0xfff1d2, alpha: both ? 1.2 : 0.85, additive: true });
    }
    ctx.light(x - c * (L + 6), y - s * (L + 6), 50 + this.braking * 26, { color: 0xff2030, intensity: 0.5 + this.braking * 0.9, falloff: 2.2 });
    if (this.reversing) ctx.light(x - c * (L + 16), y - s * (L + 16), 60, { color: 0xeef4ff, intensity: 0.8 });
    if (this.car.model === "taxi") ctx.light(x - c * 4, y - s * 4, 36, { color: 0xffc84a, intensity: 0.35 });
    if (this.police) {
      // Two sweeping lobes, red one side and blue the other, wash the whole street.
      for (const k of [0, 1]) {
        const q = a + this.mood.beacon + (k + 1) * Math.PI,
          tint = k ? 0x2a6bff : 0xff2a3a;
        ctx.light(x + Math.cos(q) * 34, y + Math.sin(q) * 34, 190, { color: tint, intensity: 0.85, falloff: 2.3 });
      }
    }
  }
}

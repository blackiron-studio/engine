// A puppet: poses the sprites of art/folk.ts from a few numbers (which way it faces, how fast it
// moves, whether it is in the air, carrying or cheering). Joints live in the body's own space,
// right, forward and up in ground units, and go through the map's projection, so one set of
// motions works in every direction.

import { type DrawContext, Node2D } from "@blackiron-studio/engine/scene";
import type { Person } from "../art/folk.ts";

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const approach = (a: number, b: number, rate: number, dt: number) => a + (b - a) * (1 - Math.exp(-rate * dt));

interface Part { key: number; name: string; x: number; y: number; rot: number; sx: number; sy: number }

export class Puppet extends Node2D {
  /** Where it faces on screen, in radians: 0 right, half pi down. It turns toward `face`. */
  face = Math.PI / 2;
  private angle = Math.PI / 2;
  /** Speed on the ground: 0 standing, about 0.5 a walk, 1 a run. */
  pace = 0;
  /** Distance walked, which drives the legs. */
  stride = 0;
  /** Vertical speed while in the air, else null. */
  air: number | null = null;
  /** Arms up and hopping. */
  cheering = false;
  /** Holding something overhead: a sprite's name, drawn in the hands. */
  carrying: string | null = null;
  /** A friendly raised hand. */
  waving = false;
  tint = 0xffffff;
  time = Math.random() * 0;
  private gait = 0;
  private lift = 0;
  private drop = 0;
  private cheer = 0;
  private carry = 0;
  private wave = 0;
  private readonly parts: Part[] = Array.from({ length: 14 }, () => ({ key: 0, name: "", x: 0, y: 0, rot: 0, sx: 1, sy: 1 }));
  private used = 0;

  constructor(readonly who: Person, x = 0, y = 0) { super(x, y); }

  override update(dt: number): void {
    this.time += dt;
    let turn = this.face - this.angle;
    turn = Math.atan2(Math.sin(turn), Math.cos(turn));
    this.angle += turn * (1 - Math.exp(-16 * dt));
    this.gait = approach(this.gait, this.pace, 11, dt);
    this.lift = approach(this.lift, this.air !== null && this.air > 0 ? 1 : 0, 20, dt);
    this.drop = approach(this.drop, this.air !== null && this.air <= 0 ? 1 : 0, 12, dt);
    this.cheer = approach(this.cheer, this.cheering ? 1 : 0, 10, dt);
    this.carry = approach(this.carry, this.carrying ? 1 : 0, 18, dt);
    this.wave = approach(this.wave, this.waving ? 1 : 0, 8, dt);
  }

  /** How high a cheering hop is just now. */
  get hop(): number { return this.cheer * Math.abs(Math.sin(this.time * 7.5)) * 7; }

  override render(ctx: DrawContext): void {
    const who = this.who, a = this.angle, t = this.time, g = this.gait, sx = Math.cos(a), sy = Math.sin(a);
    // Forward and right on the ground, from the direction on screen.
    let fx = sy + sx / 2, fy = sy - sx / 2;
    const fl = Math.hypot(fx, fy); fx /= fl; fy /= fl;
    const rx = -fy, ry = fx, air = Math.max(this.lift, this.drop), hop = this.hop;
    const X = (r: number, f: number) => rx * r + fx * f - (ry * r + fy * f), Y = (r: number, f: number, z: number) => (rx * r + fx * f + ry * r + fy * f) / 2 - z, K = (r: number, f: number) => rx * r + fx * f + ry * r + fy * f;
    this.used = 0;
    const put = (key: number, name: string, x: number, y: number, rot = 0, px = 1, py = 1) => { const p = this.parts[this.used++]; p.key = key; p.name = name; p.x = x; p.y = y; p.rot = rot; p.sx = px; p.sy = py; };

    const phase = this.stride, step = Math.sin(phase), breathe = Math.sin(t * 2.4) * (1 - g) * 0.5;
    const hip = 12 + Math.abs(Math.cos(phase)) * g * 2.2 - g * 0.6 + hop + breathe * 0.4, lean = g * 2.6 + this.lift * 1.2 - this.drop * 1.4 - this.carry * 0.8;
    const flip = sx < -0.02 ? -1 : 1;
    // Legs: hip to ankle, with a boot on the end.
    for (const side of [-1, 1]) {
      const s = step * side, swing = Math.cos(phase) * side;
      let f = s * lerp(2, 8.4, g) * Math.min(1, g * 3), z = Math.max(0, swing) * lerp(1, 6.4, g) * Math.min(1, g * 3);
      f = lerp(f, side * 3.6 - 1, air); z = lerp(z, side > 0 ? 6.5 : 2.6, air) + hop;
      const hx = X(side * 2.9, 0), hy = Y(side * 2.9, 0, hip + 1), ax = X(side * 3, f), ay = Y(side * 3, f, z + 2.6), len = Math.hypot(ax - hx, ay - hy);
      const depth = K(side * 3, f) * 0.1 - 3;
      put(depth, `${who}.leg`, hx, hy, -Math.atan2(ax - hx, ay - hy), 1, Math.max(0.55, (len + 1) / 10.4));
      put(depth + 0.1, `${who}.boot`, ax, ay, flip * Math.max(0, z - hop) * 0.09 * Math.abs(sx), flip * lerp(0.7, 1, Math.abs(sx)), 1);
    }
    const lx = X(0, lean), ly = Y(0, lean, 0), tilt = Math.atan2(lx, 13) * 0.9;
    const view = Math.min(4, Math.max(0, Math.round((Math.acos(Math.max(-1, Math.min(1, sy))) / Math.PI) * 4)));
    put(0, `${who}.body.${view < 2 ? "front" : view === 2 ? "side" : "back"}`, 0, -hip + 3.6, tilt, flip, 1 + breathe * 0.02);
    if (who === "hero") put(K(0, -5) * 0.2, "hero.pack", X(0, -5.4) + lx * 0.4, Y(0, -5.4, hip + 6) + ly * 0.4, tilt, 0.94, 0.94);
    // Arms: from the shoulder to where the hand wants to be, blended between the moods.
    for (const side of [-1, 1]) {
      const swing = -step * side * g;
      let hr = side * (7.6 + g), hf = swing * 9 + 0.6, hz = hip - 0.4 + g * 4 + Math.abs(swing) * 2.4;
      hr = lerp(hr, side * 10.5, this.lift); hf = lerp(hf, 3, this.lift); hz = lerp(hz, hip + 14, this.lift);
      hr = lerp(hr, side * 12.5, this.drop); hf = lerp(hf, 0, this.drop); hz = lerp(hz, hip + 13 + Math.sin(t * 26 + side) * 1.6, this.drop);
      hr = lerp(hr, side * (8 + Math.sin(t * 15) * 1.4), this.cheer); hf = lerp(hf, 1, this.cheer); hz = lerp(hz, hip + 21, this.cheer);
      hr = lerp(hr, side * 7.4, this.carry); hf = lerp(hf, 1.5, this.carry); hz = lerp(hz, hip + 20.5, this.carry);
      if (side > 0) { hr = lerp(hr, 9 + Math.sin(t * 9) * 2.4, this.wave); hf = lerp(hf, 1, this.wave); hz = lerp(hz, hip + 19, this.wave); }
      const x0 = X(side * 5, 0) + lx * 0.8, y0 = Y(side * 5, 0, hip + 9.4) + ly * 0.8, x1 = X(hr, hf) + lx * 0.7, y1 = Y(hr, hf, hz) + ly * 0.7, len = Math.hypot(x1 - x0, y1 - y0);
      put(K(side * 6, hf * 0.6) * 0.12 + (hz > hip + 12 ? 0.1 : 0.05), `${who}.arm`, x0, y0, -Math.atan2(x1 - x0, y1 - y0), 1, Math.max(0.5, Math.min(1.5, len / 10.6)));
    }
    // The scarf's tail streams back with speed and flutters.
    const nx = X(-1.5, -3.6) + lx * 0.9, ny = Y(-1.5, -3.6, hip + 9.6) + ly * 0.9, stream = Math.min(1, g * 1.1 + this.lift * 0.4);
    let px = nx, py = ny;
    for (let i = 0; i < 3; i++) {
      const away = Math.atan2(-sy * 0.55 - 0.1, -sx || -0.01), hang = Math.PI / 2 + flip * 0.3, up = this.drop * -1.1;
      let turn = away - hang; turn = Math.atan2(Math.sin(turn), Math.cos(turn));
      const r = hang + turn * stream * 0.88 + up * flip * -0.4 + Math.sin(t * (4 + stream * 9) - i * 1.1) * (0.12 + stream * 0.26);
      put(K(0, -4) * 0.15 + 0.2 + i * 0.01, `${who}.tail`, px, py, r, 1.02, 1 - i * 0.1);
      px += Math.cos(r) * 5.4; py += Math.sin(r) * 5.4;
    }
    put(3, `${who}.scarf`, lx * 0.95, -hip - 9.6 + ly * 0.95, tilt, 0.92, 1);
    const blink = t % 3.7 < 0.12, glad = view < 3 && (this.cheer > 0.4 || this.wave > 0.5 || this.lift > 0.6 || blink);
    put(4, `${who}.head.${view}${glad ? ".glad" : ""}`, lx * 1.15 + X(0, 0.8), -hip - 9.4 + ly * 1.15 - breathe * 0.5 + this.drop * 0.8, tilt * 0.45 + Math.sin(t * 7.5) * this.cheer * 0.1, flip, 1);

    const list = this.parts.slice(0, this.used).sort((p, q) => p.key - q.key), snap = ctx.pixelSnap;
    ctx.pixelSnap = false;
    for (const p of list) ctx.sprite(p.name, p.x, p.y, { sx: p.sx, sy: p.sy, rot: p.rot, tint: this.tint });
    if (this.carrying) ctx.sprite(this.carrying, 0, -hip - 35 * this.carry, { sx: 0.85, sy: 0.85, tint: this.tint });
    ctx.pixelSnap = snap;
  }
}

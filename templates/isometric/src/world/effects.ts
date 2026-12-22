// Short-lived marks the game leaves: dust from running feet, bursts when something is found,
// a ripple where it landed. Each mark is a sprite that grows and fades over its life.

import { type DrawContext, Node2D } from "@blackiron-studio/engine/scene";
import { FLOOR, place } from "./life.ts";

interface Mark { sprite: string; x: number; y: number; z: number; vx: number; vy: number; vz: number; age: number; life: number; from: number; to: number; alpha: number; rot: number; spin: number; flat: boolean; additive: boolean; tint: number }

export class Marks extends Node2D {
  private readonly marks: Mark[] = [];

  add1(m: Partial<Mark> & { sprite: string; x: number; y: number; z: number }): void {
    if (this.marks.length > 160) this.marks.shift();
    this.marks.push({ vx: 0, vy: 0, vz: 0, age: 0, life: 0.5, from: 0.5, to: 1, alpha: 1, rot: 0, spin: 0, flat: false, additive: false, tint: 0xffffff, ...m });
  }

  /** Puffs kicked up around a footfall or a landing. */
  dust(x: number, y: number, z: number, count: number, speed: number): void {
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 + this.marks.length, v = speed * (0.6 + ((i * 37) % 10) / 14);
      this.add1({ sprite: "puff", x: x + Math.cos(a) * 3, y: y + Math.sin(a) * 3, z: z + 2, vx: Math.cos(a) * v, vy: Math.sin(a) * v, vz: 9 + (i % 3) * 5, life: 0.4 + (i % 3) * 0.08, from: 0.16, to: 0.6, alpha: 0.55 });
    }
  }

  /** Something was found: rays, a widening ring and a scatter of stars. */
  sparkle(x: number, y: number, z: number, floor: number, count = 9): void {
    this.add1({ sprite: "rays", x, y, z: z + 6, life: 0.55, from: 0.5, to: 1.5, spin: 1.2, additive: true });
    this.add1({ sprite: "ring", x, y, z: floor, life: 0.5, from: 0.3, to: 1.35, flat: true, additive: true, tint: 0xffd98a });
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2, v = 34 + ((i * 53) % 30);
      this.add1({ sprite: "star", x, y, z: z + 6, vx: Math.cos(a) * v, vy: Math.sin(a) * v, vz: 46 + ((i * 29) % 40), life: 0.55 + (i % 4) * 0.1, from: 1, to: 0.2, spin: 5, additive: true, tint: i % 2 ? 0xffe08a : 0xffffff });
    }
  }

  override update(dt: number): void {
    for (let i = this.marks.length - 1; i >= 0; i--) {
      const m = this.marks[i];
      m.age += dt;
      if (m.age >= m.life) { this.marks.splice(i, 1); continue; }
      const drag = 1 - 2.4 * dt;
      m.vx *= drag; m.vy *= drag; m.vz = m.sprite === "star" ? m.vz - 150 * dt : m.vz * drag;
      m.x += m.vx * dt; m.y += m.vy * dt; m.z += m.vz * dt; m.rot += m.spin * dt;
    }
  }

  override render(ctx: DrawContext): void {
    for (const m of this.marks) {
      const k = m.age / m.life, s = m.from + (m.to - m.from) * (1 - (1 - k) * (1 - k));
      place(ctx, m.x, m.y, m.z, m.flat ? FLOOR + 2 : m.sprite === "puff" ? -2 : 3, m.alpha * (1 - k * k));
      ctx.sprite(m.sprite, 0, 0, { sx: s, sy: s, rot: m.rot, additive: m.additive, tint: m.tint });
    }
  }
}

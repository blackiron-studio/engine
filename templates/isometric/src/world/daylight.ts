// The afternoon wears on as coins are found: `set(0)` is full sun, `set(1)` is just after sunset.
// It colours the light layer, the sea's shimmer and the post pass, and says how bright lamps burn.

import type { Scene } from "@blackiron-studio/engine/scene";

/** Colours at points through the afternoon: light on the island, light on the water, haze of the sky. */
const HOURS = [
  { at: 0, light: 0xfff6e6, water: 0xe8fff4, sky: 0x1b7f94 },
  { at: 0.35, light: 0xffe6b8, water: 0xfff0c4, sky: 0x1f7f90 },
  { at: 0.7, light: 0xffb98c, water: 0xffc48e, sky: 0x3a6f8c },
  { at: 1, light: 0xb793c8, water: 0xffa286, sky: 0x33508a },
] as const;

export function mixTint(a: number, b: number, t: number): number {
  const ch = (s: number) => Math.round(((a >> s) & 255) + (((b >> s) & 255) - ((a >> s) & 255)) * t);
  return (ch(16) << 16) | (ch(8) << 8) | ch(0);
}
export function mulTint(a: number, b: number): number {
  const ch = (s: number) => Math.round((((a >> s) & 255) * ((b >> s) & 255)) / 255);
  return (ch(16) << 16) | (ch(8) << 8) | ch(0);
}
const ease = (lo: number, hi: number, v: number) => { const t = Math.max(0, Math.min(1, (v - lo) / (hi - lo))); return t * t * (3 - 2 * t); };

export class Daylight {
  /** 0 full afternoon, 1 dusk. */
  hour = 0;
  light: number = HOURS[0].light;
  water: number = HOURS[0].water;
  sky: number = HOURS[0].sky;
  /** How brightly lamps and windows burn, 0 to 1. */
  lamps = 0;

  /** Move toward an hour; `rate` per second, or at once when it is 0. */
  toward(hour: number, dt: number, rate = 0.25): void {
    const step = rate * dt;
    this.set(rate === 0 || Math.abs(hour - this.hour) <= step ? hour : this.hour + Math.sign(hour - this.hour) * step);
  }

  set(hour: number): void {
    this.hour = hour;
    let i = 0;
    while (i < HOURS.length - 2 && hour > HOURS[i + 1].at) i++;
    const a = HOURS[i], b = HOURS[i + 1], t = Math.max(0, Math.min(1, (hour - a.at) / (b.at - a.at)));
    this.light = mixTint(a.light, b.light, t);
    this.water = mixTint(a.water, b.water, t);
    this.sky = mixTint(a.sky, b.sky, t);
    this.lamps = ease(0.45, 0.8, hour);
  }

  /** The grade over the whole picture: gentle bloom, richer colour, warmer shadows late in the day. */
  grade(scene: Scene): void {
    const p = scene.post, h = this.hour;
    p.bloom = 0.3 + h * 0.3;
    p.bloomThreshold = 0.86 - h * 0.12;
    p.bloomPasses = 3;
    p.vignette = 0.2 + h * 0.12;
    p.saturation = 1.06;
    p.contrast = 1.05;
    p.brightness = 1.04 + h * 0.1;
    scene.background = this.sky;
  }
}

// The pieces of the HUD. Kept small so the island stays the picture: one counter, one round
// button, a chart with no frame, keycaps that leave once learned, and a banner for discoveries.

import { type DrawContext, Node2D } from "@blackiron-studio/engine/scene";
import { type Hints, glyphFor, keyName } from "@blackiron-studio/engine/shell";
import { CREAM, GOLD, INK, UI_FONT, drawNine, drawPanel, drawPill } from "../look.ts";

/** Coins found, with a bar that fills, and the number of crates once there are any. */
export class CoinCounter extends Node2D {
  pulse = 0;
  private score = 0;
  private total = 1;
  private crates = 0;
  private shown = 0;
  private time = 0;

  set(score: number, total: number, crates: number): void { this.score = score; this.total = total; this.crates = crates; }
  override update(dt: number): void {
    this.time += dt;
    this.shown += (this.score / Math.max(1, this.total) - this.shown) * (1 - Math.exp(-6 * dt));
  }
  override render(ctx: DrawContext): void {
    drawPill(ctx, 0, 0, 176, 54);
    const k = 1 + Math.sin(this.pulse * Math.PI) * 0.22;
    ctx.sprite("coin.0", 29, 27, { sx: 1.7 * k, sy: 1.7 * k });
    const big = { ...UI_FONT, size: 25, weight: 700 }, found = String(this.score);
    ctx.text(found, 56, 8, { color: this.pulse > 0.05 ? 0xffffff : GOLD, shadow: INK, font: big });
    ctx.text(`/ ${this.total}`, 62 + ctx.measure(found, 1, 0, big), 16, { color: 0xcfd6ee, font: { ...UI_FONT, size: 16, weight: 600 } });
    drawNine(ctx, "ui.bar.track", 56, 38, 100, 7, 3);
    const w = 100 * this.shown;
    if (w > 1) drawNine(ctx, "ui.bar.fill", 56, 38, Math.max(8, w), 7, 3);
    if (!this.crates) return;
    drawPill(ctx, 186, 7, 70, 40);
    ctx.sprite("crate", 208, 31, { sx: 0.62, sy: 0.62 });
    ctx.text(String(this.crates), 226, 17, { color: CREAM, shadow: INK, font: { ...UI_FONT, size: 17, weight: 700 } });
  }
}

export class PauseIcon extends Node2D {
  override render(ctx: DrawContext): void { ctx.sprite("ui.pause", 28, 27.5, { sx: 1.1, sy: 1.1 }); }
}

/** The chart sits beside the pause button. */
export class IslandChart extends Node2D {
  constructor(private readonly draw: (ctx: DrawContext) => void) { super(-168, 0); }
  override render(ctx: DrawContext): void {
    drawPanel(ctx, -98, 0, 196, 120);
    ctx.sprite("glow", 0, 60, { sx: 1.9, sy: 1.1, tint: 0x2f7f9a, alpha: 0.7 });
    this.draw(ctx);
  }
}

/** Keycaps for the controls, in the device the player last used. They fade once used, or after a while. */
export class ControlGuide extends Node2D {
  private shown = 0;
  private time = 0;
  constructor(private readonly learned: () => boolean) { super(); }
  override update(dt: number): void {
    this.time += dt;
    const on = !this.learned() && this.time < 16 ? 1 : 0;
    this.shown += (on - this.shown) * (1 - Math.exp(-5 * dt));
  }
  override render(ctx: DrawContext): void {
    if (this.shown < 0.02) return;
    ctx.alpha *= this.shown;
    const app = this.scene!.app, pad = app.input.lastDevice === "gamepad";
    const glyph = (action: string): string => pad ? glyphFor(app, action) : keyName(app.input.bindingsOf(action).find((code) => !code.startsWith("Gamepad")) ?? action);
    const font = { ...UI_FONT, size: 14, weight: 700 };
    const key = (text: string, x: number): number => {
      const w = Math.max(26, Math.ceil(ctx.measure(text, 1, 0, font)) + 14);
      drawNine(ctx, "ui.key", x, -34, w, 26, 8);
      ctx.text(text, x + w / 2, -31, { align: "center", color: 0x4a2c3a, font });
      return x + w + 3;
    };
    const word = (text: string, x: number): number => { ctx.text(text, x + 4, -30, { color: CREAM, shadow: INK, font }); return x + ctx.measure(text, 1, 0, font) + 24; };
    let x = 0;
    if (pad) x = key("Left stick", x); else for (const action of ["up", "left", "down", "right"]) x = key(glyph(action), x);
    x = word("Move", x);
    x = word("Jump", key(glyph("jump"), x));
    word("Crate", key("Click", x));
  }
}

/** A line across the top when a place is found. */
export class Banner extends Node2D {
  private age = 99;
  private title = "";
  private line = "";
  show(title: string, line: string): void { this.title = title; this.line = line; this.age = 0; }
  override update(dt: number): void { this.age += dt; }
  override render(ctx: DrawContext): void {
    const life = 3.2;
    if (this.age > life) return;
    const area = this.scene!.areaOf(this), still = this.scene!.app.accessibility.reducedMotion;
    const a = Math.min(1, this.age * 4, (life - this.age) * 2.5), x = area.width / 2, y = (this.scene!.compact ? 74 : 92) - (still ? 0 : (1 - a) * 12);
    const big = { ...UI_FONT, size: 30, weight: 700 }, small = { ...UI_FONT, size: 14, weight: 700 }, w = ctx.measure(this.title, 1, 0, big);
    drawPill(ctx, x - w / 2 - 54, y - 18, w + 108, 76, a);
    ctx.text(this.line, x, y - 8, { align: "center", color: GOLD, shadow: INK, font: small, alpha: a });
    ctx.text(this.title, x, y + 10, { align: "center", color: CREAM, shadow: INK, font: big, alpha: a });
    for (const side of [-1, 1]) ctx.sprite("star", x + side * (w / 2 + 22), y + 28, { sx: 1.3, sy: 1.3, alpha: a, rot: this.age });
  }
}

/** The current tutorial hint, as a pill near the bottom edge. */
export class HintPill extends Node2D {
  private shown = 0;
  private text = "";
  constructor(private readonly hints: Hints) { super(); }
  override update(dt: number): void {
    this.hints.update(dt);
    if (this.hints.current) this.text = this.hints.text();
    this.shown += ((this.hints.current ? 1 : 0) - this.shown) * Math.min(1, 8 * dt);
  }
  override render(ctx: DrawContext): void {
    if (this.shown < 0.02 || !this.text) return;
    const area = this.scene!.areaOf(this), font = { ...UI_FONT, size: 16, weight: 600 }, w = ctx.measure(this.text, 1, 0, font) + 44;
    const x = Math.round((area.width - w) / 2), y = area.height - area.insets[2] - 62;
    drawPill(ctx, x, y, w, 40, this.shown);
    ctx.text(this.text, area.width / 2, y + 11, { align: "center", color: CREAM, font, alpha: this.shown });
  }
}

/** Coins that fly from where they were picked up to the counter. */
export class FlyingCoins extends Node2D {
  private readonly coins: { x: number; y: number; age: number }[] = [];
  launch(x: number, y: number): void { this.coins.push({ x, y, age: 0 }); }
  override update(dt: number): void {
    for (let i = this.coins.length - 1; i >= 0; i--) if ((this.coins[i].age += dt * 1.9) >= 1) this.coins.splice(i, 1);
  }
  override render(ctx: DrawContext): void {
    const inset = this.scene!.areaOf(this).insets, tx = 49 + inset[3], ty = 47 + inset[0];
    for (const c of this.coins) {
      const k = c.age * c.age * (3 - 2 * c.age), s = 1.5 + Math.sin(k * Math.PI) * 0.5;
      ctx.sprite("coin.0", c.x + (tx - c.x) * k, c.y + (ty - c.y) * k - Math.sin(k * Math.PI) * 50, { sx: s, sy: s });
    }
  }
}

// The title: the shell's menu over the real island. The camera drifts along the village while
// the mill turns, so the first screen already shows the game.

import { type Anchor, Button, type DrawContext, type Label, Node2D, type RichText } from "@blackiron-studio/engine/scene";
import type { FontSpec } from "@blackiron-studio/engine/render";
import { TitleScene } from "@blackiron-studio/engine/shell";
import "../art.ts";
import { CELL } from "../island.ts";
import { BUTTON, CREAM, GOLD_BUTTON, INK, UI_FONT } from "../look.ts";
import { Scenery } from "../world/scenery.ts";

export class HighgroundTitle extends TitleScene {
  private scenery!: Scenery;
  private time = 0;

  override ready(): void {
    super.ready();
    this.scenery = new Scenery(this);
    this.scenery.day.set(0.3);
    this.camera.z = 32;
    this.frame();
    this.ui.add(new Scrim()).zIndex = -2;
    for (let i = 0; i < this.rows.length; i++) {
      const row = this.rows[i];
      if (!(row instanceof Button)) continue;
      Object.assign(row.style, i === 0 ? GOLD_BUTTON : BUTTON);
      row.style.font = { ...UI_FONT, size: 18, weight: 700 };
    }
    // The shell lays the title out; only its lettering is replaced, with a carved, sunlit one.
    const word = this.column.children[0] as RichText, name = this.menu.title ?? "";
    word.render = (ctx) => lettering(ctx, name, word.font === "pixel" ? { ...UI_FONT, size: 60 } : word.font);
    const line = this.column.children[1] as Label;
    Object.assign(line, { color: CREAM, shadow: INK });
    const sun = this.panel.add(new TitleSun(() => this.column.h));
    sun.zIndex = -1;
  }

  /** The words sit on the left and the village fills the right; the view sways slowly between them. */
  private frame(): void {
    const still = this.app.accessibility.reducedMotion, t = still ? 0 : this.time;
    this.camera.zoom = this.screenInfo.compact ? 1.25 : 1.5;
    // Shift the look-at point left on screen so the plaza lands right of the menu.
    const shift = (this.width * 0.2) / this.camera.zoom, sway = Math.sin(t * 0.07) * 40;
    const x = 14.3 * CELL, y = 9.4 * CELL, px = -shift + sway, py = Math.sin(t * 0.05) * 14;
    this.camera.x = x + py + px / 2;
    this.camera.y = y + py - px / 2;
    const anchor = this.panel as Anchor;
    anchor.dx = -Math.round(this.uiWidth * 0.26);
  }

  // MenuScene's update takes no arguments, but the scene loop still passes the frame time.
  override update(dt = 1 / 60): void {
    super.update();
    this.time += dt;
    this.scenery.update(dt);
    this.frame();
  }
}

/** Big letters with a warm face over a deep side, on a soft shade. */
function lettering(ctx: DrawContext, text: string, font: FontSpec): void {
  const size = font.size, w = ctx.measure(text, 1, 0, font);
  ctx.sprite("glow", 0, size * 0.65, { sx: (w * 1.5) / 96, sy: (size * 2) / 96, tint: 0x181a42, alpha: 0.75 });
  for (let i = Math.round(size * 0.085); i > 0; i--) ctx.text(text, 0, i, { align: "center", color: i > size * 0.05 ? 0x7a2f35 : 0xc9622f, font });
  ctx.text(text, 0, 0, { align: "center", color: 0xffc557, font });
  ctx.text(text, 0, -Math.max(1, size * 0.018), { align: "center", color: 0xfff6dc, font });
}

class Scrim extends Node2D {
  override render(ctx: DrawContext): void {
    const w = this.scene?.uiWidth ?? ctx.width, h = this.scene?.uiHeight ?? ctx.height;
    ctx.sprite("ui.scrim", 0, 0, { sx: (w * 0.78) / 128, sy: h / 8, alpha: 0.8 });
  }
}

class TitleSun extends Node2D {
  private time = 0;
  constructor(private readonly column: () => number) { super(); }
  override update(dt: number): void { this.time += dt; }
  override render(ctx: DrawContext): void {
    const s = this.scene!.compact ? 1 : 1.5;
    ctx.sprite("ui.sun", 0, -this.column() / 2 - 34 * s + (this.scene!.compact ? 10 : 0), { sx: s, sy: s, rot: Math.sin(this.time * 0.5) * 0.08 });
  }
}

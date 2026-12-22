// The interface kit the scenes share: fonts, button styles, sliced panels and pills, and the
// shell's pause menu dressed to match.

import { sliceNine } from "@blackiron-studio/engine/art";
import { Button, Node2D, type ButtonStyle, type DrawContext } from "@blackiron-studio/engine/scene";
import { PauseScene, type PauseOptions } from "@blackiron-studio/engine/shell";

export const UI_FONT = { family: "Instrument Sans", size: 14, weight: 600 };
/** The deep blue used behind text and for the chart's markers. */
export const INK = 0x141a38;
export const CREAM = 0xfff3d6;
export const GOLD = 0xffd470;

export const BUTTON: ButtonStyle = {
  skin: { normal: "ui.btn", hover: "ui.btn.hover", pressed: "ui.btn.pressed", inset: 12 },
  text: CREAM, textShadow: null, border: null, bevel: null,
};
export const GOLD_BUTTON: ButtonStyle = {
  skin: { normal: "ui.btn.gold", hover: "ui.btn.gold.hover", pressed: "ui.btn.gold", inset: 12 },
  text: 0x5a2c1a, textShadow: null, border: null, bevel: null,
};

const sliceCache = new WeakMap<object, Map<string, ReturnType<typeof sliceNine>>>();
function slicesOf(ctx: DrawContext, name: string, inset: number): ReturnType<typeof sliceNine> {
  let byAtlas = sliceCache.get(ctx.atlas);
  if (!byAtlas) sliceCache.set(ctx.atlas, (byAtlas = new Map()));
  const key = `${name}:${inset}`;
  let parts = byAtlas.get(key);
  if (!parts) byAtlas.set(key, (parts = sliceNine(ctx.region(name), inset, ctx.atlas.width, ctx.atlas.height)));
  return parts;
}

/** Draw a sprite as nine slices (corners fixed) at x, y, w x h; `corner` rescales the corners. */
export function drawNine(ctx: DrawContext, name: string, x: number, y: number, w: number, h: number, inset: number, alpha = 1, corner = inset): void {
  // Whole units keep the slices edge to edge; fractional sizes open hairline gaps when snapped.
  x = Math.round(x); y = Math.round(y); w = Math.round(w); h = Math.round(h);
  const parts = slicesOf(ctx, name, inset);
  const i = Math.min(corner, w / 2), j = Math.min(corner, h / 2);
  const ws = [i, Math.max(0, w - i * 2), i], hs = [j, Math.max(0, h - j * 2), j];
  const xs = [x, x + i, x + i + ws[1]], ys = [y, y + j, y + j + hs[1]];
  for (let row = 0; row < 3; row++) for (let col = 0; col < 3; col++) {
    const part = parts[row * 3 + col];
    if (part.w && part.h && ws[col] && hs[row]) ctx.sprite(part, xs[col], ys[row], { sx: ws[col] / part.w, sy: hs[row] / part.h, alpha });
  }
}

/** The glass panel: the sprite carries 8 units of soft shadow around the w x h body. */
export function drawPanel(ctx: DrawContext, x: number, y: number, w: number, h: number, alpha = 1): void {
  drawNine(ctx, "ui.panel", x - 8, y - 8, w + 16, h + 16, 22, alpha);
}

/** A pill with fully round ends, for counters and captions. */
export function drawPill(ctx: DrawContext, x: number, y: number, w: number, h: number, alpha = 1): void {
  const pad = Math.round((8 * h) / 44), half = h / 2 + pad;
  drawNine(ctx, "ui.pill", x - pad, y - pad, w + pad * 2, h + pad * 2, 29, alpha, half);
}

class GlassPanel extends Node2D {
  constructor(x: number, y: number, public w: number, public h: number) { super(x, y); }
  override render(ctx: DrawContext): void { drawPanel(ctx, 0, 0, this.w, this.h); }
}
export const panel = (x: number, y: number, w: number, h: number): Node2D => new GlassPanel(x, y, w, h);

/** A glass plate sized by a callback, centred on its parent. */
export class SizedPlate extends Node2D {
  constructor(private readonly size: () => { w: number; h: number }) { super(); }
  override render(ctx: DrawContext): void {
    const { w, h } = this.size();
    drawPanel(ctx, -w / 2, -h / 2, w, h);
  }
}

/** The shell's pause menu on a glass plate, with the HUD's buttons. */
export class GlassPause extends PauseScene {
  constructor(options: PauseOptions) {
    super(options);
    this.menu.panel = false;
    this.menu.dim = 0.35;
  }

  override ready(): void {
    super.ready();
    const plate = this.panel.add(new SizedPlate(() => {
      this.column.layout();
      return { w: this.column.w + 72, h: this.column.h + 56 };
    }));
    plate.zIndex = -1;
    this.rows.forEach((row, i) => {
      if (row instanceof Button) {
        Object.assign(row.style, i === 0 ? GOLD_BUTTON : BUTTON);
        row.style.font = { ...UI_FONT, size: 17, weight: 700 };
      }
    });
  }
}

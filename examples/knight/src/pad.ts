// Touch: the engine's analog stick under the left thumb and four painted buttons under the right.
// They press the same actions as the keyboard. Shown from the first frame on phones and tablets.

import type { DrawContext } from "@blackiron-studio/engine/scene";
import { VirtualSticks } from "@blackiron-studio/engine/scene";

export interface PadButton {
  id: "attack" | "guard" | "step" | "take" | "pause";
  x: number;
  y: number;
  r: number;
}

export class Pad extends VirtualSticks {
  /** Offer to pick up an ember. */
  offer = false;
  private pressed = new Map<string, number>();

  constructor() {
    // The stick answers in the lower left, clear of the portrait.
    super({ sticks: [{ zone: { x: 0, y: 0.3, w: 0.46, h: 0.7 }, rest: [0.13, 0.76] }], size: 58 });
  }

  buttons(): PadButton[] {
    const s = this.scene;
    if (!s) return [];
    const { x, y, w, h } = s.safeRect;
    const R = x + w;
    const B = y + h;
    const out: PadButton[] = [
      { id: "attack", x: R - 78, y: B - 78, r: 60 },
      { id: "guard", x: R - 208, y: B - 56, r: 44 },
      { id: "step", x: R - 176, y: B - 160, r: 40 },
      { id: "pause", x: R - 44, y: y + 40, r: 32 },
    ];
    if (this.offer) out.push({ id: "take", x: R - 62, y: B - 196, r: 42 });
    return out;
  }

  override update(): void {
    super.update();
    const s = this.scene;
    const app = s?.attachedApp;
    if (!s || !app) return;
    const now = new Map<string, number>();
    if (this.active && this.visible) {
      const list = this.buttons();
      for (const [id, raw] of app.pointer.touches) {
        const t = s.toUI(raw.x, raw.y);
        for (const b of list) if (Math.hypot(t.x - b.x, t.y - b.y) <= b.r + 8) now.set(b.id, id);
      }
    }
    for (const id of now.keys()) if (!this.pressed.has(id)) app.input.press(id);
    for (const id of this.pressed.keys()) if (!now.has(id)) app.input.release(id);
    this.pressed = now;
  }

  override exit(): void {
    const input = this.scene?.attachedApp?.input;
    for (const id of this.pressed.keys()) input?.release(id);
    this.pressed.clear();
  }

  override render(ctx: DrawContext): void {
    if (!this.active) return;
    super.render(ctx);
    for (const b of this.buttons()) {
      const down = this.pressed.has(b.id);
      const k = (b.r * 2) / 38;
      ctx.sprite(`pad.${b.id}${down ? ".held" : ""}`, b.x, b.y + (down ? 2 : 0), { sx: k, sy: k, alpha: down ? 1 : 0.82 });
      this.scene?.reportTarget(b.id, b.x - b.r, b.y - b.r, b.r * 2, b.r * 2);
    }
  }
}

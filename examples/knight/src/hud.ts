// The interface: life as flames, the shield's poise, the five bells, the score, and the big gilded
// words. Drawn in UI units at two units a pixel, which is the world's own pixel size.

import { type DrawContext, Node2D } from "@blackiron-studio/engine/scene";
import { FOES, RULES, type Vigil, WAVES, multiplier } from "./game.ts";

const S = 2;
export const PLATE = { normal: "ui.plate", hover: "ui.plate.hot", pressed: "ui.plate.down", inset: 12 };
const BONE = 0xf0e4d8;
const GOLD = 0xffd97e;
const DUSK = 0xb8a4cc;
const INK = 0x0d0916;

export class Hud extends Node2D {
  private t = 0;
  private shown = 0;
  private lifeWas: number = RULES.life;
  private lost = 0;
  private bell = -1;
  private bellT = 9;
  private streakT = 9;
  private streakWas = 0;
  tip = "";
  private tipT = 0;
  /** Room kept free at the top right for the pause button. */
  corner = 0;
  constructor(public state: Vigil) {
    super();
  }

  reset(state: Vigil): void {
    this.state = state;
    this.shown = 0;
    this.lifeWas = state.knight.life;
    this.bellT = 9;
    this.bell = -1;
  }
  ring(wave: number): void {
    this.bell = wave;
    this.bellT = 0;
  }
  say(tip: string, time = 5): void {
    this.tip = tip;
    this.tipT = time;
  }

  override update(dt: number): void {
    this.t += dt;
    this.bellT += dt;
    this.streakT += dt;
    this.lost = Math.max(0, this.lost - dt);
    this.tipT = Math.max(0, this.tipT - dt);
    const { knight: k, score, streak } = this.state;
    this.shown += (score - this.shown) * Math.min(1, dt * 9);
    if (k.life < this.lifeWas) this.lost = 0.5;
    this.lifeWas = k.life;
    if (streak > this.streakWas) this.streakT = 0;
    this.streakWas = streak;
  }

  override render(ctx: DrawContext): void {
    const scene = this.scene;
    if (!scene) return;
    const { x, y, w, h } = scene.safeRect;
    const v = this.state;
    const k = v.knight;
    const L = x + 14;
    const T = y + 10;

    // Portrait.
    const kick = this.lost > 0 ? Math.round(Math.sin(this.lost * 60) * 3) : 0;
    ctx.sprite("ui.ring.back", L + 44 + kick, T + 44, { sx: S, sy: S });
    ctx.sprite("ui.face", L + 44 + kick, T + 40, { sx: S, sy: S, material: this.lost > 0.38 ? { kind: "flash", p0: 0.8 } : null });
    ctx.sprite("ui.ring", L + 44 + kick, T + 44, { sx: S, sy: S });
    for (let i = 0; i < RULES.life; i++) {
      const on = i < k.life;
      const last = on && k.life === 1;
      const bob = on ? Math.round(Math.sin(this.t * 4 + i * 1.3)) : 0;
      ctx.sprite(on ? "ui.life" : "ui.life.off", L + 110 + i * 29, T + 26 + bob + (last ? Math.round(Math.sin(this.t * 14)) * 2 : 0), { sx: S, sy: S });
    }
    for (let i = 0; i < RULES.poise; i++) ctx.sprite(i < k.poise ? "ui.guard" : "ui.guard.off", L + 110 + i * 29, T + 66, { sx: S, sy: S });

    // Bells.
    const cx = scene.uiWidth / 2;
    for (let i = 0; i < WAVES.length; i++) {
      const now = i === v.wave && v.phase === "fight";
      const swing = now ? Math.sin(this.t * 6) * 0.16 : 0;
      ctx.sprite(i < v.wave || v.phase === "won" ? "ui.bell" : now ? "ui.bell.now" : "ui.bell.off", cx + (i - 2) * 38, T + 22, { sx: S, sy: S, rot: swing });
    }

    // Score.
    const R = x + w - 16 - this.corner;
    ctx.text(String(Math.round(this.shown)), R, T + 8, { scale: 3, color: BONE, align: "right", shadow: INK });
    const m = multiplier(v.streak);
    if (v.streak > 1) {
      const pop = this.streakT < 0.12 ? 2 : 0;
      ctx.text(`${v.streak} HITS`, R - (m > 1 ? 46 : 0), T + 40, { scale: S, color: DUSK, align: "right", shadow: INK });
      if (m > 1) ctx.text(`×${m}`, R, T + 40 - pop, { scale: S, color: GOLD, align: "right", shadow: INK });
    }

    // The warden's life, along the bottom.
    const boss = v.foes.find((f) => f.kind === "warden");
    if (boss && boss.act !== "rise") {
      const bw = scene.compact ? 320 : 460;
      const by = scene.compact ? T + 78 : y + h - 44;
      const bx = cx - bw / 2;
      ctx.rect(bx - 6, by - 4, bw + 12, 20, INK, 0.9);
      ctx.rect(bx - 4, by - 2, bw + 8, 2, 0xa56c38);
      ctx.rect(bx - 4, by + 12, bw + 8, 2, 0x6a3c30);
      const fill = Math.max(0, boss.life / FOES.warden.life) * bw;
      ctx.rect(bx, by + 2, bw, 8, 0x2a1024);
      ctx.rect(bx, by + 2, Math.round(fill / 2) * 2, 8, 0xc8443c);
      ctx.rect(bx, by + 2, Math.round(fill / 2) * 2, 2, 0xff8a60);
      ctx.text("THE HOLLOW WARDEN", cx, by - 22, { scale: S, align: "center", color: 0xffb8a0, shadow: INK });
    }

    // The bell that has just rung.
    if (this.bellT < 2.4 && this.bell >= 0) {
      const a = Math.min(1, this.bellT * 5) * Math.min(1, (2.4 - this.bellT) * 2.5);
      const by = y + h * 0.28;
      ctx.sprite(`word.bell.${this.bell}`, cx, by, { sx: S, sy: S, alpha: a });
      ctx.sprite("ui.rule", cx, by + 44, { sx: S, sy: S, alpha: a });
    }
    if (this.tipT > 0 && this.tip) {
      const a = Math.min(1, this.tipT * 3);
      const width = ctx.measure(this.tip, S);
      const ty = scene.compact ? y + h * 0.28 + (this.bellT < 2.4 ? 62 : 0) : y + h - (boss ? 124 : 84);
      ctx.rect(cx - width / 2 - 14, ty - 9, width + 28, 32, INK, 0.72 * a);
      ctx.text(this.tip, cx, ty, { scale: S, align: "center", color: BONE, alpha: a, shadow: INK });
    }
  }
}

/** The dark that gathers behind a menu, in flat steps like the rest of the picture. */
export class Veil extends Node2D {
  /** How wide the band is, from the middle, and how strong. */
  constructor(
    public strength = 0,
    public color = 0x0b0718,
  ) {
    super();
  }
  override render(ctx: DrawContext): void {
    if (this.strength <= 0.01) return;
    const area = this.scene?.areaOf(this);
    if (!area) return;
    ctx.rect(0, 0, area.width, area.height, this.color, this.strength);
  }
}

/** A dark strip under lines of text, stepping out at both ends, so they read over the masonry. */
export class Band extends Node2D {
  constructor(x: number, y: number, private w: number, private h: number, private strength = 0.62) {
    super(x, y);
  }
  override render(ctx: DrawContext): void {
    for (const [out, k] of [[0, 1], [16, 0.5], [32, 0.3]]) ctx.rect(-this.w / 2 - out, 0, this.w + out * 2, this.h, INK, this.strength * k * 0.6);
  }
}
export { BONE, DUSK, GOLD, INK, S };

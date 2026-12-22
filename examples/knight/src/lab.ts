// The Animation lab: how the example's figures are made. The strip is every frame the importer found
// in the generated sheet, in reading order. Below it stand the sheet's own knight, picked by facing
// from the sprite set; the same drawing cut into seven parts and posed on bones by the engine's clips;
// and a suit of the Hollow, whose every frame is drawn in code from a posed model.

import { Anchor, AnimatedSprite, Button, type DrawContext, Label, Node2D, Rig2D, Scene, Sprite } from "@blackiron-studio/engine/scene";
import { hitboxOf } from "@blackiron-studio/engine/art";
import { FOE_CLIPS } from "./art/foes.ts";
import { BONE, DUSK, GOLD, INK, PLATE } from "./hud.ts";

const FRAMES = 16;
const CLIPS = Object.keys(FOE_CLIPS).filter((c) => !c.startsWith("slam"));

/** The plinths, the grid behind them and the strip, on one sheet of the interface. */
class Bench extends Node2D {
  frame = -1;
  boxes = false;
  constructor(private lab: LabScene) {
    super();
  }
  override render(ctx: DrawContext): void {
    const s = this.lab;
    const { x, y, w } = s.safeRect;
    const W = s.uiWidth;
    const H = s.uiHeight;
    ctx.rect(0, 0, W, H, 0x120d22);
    for (let gx = 0; gx < W; gx += 32) ctx.rect(gx, 0, 2, H, 0x1a1430);
    for (let gy = 0; gy < H; gy += 32) ctx.rect(0, gy, W, 2, 0x1a1430);
    // The strip: one row where there is room, two on a phone.
    const { cols, cell, top, rowH } = s.strip();
    for (let i = 0; i < FRAMES; i++) {
      const cx = x + w / 2 + ((i % cols) - (cols - 1) / 2) * cell;
      const cy = y + top + Math.floor(i / cols) * rowH;
      const on = i === this.frame;
      ctx.rect(cx - cell / 2 + 2, cy, cell - 4, 80, on ? 0x4e346a : 0x21193a);
      ctx.rect(cx - cell / 2 + 2, cy + 78, cell - 4, 2, on ? 0xffd97e : 0x3a2d5a);
      ctx.sprite(`knight.${i}`, Math.round(cx), cy + 78);
      ctx.text(String(i), Math.round(cx), cy + 85, { align: "center", scale: 2, color: on ? GOLD : DUSK, shadow: INK });
    }
    for (const sx of s.stands()) {
      ctx.sprite("__blob", sx, s.ground - 70, { sx: 5, sy: 4, alpha: 0.35, tint: 0x7a4a9a, additive: true });
      ctx.sprite("shade", sx, s.ground, { sx: s.k * 1.4, sy: s.k * 1.4 });
      ctx.rect(sx - 86, s.ground + 12, 172, 2, 0xa56c38);
      ctx.rect(sx - 86, s.ground + 14, 172, 6, 0x291f45);
    }
  }
}

/** The sheet's hit box, on the frame that carries one. */
class Boxes extends Node2D {
  constructor(private lab: LabScene) {
    super();
  }
  override render(ctx: DrawContext): void {
    const k = this.lab.sheet;
    const hb = k.hitbox();
    if (!hb || !hitboxOf(k.sprite)) return;
    ctx.frame(k.x + hb.x * k.scaleX, k.y + hb.y * k.scaleY, hb.w * k.scaleX, hb.h * k.scaleY, 0xff6a50, 1, 2);
  }
}

export class LabScene extends Scene {
  sheet!: AnimatedSprite;
  private rig!: Rig2D;
  private suit!: Sprite;
  private bench!: Bench;
  private busy = false;
  private notes: Label[] = [];
  private bar: Node2D | null = null;
  private clip = 0;
  private clipT = 0;
  private t = 0;
  private laidFor = "";
  ground = 470;
  /** Whole-number scale of the figures. */
  k = 2;

  constructor() {
    super();
    this.name = "lab";
  }

  strip(): { cols: number; cell: number; top: number; rowH: number } {
    const w = this.safeRect.w - 20;
    if (this.compact) return { cols: 8, cell: Math.min(80, Math.floor(w / 8)), top: 8, rowH: 104 };
    return { cols: 16, cell: Math.min(78, Math.floor(w / 16)), top: 74, rowH: 110 };
  }
  stands(): number[] {
    const { x, w } = this.safeRect;
    const gap = Math.min(330, w / 3.2);
    const c = Math.round(x + w / 2);
    return [Math.round(c - gap), c, Math.round(c + gap)];
  }

  override ready(): void {
    this.bench = this.ui.add(new Bench(this));
    this.sheet = this.ui.add(new AnimatedSprite("knight.idle"));
    this.sheet.onFinished = () => {
      this.busy = false;
      this.sheet.material = null;
      this.sheet.play("knight.idle");
    };
    this.rig = this.ui.add(new Rig2D("knight-rig"));
    this.rig.play("idle");
    this.suit = this.ui.add(new Sprite("husk.idle.0"));
    this.ui.add(new Boxes(this));
    this.lay();
  }

  private lay(): void {
    const key = `${this.uiWidth}x${this.uiHeight}:${this.compact}`;
    if (key === this.laidFor) return;
    this.laidFor = key;
    for (const n of this.notes) n.destroy();
    this.notes = [];
    this.bar?.destroy();
    const compact = this.compact;
    this.k = compact ? 2 : 4;
    const { y, h } = this.safeRect;
    const bh = compact ? 56 : 46;
    this.ground = compact ? y + h - bh - 58 : Math.round(this.uiHeight * 0.76);
    const stands = this.stands();
    [this.sheet, this.rig, this.suit].forEach((n, i) => {
      n.x = stands[i];
      n.y = this.ground;
      n.scale = this.k;
    });
    const names = ["IMPORTED SHEET", "SEVEN PARTS ON BONES", "DRAWN IN CODE"];
    names.forEach((t, i) => this.notes.push(this.ui.add(new Label(t, stands[i], this.ground + 26, { font: "pixel", scale: 2, align: "center", color: BONE, shadow: INK, maxWidth: this.stands()[1] - this.stands()[0] - 8 }))));
    if (!compact) {
      this.notes.push(this.ui.add(new Label("ANIMATION LAB", this.safeRect.x + 24, 28, { font: "pixel", scale: 3, color: GOLD, shadow: INK })));
      this.notes.push(this.ui.add(new Label("16 FRAMES FROM ONE GENERATED SHEET", this.uiWidth - 24, 34, { font: "pixel", scale: 2, align: "right", color: DUSK, shadow: INK })));
    }
    const list: [string, string][] = [["STRIKE", "attack"], ["HURT", "hurt"], ["CHEER", "victory"], ["PICK UP", "take"], ["BACK", "back"]];
    const bw = Math.min(150, Math.floor((this.safeRect.w - 20) / list.length) - 10);
    const bar = (this.bar = this.ui.add(new Anchor({ x: "center", y: "bottom", w: list.length * (bw + 10) - 10, h: bh, safe: compact ? 8 : 22, safeArea: true })));
    list.forEach(([text, action], i) => bar.add(new Button(text, i * (bw + 10), 0, bw, bh, { action, style: { font: "pixel", textScale: 2, skin: PLATE, text: BONE, textShadow: INK } })));
    if (!compact && !this.screenInfo.touch) this.notes.push(this.ui.add(new Label("ARROWS TURN AND WALK   SHIFT GUARDS", this.uiWidth / 2, this.uiHeight - 98, { font: "pixel", scale: 2, align: "center", color: DUSK, shadow: INK })));
  }
  override onResize(): void {
    if (this.isStarted) this.lay();
  }

  /** One-shots on both: the sheet's animation and the rig's clip, on a layer when the legs should keep going. */
  private once(anim: string, clip: string, layer = false): void {
    if (this.busy) return;
    this.busy = true;
    this.sheet.play(anim, true);
    if (anim === "knight.hurt") {
      this.sheet.material = { kind: "flash", p0: 0.85 };
      for (const part of this.rig.parts.values()) part.material = { kind: "flash", p0: 0.85 };
      this.tweens.after(0.12, () => {
        this.sheet.material = null;
        for (const part of this.rig.parts.values()) part.material = null;
      });
    }
    // Poses the sheet cannot time (single frames without a hold) return to idle after a moment.
    if (!this.sheet.willFinish) this.tweens.after(0.7, () => this.sheet.onFinished?.(anim));
    if (layer) this.rig.layer("upper", clip, true);
    else this.rig.play(clip, true);
  }

  override onAction(name: string, pressed: boolean): void {
    if (!pressed) return;
    if (name === "attack") this.once("knight.attack", "swing", true);
    else if (name === "hurt") this.once("knight.hurt", "hurt");
    else if (name === "victory") this.once("knight.victory", "cast");
    else if (name === "take") this.once("knight.pickup", "thrust");
    else if (name === "back" || name === "pause" || name === "lab") this.app.scenes.pop();
  }

  override update(dt: number): void {
    this.t += dt;
    const app = this.app;
    const name = this.sheet.sprite;
    this.bench.frame = name.startsWith("knight.") ? Number(name.slice(7)) : -1;
    // The suit goes through its clips on its own.
    this.clipT += dt;
    const clip = CLIPS[this.clip];
    const time = clip === "idle" || clip === "walk" ? 1.6 : 0.7;
    if (this.clipT > time) {
      this.clipT = 0;
      this.clip = (this.clip + 1) % CLIPS.length;
    }
    const now = CLIPS[this.clip];
    const n = FOE_CLIPS[now];
    this.suit.sprite = `husk.${now}.${now === "idle" ? Math.floor(this.t * 4) % n : now === "walk" ? Math.floor(this.t * 8) % n : Math.min(n - 1, Math.floor((this.clipT / 0.7) * n))}`;

    if (app.input.isDown("guard") && !this.busy) {
      this.sheet.play("knight.guard");
      this.rig.play("carry");
      return;
    }
    const v = app.input.vector("left", "right", "up", "down");
    const moving = Math.hypot(v.x, v.y) > 0.05;
    if (moving) {
      this.sheet.face(v.x, v.y);
      this.rig.face(v.x);
    }
    if (this.busy) return;
    this.sheet.play(moving ? "knight.walk" : "knight.idle");
    if (!this.rig.busy) this.rig.play(moving ? "walk" : "idle");
  }
}

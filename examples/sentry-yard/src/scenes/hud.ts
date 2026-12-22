// The HUD: vitals and what is left to do at the top left, a tactical map at the top right, the
// weapon at the bottom right, key hints at the bottom left while they are needed. Over the yard
// it adds sentry health bars, hit marks and arrows toward sentries that see you off screen.
// Drawn straight from the yard every frame.

import { type DrawContext, Node2D } from "@blackiron-studio/engine/scene";
import { UI_FONT } from "../shell.ts";
import { CELL } from "../units.ts";
import { BARREL, PAD, WALL, levelsOf } from "../yard.ts";
import type { PlayScene } from "./play.ts";

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

const INK = 0x070b10, LINE = 0x5d7183, AMBER = 0xffb547, TEXT = 0xeaf0f4, MUTED = 0x9fb0be, RED = 0xff6a50, ICE = 0x7fd8ff;

/** A dark glass panel with a clipped corner, a lit top edge and an accent bar. */
export function panel(ctx: DrawContext, b: Box, accent = AMBER, lit = false): void {
  const { x, y, w, h } = b, c = Math.min(14, h * 0.3);
  const body = lit ? 0x1d2a36 : INK, a = lit ? 0.9 : 0.74;
  ctx.rect(x, y, w, h - c, body, a);
  ctx.quad([x, y + h - c, x + w, y + h - c, x + w - c, y + h, x, y + h], body, a);
  // Light from above, falling off down the panel.
  ctx.sprite("fade", x + w / 2, y + (h - c) / 2, { sx: w / 4, sy: (h - c) / 64, tint: 0x7fa4c4, alpha: 0.11 });
  ctx.rect(x, y, w, 1, lit ? accent : LINE, 0.85);
  ctx.quad([x + w - c - 1, y + h, x + w - c, y + h, x + w, y + h - c, x + w - 1, y + h - c], LINE, 0.7);
  ctx.rect(x, y, 3, h, accent, 0.95);
}

/** A slanted bar in segments, with a pale trail where it just dropped. */
function bar(ctx: DrawContext, x: number, y: number, w: number, h: number, value: number, ghost: number, color: number, cells: number): void {
  const gap = 2, s = (w - gap * (cells - 1)) / cells, k = h * 0.4;
  for (let i = 0; i < cells; i++) {
    const x0 = x + i * (s + gap), part = (v: number) => Math.max(0, Math.min(1, v * cells - i));
    const seg = (f: number, c: number, a: number) => { if (f > 0) ctx.quad([x0 + k, y, x0 + k + s * f, y, x0 + s * f, y + h, x0, y + h], c, a); };
    seg(1, 0x2a3642, 0.85);
    seg(part(ghost), 0xffffff, 0.75);
    seg(part(value), color, 1);
  }
}

export class Hud extends Node2D {
  private hp = 1;
  private armour = 1;
  private hints = 1;
  private t = 0;
  constructor(private readonly play: PlayScene) {
    super();
  }

  /**
   * Where everything sits, in UI units. On a laptop the HUD keeps its four corners. On a touch
   * screen `ui.minPoints` / `ui.tabletPoints` (blackiron.json) grow the UI layer, so it is about
   * 830-980 units by 470-550: the bottom corners belong to the thumbs, so the weapon joins the
   * vitals in a row along the top with a pause button, the grenade and reload buttons sit under
   * the map, text is raised to 11 points and buttons to 44.
   */
  layout() {
    const scene = this.scene;
    const info = scene?.screenInfo;
    const touch = !!info?.touch;
    const W = scene?.uiWidth ?? 1280;
    const H = scene?.uiHeight ?? 720;
    const [it, ir, ib, il] = scene?.uiInsets ?? [0, 0, 0, 0];
    // Points one UI unit shows at, after the engine grew the layer.
    const per = (info?.pointsPerUnit ?? 1) * Math.abs(scene?.ui.scaleX || 1);
    const text = (size: number) => (touch ? Math.max(size, Math.ceil(11 / per - 1e-6)) : size);
    const tap = (size: number) => (touch ? Math.max(size, Math.ceil(44 / per - 1e-6)) : size);
    const y = this.play.yard;
    const head = text(12), small = text(11);
    const bar1 = 30 + head + 12, bar2 = bar1 + 17 + small;
    const vitals: Box = { x: 20 + il, y: 20 + it, w: 270, h: bar2 + 12 + small + 7 - 20 };
    const cs = 6;
    const map: Box = { x: W - 20 - ir - y.cols * cs, y: 20 + it, w: y.cols * cs, h: y.rows * cs };
    const weapon: Box = touch ? { x: vitals.x + vitals.w + 12, y: vitals.y, w: 250, h: vitals.h } : { x: W - 270, y: H - 112, w: 250, h: 92 };
    const side = tap(56);
    const pause: Box = { x: weapon.x + weapon.w + 12, y: vitals.y, w: side, h: side };
    const bw = Math.max(88, side), bh = side, by = map.y + map.h + 6 + 10;
    const reload: Box = { x: W - 20 - ir - bw, y: by, w: bw, h: bh };
    const grenade: Box = { x: reload.x - 12 - bw, y: by, w: bw, h: bh };
    return { touch, W, H, text, tap, head, small, bar1, bar2, vitals, map, cs, weapon, pause, reload, grenade, bottom: ib };
  }

  /** Screen rectangles the HUD owns, so a click there does not fire. */
  covers(x: number, y: number): boolean {
    const w = this.scene?.app.width ?? 1280;
    return (x < 300 && y < 120) || (x > w - 190 && y < 190);
  }

  override update(dt: number): void {
    this.t += dt;
    const h = this.play.yard.player.health, ease = Math.min(1, dt * 2.6);
    const hp = h.hp / h.max, ar = h.armour / Math.max(1, h.maxArmour);
    this.hp = hp > this.hp ? hp : this.hp + (hp - this.hp) * ease;
    this.armour = ar > this.armour ? ar : this.armour + (ar - this.armour) * ease;
    // Key hints bow out once the player is busy.
    const busy = this.play.yard.time > 14 && this.play.yard.remaining < 6;
    this.hints += ((busy ? 0 : 1) - this.hints) * Math.min(1, dt * 1.5);
  }

  override render(ctx: DrawContext): void {
    const play = this.play;
    const y = play.yard;
    const scene = this.scene!;
    const app = scene.app;
    const L = this.layout();
    const { W, H, touch } = L;
    const f = (size: number, weight = 700) => ({ ...UI_FONT, size: L.text(size), weight });
    this.edges(ctx, W, H);
    if (!play.over) this.overYard(ctx, W, H);

    // Vitals.
    const v = L.vitals, vx = v.x - 20, vy = v.y - 20, hp = y.player.health, low = hp.hp < hp.max * 0.35;
    panel(ctx, v, low ? RED : AMBER);
    ctx.text("SENTRY YARD", vx + 36, vy + 30, { color: AMBER, font: f(12) });
    ctx.text(`${y.remaining} / 6 SENTRIES`, vx + 274, vy + 30, { color: y.remaining ? 0xff9a84 : 0x9be38a, font: f(12), align: "right" });
    const row = (yy: number, value: number, ghost: number, color: number, icon: string, label: string) => {
      bar(ctx, vx + 58, yy, 214, 10, value, ghost, color, 10);
      ctx.sprite(icon, vx + 44, yy + 6, { tint: color });
      ctx.text(label, vx + 58, yy + 12, { color: MUTED, font: f(11, 600) });
    };
    const beat = low && !app.accessibility.reducedMotion ? 0.75 + 0.25 * Math.sin(this.t * 7) : 1;
    row(vy + L.bar1, hp.hp / hp.max, this.hp, low ? (beat > 0.8 ? 0xff5a44 : 0xc23a2c) : 0xe9edf0, "icon.heart", `HEALTH ${Math.ceil(hp.hp)}`);
    row(vy + L.bar2, hp.armour / Math.max(1, hp.maxArmour), this.armour, 0x5fb8f2, "icon.shield", `ARMOUR ${Math.ceil(hp.armour)}`);

    this.tacticalMap(ctx, L);

    // Weapon and ammo.
    const gun = y.gun, b = L.weapon, bx = b.x, by = b.y, rifle = gun.def.id === "rifle";
    panel(ctx, b);
    ctx.text(rifle ? "RIFLE" : "SHOTGUN", bx + 16, by + 10, { color: TEXT, font: f(14) });
    if (touch) ctx.text("TAP TO SWAP", bx + 234, by + 10, { color: MUTED, font: f(11, 600), align: "right" });
    else ctx.text(rifle ? "1 · Q" : "2 · Q", bx + 234, by + 11, { color: MUTED, font: f(11, 600), align: "right" });
    ctx.sprite(rifle ? "icon.rifle" : "icon.shotgun", bx + 186, by + 42, { tint: 0xc6d4df, alpha: 0.92 });
    const dry = gun.ammo <= gun.def.magazine * 0.25;
    if (gun.reloading) {
      ctx.text("RELOADING", bx + 16, by + 36, { color: AMBER, font: f(19) });
      bar(ctx, bx + 16, by + b.h - 21, 212, 8, gun.reloadProgress, 0, AMBER, 1);
    } else {
      ctx.text(String(gun.ammo), bx + 16, by + 26, { color: dry ? RED : 0xffffff, font: f(36) });
      ctx.text(`/ ${gun.def.magazine}`, bx + (gun.ammo > 9 ? 66 : 44), by + 43, { color: MUTED, font: f(14, 600) });
      // One pip a round, thinned for the rifle.
      const n = gun.def.magazine, pw = Math.min(7, 118 / n);
      for (let i = 0; i < n; i++) ctx.rect(bx + 16 + i * pw, by + b.h - 20, Math.max(1.6, pw - 1.4), 8, i < gun.ammo ? (dry ? RED : AMBER) : 0x33414e, i < gun.ammo ? 1 : 0.8);
    }
    if (!gun.reloading) for (let i = 0; i < 5; i++) ctx.sprite("icon.grenade", bx + 158 + i * 17, by + b.h - 17, { tint: i < y.grenades ? 0xb9d08f : 0x3b4a57, sx: 0.95, sy: 0.95 });

    if (touch) this.renderTouch(ctx, L);
    else if (this.hints > 0.02) {
      const pad = app.input.lastDevice === "gamepad";
      const lines = pad
        ? ["Left stick  move", "Right stick  aim · RT fire", "LT  hold to aim a grenade, release to throw", "X reload · Y swap · Start pause"]
        : ["WASD  move · mouse aim · click fire", "Right-click or G  hold to aim a grenade", "R reload · 1 2 Q weapons · Esc pause"];
      const h = lines.length * 18 + 16, top = H - 20 - h;
      this.fadeAll(ctx, this.hints, () => {
        panel(ctx, { x: 20, y: top, w: 316, h }, LINE);
        lines.forEach((l, i) => ctx.text(l, 36, top + 8 + i * 18, { color: 0xc3d0da, font: f(12, 600) }));
      });
    }
    if (play.grenadeAiming) ctx.text(y.grenades === 0 ? "NO GRENADES" : "RELEASE TO THROW", W / 2, H - 60 - L.bottom, { align: "center", color: y.grenades ? AMBER : RED, shadow: INK, font: f(16) });
  }

  private fadeAll(ctx: DrawContext, k: number, fn: () => void): void {
    const a = ctx.alpha;
    ctx.alpha = a * k;
    fn();
    ctx.alpha = a;
  }

  /** Red at the screen's edges when hurt, and a steady warning when nearly down. */
  private edges(ctx: DrawContext, W: number, H: number): void {
    const p = this.play.yard.player.health, low = Math.max(0, 0.35 - p.hp / p.max) / 0.35;
    const k = Math.min(1, this.play.hurt * 0.75 + low * 0.45);
    if (k <= 0.01 || this.play.over) return;
    const d = 150, c = 0xd02a1c;
    ctx.sprite("fade", W / 2, d / 2, { sx: W / 4, sy: d / 64, tint: c, alpha: k * 0.62 });
    ctx.sprite("fade", W / 2, H - d / 2, { sx: W / 4, sy: -d / 64, tint: c, alpha: k * 0.62 });
    ctx.sprite("ramp", W - d / 2, H / 2, { sx: d / 64, sy: H / 4, tint: c, alpha: k * 0.62 });
    ctx.sprite("ramp", d / 2, H / 2, { sx: -d / 64, sy: H / 4, tint: c, alpha: k * 0.62 });
  }

  /** Health over the sentries, hit marks, and arrows to watchers off screen. */
  private overYard(ctx: DrawContext, W: number, H: number): void {
    const play = this.play, y = play.yard, scene = this.scene!;
    for (const s of y.sentries) {
      if (s.state === "dead" || !y.fog.isVisible(s.col, s.row)) {
        if (s.state === "alert" && y.alive) this.arrow(ctx, play.screenOf(s.x, s.y, s.z + 24), W, H);
        continue;
      }
      const [lx, ly] = play.screenOf(s.x, s.y, s.z + 66), p = scene.toUI(lx, ly);
      if (s.state === "alert") this.arrow(ctx, play.screenOf(s.x, s.y, s.z + 24), W, H);
      const hp = s.health.hp / s.health.max, ar = s.health.armour / Math.max(1, s.health.maxArmour);
      if (hp >= 1 && ar >= 1 && s.state !== "alert") continue;
      const w = 46, x = p.x - w / 2;
      ctx.rect(x - 2, p.y - 2, w + 4, 9, INK, 0.78);
      ctx.rect(x, p.y, w * hp, 5, s.state === "alert" ? 0xff5a40 : 0xffa070);
      ctx.rect(x, p.y, w * ar, 2, 0x8fd2ff);
    }
    const hit = play.hitMark;
    if (hit > 0) {
      const [lx, ly] = play.screenOf(play.hitAt.x, play.hitAt.y, play.hitAt.z), p = scene.toUI(lx, ly), r0 = 6 + (1 - hit) * 5, r1 = r0 + 7, c = play.hitKill ? RED : 0xffffff;
      for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) ctx.quad([p.x + sx * r0, p.y + sy * r0 - 1, p.x + sx * r0 + 1, p.y + sy * r0 + 1, p.x + sx * r1 + 1, p.y + sy * r1 + 1, p.x + sx * r1, p.y + sy * r1 - 1], c, Math.min(1, hit * 1.6));
    }
  }

  private arrow(ctx: DrawContext, at: [number, number], W: number, H: number): void {
    const p = this.scene!.toUI(at[0], at[1]), m = 46;
    if (p.x > 0 && p.x < W && p.y > 0 && p.y < H) return;
    const cx = W / 2, cy = H / 2, dx = p.x - cx, dy = p.y - cy, k = Math.min((cx - m) / Math.abs(dx || 1e-6), (cy - m) / Math.abs(dy || 1e-6));
    const x = cx + dx * k, y = cy + dy * k, l = Math.hypot(dx, dy) || 1, ux = dx / l, uy = dy / l, a = 0.6 + 0.4 * Math.sin(this.t * 10);
    ctx.quad([x + ux * 14, y + uy * 14, x - ux * 6 - uy * 11, y - uy * 6 + ux * 11, x, y, x - ux * 6 + uy * 11, y - uy * 6 - ux * 11], 0xff5a40, a);
  }

  /** What has been explored, the sentries seen, the operative and the way it aims. */
  private tacticalMap(ctx: DrawContext, L: ReturnType<Hud["layout"]>): void {
    const y = this.play.yard, cs = L.cs, mx = L.map.x, my = L.map.y;
    panel(ctx, { x: mx - 6, y: my - 6, w: L.map.w + 12, h: L.map.h + 12 }, LINE);
    for (let r = 0; r < y.rows; r++) {
      for (let c = 0; c < y.cols; c++) {
        if (!y.fog.isExplored(c, r)) continue;
        const t = y.map.get(c, r), lv = levelsOf(t), seen = y.fog.isVisible(c, r);
        const col = t === BARREL ? 0xe0503a : lv === 2 ? (t === WALL ? 0xa9b6c1 : 0xb06f58) : lv === 1 ? (t === PAD ? 0x7f8f9c : 0xb99463) : seen ? 0x3f5466 : 0x26323d;
        ctx.rect(mx + c * cs, my + r * cs, cs, cs, col, seen ? 1 : 0.62);
      }
    }
    for (const s of y.sentries) {
      if (!y.fog.isExplored(s.col, s.row)) continue;
      const x = mx + (s.x / CELL) * cs, yy = my + (s.y / CELL) * cs, c = s.state === "dead" ? 0x5a6670 : s.state === "alert" ? 0xff4a32 : 0xffa070;
      ctx.rect(x - 4.5, yy - 4.5, 9, 9, INK, 0.8);
      ctx.rect(x - 3, yy - 3, 6, 6, c);
      if (s.state !== "dead") ctx.quad([x, yy - 1, x + Math.cos(s.facing) * 9, yy + Math.sin(s.facing) * 9, x + Math.cos(s.facing) * 9 + 1, yy + Math.sin(s.facing) * 9 + 1, x + 1, yy], c, 0.9);
    }
    const p = y.player, px = mx + (p.x / CELL) * cs, py = my + (p.y / CELL) * cs, c = Math.cos(p.aim), s = Math.sin(p.aim);
    ctx.quad([px + c * 8, py + s * 8, px - c * 4 - s * 5, py - s * 4 + c * 5, px - c * 1.5, py - s * 1.5, px - c * 4 + s * 5, py - s * 4 - c * 5], ICE);
  }

  /** The touch buttons, and what each thumb does, said where it rests. */
  private renderTouch(ctx: DrawContext, L: ReturnType<Hud["layout"]>): void {
    const play = this.play;
    const scene = this.scene!;
    if (play.over) return;
    const y = play.yard;
    const f = (size: number, weight = 700) => ({ ...UI_FONT, size: L.text(size), weight });
    const label = (b: Box, s: string, color: number) => ctx.text(s, b.x + b.w / 2, b.y + b.h - L.text(12) * 1.5, { align: "center", color, font: f(12) });
    panel(ctx, L.pause, LINE);
    const p = L.pause;
    ctx.rect(p.x + p.w / 2 - 9, p.y + p.h / 2 - 10, 6, 20, TEXT);
    ctx.rect(p.x + p.w / 2 + 3, p.y + p.h / 2 - 10, 6, 20, TEXT);
    panel(ctx, L.grenade, y.grenades > 0 ? 0xb9d08f : LINE, play.grenadeAiming);
    ctx.sprite("icon.grenade", L.grenade.x + L.grenade.w / 2, L.grenade.y + L.grenade.h * 0.34, { tint: y.grenades > 0 ? 0xb9d08f : 0x53636f, sx: 1.3, sy: 1.3 });
    label(L.grenade, "GRENADE", y.grenades > 0 ? TEXT : 0x7e8f9c);
    panel(ctx, L.reload, AMBER, y.gun.reloading);
    ctx.sprite(y.gun.def.id === "rifle" ? "icon.rifle" : "icon.shotgun", L.reload.x + L.reload.w / 2, L.reload.y + L.reload.h * 0.34, { tint: 0xc6d4df, sx: 0.62, sy: 0.62 });
    label(L.reload, "RELOAD", y.gun.reloading ? AMBER : TEXT);
    scene.reportTarget("Pause", p.x, p.y, p.w, p.h);
    scene.reportTarget("Swap weapon", L.weapon.x, L.weapon.y, L.weapon.w, L.weapon.h);
    scene.reportTarget("Grenade", L.grenade.x, L.grenade.y, L.grenade.w, L.grenade.h);
    scene.reportTarget("Reload", L.reload.x, L.reload.y, L.reload.w, L.reload.h);
    // Under each resting stick, until a thumb takes it.
    const rest = (i: number, fx: number, s: string) => {
      if (!play.stickHeld(i)) ctx.text(s, L.W * fx, L.H * 0.8 + 62, { align: "center", color: 0xc3d0da, shadow: INK, font: f(12, 600) });
    };
    rest(0, 0.14, "MOVE");
    rest(1, 0.86, play.grenadeAiming ? "AIM THE THROW" : "AIM · PUSH TO FIRE");
  }
}

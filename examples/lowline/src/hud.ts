// Lowline's HUD: the title, the desktop layout, the touch layout, the city map and the result
// cards. Every group hangs off its own screen edge and stays inside the safe area.
import { Node2D, type DrawContext } from "@blackiron-studio/engine/scene";
import { SIZE, XS, YS, buildings, distance, guide } from "./city.ts";
import { C, mix, text, textSize, withTextFloor } from "./presentation.ts";
import type { LowlineScene } from "./main.ts";

/** A HUD card: soft shadow, deep translucent glass, a hairline border and an accent edge. */
function panel(ctx: DrawContext, x: number, y: number, w: number, h: number, accent = 0, alpha = 0.88) {
  ctx.sprite("ll.ui.shadow", x + w / 2, y + h / 2 + 5, { sx: (w + 16) / 36, sy: (h + 16) / 36, alpha: 0.55 });
  ctx.rect(x, y, w, h, C.ink, alpha);
  ctx.sprite("ll.ui.fadeV", x, y, { ox: 0, oy: 0, sx: w / 8, sy: Math.min(h, 60) / 64, tint: 0x3a5478, alpha: 0.28 });
  ctx.frame(x, y, w, h, 0xffffff, 0.09, 1);
  ctx.rect(x, y, w, 1, 0xffffff, 0.12);
  if (accent) ctx.rect(x, y, 3, h, accent);
}
/** The big amber call-to-action button. */
function button(ctx: DrawContext, x: number, y: number, w: number, h: number, label: string) {
  ctx.sprite("ll.ui.shadow", x + w / 2, y + h / 2 + 4, { sx: (w + 20) / 36, sy: (h + 16) / 36, alpha: 0.6 });
  ctx.rect(x, y, w, h, C.gold);
  ctx.sprite("ll.ui.fadeV", x, y, { ox: 0, oy: 0, sx: w / 8, sy: h / 64, tint: 0xffffff, alpha: 0.35 });
  ctx.rect(x, y + h - 2, w, 2, 0xa86a22);
  text(ctx, label, x + w / 2, y + h / 2 - 9, 15, C.ink, "center", 900);
}
function keycap(ctx: DrawContext, label: string, x: number, y: number, size = 10): number {
  const w = Math.max(18, label.length * size * 0.66 + 10);
  ctx.rect(x, y, w, size + 9, 0xffffff, 0.08);
  ctx.frame(x, y, w, size + 9, 0xffffff, 0.22, 1);
  text(ctx, label, x + w / 2, y + 4, size, C.paper, "center", 800);
  return w;
}
function hints(ctx: DrawContext, items: [string, string][], x: number, y: number, size = 10, align: "left" | "center" = "left") {
  const widths = items.map(([k, l]) => Math.max(18, k.length * size * 0.66 + 10) + 7 + ctx.measure(l, 1, 0, { family: "Arial", size, weight: 700 }) + 22);
  let cx = align === "center" ? x - widths.reduce((a, b) => a + b, 0) / 2 : x;
  items.forEach(([k, l], i) => {
    const w = keycap(ctx, k, cx, y, size);
    text(ctx, l, cx + w + 7, y + 4, size, C.muted, "left", 700);
    cx += widths[i];
  });
}
/** A view of `ctx` that offsets every positioned draw, for anchoring HUD groups to screen edges. */
function shift(ctx: DrawContext, dx: number, dy: number): DrawContext {
  if (dx === 0 && dy === 0) return ctx;
  return new Proxy(ctx, {
    get(target, prop, receiver) {
      if (prop === "sprite") return (n: string, x = 0, y = 0, o?: object) => target.sprite(n, x + dx, y + dy, o);
      if (prop === "rect") return (x: number, y: number, w: number, h: number, c: number, a?: number, add?: boolean) => target.rect(x + dx, y + dy, w, h, c, a, add);
      if (prop === "frame") return (x: number, y: number, w: number, h: number, c: number, a?: number, t?: number) => target.frame(x + dx, y + dy, w, h, c, a, t);
      if (prop === "text") return (t: string, x: number, y: number, o?: object) => target.text(t, x + dx, y + dy, o);
      if (prop === "clip") return (x: number, y: number, w: number, h: number) => target.clip(x + dx, y + dy, w, h);
      const v = Reflect.get(target, prop, receiver);
      return typeof v === "function" ? v.bind(target) : v;
    },
  });
}
interface Hit {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
}
export const ACTION = { collect: "COLLECT", deliver: "DELIVER", exit: "EXIT", enter: "ENTER", "": "" } as const;
/** `s` broken into lines no wider than `maxW` units. */
function wrap(ctx: DrawContext, s: string, maxW: number, size: number, weight: number): string[] {
  const lines: string[] = [];
  let line = "";
  for (const word of s.split(" ")) {
    const next = line ? line + " " + word : word;
    if (line && ctx.measure(next, 1, 0, { family: "Arial", size, weight }) > maxW) {
      lines.push(line);
      line = word;
    } else line = next;
  }
  if (line) lines.push(line);
  return lines;
}
export class LowlineHUD extends Node2D {
  t = 0;
  /** Fades the picture up after a cut, from 1 to 0. */
  cut = 0;
  /** Seconds the key help still shows; a new way of moving brings it back. */
  private help = 11;
  private wasDriving = false;
  private banner = { head: "", sub: "", color: C.gold, t: 9 };
  /** A headline across the middle of the screen, for a moment that matters. */
  show(head: string, sub: string, color: number) {
    this.banner = { head, sub, color, t: head ? 0 : 9 };
  }
  /** Tap targets from the last frame, in UI units. */
  private hits: Hit[] = [];
  /** The tap targets drawn last frame (for tests). */
  get targets(): readonly Hit[] {
    return this.hits;
  }
  constructor(readonly game: LowlineScene) {
    super();
  }
  /**
   * Phones, tablets and windows smaller than the 1280 x 720 design get the touch layout: the map,
   * speed and health in one card top left, the bottom corners left free for the thumbs.
   */
  get adaptive(): boolean {
    const g = this.game;
    return g.pad.active || g.uiWidth < 1280 || g.uiHeight < 720;
  }
  override update(dt: number) {
    this.t += dt;
    const r = this.game.run;
    if (r.phase === "paused") return;
    this.cut = Math.max(0, this.cut - dt * 2.2);
    this.banner.t += dt;
    if (!!r.vehicle !== this.wasDriving) {
      this.wasDriving = !!r.vehicle;
      this.help = Math.max(this.help, 7);
    }
    if (r.phase === "playing") this.help = Math.max(0, this.help - dt);
  }
  hitAt(x: number, y: number): string | undefined {
    for (let i = this.hits.length - 1; i >= 0; i--) {
      const h = this.hits[i];
      if (x >= h.x && x < h.x + h.w && y >= h.y && y < h.y + h.h) return h.id;
    }
  }
  private hit(id: string, x: number, y: number, w: number, h: number) {
    this.hits.push({ id, x, y, w, h });
  }
  /** The city drawn `w` units wide with its top left corner at x, y. */
  private mapBody(ctx: DrawContext, x: number, y: number, w: number, large = false) {
    const g = this.game,
      r = g.run,
      h = (w * SIZE.h) / SIZE.w,
      k = w / SIZE.w;
    ctx.rect(x, y, w, h, 0x0d2536);
    ctx.rect(x + 140 * k, y + 140 * k, 2188 * k, 1868 * k, 0x1c2431);
    for (const rx of XS) ctx.rect(x + (rx - 56) * k, y + 140 * k, 112 * k, 1868 * k, 0x5d6a80);
    for (const ry of YS) ctx.rect(x + 140 * k, y + (ry - 56) * k, 2188 * k, 112 * k, 0x5d6a80);
    for (const b of buildings) ctx.rect(x + b.x * k, y + b.y * k, b.w * k, b.h * k, 0x323d4f);
    ctx.rect(x + 812 * k, y + 812 * k, 336 * k, 336 * k, 0x2f6b52);
    ctx.rect(x + 1506 * k, y, 14 * k, h, 0x0d131d, 0.75);
    // The way there, in the marker's own amber.
    if (r.marked && r.mission !== 2 && r.phase !== "title") {
      const p = guide(r.position, r.objective);
      for (let i = 0; i + 1 < p.length; i++) {
        const x0 = Math.min(p[i].x, p[i + 1].x),
          y0 = Math.min(p[i].y, p[i + 1].y);
        ctx.rect(x + x0 * k - 1.2, y + y0 * k - 1.2, Math.abs(p[i].x - p[i + 1].x) * k + 2.4, Math.abs(p[i].y - p[i + 1].y) * k + 2.4, C.gold, 0.9);
      }
    }
        ctx.clip(x, y, w, h);
    if (r.heat > 0)
      for (const car of r.cars) {
        if (car.kind !== "police") continue;
        // How far that patrol can see.
        ctx.sprite("__disc", x + car.motor.x * k, y + car.motor.y * k, { sx: (450 * k) / 16, sy: (450 * k) / 16, tint: r.seen ? C.coral : 0x5a8dff, alpha: 0.13 });
        ctx.sprite("ll.fx.dot", x + car.motor.x * k, y + car.motor.y * k, { sx: 0.9, sy: 0.9, tint: mix(0x5a8dff, C.coral, g.mood.wave(1.2)) });
      }
    if (r.marked) {
      const goal = r.objective,
        u = g.calm ? 0.4 : (this.t * 1.2) % 1,
        pulse = 1 + u * 1.6;
      ctx.sprite("__ring", x + goal.x * k, y + goal.y * k, { sx: pulse * 0.32, sy: pulse * 0.32, tint: C.gold, alpha: 1 - u });
      ctx.sprite("ll.fx.dot", x + goal.x * k, y + goal.y * k, { sx: 1, sy: 1, tint: C.gold });
    }
    const heading = r.vehicle ? r.vehicle.motor.angle : r.angle;
    ctx.sprite("ll.ui.arrow", x + r.position.x * k, y + r.position.y * k, { rot: heading, sx: 0.85, sy: 0.85, tint: C.mint });
    ctx.unclip();
    if (large) {
      const tag = (label: string, wx: number, wy: number, color = 0xdbe4ee, size = 11) => text(ctx, label, x + wx * k, y + wy * k, size, color, "center", 800);
      tag("NORTH QUAY", 980, 238, C.ink);
      tag("PALM BOULEVARD", 980, 1198, C.ink);
      tag("THE LOWLINE", 980, 1678, C.ink);
      tag("PARK", 980, 958);
      tag("RECORDS", 1420, 400);
      tag("GRAND HOTEL", 1910, 540);
      tag("NIGHT MARKET", 458, 1440);
      tag("PIER 09", 2250, 1590, C.gold);
    }
    ctx.frame(x, y, w, h, 0xffffff, 0.12, 1);
  }
  /** The desktop minimap (top right), or the large city map in the middle of the screen. */
  private map(screen: DrawContext, large: boolean) {
    const g = this.game,
      W = g.uiWidth,
      H = g.uiHeight,
      [it, ir, ib, il] = g.uiInsets,
      dx = large ? (W - 1280) / 2 : 0,
      dy = large ? (H - 720) / 2 : H - 720,
      ctx = shift(screen, dx, dy),
      // On a screen smaller than the 1280 x 720 design the city map shrinks to fit, centred in the safe area.
      fit = large && (W < 1280 || H < 720),
      fitW = Math.min(640, W - il - ir - 60, ((H - it - ib - 90) * SIZE.w) / SIZE.h),
      w = fit ? fitW : large ? 640 : 216,
      h = (w * SIZE.h) / SIZE.w,
      x = fit ? il + (W - il - ir - w) / 2 - dx : large ? 320 : 38,
      y = fit ? it + (H - it - ib - h - 30) / 2 - dy : large ? 115 : 468,
      touch = g.pad.active;
    panel(ctx, x - 10, y - 10, w + 20, h + 40, 0, 0.94);
    this.mapBody(ctx, x, y, w, large);
    if (large) text(ctx, "CITY MAP", x, y + h + 9, 11, C.paper, "left", 800);
    else {
      const hp = this.game.run.health / 100;
      text(ctx, "HP", x, y + h + 9, 11, C.muted, "left", 800);
      ctx.rect(x + 22, y + h + 13, 86, 5, 0x26364a);
      ctx.rect(x + 22, y + h + 13, 86 * hp, 5, hp < 0.3 ? C.coral : C.mint);
    }
    text(ctx, large ? (touch ? "TAP TO CLOSE" : "M CLOSE") : "M EXPAND", x + w, y + h + 9, 11, C.muted, "right", 700);
  }
  private stars(ctx: DrawContext, heat: number, x: number, y: number) {
    for (let i = 0; i < 3; i++) {
      const on = i < heat,
        k = this.game.mood.wave(1.2, i);
      if (on) ctx.sprite("ll.fx.glow", x + i * 22, y, { sx: 0.5, sy: 0.5, tint: C.coral, alpha: 0.3 + k * 0.3, additive: true });
      ctx.sprite(on ? "ll.ui.star" : "ll.ui.starline", x + i * 22, y, { tint: on ? mix(C.coral, 0xffb0a0, k) : 0x5d6f80 });
    }
  }
  /** The wordmark as neon tube: a halo that breathes, and an L that never quite holds. */
  private wordmark(ctx: DrawContext, x: number, y: number, size: number) {
    const calm = this.game.calm,
      bad = !calm && Math.sin(this.t * 2.3) + Math.sin(this.t * 5.9) > 1.55 && Math.sin(this.t * 16) > 0,
      lh = size * 0.92;
    ctx.sprite("ll.fx.glow", x + size, y + lh * 1.6, { sx: size / 11, sy: size / 26, tint: C.pink, alpha: 0.3 + 0.05 * Math.sin(this.t * 2), additive: true });
    for (const [word, dy, color] of [["LOW", 0, C.paper], ["LINE", lh, C.gold]] as const) {
      text(ctx, word, x + size * 0.03, y + dy + size * 0.05, size, 0x05070f, "left", 900, 0.7);
      const on = word === "LINE" && bad ? 0.45 : 1;
      text(ctx, word, x, y + dy, size, mix(0x3a2f2a, color, on), "left", 900);
    }
    const uy = y + lh * 2 + size * 0.17;
    ctx.sprite("ll.fx.glow", x + size, uy, { sx: size / 22, sy: 0.3, tint: C.pink, alpha: 0.7, additive: true });
    ctx.rect(x + 4, uy, size * 2.1, 3, C.pink);
    ctx.rect(x + 12 + size * 2.1, uy, size * 0.2, 3, C.cyan);
  }
  private title(screen: DrawContext) {
    const g = this.game,
      W = g.uiWidth,
      H = g.uiHeight,
      touch = g.pad.active,
      [it, ir, ib, il] = g.uiInsets,
      // A phone held sideways gets the same card, packed to fit.
      small = this.adaptive && H < 600,
      x = small ? 50 : 82,
      size = small ? 92 : 138,
      y = small ? 216 : 396,
      by = y + (small ? 94 : 98),
      bh = Math.max(54, g.tapSize),
      top = small ? it + Math.max(10, (H - it - ib - by - bh - 48) / 2) : (H - 720) / 2,
      ctx = shift(screen, il + x, top),
      pulse = 0.5 + Math.sin(this.t * 3) * 0.5;
    screen.sprite("ll.ui.fadeH", 0, 0, { ox: 0, oy: 0, sx: 760 / 64, sy: H / 8, tint: 0x070c17, alpha: 0.94 });
    screen.sprite("ll.ui.fadeV", 0, H, { ox: 0, oy: 0, sx: W / 8, sy: -200 / 64, tint: 0x070c17, alpha: 0.8 });
    this.wordmark(ctx, -6, small ? 14 : 96, size);
    text(ctx, "ONE CITY. ONE LAST DISPATCH.", 0, y, 14, C.mint, "left", 800);
    text(ctx, "Borrow a ride. Collect the archive.", 0, y + 28, 18, C.paper, "left", 600);
    text(ctx, "Shake the patrols. Make the waterfront.", 0, y + 54, 18, C.paper, "left", 600);
    ctx.sprite("ll.fx.glow", 170, by + bh / 2, { sx: 6.5, sy: 1.6, tint: C.gold, alpha: 0.18 + pulse * 0.18, additive: true });
    button(ctx, 0, by, 340, bh, "TAKE THE WHEEL");
    text(ctx, "→", 302 + pulse * 4, by + bh / 2 - 11, 20, C.ink, "center", 900);
    this.hit("start", il + x, top + by, 340, bh);
    if (touch) text(ctx, "LEFT THUMB STEERS  ·  RIGHT THUMB DRIVES", 0, by + bh + 18, 12, C.muted, "left", 800);
    else hints(ctx, [["ENTER", "START"], ["WASD", "MOVE / DRIVE"], ["E", "GET IN"]], 0, by + bh + 18, 11);
    // The tagline, only where it clears the card.
    const right = W - ir - (small ? 24 : 42),
      line = "THE CITY DOESN’T WAIT.",
      foot = H - ib - (small ? 36 : 48);
    if (right - screen.measure(line, 1, 0, { family: "Arial", size: 24, weight: 900 }) > il + x + 400) {
      text(screen, line, right, foot - 34, 24, C.paper, "right", 900);
      text(screen, "NORTH QUAY  ·  23:47  ·  14°C", right, foot, 12, C.muted, "right", 800);
    }
  }
  override render(screen: DrawContext) {
    this.hits = [];
    withTextFloor(this.game.textFloor, () => this.draw(screen));
    if (this.cut > 0) screen.rect(0, 0, this.game.uiWidth, this.game.uiHeight, 0x03050a, this.cut);
    // The HUD draws its own buttons; report them so `blackiron screens` measures them too.
    for (const h of this.hits) this.game.reportTarget(h.id, h.x, h.y, h.w, h.h);
    // The stick never steals a touch aimed at the HUD.
    this.game.pad.blocked = this.hits;
  }
  private draw(screen: DrawContext) {
    const g = this.game,
      r = g.run,
      W = g.uiWidth,
      H = g.uiHeight;
    // A soft vignette frame keeps the HUD legible over bright streets.
    screen.sprite("ll.ui.fadeV", 0, 0, { ox: 0, oy: 0, sx: W / 8, sy: 130 / 64, tint: 0x050a14, alpha: 0.45 });
    screen.sprite("ll.ui.fadeV", 0, H, { ox: 0, oy: 0, sx: W / 8, sy: -170 / 64, tint: 0x050a14, alpha: 0.55 });
    if (r.phase === "title") return this.title(screen);
    const over = r.phase === "won" || r.phase === "lost";
    if (this.adaptive) return this.touchHud(screen, over);
    // The HUD is designed at 1280 x 720; each group is anchored to its own screen edge.
    const tr = shift(screen, W - 1280, 0),
      tc = shift(screen, (W - 1280) / 2, 0),
      br = shift(screen, W - 1280, H - 720),
      bc = shift(screen, (W - 1280) / 2, H - 720),
      cc = shift(screen, (W - 1280) / 2, (H - 720) / 2);
    if (!over) this.driving(screen, tr, tc, br, bc, W, H);
    if (r.phase === "paused" || r.phase === "won" || r.phase === "lost") {
      this.modal(screen, cc);
      button(cc, 455, 441, 370, 55, r.phase === "won" ? "KEEP EXPLORING" : r.phase === "lost" ? "TRY AGAIN" : "BACK TO THE CITY");
      this.hit("main", (W - 1280) / 2 + 455, (H - 720) / 2 + 441, 370, 55);
      hints(cc, [["ENTER", "CONTINUE"], ["R", "NEW DISPATCH"]], 640, 520, 11, "center");
      if (r.phase === "paused") hints(cc, [["F", "REDUCED MOTION, NO FLASHING: " + (this.game.calm ? "ON" : "OFF")]], 640, 552, 11, "center");
    }
  }
  /** Everything a driver needs, each group on its own edge. */
  private driving(screen: DrawContext, tr: DrawContext, tc: DrawContext, br: DrawContext, bc: DrawContext, W: number, H: number) {
    const g = this.game,
      r = g.run,
      ctx = screen;
    // What to do now, top left.
    const tag = r.freeRoam ? "FREE ROAM" : "DISPATCH  " + Math.min(r.mission + 1, 4) + " / 4";
    ctx.sprite("ll.ui.fadeH", 0, 18, { ox: 0, oy: 0, sx: 540 / 64, sy: 100 / 8, tint: 0x070c17, alpha: 0.86 });
    ctx.rect(28, 28, 4, 80, r.heat ? C.coral : C.gold);
    text(ctx, tag, 46, 28, 12, r.heat ? C.coral : C.gold, "left", 800);
    if (!r.freeRoam) for (let i = 0; i < 4; i++) ctx.rect(154 + i * 22, 33, 17, 4, i < r.mission ? C.mint : i === r.mission ? C.gold : 0x3a4c62);
    text(ctx, r.objectiveText, 45, 46, 27, C.paper, "left", 900);
    text(ctx, this.detail(false), 46, 84, 14, 0xb9c6d3, "left", 600);
    // Wanted level and cash, top right.
    tr.sprite("ll.ui.fadeH", 1280, 18, { ox: 0, oy: 0, sx: -330 / 64, sy: 66 / 8, tint: 0x070c17, alpha: 0.86 });
    this.stars(tr, r.heat, 1196, 38);
    text(tr, r.heat ? "PURSUIT ACTIVE" : "OFF THE RADAR", 1170, 31, 12, r.heat ? C.coral : C.mint, "right", 800);
    text(tr, "$" + r.cash.toLocaleString("en-US"), 1250, 52, 21, C.paper, "right", 900);
    this.map(screen, false);
    if (r.vehicle) this.gauge(br, r.vehicle.motor.speed);
    if (this.help > 0 && !g.mapOpen) {
      const keys: [string, string][] = r.vehicle ? [["WASD", "DRIVE"], ["SPACE", "HANDBRAKE"], ["H", "HORN"], ["E", "GET OUT"]] : [["WASD", "WALK"], ["SHIFT", "RUN"], ["E", "GET IN"], ["ESC", "PAUSE"]];
      const fade = Math.min(1, this.help);
      screen.alpha *= fade;
      hints(bc, keys, 650, 678, 11, "center");
      screen.alpha /= fade;
    }
    if (r.heat) {
      this.sirens(screen, W, H);
      this.hunt(tc, 440, 28, 400);
    }
    if (r.noticeTime > 0 && (r.mission !== 0 || !!r.heat || r.touch) && this.banner.t > 1.8) {
      const a = Math.min(1, r.noticeTime * 2);
      bc.sprite("ll.ui.shadow", 640, 622, { sx: 660 / 36, sy: 60 / 36, alpha: 0.75 * a });
      text(bc, r.notice, 640, 613, 15, C.paper, "center", 700, a);
    }
    if (r.marked && r.mission !== 2) {
      const { x: sx, y: sy } = g.toUI(...g.camera.worldToScreen(r.objective.x, r.objective.y));
      if (sx < 40 || sx > W - 40 || sy < 60 || sy > H - 60) {
        // Along the screen's edge, clear of the corners the HUD keeps.
        const x = Math.max(70, Math.min(W - 70, sx));
        this.pointer(ctx, sx, sy, x, Math.max(x < 540 ? 150 : 116, Math.min(x < 320 ? H - 300 : x > W - 220 ? H - 220 : H - 80, sy)));
      }
    }
    this.prompt(screen);
    this.headline(screen, W, H);
    if (g.mapOpen) {
      screen.rect(0, 0, W, H, 0x050a14, 0.55);
      this.map(ctx, true);
    }
  }
  /** The speedometer: a dark glass dial, bottom right, only behind the wheel. */
  private gauge(br: DrawContext, v: number) {
    const speed = Math.abs(v) * 0.28,
      frac = Math.min(1, speed / 95),
      cx = 1172,
      cy = 622;
    br.sprite("ll.fx.shadow", cx, cy, { sx: 6.6, sy: 6.6, tint: 0x070c17, alpha: 0.85 });
    br.sprite("ll.ui.gauge", cx, cy);
    for (let i = 0; i < 34; i++) {
      const u = (i + 0.5) / 34,
        a = Math.PI * (0.75 + 1.5 * u),
        on = u < frac;
      br.sprite("ll.ui.seg", cx + Math.cos(a) * 59, cy + Math.sin(a) * 59, { rot: a + Math.PI / 2, sx: 0.6, sy: 0.9, tint: on ? mix(C.gold, C.coral, Math.max(0, (u - 0.6) / 0.4)) : 0x2a3a50, alpha: on ? 1 : 0.7 });
    }
    const na = Math.PI * (0.75 + 1.5 * frac);
    if (frac > 0.01) br.sprite("ll.fx.glow", cx + Math.cos(na) * 59, cy + Math.sin(na) * 59, { sx: 0.5, sy: 0.5, tint: C.gold, alpha: 0.9, additive: true });
    text(br, String(Math.round(speed)), cx, cy - 21, 38, C.paper, "center", 900);
    text(br, "KM/H", cx, cy + 20, 11, C.muted, "center", 800);
    text(br, v < -4 ? "R" : speed < 1 ? "N" : String(Math.min(5, 1 + Math.floor(Math.abs(v) / 68))), cx, cy + 40, 16, v < -4 ? C.coral : C.mint, "center", 900);
  }
  /** Whether they can see you, and how long until they give up or box you in. */
  private hunt(ctx: DrawContext, x: number, y: number, w: number) {
    const r = this.game.run,
      stuck = r.busted > 0,
      color = stuck || r.seen ? C.coral : C.mint,
      left = Math.max(0, Math.ceil(8 - r.escape));
    ctx.sprite("ll.ui.shadow", x + w / 2, y + 25, { sx: (w + 40) / 36, sy: 74 / 36, tint: 0x070c17, alpha: 0.9 });
    text(ctx, stuck ? "BLOCKED  /  GET MOVING" : r.seen ? "SPOTTED  /  BREAK LINE OF SIGHT" : "HIDDEN  /  STAY OUT OF SIGHT  " + left + "s", x + w / 2, y + 8, 14, color, "center", 900, stuck ? 0.6 + 0.4 * this.game.mood.wave(1.5) : 1);
    ctx.rect(x + 20, y + 33, w - 40, 6, 0x26364a);
    ctx.rect(x + 20, y + 33, (w - 40) * (stuck ? r.busted / 5 : r.escape / 8), 6, stuck ? C.coral : C.mint);
  }
  /** The key to press, floating over the thing it works on. */
  private prompt(screen: DrawContext) {
    const g = this.game,
      r = g.run,
      act = r.context;
    if (!act || act === "exit" || r.phase !== "playing" || g.pad.active) return;
    let at: { x: number; y: number } = r.objective;
    if (act === "enter") at = r.reach!.motor;
    const { x, y } = g.toUI(...g.camera.worldToScreen(at.x, at.y)),
      label = ACTION[act],
      w = 40 + screen.measure(label, 1, 0, { family: "Arial", size: 15, weight: 900 }) + 18,
      py = y - 98 + Math.sin(this.t * 4) * 3;
    screen.sprite("ll.ui.shadow", x, py + 18, { sx: (w + 14) / 36, sy: 48 / 36, alpha: 0.6 });
    screen.rect(x - w / 2, py, w, 34, C.ink, 0.94);
    screen.rect(x - w / 2, py, 34, 34, C.gold);
    text(screen, "E", x - w / 2 + 17, py + 8, 17, C.ink, "center", 900);
    text(screen, label, x - w / 2 + 44, py + 9, 15, C.paper, "left", 900);
  }
  private headline(screen: DrawContext, W: number, H: number) {
    const b = this.banner;
    if (b.t > 2) return;
    const calm = this.game.calm,
      inn = calm ? 1 : Math.min(1, b.t / 0.22),
      out = Math.min(1, (2 - b.t) / 0.4),
      e = 1 - (1 - inn) ** 3,
      size = 60,
      y = H * (this.adaptive ? 0.26 : 0.17),
      a = out * e;
    screen.sprite("ll.ui.shadow", W / 2, y + size * 0.7, { sx: 620 / 36, sy: (size * 2.3) / 36, tint: 0x05070f, alpha: 0.62 * a });
    screen.rect(W / 2 - 190 * e, y + size * 1.02 + 4, 380 * e, 3, b.color, out);
    text(screen, b.head, W / 2 + (1 - e) * 120, y, size, b.color, "center", 900, a);
    text(screen, b.sub, W / 2 - (1 - e) * 80, y + size * 1.02 + 16, 15, C.paper, "center", 800, a);
  }
  /** What to do next, in the words of the controls in hand. */
  private detail(touch: boolean): string {
    const r = this.game.run;
    if (r.freeRoam && r.marked) {
      if (r.parcel) return touch ? "Avoid damage. Tap DELIVER at Records." : "Avoid damage. Press E at Northstar Records.";
      return touch ? "Tap COLLECT for a fragile delivery." : "Press E at the market for a fragile delivery.";
    }
    if (r.freeRoam) return touch ? "Drive any civilian car. Pause for a new dispatch." : "Drive any civilian car. H horn / R new dispatch.";
    return r.mission === 0
      ? touch
        ? "Walk to the amber coupe and tap ENTER."
        : "Walk to the amber coupe. Press E to enter."
      : r.mission === 1
        ? touch
          ? "Follow the amber marker. Tap COLLECT at Records."
          : "Follow the amber marker. Press E at Records."
        : r.mission === 2
          ? "Break sightlines for 8 seconds. Keep moving."
          : touch
            ? "Tap DELIVER at Pier 09 to finish the dispatch."
            : "Press E at Pier 09 to complete the dispatch.";
  }
  /** Red and blue light down both screen edges while the patrols are out. */
  private sirens(screen: DrawContext, W: number, H: number) {
    // They trade sides in time with the beacons; steady red left, blue right when motion is reduced.
    const w = this.game.mood.wave(0.83);
    for (const [x, ox, k] of [[0, 0, w], [W, 64, this.game.calm ? 0 : 1 - w]] as const) screen.sprite("ll.fx.glow", x, 0, { ox, oy: 0, sx: 4, sy: H / 32, tint: mix(0x2050ff, 0xff2030, k), alpha: 0.18, additive: true });
  }
  /** The distance badge at x, y pointing at an objective that is off screen at sx, sy. */
  private pointer(ctx: DrawContext, sx: number, sy: number, x: number, y: number) {
    const r = this.game.run,
      a = Math.atan2(sy - y, sx - x);
    ctx.sprite("ll.ui.shadow", x, y + 3, { sx: 70 / 36, sy: 40 / 36, alpha: 0.5 });
    ctx.rect(x - 30, y - 15, 60, 30, C.gold, 0.96);
    ctx.sprite("ll.ui.arrow", x + Math.cos(a) * 40, y + Math.sin(a) * 26, { rot: a, tint: C.gold });
    text(ctx, Math.round(distance(r.position, r.objective) / 10) + "m", x, y - 7, 13, C.ink, "center", 900);
  }
  /** The pause / won / lost card down to its one-line summary. */
  private modal(screen: DrawContext, cc: DrawContext) {
    const g = this.game,
      r = g.run,
      lost = r.phase === "lost",
      accent = lost ? C.coral : C.gold,
      W = g.uiWidth,
      H = g.uiHeight,
      secs = Math.floor(r.time - r.begun),
      clock = Math.floor(secs / 60) + ":" + String(secs % 60).padStart(2, "0");
    screen.rect(0, 0, W, H, 0x050a14, r.phase === "paused" ? 0.68 : 0.22);
    if (lost && r.busted > 0) this.sirens(screen, W, H);
    // A band of shade across the picture, the city still moving above and below.
    cc.sprite("ll.ui.shadow", 640, 385, { sx: 900 / 36, sy: 400 / 36, tint: 0x050a14, alpha: 0.9 });
    cc.sprite("ll.fx.glow", 640, 322, { sx: 9, sy: 0.6, tint: accent, alpha: 0.5, additive: true });
    text(cc, r.phase === "won" ? "DELIVERY CONFIRMED" : lost ? "DISPATCH INTERRUPTED" : "CITY ON HOLD", 640, 206, 13, C.mint, "center", 800);
    const head = r.phase === "won" ? "CLEAN GETAWAY" : lost ? (r.health <= 0 ? "OUT OF ACTION" : "BUSTED") : "PAUSED";
    text(cc, head, 643, 237, 66, 0x000000, "center", 900, 0.6);
    text(cc, head, 640, 234, 66, lost ? C.coral : C.paper, "center", 900);
    cc.rect(540, 321, 200, 3, accent);
    text(cc, r.phase === "won" ? "$2,400 earned in " + clock + ". The archive is safe." : lost ? "The city caught up. Try another route." : "Your ride will be here when you return.", 640, 345, 17, C.paper, "center", 600);
  }
  /** The HUD for thumbs: everything along the top, the bottom corners left to the stick and pedals. */
  private touchDriving(screen: DrawContext) {
    const g = this.game,
      r = g.run,
      W = g.uiWidth,
      H = g.uiHeight,
      touch = g.pad.active,
      tap = g.tapSize,
      [it, ir, ib, il] = g.uiInsets,
      compact = H < 600,
      m = compact ? 16 : 28,
      top = it + (compact ? 16 : 24),
      small = textSize(9);
    // One instrument card top left: the map, speed and health. Tap it for the city map.
    const mapW = compact ? 150 : 216,
      mapH = (mapW * SIZE.h) / SIZE.w,
      cx = il + m,
      cw = mapW + 20,
      rowY = top + 10 + mapH + 9,
      hpY = rowY + 31,
      ch = hpY + small + 9 - top,
      speed = r.vehicle ? Math.abs(r.vehicle.motor.speed) * 0.28 : 0;
    panel(screen, cx, top, cw, ch, 0, 0.94);
    this.mapBody(screen, cx + 10, top + 10, mapW);
    if (r.vehicle) {
      text(screen, String(Math.round(speed)).padStart(3, "0"), cx + 10, rowY, 24, C.paper, "left", 900);
      text(screen, "KM/H  " + (r.vehicle.motor.speed < 0 ? "R" : "D"), cx + cw - 10, rowY + 22 - small, 9, C.muted, "right", 800);
    } else text(screen, "ON FOOT", cx + 10, rowY + 5, 13, C.paper, "left", 800);
    const hp = "HP " + Math.round(r.health),
      bar = cx + 10 + screen.measure("HP 100", 1, 0, { family: "Arial", size: small, weight: 800 }) + 8,
      barW = cx + cw - 10 - bar;
    text(screen, hp, cx + 10, hpY, 9, C.muted, "left", 800);
    screen.rect(bar, hpY + small / 2 - 2, barW, 4, 0x26364a);
    screen.rect(bar, hpY + small / 2 - 2, (barW * r.health) / 100, 4, r.health < 30 ? C.coral : C.mint);
    this.hit("map", cx, top, cw, ch);
    // Pause.
    const px = cx + cw + 10,
      ps = Math.max(56, tap);
    panel(screen, px, top, ps, ps, C.gold);
    screen.rect(px + ps / 2 - 8, top + ps / 2 - 10, 6, 20, C.gold);
    screen.rect(px + ps / 2 + 4, top + ps / 2 - 10, 6, 20, C.gold);
    this.hit("pause", px, top, ps, ps);
    // Wanted level and cash, top right.
    const kx = W - ir - m - 244;
    panel(screen, kx, top, 244, 64, r.heat ? C.coral : C.mint);
    text(screen, r.heat ? "PURSUIT ACTIVE" : "OFF THE RADAR", kx + 18, top + 10, 11, r.heat ? C.coral : C.mint, "left", 800);
    this.stars(screen, r.heat, kx + 180, top + 20);
    text(screen, "$" + r.cash.toLocaleString("en-US"), kx + 18, top + 31, 20, C.paper, "left", 900);
    // Dispatch card, beside the map and short of the action button.
    const dx = px,
      dy = top + Math.max(64, ps) + 8,
      dw = Math.min(535, W - ir - (touch ? 176 : m) - dx),
      dh = compact ? 84 : 110,
      labelY = dy + (compact ? 10 : 16);
    panel(screen, dx, dy, dw, dh, C.mint);
    text(screen, r.freeRoam ? "FREE ROAM" : "DISPATCH  /  " + String(Math.min(r.mission + 1, 4)).padStart(2, "0"), dx + 20, labelY, 11, C.mint, "left", 800);
    if (!r.freeRoam)
      for (let i = 0; i < 4; i++) screen.rect(dx + dw - 22 - (4 - i) * 20, labelY + 5, 14, 4, i < r.mission ? C.mint : i === r.mission ? C.gold : 0x33465a);
    text(screen, r.objectiveText, dx + 20, dy + (compact ? 29 : 37), compact ? 20 : 24, C.paper, "left", 800);
    text(screen, this.detail(touch), dx + 20, dy + (compact ? 58 : 78), 13, C.muted, "left", 600);
    // Pursuit bar: between pause and cash where there is room, else under the dispatch card.
    if (r.heat) {
      const left = px + ps + 10,
        right = kx - 10,
        fits = right - left >= 220,
        bw = fits ? Math.min(400, right - left) : dw,
        bx = fits ? left + (right - left - bw) / 2 : dx,
        by = fits ? top : dy + dh + 8;
      this.hunt(screen, bx, by, bw);
      this.sirens(screen, W, H);
    }
    // Notices sit low between the thumbs, wrapped to the room there.
    if (r.noticeTime > 0 && (r.mission !== 0 || !!r.heat || r.touch)) {
      const a = Math.min(1, r.noticeTime * 2),
        left = il + (touch ? 240 : m),
        right = W - ir - (touch ? 300 : m),
        nw = Math.min(620, right - left),
        size = textSize(13),
        cut = r.notice.indexOf(" / "),
        head = cut < 0 ? "" : r.notice.slice(0, cut),
        body = wrap(screen, cut < 0 ? r.notice : r.notice.slice(cut + 3), nw - 32, size, 700),
        lines = head ? [head, ...body] : body,
        lh = size + 5,
        nh = lines.length * lh + 17,
        nx = left + (right - left - nw) / 2,
        ny = H - ib - 14 - nh;
      screen.sprite("ll.ui.shadow", nx + nw / 2, ny + nh / 2 + 1, { sx: (nw + 20) / 36, sy: (nh + 10) / 36, alpha: 0.5 * a });
      screen.rect(nx, ny, nw, nh, C.ink, 0.9 * a);
      screen.rect(nx, ny, nw, 1, C.gold, 0.6 * a);
      lines.forEach((line, i) => text(screen, line, nx + nw / 2, ny + 11 + i * lh, 13, head && i === 0 ? C.gold : C.paper, "center", head && i === 0 ? 800 : 700, a));
    }
    // The objective badge keeps to the open middle of the screen.
    if (r.marked && r.mission !== 2) {
      const { x: sx, y: sy } = g.toUI(...g.camera.worldToScreen(r.objective.x, r.objective.y)),
        x0 = cx + cw + 50,
        x1 = W - ir - (touch ? 320 : m + 50),
        x = Math.max(x0, Math.min(x1, sx)),
        // Under the dispatch card, or under the top row where the card has ended (tablets).
        y0 = x < dx + dw + 50 ? dy + dh + 40 : top + 64 + 40,
        y1 = H - ib - 130;
      if (sx < x0 - 25 || sx > x1 + 25 || sy < y0 - 25 || sy > y1 + 25) this.pointer(screen, sx, sy, x, Math.max(y0, Math.min(y1, sy)));
    }
    if (!compact) this.headline(screen, W, H);
  }
  /** On touch: the driving layout, with the map or a result card over it. */
  private touchHud(screen: DrawContext, over: boolean) {
    const g = this.game,
      r = g.run,
      W = g.uiWidth,
      H = g.uiHeight,
      tap = g.tapSize,
      [it, , ib] = g.uiInsets;
    if (!over) this.touchDriving(screen);
    if (g.mapOpen) {
      screen.rect(0, 0, W, H, 0x050a14, 0.7);
      this.map(screen, true);
    }
    if (r.phase === "paused" || r.phase === "won" || r.phase === "lost") {
      // Centred in the safe area, with buttons a finger can hit in place of the key hints.
      const ox = (W - 1280) / 2,
        oy = it + (H - it - ib - 720) / 2,
        cc = shift(screen, ox, oy),
        again = r.phase !== "lost",
        bh = Math.max(55, tap),
        by = again ? 400 : 430;
      this.modal(screen, cc);
      button(cc, 455, by, 370, bh, r.phase === "won" ? "KEEP EXPLORING" : r.phase === "lost" ? "TRY AGAIN" : "BACK TO THE CITY");
      this.hit("main", ox + 455, oy + by, 370, bh);
      if (again) {
        const sy = by + bh + 10,
          sh = Math.max(40, tap);
        cc.rect(455, sy, 370, sh, 0xffffff, 0.08);
        cc.frame(455, sy, 370, sh, 0xffffff, 0.3, 1);
        text(cc, "NEW DISPATCH", 640, sy + sh / 2 - textSize(13) / 2 - 1, 13, C.paper, "center", 900);
        this.hit("restart", ox + 455, oy + sy, 370, sh);
      }
    }
  }
}
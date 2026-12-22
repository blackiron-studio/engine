// The desktop HUD, title and menus, on the fixed 1280 x 720 layout. Phones and tablets draw theirs in
// touch.ts. Hit areas for the title, pause and settings screens live in main.ts and match these boxes.

import { type DrawContext, Node } from "@blackiron-studio/engine/scene";
import type { BreachScene } from "./main.ts";
import { RELAYS } from "./level.ts";
import { bearing, drawDamage, drawReticle, stroke } from "./overlay.ts";
import { P } from "./presentation.ts";
import { renderTouchHud } from "./touch.ts";

type Align = "left" | "center" | "right";

export class BreachHud extends Node {
  constructor(private readonly game: BreachScene) {
    super();
  }
  override render(ctx: DrawContext): void {
    const g = this.game;
    if (g.touchUI) {
      g.showSticks();
      return renderTouchHud(ctx, g);
    }
    if (g.state.phase === "title") this.title(ctx);
    else this.play(ctx);
    if (g.state.phase === "paused" || g.state.phase === "won" || g.state.phase === "lost") this.card(ctx);
    if (g.settingsOpen) this.settings(ctx);
    if (g.message) this.text(ctx, g.message, 640, 112, 12, P.orange, "center");
    if (g.showDiagnostics) this.diagnostics(ctx);
  }
  private text(ctx: DrawContext, value: string, x: number, y: number, size = 14, color = 0xe5ebdf, align: Align = "left", weight = 600, alpha = 1): void {
    ctx.text(value, x, y, { font: { family: "Arial", size, weight }, color, align, shadow: null, alpha });
  }
  /** Text over the world: a soft drop keeps it legible on bright deck. */
  private over(ctx: DrawContext, value: string, x: number, y: number, size = 14, color = 0xe5ebdf, align: Align = "left", weight = 700, alpha = 1): void {
    this.text(ctx, value, x + 1, y + 1.5, size, 0x000000, align, weight, alpha * 0.7);
    this.text(ctx, value, x, y, size, color, align, weight, alpha);
  }
  /** A dark band that fades out to one side, so a reading sits on the world without a box. */
  private shade(ctx: DrawContext, x: number, y: number, w: number, h: number, toRight: boolean, alpha = 0.6): void {
    for (let k = 0; k < 9; k++) {
      const cut = (w * k) / 9;
      ctx.rect(toRight ? x : x + cut, y, w - cut, h, P.black, alpha / 7);
    }
  }
  private button(ctx: DrawContext, label: string, x: number, y: number, w: number): void {
    ctx.rect(x - 4, y - 4, w + 8, 60, P.cyan, 0.1, true);
    ctx.rect(x, y, w, 52, P.cyan, 0.97);
    ctx.rect(x, y + 48, w, 4, 0x2fb9a4, 1);
    this.text(ctx, label, x + w / 2, y + 16, 16, P.black, "center", 700);
  }

  private warmed = 0;
  /**
   * Letters are drawn into the glyph sheet the first time they appear, which costs a few milliseconds
   * each. Do that behind the title, one size a frame, so the first shot does not pay for its digits.
   */
  private warmText(ctx: DrawContext): void {
    const digits = "0123456789/:",
      sizes: readonly (readonly [number, number, string])[] = [
        [44, 700, digits], [36, 700, digits], [19, 700, digits], [18, 700, digits], [13, 700, `${digits} WAVERLYSCTGUNP-0`],
        [14, 600, `${digits} Clear security: left Reboot an amber relay`], [12, 600, "R RELOADING 12 SCATTERGUN RIFLE INTEGRITY"], [12, 700, "INTEGRITY DRONES TIME SCORE RELAYS"],
        [20, 800, "SECURITY RESPONSE 123/ AREA CLEAR FIND AN AMBER RELAY ONLINE INTEGRITY +30 AMMO RESTORED DRONES FIRST"],
        [16, 700, "E Reboot relay +30 integrity, full ammo locked. Clear security first."], [13, 600, "WASD Move SHIFT Sprint SPACE Jump R Reload ESC Pause F1 Settings Click to capture the mouse, or aim with arrows and fire J Hold right left click fires"],
        [56, 800, "SIGNAL HELD RESTORED LOST"], [34, 700, digits], [17, 400, "The station will wait. All three relays are back on the network. Security overwhelmed uplink. Try another route."],
      ];
    const s = sizes[this.warmed++];
    if (s) for (const ch of new Set(s[2])) this.text(ctx, ch, 640, 300, s[0], P.black, "center", s[1], 0.004);
  }
  private title(ctx: DrawContext): void {
    const g = this.game,
      t = g.app.time;
    this.warmText(ctx);
    // The left third darkens towards the edge; the station fills the rest.
    for (let k = 0; k < 44; k++) ctx.rect(0, 0, 160 + k * 13, 720, P.black, 0.028);
    ctx.rect(0, 0, 1280, 44, P.black, 0.35);
    ctx.rect(0, 676, 1280, 44, P.black, 0.35);
    ctx.rect(66, 128, 28, 4, P.cyan);
    this.text(ctx, "OFFSHORE ARRAY  /  RELAY 07", 106, 121, 13, P.cyan, "left", 700);
    for (const [i, word] of ["SIGNAL", "BREACH"].entries()) {
      this.text(ctx, word, 63, 152 + i * 92 + 4, 104, 0x000000, "left", 800, 0.6);
      this.text(ctx, word, 60, 152 + i * 92, 104, 0xf5f1e6, "left", 800);
    }
    // The signal: a trace that drops out and comes back.
    const y = 372;
    let px = 66,
      py = y;
    for (let i = 1; i <= 62; i++) {
      const u = i / 62,
        phase = u * 9 - t * 2.4,
        lost = Math.max(0, Math.sin(u * 5.1 - t * 0.9)) ** 0.4,
        nx = 66 + u * 420,
        ny = y + Math.sin(phase * 2.2) * Math.sin(phase * 0.7) * 11 * lost;
      stroke(ctx, px, py, nx, ny, 2, lost > 0.45 ? P.cyan : P.orange, 0.35 + 0.6 * lost);
      px = nx;
      py = ny;
    }
    this.text(ctx, "The station is no longer ours.", 66, 402, 19, 0xf0b98f, "left", 700);
    this.text(ctx, "Cut through security. Reboot three relays.", 66, 432, 16, 0xc3d0d4, "left", 400);
    this.button(ctx, "ENTER THE STATION   →", 66, 493, 322);
    this.text(ctx, "CONTROL SETTINGS", 68, 575, 13, P.cyan, "left", 700);
    if (g.loading) {
      // Shader and geometry warm-up: a sweep, since its length is not known.
      this.text(ctx, "PREPARING", 388, 576, 12, P.steel, "right", 600);
      ctx.rect(66, 551, 322, 2, P.black, 0.5);
      ctx.rect(66 + (0.5 - 0.5 * Math.cos(t * 3)) * 242, 551, 80, 2, 0xffffff, 0.9);
    } else this.text(ctx, "ENTER", 388, 576, 12, P.chalk, "right", 700, 0.65 + 0.35 * Math.sin(t * 4));
    if (g.settings.best > 0) this.text(ctx, `BEST RUN  ${g.settings.best}`, 68, 640, 12, P.steel);
    this.text(ctx, "A BLACKIRON ORIGINAL", 68, 692, 12, P.steel);
    this.text(ctx, "STORM FORCE 10   ·   WIND 52 KN   ·   VISIBILITY POOR", 1214, 692, 12, P.steel, "right");
  }

  private play(ctx: DrawContext): void {
    const g = this.game,
      s = g.state,
      w = g.weapons[g.weaponIndex],
      alive = g.enemies.filter((e) => e.health > 0),
      playing = s.phase === "playing";
    // Objective, top left.
    this.shade(ctx, 28, 24, 330, 58, true, 0.75);
    ctx.rect(28, 24, 3, 58, P.cyan);
    for (let i = 0; i < 3; i++) {
      const x = 48 + i * 24,
        on = s.relays[i];
      if (on) ctx.rect(x - 3, 33, 22, 18, P.cyan, 0.18, true);
      ctx.quad([x, 42, x + 8, 34, x + 16, 42, x + 8, 50], on ? P.cyan : P.steel, on ? 1 : 0.4);
      if (!on) ctx.quad([x + 3, 42, x + 8, 37, x + 13, 42, x + 8, 47], P.black, 0.85);
    }
    this.text(ctx, `RELAYS ${s.completed} / 3`, 126, 36, 13, P.chalk, "left", 700);
    this.text(ctx, alive.length ? `Clear security: ${alive.length} left` : s.completed === 3 ? "Signal restored" : "Reboot an amber relay", 47, 58, 14, alive.length ? 0xffa394 : P.amber, "left", 600);

    // Bearings: a tape with the cardinal points, relays in amber and contacts in red.
    const heading = ((((g.look.yaw * 180) / Math.PI) % 360) + 360) % 360,
      cx = 640;
    for (let k = 0; k < 5; k++) ctx.rect(470 + k * 17, 24, 340 - k * 34, 24, P.black, 0.12);
    for (let d = -165; d <= 180; d += 15) {
      const deg = Math.round(heading / 15) * 15 + d,
        x = cx + (deg - heading) * 1.8;
      if (Math.abs(x - cx) > 162) continue;
      const n = ((deg % 360) + 360) % 360,
        fade = 1 - (Math.abs(x - cx) / 170) ** 2;
      if (n % 90 === 0) this.text(ctx, ["N", "E", "S", "W"][n / 90], x, 29, 13, n ? P.chalk : P.orange, "center", 700, fade);
      else ctx.rect(x - 0.5, n % 45 ? 38 : 34, 1, n % 45 ? 7 : 11, P.chalk, 0.55 * fade);
    }
    const pip = (x: number, z: number, color: number, size: number) => {
      const b = bearing(g, x, z),
        at = cx + Math.max(-166, Math.min(166, b * 1.8));
      ctx.quad([at, 50, at + size, 50 + size, at, 50 + size * 2, at - size, 50 + size], color, Math.abs(b * 1.8) > 166 ? 0.55 : 1);
    };
    ctx.rect(470, 48, 340, 1, P.steel, 0.5);
    for (const [i, r] of RELAYS.entries()) if (!s.relays[i]) pip(r.x, r.z, P.amber, 3.5);
    for (const e of alive) pip(e.position.x, e.position.z, P.red, 4.5);
    ctx.quad([cx - 4, 46, cx + 4, 46, cx, 51, cx, 51], 0xffffff);

    // Clock and wave, then the map.
    this.shade(ctx, 1062, 24, 190, 34, false, 0.75);
    this.text(ctx, `${String(Math.floor(s.time / 60)).padStart(2, "0")}:${String(Math.floor(s.time % 60)).padStart(2, "0")}`, 1240, 30, 19, P.chalk, "right", 700);
    this.text(ctx, `WAVE ${Math.min(3, s.wave + 1)} / 3`, 1168, 34, 13, P.steel, "right", 700);
    this.map(ctx, 1132, 68, 120, 132);

    drawReticle(ctx, g, 640, 360);
    drawDamage(ctx, g, 640, 360, 1280, 720);

    // Integrity.
    const low = s.health < 30,
      tone = low ? P.red : P.cyan;
    this.shade(ctx, 28, 634, 330, 60, true, 0.75);
    ctx.rect(28, 634, 3, 60, tone);
    this.text(ctx, String(Math.ceil(s.health)), 46, 643, 36, low ? P.red : 0xf4f1e8, "left", 700);
    this.text(ctx, "INTEGRITY", 122, 645, 12, P.steel, "left", 700);
    ctx.rect(122, 668, 200, 9, P.steel, 0.22);
    ctx.rect(122, 668, (200 * s.health) / 100, 9, tone, low ? 0.7 + 0.3 * Math.sin(g.app.time * 8) : 1);
    ctx.rect(122, 668, (200 * s.health) / 100, 2, 0xffffff, 0.35);
    for (let i = 1; i < 4; i++) ctx.rect(122 + i * 50 - 1, 668, 2, 9, P.black, 0.75);

    // Weapon: rounds large, one tick per round, the other gun dimmed below.
    const mag = w.definition.magazine,
      loading = w.reloadRemaining > 0,
      dry = w.ammo <= mag * 0.25;
    this.shade(ctx, 922, 622, 330, 72, false, 0.75);
    ctx.rect(1249, 622, 3, 72, P.orange);
    this.text(ctx, String(w.reserve), 1236, 650, 18, P.steel, "right", 700);
    this.text(ctx, String(w.ammo), 1190, 632, 44, dry ? P.orange : 0xf4f1e8, "right", 700);
    this.text(ctx, g.weaponIndex ? "SG-08 SCATTERGUN" : "AR-04 PULSE RIFLE", 1124, 636, 13, P.chalk, "right", 700);
    this.text(ctx, loading ? "RELOADING" : dry && w.reserve > 0 ? "R  RELOAD" : g.weaponIndex ? "1  RIFLE" : "2  SCATTERGUN", 1124, 657, 12, loading || dry ? P.orange : P.steel, "right", 600);
    const step = Math.min(14, 176 / mag);
    for (let i = 0; i < mag; i++) {
      const on = loading ? i < mag * (1 - w.reloadRemaining / w.definition.reloadSeconds) : i < w.ammo;
      ctx.rect(1124 - (mag - i) * step, 679, step - 2, 7, loading ? P.orange : on ? (dry ? P.orange : P.chalk) : P.steel, on ? 0.95 : 0.25);
    }

    if (!playing) return;
    if (g.nearestRelay >= 0) {
      const locked = alive.length > 0,
        c = locked ? P.red : P.amber;
      for (let k = 0; k < 5; k++) ctx.rect(430 + k * 22, 470, 420 - k * 44, 46, P.black, 0.16);
      ctx.rect(560, 515, 160, 2, c);
      this.over(ctx, locked ? "Relay locked. Clear security first." : "E   Reboot relay   +30 integrity, full ammo", 640, 484, 16, c, "center");
    }
    if (s.noticeTime > 0) {
      const a = Math.min(1, s.noticeTime * 3);
      this.over(ctx, s.notice, 640, 150, 20, 0xf4f1e8, "center", 800, a);
      const half = 60 + 90 * Math.min(1, s.noticeTime);
      ctx.rect(640 - half, 180, half * 2, 2, P.cyan, a);
    }
    // Key help for the first moments only, then it gets out of the way.
    const help = Math.min(1, Math.max(0, (11 - g.helpTime) / 1.5));
    if (help > 0) {
      const captured = g.lock?.locked || g.lock?.dragFallback;
      this.over(ctx, "WASD  Move     SHIFT  Sprint     SPACE  Jump     R  Reload", 640, 632, 13, P.chalk, "center", 600, help * 0.95);
      this.over(ctx, captured ? "ESC  Pause     F1  Settings" : "Click to capture the mouse, or aim with the arrows and fire with J", 640, 654, 13, captured ? P.steel : P.cyan, "center", 600, help * 0.95);
    } else if (g.lock?.dragFallback && g.helpTime < 20) this.over(ctx, "Hold right mouse to aim, left click fires", 640, 654, 13, P.cyan, "center", 600);
  }

  /** Deliberately schematic: walls, cover, relays, contacts and which way the player faces. */
  private map(ctx: DrawContext, x: number, y: number, w: number, h: number): void {
    const g = this.game,
      s = g.state,
      kx = w / 54,
      kz = h / 62,
      px = (v: number) => x + w / 2 + v * kx,
      pz = (v: number) => y + h / 2 + (v + 3) * kz,
      block = (bx: number, bz: number, bw: number, bd: number, a: number) => ctx.rect(px(bx - bw / 2), pz(bz - bd / 2), bw * kx, bd * kz, P.steel, a);
    ctx.rect(x, y, w, h, P.black, 0.5);
    ctx.frame(px(-25), pz(-32), 50 * kx, 58 * kz, P.steel, 0.5);
    block(0, -5, 6, 6, 0.55);
    for (const d of [-1, 1]) {
      block(d * 18, -9, 9, 20, 0.22);
      block(d * 18, 4.4, 4, 7, 0.14);
      block(d * 8, 10, 3.8, 3, 0.4);
      block(d * 10, -3, 3, 4, 0.4);
      block(d * 6, -20, 4, 3, 0.4);
    }
    const mark = (mx: number, mz: number, r: number, color: number, a = 1) => ctx.quad([px(mx), pz(mz) - r, px(mx) + r, pz(mz), px(mx), pz(mz) + r, px(mx) - r, pz(mz)], color, a);
    for (const [i, r] of RELAYS.entries()) mark(r.x, r.z, 4, s.relays[i] ? P.cyan : P.amber);
    for (const e of g.enemies)
      if (e.health > 0) {
        mark(e.position.x, e.position.z, 6 + Math.sin(g.app.time * 6), P.red, 0.3);
        mark(e.position.x, e.position.z, 3, P.red);
      }
    const p = g.player.position,
      a = g.look.yaw - Math.PI / 2,
      at = (t: number, r: number): [number, number] => [px(p.x) + Math.cos(a + t) * r, pz(p.z) + Math.sin(a + t) * r];
    ctx.quad([...at(0, 24), ...at(0.6, 20), px(p.x), pz(p.z), ...at(-0.6, 20)], 0xffffff, 0.12);
    ctx.quad([...at(0, 6), ...at(2.5, 5), ...at(Math.PI, 2), ...at(-2.5, 5)], 0xffffff);
  }

  private card(ctx: DrawContext): void {
    const g = this.game,
      s = g.state,
      lost = s.phase === "lost",
      accent = lost ? P.orange : P.cyan;
    ctx.rect(0, 0, 1280, 720, P.black, 0.6);
    ctx.rect(0, 190, 1280, 410, P.black, 0.55);
    ctx.rect(0, 190, 1280, 2, accent, 0.8);
    ctx.rect(0, 598, 1280, 2, accent, 0.3);
    this.text(ctx, s.phase === "paused" ? "SIGNAL HELD" : s.phase === "won" ? "SIGNAL RESTORED" : "SIGNAL LOST", 640, 226, 56, lost ? P.orange : 0xf5f1e6, "center", 800);
    this.text(ctx, s.phase === "paused" ? "The station will wait." : s.phase === "won" ? "All three relays are back on the network." : "Security overwhelmed the uplink. Try another route.", 640, 300, 17, 0xc3d0d4, "center", 400);
    if (s.phase === "paused") {
      this.button(ctx, "RESUME", 470, 397, 340);
      this.text(ctx, "CONTROL SETTINGS", 640, 482, 14, P.cyan, "center", 700);
      this.text(ctx, "RESTART STATION", 640, 550, 14, P.steel, "center", 700);
      return;
    }
    const score = Math.max(0, Math.round(30000 - s.time * 40 + s.health * 20)),
      cells: [string, string][] = [[String(s.kills), "DRONES"], [`${Math.floor(s.time / 60)}:${String(Math.floor(s.time % 60)).padStart(2, "0")}`, "TIME"], s.phase === "won" ? [String(score), "SCORE"] : [`${s.completed} / 3`, "RELAYS"]];
    for (const [i, [v, k]] of cells.entries()) {
      const x = 640 + (i - 1) * 170;
      this.text(ctx, v, x, 344, 34, 0xf5f1e6, "center", 700);
      this.text(ctx, k, x, 388, 12, P.steel, "center", 700);
    }
    this.button(ctx, "DEPLOY AGAIN   →", 470, 438, 340);
    this.text(ctx, "ENTER TO RESTART", 640, 520, 12, P.steel, "center");
  }

  private settings(ctx: DrawContext): void {
    const g = this.game;
    ctx.rect(0, 0, 1280, 720, P.black, 0.88);
    ctx.rect(400, 135, 480, 443, P.dark, 0.98);
    ctx.rect(400, 135, 480, 3, P.cyan);
    this.text(ctx, "OPERATOR CONTROLS", 640, 164, 25, P.chalk, "center", 700);
    for (const y of [215, 275, 330, 390]) ctx.rect(430, y, 420, 1, P.steel, 0.2);
    this.text(ctx, `−     MOUSE SENSITIVITY  ${(g.look.sensitivity * 1000).toFixed(1)}     +`, 640, 237, 15, P.cyan, "center");
    this.text(ctx, `INVERT VERTICAL LOOK    ${g.look.invertY ? "ON" : "OFF"}`, 640, 291, 14, P.chalk, "center");
    this.text(ctx, `FIELD OF VIEW    ${g.settings.fov}°   /   CLICK TO SWITCH`, 640, 347, 14, P.chalk, "center");
    this.text(ctx, "REBIND FORWARD", 527, 407, 13, P.cyan, "center");
    this.text(ctx, "REBIND JUMP", 752, 407, 13, P.cyan, "center");
    this.button(ctx, "BACK", 470, 463, 340);
    this.text(ctx, g.rebindAction ? `PRESS A LETTER KEY OR SPACE FOR ${g.rebindAction.toUpperCase()} · ESC CANCELS` : "SETTINGS SAVE ON THIS DEVICE", 640, 540, 12, P.steel, "center");
  }

  private diagnostics(ctx: DrawContext): void {
    const g = this.game,
      d = g.app.renderer.diagnostics as any;
    ctx.rect(28, 104, 350, 94, P.black, 0.93);
    this.text(ctx, `${g.app.platform.kind === "native" ? "NATIVE GPU" : "WEBGL2"}  |  ${g.physicsWorld.stats.bodies} BODIES`, 43, 118, 12, P.cyan);
    this.text(ctx, `${(d?.estimatedGpuBytes / 1048576).toFixed(1)} MiB EST. GPU  |  ${g.combat.targetCount} TARGETS`, 43, 141, 12, P.chalk);
    this.text(ctx, `GPU p95 ${d?.gpu?.p95Ms?.toFixed(2) ?? "—"} ms`, 43, 163, 12, P.chalk);
  }
}

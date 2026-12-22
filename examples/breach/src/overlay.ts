// The parts of the HUD that desktop and touch share: crosshair, hit and kill marks, where damage came
// from and the red edge when hurt. Everything is drawn round a centre, in the caller's units.

import type { DrawContext } from "@blackiron-studio/engine/scene";
import type { BreachScene } from "./main.ts";
import { P } from "./presentation.ts";

/** A straight stroke of width `w`. */
export function stroke(ctx: DrawContext, x0: number, y0: number, x1: number, y1: number, w: number, color: number, alpha = 1): void {
  const l = Math.hypot(x1 - x0, y1 - y0) || 1,
    nx = (-(y1 - y0) / l) * w * 0.5,
    ny = ((x1 - x0) / l) * w * 0.5;
  ctx.quad([x0 + nx, y0 + ny, x1 + nx, y1 + ny, x1 - nx, y1 - ny, x0 - nx, y0 - ny], color, alpha);
}

export function drawReticle(ctx: DrawContext, g: BreachScene, cx: number, cy: number): void {
  const s = g.state,
    scatter = g.weaponIndex === 1,
    gap = (scatter ? 15 : 6) + g.recoil * 70,
    hit = s.hitMarker > 0,
    tone = hit ? 0xffffff : P.cyan;
  if (scatter) {
    // The scattergun's spread, as four corner brackets.
    for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      const x = cx + sx * gap,
        y = cy + sy * gap;
      for (const [w, c, a] of [[4, P.black, 0.35], [2, tone, 0.95]] as const) {
        stroke(ctx, x, y, x - sx * 7, y, w, c, a);
        stroke(ctx, x, y, x, y - sy * 7, w, c, a);
      }
    }
  } else
    for (const [dx, dy] of [[-1, 0], [1, 0], [0, 1]])
      for (const [w, c, a] of [[4, P.black, 0.35], [2, tone, 0.95]] as const) stroke(ctx, cx + dx * gap, cy + dy * gap, cx + dx * (gap + 7), cy + dy * (gap + 7), w, c, a);
  ctx.rect(cx - 2, cy - 2, 4, 4, P.black, 0.35);
  ctx.rect(cx - 1, cy - 1, 2, 2, 0xffffff);
  // Hits: four diagonal ticks. A kill: longer, red and spreading.
  const kill = g.killMarker > 0;
  if (hit || kill) {
    const k = kill ? 1 - g.killMarker / 0.42 : 0,
      r0 = kill ? 8 + k * 7 : 8,
      r1 = kill ? 19 + k * 9 : 15,
      a = kill ? 1 - k * k : Math.min(1, s.hitMarker * 12);
    for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]])
      for (const [w, c, o] of [[kill ? 5.5 : 4, P.black, 0.4], [kill ? 3 : 2, kill ? P.red : 0xffffff, 1]] as const)
        stroke(ctx, cx + sx * r0 * 0.707, cy + sy * r0 * 0.707, cx + sx * r1 * 0.707, cy + sy * r1 * 0.707, w, c, a * o);
  }
}

/** Arcs round the crosshair pointing at whoever just hit the player, and the red edge of the screen. */
export function drawDamage(ctx: DrawContext, g: BreachScene, cx: number, cy: number, W: number, H: number): void {
  for (const h of g.hurtFrom) {
    // Bearing of the shooter against where the player looks: 0 is ahead, clockwise.
    const mid = h.angle - g.look.yaw - Math.PI / 2,
      a = Math.min(1, h.time * 1.6);
    for (let i = -5; i < 5; i++) {
      const a0 = mid + i * 0.08,
        a1 = a0 + 0.081,
        r = 96,
        w0 = 12 - Math.abs(i) * 2,
        w1 = 12 - Math.abs(i + 1) * 2;
      ctx.quad(
        [cx + Math.cos(a0) * r, cy + Math.sin(a0) * r, cx + Math.cos(a1) * r, cy + Math.sin(a1) * r, cx + Math.cos(a1) * (r + w1), cy + Math.sin(a1) * (r + w1), cx + Math.cos(a0) * (r + w0), cy + Math.sin(a0) * (r + w0)],
        P.red,
        a * 0.9,
      );
    }
  }
  const s = g.state,
    low = s.health > 0 && s.health < 30 && s.phase === "playing" ? 0.12 + 0.06 * Math.sin(g.app.time * 4) : 0,
    a = Math.max(low, s.damageFlash * 0.95);
  if (a <= 0) return;
  // Thin steps from the edge inwards; the middle of the view stays clear.
  for (let k = 0; k < 9; k++) {
    const t = 7 + k * k * 1.5,
      al = a * 0.13;
    ctx.rect(0, 0, W, t, P.red, al);
    ctx.rect(0, H - t, W, t, P.red, al);
    ctx.rect(0, t, t, H - t * 2, P.red, al);
    ctx.rect(W - t, t, t, H - t * 2, P.red, al);
  }
}

/** The bearing of a world point against the view, in degrees from -180 to 180. */
export function bearing(g: BreachScene, x: number, z: number): number {
  const a = Math.atan2(x - g.player.position.x, -(z - g.player.position.z)) - g.look.yaw;
  return (Math.atan2(Math.sin(a), Math.cos(a)) * 180) / Math.PI;
}

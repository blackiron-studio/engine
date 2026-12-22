// The figures as they look on the stage: the operative (legs under an aiming torso) and the
// sentries (a base, a swinging head, an eye). Both throw a long shadow away from the nearest
// mast, stand in a contact shadow, and show in the water.

import { Heading, angleDelta } from "@blackiron-studio/engine/core";
import { AnimatedSprite, type Node2D, type Sprite } from "@blackiron-studio/engine/scene";
import { type Flat, ON_FLOOR, type YardSet, smooth, stride } from "./set.ts";

/** Seconds for a half turn: the operative's body follows the aim quickly; sentries swing slower. */
const HERO_TURN = 0.12;
const SENTRY_TURN = 0.3;
/** The operative stands a little larger than the blocks around it, to read at a glance. */
const SIZE = 1.18;

function contact(world: Node2D, x: number, y: number, z: number, scale: number): Sprite {
  const s = smooth(world, "contact", x, y);
  s.z = z;
  s.depthBias = z > 0 ? -1 : ON_FLOOR;
  s.scaleX = s.scaleY = scale;
  return s;
}

export class HeroView {
  readonly body: AnimatedSprite;
  readonly legs: AnimatedSprite;
  private readonly shadow: Sprite;
  private readonly cast: Flat;
  private readonly wet: [Sprite, Sprite];
  private stepping = 0;
  private bob = 0;
  private fired = 0;
  private struck = 0;
  fallen = false;

  constructor(private readonly set: YardSet, world: Node2D, x: number, y: number, aim: number) {
    this.shadow = contact(world, x, y, 0, 0.78);
    this.cast = set.shade.put({ sprite: "cast.body", x, y });
    this.legs = world.add(new AnimatedSprite("legs.idle", x, y));
    this.legs.turn = new Heading({ angle: aim, halfTurn: 0.22, catchUp: 1.2, catchUpHalfTurn: 0.1 });
    this.legs.heading = aim;
    this.legs.blend = 0.04;
    this.body = world.add(new AnimatedSprite("op.idle", x, y));
    // The body lags the aim a little but catches up fast past 70 degrees, so it never fires backwards.
    this.body.turn = new Heading({ angle: aim, halfTurn: HERO_TURN, catchUp: 1.2, catchUpHalfTurn: 0.07 });
    this.body.heading = aim;
    this.body.blend = 0.045;
    this.body.depthBias = 0.5;
    this.wet = [smooth(set.mirror, "leg.0", x, y), smooth(set.mirror, "op.0", x, y)];
    this.body.smooth = this.legs.smooth = true;
    for (const s of [this.body, this.legs, ...this.wet]) s.scaleX = s.scaleY = SIZE;
    for (const w of this.wet) w.scaleY = -SIZE;
  }

  fire(): void {
    this.fired = 0.09;
  }
  hurt(): void {
    this.struck = 0.13;
  }

  /** Place and pose for this frame; `vx`, `vy` is how it moved, in units per second. */
  pose(dt: number, s: { x: number; y: number; z: number; aim: number; vx: number; vy: number; shotgun: boolean; reloading: number | null; alive: boolean; flash: number }): void {
    const { body, legs } = this, speed = Math.hypot(s.vx, s.vy), moving = s.alive && speed > 6;
    this.fired = Math.max(0, this.fired - dt);
    this.struck = Math.max(0, this.struck - dt);
    if (!s.alive) {
      if (!this.fallen) { this.fallen = true; body.play("op.dead"); }
      legs.visible = this.wet[0].visible = false;
      this.wet[1].visible = false;
      this.cast.alpha = 0;
    } else {
      const g = s.shotgun ? "ops" : "op";
      body.turn!.target = s.aim;
      body.play(this.struck > 0 && !s.shotgun ? "op.hurt" : s.reloading !== null ? `${g}.reload` : this.fired > 0 ? `${g}.fire` : `${g}.idle`);
      if (moving) {
        const w = stride(Math.atan2(s.vy, s.vx), s.aim);
        legs.turn!.target = w.angle;
        legs.play(w.back ? "legs.back" : "legs.walk");
        legs.speed = Math.min(1.7, Math.max(0.5, speed / 118));
        this.stepping += dt * 13 * legs.speed;
      } else {
        legs.play("legs.idle");
        if (Math.abs(angleDelta(legs.turn!.target, s.aim)) > 0.7) legs.turn!.target = s.aim;
      }
    }
    const want = moving ? Math.abs(Math.sin((this.stepping / 8) * Math.PI * 2)) * 1.1 - 0.4 : 0;
    this.bob += (want - this.bob) * Math.min(1, dt * 22);
    legs.setPosition(s.x, s.y);
    legs.z = s.z;
    body.setPosition(s.x, s.y);
    body.z = s.z + (s.alive ? this.bob : 0);
    const flash = s.flash > 0 ? ({ kind: "flash", p0: 0.55 } as const) : null;
    body.material = flash;
    legs.material = flash;
    // Fallen, the body lies behind where it stood, and so does its shadow.
    const lie = s.alive ? 0 : 13;
    this.shadow.setPosition(s.x - Math.cos(body.heading) * lie, s.y - Math.sin(body.heading) * lie);
    this.shadow.scaleX = this.shadow.scaleY = s.alive ? 0.86 : 1.9;
    this.shadow.z = s.z;
    const sh = this.set.shadowAt(s.x, s.y);
    this.cast.x = s.x;
    this.cast.y = s.y;
    this.cast.rot = (this.cast.rot ?? 0) + angleDelta(this.cast.rot ?? 0, sh.rot) * Math.min(1, dt * 5);
    if (s.alive) this.cast.alpha = sh.strength;
    this.wet[0].setPosition(s.x, s.y);
    this.wet[0].sprite = legs.sprite;
    this.wet[1].setPosition(s.x, s.y);
    this.wet[1].sprite = body.sprite;
  }
}

export class SentryView {
  readonly body: AnimatedSprite;
  readonly shadow: Sprite;
  private readonly base: Sprite;
  private readonly eye: Sprite;
  private readonly cast: Flat;
  private readonly wet: [Sprite, Sprite] | null = null;
  private fired = 0;
  private side = 1;
  private t: number;
  dead = false;

  constructor(set: YardSet, world: Node2D, readonly x: number, readonly y: number, readonly z: number, facing: number, dead: boolean) {
    this.t = x * 0.013;
    this.shadow = contact(world, x, y, z, 1.05);
    const sh = set.shadowAt(x, y);
    this.cast = set.shade.put({ sprite: "cast.body", x, y, z, rot: sh.rot, sx: 0.95, sy: 1.7, alpha: sh.strength, bias: z > 0 ? -1.5 : undefined });
    this.base = smooth(world, "sentry.base", x, y);
    this.base.z = z;
    this.body = world.add(new AnimatedSprite("sentry.idle", x, y));
    this.body.z = z;
    this.body.depthBias = 0.6;
    this.body.blend = 0.03;
    this.body.turn = new Heading({ angle: facing, halfTurn: SENTRY_TURN });
    this.body.heading = facing;
    this.eye = smooth(world, "glow", x, y);
    this.body.smooth = true;
    this.eye.additive = this.eye.emissive = true;
    this.eye.depthBias = 8;
    if (z === 0) {
      this.wet = [smooth(set.mirror, "sentry.base", x, y), smooth(set.mirror, "sentry.0", x, y)];
      for (const w of this.wet) w.scaleY = -1;
    }
    if (dead) this.wreck();
  }

  fire(): void {
    this.fired = 0.16;
    this.side = -this.side;
    this.body.play("sentry.fire", true);
  }
  /** The barrel that fires next. */
  muzzle(): [number, number, number] | null {
    return this.body.pointInWorld(this.side > 0 ? "right" : "left", 6);
  }

  wreck(): void {
    this.dead = true;
    this.base.sprite = "sentry.base.wreck";
    this.body.play("sentry.dead");
    this.eye.visible = false;
    if (this.wet) { this.wet[0].sprite = "sentry.base.wreck"; this.wet[1].visible = false; }
  }

  /** `health` runs 0..1; `alert` brightens the eye. */
  pose(dt: number, s: { facing: number; health: number; alert: boolean; seen: boolean; explored: boolean; flash: number }): void {
    this.t += dt;
    this.fired = Math.max(0, this.fired - dt);
    const show = s.explored;
    this.body.visible = this.base.visible = this.shadow.visible = show;
    this.cast.alpha = show ? 0.8 : 0;
    if (this.wet) this.wet[0].visible = this.wet[1].visible = show;
    if (this.dead) { this.eye.visible = false; if (this.wet) this.wet[1].visible = false; return; }
    this.body.turn!.target = s.facing;
    if (this.fired <= 0) this.body.play(s.health < 0.5 ? "sentry.hurt" : "sentry.idle");
    this.body.material = s.flash > 0 ? { kind: "flash", p0: 0.6 } : null;
    this.base.material = this.body.material;
    if (this.wet) this.wet[1].sprite = this.body.sprite;
    const p = this.body.pointInWorld("eye", 4), front = Math.cos(s.facing) + Math.sin(s.facing);
    this.eye.visible = show && !!p && front > -0.55;
    if (p) {
      this.eye.setPosition(p[0], p[1]);
      this.eye.z = p[2];
    }
    const pulse = s.alert ? 0.75 + 0.25 * Math.sin(this.t * 22) : 0.55 + 0.15 * Math.sin(this.t * 3);
    this.eye.scaleX = this.eye.scaleY = s.alert ? 0.62 : 0.42;
    this.eye.alpha = pulse * (s.seen ? 1 : 0.4);
    this.eye.tint = s.alert ? 0xff4a30 : 0xff7a50;
  }
}

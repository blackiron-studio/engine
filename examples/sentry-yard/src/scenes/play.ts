// Sentry Yard's play scene: draws the yard simulation and feeds it input. Mouse and right
// stick aim (twin-stick, with aim assist on the stick), the cursor picks the ground on the
// height map so shots rise onto raised pads, and grenades show their arc before they leave the
// hand. `YardSet` is the stage and its light, `HeroView` and `SentryView` the figures,
// `YardEffects` what shots and blasts look like; this file turns the simulation's events into
// calls on them, with sound, a hit-stop and a shake for the big ones.
//
// On a touch screen (a phone, a tablet) the left thumb moves and the right thumb aims and
// fires on two virtual sticks, with aim assist as on a controller; the HUD moves to the top
// edge, clear of the thumbs, and carries buttons for the grenade, reload, weapon and pause.

import { AimAssist, TwinStickAim, pickGround, screenDirToWorld } from "@blackiron-studio/engine/combat";
import { Rng } from "@blackiron-studio/engine/core";
import type { DrawContext } from "@blackiron-studio/engine/scene";
import { type AnimatedSprite, Anchor, type Beams, Button, type Decals, type IsoTileMap, Label, type LightPool, Node2D, Scene, Sprite, SpritePool, type Trails, VirtualSticks } from "@blackiron-studio/engine/scene";
import { PauseScene } from "@blackiron-studio/engine/shell";
import "../art.ts";
import { tileAt } from "../art/layout.ts";
import { title } from "../main.ts";
import { UI_FONT, shell } from "../shell.ts";
import { CELL, TILE } from "../units.ts";
import { BARREL, CHEST, CRATE, CRATE_SPLIT, type Controls, type Fx, GRENADE_BLAST, OIL, type Sentry, Yard, type YardSave, levelsOf } from "../yard.ts";
import { HeroView, SentryView } from "./actors.ts";
import { YardEffects } from "./effects.ts";
import { type Box, Hud, panel } from "./hud.ts";
import { ZOOM, grade } from "./mood.ts";
import { Cone, ConeStain, YardSet } from "./set.ts";

const INK = 0x070b10;
/** World units the muzzle flash sits in front of the figure, so it sorts over the body. */
const MUZZLE_FORWARD = 4;
/** How far out the aiming thumb is pushed, 0..1, before it fires. */
const TOUCH_FIRE = 0.6;
/** A sentry's sight, as the simulation tests it. */
const SENTRY_RANGE = 300, SENTRY_FOV = 1.7, SENTRY_EYE = 18;

interface Pop {
  label: Label;
  age: number;
}

export class PlayScene extends Scene {
  private readonly effectRng = new Rng("yard-effects");
  readonly yard: Yard;
  private set!: YardSet;
  private effects!: YardEffects;
  private figure!: HeroView;
  private readonly sentryViews = new Map<number, SentryView>();
  /** Each sentry's sight on the ground, and the operative's own lamp. */
  private readonly cones = new Map<number, Cone>();
  private torch!: Cone;
  private bolts!: SpritePool;
  private nades!: SpritePool;
  private arc!: SpritePool;
  private readonly known = new Set<number>();
  /** Seconds until a damaged sentry next spits sparks. */
  private readonly fizz = new Map<number, number>();
  private reticle!: Sprite;
  private lock!: Sprite;
  private blastRing!: Sprite;
  private readonly pops: Pop[] = [];
  private readonly aim = new TwinStickAim({ deadzone: 0.3 });
  private readonly assist = new AimAssist<Sentry>({ cone: 0.24, strength: 0.55, range: 380 });
  private readonly cameraGround = { x: 0, y: 0, z: 0 };
  private readonly walked = { x: 0, y: 0 };
  /** The last hit on a sentry, for the HUD's mark. */
  hitMark = 0;
  hitKill = false;
  readonly hitAt = { x: 0, y: 0, z: 0 };
  private aimingGrenade = false;
  private grenadeTarget = { x: 0, y: 0 };
  private wantWeapon: number | undefined;
  private wantReload = false;
  private hurtFlash = 0;
  private ended = false;
  /** Seconds until the end card, once it is over. */
  private endIn = 0;
  private hud!: Hud;
  /** Touch screens: the two sticks, the fingers already seen, and the one holding the grenade button. */
  private sticks: VirtualSticks | null = null;
  private readonly fingers = new Set<number>();
  private grenadeFinger: number | null = null;

  constructor(save: YardSave | null = null) {
    super();
    this.yard = new Yard(save);
  }

  override ready(): void {
    this.name = "play";
    grade(this);
    const y = this.yard, calm = this.app.accessibility.reducedMotion;
    this.set = new YardSet(this, y.map, calm);
    this.effects = new YardEffects(this.set, this, (x, yy) => y.heightAt(x, yy), calm);
    this.effects.aged(y, (c, r) => tileAt(c, r) === BARREL && y.map.get(c, r) === OIL);

    for (const s of y.sentries) {
      this.sentryViews.set(s.id, new SentryView(this.set, this.world, s.x, s.y, s.z, s.facing, s.state === "dead"));
      const cone = this.set.layer.add(new Cone(y.grid, 26, 15));
      cone.rim = 0.55;
      cone.visible = false;
      this.world.add(new ConeStain(cone));
      this.cones.set(s.id, cone);
    }
    this.figure = new HeroView(this.set, this.world, y.player.x, y.player.y, y.player.aim);
    this.torch = this.set.layer.add(new Cone(y.grid, 18, 12));
    this.torch.tint = 0xcfe4ff;
    this.torch.strength = 0.42;

    this.bolts = this.world.add(new SpritePool({ capacity: 96, sprite: "bolt.streak", additive: true, smooth: true, align: "velocity", stretch: 0.0016 }));
    this.nades = this.world.add(new SpritePool({ capacity: 8, sprite: "grenade", smooth: true, shadow: true }));
    this.arc = this.world.add(new SpritePool({ capacity: 80, sprite: "dot", additive: true, smooth: true }));

    this.reticle = this.world.add(new Sprite("reticle", 0, 0));
    this.reticle.depthBias = 40;
    this.reticle.smooth = this.reticle.emissive = true;
    this.lock = this.world.add(new Sprite("lock", 0, 0));
    this.lock.visible = false;
    this.lock.depthBias = -2;
    this.lock.smooth = this.lock.emissive = true;
    this.blastRing = this.world.add(new Sprite("blast.ring", 0, 0));
    this.blastRing.visible = false;
    this.blastRing.depthBias = -2;
    this.blastRing.smooth = this.blastRing.emissive = true;
    this.blastRing.scaleX = this.blastRing.scaleY = GRENADE_BLAST.radius / 48;

    this.camera.zoom = ZOOM;
    Object.assign(this.cameraGround, { x: y.player.x, y: y.player.y, z: 0 });
    this.camera.follow(this.cameraGround, 6);

    this.hud = this.ui.add(new Hud(this));
    this.syncTouch();
    this.refog(true);
    this.app.audio.setMood("yard", { crossfade: 1 });
  }

  // What the stage holds, by the names the rest of the scene uses.
  get map(): IsoTileMap {
    return this.set.map;
  }
  get hero(): AnimatedSprite {
    return this.figure.body;
  }
  get barrels(): Map<number, Node2D[]> {
    return this.set.barrels;
  }
  get lights(): LightPool {
    return this.set.pool;
  }
  get fx(): SpritePool {
    return this.effects.fx;
  }
  get beams(): Beams {
    return this.effects.beams;
  }
  get trails(): Trails {
    return this.effects.trails;
  }
  get decals(): Decals {
    return this.effects.decals;
  }

  // ----------------------------------------------------------------------------- input

  override onAction(name: string, pressed: boolean): void {
    if (this.ended) return;
    if (name === "pause" && pressed) this.pauseGame();
    if (name === "restart" && pressed) this.app.scenes.change(new PlayScene(), { transition: "fade", duration: 0.4 });
    if (name === "reload" && pressed) this.wantReload = true;
    if (name === "rifle" && pressed) this.wantWeapon = 0;
    if (name === "shotgun" && pressed) this.wantWeapon = 1;
    if (name === "swap" && pressed) this.wantWeapon = (this.yard.weapon + 1) % this.yard.weapons.length;
    if (name === "grenade") this.setGrenade(pressed);
  }

  private setGrenade(down: boolean): void {
    if (down && this.yard.grenades > 0) this.aimingGrenade = true;
    else if (!down && this.aimingGrenade) {
      this.aimingGrenade = false;
      if (this.yard.throwGrenade(this.grenadeTarget.x, this.grenadeTarget.y)) this.app.haptic("light");
    }
  }

  override onResize(): void {
    if (this.hud) this.syncTouch();
  }

  /** The virtual sticks exist on touch screens only; their zones follow the HUD's layout. */
  private syncTouch(): void {
    const L = this.hud.layout();
    if (!L.touch) {
      this.sticks?.destroy();
      this.sticks = null;
      return;
    }
    if (!this.sticks) {
      this.sticks = this.ui.add(new VirtualSticks({ sticks: [{ zone: "left" }, { zone: "right" }], size: 52, always: true }));
      // A thumb aims like a controller's stick: along a direction, with assist.
      this.aim.device = "stick";
      this.aim.angle = this.yard.player.aim;
    }
    const H = Math.max(1, this.uiHeight);
    // Under the HUD's top row on the left; under the grenade and reload buttons on the right.
    const left = Math.min(0.6, (L.vitals.y + L.vitals.h + 12) / H);
    const right = Math.min(0.7, (L.reload.y + L.reload.h + 8) / H);
    this.sticks.specs[0] = { zone: { x: 0, y: left, w: 0.5, h: 1 - left }, rest: [0.14, 0.8] };
    this.sticks.specs[1] = { zone: { x: 0.5, y: right, w: 0.5, h: 1 - right }, rest: [0.86, 0.8] };
  }

  /** Taps on the HUD's touch buttons: each finger counts once, and the grenade is held. */
  private readTouch(): void {
    const L = this.hud.layout();
    if (!L.touch) return;
    const touches = this.app.pointer.touches;
    for (const id of this.fingers) if (!touches.has(id)) this.fingers.delete(id);
    if (this.grenadeFinger !== null && !touches.has(this.grenadeFinger)) {
      this.grenadeFinger = null;
      this.setGrenade(false);
    }
    const inside = (r: Box, p: { x: number; y: number }) => p.x >= r.x && p.x < r.x + r.w && p.y >= r.y && p.y < r.y + r.h;
    for (const [id, t] of touches) {
      if (this.fingers.has(id)) continue;
      this.fingers.add(id);
      const p = this.toUI(t.x, t.y);
      if (inside(L.pause, p)) this.pauseGame();
      else if (inside(L.weapon, p)) this.wantWeapon = (this.yard.weapon + 1) % this.yard.weapons.length;
      else if (inside(L.reload, p)) this.wantReload = true;
      else if (inside(L.grenade, p) && this.grenadeFinger === null) {
        this.grenadeFinger = id;
        this.setGrenade(true);
      }
    }
  }

  private pointerGround(): { x: number; y: number; z: number } {
    const p = this.app.pointer;
    return pickGround(this.camera, p.x, p.y, (x, y) => this.yard.heightAt(x, y), { maxZ: TILE.rise * 2 + 4, step: 4 });
  }

  private readControls(): Controls {
    const app = this.app;
    const y = this.yard;
    const p = y.player;
    // Movement is screen-relative: up on the keyboard or stick walks up the screen.
    let ix = app.input.axis("left", "right");
    let iy = app.input.axis("up", "down");
    const stick = app.gamepad.leftStick;
    if (app.gamepad.connected && Math.hypot(stick.x, stick.y) > 0.22) {
      ix = stick.x;
      iy = stick.y;
      app.input.lastDevice = "gamepad";
    }
    this.readTouch();
    const sticks = this.sticks;
    const thumb = sticks ? sticks.vector(0) : null;
    if (thumb && Math.hypot(thumb.x, thumb.y) > 0.18) {
      ix = thumb.x;
      iy = thumb.y;
    }
    let moveX = 0;
    let moveY = 0;
    const mag = Math.min(1, Math.hypot(ix, iy));
    if (mag > 0) {
      const [wx, wy] = screenDirToWorld(this.camera, p.x, p.y, ix, iy);
      moveX = wx * mag;
      moveY = wy * mag;
    }
    const pointer = app.pointer;
    const pick = this.pointerGround();
    let right = app.gamepad.connected ? app.gamepad.rightStick : null;
    // The right thumb aims past the stick's deadzone and fires when pushed further out.
    const aimThumb = sticks ? sticks.vector(1) : null;
    const push = aimThumb ? Math.hypot(aimThumb.x, aimThumb.y) : 0;
    if (aimThumb && push > this.aim.deadzone) right = aimThumb;
    // With sticks on screen the pointer is a finger on a control, never a cursor to aim at.
    let aim = this.aim.update(sticks ? { from: p, stick: right, camera: this.camera } : { from: p, stick: right, pointer: { x: pointer.x, y: pointer.y }, pointerGround: pick, camera: this.camera });
    let aimZ: number | undefined;
    let aimDist: number | undefined;
    if (this.aim.device === "stick") {
      const visible = y.sentries.filter((s) => s.state !== "dead" && y.fog.sees(s.x, s.y));
      aim = this.assist.apply(p.x, p.y, aim, visible, (s) => y.world.clear(p.x, p.y, s.x, s.y, p.z + CHEST, s.z + CHEST));
      const t = this.assist.target;
      if (t) {
        aimZ = t.z + CHEST;
        aimDist = Math.hypot(t.x - p.x, t.y - p.y);
      }
      this.grenadeTarget = { x: p.x + Math.cos(aim) * 170, y: p.y + Math.sin(aim) * 170 };
    } else {
      this.assist.reset();
      aimZ = pick.z + CHEST;
      aimDist = Math.hypot(pick.x - p.x, pick.y - p.y);
      this.grenadeTarget = { x: pick.x, y: pick.y };
    }
    const mouseFire = pointer.down && pointer.button === 0 && pointer.type === "mouse" && !this.hud.covers(pointer.x, pointer.y);
    const fire = !this.aimingGrenade && (app.input.isDown("fire") || mouseFire || push > TOUCH_FIRE);
    const c: Controls = { moveX, moveY, aim, aimZ, aimDist, fire, weapon: this.wantWeapon, reload: this.wantReload };
    this.wantWeapon = undefined;
    this.wantReload = false;
    return c;
  }

  override onPointerDown(): void {
    if (this.app.pointer.button === 2) this.setGrenade(true);
  }

  override onPointerUp(): void {
    if (this.aimingGrenade && this.app.pointer.button === 2) this.setGrenade(false);
  }

  // ----------------------------------------------------------------------------- frame

  override update(dt: number): void {
    const y = this.yard;
    const before = { x: y.player.x, y: y.player.y };
    y.step(dt, this.ended ? { moveX: 0, moveY: 0, aim: y.player.aim, fire: false } : this.readControls());
    if (dt > 0) {
      this.walked.x = (y.player.x - before.x) / dt;
      this.walked.y = (y.player.y - before.y) / dt;
    }
    this.drain();
    this.effects.update(dt);
    this.set.weather(dt);
    this.syncActors(dt);
    this.syncAim();
    this.refog(false);
    this.updatePops(dt);
    this.hurtFlash = Math.max(0, this.hurtFlash - dt * 2.2);
    this.hitMark = Math.max(0, this.hitMark - dt * 6);
    this.look(dt);
    // The last blow gets a moment to land before the card.
    if (!this.ended && (y.cleared || !y.alive)) {
      this.ended = true;
      this.endIn = 0.9;
    }
    if (this.endIn > 0 && (this.endIn -= dt) <= 0) this.finish(y.cleared && y.alive);
  }

  /** The camera leans a little toward the aim, so there is more to see where the gun points. */
  private look(dt: number): void {
    const p = this.yard.player, lean = this.ended || this.app.accessibility.reducedMotion ? 0 : 30, k = Math.min(1, dt * 3);
    const x = p.x + Math.cos(p.aim) * lean, yy = p.y + Math.sin(p.aim) * lean, g = this.cameraGround;
    // Follow the body at once and ease only the lean.
    const dx = this.walked.x * dt, dy = this.walked.y * dt;
    g.x += dx + (x - g.x - dx) * k;
    g.y += dy + (yy - g.y - dy) * k;
    g.z = p.z;
  }

  /** Turn the simulation's events into sparks, sounds, decals and shakes. */
  private drain(): void {
    const y = this.yard;
    const audio = this.app.audio;
    const muzzles = new Set<string>();
    for (const f of y.fx.splice(0)) {
      switch (f.kind) {
        case "shot":
          this.tracer(f);
          break;
        case "blast": {
          this.effects.explosion(f.x, f.y, f.z, f.radius);
          audio.play("boom");
          this.camera.shake(f.radius > 80 ? 8 : 4, 0.4);
          this.hitStop(f.radius > 80 ? 0.045 : 0.02);
          this.app.haptic("heavy");
          break;
        }
        case "tile": {
          this.set.setTile(f.col, f.row, f.from, f.to);
          if (f.destroyed) this.decals.freeCell(f.col, f.row);
          const wood = f.from === CRATE || f.from === CRATE_SPLIT;
          if (f.from !== BARREL) this.effects.crumble((f.col + 0.5) * CELL, (f.row + 0.5) * CELL, levelsOf(f.from) * TILE.rise, wood, f.destroyed);
          audio.play(f.destroyed ? "smash" : "crack");
          break;
        }
        case "hurt": {
          this.pop(f.amount >= 1 ? String(Math.round(f.amount)) : "·", f.x, f.y, f.z, f.target === "operative" ? 0xff7a66 : 0xffe1a0);
          if (f.target === "operative") {
            this.hurtFlash = Math.min(1, this.hurtFlash + 0.45);
            this.camera.shake(2.5, 0.15);
            this.figure.hurt();
            audio.play("hurt");
          } else {
            this.hitMark = 1;
            this.hitKill = f.killed;
            Object.assign(this.hitAt, { x: f.x, y: f.y, z: f.z + 6 });
          }
          if (f.target === "sentry" && f.killed) {
            const s = this.nearest(f.x, f.y);
            this.sentryViews.get(s.id)?.wreck();
            this.effects.burn(s.x, s.y, s.z + 12, 7, 0.65);
            this.hitStop(0.07);
            audio.play("kill");
            this.pop("DOWN", f.x, f.y, f.z + 16, 0xffb547);
            shell.saves?.autosave({ yard: y.save(), cleared: 0 });
          } else if (f.target === "sentry") audio.play("ping");
          break;
        }
        case "spotted": {
          const s = y.sentries.find((q) => q.id === f.id);
          if (s && y.fog.sees(s.x, s.y)) {
            this.pop("!", s.x, s.y, s.z + 44, 0xff5a46);
            audio.play("alert");
          }
          break;
        }
        case "reload":
          audio.play("reload");
          break;
        case "throw":
          audio.play("throw");
          break;
        case "bounce":
          audio.play("clink");
          break;
        case "bolt":
          if (!this.known.has(f.id)) {
            this.known.add(f.id);
            this.boltFired(f);
          }
          if (y.fog.sees(f.x, f.y)) {
            this.trails.push(f.id, f.x, f.y, f.z);
            this.lights.track(f.id, f.x, f.y, f.z, { color: 0xff5a3a, radius: 92, intensity: 0.95, fade: 0.1 });
          }
          break;
        case "empty":
          audio.play("click");
          break;
      }
      if (f.kind === "shot" && f.weapon !== "bolt") {
        const key = `${f.weapon}${Math.round(f.x0)},${Math.round(f.y0)}`;
        if (!muzzles.has(key)) {
          muzzles.add(key);
          const [mx, my, mz] = this.heroMuzzle() ?? [f.x0, f.y0, f.z + 2];
          this.effects.muzzle([mx, my, mz], y.player.aim, this.camera.screenAngle(Math.cos(y.player.aim), Math.sin(y.player.aim), 0), f.weapon === "shotgun");
          this.figure.fire();
          audio.play(f.weapon);
          this.camera.shake(f.weapon === "shotgun" ? 2.2 : 0.6, 0.08);
        }
      }
    }
  }

  /** Where the operative's painted barrel ends, for the flash and tracer; the shot itself comes from the sim. */
  private heroMuzzle(): [number, number, number] | null {
    return this.hero.pointInWorld("muzzle", MUZZLE_FORWARD);
  }

  private tracer(f: Extract<Fx, { kind: "shot" }>): void {
    // The sim fires from the body; the tracer leaves the painted barrel.
    if (f.weapon !== "bolt") this.effects.tracer(this.heroMuzzle() ?? [f.x0, f.y0, f.z], f);
    this.effects.impact(f);
  }

  private nearest(x: number, yy: number): Sentry {
    return this.yard.sentries.reduce((a, b) => (Math.hypot(b.x - x, b.y - yy) < Math.hypot(a.x - x, a.y - yy) ? b : a));
  }

  /** A bolt has just left a sentry: kick its barrels and flash the one that fired. */
  private boltFired(f: Extract<Fx, { kind: "bolt" }>): void {
    const s = this.nearest(f.x, f.y), view = this.sentryViews.get(s.id);
    if (!view || view.dead) return;
    view.fire();
    if (!this.yard.fog.isVisible(s.col, s.row)) return;
    const m = view.muzzle() ?? [f.x, f.y, f.z];
    this.fx.spawn({ sprite: "muzzle.1", x: m[0], y: m[1], z: m[2], life: 0.06, scale: 0.8, tint: 0xff9a80, rot: this.camera.screenAngle(Math.cos(s.facing), Math.sin(s.facing), 0), depthBias: 14 });
    this.lights.flash(m[0], m[1], m[2], { color: 0xff6a48, radius: 130, intensity: 1, life: 0.1 });
    this.app.audio.play("zap");
  }

  private pop(text: string, x: number, y: number, z: number, color: number): void {
    let p = this.pops.find((q) => q.age >= 0.8);
    if (!p) {
      if (this.pops.length >= 24) p = this.pops.reduce((a, b) => (a.age > b.age ? a : b));
      else {
        p = { label: this.world.add(new Label("", 0, 0, { align: "center", shadow: INK, font: { ...UI_FONT, size: 15, weight: 700 } })), age: 0 };
        this.pops.push(p);
      }
    }
    p.label.text = text;
    p.label.color = color;
    p.label.setPosition(x + (this.effectRng.next() - 0.5) * 8, y);
    p.label.z = z;
    p.label.depthBias = 60;
    p.label.visible = true;
    p.label.alpha = 1;
    p.age = 0;
  }

  private updatePops(dt: number): void {
    for (const p of this.pops) {
      if (p.age >= 0.8) continue;
      p.age += dt;
      p.label.z += dt * 30;
      p.label.alpha = Math.min(1, (0.8 - p.age) * 4);
      if (p.age >= 0.8) p.label.visible = false;
    }
  }

  private syncActors(dt: number): void {
    const y = this.yard;
    const p = y.player;
    this.figure.pose(dt, { x: p.x, y: p.y, z: p.z, aim: p.aim, vx: this.walked.x, vy: this.walked.y, shotgun: y.gun.def.id === "shotgun", reloading: y.gun.reloading ? y.gun.reloadProgress : null, alive: y.alive, flash: p.flash });
    this.torch.visible = y.alive;
    if (y.alive) this.torch.aim(p.x, p.y, this.hero.heading, 0.85, 250, p.z + CHEST + 8, CHEST);
    this.lights.track("hero", p.x, p.y, p.z + 26, { color: 0xb8d0ec, radius: 105, intensity: 0.42, fade: 0.3 });
    for (const s of y.sentries) {
      const view = this.sentryViews.get(s.id)!, cone = this.cones.get(s.id)!, seen = y.fog.isVisible(s.col, s.row), alert = s.state === "alert";
      const health = s.health.hp / s.health.max;
      view.pose(dt, { facing: s.facing, health, alert, seen, explored: y.fog.isExplored(s.col, s.row), flash: s.flash });
      cone.visible = seen && s.state !== "dead";
      if (s.state === "dead") continue;
      if (cone.visible) {
        cone.tint = alert ? 0xff5420 : 0xffa050;
        cone.strength = alert ? 0.75 : 0.6;
        // The same cone the simulation tests, drawn at the operative's height.
        cone.aim(s.x, s.y, s.facing, alert ? SENTRY_FOV * 1.5 : SENTRY_FOV, SENTRY_RANGE, s.z + SENTRY_EYE, CHEST + 6);
        this.lights.track(`eye${s.id}`, s.x, s.y, s.z + 26, { color: alert ? 0xff4a30 : 0xff9a60, radius: alert ? 96 : 74, intensity: alert ? 0.75 : 0.5, fade: 0.2 });
      }
      if (health < 0.5 && seen) {
        const left = (this.fizz.get(s.id) ?? 0.2) - dt;
        if (left <= 0) this.effects.fizz(s.x, s.y, s.z + 28);
        this.fizz.set(s.id, left <= 0 ? 0.35 + this.effectRng.next() * 0.9 : left);
      }
    }
    this.bolts.freeAll();
    for (const b of y.bolts) if (y.fog.sees(b.x, b.y)) this.bolts.spawn({ x: b.x, y: b.y, z: b.z, vx: b.vx, vy: b.vy, vz: b.slope * Math.hypot(b.vx, b.vy) });
    this.nades.freeAll();
    for (const g of y.grenadesInFlight) {
      const blink = g.fuse < 0.5 && Math.floor(g.fuse * 16) % 2 === 0;
      this.nades.spawn({ x: g.t.x, y: g.t.y, z: g.t.z, scale: 1.25, tint: blink ? 0xff8a6a : 0xffffff });
      if (blink) this.lights.flash(g.t.x, g.t.y, g.t.z + 4, { color: 0xff4a2a, radius: 46, intensity: 0.8, life: 0.03 });
    }
  }

  private syncAim(): void {
    const y = this.yard;
    const p = y.player;
    const pick = this.aim.device === "pointer" ? this.pointerGround() : null;
    this.reticle.visible = y.alive && !this.ended && !this.aimingGrenade;
    if (pick) {
      this.reticle.setPosition(pick.x, pick.y);
      this.reticle.z = pick.z;
    } else {
      const d = 120;
      const rx = p.x + Math.cos(p.aim) * d, ry = p.y + Math.sin(p.aim) * d;
      this.reticle.setPosition(rx, ry);
      this.reticle.z = y.heightAt(rx, ry);
    }
    const t = this.assist.target;
    this.lock.visible = !!t && this.aim.device === "stick";
    if (t) {
      this.lock.setPosition(t.x, t.y);
      this.lock.z = t.z;
    }
    this.arc.freeAll();
    this.blastRing.visible = this.aimingGrenade && y.grenades > 0;
    if (this.blastRing.visible) {
      const prev = y.previewThrow(this.grenadeTarget.x, this.grenadeTarget.y);
      for (const pt of prev.path) this.arc.spawn({ x: pt.x, y: pt.y, z: pt.z, alpha: 0.85, scale: 0.9 });
      this.blastRing.setPosition(prev.end.x, prev.end.y);
      this.blastRing.z = prev.end.z;
    }
  }

  /** Hand the stage a new fog when the simulation's changed. */
  private refog(all: boolean): void {
    const y = this.yard;
    if (!all && y.fogChanged.length === 0) return;
    this.set.setFog((c, r) => (y.fog.isVisible(c, r) ? 2 : y.fog.isExplored(c, r) ? 1 : 0), all);
    y.fogChanged.length = 0;
  }

  /** Where a point of the yard draws, in the screen's logical units. */
  screenOf(x: number, y: number, z: number): [number, number] {
    const m = this.camera.matrix(), sx = x - y, sy = (x + y) / 2 - z;
    return [m[0] * sx + m[4], m[3] * sy + m[5]];
  }

  // ----------------------------------------------------------------------------- flow

  private pauseGame(): void {
    this.aimingGrenade = false;
    this.grenadeFinger = null;
    this.app.scenes.push(new PauseScene({ settings: shell.settings ?? undefined, onQuit: () => this.quit() }), { overlay: true });
  }

  private quit(): void {
    if (!this.ended) shell.saves?.autosave({ yard: this.yard.save(), cleared: 0 });
    this.app.scenes.change(title(this.app), { transition: "fade", duration: 0.4 });
  }

  private finish(won: boolean): void {
    this.ended = true;
    this.aimingGrenade = false;
    this.grenadeFinger = null;
    if (this.sticks) this.sticks.visible = false;
    shell.saves?.delete(0);
    const L = this.hud.layout();
    // A phone's HUD row reaches further down the screen: the card sits a little lower.
    const card = this.ui.add(new Anchor({ x: "center", y: "center", dy: L.touch ? (this.compact ? 14 : 0) : -212 }));
    card.add(new Plate(-250, -110, 500, 220, won ? 0xffb547 : 0xff6a56));
    card.add(new Label(won ? "YARD CLEAR" : "OPERATIVE DOWN", 0, -76, { align: "center", color: won ? 0xffb547 : 0xff6a56, shadow: INK, font: { ...UI_FONT, size: 34, weight: 700 } }));
    const y = this.yard;
    const line = won ? `All six sentries down in ${Math.round(y.time)} s, ${y.grenades} grenades to spare.` : `${y.remaining} of 6 sentries still hold the yard.`;
    card.add(new Label(line, 0, -22, { align: "center", color: 0xe9edf0, font: { ...UI_FONT, size: 16, weight: 600 } }));
    card.add(new Button(won ? "Run it again" : "Try again", -120, 26, 240, L.tap(50), { onPress: () => this.app.scenes.change(new PlayScene(), { transition: "fade", duration: 0.4 }) }));
  }

  /** For the HUD. */
  get hurt(): number {
    return this.hurtFlash;
  }

  get grenadeAiming(): boolean {
    return this.aimingGrenade;
  }

  get aimDevice(): "pointer" | "stick" {
    return this.aim.device;
  }

  get over(): boolean {
    return this.ended;
  }

  /** Whether a thumb holds stick `i` (0 moves, 1 aims). */
  stickHeld(i: number): boolean {
    return !!this.sticks?.held(i);
  }
}

class Plate extends Node2D {
  private t = 0;
  constructor(x: number, y: number, private readonly w: number, private readonly h: number, private readonly accent: number) {
    super(x, y);
  }
  override update(dt: number): void {
    this.t = Math.min(1, this.t + dt * 3);
  }
  override render(ctx: DrawContext): void {
    // The yard sinks behind the card.
    const s = this.scene;
    if (s) ctx.rect(-this.x - s.uiWidth, -this.y - s.uiHeight, s.uiWidth * 3, s.uiHeight * 3, 0x04070b, 0.42 * this.t);
    panel(ctx, { x: 0, y: 0, w: this.w, h: this.h }, this.accent);
    ctx.rect(0, 0, this.w, this.h, 0x070b10, 0.5);
    ctx.rect(0, 0, this.w * this.t, 3, this.accent, 0.95);
  }
}

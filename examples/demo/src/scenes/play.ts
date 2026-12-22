import { damp } from "@blackiron-studio/engine/core";
import { Anchor, AnimatedSprite, Button, type DrawContext, FocusGroup, Label, Light2D, LightPool, NineSlice, Node2D, ParticleEmitter, Rig2D, Scene, Sprite, TouchControls } from "@blackiron-studio/engine/scene";
import { Ambience } from "../audio.ts";
import { BUTTON_SKINS, PHONE_TAP, touchFirst } from "../look.ts";
import { Carried, EmberCompass, LanternKeeper, Tells, Warmth } from "../scenery.ts";
import { BUTTON, DISPLAY_SMALL, SCORE, UI_SMALL, captionFor } from "../fonts.ts";
import { type GameEvent, type GameState, RULES, SHRINE, WORLD_H, WORLD_W, type Wisp, createGame, tick } from "../game.ts";
import { LAMPS, PLACES, placeAt } from "../places.ts";
import { saves } from "../store.ts";
import { BLOOM, Hollow } from "./hollow.ts";
import { OverScene } from "./over.ts";

/** An ember: a flame over a pool of warmth, under a thin column of light that shows above the grass. */
class EmberView extends Node2D {
  readonly light = new Light2D({ radius: 130, color: 0xff9440, intensity: 1, flicker: 0.08 });
  private readonly flame: AnimatedSprite;
  private readonly pool: Sprite;
  private readonly beam: Sprite;
  constructor() {
    super();
    const glow = (sprite: string, sx: number, sy: number, y: number) => {
      const s = this.add(new Sprite(sprite, 0, y));
      s.tint = 0xff9a3a;
      s.additive = s.emissive = true;
      s.scaleX = sx;
      s.scaleY = sy;
      return s;
    };
    this.pool = glow("__blob", 2.6, 1.3, 0);
    this.beam = glow("rise", 1, 1.15, -8);
    this.flame = this.add(new AnimatedSprite("ember"));
    this.flame.emissive = true;
    this.flame.scale = 1.6;
  }
  show(x: number, y: number, t: number, motion: number): void {
    // Sorted by the ground under it, so only what truly stands nearer covers it.
    this.x = x;
    this.y = y + 14;
    const bob = Math.sin(t) * 3 * motion;
    this.flame.y = bob - 14;
    this.flame.speed = motion;
    this.pool.alpha = 0.42 + 0.1 * Math.sin(t * 1.3) * motion;
    this.beam.alpha = 0.5 + 0.1 * Math.sin(t * 0.7) * motion;
    this.light.setPosition(x, y + bob + 4);
  }
}

/** A wisp: pale and drowsy while it drifts, red and stretched back before it lunges. */
class WispView extends Node2D {
  readonly light = new Light2D({ radius: 130, color: 0x9a90ff, intensity: 0.75 });
  readonly trail = new ParticleEmitter({ rate: 14, life: [0.4, 0.9], speed: [4, 16], sprite: "__blob", size: [0.1, 0.24], sizeEnd: 0.2, colors: [0x8a80ff, 0x5a48c0], alpha: [0.5, 0], additive: true, spread: 7 });
  private readonly halo: Sprite;
  private readonly body: AnimatedSprite;
  private heat = 0;
  constructor() {
    super();
    const cold = this.add(new Sprite("wh.shadow.soft", 0, 0));
    cold.scaleX = 0.8;
    cold.scaleY = 0.5;
    this.halo = this.add(new Sprite("__blob"));
    this.halo.additive = true;
    this.body = this.add(new AnimatedSprite("wisp"));
    this.body.emissive = true;
  }
  show(w: Wisp, t: number, motion: number, dt: number, calm: boolean): void {
    const hot = !calm && (w.mode === "wind" || w.mode === "lunge");
    this.heat = damp(this.heat, hot ? 1 : 0, 9, dt);
    // Sorted by its shadow on the ground, 30 units under the middle of it.
    this.x = w.x;
    this.y = w.y + 30;
    const b = this.body, wind = w.mode === "wind" && !calm ? 1 - w.left / RULES.lungeWind : 0;
    b.play(hot ? "wisp.roused" : "wisp");
    b.x = -w.ax * wind * 16;
    b.y = -30 + Math.sin(t * 2.6 + w.phase) * 4 * motion - w.ay * wind * 12;
    b.flipX = w.vx < 0;
    b.rotation = Math.max(-0.5, Math.min(0.5, w.vx * (w.mode === "lunge" ? 0.0022 : 0.0016)));
    b.scaleX = 1.12 - (w.mode === "lunge" ? 0.16 : 0) + wind * 0.22;
    b.scaleY = 1.12 + (w.mode === "lunge" ? 0.2 : 0) - wind * 0.16;
    b.alpha = w.mode === "rest" && !calm ? 0.72 : 1;
    this.halo.y = b.y;
    this.halo.scale = 2 + this.heat * 0.8;
    this.halo.tint = this.trail.config.colors[0] = hot ? 0xff3a50 : 0x9a90ff;
    this.halo.alpha = 0.34 + this.heat * 0.25;
    this.trail.setPosition(w.x, w.y + 12);
    this.light.setPosition(w.x, this.y + b.y);
    this.light.color = hot ? 0xff5060 : 0x9a90ff;
    this.light.intensity = 0.75 + this.heat * 0.6;
  }
}

/** Six moons for the six places, lit as they wake. */
class WakeMoons extends Node2D {
  constructor(private readonly hollow: Hollow, x: number, y: number) {
    super(x, y);
  }
  override render(ctx: DrawContext): void {
    PLACES.forEach((_, i) => {
      const lit = i < this.hollow.state.woken.length;
      ctx.sprite("__disc", i * 15, 0, { sx: 0.32, sy: 0.32, tint: lit ? 0xffd98a : 0x3c5663, alpha: lit ? 1 : 0.8 });
      if (lit) ctx.sprite("__blob", i * 15, 0, { sx: 0.42, sy: 0.42, tint: 0xffb050, alpha: 0.5, additive: true });
    });
  }
}

const TOUCH_SIZE = 64;
const TOUCH_BUTTONS = [
  { action: "pause", label: "II", name: "Pause" },
  { action: "swap", label: "HERO", name: "Hero" },
] as const;

/**
 * The words on the touch buttons, in the HUD's face. The engine's `TouchControls` writes its labels
 * in a fixed 10-unit face, 8 pt on a phone, so it gets empty labels and these sit on its rings
 * (same places: see `TouchControls.buttonRect`). Also tells the screen audit where the buttons are.
 */
class TouchLabels extends Node2D {
  constructor(private readonly always: boolean) {
    super();
  }
  override render(ctx: DrawContext): void {
    const scene = this.scene;
    if (!scene || !(this.always || scene.app.pointer.type === "touch")) return;
    const area = scene.areaOf(this);
    const r = TOUCH_SIZE * 0.55;
    TOUCH_BUTTONS.forEach((b, i) => {
      const x = area.width - TOUCH_SIZE * 1.2 - i * TOUCH_SIZE * 1.4;
      const y = area.height - TOUCH_SIZE * 1.2;
      ctx.text(b.label, x, y - (b.label.length > 2 ? 9 : 11), { align: "center", color: 0xffffff, alpha: 0.75, font: b.label.length > 2 ? UI_SMALL : BUTTON });
      scene.reportTarget(b.name, x - r, y - r, r * 2, r * 2);
    });
  }
}

export class PlayScene extends Scene {
  state!: GameState;
  private hollow!: Hollow;
  private hero!: AnimatedSprite;
  private rig!: Rig2D;
  private keeper!: LanternKeeper;
  /** The blessing's ring, lantern glow and sparks, following whichever hero is showing. */
  private ward!: Sprite;
  private heroFx!: Node2D;
  /** The keeper, or for comparison the knight as a cutout rig, as a sheet, or a painted keeper. K cycles. */
  private heroMode: "vector" | "rig" | "sheet" | "painted" = "vector";
  private warmth!: Warmth;
  private lantern!: Light2D;
  private sparks!: ParticleEmitter;
  private bursts!: ParticleEmitter;
  private wispBursts!: ParticleEmitter;
  private dust!: ParticleEmitter;
  private flashes!: LightPool;
  private wave!: Sprite;
  private readonly embers = new Map<number, EmberView>();
  private readonly wisps = new Map<number, WispView>();
  private readonly sounds = new Ambience();
  private readonly gaze = { x: 0, y: 0 };
  private hearts: Sprite[] = [];
  private route!: Label;
  private routePill!: Node2D;
  private goal = "";
  private goalFor = 0;
  private score!: Label;
  private banner!: Node2D;
  private pausePanel!: Node2D;
  private dawnPanel!: Node2D;
  private keyHints!: Node2D;
  private hud: Node2D[] = [];
  private readonly touch: Node2D[] = [];
  private readonly focus = new FocusGroup();
  private builtCompact = false;
  private pausedFlag = false;
  private t = 0;
  private ending = false;
  /** Every place is awake: the wood celebrates and the rules hold still until the player walks on. */
  private dawn = false;
  private glow = 1;
  private danger = 0;
  private walked = 0;
  private place = -1;
  private seen = new Set<number>();
  private bestScore = 0;
  private pointerWalking = false;

  constructor(private readonly seed: string | number = Date.now()) {
    super();
    this.name = "play";
  }

  /** Less motion was asked for: no shake, flicker, sway or drifting camera. */
  private get calm(): boolean {
    return this.app.accessibility.reducedMotion;
  }

  override ready(): void {
    const app = this.app;
    this.state = createGame(this.seed);
    this.hollow = new Hollow(this.world, this.state);
    this.hollow.air.motion = this.calm ? 0 : 1;
    const { woods, shadows, lights, air } = this.hollow, p = this.state.player;
    this.camera.bounds = { x: 0, y: 0, w: WORLD_W, h: WORLD_H };
    this.camera.zoom = 1.2;
    this.gaze.x = p.x;
    this.gaze.y = p.y - 30;
    this.camera.follow(this.gaze, 5);

    this.hero = woods.add(new AnimatedSprite("knight.idle"));
    this.hero.facing = "right";
    this.hero.scale = 1.12;
    this.rig = woods.add(new Rig2D("knight-rig"));
    this.rig.scaleX = this.rig.scaleY = 1.1;
    this.rig.play("idle");
    this.keeper = woods.add(new LanternKeeper());
    this.warmth = new Warmth(shadows, woods);
    shadows.add(new Tells(this.state, RULES.lungeWind, RULES.lungeSpeed * RULES.lungeTime));
    this.wave = shadows.add(new Sprite("wave", SHRINE.x, SHRINE.y + 10));
    this.wave.additive = true;
    this.wave.alpha = 0;
    this.heroFx = woods.add(new Node2D());
    this.ward = shadows.add(new Sprite("wave"));
    this.ward.tint = 0x9fe8ff;
    this.ward.additive = true;
    const spark = { sprite: "spark", additive: true, sizeEnd: 0.2 };
    this.sparks = this.heroFx.add(new ParticleEmitter({ rate: 9, life: [0.4, 0.9], speed: [8, 30], angle: [-2.5, -0.6], gravity: -36, size: [0.3, 0.6], colors: [0xffd36b, 0xff9a3a, 0xfff2b0], alpha: [0.9, 0], spread: 4, seed: 4, ...spark }, 12, -12));
    this.lantern = lights.add(new Light2D({ radius: 400, color: 0xffa858, intensity: 1.5, flicker: 0.06, falloff: 1.25 }));
    this.flashes = lights.add(new LightPool({ capacity: 12 }));
    this.dust = this.world.add(new ParticleEmitter({ life: [0.3, 0.6], speed: [6, 26], angle: [-2.8, -0.3], gravity: 20, sprite: "__blob", size: [0.1, 0.22], colors: [0x8fa890], alpha: [0.3, 0], seed: 3 }));
    this.bursts = this.world.add(new ParticleEmitter({ life: [0.5, 1.2], speed: [50, 190], gravity: -20, drag: 2.4, size: [0.5, 1.3], spin: 3, colors: [0xffd36b, 0xff9a3a, 0xfff2b0, 0xffffff], alpha: [1, 0], seed: 8, ...spark }));
    this.wispBursts = this.world.add(new ParticleEmitter({ life: [0.4, 1.1], speed: [40, 140], drag: 3, size: [0.14, 0.4], colors: [0xa8a0ff, 0xe8e4ff, 0xff6070], alpha: [0.8, 0], seed: 12, ...spark, sprite: "__blob" }));
    this.dust.emitting = this.bursts.emitting = this.wispBursts.emitting = false;
    woods.add(new Carried(this.state, air));
    this.keeper.onStep = () => this.footstep();
    if (this.calm) for (const l of lights.findAll(Light2D)) l.flicker = 0;

    for (const e of this.state.embers) this.addEmber(e.id);
    for (const w of this.state.wisps) this.addWisp(w.id);

    this.bestScore = saves.load().best;
    this.buildHud();
    // On a touch screen the stick and buttons show from the start, not only after the first touch.
    const always = this.screenInfo.touch;
    this.touch.push(this.ui.add(new TouchControls({ stick: { left: "left", right: "right", up: "up", down: "down" }, buttons: TOUCH_BUTTONS.map((b) => ({ action: b.action, label: "" })), size: TOUCH_SIZE, always })), this.ui.add(new TouchLabels(always)));
    this.syncPresentation(0);
    app.audio.setMood("night0");
    this.sounds.start(app.audio);
  }

  override exit(): void {
    this.sounds.stop();
  }

  /**
   * HUD: small glass plates in the corners, clear of the notch, and a compass at the foot. Help and
   * goals come and go. A phone (`ui.minPoints` shows a unit at 0.8 pt there) gets 14-unit captions
   * and 56-unit buttons.
   */
  private buildHud(): void {
    for (const node of this.hud) node.destroy();
    this.hearts = [];
    const compact = (this.builtCompact = this.compact);
    const caption = captionFor(compact);

    const topLeft = this.ui.add(new Anchor({ x: "left", y: "top", safe: 16, safeArea: true }));
    topLeft.add(new NineSlice("wh.ui.plate", -4, -4, 112, 44, 16));
    for (let i = 0; i < RULES.lives; i++) this.hearts.push(topLeft.add(new Sprite("heart", 8 + i * 30, 6)));
    for (const h of this.hearts) h.scale = 0.86;
    const topRight = this.ui.add(new Anchor({ x: "right", y: "top", safe: 16, safeArea: true }));
    topRight.add(new NineSlice("wh.ui.plate", -112, -4, 116, 66, 16));
    topRight.add(new Sprite("wh.ui.ember", -90, 19)).scale = 1.1;
    const scoreBox = topRight.add(new Node2D(-14, 0));
    this.score = scoreBox.add(new Label(`${this.state.score}`, 0, 0, { font: SCORE, align: "right", color: 0xffd98a, shadow: 0x2a1406 }));
    topRight.add(new WakeMoons(this.hollow, -91, 47));

    const compass = this.ui.add(new Anchor({ x: "center", y: "bottom", dy: -76, safeArea: true }));
    compass.add(new EmberCompass(this.state, this.hollow.air));
    this.routePill = compass.add(new Node2D(0, 38));
    const pillW = compact ? 236 : 212;
    this.routePill.add(new NineSlice("wh.ui.pill", -pillW / 2, 0, pillW, 28, 12));
    this.route = this.routePill.add(new Label("", 0, compact ? 6 : 7, { font: caption, align: "center", color: 0xd8e8dc }));
    this.goal = "";
    // Key hints, for keys: a few seconds at the start and while paused, never beside a touch stick.
    const hint = this.ui.add(new Anchor({ x: "left", y: "bottom", safe: 16, dy: -34, safeArea: true }));
    let hx = 0;
    for (const [key, what] of [["WASD", "Move"], ["ESC", "Pause"], ["K", "Hero"]] as const) {
      const kw = key.length > 1 ? 18 + key.length * 9 : 28;
      hint.add(new NineSlice("wh.ui.key", hx, 0, kw, 28, 9));
      hint.add(new Label(key, hx + kw / 2, compact ? 5 : 6, { font: caption, align: "center", color: 0xe8f2ee }));
      hint.add(new Label(what, hx + kw + 8, 5, { font: UI_SMALL, color: 0xa9c6c0, shadow: 0x02060c }));
      hx += kw + 8 + what.length * 8 + 22;
    }
    this.keyHints = hint;

    this.banner = this.ui.add(new Anchor({ x: "center", y: "top", dy: 22 }));
    this.banner.visible = false;

    const bh = compact ? PHONE_TAP : 48;
    // On a phone the taller panels sit a little higher, clear of the compass.
    const panel = (title: string, line: string, buttons: readonly (readonly [string, string])[]) => {
      const h = 144 + bh * 2 + (line ? 26 : 0);
      const box = this.ui.add(new Anchor({ x: line ? "right" : "center", y: "center", dy: compact ? -24 : 0, w: 360, h, ...(line ? { safe: compact ? 20 : 96, safeArea: true } : {}) }));
      box.add(new NineSlice("wh.ui.plate", -6, -6, 372, h + 12, 16));
      box.add(new Label(title, 180, 24, { font: DISPLAY_SMALL, align: "center", color: 0xffd98a, shadow: 0x2a1406, maxWidth: 330 }));
      box.add(new Sprite("wh.ui.rule", 180, 82));
      const top = line ? 130 : 104;
      if (line) box.add(new Label(line, 180, 98, { font: UI_SMALL, align: "center", color: 0xd8e8dc, maxWidth: 330 }));
      buttons.forEach(([text, action], i) => box.add(new Button(text, 30, top + i * (12 + bh), 300, bh, { action, style: { font: BUTTON, skin: i ? BUTTON_SKINS.quiet : BUTTON_SKINS.primary, text: i ? 0xe8f2ee : 0x2a1406, ...(i ? {} : { textShadow: null }) } })));
      box.visible = false;
      return box;
    };
    this.pausePanel = panel("PAUSED", "", [["RESUME", "pause"], ["QUIT TO TITLE", "quit"]]);
    this.pausePanel.visible = this.pausedFlag;
    const s = this.state, took = `${Math.floor(s.time / 60)}:${String(Math.floor(s.time % 60)).padStart(2, "0")}`;
    this.dawnPanel = panel("AWAKE", `${s.score} embers brought home in ${took}`, [["WALK ON", "wander"], ["TITLE", "quit"]]);
    this.focus.items = this.dawnPanel.findAll(Button);
    this.hud = [topLeft, topRight, compass, hint, this.banner, this.pausePanel, this.dawnPanel];
    this.uiChanged();
  }

  /** A few words over the wood that rise, stay and fade. */
  private announce(title: string, line: string, seconds = 2.6): void {
    const b = this.banner;
    b.clear();
    const scrim = b.add(new Sprite("wh.ui.scrim", 0, 26));
    scrim.scaleX = 3;
    scrim.scaleY = 1.2;
    scrim.alpha = 0.8;
    b.add(new Label(title, 0, 0, { font: DISPLAY_SMALL, align: "center", color: 0xffe0a0, shadow: 0x2a1406 }));
    if (line) b.add(new Label(line, 0, 46, { font: UI_SMALL, align: "center", color: 0xd8e8e4, shadow: 0x02060c }));
    b.visible = true;
    b.alpha = 0;
    this.tweens.to(b, { alpha: 1 }, 0.35);
    this.tweens.to(b, { alpha: 0 }, 0.7, { delay: seconds, onDone: () => (b.visible = false) });
  }

  override onResize(): void {
    if (!this.attachedApp || !this.hud.length || this.compact === this.builtCompact) return;
    const open = this.dawnPanel.visible;
    this.buildHud();
    this.dawnPanel.visible = open;
  }

  private addEmber(id: number): void {
    const view = this.hollow.woods.add(new EmberView());
    this.embers.set(id, view);
    if (this.calm) view.light.flicker = 0;
    this.hollow.lights.add(view.light);
  }

  private addWisp(id: number): void {
    const view = this.hollow.woods.add(new WispView());
    this.wisps.set(id, view);
    this.world.add(view.trail);
    this.hollow.lights.add(view.light);
  }

  private dropWisp(id: number): void {
    const view = this.wisps.get(id);
    if (!view) return;
    this.wispBursts.burst(22, view.x, view.y - 30);
    view.trail.emitting = false;
    this.tweens.after(1.2, () => view.trail.destroy());
    view.light.destroy();
    view.destroy();
    this.wisps.delete(id);
  }

  private footstep(): void {
    const p = this.state.player;
    if (p.wading) this.hollow.waters.ring(p.x, p.y - 2);
    else this.dust.burst(3, p.x, p.y - 2);
    this.app.audio.play(p.wading ? "splash" : "step", { pitch: 0.9 + ((this.t * 7) % 1) * 0.25 });
  }

  private setPaused(v: boolean): void {
    this.pausedFlag = v;
    this.pointerWalking = false;
    this.pausePanel.visible = v;
    this.world.paused = v;
    this.timeScale = v ? 0 : 1;
    this.keyHints.alpha = v || this.walked < 3 ? 1 : 0;
    this.uiChanged();
    this.app.audio.play("click");
  }

  override onPointerDown(): void { this.pointerWalking = !this.pausedFlag; }
  override onPointerUp(): void { this.pointerWalking = false; }

  override onAction(name: string, pressed: boolean): void {
    if (this.dawnPanel.visible) {
      if ((name === "up" || name === "down") && pressed) this.focus.move(name === "up" ? -1 : 1);
      else if (name === "wander" && pressed) this.wander();
      else if (name === "confirm" && pressed) this.onAction((this.focus.current as Button | null)?.action ?? "wander", true);
      else if (name === "quit" && pressed) this.toTitle();
      return;
    }
    if (name === "swap" && pressed) {
      // Rigged knight, the knight's sheet, or the painted lantern-bearer, on the same ground.
      this.heroMode = this.heroMode === "vector" ? "rig" : this.heroMode === "rig" ? "sheet" : this.heroMode === "sheet" ? "painted" : "vector";
      this.hero.play(this.heroMode === "sheet" ? "knight.idle" : "hero.idle", true);
      return;
    }
    if (!pressed || this.ending) return;
    if (name === "pause" && !this.dawn) this.setPaused(!this.pausedFlag);
    else if (name === "quit" && this.pausedFlag) this.toTitle();
    else if (name === "mute") {
      const muted = this.app.audio.toggleMuted();
      const data = saves.load();
      data.muted = muted;
      saves.save(data);
    }
  }

  private toTitle(): void {
    const { TitleScene } = titleModule;
    this.app.scenes.change(new TitleScene());
  }

  override update(dt: number): void {
    // A scene-change tween can detach this scene just before its update runs (see Scene.updateTree).
    if (this.pausedFlag || !this.attachedApp) return;
    this.t += dt;
    const app = this.app;
    const s = this.state;

    // Input: keys or pad, or hold the pointer to walk toward it.
    let dir = app.input.vector("left", "right", "up", "down");
    if (dir.x === 0 && dir.y === 0 && app.gamepad.connected) dir = { x: app.gamepad.leftStick.x, y: app.gamepad.leftStick.y };
    if (dir.x === 0 && dir.y === 0 && this.pointerWalking && app.pointer.down && !this.hoveredControl && app.pointer.type !== "touch") {
      const [wx, wy] = this.screenToWorld(app.pointer.x, app.pointer.y);
      const dx = wx - s.player.x;
      const dy = wy - (s.player.y - 16);
      const d = Math.hypot(dx, dy);
      if (d > 12) dir = { x: dx / d, y: dy / d };
    }

    if (this.dawn) s.player.moving = false;
    else {
      for (const ev of tick(s, dir, dt)) this.handle(ev);
      if (s.player.moving) this.walked += dt;
    }
    this.hollow.update(dt);
    this.syncPresentation(dt);
    this.watch(dt);
  }

  /** Establish poses before the first draw as well as after simulation; never advances game rules. */
  private syncPresentation(dt: number): void {
    const s = this.state, p = s.player, { air, waters, casts } = this.hollow, { motion } = air;

    // Hero.
    this.hero.x = this.rig.x = this.keeper.x = this.heroFx.x = p.x;
    this.hero.y = this.rig.y = this.keeper.y = this.heroFx.y = p.y;
    air.x = p.x;
    air.y = p.y;
    this.ward.visible = s.blessing > 0;
    this.ward.setPosition(p.x, p.y - 4);
    this.ward.alpha = Math.min(1, s.blessing * 2) * 0.6;
    this.ward.scale = 0.85 + 0.06 * Math.sin(s.time * 6) * motion;
    const rigMode = this.heroMode === "rig";
    if (rigMode) {
      this.rig.face(p.facing);
      if (p.hurt > 0) {
        if (this.rig.current !== "hurt") this.rig.play("hurt");
      } else this.rig.play(p.moving ? "walk" : "idle");
    } else if (this.heroMode === "sheet") {
      // The set picks the side's frames; a missing side would mirror.
      this.hero.facing = p.facing === -1 ? "left" : "right";
      this.hero.play(p.hurt > 0 ? "knight.hurt" : p.moving ? "knight.walk" : "knight.idle");
    } else {
      this.hero.flipX = p.facing === -1;
      this.hero.play(p.moving ? "hero.walk" : "hero.idle");
    }
    const vector = this.heroMode === "vector", k = this.keeper;
    this.rig.visible = rigMode;
    this.hero.visible = !rigMode && !vector;
    k.visible = vector;
    k.moving = p.moving;
    k.facing = p.facing;
    k.vx = p.vx;
    if (p.moving) k.away = p.vy < -60 && Math.abs(p.vy) > Math.abs(p.vx) * 0.8;
    else if (p.hurt > 0 || this.dawn) k.away = false;
    k.hurt = p.hurt > RULES.invulnerable - 0.7;
    // After a hit the keeper is safe for a moment: see-through, a slow breath rather than a blink.
    this.hero.alpha = this.rig.alpha = k.alpha = p.hurt > 0 && !this.ending ? 0.62 + 0.18 * Math.sin(this.t * 9) * motion : 1;
    const lx = vector ? k.lanternX : p.facing === -1 ? -12 : 12;
    const ly = vector ? k.lanternY : -12;
    this.warmth.set(p.x, p.y, lx, ly, this.glow, this.t, motion);
    this.sparks.x = lx;
    this.sparks.y = ly - 4;
    this.sparks.emitting = this.glow > 0.5;
    k.lantern.alpha = 0.35 + 0.65 * this.glow;
    this.lantern.x = p.x + lx;
    this.lantern.y = p.y + ly - 2;
    this.lantern.intensity = 1.5 * this.glow;
    this.lantern.radius = 220 + 180 * this.glow;
    casts.from.x = p.x + lx;
    casts.from.y = p.y + ly;
    casts.from.reach = 330 * this.glow;
    waters.mirrored.push([p.x + lx, p.y, 40, 0xffc070, this.glow]);

    air.notable = [...s.wisps, ...s.embers];
    for (const e of s.embers) this.embers.get(e.id)?.show(e.x, e.y, this.t * 3 + e.phase, motion);
    for (const w of s.wisps) {
      this.wisps.get(w.id)?.show(w, this.t, motion, dt, s.blessing > 0 || this.ending);
      waters.mirrored.push([w.x, w.y + 30, 34, 0x9a90ff, 0.7]);
    }
    // Look a little ahead, and lean toward what a place has to show.
    const at = placeAt(p.x, p.y), lean = at >= 0 || Math.hypot(p.x - SHRINE.x, p.y - SHRINE.y) < 300;
    const [ex, ey] = at < 0 ? [SHRINE.x, SHRINE.y - 60] : PLACES[at].focus;
    this.gaze.x = p.x + (this.calm ? 0 : p.vx * 0.2) + (lean ? Math.max(-110, Math.min(110, (ex - p.x) * 0.45)) : 0);
    this.gaze.y = p.y - 30 + (this.calm ? 0 : p.vy * 0.14) + (lean ? Math.max(-120, Math.min(90, (ey - p.y) * 0.55)) : 0);
    const audio = this.attachedApp?.audio;
    if (audio) {
      audio.listener.x = p.x;
      audio.listener.y = p.y;
      this.sounds.update(audio, p.x, p.y, air.total);
    }

    // HUD.
    this.hearts.forEach((h, i) => (h.sprite = i < p.lives ? "heart" : "heart.empty"));
    this.score.text = `${s.score}`;
    const goal = s.score - s.offerings >= 3 ? "BRING THEM TO THE SHRINE" : s.score ? "FOLLOW THE COMPASS" : "GATHER THREE EMBERS";
    if (goal !== this.goal) {
      this.goal = goal;
      this.goalFor = 6;
      this.route.text = goal;
    }
    this.goalFor -= dt;
    this.routePill.alpha = Math.max(0, Math.min(1, this.goalFor));
    this.keyHints.visible = !this.touchHud();
    if ((this.walked > 3 || this.t > 14) && !this.dawn) this.keyHints.alpha = Math.max(0, this.keyHints.alpha - dt);
  }

  /** The player is on touch, so the key hints stay out of the way of the stick. */
  private touchHud(): boolean {
    return touchFirst(this);
  }

  /** What the eye should notice: danger closing in at the edges, and the name of a place on arrival. */
  private watch(dt: number): void {
    const s = this.state, p = s.player;
    let near = 0;
    if (!this.dawn && s.blessing <= 0) for (const w of s.wisps) near = Math.max(near, (1 - Math.hypot(w.x - p.x, w.y - p.y) / 260) * (w.mode === "wind" || w.mode === "lunge" ? 1.4 : 0.7));
    this.danger = damp(this.danger, Math.min(1, near), 5, dt);
    const base = this.app.basePost, awake = this.hollow.air.total;
    if (!this.ending) {
      this.post.vignette = (base.vignette ?? 0) + this.danger * 0.4 - awake * 0.1;
      this.post.saturation = 0.98 + awake * 0.22 - this.danger * 0.1;
    }
    const at = placeAt(p.x, p.y);
    if (at !== this.place) {
      this.place = at;
      if (at >= 0 && !this.seen.has(at) && !this.banner.visible && !this.dawn) {
        this.seen.add(at);
        this.announce(PLACES[at].name, s.woken.includes(at) ? "Awake" : "Asleep", 1.8);
      }
    }
  }

  /** Send a spark of light from one point to another; it arcs, trails and lights what it reaches. */
  private send(x0: number, y0: number, x1: number, y1: number, color: number, size: number, done: () => void): void {
    const comet = this.world.add(new Node2D(x0, y0));
    const head = comet.add(new Sprite("__blob"));
    head.tint = color;
    head.additive = head.emissive = true;
    head.scale = size;
    const tail = this.world.add(new ParticleEmitter({ rate: 70, life: [0.4, 1], speed: [2, 18], sprite: "spark", size: [0.3 * size, 0.7 * size], colors: [color, 0xfff2c8], alpha: [0.9, 0], additive: true, spread: 5 }));
    const light = this.hollow.lights.add(new Light2D({ radius: 120 * size, color, intensity: 0.9 }));
    const far = Math.hypot(x1 - x0, y1 - y0), way = { u: 0 };
    comet.update = () => {
      const u = way.u;
      comet.x = tail.x = light.x = x0 + (x1 - x0) * u;
      comet.y = tail.y = light.y = y0 + (y1 - y0) * u - Math.sin(u * Math.PI) * Math.min(120, far * 0.3);
    };
    this.tweens.to(way, { u: 1 }, Math.min(2, 0.35 + far / 900), { ease: "inOutQuad", onDone: () => {
      comet.destroy();
      light.destroy();
      tail.emitting = false;
      this.tweens.after(1.2, () => tail.destroy());
      done();
    } });
  }

  private handle(ev: GameEvent): void {
    const app = this.app, audio = app.audio, s = this.state;
    switch (ev.type) {
      case "blessing":
        this.bursts.burst(48, ev.x, ev.y - 30);
        this.flashes.flash(ev.x, ev.y - 20, 0, { color: 0xbfefff, radius: 460, life: 1.4, intensity: 1 });
        this.keeper.cheer(0.85);
        this.wave.alpha = 0.6;
        this.wave.scale = 0.6;
        this.wave.tint = 0x9fe8ff;
        this.tweens.to(this.wave, { scaleX: 10, scaleY: 10, alpha: 0 }, 2, { ease: "outQuad" });
        audio.play("bless");
        app.haptic("light");
        break;
      case "wake": {
        const p = PLACES[ev.place];
        this.send(SHRINE.x, SHRINE.y - 70, p.x, p.y - 40, p.light, 1.5, () => {
          this.bursts.burst(40, p.x, p.y - 40);
          audio.play("wake", { x: p.x, y: p.y, volume: 0.8 });
        });
        audio.play("wake");
        audio.setMood(`night${Math.min(3, Math.ceil(ev.count / 1.7))}`, { crossfade: 2.5 });
        this.seen.add(ev.place);
        if (ev.count < PLACES.length) this.announce(`${p.name} wakes`, `${ev.count} of ${PLACES.length} places awake`);
        break;
      }
      case "dawn":
        this.rise();
        break;
      case "collect": {
        this.bursts.burst(26, ev.x, ev.y);
        this.flashes.flash(ev.x, ev.y, 0, { color: 0xffc070, radius: 260, life: 0.7, intensity: 0.9 });
        this.hollow.bloom(ev.x, ev.y);
        this.keeper.cheer();
        const held = Math.min(3, ev.score - s.offerings);
        audio.play("collect", { pitch: [1, 1.19, 1.5][Math.max(0, held - 1)] });
        if (ev.lamp >= 0) this.send(ev.x, ev.y, LAMPS[ev.lamp][0], LAMPS[ev.lamp][1] - 58, 0xffb050, 0.7, () => audio.play("lamp", { x: LAMPS[ev.lamp][0], y: LAMPS[ev.lamp][1] }));
        app.haptic("light");
        this.tweens.to(this.score, { y: -6 }, 0.08, { ease: "outQuad", onDone: () => this.tweens.to(this.score, { y: 0 }, 0.12) });
        if (ev.score === this.bestScore + 1 && this.bestScore > 0) this.announce("A new best", "The Hollow has never been so bright", 1.8);
        break;
      }
      case "emberSpawn":
        this.addEmber(ev.id);
        break;
      case "wispSpawn":
        this.addWisp(ev.id);
        audio.play("wisp", { x: ev.x, y: ev.y });
        break;
      case "wind":
        audio.play("wind", { x: ev.x, y: ev.y });
        break;
      case "lunge":
        audio.play("lunge", { x: ev.x, y: ev.y });
        break;
      case "wispGone":
        this.dropWisp(ev.id);
        break;
      case "hurt":
        if (!this.calm) this.camera.shake(8, 0.35);
        audio.play("hurt");
        app.haptic("heavy");
        audio.play("hit");
        this.glow = 0.35;
        this.tweens.to(this as unknown as { glow: number }, { glow: 1 }, 0.9, { ease: "outQuad" });
        this.post.tint = 0xff8a90;
        this.post.tintAmount = this.calm ? 0.2 : 0.45;
        this.tweens.to(this.post, { tintAmount: app.basePost.tintAmount }, 0.7, { ease: "outQuad", onDone: () => {
          if (!this.dawn) this.post.tint = app.basePost.tint ?? 0xffffff;
        } });
        break;
      case "over":
        this.fall(ev.score);
        break;
    }
    // Remove collected embers on the next frame so the burst spawns from the old spot.
    for (const [id, n] of this.embers) {
      if (s.embers.some((e) => e.id === id)) continue;
      n.light.destroy();
      n.destroy();
      this.embers.delete(id);
    }
  }

  private keepBest(score: number): boolean {
    const data = saves.load();
    data.games++;
    const isBest = score > data.best;
    if (isBest) data.best = score;
    saves.save(data);
    return isBest;
  }

  /** The last heart: the lantern gutters, the keeper sinks down and the dark leans in. */
  private fall(score: number): void {
    const app = this.app;
    this.ending = true;
    this.tweens.clear();
    app.audio.play("over");
    app.haptic("error");
    app.audio.setMood(null);
    const isBest = this.keepBest(score);
    for (const h of this.hud) this.tweens.to(h, { alpha: 0 }, 0.4);
    this.tweens.to(this.keeper, { fallen: 1 }, 0.9, { ease: "inOutQuad" });
    this.tweens.to(this as unknown as { glow: number }, { glow: 0.12 }, 1.6);
    if (!this.calm) this.tweens.to(this.camera, { zoom: 1.55 }, 2.2, { ease: "inOutQuad" });
    this.tweens.to(this.post, { brightness: 0.62, saturation: 0.6, vignette: 0.85, tintAmount: 0.1 }, 2, { ease: "inOutQuad" });
    this.tweens.after(2.3, () => app.scenes.change(new OverScene(score, isBest, this.seed, this.state)));
  }

  /** All six places are awake: the night lifts, wisps turn to gold and the wood is given back. */
  private rise(): void {
    const app = this.app, s = this.state;
    this.dawn = true;
    for (const n of this.touch) n.visible = false;
    const isBest = this.keepBest(s.score);
    for (const id of [...this.wisps.keys()]) this.dropWisp(id);
    s.wisps.length = 0;
    this.buildHud();
    for (const h of this.hud) if (h !== this.banner && h !== this.dawnPanel) this.tweens.to(h, { alpha: 0 }, 0.6);
    this.announce("The Hollow is awake", isBest ? "A new best" : "Morning finds its way in", 3);
    app.audio.setMood("dawn", { crossfade: 2 });
    this.tweens.to(this.camera, { zoom: this.calm ? 1.2 : 0.96 }, 3.4, { ease: "inOutQuad" });
    this.post.tint = 0xffdcb0;
    this.tweens.to(this.post, { tintAmount: 0.3, brightness: 1.06, bloom: 0.7 }, 3.4, { ease: "inOutQuad" });
    this.tweens.to(this.hollow, { morning: 1 }, 3.8, { ease: "inOutQuad" });
    for (let i = 0; i < 6; i++) this.tweens.after(0.5 + i * 0.45, () => {
      const a = i * 1.05 + 0.4, x = SHRINE.x + Math.cos(a) * 250, y = SHRINE.y - 60 + Math.sin(a) * 110;
      this.send(SHRINE.x, SHRINE.y - 70, x, y, BLOOM[i], 1, () => this.bursts.burst(24, x, y));
      if (i % 2 === 0) this.keeper.cheer(0.57);
      app.audio.play("collect", { pitch: [1, 1.19, 1.5, 1.78, 2, 2.38][i] });
    });
    this.tweens.after(4.2, () => {
      this.dawnPanel.visible = true;
      this.focus.set(0);
      this.uiChanged();
    });
  }

  /** Walk on through the waking wood: night returns, the lamps stay lit, and the count goes on. */
  private wander(): void {
    this.dawn = this.dawnPanel.visible = false;
    this.state.blessing = 3;
    for (const n of this.touch) n.visible = true;
    this.tweens.to(this.camera, { zoom: 1.2 }, 1.2, { ease: "inOutQuad" });
    this.tweens.to(this.post, { tintAmount: 0.1, brightness: 1.02, bloom: 0.55 }, 1.6);
    this.tweens.to(this.hollow, { morning: 0.18 }, 2.4);
    for (const h of this.hud) this.tweens.to(h, { alpha: 1 }, 0.6);
    this.app.audio.play("start");
    this.app.audio.setMood("night3", { crossfade: 2 });
    this.uiChanged();
  }
}

// Late import to avoid a circular import at module evaluation time.
import * as titleModule from "./title.ts";

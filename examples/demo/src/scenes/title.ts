import { Rng, damp } from "@blackiron-studio/engine/core";
import { Anchor, Button, FocusGroup, Label, Light2D, Node2D, Scene, Sprite } from "@blackiron-studio/engine/scene";
import { BUTTON_SKINS, PHONE_TAP, touchFirst } from "../look.ts";
import { BUTTON, DISPLAY, UI, UI_SMALL, captionFor } from "../fonts.ts";
import { SHRINE, WORLD_H, WORLD_W, createGame } from "../game.ts";
import { CLEARING, OAK } from "../places.ts";
import { Carried, Critter, LanternKeeper, Warmth } from "../scenery.ts";
import { saves } from "../store.ts";
import { Hollow } from "./hollow.ts";
import { PlayScene } from "./play.ts";

/** The keeper at the shrine with three embers, a deer come to look, the wood breathing around them. */
export class TitleScene extends Scene {
  private soundButton!: Button;
  private focus = new FocusGroup();
  private drift = 0;
  private hollow!: Hollow;
  private keeper!: LanternKeeper;
  private glow!: Light2D;
  private warmth!: Warmth;
  private builtCompact = false;
  private how: Label | null = null;
  private wisps: { node: Node2D; body: Sprite; light: Light2D }[] = [];
  private frames: { node: Node2D; x: number; y: number; k: number }[] = [];

  constructor() {
    super();
    this.name = "title";
  }

  override ready(): void {
    const app = this.app;
    const state = createGame("title");
    state.score = 3;
    state.woken = [CLEARING, OAK];
    state.lamps.fill(true);
    Object.assign(state.player, { x: SHRINE.x + 6, y: SHRINE.y + 104 });
    state.found = { x: SHRINE.x + 30, y: SHRINE.y + 60 };
    this.hollow = new Hollow(this.world, state, 0x64809e);
    const { woods, lights, air, waters } = this.hollow, { x, y } = state.player;
    air.motion = app.accessibility.reducedMotion ? 0 : 1;
    air.x = x;
    air.y = y;
    this.keeper = woods.add(new LanternKeeper());
    this.keeper.setPosition(x, y);
    this.keeper.scale = 1.45;
    this.warmth = new Warmth(this.hollow.shadows, woods);
    woods.add(new Carried(state, air));
    woods.add(new Critter("deer", x + 142, y + 8, air, (a, b) => waters.ring(a, b), new Rng("deer")));
    woods.add(new Critter("hare", x - 170, y + 60, air, (a, b) => waters.ring(a, b), new Rng("hare")));
    // Two wisps keep to the dark at the edge of the light.
    for (const [dx, dy] of [[128, -196], [-96, 226]]) {
      const node = woods.add(new Node2D(SHRINE.x + dx, SHRINE.y + dy)), halo = node.add(new Sprite("__blob")), body = node.add(new Sprite("wisp.0"));
      halo.tint = 0x9a90ff;
      halo.additive = body.emissive = true;
      halo.scale = 2;
      halo.alpha = 0.3;
      this.wisps.push({ node, body, light: lights.add(new Light2D({ radius: 130, color: 0x9a90ff, intensity: 0.7 }, node.x, node.y)) });
    }
    this.camera.bounds = { x: 0, y: 0, w: WORLD_W, h: WORLD_H };
    this.camera.zoom = 1.16;
    this.camera.followRate = 0;
    this.post.vignette = 0.42;
    this.glow = lights.add(new Light2D({ radius: 420, color: 0xffa858, intensity: 1.5, flicker: air.motion * 0.05, falloff: 1.25 }));
    this.hollow.casts.from.reach = 340;
    if (!air.motion) for (const l of lights.findAll(Light2D)) l.flicker = 0;

    const data = saves.load();
    app.audio.setMuted(data.muted);
    this.buildUI();
    this.pose(0);
    app.audio.setMood("title");
  }

  /**
   * The title, menu and hints down the left side, clear of the shrine. A phone gets a tighter stack
   * (the UI layer is about 850 x 480 units there, see `ui.minPoints`), 14-unit captions and 56-unit
   * buttons; a touch screen gets touch wording.
   */
  private buildUI(): void {
    for (const child of [...this.ui.children]) child.destroy();
    const compact = (this.builtCompact = this.compact);
    const caption = captionFor(compact);
    const tap = compact ? PHONE_TAP : 0;

    // Dark near leaves frame the picture and keep the words readable.
    this.frames = [];
    const w = this.uiWidth, h = this.uiHeight;
    for (const [i, x, y, scale, rot, k] of [[0, 0.02, 0.98, 1.5, -0.3, 14], [1, 0.97, 0.03, 1.15, 2.6, 18], [1, 1.02, 0.99, 1.2, 0.5, 22], [0, 0.03, 0, 1.3, 2.9, 10], [0, 0.55, 1.12, 1.1, 0.1, 16]] as const) {
      const node = this.ui.add(new Sprite(`near.${i}`, x * w, y * h));
      node.scale = scale * (compact ? 0.72 : 1);
      node.rotation = rot;
      this.frames.push({ node, x: x * w, y: y * h, k });
    }
    const left = this.ui.add(new Anchor({ x: "left", y: "center", safe: compact ? 26 : 84, safeArea: true, dy: compact ? -6 : -8, w: 560, h: compact ? 330 : 420 }));
    const scrim = left.add(new Sprite("wh.ui.scrim", 130, compact ? 150 : 190));
    scrim.scaleX = 5;
    scrim.scaleY = compact ? 4.6 : 6;
    scrim.alpha = 0.86;
    left.add(new Label("BLACKIRON  \u00b7  THE 2D COLLECTION", 2, 0, { font: caption, color: 0x9fc6b7 }));
    left.add(new Label("WISP HOLLOW", 0, compact ? 16 : 22, { font: DISPLAY, color: 0xffd98a, shadow: 0x2a1406, maxWidth: compact ? 400 : 600 }));
    const rule = left.add(new Sprite("wh.ui.rule", compact ? 180 : 186, compact ? 88 : 122));
    rule.scale = 1.4;
    left.add(new Label("A lantern. A sleeping forest. A little courage.", 2, compact ? 102 : 142, { font: UI, color: 0xe6eef0, shadow: 0x02060c, maxWidth: compact ? 400 : 520 }));

    const playH = tap || 54;
    const soundH = tap || 44;
    const top = compact ? 142 : 196;
    const play = left.add(new Button("ENTER THE HOLLOW", 0, top, 280, playH, { action: "play", style: { font: BUTTON, skin: BUTTON_SKINS.primary, text: 0x2a1406, textShadow: null } }));
    this.soundButton = left.add(new Button(this.app.audio.muted ? "SOUND: OFF" : "SOUND: ON", 0, top + playH + 12, 220, soundH, { action: "toggleSound", style: { font: BUTTON, skin: BUTTON_SKINS.quiet, text: 0xd8e8e4 } }));
    this.focus.items = [play, this.soundButton];
    const best = saves.load().best;
    if (best > 0) left.add(new Label(`BEST  ${best} EMBERS`, 236, top + playH + (compact ? 32 : 28), { font: caption, color: 0xffd98a, shadow: 0x02060c }));
    this.how = left.add(new Label(this.howText(), 2, top + playH + soundH + (compact ? 28 : 34), { font: UI_SMALL, color: 0xc4d8d2, shadow: 0x02060c, maxWidth: compact ? 620 : 600 }));
    if (!compact) left.add(new Label("Three embers wake a sleeping place. Six places bring the morning.", 2, top + playH + soundH + 58, { font: UI_SMALL, color: 0x8fb0aa, shadow: 0x02060c }));
  }

  /** How to play, in the words of the input in use: touch on a touch screen. */
  private howText(): string {
    return touchFirst(this)
      ? "Drag on the left to walk  \u00b7  tap II to pause  \u00b7  gamepad works too"
      : "WASD or arrows to move  \u00b7  hold the pointer to walk  \u00b7  gamepad and touch work too";
  }

  /** The window crossed the small-screen line: lay it out again. The hint follows the input in use. */
  private refreshUI(): void {
    if (!this.attachedApp || !this.how) return;
    if (this.compact !== this.builtCompact) this.buildUI();
    else this.how.text = this.howText();
  }

  override onResize(): void {
    this.refreshUI();
  }

  override update(dt: number): void {
    this.refreshUI();
    this.drift += dt;
    this.hollow.update(dt);
    this.pose(dt);
  }

  /** The camera breathes, near leaves move against it, and the keeper looks about. */
  private pose(dt: number): void {
    const t = this.drift, { air, casts, waters } = this.hollow, k = this.keeper;
    const dx = Math.sin(t * 0.16) * 16 * air.motion, dy = Math.cos(t * 0.12) * 9 * air.motion;
    this.camera.x = SHRINE.x - (this.compact ? 262 : 322) + dx;
    this.camera.y = SHRINE.y - 36 + dy;
    k.facing = 1;
    k.away = t % 13 > 8.5;
    if (Math.floor(t / 13) !== Math.floor((t - dt) / 13)) k.cheer();
    this.glow.x = casts.from.x = k.x + k.lanternX;
    this.glow.y = casts.from.y = k.y + k.lanternY;
    this.warmth.set(k.x, k.y, k.lanternX, k.lanternY, 1, t, air.motion);
    waters.mirrored.push([k.x + k.lanternX, k.y, 40, 0xffc070, 1]);
    this.wisps.forEach((w, i) => {
      w.body.sprite = `wisp.${Math.floor(t * 2.5 * air.motion + i) % 2}`;
      w.body.y = Math.sin(t * 1.7 + i * 2) * 5 * air.motion;
      w.body.flipX = w.node.x > k.x;
      w.light.y = w.node.y + w.body.y;
    });
    for (const f of this.frames) {
      f.node.x = f.x - dx * f.k * 0.05;
      f.node.y = f.y - dy * f.k * 0.05;
      f.node.alpha = damp(f.node.alpha, 0.96, 4, dt);
    }
  }

  override onAction(name: string, pressed: boolean): void {
    if (this.focus.onAction(name, pressed)) return;
    if (!pressed) return;
    if (name === "play" || name === "confirm") {
      this.app.audio.play("start");
      this.app.scenes.change(new PlayScene(this.app.rng.int(0, 2 ** 31)));
    } else if (name === "toggleSound" || name === "mute") {
      const muted = this.app.audio.toggleMuted();
      const data = saves.load();
      data.muted = muted;
      saves.save(data);
      this.soundButton.text = muted ? "SOUND: OFF" : "SOUND: ON";
      this.app.audio.play("click");
    }
  }
}

import { Anchor, Button, FocusGroup, Label, Light2D, NineSlice, Node2D, Scene, Sprite } from "@blackiron-studio/engine/scene";
import { BUTTON_SKINS, PHONE_TAP, touchFirst } from "../look.ts";
import { BUTTON, DISPLAY, UI, UI_SMALL, captionFor } from "../fonts.ts";
import { type GameState, SHRINE, WORLD_H, WORLD_W, createGame } from "../game.ts";
import { PLACES } from "../places.ts";
import { LanternKeeper, Warmth } from "../scenery.ts";
import { saves } from "../store.ts";
import { Hollow } from "./hollow.ts";
import { PlayScene } from "./play.ts";
import { TitleScene } from "./title.ts";

/** The keeper on their knees by a last spark, the wisps come close but quiet, and what was woken still alight. */
export class OverScene extends Scene {
  private hollow!: Hollow;
  private keeper!: LanternKeeper;
  private spark!: Light2D;
  private warmth!: Warmth;
  private ring: { node: Node2D; body: Sprite; halo: Sprite; light: Light2D; a: number }[] = [];
  private t = 0;
  private focus = new FocusGroup();
  private builtCompact = false;
  private hint: Label | null = null;

  constructor(
    private readonly score: number,
    private readonly isBest: boolean,
    private readonly seed: string | number,
    /** The run that ended, so its lamps and places stay lit; a fresh wood without it. */
    private readonly run: GameState | null = null,
  ) {
    super();
    this.name = "over";
  }

  override ready(): void {
    const state = this.run ?? createGame(this.seed), at = state.player;
    if (!this.run) Object.assign(at, { x: SHRINE.x + 20, y: SHRINE.y + 150 });
    this.hollow = new Hollow(this.world, state, 0x33475f, 0x6a7c90);
    const { woods, lights, air } = this.hollow;
    air.motion = this.app.accessibility.reducedMotion ? 0 : 1;
    air.x = at.x;
    air.y = at.y;
    this.keeper = woods.add(new LanternKeeper());
    this.keeper.setPosition(at.x, at.y);
    this.keeper.fallen = 1;
    this.keeper.lantern.alpha = 0.5;
    this.warmth = new Warmth(this.hollow.shadows, woods);
    this.spark = lights.add(new Light2D({ radius: 210, color: 0xffa050, intensity: 0.8, flicker: air.motion * 0.1 }));
    for (let i = 0; i < 4; i++) {
      const node = woods.add(new Node2D()), halo = node.add(new Sprite("__blob")), body = node.add(new Sprite(`wisp.${i % 2}`));
      halo.additive = body.emissive = true;
      halo.tint = 0x9a90ff;
      halo.scale = 1.8;
      this.ring.push({ node, body, halo, light: lights.add(new Light2D({ radius: 110, color: 0x9a90ff, intensity: 0.55 })), a: i * 1.75 + 0.5 });
    }
    if (!air.motion) for (const l of lights.findAll(Light2D)) l.flicker = 0;
    this.camera.bounds = { x: 0, y: 0, w: WORLD_W, h: WORLD_H };
    this.camera.zoom = 1.35;
    this.camera.x = at.x + (this.compact ? 230 : 250);
    this.camera.y = at.y - 40;
    this.post.brightness = 0.88;
    this.post.saturation = 0.78;
    this.post.vignette = 0.6;
    this.pose(0);

    this.buildUI();
  }

  /** The score plate. A phone gets 14-unit captions and 56-unit buttons; a touch screen needs no key hint. */
  private buildUI(): void {
    for (const child of [...this.ui.children]) child.destroy();
    const compact = (this.builtCompact = this.compact);
    const bh = compact ? PHONE_TAP : 46;
    const pw = 480;
    const ph = 254 + bh;
    const box = this.ui.add(new Anchor({ x: "right", y: "center", w: pw, h: ph, safe: compact ? 14 : 96, safeArea: true }));
    box.add(new NineSlice("wh.ui.plate", -6, -6, pw + 12, ph + 12, 16));
    box.add(new Label("THE LANTERN WENT OUT", pw / 2, 26, { font: UI, align: "center", color: 0xd8e8e4, shadow: 0x02060c }));
    box.add(new Label(`${this.score}`, pw / 2, 58, { font: DISPLAY, align: "center", color: 0xffd98a, shadow: 0x2a1406 }));
    box.add(new Sprite("wh.ui.rule", pw / 2, 138));
    box.add(new Label(this.score === 1 ? "EMBER GATHERED" : "EMBERS GATHERED", pw / 2, 148, { font: captionFor(compact), align: "center", color: 0xffe3ae }));
    const best = saves.load().best, woken = this.run?.woken.length ?? 0;
    box.add(new Label(this.isBest ? "NEW BEST!" : woken ? `${woken} OF ${PLACES.length} PLACES AWAKE  \u00b7  BEST ${best}` : `BEST ${best}`, pw / 2, 172, { font: UI_SMALL, align: "center", color: this.isBest ? 0x8de9d8 : 0x8fb0aa, shadow: 0x02060c }));
    if (this.isBest) {
      const glow = box.add(new Sprite("__blob", pw / 2, 182));
      glow.scaleX = 6;
      glow.scaleY = 2;
      glow.tint = 0x66ffe0;
      glow.additive = true;
      glow.alpha = 0.25;
    }
    const again = box.add(new Button("PLAY AGAIN", 32, 216, 200, bh, { action: "again", style: { font: BUTTON, skin: BUTTON_SKINS.primary, text: 0x2a1406, textShadow: null } }));
    const title = box.add(new Button("TITLE", pw - 32 - 200, 216, 200, bh, { action: "title", style: { font: BUTTON, skin: BUTTON_SKINS.quiet, text: 0xd8e8e4 } }));
    this.focus.items = [again, title];
    this.focus.set(0);
    const foot = this.ui.add(new Anchor({ x: "right", y: "bottom", dy: -60, dx: -240, safe: 96, safeArea: true }));
    this.hint = foot.add(new Label("Enter to play again", 0, 0, { font: UI_SMALL, align: "center", color: 0x8fb0aa, shadow: 0x02060c }));
    this.hint.visible = !touchFirst(this);
  }

  override onResize(): void {
    if (this.attachedApp && this.hint && this.compact !== this.builtCompact) this.buildUI();
  }

  /** Wisps circle at a distance; the last spark in the lantern breathes. */
  private pose(dt: number): void {
    this.t += dt;
    const { air, casts, waters } = this.hollow, k = this.keeper;
    this.spark.x = casts.from.x = k.x + k.lanternX;
    this.spark.y = casts.from.y = k.y + k.lanternY;
    this.spark.intensity = 0.7 + 0.25 * air.pulse(1.4);
    casts.from.reach = 200;
    this.warmth.set(k.x, k.y, k.lanternX, k.lanternY, 0.45 + 0.2 * air.pulse(1.4), this.t, 0);
    this.ring.forEach((w, i) => {
      const a = w.a + this.t * 0.13 * air.motion;
      w.node.setPosition(k.x + Math.cos(a) * 165, k.y - 20 + Math.sin(a) * 92);
      w.body.y = w.halo.y = -10 + Math.sin(this.t * 1.8 + i) * 5 * air.motion;
      w.body.flipX = w.node.x > k.x;
      w.halo.alpha = 0.3;
      w.light.setPosition(w.node.x, w.node.y - 10);
      waters.mirrored.push([w.node.x, w.node.y + 30, 34, 0x9a90ff, 0.7]);
    });
  }

  override update(dt: number): void {
    this.hollow.update(dt);
    this.pose(dt);
    // The key hint is for keys: hidden while the player is on touch, where the two buttons say it all.
    if (this.hint) this.hint.visible = !touchFirst(this);
  }

  override onAction(name: string, pressed: boolean): void {
    if ((name === "next" || name === "prev" || name === "left" || name === "right") && pressed) {
      this.focus.move(name === "prev" || name === "left" ? -1 : 1);
      return;
    }
    if (!pressed) return;
    if (name === "again" || name === "confirm") {
      if (name === "confirm" && (this.focus.current as Button | null)?.action === "title") {
        this.app.scenes.change(new TitleScene());
        return;
      }
      this.app.audio.play("start");
      this.app.scenes.change(new PlayScene(this.app.rng.int(0, 2 ** 31)));
    } else if (name === "title") {
      this.app.audio.play("click");
      this.app.scenes.change(new TitleScene());
    }
  }
}

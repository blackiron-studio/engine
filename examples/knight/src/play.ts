// The vigil itself: one scene from the title to the dawn. The rules run in game.ts; this scene feeds
// them the player's hands, plays their events, turns the hours of the sky and shows the menus.

import { Button, FocusGroup, Label, Node2D, Scene, Sprite, TextPops } from "@blackiron-studio/engine/scene";
import { Air, Backdrop, Floor, Haze, Near, VIEW_H, Wall, YardLight } from "./courtyard.ts";
import { type GameEvent, type Input, RULES, WAVES, type Vigil, createVigil, drain, emberNear, noInput, step } from "./game.ts";
import { Hour } from "./hour.ts";
import { BONE, Band, DUSK, GOLD, Hud, INK, PLATE, Veil } from "./hud.ts";
import { LabScene } from "./lab.ts";
import { ARENA } from "./layout.ts";
import { Pad } from "./pad.ts";
import { Stage } from "./stage.ts";
import { saves } from "./store.ts";

export const ZOOM = 2;
type Mode = "title" | "play" | "pause" | "over";
/** Advice before each bell, once. */
const TIPS: Record<"keys" | "touch", string[]> = {
  keys: ["WASD MOVE   SPACE STRIKE   SHIFT GUARD   L STEP", "RAISE THE SHIELD AS A BLOW LANDS TO TURN IT BACK", "A STAGGERED SUIT TAKES DOUBLE", "E TAKES AN EMBER AND MENDS A FLAME", "NO SHIELD STOPS A RED BLOW: STEP, OR TURN IT BACK"],
  touch: ["DRAG LEFT TO MOVE, STRIKE ON THE RIGHT", "GUARD AS A BLOW LANDS TO TURN IT BACK", "A STAGGERED SUIT TAKES DOUBLE", "TAKE AN EMBER TO MEND A FLAME", "NO SHIELD STOPS A RED BLOW: STEP ASIDE"],
};

export class VigilScene extends Scene {
  state: Vigil = createVigil(1);
  mode: Mode = "title";
  readonly hour = new Hour();
  private air = new Air(this.hour);
  private stage!: Stage;
  private light!: YardLight;
  private pops!: TextPops;
  private hud!: Hud;
  private pad!: Pad;
  private veil!: Veil;
  private menu: Node2D | null = null;
  private focus = new FocusGroup();
  private hands = { attack: false, dash: false, take: false };
  private camX = 0;
  private kick = 0;
  private slow = 0;
  private overT = 0;
  private menuFor = "";
  private record = false;

  constructor() {
    super();
    this.name = "play";
  }

  override ready(): void {
    const { world, air } = this;
    this.camera.zoom = ZOOM;
    this.camera.followRate = 0;
    world.add(new Backdrop(air));
    world.add(new Wall(air));
    world.add(new Floor(air));
    this.stage = world.add(new Stage(air, this.state));
    this.stage.posing = true;
    world.add(new Haze(air));
    this.pops = world.add(new TextPops(24, { rise: 22, life: 0.8, shadow: INK }));
    world.add(new Near(air));
    this.light = world.add(new YardLight(air));
    this.stage.lights = this.light.pool;
    this.veil = this.ui.add(new Veil());
    this.hud = this.ui.add(new Hud(this.state));
    this.pad = this.ui.add(new Pad());
    this.camX = this.aim();
    this.frame(0);
    this.app.audio.setMuted(saves.load().muted);
    this.app.audio.setMood("watch");
    this.show("title");
  }

  /** Whether the hints should speak touch. */
  get touch(): boolean {
    return this.screenInfo.touch || this.app.input.lastDevice === "touch" || this.app.pointer.type === "touch";
  }

  // --- Flow --------------------------------------------------------------------------------------

  private show(mode: Mode): void {
    this.mode = mode;
    this.menuFor = "";
    this.overT = 0;
    this.pad.visible = this.hud.visible = mode === "play";
    this.pad.always = this.screenInfo.touch;
    this.stage.posing = mode === "title";
    this.layMenu();
  }

  begin(seed = this.app.rng.int(1, 2 ** 30)): void {
    this.state = createVigil(seed);
    this.stage.reset(this.state);
    this.hud.reset(this.state);
    this.light.pool.freeAll();
    this.pops.clearPops();
    this.hands = { attack: false, dash: false, take: false };
    this.hour.nightTo = 0;
    this.hour.dawnTo = 0;
    this.hour.fireTo = 1;
    this.slow = 0;
    this.timeScale = 1;
    this.show("play");
    this.app.audio.play("click");
    this.app.audio.setMood("watch");
    this.hud.say(this.tips()[0], 6);
  }
  private tips(): string[] {
    return TIPS[this.touch ? "touch" : "keys"];
  }

  pause(): void {
    if (this.mode === "play" && this.state.phase !== "won" && this.state.phase !== "lost") this.show("pause");
  }
  resume(): void {
    if (this.mode === "pause") this.show("play");
  }

  /** The menu for the mode, laid out for the screen it is on. */
  private layMenu(): void {
    const key = `${this.mode}:${this.compact}:${this.uiWidth}x${this.uiHeight}:${this.app.audio.muted}`;
    if (key === this.menuFor) return;
    this.menuFor = key;
    this.menu?.destroy();
    this.menu = null;
    this.focus.items = [];
    const mode = this.mode;
    if (mode === "play" || (mode === "over" && this.overT < 1.5)) return;
    const compact = this.compact;
    const cx = Math.round(this.uiWidth / 2);
    const H = this.uiHeight;
    const menu = (this.menu = this.ui.add(new Node2D()));
    const bh = compact ? 58 : 48;
    const button = (text: string, x: number, y: number, w: number, action: string) => {
      const b = menu.add(new Button(text, x, y, w, bh, { action, style: { font: "pixel", textScale: 2, skin: PLATE, text: BONE, textShadow: INK } }));
      this.focus.items.push(b);
      return b;
    };
    const line = (text: string, y: number, color: number, scale = 2) => menu.add(new Label(text, cx, y, { font: "pixel", scale, align: "center", color, shadow: INK, maxWidth: this.uiWidth - 40 }));
    const word = (name: string, y: number, scale = 2) => {
      const s = menu.add(new Sprite(name, cx, y));
      s.scale = scale;
      return s;
    };
    if (mode === "title") {
      const top = compact ? 94 : Math.round(H * 0.17);
      word("logo", top);
      word("ui.rule", top + 86);
      menu.add(new Band(cx, top + 97, 370, 28));
      line("HOLD THE COURTYARD UNTIL DAWN", top + 104, 0xffe3c0);
      const y = H - bh - (compact ? 26 : 52);
      // The knight stands between the menu's two halves.
      const w = compact ? 214 : 236;
      const gap = compact ? 92 : 104;
      button("BEGIN", cx - gap - w, y, w, "begin");
      button("ANIMATION LAB", cx + gap, y, w, "lab");
      const best = saves.load().best;
      if (best > 0) line(`BEST ${best}`, top + 132, GOLD);
      if (!compact && !this.touch) line("ENTER BEGIN     T LAB     M SOUND", H - 34, DUSK);
    } else if (mode === "pause") {
      const top = Math.round(H * 0.24);
      word("word.hold", top);
      const w = 300;
      let y = top + 66;
      for (const [text, action] of [["RETURN TO THE WATCH", "resume"], ["START AGAIN", "begin"], ["ANIMATION LAB", "lab"], [this.app.audio.muted ? "SOUND OFF" : "SOUND ON", "mute"]]) {
        button(text, cx - w / 2, y, w, action);
        y += bh + 10;
      }
    } else {
      const won = this.state.phase === "won";
      const top = Math.round(H * (compact ? 0.2 : 0.22));
      word(won ? "word.dawn" : "word.fallen", top);
      word("ui.rule", top + 66);
      menu.add(new Band(cx, top + 78, 520, this.record ? 88 : 60));
      line(won ? "THE COURTYARD HELD" : `YOU STOOD UNTIL BELL ${["I", "II", "III", "IV", "V"][this.state.wave]}`, top + 86, won ? 0xffe3c0 : 0xc8dcea);
      line(`SCORE ${this.state.score}   PARRIES ${this.state.parries}   LONGEST STREAK ${this.state.best}`, top + 114, BONE);
      if (this.record) line("YOUR BEST NIGHT", top + 142, GOLD);
      const w = compact ? 214 : 236;
      const y = H - bh - (compact ? 26 : 52);
      button("KEEP WATCH AGAIN", cx - w - 12, y, w, "begin");
      button("ANIMATION LAB", cx + 12, y, w, "lab");
    }
    if (this.app.input.lastDevice === "gamepad") this.focus.set(0);
  }

  override onResize(): void {
    if (this.isStarted) this.layMenu();
  }

  // --- Hands -------------------------------------------------------------------------------------

  override onAction(name: string, pressed: boolean): void {
    if (this.mode !== "play") {
      if (name === "confirm" && pressed && !this.focus.current) {
        if (this.mode === "pause") this.resume();
        else if (this.mode === "title" || this.overT > 1.5) this.begin();
        return;
      }
      if (this.focus.onAction(name, pressed)) return;
    }
    if (!pressed) return;
    switch (name) {
      case "begin":
        this.begin();
        break;
      case "resume":
        this.resume();
        break;
      case "pause":
        if (this.mode === "pause") this.resume();
        else this.pause();
        break;
      case "lab":
        if (this.mode === "play") break;
        this.app.audio.play("click");
        this.app.scenes.push(new LabScene());
        break;
      case "mute": {
        const muted = this.app.audio.toggleMuted();
        const d = saves.load();
        d.muted = muted;
        saves.save(d);
        this.layMenu();
        break;
      }
      case "attack":
        this.hands.attack = true;
        break;
      case "step":
        this.hands.dash = true;
        break;
      case "take":
        this.hands.take = true;
        break;
    }
  }

  override onPointerDown(): void {
    // A click strikes; a finger has its own buttons.
    if (this.mode === "play" && this.app.pointer.type !== "touch") this.hands.attack = true;
  }

  private input(): Input {
    const app = this.app;
    const o = noInput();
    const v = app.input.vector("left", "right", "up", "down");
    o.x = v.x;
    o.y = v.y;
    const stick = this.pad.vector(0);
    if (stick.x || stick.y) {
      o.x = stick.x;
      o.y = stick.y;
    } else if (app.gamepad.connected && Math.hypot(app.gamepad.leftStick.x, app.gamepad.leftStick.y) > 0.18) {
      o.x = app.gamepad.leftStick.x;
      o.y = app.gamepad.leftStick.y;
    }
    o.guard = app.input.isDown("guard");
    o.attack = this.hands.attack;
    o.dash = this.hands.dash;
    o.take = this.hands.take;
    this.hands.attack = this.hands.dash = this.hands.take = false;
    return o;
  }

  // --- Time --------------------------------------------------------------------------------------

  /** Set by tests and screenshots to play the knight by rule instead of by hand. */
  pilot: ((v: Vigil) => Input) | null = null;

  override update(dt: number): void {
    const calm = this.app.accessibility.reducedMotion;
    this.air.still = calm;
    // The picture keeps breathing while the rules wait.
    this.air.t += dt || 0;
    this.hour.update(dt);
    this.post.brightness = 1 + this.hour.dawn * 0.14;
    if (this.mode === "play" || this.mode === "over") {
      const input = this.mode === "play" ? (this.pilot ? this.pilot(this.state) : this.input()) : noInput();
      if (dt > 0) step(this.state, input, dt);
      for (const e of drain(this.state)) this.play(e, calm);
    }
    this.stage.paused = this.mode === "pause";
    this.pad.offer = this.mode === "play" && this.state.knight.life < RULES.life && emberNear(this.state) !== null;
    this.pad.always = this.screenInfo.touch;
    this.hud.corner = this.pad.active ? 80 : 0;
    if (this.mode === "over" || this.mode === "pause") this.overT += this.worldStep;
    if (this.mode === "over") this.layMenu();
    if (this.mode === "over" && this.overT > 1.5 && !this.menu) {
      this.menuFor = "";
      this.layMenu();
    }
    const veil = this.mode === "pause" ? 0.6 : this.mode === "over" ? Math.min(this.state.phase === "won" ? 0 : 0.4, this.overT * 0.3) : 0;
    this.veil.strength += (veil - this.veil.strength) * Math.min(1, (dt || 1 / 60) * 8);
    if (this.slow > 0) {
      this.slow = Math.max(0, this.slow - 1 / 60);
      this.timeScale = this.slow > 0 ? 0.35 : 1;
    }
    this.camX += (this.aim() - this.camX) * Math.min(1, dt * 4.2);
    this.kick *= Math.max(0, 1 - dt * 14);
    this.frame(dt);
  }

  /** Where the camera would like to look: at the knight, a little ahead, and toward the fight. */
  private aim(): number {
    const k = this.state.knight;
    if (this.mode === "title") return k.x + 0;
    let x = k.x + k.face * 26;
    let n = 1;
    for (const f of this.state.foes) {
      if (Math.abs(f.x - k.x) > 300) continue;
      x += k.x + (f.x - k.x) * 0.5;
      n++;
    }
    return x / n;
  }

  private frame(_dt: number): void {
    const cam = this.camera;
    const vw = cam.width / ZOOM;
    const vh = cam.height / ZOOM;
    cam.x = Math.max(vw / 2, Math.min(ARENA.w - vw / 2, this.camX + this.kick));
    // The floor always meets the bottom of the screen; a taller one sees more sky.
    cam.y = VIEW_H - vh / 2;
    this.air.left = cam.x - vw / 2;
    this.air.top = VIEW_H - vh;
    this.air.w = vw;
    this.air.h = vh;
  }

  /** What a blow feels like: a stop, a push of the camera, a sound. */
  private play(e: GameEvent, calm: boolean): void {
    const audio = this.app.audio;
    this.stage.play(e);
    const stop = (s: number) => this.hitStop(calm ? s * 0.4 : s);
    const shake = (a: number, t: number) => !calm && this.camera.shake(a, t);
    const push = (v: number) => {
      if (!calm) this.kick += v;
    };
    const cry = (text: string, x: number, y: number, color: number) => this.pops.pop(text, x, y, { color, font: "pixel" });
    switch (e.kind) {
      case "swing":
        audio.play(e.blow === 2 ? "great" : "swing", { pitch: 1 + e.blow * 0.1 });
        break;
      case "hit":
        audio.play("hit", { pitch: 0.9 + this.rng.range(0, 0.25) });
        audio.play("clang", { pitch: 0.8 + this.rng.range(0, 0.4) });
        stop(e.dead ? 0.11 : e.blow === 2 ? 0.095 : 0.055);
        shake(e.blow === 2 ? 5 : 2.4, 0.16);
        push(e.face * (e.blow === 2 ? 7 : 3));
        cry(String(e.damage), e.x + this.rng.range(-8, 8), e.y - 66, e.damage > 2 ? 0xffb050 : e.damage > 1 ? GOLD : 0xffffff);
        break;
      case "slain": {
        audio.play("fall");
        cry(`+${e.score}`, e.x, e.y - 82, GOLD);
        const last = this.state.phase === "won" || (!this.state.foes.length && !this.state.toCome.length);
        if ((last || e.foe === "warden") && !calm) this.slow = e.foe === "warden" ? 1.1 : 0.45;
        shake(e.foe === "warden" ? 10 : 4, e.foe === "warden" ? 0.7 : 0.25);
        break;
      }
      case "dummy":
        audio.play("block", { pitch: 1.4 });
        stop(0.04);
        push(e.face * 2);
        break;
      case "wind":
        audio.play(e.heavy ? "heavy" : "wind");
        break;
      case "foeSwing":
        audio.play(e.heavy ? "slam" : "swing", { pitch: 0.7 });
        if (e.heavy) shake(9, 0.4);
        break;
      case "block":
        audio.play("block");
        stop(0.05);
        shake(3, 0.14);
        push(-e.face * 5);
        break;
      case "parry":
        audio.play("parry");
        stop(0.14);
        if (!calm) this.slow = 0.28;
        shake(4, 0.18);
        cry("TURNED!", e.x, e.y - 72, 0xc8fbff);
        break;
      case "broken":
        audio.play("break");
        stop(0.09);
        shake(6, 0.3);
        cry("GUARD BROKEN", e.x, e.y - 72, 0xff9a70);
        break;
      case "hurt":
        audio.play("hurt");
        stop(0.1);
        shake(7, 0.3);
        push(-e.face * 8);
        break;
      case "dash":
        audio.play("dash");
        break;
      case "rise":
        audio.play("rise", { pitch: 0.9 + this.rng.range(0, 0.2) });
        break;
      case "mend":
        audio.play("mend");
        cry("+1", e.x, e.y - 72, GOLD);
        break;
      case "bell":
        audio.play("bell");
        audio.play("bell.over");
        audio.setMood(e.wave === WAVES.length - 1 ? "warden" : "fight");
        this.hud.ring(e.wave);
        if (e.wave > 0) this.hud.say(this.tips()[e.wave], 5);
        // Dusk goes down with the bells.
        this.hour.nightTo = [0, 0.3, 0.6, 0.85, 1][e.wave];
        break;
      case "won":
        this.finish();
        this.hour.nightTo = 0.2;
        this.hour.dawnTo = 1;
        audio.setMood("watch");
        break;
      case "lost":
        this.finish();
        if (!calm) this.slow = 0.9;
        this.hour.fireTo = 0;
        audio.setMood("watch");
        break;
    }
  }

  private finish(): void {
    const d = saves.load();
    this.record = this.state.score > d.best;
    if (this.record) d.best = this.state.score;
    if (this.state.phase === "won") d.dawns++;
    saves.save(d);
    this.show("over");
  }
}

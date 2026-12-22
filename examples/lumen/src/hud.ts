// The interface: light text over the scene, six core lamps, three hearts and a dash gauge. On a
// laptop everything keeps its designed size. On a touch screen `ui.minPoints` / `ui.tabletPoints`
// (blackiron.json) grow the UI layer to about 830-980 units wide and 470-550 tall: text is raised to
// 11 points, buttons to 44 and the on-screen controls take the bottom corners.
import { Anchor, Button, type DrawContext, Graphics2D, Label, Node2D, TouchControls } from "@blackiron-studio/engine/scene";
import type { Scene3D } from "@blackiron-studio/engine/three";
import { SALVAGE_DASH } from "./game.ts";

const UI = { family: "Instrument Sans", size: 20, weight: 600 },
  SMALL = { ...UI, size: 16, weight: 500 },
  TITLE = { ...UI, size: 54, weight: 700 };
const INK = 0x10232c, PAPER = 0xfff4dc, GOLD = 0xffd27a, MIST = 0xcfe3da, SHADOW = 0x0a1820;
const PAD_SIZE = 60;

/** Letters the touch buttons and reports them as tap targets; laid out as `TouchControls` lays its buttons. */
class PadLabels extends Node2D {
  constructor(private readonly labels: string[], private readonly size: number) {
    super();
  }
  override render(ctx: DrawContext): void {
    const scene = this.scene;
    if (!scene) return;
    const r = PAD_SIZE * 0.55;
    this.labels.forEach((label, i) => {
      const x = scene.uiWidth - PAD_SIZE * 1.2 - i * PAD_SIZE * 1.4, y = scene.uiHeight - PAD_SIZE * 1.2;
      ctx.text(label, x, y - this.size * 0.62, { align: "center", color: 0xffffff, alpha: 0.9, font: { ...UI, size: this.size, weight: 700 }, shadow: SHADOW });
      scene.reportTarget(label, x - r, y - r, r * 2, r * 2);
    });
  }
}
const diamond = (x: number, y: number, r: number): [number, number][] => [[x, y - r], [x + r * 0.78, y], [x, y + r], [x - r * 0.78, y]];

export interface HudState {
  started: boolean;
  paused: boolean;
  won: boolean;
  exploring: boolean;
  orthographic: boolean;
  collected: readonly boolean[];
  energy: number;
  cooldown: number;
  cells: number;
  weather: string;
}
type Look = ReturnType<Hud["look"]>;
export class Hud {
  notification!: Label;
  private noticeTime = 0;
  private key = "";
  private nodes: Node2D[] = [];
  private brand!: Anchor;
  private progress!: Anchor;
  private hull!: Anchor;
  private intro!: Anchor;
  private pauseMenu!: Anchor;
  private winMenu!: Anchor;
  private scrim!: Graphics2D;
  private touchPad!: TouchControls;
  private status!: Label;
  private objective!: Label;
  private energy!: Label;
  private viewLabel!: Label;
  private dashLabel!: Label;
  private help?: Label;
  private dashFill!: Graphics2D;
  private readonly lamps: Graphics2D[] = [];
  private readonly hearts: Graphics2D[] = [];
  private readonly pointers: Graphics2D[] = [];
  private touch = false;
  private short = false;
  /** Seconds of play since the hints were last useful. */
  private hint = 0;
  private ink?: Node2D;
  private inkFor = 0;
  constructor(private readonly scene: Scene3D, private readonly state: () => HudState) {}

  private look() {
    const { scene } = this, s = scene.screenInfo, touch = s.touch;
    // Points one UI unit shows at, after the engine grew the layer.
    const per = s.pointsPerUnit * (scene.width / Math.max(1, scene.uiWidth));
    const text = (size: number) => (touch ? Math.max(size, Math.ceil(11 / per - 1e-6)) : size);
    const tap = (size: number) => (touch ? Math.max(size, Math.ceil(44 / per - 1e-6)) : size);
    return { touch, text, tap, short: scene.uiHeight < 640, compact: touch && s.compact };
  }
  private keyNow(): string {
    const s = this.scene.screenInfo;
    return `${Math.round(this.scene.uiWidth)}x${Math.round(this.scene.uiHeight)}:${s.touch}:${s.pointsPerUnit.toFixed(4)}`;
  }
  resized() {
    if (this.key && this.key !== this.keyNow()) this.build();
  }
  private top<T extends Node2D>(n: T): T {
    this.nodes.push(n);
    return this.scene.ui.add(n);
  }
  /** Builds the HUD and the panels for the screen at hand; again when the screen changes. */
  build(): void {
    for (const n of this.nodes) n.destroy();
    this.nodes = [];
    this.lamps.length = this.hearts.length = this.pointers.length = 0;
    this.key = this.keyNow();
    const L = this.look(), S = this.state();
    this.touch = L.touch;
    this.short = L.short;
    const pill = (w: number, h: number) => new Graphics2D().roundedRect(0, 0, w, h, Math.min(14, h / 2), { color: INK, alpha: 0.5 });

    // Behind the title: the scene stays in view, a slow shade keeps the words readable.
    this.scrim = this.top(new Graphics2D());
    const strips = Math.ceil(Math.min(this.scene.uiWidth * 0.62, 760) / 4), reach = strips * 4;
    for (let i = 0; i < strips; i++) {
      const t = i / strips;
      this.scrim.rect((i * reach) / strips, 0, reach / strips, this.scene.uiHeight, { color: SHADOW, alpha: 0.62 * (1 - t) ** 1.4 });
    }
    for (let i = 0; i < 6; i++) this.pointers.push(this.top(new Graphics2D()).polygon([[-7, -8], [11, 0], [-7, 8], [-3, 0]], { color: GOLD, alpha: 0.95 }));

    const a = L.text(11), d = a - 11;
    const brand = (this.brand = this.top(new Anchor({ x: "left", y: "top", safe: 28, safeArea: true })));
    brand.add(new Graphics2D().polygon(diamond(14, 17, 17), GOLD).polygon(diamond(14, 17, 10), { color: INK, alpha: 0.85 }).polygon(diamond(14, 17, 5), 0x9ff5e2));
    brand.add(new Label("LUMEN SALVAGE", 38, 0, { font: { ...UI, size: 19, weight: 700 }, color: PAPER, shadow: SHADOW }));
    brand.add(new Label("THE DROWNED COURTYARD", 38, 22, { font: { ...SMALL, size: a }, color: MIST, shadow: SHADOW }));
    const brandBottom = 28 + 36 + d;

    // Six lamps, one per core.
    const pw = Math.max(232, 28 + 27 * a * 0.62), ph = 62 + d;
    const progress = (this.progress = this.top(new Anchor({ x: "right", y: "top", w: pw, h: ph, safe: 24, safeArea: true })));
    progress.add(pill(pw, ph));
    this.status = progress.add(new Label("00 / 06", pw - 16, 9, { font: { ...UI, size: 20, weight: 700 }, color: GOLD, align: "right" }));
    for (let i = 0; i < 6; i++) {
      const x = 24 + i * 19;
      progress.add(new Graphics2D().polygon(diamond(x, 21, 9), { color: 0xf3e2bd, alpha: 0.24 }));
      this.lamps.push(progress.add(new Graphics2D().polygon(diamond(x, 21, 9), GOLD).polygon(diamond(x, 21, 4), 0xfffbe8)));
    }
    this.objective = progress.add(new Label("", 16, 38, { font: { ...SMALL, size: a }, color: PAPER }));

    // The courier: bottom left on a laptop; on a touch screen the stick lives there, so under the title.
    const hh = 52 + d, hw = 196 + d * 6;
    const hull = (this.hull = this.top(
      L.touch
        ? new Anchor({ x: "left", y: "top", w: hw, h: hh + a + 6, safe: 22, dy: brandBottom + 6 - 22, safeArea: true })
        : new Anchor({ x: "left", y: "bottom", w: hw, h: hh + a + 6, safe: 24 }),
    ));
    hull.add(pill(hw, hh));
    for (let i = 0; i < 3; i++) {
      const x = 22 + i * 24, flame = (r: number): [number, number][] => [[x, 17 - r * 1.35], [x + r * 0.62, 17 - r * 0.3], [x + r * 0.78, 17 + r * 0.35], [x + r * 0.45, 17 + r * 0.9], [x, 17 + r], [x - r * 0.45, 17 + r * 0.9], [x - r * 0.78, 17 + r * 0.35], [x - r * 0.62, 17 - r * 0.3]];
      hull.add(new Graphics2D().polygon(flame(9), { color: 0xf3e2bd, alpha: 0.24 }));
      this.hearts.push(hull.add(new Graphics2D().polygon(flame(9), 0xff9a52).polygon(flame(4.6), 0xffeab0)));
    }
    this.energy = hull.add(new Label("", 92, 17 - a * 0.62, { font: { ...SMALL, size: a }, color: PAPER }));
    this.dashLabel = hull.add(new Label("", 14, 30, { font: { ...SMALL, size: a }, color: MIST }));
    const barX = 14, barY = 30 + a + 5;
    hull.add(new Graphics2D(barX, barY).rect(0, 0, hw - 28, 3, { color: 0xf3e2bd, alpha: 0.24 }));
    this.dashFill = hull.add(new Graphics2D(barX, barY).rect(0, 0, hw - 28, 3, 0x8ff2de));
    this.viewLabel = hull.add(new Label("", 4, hh + 5, { font: { ...SMALL, size: a }, color: MIST, shadow: SHADOW }));

    // Keys are listed for a keyboard; the on-screen controls label themselves.
    this.help = undefined;
    if (!L.touch) {
      const foot = this.top(new Anchor({ x: "right", y: "bottom", safe: 28, dy: -10 }));
      this.help = foot.add(new Label("", 0, 0, { font: { ...SMALL, size: 12 }, color: PAPER, align: "right", shadow: SHADOW }));
    }
    const notice = this.top(
      L.touch ? new Anchor({ x: "center", y: "bottom", dy: -168, safeArea: true }) : new Anchor({ x: "center", y: "top", dy: 96 }),
    );
    const previous = this.notification?.text ?? "";
    this.notification = notice.add(
      new Label(previous, 0, 0, { font: { ...UI, size: 21, weight: 700 }, align: "center", color: PAPER, shadow: SHADOW, maxWidth: L.touch ? Math.max(200, this.scene.uiWidth - 340) : 0 }),
    );
    this.intro = this.introPanel(L, brandBottom);
    this.pauseMenu = this.top(this.panel(L, "Taking a breather", "Your courier is safe here.", "RESUME", "pause", "center"));
    this.winMenu = this.top(this.panel(L, "The light returns", "All six cores are home. The garden remembers.", "PLAY AGAIN", "restart", "bottom"));
    // The engine's touch buttons letter themselves in the 10-unit bitmap font, 8 points on a
    // phone. On a touch screen they are left blank and lettered here, in the game's face.
    const pad = [
      { action: "jump", label: "UP" },
      { action: "dash", label: "DASH" },
      ...(L.touch ? [{ action: "view", label: "VIEW" }] : []),
      { action: "pause", label: L.touch ? "PAUSE" : "II" },
    ];
    this.touchPad = this.top(
      new TouchControls({
        stick: { left: "left", right: "right", up: "up", down: "down" },
        buttons: L.touch ? pad.map((b) => ({ action: b.action, label: "" })) : pad,
        // A touch screen shows its controls from the first frame, not after the first tap.
        always: L.touch,
        size: PAD_SIZE,
      }),
    );
    if (L.touch) this.touchPad.add(new PadLabels(pad.map((b) => b.label), L.text(13)));
    // Every glyph the HUD will need is drawn once, all but clear, behind the title: a letter's first
    // use uploads the glyph sheet, which would cost a frame in the middle of a dash.
    this.ink = undefined;
    if (!S.started) {
      const ink = (this.ink = this.top(new Node2D()));
      this.inkFor = 30;
      const letters = "ABCDEFGHIJKLMNOPQRSTUVWXYZ 0123456789 /.", at = { x: 80, y: this.scene.uiHeight - 60 };
      for (const font of [{ ...SMALL, size: a }, { ...SMALL, size: 12 }, { ...UI, size: 21, weight: 700 }, { ...UI, size: 20, weight: 700 }])
        if (font.size >= a) ink.add(new Label(letters, at.x, at.y, { font, color: PAPER, maxWidth: this.scene.uiWidth - 160 })).alpha = 0.004;
    }
    this.refresh(0);
    this.panels();
  }
  /**
   * Which panels show now. The title keeps the screen to itself; pause and victory hide the HUD on
   * a short screen, where there is no room for both.
   */
  panels(): void {
    const S = this.state(), intro = !S.started, modal = S.paused || S.won;
    this.intro.visible = this.scrim.visible = intro;
    this.pauseMenu.visible = S.paused;
    this.winMenu.visible = S.won;
    this.brand.visible = !(this.short && modal);
    this.progress.visible = this.hull.visible = !intro && !(this.short && modal) && !S.won;
    if (this.help) this.help.parent!.visible = !intro && !S.won;
    if (this.touch) this.touchPad.visible = !intro && !modal;
    this.hint = 0;
    this.scene.uiChanged();
  }
  notice(text: string, seconds = 1.8) {
    this.notification.text = text;
    this.noticeTime = seconds;
    this.notification.alpha = 1;
    this.scene.uiChanged();
  }
  quiet() {
    this.noticeTime = 0;
    this.notification.alpha = 0;
  }
  refresh(dt: number) {
    const S = this.state(), set = (l: Label, text: string) => {
      if (l.text !== text) l.text = text;
    };
    this.noticeTime = Math.max(0, this.noticeTime - dt);
    if (this.ink && dt > 0 && --this.inkFor <= 0) this.ink.visible = false;
    this.notification.alpha = Math.min(1, this.noticeTime * 3);
    const count = S.collected.filter(Boolean).length;
    set(this.status, `${String(count).padStart(2, "0")} / 06`);
    this.lamps.forEach((g, i) => (g.visible = i < count));
    set(this.objective, S.exploring ? (this.touch ? "FLYING OVER THE VALLEY" : "FLY  /  SPACE UP   SHIFT DOWN") : count === 6 ? "RETURN TO THE BEACON" : "FIND THE GOLDEN SIGNALS");
    this.hearts.forEach((g, i) => (g.visible = i < S.energy));
    set(this.energy, S.exploring ? S.weather.toUpperCase() : S.energy === 1 ? "LAST LIGHT" : "COURIER");
    this.dashFill.scaleX = 1 - S.cooldown / SALVAGE_DASH.cooldown;
    set(this.dashLabel, S.exploring ? `CELLS   /   ${S.cells}` : `${this.touch ? "" : "SHIFT / "}DASH ${S.cooldown > 0 ? `${S.cooldown.toFixed(1)}s` : "READY"}`);
    const view = `${S.orthographic ? "ORTHOGRAPHIC" : "PERSPECTIVE"} VIEW`;
    set(this.viewLabel, S.exploring ? "FREE CAMERA   /   F TO RETURN" : this.touch ? view : `${view} / V TO SWITCH`);
    if (this.help)
      set(this.help, S.exploring
        ? "WASD  Fly    SPACE / SHIFT  Height    Q / E  Turn    G  Weather    F  Return    ESC  Pause"
        : "WASD Move    SPACE Jump    SHIFT Dash    Q / E Orbit    V View    F Explore    G Weather    ESC Pause");
    // The hints bow out once they have been read.
    if (S.started && !S.exploring) this.hint += dt;
    else this.hint = 0;
    const fade = Math.max(0, Math.min(1, 14 - this.hint));
    this.viewLabel.alpha = fade;
    if (this.help) this.help.alpha = fade;
  }
  /** Points at what is out of view: `at` returns a logical screen position, or null to hide it. */
  point(i: number, at: { x: number; y: number } | null, pulse: number) {
    const g = this.pointers[i], { scene } = this;
    if (!g) return;
    g.visible = false;
    if (!at) return;
    const x = (at.x - scene.ui.x) / scene.ui.scaleX, y = (at.y - scene.ui.y) / scene.ui.scaleY, w = scene.uiWidth, h = scene.uiHeight;
    const m = 34;
    if (x > m && x < w - m && y > m && y < h - m) return;
    const cx = w / 2, cy = h / 2, dx = x - cx, dy = y - cy, k = Math.min((cx - m) / Math.max(1, Math.abs(dx)), (cy - m) / Math.max(1, Math.abs(dy)));
    g.visible = true;
    g.x = cx + dx * k;
    g.y = cy + dy * k;
    g.rotation = Math.atan2(dy, dx);
    g.scaleX = g.scaleY = 1.05 + 0.15 * pulse;
    g.alpha = 0.7 + 0.3 * pulse;
  }
  private introPanel(L: Look, brandBottom: number): Anchor {
    const style = { font: { ...UI, size: 17, weight: 700 }, fill: 0xffd58a, text: 0x2a1d12, textShadow: null, hover: 0xffe6b4, border: null, bevel: null };
    const hint = L.touch ? "DRAG ON THE LEFT TO MOVE   /   UP TO JUMP" : "ENTER TO BEGIN / SPACE TO JUMP";
    const big = L.compact ? 46 : 68, w = L.compact ? Math.min(470, this.scene.uiWidth - 80) : 460, bh = L.tap(50), small = L.text(12);
    const y1 = Math.round(big * 1.02), y2 = y1 + Math.round(big * 1.2) + 6, y3 = y2 + 60, h = y3 + bh + 14 + small + 6;
    const p = this.top(
      L.short
        ? new Anchor({ x: "left", y: "top", safe: 34, w, h, safeArea: true, dy: Math.max(brandBottom + 8, Math.round(brandBottom + (this.scene.uiHeight - brandBottom - h) / 2)) - 34 })
        : new Anchor({ x: "left", y: "center", safe: 72, w, h, dy: 24 }),
    );
    p.add(new Label("Bring back", 0, 0, { font: { ...TITLE, size: big }, color: PAPER, shadow: SHADOW }));
    p.add(new Label("the light.", 0, y1, { font: { ...TITLE, size: big }, color: GOLD, shadow: SHADOW }));
    p.add(new Label("Six cores once fed this garden. Leap the wardens, wake\nthe springs and carry the light home to the beacon.", 2, y2, { font: { ...SMALL, size: 16 }, color: 0xe6efe4, maxWidth: w - 4, shadow: SHADOW }));
    p.add(new Button("BEGIN SALVAGE", 0, y3, Math.min(286, w), bh, { action: "start", style }));
    p.add(new Label(hint, 2, y3 + bh + 14, { font: { ...SMALL, size: small }, color: MIST, maxWidth: w - 4, minScale: 1, shadow: SHADOW }));
    return p;
  }
  private panel(L: Look, title: string, sub: string, button: string, action: string, place: "center" | "bottom"): Anchor {
    const low = place === "bottom", w = Math.min(low ? 500 : 560, Math.round(this.scene.uiWidth - 80)), mid = w / 2, bh = L.tap(low ? 44 : 46);
    const [big, y1, y2, y3] = low ? [34, 18, 62, 94] : [44, 26, 92, 140], h = y3 + bh + (low ? 18 : 32);
    const p = new Anchor({ x: "center", y: place, w, h, ...(low ? { dy: -22, safeArea: true } : {}) });
    p.add(new Graphics2D().roundedRect(0, 0, w, h, 18, { color: INK, alpha: low ? 0.6 : 0.8 }).rect(mid - 34, 0, 68, 3, GOLD));
    p.add(new Label(title, mid, y1, { font: { ...TITLE, size: big }, align: "center", color: 0xffe3ac }));
    p.add(new Label(sub, mid, y2, { font: SMALL, align: "center", color: 0xe6efe4 }));
    p.add(
      new Button(button, mid - 130, y3, 260, bh, {
        action,
        style: { font: { ...UI, size: 17, weight: 700 }, fill: 0xffd58a, text: 0x2a1d12, textShadow: null, hover: 0xffe6b4, border: null, bevel: null },
      }),
    );
    return p;
  }
}

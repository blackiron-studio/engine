import { Scene3D, warmUp3D, type Vec3 } from "@blackiron-studio/engine/three";
import type { App } from "@blackiron-studio/engine/app";
import type { DrawContext } from "@blackiron-studio/engine/scene";
import pearls from "./pearls.ts";
import { Realm, Piece, type Impact, type Point, type Plan, type Recruit, names, cost, clamp } from "./realm.ts";
import { March } from "./march.ts";
import { actions, damagePortrait, guide, keys, icon, panel, style, tally } from "./command.ts";
import { chart } from "./terrain.ts";
import { deck } from "./woodland.ts";

export class Thornwood extends Scene3D {
  state = new Realm();
  board!: March;
  chosen = this.army();
  private hover?: Piece;
  private plan?: Plan;
  private commandLayer?: HTMLElement;
  private menu = false;
  private started = false;
  /** The opening shot is up and the map waits behind it. */
  private title = false;
  private oldIcon = "";
  private purse = { gold: 175, wood: 120 };
  private quest = 0;
  private questTime = 0;
  private heraldTime = 0;
  private ending = 0;
  private stats = { trained: 0, built: 0 };
  private targets: { name: string; x: number; y: number; w: number; h: number }[] = [];
  private touches = new Map<number, { x: number; y: number }>();
  private pinch?: { gap: number; zoom: number };
  private lastPick = { time: -9, id: -1 };
  private clockTime = 0;
  private clashHidden = false;
  private pointer = { x: 640, y: 360 };
  private refresh = 0;
  private messageTime = 0;
  private keys = new Set<string>();
  private hits: { el: HTMLElement; pointer: HTMLElement; point: () => Vec3; hit: Impact }[] = [];
  private bars = new Map<Piece, HTMLElement>();
  private drag?: { x: number; y: number; pan: boolean; cx: number; cz: number; id: number; moved: boolean };
  constructor() {
    super(1280, 720);
    this.name = "thornwood";
  }
  private army() {
    return this.state.pieces.filter((p) => p.soldier && p.side === 1);
  }
  override ready() {
    this.board = this.resources.own(new March(this));
    this.board.calm = this.calm;
    this.board.update(0, this.state, this.chosen);
    if (this.app.canvas && typeof document !== "undefined") this.mount(this.app.canvas);
  }
  private get calm() {
    return (
      this.app.accessibility.reducedMotion ||
      (typeof window !== "undefined" && !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches)
    );
  }
  override onResize() {
    this.board?.view();
  }
  /** Buttons are HTML. Report them, so the engine's screen audit measures them like its own. */
  override drawTree(ctx: DrawContext) {
    super.drawTree(ctx);
    for (const t of this.targets) this.reportTarget(t.name, t.x, t.y, t.w, t.h);
  }
  private measure() {
    const ui = this.commandLayer,
      canvas = this.app.canvas;
    this.targets = [];
    if (!ui || !canvas) return;
    const r = canvas.getBoundingClientRect(),
      k = this.uiWidth / (r.width || 1);
    for (const e of ui.querySelectorAll<HTMLElement>("button,a")) {
      const b = e.getBoundingClientRect();
      if (!b.width || e.closest("[inert],[hidden],.gone")) continue;
      this.targets.push({
        name: e.id || e.dataset.action || e.textContent || "link",
        x: (b.left - r.left) * k,
        y: (b.top - r.top) * k,
        w: b.width * k,
        h: b.height * k,
      });
    }
  }
  private el(id: string) {
    return this.commandLayer!.querySelector<HTMLElement>("#" + id)!;
  }
  private text(id: string, value: string) {
    const e = this.el(id);
    if (e.textContent !== value) e.textContent = value;
  }
  private say(msg: string, duration = 2.2) {
    this.messageTime = duration;
    this.text("toast", msg);
    this.el("toast").hidden = !msg;
  }
  private center(x: number, z: number, now = false) {
    this.board.aim(x, z, this.board.goal.zoom, now);
    this.refresh = 0;
  }
  private announce(line: string, over: string, seconds: number, ash = false) {
    const box = this.el("herald");
    box.hidden = true;
    void box.offsetWidth;
    box.children[0].textContent = over;
    box.children[1].textContent = line;
    box.classList.toggle("ash", ash);
    box.hidden = false;
    this.heraldTime = seconds;
  }
  private zoom(scale: number) {
    this.board.aim(this.board.goal.x, this.board.goal.z, this.board.goal.zoom * scale);
    this.refresh = 0;
  }
  private hit(x: number, y: number) {
    let best = 1,
      pick: Piece | undefined;
    for (const p of this.state.pieces) {
      const h = p.unit ? 0.88 : p.kind === "keep" ? 1.65 : 1.04;
      const a = this.board.screen(p, h + (p.unit ? deck(p.x, p.z) : 0));
      const d =
        Math.hypot((x - a.x) / (p.unit ? 0.566 : p.r + 0.22), (y - a.y) / (p.unit ? 0.93 : h + 0.67)) /
        this.board.scale;
      if (d < best) {
        pick = p;
        best = d;
      }
    }
    return pick;
  }
  private mount(canvas: HTMLCanvasElement) {
    const sheet = document.createElement("style"),
      ui = (this.commandLayer = document.createElement("div"));
    sheet.textContent = style;
    document.head.append(sheet);
    ui.id = "march";
    ui.innerHTML = panel();
    document.body.append(ui);
    const world = this.el("world");
    const fit = () => {
      const r = canvas.getBoundingClientRect(),
        touch = this.screenInfo.touch;
      const tall = r.height > r.width,
        phone = !tall && r.height < 560;
      // Panels keep a readable physical size. They grow on large screens and reflow on small ones.
      const u = tall
        ? clamp(r.width / 430, 1, 1.75)
        : phone
          ? 1
          : clamp(Math.min(r.width / 1280, r.height / 720), 0.94, 1.7);
      ui.style.cssText = "left:" + r.left + "px;top:" + r.top + "px;width:" + r.width + "px;height:" + r.height + "px";
      const [t, right, bottom, left] = this.screenInfo.insets;
      for (const [name, v] of [
        ["t", t],
        ["r", right],
        ["b", bottom],
        ["l", left],
      ] as const)
        ui.style.setProperty("--" + name, v / u + "px");
      const k = r.width / this.width;
      world.style.cssText = "width:" + this.width + "px;height:" + this.height + "px;transform:scale(" + k + ")";
      world.style.setProperty("--s", String(u / k));
      for (const id of ["hud", "opening", "shade", "herald"]) {
        const e = this.el(id);
        e.style.width = r.width / u + "px";
        e.style.height = r.height / u + "px";
        e.style.transform = "scale(" + u + ")";
      }
      ui.classList.toggle("phone", phone);
      ui.classList.toggle("tall", tall);
      ui.classList.toggle("touch", touch);
      this.measure();
    };
    const obs = new ResizeObserver(fit);
    obs.observe(canvas);
    window.addEventListener("resize", fit);
    fit();
    const hide = () => {
      this.keys.clear();
      if (document.hidden && this.started && !this.menu) this.dialog();
    };
    document.addEventListener("visibilitychange", hide);
    const blur = () => this.keys.clear();
    window.addEventListener("blur", blur);
    this.resources.defer(() => {
      ui.remove();
      sheet.remove();
      obs.disconnect();
      window.removeEventListener("resize", fit);
      window.removeEventListener("blur", blur);
      document.removeEventListener("visibilitychange", hide);
    });
    ui.onpointerdown = () => this.app.audio.unlock();
    ui.oncontextmenu = (e) => e.preventDefault();
    const field = this.el("field"),
      box = this.el("marquee");
    const cursor = (e: PointerEvent) => {
      const r = field.getBoundingClientRect();
      this.pointer = {
        x: ((e.clientX - r.left) * this.width) / r.width,
        y: ((e.clientY - r.top) * this.height) / r.height,
      };
      const { x, y } = this.pointer;
      this.hover = this.hit(x, y);
      field.style.cursor = this.plan ? "crosshair" : this.hover ? "pointer" : "default";
      return this.pointer;
    };
    const gap = () => {
      const [a, b] = [...this.touches.values()];
      return Math.hypot(a.x - b.x, a.y - b.y);
    };
    field.onpointerdown = (e) => {
      if (this.menu || this.title) return;
      const pos = cursor(e),
        finger = e.pointerType === "touch";
      if (finger) this.touches.set(e.pointerId, { ...pos });
      if (this.touches.size === 2) {
        // A second finger turns the drag into a pinch.
        this.drag = undefined;
        this.pinch = { gap: Math.max(20, gap()), zoom: this.board.zoom };
        return;
      }
      if (!e.isPrimary) return;
      if (e.isTrusted) field.setPointerCapture(e.pointerId);
      this.drag = {
        ...pos,
        pan: e.button === 1 || e.altKey || finger,
        cx: this.board.x,
        cz: this.board.z,
        id: e.pointerId,
        moved: false,
      };
    };
    field.onpointermove = (e) => {
      const { x, y } = cursor(e),
        d = this.drag;
      if (this.touches.has(e.pointerId)) this.touches.set(e.pointerId, { x, y });
      if (this.pinch && this.touches.size === 2) {
        this.board.aim(this.board.x, this.board.z, (this.pinch.zoom * gap()) / this.pinch.gap, true);
        this.refresh = 0;
        return;
      }
      if (!d || d.id !== e.pointerId) return;
      if (Math.hypot(x - d.x, y - d.y) > 9) d.moved = true;
      if (d.pan) {
        if (d.moved)
          this.center(d.cx + (d.x - x) / this.board.scale, d.cz + (d.y - y) / (0.72 * this.board.scale), true);
        return;
      }
      if (!this.plan && d.moved) {
        box.hidden = false;
        box.style.cssText =
          "left:" +
          Math.min(x, d.x) +
          "px;top:" +
          Math.min(y, d.y) +
          "px;width:" +
          Math.abs(d.x - x) +
          "px;height:" +
          Math.abs(d.y - y) +
          "px";
      }
    };
    field.onpointercancel = (e) => {
      this.touches.delete(e.pointerId);
      this.pinch = undefined;
      this.drag = undefined;
      box.hidden = true;
    };
    field.onpointerleave = () => {
      this.hover = undefined;
    };
    field.onpointerup = (e) => {
      this.touches.delete(e.pointerId);
      if (this.pinch) {
        if (!this.touches.size) this.pinch = undefined;
        return;
      }
      const d = this.drag;
      if (!d || d.id !== e.pointerId) return;
      const { x, y } = cursor(e);
      this.drag = undefined;
      box.hidden = true;
      if ((d.pan && (d.moved || e.pointerType !== "touch")) || this.menu) return;
      const dest = this.board.ground(x, y),
        p = this.hover;
      const active = this.chosen.some((q) => q.unit && q.side === 1);
      if (this.plan) {
        const err = e.button === 2 ? "" : this.state.build(this.plan, dest);
        if (err) this.say(err);
        else {
          this.plan = undefined;
          this.say(e.button === 2 ? "" : "Settler assigned to construction");
          if (e.button !== 2) {
            this.started = true;
            this.stats.built++;
            this.app.audio.play("build");
          }
        }
      } else if (d.moved) {
        const group = this.state.pieces.filter((o) => {
          const a = this.board.screen(o, 0.72 + deck(o.x, o.z));
          return o.unit && o.side === 1 && (a.x - x) * (a.x - d.x) <= 0 && (a.y - y) * (a.y - d.y) <= 0;
        });
        if (group.length) this.chosen = group;
      } else if (e.button !== 2 && p?.side === 1 && !(p.progress < 1 && this.chosen.some((q) => q.kind === "worker"))) {
        // A second click picks up everyone of that kind in view.
        const again = this.lastPick.id === p.id && this.clockTime - this.lastPick.time < 0.4;
        this.lastPick = { id: p.id, time: this.clockTime };
        if (again && p.unit)
          this.chosen = this.state.pieces.filter((q) => {
            const a = this.board.screen(q);
            return q.side === 1 && q.kind === p.kind && a.x > 0 && a.x < this.width && a.y > 0 && a.y < this.height;
          });
        else this.chosen = e.shiftKey && p.unit ? [...new Set([...this.chosen.filter((q) => q.unit), p])] : [p];
        this.say("");
      } else if (active && (!p || p.side !== 0 || this.chosen.some((q) => q.kind === "worker"))) {
        this.state.order(this.chosen, p ?? dest);
        if (this.chosen.some((q) => q.soldier)) this.app.audio.play(p?.side === 2 ? "attack" : "march");
        this.started = true;
        this.board.mark(p ?? dest, p?.side === 2);
        this.say(
          p?.side === 2
            ? "Attack order issued"
            : p?.side === 0
              ? "Settlers gathering " + (p.kind === "mine" ? "gold" : "timber")
              : "",
          1.3,
        );
      } else if (p) {
        this.chosen = [p];
        this.say(p.side === 0 ? "Select a settler to gather here" : "");
      } else this.say("Select your troops with Q or drag a box around them");
      this.app.audio.play("select");
      if (e.pointerType === "touch") this.hover = undefined;
      this.refresh = 0;
    };
    field.onwheel = (e) => {
      e.preventDefault();
      this.zoom(e.deltaY < 0 ? 1.13 : 1 / 1.13);
    };
    const map = this.el("map");
    const pan = (e: PointerEvent) => {
      const r = map.getBoundingClientRect();
      this.center(((e.clientX - r.left) / r.width - 0.5) * 46, ((e.clientY - r.top) / r.height - 0.5) * 28);
    };
    map.onpointerdown = (e) => {
      if (e.isTrusted) map.setPointerCapture(e.pointerId);
      pan(e);
    };
    map.onpointermove = (e) => {
      if (e.buttons === 1) pan(e);
    };
    for (const b of ui.querySelectorAll<HTMLButtonElement>("[data-action]"))
      b.onclick = () => this.action(b.dataset.action!);
    for (const id of ["pause", "help", "resume", "restart", "minus", "plus", "mute", "clash", "begin", "skirmish", "lore"])
      this.el(id).onclick = () => this.action({ skirmish: "clash", lore: "help" }[id] ?? id);
    const small = document.createElement("canvas");
    small.width = 460;
    small.height = 280;
    small
      .getContext("2d")!
      .putImageData(new ImageData(chart(this.board.land.map, small.width, small.height), small.width, small.height), 0, 0);
    this.el("chart").setAttribute("href", small.toDataURL());
    this.board.onImpact = (hit, point) => this.markDamage(hit, point);
    this.sync();
    this.setTitle(true);
    ui.classList.add("wait");
    void warmUp3D(this, { looks: [], resources: this.board.templates() }).then(() => ui.classList.remove("wait"));
    if (new URLSearchParams(location.search).has("clash") || document.documentElement.hasAttribute("data-clash"))
      this.action("clash");
  }
  private setTitle(on: boolean) {
    this.title = on;
    const open = this.el("opening");
    if (on) open.hidden = false;
    open.classList.toggle("gone", !on);
    open.inert = !on;
    this.el("hud").inert = this.el("world").inert = on;
    this.el("hud").style.opacity = on ? "0" : "1";
    this.board.intro = on ? 1 : this.calm ? 0 : Math.min(this.board.intro, 0.999);
    this.board.view();
    this.app.audio.setMood(on ? "vigil" : "watch");
    this.measure();
  }
  private begin() {
    if (!this.title) return;
    this.setTitle(false);
    this.app.audio.play("horn");
  }
  private dialog(help = false) {
    this.touches.clear();
    this.pinch = undefined;
    this.plan = undefined;
    this.board.preview({ x: 0, z: 0 });
    this.say("");
    this.menu = true;
    this.keys.clear();
    this.drag = undefined;
    this.el("marquee").hidden = true;
    const winner = this.state.winner;
    this.el("shade").hidden = false;
    for (const id of ["world", "hud", "opening"]) this.el(id).inert = true;
    this.text("heading", winner === 1 ? "Thornwood is yours" : winner === 2 ? "Highkeep has fallen" : help ? "Field guide" : "Battle paused");
    const time = Math.round(this.state.time);
    this.el("tally").innerHTML = winner
      ? tally([
          ["TIME", Math.floor(time / 60) + ":" + String(time % 60).padStart(2, "0")],
          ["RAIDS MET", String(this.state.wave)],
          ["FOES SLAIN", String(this.state.losses[2])],
          ["FALLEN", String(this.state.losses[1])],
        ])
      : "";
    this.el("guide").innerHTML = winner
      ? "<p>" +
        (winner === 1
          ? "The Ashen Keep burns on the far bank and the crossings are quiet."
          : "Hold a bridge with Wardens in front, Veilweavers behind and a tower at their backs.") +
        "</p>"
      : guide(this.screenInfo.touch);
    this.el("resume").hidden = !!winner;
    this.text("resume", help ? "Got it" : "Resume");
    this.text("restart", winner ? "Fight again" : "New battle");
    this.el("restart").hidden = this.title;
    this.measure();
  }
  private action(id: string) {
    if (!this.commandLayer) return;
    const s = this.state;
    if (this.menu) {
      if (id === "mute") {
        this.text("mute", this.app.audio.toggleMuted() ? "Sound off" : "Sound on");
        return;
      }
      if (id === "restart") {
        this.state = new Realm();
        this.board.resetEffects();
        this.hits = [];
        this.el("hits").replaceChildren();
        this.started = false;
        this.ending = this.quest = this.questTime = 0;
        this.stats = { trained: 0, built: 0 };
        this.purse = { gold: 175, wood: 120 };
        this.el("herald").hidden = true;
        this.el("quest").hidden = false;
        this.chosen = this.army();
        this.hover = this.plan = undefined;
        this.board.goal.zoom = 1;
        this.center(-6.93, 0.969);
        this.say("Give an order to begin");
      } else if (s.winner || !["pause", "resume", "help", "begin"].includes(id)) return;
      this.menu = false;
      this.el("shade").hidden = true;
      this.el("opening").inert = !this.title;
      this.el("world").inert = this.el("hud").inert = this.title;
      this.refresh = 0;
      this.measure();
      return;
    }
    if (id === "begin") {
      this.begin();
      return;
    }
    if (this.title) {
      if (id === "help") {
        this.dialog(true);
        return;
      }
      if (id === "pause") return;
      this.begin();
    }
    if (id === "clash") {
      if (!this.started) {
        s.bridgeClash();
        this.chosen = this.army();
        this.plan = undefined;
        this.started = true;
        this.board.goal.zoom = 2;
        this.center(0, 3.98);
        this.say("");
      } else {
        const fight = s.pieces.find((p) => p.swing);
        if (fight) {
          this.board.goal.zoom = 2.05;
          this.center(fight.x, fight.z);
        }
      }
      return;
    }
    if (id === "pause" && this.plan) {
      this.plan = undefined;
      this.say("");
      return;
    }
    if (id === "help" || id === "pause") {
      this.dialog(id === "help");
      return;
    }
    if (id === "plus" || id === "minus") {
      this.zoom(id === "plus" ? 1.22 : 1 / 1.22);
      return;
    }
    if (this.plan === id) {
      this.plan = undefined;
      this.say("");
      return;
    }
    this.plan = undefined;
    if (id === "army") {
      this.chosen = this.army();
      this.say(this.chosen.length ? "Army selected  ·  Click a destination or enemy" : "Train Wardens at the garrison");
    } else if (["tower", "farm", "barracks"].includes(id)) {
      this.plan = id as Plan;
      this.say("Place " + names[this.plan] + " on open ground  ·  Esc to cancel");
    } else if (["worker", "guard", "sage"].includes(id)) {
      const k = id as Recruit,
        err = s.train(k, this.chosen[0]);
      if (!err) this.started = true;
      if (!err) this.stats.trained++;
      else if (s.gold < cost[k][0] || s.wood < cost[k][1]) this.lack(cost[k]);
      this.say(err || "Training " + names[k] + "  ·  " + cost[k][2] + "s");
    }
    this.app.audio.play("select");
    this.refresh = 0;
  }
  /** Point at the purse that is short. */
  private lack([gold, wood]: number[]) {
    for (const [k, n] of [
      ["gold", gold],
      ["wood", wood],
    ] as const) {
      const box = this.el("box-" + k);
      box.classList.remove("short", "gain");
      if (this.state[k] >= n) continue;
      void box.offsetWidth;
      box.classList.add("short");
    }
  }
  /** Teach one thing at a time, then leave the main goal standing. */
  private advise() {
    const s = this.state,
      touch = this.screenInfo.touch;
    const steps: [string, string, () => boolean][] = [
      [
        "Train a Warden",
        touch ? "Tap Warden below. It costs 45 gold." : "Press 2 or click Warden below. It costs 45 gold.",
        () => this.stats.trained > 0,
      ],
      [
        "Hold the south bridge",
        touch ? "Tap Army, then tap the bridge to the south east." : "Press Q, then click the bridge to the south east.",
        () => s.pieces.some((p) => p.side === 1 && p.soldier && p.x > -4.4),
      ],
      [
        "Raise a tower or a homestead",
        "Pick one below, then choose clear ground on the west bank.",
        () => this.stats.built > 0 || s.wave > 1,
      ],
      [
        "Break the first raid",
        "Stand behind the crossing. Raiders come for Highkeep.",
        () => s.wave > 0 && !s.pieces.some((p) => p.side === 2 && p.unit && p.x < 3),
      ],
      ["Destroy the Ashen Keep", "Cross with a full company. Take the tower first.", () => s.winner === 1],
    ];
    const box = this.el("quest"),
      step = steps[this.quest];
    if (this.questTime > 0) return;
    if (step[2]() && this.quest < steps.length - 1) {
      box.classList.add("done");
      this.text("step", "DONE");
      this.questTime = 1.3;
      this.quest++;
      this.app.audio.play("done");
      return;
    }
    box.classList.remove("done");
    this.text("step", this.quest === steps.length - 1 ? "OBJECTIVE" : "ORDERS " + (this.quest + 1) + " OF " + steps.length);
    this.text("task", step[0]);
    this.text("hint", step[1]);
  }
  override onAction(name: string, pressed: boolean) {
    if (!this.commandLayer) return;
    if (["left", "right", "up", "down"].includes(name)) {
      if (pressed && !this.menu) this.keys.add(name);
      else this.keys.delete(name);
    }
    if (pressed && !["left", "right", "up", "down"].includes(name)) this.action(name);
  }
  private sync() {
    if (!this.commandLayer) return;
    const s = this.state,
      b = this.board;
    this.text("gold", String(s.gold));
    this.text("wood", String(s.wood));
    this.text("food", s.used + "/" + s.cap);
    for (const k of ["gold", "wood"] as const) {
      if (s[k] > this.purse[k]) {
        const box = this.el("box-" + k);
        box.classList.remove("gain", "short");
        void box.offsetWidth;
        box.classList.add("gain");
      }
      this.purse[k] = s[k];
    }
    this.el("ours").style.width = (100 * Math.max(0, s.blue.hp)) / s.blue.max + "%";
    this.el("theirs").style.width = (100 * Math.max(0, s.red.hp)) / s.red.max + "%";
    const raiders = s.pieces.filter((q) => q.side === 2 && q.unit && q.x < 2.4).length,
      left = Math.max(0, Math.ceil(s.nextRaid - s.time)),
      raid = this.el("raid");
    raid.classList.toggle("now", raiders > 0 || left < 6);
    (raid.children[0] as HTMLElement).style.width =
      100 * clamp(1 - (s.nextRaid - s.time) / (s.wave ? Math.max(23, 39 - s.wave * 2) : 38), 0, 1) + "%";
    raid.children[1].textContent = s.winner
      ? "The field falls silent"
      : !this.started
      ? "The raids begin with your first order"
      : raiders
        ? raiders + (raiders > 1 ? " raiders" : " raider") + " at the crossings  ·  next in " + left + "s"
        : "Raid " + (s.wave + 1) + " in " + left + "s";
    this.advise();
    const p = this.chosen[0] ?? s.blue,
      group = this.chosen.length > 1;
    const glyph = group
      ? "guard"
      : p.kind === "keep"
        ? "crest"
        : p.kind === "grove"
          ? "wood"
          : p.kind === "mine"
            ? "gold"
            : p.kind;
    const hurt = this.chosen.reduce<Piece | undefined>(
      (last, q) => (q.unit && q.lastHit && q.lastHit.time > (last?.lastHit?.time ?? -1) ? q : last),
      undefined,
    );
    const latest = hurt?.lastHit;
    const showWear = hurt && latest && (!group || s.time - latest.time < 2.4);
    const iconKey = showWear ? hurt.id + "-" + latest.time + "-" + latest.zone : glyph;
    if (iconKey !== this.oldIcon) {
      const portrait = this.el("portrait");
      portrait.classList.toggle("wear", !!showWear);
      portrait.classList.toggle("ash", p.side === 2);
      portrait.classList.toggle("land", p.side === 0);
      portrait.innerHTML = showWear ? damagePortrait(latest.zone, hurt.wear, hurt.kind === "guard") : icon(glyph);
      this.oldIcon = iconKey;
    }
    this.text("faction", !p.side ? "RESOURCE" : p.side === 2 ? "ASHEN HOST" : "SABLE ORDER");
    this.text("name", group ? "Company of " + this.chosen.length : p === s.red ? "Ashen Keep" : names[p.kind]);
    const hp = this.chosen.reduce((n, q) => n + Math.max(0, q.hp), 0),
      max = this.chosen.reduce((n, q) => n + q.max, 0);
    this.el("health").style.width = (max ? (100 * hp) / max : 0) + "%";
    const queue = s.pieces.find((o) => o.queue.length);
    this.text(
      "stats",
      showWear && group && latest
        ? Math.round(hp) + " / " + max + " HP  ·  " + latest.zone + " −" + latest.damage
        : queue
          ? "Training " + names[queue.queue[0]] + " · " + Math.ceil(cost[queue.queue[0]][2] - queue.clock) + "s"
          : p.progress < 1
            ? "Building " + Math.floor(p.progress * 100) + "%"
            : !p.side
              ? "Assign a settler"
              : group
                ? Math.round(hp) + " / " + max + " HP"
                : Math.ceil(p.hp) +
                  " / " +
                  p.max +
                  " HP" +
                  (p.lastHit ? "  ·  " + p.lastHit.zone + " −" + p.lastHit.damage : ""),
    );
    for (const el of this.commandLayer.querySelectorAll<HTMLElement>("[data-action]")) {
      const k = el.dataset.action as Plan | Recruit | "army";
      el.classList.toggle("chosen", k === this.plan);
      el.classList.toggle("poor", k !== "army" && (cost[k][0] > s.gold || cost[k][1] > s.wood));
      if (k === "worker" || k === "guard" || k === "sage") {
        const site = s.pieces.find((q) => q.side === 1 && q.queue[0] === k);
        el.querySelector("u")!.style.height = site ? clamp((100 * site.clock) / cost[k][2], 4, 100) + "%" : "0";
        const n = s.pieces.reduce((n, q) => n + (q.side === 1 ? q.queue.filter((o) => o === k).length : 0), 0);
        this.text("n-" + k, n ? "×" + n : "");
      }
    }
    this.el("pins").innerHTML = s.pieces
      .map(
        (q) =>
          (q.side === 2 && q.unit && q.x < 2 ? '<circle class="ping" cx="' + q.x + '" cy="' + q.z + '" r=".8" fill="none" stroke="#ff6a52" stroke-width=".25"/>' : "") +
          '<circle cx="' +
          q.x +
          '" cy="' +
          q.z +
          '" r="' +
          (q.unit ? 0.46 : q.kind === "keep" ? 1.41 : 0.78) +
          '" fill="' +
          ["#eabe66", "#fb2439", "#c4e7ff"][q.side] +
          '" stroke="#101c23" stroke-width=".175"/>',
      )
      .join("");
    const view = this.el("view"),
      a = b.ground(0, 0);
    view.setAttribute("x", String(a.x));
    view.setAttribute("y", String(a.z));
    view.setAttribute("width", String(this.width / b.scale));
    view.setAttribute("height", String((this.height * 0.86) / (b.scale * 0.72)));
  }
  private markDamage(hit: Impact, point: () => Vec3) {
    const target = hit.target;
    const pos = this.board.screen(target, 0);
    if (this.title || pos.x < 0 || pos.x > this.width || pos.y < 0 || pos.y > this.height) return;
    const box = this.el("hits");
    const el = document.createElement("span"),
      zone = document.createElement("i");
    const pointer = document.createElement("div");
    pointer.className = "pointer";
    // Name the armour when the view is close enough to study it. From afar the number is enough.
    const close = this.board.zoom > 1.75;
    pointer.hidden = !close;
    el.classList.toggle("plain", !close);
    zone.textContent = close ? hit.zone : "";
    zone.style.color = target.side === 2 ? "#b8e4ff" : "#ff9586";
    el.append(zone, "−" + hit.damage);
    box.append(pointer, el);
    this.hits.push({ el, pointer, point, hit });
    this.refresh = 0;
  }
  private damageLabels() {
    if (!this.hits.length) return;
    const b = this.board;
    const visible: { x: number; y: number }[] = [];
    this.hits = this.hits.filter(({ el, pointer, point, hit }, index) => {
      const age = this.state.time - hit.time,
        p = hit.target;
      if (
        age > 0.78 ||
        index < this.hits.length - 7 ||
        this.hits.some((other, i) => i > index && other.hit.target === p)
      ) {
        el.remove();
        pointer.remove();
        return false;
      }
      const at = point(),
        spot = b.screen(at, at.y);
      const h = (p.unit ? 2.5 : p.kind === "keep" ? 3.62 : 2.41) + deck(p.x, p.z);
      const label = b.screen(p, h);
      const x = clamp(label.x + (p.side === 2 ? 1 : -1) * (pointer.hidden ? 9 : 37), 68, this.width - 68);
      let y = Math.max(80, Math.min(label.y - 6, spot.y - 31) - 22 * age);
      while (visible.some((row) => Math.abs(row.x - x) < (pointer.hidden ? 34 : 143) && Math.abs(row.y - y) < 21)) y -= 22;
      visible.push({ x, y });
      const opacity = String(clamp((0.78 - age) * 5, 0, 1));
      el.style.cssText = "left:" + x + "px;top:" + y + "px;opacity:" + opacity;
      const dx = x - spot.x,
        dy = y + 1 - spot.y;
      pointer.style.cssText =
        "left:" +
        spot.x +
        "px;top:" +
        spot.y +
        "px;width:" +
        Math.hypot(dx, dy) +
        "px;transform:rotate(" +
        Math.atan2(dy, dx) +
        "rad);opacity:" +
        opacity;
      return true;
    });
  }
  private labels() {
    const s = this.state;
    for (const [p, bar] of this.bars)
      if (!s.pieces.includes(p)) {
        bar.remove();
        this.bars.delete(p);
      }
    for (const p of s.pieces) {
      const show =
        p.side && (p.hp < p.max || this.hover === p || p.queue.length || (!p.unit && this.chosen.includes(p)));
      let bar = this.bars.get(p);
      if (!show) {
        if (bar) bar.hidden = true;
        continue;
      }
      if (!bar) {
        bar = document.createElement("span");
        bar.innerHTML = "<b></b>";
        if (!p.unit) bar.className = "big";
        this.el("bars").append(bar);
        this.bars.set(p, bar);
      }
      const h = p.unit ? 2.2 + deck(p.x, p.z) : p.kind === "keep" ? 4.66 : p.kind === "tower" ? 3.71 : 3.16;
      const { x, y } = this.board.screen(p, h);
      bar.hidden = false;
      bar.style.left = x + "px";
      bar.style.top = y + "px";
      bar.style.width = (p.unit ? 30 : 76) * this.board.zoom ** 0.7 + "px";
      const meter = bar.firstChild as HTMLElement;
      meter.style.width = 100 * (p.progress < 1 ? p.progress : p.hp / p.max) + "%";
      meter.style.background = p.side === 2 ? "#99d4ff" : p.progress < 1 ? "#ffcb42" : "#ed3045";
    }
  }
  override update(dt: number) {
    this.clockTime += dt;
    if (this.menu) {
      if (this.state.winner || this.title) this.board.update(dt, this.state, []);
      return;
    }
    const s = this.state,
      b = this.board;
    if (this.heraldTime > 0 && (this.heraldTime -= dt) <= 0 && this.commandLayer) this.el("herald").hidden = true;
    if (this.title) {
      b.update(dt, s, []);
      return;
    }
    if (b.intro > 0) b.intro = Math.max(0, b.intro - dt / 2.4);
    this.questTime -= dt;
    const axis = (a: string, c: string) => Number(this.keys.has(a)) - Number(this.keys.has(c));
    if (this.keys.size)
      this.center(b.goal.x + axis("right", "left") * dt * 15, b.goal.z + axis("down", "up") * dt * 15);
    if (this.started) {
      const wave = s.wave;
      s.step(dt);
      if (this.commandLayer && s.wave !== wave) {
        this.announce("Raid " + s.wave, s.wave % 2 ? "THE ASHEN HOST TAKES THE SOUTH BRIDGE" : "THE ASHEN HOST TAKES THE NORTH BRIDGE", 2.3, true);
        this.app.audio.play("raid");
        this.app.audio.play("thunder");
        b.thunder();
      }
    }
    this.chosen = this.chosen.filter((p) => p.hp > 0);
    if (!this.chosen.length && s.blue.hp > 0) this.chosen = [s.blue];
    if (this.hover && this.hover.hp <= 0) this.hover = undefined;
    const at = b.ground(this.pointer.x, this.pointer.y);
    b.preview(at, this.plan, !!this.plan && s.clearSite(this.plan, at));
    if (this.commandLayer) {
      const clash = this.el("clash");
      clash.hidden = !!s.winner || (this.started && !s.pieces.some((p) => p.swing));
      this.text("clash", this.started ? "Focus fight" : "Bridge clash");
      if (clash.hidden !== this.clashHidden) {
        this.clashHidden = clash.hidden;
        this.measure();
      }
    }
    if (s.effects.some((e) => e.flight)) this.app.audio.play(s.effects.some((e) => (e.flight?.altitude ?? 9) < 2) ? "spell" : "bow");
    if (s.effects.some((e) => e.hit && !e.hit.target.unit && e.hit.target.hp <= 0)) this.app.audio.play("collapse");
    if (s.effects.some((e) => e.hit)) {
      this.app.audio.play("impact");
      if (s.effects.some((e) => e.hit?.zone === "Shield" || e.hit?.zone === "Helm")) this.app.audio.play("clang");
    }
    b.update(dt, s, this.chosen, this.hover);
    if (this.commandLayer) {
      this.damageLabels();
      if ((this.messageTime -= dt) <= 0 && !this.plan) this.el("toast").hidden = true;
      if ((this.refresh -= dt) <= 0) {
        this.sync();
        this.refresh = 0.114;
      }
      this.labels();
      if (s.winner) this.conclude(dt);
    }
  }
  /** Let the last keep burn before the tally. */
  private conclude(dt: number) {
    const s = this.state,
      won = s.winner === 1;
    if (!this.ending) {
      this.ending = 4.2;
      this.hits = [];
      this.el("hits").replaceChildren();
      this.el("quest").hidden = true;
      const at = won ? s.red : s.blue;
      this.board.aim(at.x, at.z + 0.8, 1.45);
      this.announce(won ? "Victory" : "Defeat", won ? "THE ASHEN KEEP HAS FALLEN" : "HIGHKEEP HAS FALLEN", 3.9, !won);
      this.app.audio.play(won ? "victory" : "defeat");
      this.app.audio.setMood(won ? "vigil" : null);
    }
    if ((this.ending -= dt) <= 0) this.dialog();
  }
}
export default function main(app: App) {
  if (typeof location !== "undefined" && new URLSearchParams(location.search).has("isles")) return pearls(app);
  const bindings: Record<string, string[]> = {
    left: ["KeyA", "ArrowLeft"],
    right: ["KeyD", "ArrowRight"],
    up: ["KeyW", "ArrowUp"],
    down: ["KeyS", "ArrowDown"],
    clash: ["KeyB"],
    help: ["KeyH"],
    pause: ["Escape", "Space"],
    begin: ["Enter"],
  };
  actions.forEach((action, i) => (bindings[action] = [i === 0 ? "KeyQ" : "Digit" + keys[i]]));
  app.input.map(bindings);
  const { audio } = app,
    minor = [0, 2, 3, 5, 7, 8, 11];
  audio.defineSfx("select", { wave: "sine", freq: 520, freqEnd: 730, duration: 0.09, volume: 0.1 });
  audio.defineSfx("clang", { wave: "triangle", freq: 1580, freqEnd: 730, duration: 0.185, volume: 0.085 });
  audio.defineSfx("impact", { wave: "triangle", freq: 128, freqEnd: 48, duration: 0.114, volume: 0.13 });
  audio.defineSfx("march", { wave: "noise", freq: 260, duration: 0.05, release: 0.05, volume: 0.09, lowpass: 420, repeat: 3, repeatGap: 0.1 });
  audio.defineSfx("attack", { wave: "sawtooth", freq: 196, freqEnd: 294, duration: 0.22, attack: 0.04, release: 0.2, volume: 0.09, lowpass: 900 });
  audio.defineSfx("horn", { wave: "sawtooth", freq: 146.8, freqEnd: 220, duration: 0.85, attack: 0.14, release: 0.6, volume: 0.12, lowpass: 760, vibrato: 2, vibratoRate: 5 });
  audio.defineSfx("raid", { wave: "sawtooth", freq: 98, freqEnd: 92, duration: 1.3, attack: 0.2, release: 0.8, volume: 0.17, lowpass: 520, vibrato: 2, vibratoRate: 4 });
  audio.defineSfx("thunder", { wave: "noise", freq: 80, duration: 1.5, attack: 0.05, release: 1.8, volume: 0.24, lowpass: 170 });
  audio.defineSfx("spell", { wave: "sine", freq: 940, freqEnd: 240, duration: 0.24, release: 0.12, volume: 0.07 });
  audio.defineSfx("bow", { wave: "triangle", freq: 420, freqEnd: 130, duration: 0.09, volume: 0.09 });
  audio.defineSfx("build", { wave: "noise", freq: 900, duration: 0.035, release: 0.04, volume: 0.12, lowpass: 1500, repeat: 3, repeatGap: 0.13 });
  audio.defineSfx("done", { wave: "triangle", freq: 587, freqEnd: 880, duration: 0.2, release: 0.3, volume: 0.09 });
  audio.defineSfx("collapse", { wave: "noise", freq: 120, duration: 0.9, release: 1.1, volume: 0.32, lowpass: 380 });
  audio.defineSfx("victory", { wave: "sine", freq: 391, freqEnd: 990, duration: 0.81, volume: 0.25 });
  audio.defineSfx("defeat", { wave: "sine", freq: 242, freqEnd: 86, duration: 0.94, volume: 0.2 });
  for (const name of ["impact", "clang", "spell", "bow"]) audio.setSound(name, { max: 3 });
  audio.setSound("raid", { priority: 5 });
  audio.defineMood("vigil", { tempo: 54, root: 110, scale: minor, wave: "sine", density: 0.2, pad: true, bass: true, volume: 0.24, lowpass: 1200, seed: 21, progression: [0, 5, 3, 4] });
  audio.defineMood("watch", { tempo: 74, root: 110, scale: minor, wave: "triangle", density: 0.24, pad: true, bass: true, drums: true, drive: 0.12, volume: 0.2, lowpass: 1300, seed: 34, progression: [0, 0, 5, 4] });
  // Fill the whole window. Portrait phones get a taller field instead of a letterbox.
  Object.assign(app.config.viewport, {
    scale: "expand",
    landscape: { width: 1280, height: 720, maxWidth: 1680, maxHeight: 960 },
    portrait: { width: 720, height: 1280, maxHeight: 1660 },
  });
  if (typeof window !== "undefined") app.layout();
  app.scenes.change(new Thornwood());
}

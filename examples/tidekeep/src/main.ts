import { Scene3D, type Vec3 } from "@blackiron-studio/engine/three";
import type { App } from "@blackiron-studio/engine/app";
import pearls from "./pearls.ts";
import { Realm, Piece, type Impact, type Point, type Plan, type Recruit, names, cost, clamp } from "./realm.ts";
import { March } from "./march.ts";
import { actions, damagePortrait, keys, icon, panel, style } from "./command.ts";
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
  private oldIcon = "";
  private pointer = { x: 640, y: 360 };
  private refresh = 0;
  private messageTime = 0;
  private keys = new Set<string>();
  private hits: { el: HTMLElement; pointer: HTMLElement; point: () => Vec3; hit: Impact }[] = [];
  private bars = new Map<Piece, HTMLElement>();
  private drag?: { x: number; y: number; pan: boolean; cx: number; cz: number; id: number };
  constructor() {
    super(1280, 720);
    this.name = "thornwood";
  }
  private army() {
    return this.state.pieces.filter((p) => p.soldier && p.side === 1);
  }
  override ready() {
    this.board = this.resources.own(new March(this));
    this.board.update(0, this.state, this.chosen);
    if (this.app.canvas && typeof document !== "undefined") this.mount(this.app.canvas);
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
  private center(x: number, z: number) {
    this.board.x = x;
    this.board.z = z;
    this.board.view();
    this.refresh = 0;
  }
  private zoom(scale: number) {
    this.board.zoom = clamp(this.board.zoom * scale, 0.87, 2.3);
    this.board.view();
    this.refresh = 0;
  }
  private hit(x: number, y: number) {
    let best = 1,
      pick: Piece | undefined;
    for (const p of this.state.pieces) {
      const h = p.unit ? 0.765 : p.kind === "keep" ? 1.65 : 1.04;
      const a = this.board.screen(p, h + (p.unit ? deck(p.x, p.z) : 0));
      const d =
        Math.hypot((x - a.x) / (p.unit ? 0.566 : p.r + 0.22), (y - a.y) / (p.unit ? 0.813 : h + 0.67)) /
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
    const fit = () => {
      const r = canvas.getBoundingClientRect();
      ui.style.cssText =
        "left:" +
        r.left +
        "px;top:" +
        r.top +
        "px;width:1280px;height:720px;transform-origin:top left;transform:scale(" +
        r.width / 1280 +
        "," +
        r.height / 720 +
        ")";
      ui.classList.toggle("compact", r.width < 930);
      ui.classList.toggle("vertical", innerHeight - r.height > r.width * 0.507);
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
      this.pointer = { x: ((e.clientX - r.left) * 1280) / r.width, y: ((e.clientY - r.top) * 720) / r.height };
      const { x, y } = this.pointer;
      this.hover = this.hit(x, y);
      field.style.cursor = this.plan ? "crosshair" : this.hover ? "pointer" : "default";
      return this.pointer;
    };
    field.onpointerdown = (e) => {
      if (!e.isPrimary || this.menu) return;
      const pos = cursor(e);
      if (e.isTrusted) field.setPointerCapture(e.pointerId);
      this.drag = { ...pos, pan: e.button === 1 || e.altKey, cx: this.board.x, cz: this.board.z, id: e.pointerId };
    };
    field.onpointermove = (e) => {
      const { x, y } = cursor(e),
        d = this.drag;
      if (!d || d.id !== e.pointerId) return;
      if (d.pan) {
        this.center(d.cx + (d.x - x) / this.board.scale, d.cz + (d.y - y) / (0.72 * this.board.scale));
        return;
      }
      if (!this.plan && Math.hypot(x - d.x, y - d.y) > 8) {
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
    field.onpointercancel = () => {
      this.drag = undefined;
      box.hidden = true;
    };
    field.onpointerleave = () => {
      this.hover = undefined;
    };
    field.onpointerup = (e) => {
      const d = this.drag;
      if (!d || d.id !== e.pointerId) return;
      const { x, y } = cursor(e);
      this.drag = undefined;
      box.hidden = true;
      if (d.pan || this.menu) return;
      const dest = this.board.ground(x, y),
        p = this.hover;
      const active = this.chosen.some((q) => q.unit && q.side === 1);
      if (this.plan) {
        const err = e.button === 2 ? "" : this.state.build(this.plan, dest);
        if (err) this.say(err);
        else {
          this.plan = undefined;
          this.say(e.button === 2 ? "" : "Settler assigned to construction");
          if (e.button !== 2) this.started = true;
        }
      } else if (Math.hypot(d.x - x, d.y - y) > 8) {
        const group = this.state.pieces.filter((o) => {
          const a = this.board.screen(o, 0.72 + deck(o.x, o.z));
          return o.unit && o.side === 1 && (a.x - x) * (a.x - d.x) <= 0 && (a.y - y) * (a.y - d.y) <= 0;
        });
        if (group.length) this.chosen = group;
      } else if (e.button !== 2 && p?.side === 1 && !(p.progress < 1 && this.chosen.some((q) => q.kind === "worker"))) {
        this.chosen = e.shiftKey && p.unit ? [...new Set([...this.chosen.filter((q) => q.unit), p])] : [p];
        this.say("");
      } else if (active && (!p || p.side !== 0 || this.chosen.some((q) => q.kind === "worker"))) {
        this.state.order(this.chosen, p ?? dest);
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
    for (const id of ["pause", "help", "resume", "restart", "minus", "plus", "mute", "clash"])
      this.el(id).onclick = () => this.action(id);
    this.board.onImpact = (hit, point) => this.markDamage(hit, point);
    this.sync();
    this.say("Lead the Sable Order  ·  Click to move or drag to select", 6);
    if (new URLSearchParams(location.search).has("clash") || document.documentElement.hasAttribute("data-clash"))
      this.action("clash");
  }
  private dialog(help = false) {
    this.plan = undefined;
    this.board.preview({ x: 0, z: 0 });
    this.say("");
    this.menu = true;
    this.keys.clear();
    this.drag = undefined;
    this.el("marquee").hidden = true;
    const winner = this.state.winner;
    this.el("shade").hidden = false;
    for (const el of this.commandLayer!.children) if (el.id !== "shade") (el as HTMLElement).inert = true;
    this.text("heading", winner === 1 ? "Victory" : winner === 2 ? "Defeat" : help ? "Field guide" : "Battle paused");
    this.text(
      "guide",
      winner
        ? (winner === 1
            ? "The Ashen Keep has fallen. Thornwood is yours."
            : "Your keep has fallen. Hold the bridges and grow your army.") +
            "\n" +
            Math.round(this.state.time) +
            " seconds   ·   " +
            this.state.wave +
            " raids"
        : "You fly the crimson banners. Take the Ashen Keep in the east. Press B for a bridge clash, or give your own first order.\n\nClick a unit or drag to select. Click ground to move, or a pale blue target to attack. Q selects the army. Pan with WASD, arrows or the minimap. Scroll to zoom.\n\nSettlers gather automatically. Send them to the mine or timber camp to change jobs. Train with 1–3. Pick a building with 4–6, then click open ground west of the river. Esc cancels placement.",
    );
    this.el("resume").hidden = !!winner;
    this.text("resume", help ? "Got it" : "Resume");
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
        this.chosen = this.army();
        this.hover = this.plan = undefined;
        this.board.zoom = 1;
        this.center(-6.93, 0.969);
        this.say("Give an order to begin");
      } else if (s.winner || !["pause", "resume", "help"].includes(id)) return;
      this.menu = false;
      this.el("shade").hidden = true;
      for (const el of this.commandLayer.children) (el as HTMLElement).inert = false;
      this.refresh = 0;
      return;
    }
    if (id === "clash") {
      if (!this.started) {
        s.bridgeClash();
        this.chosen = this.army();
        this.plan = undefined;
        this.started = true;
        this.board.zoom = 2.19;
        this.center(0, 3.98);
        this.say("");
      } else {
        const fight = s.pieces.find((p) => p.swing);
        if (fight) {
          this.board.zoom = 2.15;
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
      this.say(err || "Training " + names[k] + "  ·  " + cost[k][2] + "s");
    }
    this.app.audio.play("select");
    this.refresh = 0;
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
    this.text("food", s.used + " / " + s.cap);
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
                ? Math.round(hp) + " / " + max + " HP   ·   " + this.chosen.length + " units"
                : Math.ceil(p.hp) +
                  " / " +
                  p.max +
                  " HP" +
                  (p.lastHit ? "  ·  " + p.lastHit.zone + " −" + p.lastHit.damage : ""),
    );
    for (const el of this.commandLayer.querySelectorAll<HTMLElement>("[data-action]")) {
      const k = el.dataset.action as Plan | Recruit | "army";
      el.classList.toggle("chosen", k === this.plan);
      el.style.opacity = k !== "army" && (cost[k][0] > s.gold || cost[k][1] > s.wood) ? ".62" : "1";
    }
    this.el("pins").innerHTML = s.pieces
      .map(
        (q) =>
          '<circle cx="' +
          q.x +
          '" cy="' +
          q.z +
          '" r="' +
          (q.unit ? 0.41 : q.kind === "keep" ? 1.41 : 0.78) +
          '" fill="' +
          ["#eabe66", "#fb2439", "#c4e7ff"][q.side] +
          '" stroke="#101c23" stroke-width=".175"/>',
      )
      .join("");
    const view = this.el("view"),
      a = b.ground(0, 66);
    view.setAttribute("x", String(a.x));
    view.setAttribute("y", String(a.z));
    view.setAttribute("width", String(1280 / b.scale));
    view.setAttribute("height", String(515 / (b.scale * 0.72)));
  }
  private markDamage(hit: Impact, point: () => Vec3) {
    const target = hit.target;
    const pos = this.board.screen(target, 0);
    if (pos.x < 0 || pos.x > 1280 || pos.y < 0 || pos.y > 900) return;
    const box = this.el("hits");
    const el = document.createElement("span"),
      zone = document.createElement("i");
    const pointer = document.createElement("div");
    pointer.className = "pointer";
    zone.textContent = hit.zone;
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
    const inset = this.commandLayer!.classList.contains("vertical") ? 0 : 55;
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
      const h = (p.unit ? 2.16 : p.kind === "keep" ? 3.62 : 2.41) + deck(p.x, p.z);
      const label = b.screen(p, h);
      const x = clamp(label.x + (p.side === 2 ? 1 : -1) * 37, 68, 1212);
      let y = Math.max(22, Math.min(label.y - 6, spot.y - 31) - inset - 16 * age);
      while (visible.some((row) => Math.abs(row.x - x) < 143 && Math.abs(row.y - y) < 21)) y -= 22;
      visible.push({ x, y });
      const opacity = String(clamp((0.78 - age) * 5, 0, 1));
      el.style.cssText = "left:" + x + "px;top:" + y + "px;opacity:" + opacity;
      const dx = x - spot.x,
        dy = y + 1 - spot.y + inset;
      pointer.style.cssText =
        "left:" +
        spot.x +
        "px;top:" +
        (spot.y - inset) +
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
      const show = p.side && (this.chosen.includes(p) || p.hp < p.max || this.hover === p || p.queue.length);
      let bar = this.bars.get(p);
      if (!show) {
        if (bar) bar.hidden = true;
        continue;
      }
      if (!bar) {
        bar = document.createElement("span");
        bar.innerHTML = "<b></b>";
        this.el("bars").append(bar);
        this.bars.set(p, bar);
      }
      const h = p.unit ? 1.89 + deck(p.x, p.z) : p.kind === "keep" ? 4.66 : p.kind === "tower" ? 3.71 : 3.16;
      const { x, y } = this.board.screen(p, h);
      bar.hidden = false;
      bar.style.left = x + "px";
      bar.style.top = y + "px";
      bar.style.width = (p.unit ? 37 : 80) * this.board.zoom + "px";
      const meter = bar.firstChild as HTMLElement;
      meter.style.width = 100 * (p.progress < 1 ? p.progress : p.hp / p.max) + "%";
      meter.style.background = p.side === 2 ? "#99d4ff" : p.progress < 1 ? "#ffcb42" : "#ed3045";
    }
  }
  override update(dt: number) {
    if (this.menu) {
      if (this.state.winner) this.board.aftermath.update(dt);
      return;
    }
    const s = this.state,
      b = this.board;
    const axis = (a: string, c: string) => Number(this.keys.has(a)) - Number(this.keys.has(c));
    if (this.keys.size) this.center(b.x + axis("right", "left") * dt * 12, b.z + axis("down", "up") * dt * 12);
    if (this.started) {
      const wave = s.wave;
      s.step(dt);
      if (this.commandLayer && s.wave !== wave) this.say("Ashen raid approaching  ·  Defend the keep", 3);
    }
    this.chosen = this.chosen.filter((p) => p.hp > 0);
    if (!this.chosen.length && s.blue.hp > 0) this.chosen = [s.blue];
    if (this.hover && this.hover.hp <= 0) this.hover = undefined;
    const at = b.ground(this.pointer.x, this.pointer.y);
    b.preview(at, this.plan, !!this.plan && s.clearSite(this.plan, at));
    if (this.commandLayer) {
      const clash = this.el("clash");
      clash.hidden = this.started && !s.pieces.some((p) => p.swing);
      this.text("clash", this.started ? "Focus fight" : "Bridge clash");
    }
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
      if (s.winner) {
        this.app.audio.play(s.winner === 1 ? "victory" : "defeat");
        this.dialog();
      }
    }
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
  };
  actions.forEach((action, i) => (bindings[action] = [i === 0 ? "KeyQ" : "Digit" + keys[i]]));
  app.input.map(bindings);
  app.audio.defineSfx("select", { wave: "sine", freq: 520, freqEnd: 730, duration: 0.105, volume: 0.14 });
  app.audio.defineSfx("clang", { wave: "triangle", freq: 1580, freqEnd: 730, duration: 0.185, volume: 0.085 });
  app.audio.defineSfx("impact", { wave: "triangle", freq: 128, freqEnd: 48, duration: 0.114, volume: 0.13 });
  app.audio.defineSfx("victory", { wave: "sine", freq: 391, freqEnd: 990, duration: 0.81, volume: 0.25 });
  app.audio.defineSfx("defeat", { wave: "sine", freq: 242, freqEnd: 86, duration: 0.94, volume: 0.2 });
  app.scenes.change(new Thornwood());
}

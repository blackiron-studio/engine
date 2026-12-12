import { Scene3D, Vec3 } from "@blackiron-studio/engine/three";
import type { App } from "@blackiron-studio/engine/app";
import { Board, line } from "./isles.ts";
import {
  islands,
  Match,
  perk,
  cost,
  capacity,
  recruits,
  linked,
  sent,
  holdTime,
  reservePrice,
  sailingTime,
  type Difficulty,
} from "./match.ts";
import { panel, css, icon } from "./panel.ts";

const shares = [25, 50, 75, 100];
const clock = (s: number) => Math.floor(s / 60) + ":" + String(Math.floor(s % 60)).padStart(2, "0");
export class Tidekeep extends Scene3D {
  state = new Match();
  board!: Board;
  selected = 0;
  share = 50;
  speed = 1;
  hover = -1;
  private modal = "";
  private shipSide: 1 | 2 = 1;
  private previous: "live" | "ready" = "ready";
  private difficulty: Difficulty = "Normal";
  private panel?: HTMLDivElement;
  private labels: HTMLButtonElement[] = [];
  private positions: { x: number; y: number }[] = [];
  private badges = new Map<number, HTMLElement>();
  private note = "";
  private noteTime = 0;
  private wasOver = false;
  private uiTime = 0;
  constructor() {
    super(1280, 720);
    this.name = "tidekeep";
  }
  override ready() {
    this.board = this.resources.own(new Board(this));
    this.board.update(0, this.state, 0, -1);
    if (this.app.canvas && typeof document !== "undefined") this.mount(this.app.canvas);
  }
  private el(id: string) {
    return this.panel!.querySelector<HTMLElement>("#" + id)!;
  }
  private text(id: string, content: string) {
    const e = this.el(id);
    if (e.textContent !== content) e.textContent = content;
  }
  private press(name: string) {
    this.app.audio.play(name);
  }
  private message(s: string) {
    this.note = s;
    this.noteTime = 2.3;
    this.sync();
  }
  private mount(canvas: HTMLCanvasElement) {
    const el = (this.panel = document.createElement("div")),
      style = document.createElement("style");
    el.id = "tide";
    el.innerHTML = panel;
    style.textContent = css;
    document.head.append(style);
    document.body.append(el);
    const fit = () => {
      const r = canvas.getBoundingClientRect();
      el.style.cssText =
        "left:" +
        r.left +
        "px;top:" +
        r.top +
        "px;width:1280px;height:720px;transform-origin:top left;transform:scale(" +
        r.width / 1280 +
        "," +
        r.height / 720 +
        ")";
      el.classList.toggle("compact", r.width < 920);
      el.classList.toggle("portrait", innerHeight > innerWidth);
      el.style.setProperty("--room", Math.round(((innerHeight - r.height) * 360) / r.height) + "px");
    };
    const observer = new ResizeObserver(fit);
    observer.observe(canvas);
    window.addEventListener("resize", fit);
    fit();
    const hide = () => {
      if (document.hidden && this.state.phase === "live") this.dialog("pause");
    };
    document.addEventListener("visibilitychange", hide);
    this.resources.defer(() => {
      observer.disconnect();
      window.removeEventListener("resize", fit);
      document.removeEventListener("visibilitychange", hide);
      style.remove();
      el.remove();
    });
    el.onpointerdown = () => this.app.audio.unlock();
    el.addEventListener("focusin", (e) => {
      const target = e.target as HTMLElement;
      if (target.dataset.port) this.hover = Number(target.dataset.port);
    });
    el.addEventListener("focusout", () => (this.hover = -1));
    el.oncontextmenu = (e) => e.preventDefault();
    const yard = this.el("shipyard");
    let orbit: { id: number; x: number } | undefined;
    yard.onpointerdown = (e) => {
      if (!e.isPrimary || (e.target as Element).closest("button")) return;
      orbit = { id: e.pointerId, x: e.clientX };
      if (e.isTrusted) yard.setPointerCapture(e.pointerId);
    };
    yard.onpointermove = (e) => {
      if (orbit?.id !== e.pointerId) return;
      this.board.turnShip(0, ((e.clientX - orbit.x) * 7) / yard.getBoundingClientRect().width);
      orbit.x = e.clientX;
    };
    yard.onlostpointercapture =
      yard.onpointerup =
      yard.onpointercancel =
        () => {
          orbit = undefined;
        };
    this.el("portside").onclick = () => this.board.turnShip(0, -Math.PI / 6);
    this.el("starboard").onclick = () => this.board.turnShip(0, Math.PI / 6);
    this.el("switch").onclick = () => this.displayShip(this.shipSide === 1 ? 2 : 1);
    this.el("back").onclick = () => this.action("fleet");
    const water = this.el("water");
    this.positions = islands.map(({ x, z }) => this.camera3D.project(new Vec3(x, 0, z), 1280, 720));
    this.labels = islands.map(({ r }, i) => {
      const { x, y } = this.positions[i],
        b = document.createElement("button");
      b.className = "isle";
      b.dataset.port = String(i);
      b.style.cssText = "left:" + x + "px;top:" + (y - 28) + "px;width:" + r * 91 + "px;height:" + (r * 64 + 74) + "px";
      b.innerHTML = '<span class="seal">' + icon("ship") + "<b></b><sup></sup></span>";
      b.onpointerenter = (e) => {
        if (e.pointerType !== "touch") this.hover = i;
      };
      b.onpointerleave = () => {
        this.hover = -1;
      };
      b.onclick = (e) => {
        if (e.detail === 0) this.command(i, e.shiftKey);
      };
      water.append(b);
      return b;
    });
    const at = (e: PointerEvent) =>
      Number(document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>("[data-port]")?.dataset.port ?? -1);
    let drag: { id: number; start: number } | undefined;
    water.onpointerdown = (e) => {
      if (!e.isPrimary || e.button === 1) return;
      const i = at(e);
      drag = { id: e.pointerId, start: i };
      if (e.isTrusted) water.setPointerCapture(e.pointerId);
    };
    water.onpointermove = (e) => {
      if (drag && drag.id === e.pointerId) {
        const i = at(e);
        if (i !== drag.start && this.state.ports[drag.start]?.owner === 1) this.selected = drag.start;
        this.hover = i;
      }
    };
    water.onpointerup = (e) => {
      if (drag?.id !== e.pointerId) return;
      const i = at(e),
        a = drag.start;
      drag = undefined;
      if (i !== a && this.state.ports[a]?.owner === 1) this.selected = a;
      if (i >= 0) this.command(i, e.shiftKey || e.button === 2 || i !== a);
      else {
        this.selected = -1;
        this.hover = -1;
        this.sync();
      }
      if (e.pointerType === "touch") this.hover = -1;
    };
    water.onpointercancel = () => {
      drag = undefined;
      this.hover = -1;
    };
    for (const b of el.querySelectorAll<HTMLButtonElement>("[data-share]"))
      b.onclick = () => {
        this.share = Number(b.dataset.share);
        this.press("tick");
        this.sync();
      };
    for (const b of el.querySelectorAll<HTMLButtonElement>("[data-mode]"))
      b.onclick = () => {
        this.difficulty = b.dataset.mode as Difficulty;
        this.markDifficulty();
      };
    for (const id of ["fleet", "expand", "reserve", "help", "speed", "pause", "sound", "resume", "restart"])
      this.el(id).onclick = () => this.action(id);
    this.el("gems").innerHTML = "<i></i>".repeat(7);
    this.sync();
  }
  private markDifficulty() {
    for (const b of this.panel!.querySelectorAll<HTMLButtonElement>("[data-mode]"))
      b.setAttribute("aria-pressed", String(this.difficulty === b.dataset.mode));
  }
  command(i: number, assist = false) {
    const s = this.state,
      p = s.ports[i],
      src = this.selected;
    if (this.modal || !p) return;
    this.noteTime = 0;
    if (p.owner === 1 && (!assist || i === src || src < 0)) {
      this.selected = i;
      this.press("tick");
    } else if (src < 0 || s.ports[src].owner !== 1) this.message("Select one of your blue ports first.");
    else if (!linked(src, i)) this.message("Choose a port connected by a dotted route.");
    else if (!s.launch(1, src, i, this.share)) this.message("Wait for more crew. One stays in port.");
    else this.message("Fleet underway to " + islands[i].name);
    this.sync();
  }
  private dialog(kind: string) {
    if (this.modal) return;
    const s = this.state;
    this.previous = s.phase === "ready" ? "ready" : "live";
    if (s.phase !== "over") s.phase = "paused";
    this.world3D.paused = true;
    this.modal = kind;
    if (!this.panel) return;
    this.difficulty = s.difficulty;
    this.markDifficulty();
    const over = s.phase === "over",
      help = kind === "help";
    this.el("veil").hidden = false;
    this.text("kicker", help ? "CAPTAIN’S GUIDE" : s.difficulty.toUpperCase() + " WATERS   ·   " + clock(s.time));
    this.text("heading", help ? "How to play" : over ? (s.winner === 1 ? "Victory" : "Defeat") : "Paused");
    this.text(
      "details",
      help
        ? "You command blue. Hold any four ports for 30 seconds. Losing your fourth resets the clock.\n\nSelect a blue port and tap a linked island. Send more crew than its number to claim it. Ties leave the port at zero. Drag between friendly ports to reinforce.\n\nPorts grow crew and earn pearls. Upgrade for faster growth or summon ten crew. Windmills grow faster, lighthouses cut travel time and the Crown earns double pearls."
        : over
          ? s.reason + "\nAzure " + s.count(1) + "   ·   Ember " + s.count(2) + "   ·   " + clock(s.time)
          : "Hold four ports for 30 seconds.\nSelect a blue port, then a linked island. Drag between blue ports to reinforce.",
    );
    this.el("levels").hidden = help;
    this.el("restart").hidden = help || over;
    this.text("resume", over ? "Play again" : help ? "Got it" : this.previous === "ready" ? "Back to map" : "Resume");
    for (const child of this.panel.children) if (child.id !== "veil") (child as HTMLElement).inert = true;
  }
  private close(reset = false) {
    if (reset) {
      this.state = new Match(this.difficulty);
      this.wasOver = false;
      this.speed = 1;
      this.selected = 0;
      this.share = 50;
      this.noteTime = 0;
      this.panel?.querySelectorAll(".pop").forEach((e) => e.remove());
      for (const b of this.badges.values()) b.remove();
      this.badges.clear();
    } else this.state.phase = this.previous;
    this.modal = "";
    this.hover = -1;
    this.world3D.paused = false;
    if (this.panel) {
      this.el("veil").hidden = true;
      for (const child of this.panel.children) (child as HTMLElement).inert = false;
    }
    this.board.update(0, this.state, this.selected, -1);
    this.sync();
  }
  private displayShip(side: 1 | 2) {
    this.shipSide = side;
    this.board.inspect(side);
    this.text("shipname", side === 1 ? "Azure Swift" : "Ember Dawn");
    this.text("switch", side === 1 ? "View Ember" : "View Azure");
  }
  private action(id: string) {
    const s = this.state;
    if (this.modal === "fleet") {
      if (id === "fleet" || id === "pause" || id === "resume") {
        this.board.inspect(0);
        this.panel!.classList.remove("inspecting");
        this.el("shipyard").hidden = true;
        this.close();
      }
      return;
    }
    if (!this.modal && id === "fleet" && this.panel) {
      this.previous = s.phase === "ready" ? "ready" : "live";
      s.phase = "paused";
      this.modal = "fleet";
      this.panel.classList.add("inspecting");
      this.el("shipyard").hidden = false;
      this.displayShip(1);
      return;
    }
    if (this.modal) {
      if (id === "restart" || (id === "resume" && s.phase === "over")) this.close(true);
      else if (s.phase !== "over" && ["resume", "pause", "help"].includes(id)) this.close();
      return;
    }
    if (id === "pause" || id === "help") {
      this.dialog(id);
      return;
    }
    if (id === "speed") this.speed = this.speed === 1 ? 2 : 1;
    if (id === "sound") {
      const muted = this.app.audio.toggleMuted();
      if (this.panel) this.el("sound").innerHTML = icon(muted ? "mute" : "volume");
    }
    if (id === "expand" || id === "reserve") {
      const p = s.ports[this.selected],
        price = id === "reserve" ? reservePrice : p ? cost(p) : 0;
      if (!p || p.owner !== 1) this.message("Select a blue port.");
      else if (s.phase === "ready") this.message("Set sail first. Pearls accrue once the match begins.");
      else if (id === "expand" && p.level === 3) this.message("This port is fully upgraded.");
      else if (s.pearls[1] < price) this.message("You need " + price + " pearls.");
      else if (!s.buy(1, this.selected, id))
        this.message(
          p.cooldown > 0 ? "Reserves return in " + Math.ceil(p.cooldown) + " seconds." : "Port at capacity.",
        );
    }
    if (id.startsWith("share")) this.share = shares[Number(id.slice(5))];
    this.sync();
  }
  override onAction(name: string, pressed: boolean) {
    if (!pressed) return;
    if (
      name === "confirm" &&
      typeof document !== "undefined" &&
      document.activeElement?.matches("#tide button:focus-visible")
    ) {
      (document.activeElement as HTMLElement).click();
      return;
    }
    if (name === "confirm") {
      if (this.modal) this.action("resume");
      else if (this.state.phase === "ready") this.state.phase = "live";
    } else this.action(name);
  }
  private sync() {
    if (!this.panel) return;
    const s = this.state,
      i = this.selected,
      p = s.ports[i],
      a = s.count(1),
      b = s.count(2);
    this.text("you", String(a));
    this.text("foe", String(b));
    const leader = a >= 4 ? 1 : b >= 4 ? 2 : 0;
    this.text(
      "goal",
      leader
        ? (leader === 1 ? "Azure" : "Ember") + " wins in " + Math.ceil(holdTime - s.hold[leader]) + "s"
        : "Hold 4 ports for 30s",
    );
    const gems = this.el("gems").children;
    for (let j = 0; j < 7; j++) gems[j].className = j < a ? "s1" : j >= 7 - b ? "s2" : "";
    this.text("speed", this.speed + "×");
    this.text("pearls", String(Math.floor(s.pearls[1])));
    this.text("port", p ? islands[i].name : "Select port");
    this.text("level", p ? "LV " + p.level + "   ·   +" + recruits(i, p).toFixed(1) + " CREW/S" : "AZURE FLEET");
    const n = p ? sent(p, this.share) : 0;
    this.text("amount", "SEND  " + n + " CREW");
    for (const button of this.panel.querySelectorAll<HTMLButtonElement>("[data-share]"))
      button.setAttribute("aria-pressed", String(Number(button.dataset.share) === this.share));
    this.text("price", !p ? "Select port" : p.level >= 3 ? "Max level" : cost(p) + " pearls");
    this.text("reserveCost", p && p.cooldown > 0 ? Math.ceil(p.cooldown) + "s" : reservePrice + " pearls");
    this.el("reserve").classList.toggle(
      "disabled",
      !p || s.pearls[1] < reservePrice || p.cooldown > 0 || p.crew >= capacity(p) - 0.99,
    );
    this.el("expand").classList.toggle("disabled", !p || s.pearls[1] < cost(p) || p.level === 3);
    this.labels.forEach((label, j) => {
      const port = s.ports[j],
        crew = String(Math.floor(port.crew));
      label.className = "isle s" + port.owner;
      label.setAttribute("aria-pressed", String(j === i));
      label.setAttribute(
        "aria-label",
        islands[j].name + ", " + ["neutral", "blue", "red"][port.owner] + ", " + crew + " crew",
      );
      label.querySelector("b")!.textContent = crew;
      label.querySelector("sup")!.textContent = "✦".repeat(port.level - 1);
    });
    const q = s.ports[this.hover];
    let hint =
      s.phase === "ready" ? "You are blue. Choose a linked island to set sail." : !p ? "Select a blue port" : "";
    if (q && this.hover === i) hint = perk(i) + "  ·  " + Math.floor(p.crew) + " / " + capacity(p) + " crew";
    if (q && this.hover !== i) {
      const name = islands[this.hover].name + "  ·  ";
      hint =
        name +
        (q.owner === 1
          ? perk(this.hover) + " · Drag to reinforce"
          : !p
            ? "Select a blue port first"
            : !linked(i, this.hover)
              ? "No direct route"
              : n + " vs " + Math.floor(q.crew) + " crew  ·  " + sailingTime(i, this.hover).toFixed(1) + "s crossing");
    }
    this.text("hint", this.noteTime > 0 ? this.note : hint);
    this.text("time", clock(s.time));
    this.el("time").hidden = s.phase === "ready";
  }
  override update(dt: number) {
    const s = this.state;
    if (this.modal === "fleet") this.board.turnShip(dt, 0);
    if (this.modal) return;
    for (let i = 0; i < this.speed; i++) s.step(dt);
    this.noteTime -= dt;
    if (this.selected >= 0 && s.ports[this.selected].owner !== 1)
      this.selected = s.ports.findIndex((p) => p.owner === 1);
    for (const event of s.events) {
      const i = event.at;
      if (event.type === "sail") {
        if (event.side === 1) this.press("sail");
        continue;
      }
      if (event.type === "claim" || event.type === "expand") {
        this.board.celebrate(i);
        this.press(event.side === 1 ? "gain" : "rival");
      } else if (event.side === 1) this.press("tick");
      if (this.panel) {
        const pop = document.createElement("span");
        pop.className = "pop";
        pop.textContent =
          event.type === "claim"
            ? event.side === 1
              ? "Port claimed"
              : "Ember claims"
            : event.type === "contest"
              ? "−" + event.amount + " crew"
              : event.type === "expand"
                ? "Level " + event.amount
                : "+" + event.amount + " crew";
        const pos = this.positions[i];
        pop.style.left = pos.x + "px";
        pop.style.top = pos.y - 55 + "px";
        pop.onanimationend = () => pop.remove();
        this.el("water").append(pop);
      }
    }
    s.events.length = 0;
    this.board.update(dt * this.speed, s, this.selected, this.hover);
    if (this.panel) {
      for (const [id, b] of this.badges)
        if (!s.fleets.some((f) => f.id === id)) {
          b.remove();
          this.badges.delete(id);
        }
      for (const f of s.fleets) {
        let b = this.badges.get(f.id);
        if (!b) {
          b = document.createElement("div");
          b.className = "convoy";
          b.textContent = String(f.size);
          b.style.background = f.side === 1 ? "#104b9e" : "#ac3528";
          this.el("water").append(b);
          this.badges.set(f.id, b);
        }
        const u = f.travel / f.duration,
          l = line(f.from, f.to, u, 0.34 * Math.sin(Math.PI * u));
        b.style.left = 640 + 40 * l.x + "px";
        b.style.top = 360 + 29.897 * l.z - 44 + "px";
      }
    }
    if ((this.uiTime -= dt) <= 0) {
      this.uiTime = 0.083;
      this.sync();
    }
    if (s.phase === "over" && !this.wasOver) {
      this.wasOver = true;
      this.press(s.winner === 1 ? "win" : "rival");
      this.sync();
      this.dialog("over");
    }
  }
}
export default function main(app: App) {
  app.input.map({
    pause: ["Escape", "Space"],
    confirm: ["Enter"],
    speed: ["KeyF"],
    help: ["KeyH"],
    fleet: ["KeyV"],
    sound: ["KeyM"],
    expand: ["KeyU"],
    reserve: ["KeyR"],
    share0: ["Digit1"],
    share1: ["Digit2"],
    share2: ["Digit3"],
    share3: ["Digit4"],
  });
  const notes = {
    tick: [620, 860, 0.08],
    sail: [270, 580, 0.31],
    gain: [480, 970, 0.39],
    rival: [310, 165, 0.36],
    win: [530, 1400, 0.86],
  };
  for (const [id, [freq, freqEnd, duration]] of Object.entries(notes))
    app.audio.defineSfx(id, { wave: "sine", freq, freqEnd, duration, volume: 0.18 });
  app.scenes.change(new Tidekeep());
}

import type { App } from "@blackiron-studio/engine/app";
import { bakeAtlas } from "@blackiron-studio/engine/art";
import { Scene, Node2D } from "@blackiron-studio/engine/scene";
import { CityRun } from "./game.ts";
import { XS, YS, angleDelta, distance, guide, makeCar, world, type Car } from "./city.ts";
import { DrivePad } from "./touch.ts";
import { Beacon, C, Ground, Harbour, HarbourGlow, Mood, mix } from "./presentation.ts";
import { Skyline, neon } from "./skyline.ts";
import { CarNode } from "./vehicles.ts";
import { CityLights, Crowd, Drops, Fx, Helicopter, PersonNode, Rain, Shouts, TyreMarks } from "./life.ts";
import { ACTION, LowlineHUD } from "./hud.ts";
import { SoundStage, defineSounds } from "./sound.ts";

/** Behind the title: the amber coupe leads two patrol cars round the park, for ever. */
class Showreel {
  readonly cars: Car[] = [makeCar(1010, 1220, 0, 0xefb561, "parked", "coupe"), makeCar(880, 1206, 0, 0xffffff, "police"), makeCar(790, 1236, 0, 0xffffff, "police")];
  private readonly at = [1, 1, 1];
  private readonly path = [
    { x: 740, y: 1220 },
    { x: 1700, y: 1220 },
    { x: 1700, y: 740 },
    { x: 740, y: 740 },
  ];
  step(dt: number, traffic: Car[]) {
    this.cars.forEach((c, i) => {
      const m = c.motor;
      let aim = this.path[this.at[i]];
      if (distance(m, aim) < 118) aim = this.path[(this.at[i] = (this.at[i] + 1) % 4)];
      const off = angleDelta(Math.atan2(aim.y - m.y, aim.x - m.x), m.angle),
        slide = Math.abs(off) > 0.75,
        gap = i ? distance(m, this.cars[i - 1].motor) : 0,
        want = slide ? 170 : i ? Math.min(310, 150 + gap) : 250;
      m.step(dt, { throttle: m.speed < want ? 1 : slide && m.speed > 230 ? -0.5 : 0, steer: Math.max(-1, Math.min(1, off * 3)), handbrake: slide && m.speed > 120 }, world);
      for (const o of this.cars) if (o !== c) world.separate(m, 24, o.motor, 24, 0.5);
      // Everyone else gets out of the way, or is put there.
      for (const t of traffic) world.separate(m, 18, t.motor, 20, 0);
    });
  }
}

export class LowlineScene extends Scene {
  readonly run = new CityRun();
  readonly mood = new Mood();
  readonly actors = new Node2D();
  readonly carNodes = new Map<Car, CarNode>();
  readonly playerArt = new PersonNode(C.gold, 1, true, 0);
  readonly marker = new Beacon(this.mood);
  readonly pad = new DrivePad();
  readonly hud = new LowlineHUD(this);
  readonly sky = new Skyline(this.mood);
  readonly ground = new Ground(this.mood);
  readonly fx = new Fx();
  readonly skids = new TyreMarks();
  readonly heli = new Helicopter(this.sky);
  private readonly nodes = () => this.carNodes.values();
  readonly crowd = new Crowd(this.mood, this.fx, this.nodes);
  readonly lights = new CityLights(this.mood, this.sky, this.heli, this.nodes);
  mapOpen = false;
  private reel: Showreel | null = new Showreel();
  private sound: SoundStage | null = null;
  /** Where the camera looks: ahead of a moving car. */
  private readonly aim = { x: 0, y: 0 };
  private lead = { x: 0, y: 0 };
  private ticks = 0;
  private guideIn = 0;
  private heat = 0;
  constructor() {
    super(1280, 720);
    this.name = "lowline";
  }
  override ready() {
    this.ground.signs = () => this.signGlow();
    for (const n of [this.ground, new Harbour(), this.skids, new Drops(this.mood), this.crowd, this.actors, this.fx, this.sky, this.marker, new Shouts(this.crowd), this.heli, this.lights]) this.world.add(n);
    this.lights.add(new HarbourGlow(this.mood));
    this.actors.add(this.playerArt);
    this.camera.bounds = { x: 120, y: 120, w: 2300, h: 1930 };
    this.camera.snap = false;
    this.camera.zoom = 1.12;
    this.track(0);
    this.camera.follow(this.aim, 5);
    this.ui.add(new Rain(this.mood));
    this.ui.add(this.hud);
    this.ui.add(this.pad);
    // On phones and tablets the touch controls and touch wording show from the first frame.
    this.pad.always = this.app.screen.touch;
    this.sound = new SoundStage(this.app);
    this.resources.defer(() => this.sound?.stop());
    this.sync();
    this.resources.defer(
      this.app.platform.onVisibility((v) => {
        if (!v && this.run.phase === "playing") this.pause();
      }),
    );
  }
  pause() {
    this.run.phase = "paused";
    this.timeScale = 0;
    this.app.input.reset();
  }
  resume() {
    this.run.phase = "playing";
    this.timeScale = 1;
    this.app.input.reset();
  }
  /** The smallest tap target, in UI units, that still shows at 44 points on a touch screen; 0 elsewhere. */
  get tapSize(): number {
    const s = this.app.screen;
    return s.touch ? Math.ceil(44 / (s.pointsPerUnit * (this.ui.scaleX || 1)) - 1e-6) : 0;
  }
  /** The smallest HUD text, in UI units, that still shows at 11 points on a touch screen; 0 elsewhere. */
  get textFloor(): number {
    const s = this.app.screen;
    return s.touch ? Math.ceil(11 / (s.pointsPerUnit * (this.ui.scaleX || 1)) - 1e-6) : 0;
  }
  get calm(): boolean {
    return this.app.accessibility.reducedMotion;
  }
  /** From the title's chase to the courier on the kerb. */
  private begin() {
    this.reel = null;
    this.run.start();
    this.lead = { x: 0, y: 0 };
    this.track(0);
    this.camera.x = this.aim.x;
    this.camera.y = this.aim.y;
    this.camera.zoom = 1.45;
    this.camera.resetInterpolation();
    this.hud.cut = 1;
  }
  override onAction(action: string, pressed: boolean) {
    if (!pressed) return;
    const r = this.run;
    if (action === "mute") {
      this.app.audio.toggleMuted();
      return;
    }
    if (action === "calm") {
      this.app.accessibility.reducedMotion = !this.calm;
      return;
    }
    if (action === "map") {
      this.mapOpen = !this.mapOpen;
      return;
    }
    if (action === "confirm") {
      if (r.phase === "title") {
        r.touch = this.pad.active;
        this.begin();
        this.app.audio.play("ll-start");
      } else if (r.phase === "paused") this.resume();
      else if (r.phase === "lost") this.app.scenes.change(new LowlineScene());
      else if (r.phase === "won") {
        r.freeRoam = true;
        r.phase = "playing";
        r.mission = 4;
        this.timeScale = 1;
        r.say(this.pad.active ? "FREE ROAM / The city is yours. Pause for a new dispatch." : "FREE ROAM / The city is yours. R starts a new dispatch.");
      }
    }
    if (action === "pause") {
      if (r.phase === "playing") this.pause();
      else if (r.phase === "paused") this.resume();
    }
    if (action === "restart" && (r.phase === "paused" || r.phase === "lost" || r.phase === "won" || r.freeRoam)) {
      this.app.scenes.change(new LowlineScene());
      return;
    }
    if (action === "interact") r.interact();
    if (action === "horn" && r.phase === "playing") {
      this.app.audio.play("ll-horn");
      this.crowd.startle(r.position.x, r.position.y, 170);
    }
  }
  override onPointerDown(px: number, py: number) {
    // The engine's toUI: a screen point in the UI layer's units (the UI grows on phones).
    const { x, y } = this.toUI(px, py),
      r = this.run,
      hit = this.hud.hitAt(x, y);
    if (r.phase === "title") {
      if (hit === "start" || this.pad.active) this.onAction("confirm", true);
      return;
    }
    if (hit === "main") return this.onAction("confirm", true);
    if (hit === "restart") return this.onAction("restart", true);
    if (r.phase !== "playing" || !this.hud.adaptive) return;
    if (this.mapOpen) this.mapOpen = false;
    else if (hit === "pause") this.pause();
    else if (hit === "map") this.mapOpen = true;
  }
  /** Neon over the doors, for the ground to mirror. */
  private *signGlow(): Generator<[number, number, number, number, number]> {
    for (const s of this.sky.signs) if (!s.blade) yield [s.x, s.y, s.w, s.color, neon(this.mood, s.seed)];
  }
  /** Aim the camera: over the title's chase, or a little ahead of the player. */
  private track(dt: number) {
    const r = this.run;
    if (this.reel) {
      const m = this.reel.cars[0].motor,
        // The wordmark holds the left; the chase runs through the right.
        side = (this.uiWidth > 900 ? 0.13 : 0.2) * (this.camera.width / this.camera.zoom);
      this.lead.x += (m.vx * 0.3 - this.lead.x) * Math.min(1, dt * 1.5);
      this.lead.y += (m.vy * 0.3 - this.lead.y) * Math.min(1, dt * 1.5);
      this.aim.x = m.x - side + this.lead.x * 0.5;
      this.aim.y = m.y + this.lead.y * 0.5;
      return;
    }
    const m = r.vehicle?.motor,
      k = this.calm ? 0.12 : 0.44,
      s = 1 - Math.exp(-dt * 2.4);
    this.lead.x += ((m ? m.vx * k : 0) - this.lead.x) * s;
    this.lead.y += ((m ? m.vy * k * 0.72 : 0) - this.lead.y) * s;
    this.aim.x = r.position.x + this.lead.x;
    // The result is written across the middle: hold the scene above it.
    this.aim.y = r.position.y + this.lead.y + (r.phase === "won" || r.phase === "lost" ? 150 : 0);
  }
  override update(dt: number) {
    const r = this.run,
      input = this.app.input,
      pad = this.pad;
    pad.driving = !!r.vehicle && r.phase === "playing";
    pad.visible = r.phase === "playing" && !this.mapOpen;
    pad.action = ACTION[r.context];
    if (pad.takeAction()) r.interact();
    const clamp = (v: number) => Math.max(-1, Math.min(1, v));
    let y = clamp(input.axis("up", "down") + pad.sy);
    if (r.vehicle && (pad.held.gas || pad.held.brake)) y = pad.held.gas ? -1 : 1;
    r.step(dt, {
      x: clamp(input.axis("left", "right") + pad.sx),
      y,
      brake: input.isDown("brake") || pad.held.drift,
      sprint: input.isDown("sprint") || Math.hypot(pad.sx, pad.sy) > 0.92,
    });
    if (this.reel && dt > 0) this.reel.step(dt, r.cars);
    this.mood.calm = this.calm;
    this.mood.clock = r.time;
    this.mood.update(dt, r.heat > 0 || !!this.reel, r.mission === 3);
    this.track(dt);
    const speed = Math.abs(r.vehicle?.motor.speed ?? 0),
      zoom = this.reel ? 1.12 : r.phase === "lost" || r.phase === "won" ? 1.5 : r.vehicle ? 1 - (this.calm ? 0.08 : 0.2) * (speed / 340) : 1.22;
    this.camera.zoom += (zoom - this.camera.zoom) * (1 - Math.exp(-dt * 1.8));
    this.heli.fly(dt, r.heat > 0, r.position, r.seen);
    this.effects(dt);
    if (r.event) {
      this.app.audio.play("ll-" + r.event);
      if (r.event === "crash") this.camera.shake(this.calm ? 1 : 3.5, 0.28);
      if (r.event === "lost" || r.event === "win") this.hud.show("", "", 0);
      if (r.event === "clear") this.hud.show("PATROLS LOST", r.mission === 3 ? "THE WATERFRONT IS WAITING" : "KEEP IT SLOW", C.mint);
      r.event = "";
    }
    if (r.heat && !this.heat) this.hud.show("PURSUIT", r.mission === 2 ? "GET OUT OF THEIR SIGHT FOR EIGHT SECONDS" : "YOU HAVE BEEN REPORTED", C.coral);
    this.heat = r.heat;
    // The city runs on slowly behind the result.
    if (r.phase === "lost" || r.phase === "won") this.timeScale = 0.35;
    this.guideIn -= dt;
    if (this.guideIn <= 0) {
      this.guideIn = 0.2;
      this.ground.route = r.phase === "playing" && r.vehicle && r.marked && r.mission !== 2 ? guide(r.position, r.objective) : [];
    }
    // The storm drains colour; the pursuit pushes it.
    const p = this.post,
      { chase, storm, flash } = this.mood;
    p.brightness = 1.12;
    p.saturation = 1.14 + chase * 0.1 - storm * 0.16;
    p.contrast = 1.07 + storm * 0.05;
    p.vignette = 0.3 + chase * 0.12;
    p.bloom = 0.46 + chase * 0.08 + flash * 0.1;
    p.tintAmount = storm * 0.22;
    p.tint = mix(0xffffff, 0xa9c4ff, storm);
    this.sound?.frame(this, dt);
    this.sync();
  }
  /** Smoke, spray, rubber and sparks from everything on wheels in view. */
  private effects(dt: number) {
    if (dt <= 0) return;
    const r = this.run,
      fx = this.fx,
      v = this.camera.visibleRect(),
      tick = Math.floor((this.ticks += dt) * 30) !== Math.floor((this.ticks - dt) * 30),
      player = r.vehicle ? this.carNodes.get(r.vehicle) : undefined;
    if (player) player.hurt = Math.max(player.hurt * 0.999, 1 - r.health / 100);
    for (const n of this.carNodes.values()) {
      if (n.x < v.x - 90 || n.x > v.x + v.w + 90 || n.y < v.y - 90 || n.y > v.y + v.h + 90) {
        this.skids.lift(n);
        continue;
      }
      const m = n.car.motor,
        s = Math.abs(m.speed),
        c = Math.cos(m.angle),
        q = Math.sin(m.angle),
        rear = n.body.axles[0],
        w = n.body.W - 1;
      if (n.impact) {
        const i = n.impact;
        fx.crash(i.x, i.y, i.dx, i.dy, i.force, this.calm);
        this.lights.flash(i.x, i.y, 0xffc27a, 130, 0.3, 1.5);
        this.crowd.startle(i.x, i.y, 260);
        this.app.audio.play("ll-crash", { x: i.x, y: i.y, volume: Math.min(1, i.force / 260) });
        if (i.force > 140) this.app.audio.play("ll-glass");
        if (n === player && !this.calm) {
          this.hitStop(0.045);
          this.camera.shake(2 + i.force / 130, 0.26);
        }
      }
      const slide = n.slip > 34 && s > 60;
      if (slide || (n.braking > 0.8 && s > 150)) {
        this.skids.lay(n, Math.min(1, 0.45 + n.slip / 160));
        if (tick && slide) for (const k of [-1, 1]) fx.smoke(n.x + c * rear - q * w * k, n.y + q * rear + c * w * k, 0xe8eef8, 0.36, 1, m.vx * 0.2, m.vy * 0.2, Math.min(0.85, n.slip / 120));
      } else this.skids.lift(n);
      if (!tick || !n.lit) continue;
      if (s > 95) {
        // Two plumes of road water, fanned out behind the rear wheels.
        const k = Math.min(1, s / 300) * (0.4 + this.mood.rain * 0.6);
        for (const e of [-1, 1]) fx.emit("ll.fx.smoke.0", n.x + c * (rear - 8) - q * w * e, n.y + q * (rear - 8) + c * w * e, { vx: m.vx * 0.32 - q * e * 26, vy: m.vy * 0.32 + c * e * 26, life: 0.42, size: 0.22, grow: 1.5, rot: this.ticks * 9, tint: 0xbcd6f2, alpha: 0.6 * k, drag: 2 });
      } else if (s < 60 && (this.ticks * 7 + n.t) % 1 < 0.25) fx.smoke(n.x - c * (n.body.L + 2) - q * 6, n.y - q * (n.body.L + 2) + c * 6, 0xaab4c4, 0.14, 1, -c * 22, -q * 22, 0.5);
      if (n.hurt > 0.4 && (this.ticks * 13) % 1 < n.hurt) {
        const x = n.x + c * 18,
          y = n.y + q * 18;
        fx.smoke(x, y, mix(0xe6ebf4, 0x565b66, Math.min(1, (n.hurt - 0.4) * 2.2)), 0.36, 1.6, m.vx * 0.3 + 10, m.vy * 0.3 - 16, 0.95);
        if (n.hurt > 0.72 && !this.calm) {
          fx.emit("ll.fx.glow", x + Math.sin(this.ticks * 50) * 5, y, { life: 0.28, size: 0.34, grow: -0.6, vx: m.vx * 0.5, vy: m.vy * 0.5, tint: 0xff8a30, add: true });
          this.lights.flash(x, y, 0xff7a28, 90, 0.7, 0.3);
        }
      }
    }
    if (r.phase === "won" && tick && (this.ticks * 1.9) % 1 < 0.066) {
      // Flares over the harbour for a job done.
      const q = this.ticks * 7.3,
        x = r.position.x + Math.cos(q) * 210,
        y = r.position.y + Math.sin(q * 1.7) * 90,
        tint = [C.gold, C.coral, C.mint, C.pink][Math.floor(q) % 4];
      for (let i = 0; i < 34; i++) {
        const a = (i / 34) * Math.PI * 2,
          p = 130 + ((i * 37) % 60) * 2.4;
        fx.emit("ll.fx.spark", x, y, { vx: Math.cos(a) * p, vy: Math.sin(a) * p, life: 0.6 + (i % 5) * 0.14, size: 1.7, tint: mix(tint, 0xffffff, 0.25), add: true, streak: 0.008, drag: 1.7 });
      }
      if (!this.calm) fx.emit("ll.fx.glow", x, y, { life: 0.5, size: 1.2, grow: 5, tint, add: true });
      this.lights.flash(x, y, tint, 260, 0.7, 1.6);
    }
    // The fountain's jets.
    if (980 > v.x && 980 < v.x + v.w && 980 > v.y && 980 < v.y + v.h) {
      const a = this.ticks * 97;
      fx.emit("ll.fx.dot", 980, 980, { vx: Math.cos(a) * 26, vy: Math.sin(a) * 26, life: 0.9, size: 0.3, grow: 0.2, tint: 0xcdf3ff, alpha: 0.8, add: true });
    }
    // Steam from the manholes on the crossings; the odd impatient horn.
    if (tick) for (const X of XS) for (const Y of YS) if ((X + Y) % 960 === 0 && X > v.x - 40 && X < v.x + v.w + 40 && Y > v.y - 40 && Y < v.y + v.h + 40 && (this.ticks * 5) % 1 < 0.2) fx.smoke(X + 30, Y - 30, 0xcfd6e6, 0.42, 2.6, 14, -20, 0.6);
    if (!this.reel && tick && r.vehicle && s60(this.ticks)) {
      const near = r.cars.find((c) => c.kind === "traffic" && Math.abs(c.motor.speed) < 8 && distance(c.motor, r.position) < 110);
      if (near) this.app.audio.play("ll-honk", { x: near.motor.x, y: near.motor.y });
    }
  }
  private sync() {
    const r = this.run,
      add = (c: Car) => {
        let node = this.carNodes.get(c);
        if (!node) {
          node = this.actors.add(new CarNode(c, this.mood));
          this.carNodes.set(c, node);
        }
        node.lit = c.kind !== "parked" || r.vehicle === c || !!this.reel?.cars.includes(c);
        node.mine = r.vehicle === c || c === this.reel?.cars[0];
        node.x = c.motor.x;
        node.y = c.motor.y;
        node.rotation = c.motor.angle;
      };
    r.cars.forEach(add);
    if (this.reel) this.reel.cars.forEach(add);
    else
      for (const [c, n] of this.carNodes)
        if (!r.cars.includes(c)) {
          n.destroy();
          this.carNodes.delete(c);
        }
    this.playerArt.x = r.player.x;
    this.playerArt.y = r.player.y;
    this.playerArt.rotation = r.angle;
    this.playerArt.visible = !r.vehicle && r.phase !== "title";
    this.sky.focus = this.reel ? this.reel.cars[0].motor : r.position;
    this.marker.x = r.objective.x;
    this.marker.y = r.objective.y;
    this.marker.visible = r.phase === "playing" && r.mission !== 2 && r.marked;
  }
  get diagnostics() {
    const r = this.run;
    return {
      phase: r.phase,
      mission: r.mission,
      vehicle: !!r.vehicle,
      x: r.position.x,
      y: r.position.y,
      speed: r.vehicle?.motor.speed ?? 0,
      health: r.health,
      heat: r.heat,
      cars: r.cars.length,
      marks: this.skids.marks.length,
      time: r.time,
    };
  }
}
/** True on one tick in about four seconds. */
const s60 = (t: number) => Math.floor(t * 30) % 118 === 0;

/**
 * A shipped build brings its atlas ready-made, so the painters stay out of its download. In dev,
 * in tests, or if that file fails to load, they are fetched and run here.
 */
async function paint(app: App) {
  if (app.atlas.has("ll.fx.glow")) return;
  await import("./art.ts");
  const atlas = bakeAtlas();
  app.renderer.uploadAtlas(atlas);
  app.draw.atlas = atlas;
  Object.assign(app, { atlas });
}
export default async function main(app: App) {
  await paint(app);
  app.input.map({
    left: ["KeyA", "ArrowLeft"],
    right: ["KeyD", "ArrowRight"],
    up: ["KeyW", "ArrowUp"],
    down: ["KeyS", "ArrowDown"],
    confirm: ["Enter"],
    interact: ["KeyE"],
    brake: ["Space"],
    sprint: ["ShiftLeft", "ShiftRight"],
    pause: ["Escape"],
    restart: ["KeyR"],
    map: ["KeyM"],
    mute: ["KeyN"],
    calm: ["KeyF"],
    horn: ["KeyH"],
  });
  // Follow the system's reduced-motion setting; F changes it in the game.
  const query = globalThis.matchMedia?.("(prefers-reduced-motion: reduce)");
  if (query?.matches) app.accessibility.reducedMotion = true;
  query?.addEventListener?.("change", (e) => (app.accessibility.reducedMotion = e.matches));
  defineSounds(app);
  app.scenes.change(new LowlineScene());
}

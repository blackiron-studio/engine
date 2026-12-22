import { SpriteEmitter3D, Weather3D, weatherPreset, desktopQuality, cinematicPreset3D, warmUp3D } from "@blackiron-studio/engine/three";
import type { App } from "@blackiron-studio/engine/app";
import { VirtualSticks } from "@blackiron-studio/engine/scene";
import { NativePointerLockInput, PointerLockInput } from "@blackiron-studio/engine/input";
import {
  Scene3D,
  createPhysics3D,
  type PhysicsBackend3D,
  CharacterController3D,
  FirstPersonLook,
  CombatWorld3D,
  Weapon3D,
  Projectile3D,
  CameraShake3D,
  Geometry3D,
  Material3D,
  Vec3,
  Mesh3D,
  Node3D,
  type DamageEvent3D,
  type NavigationGrid3D,
} from "@blackiron-studio/engine/three";
import { BreachArt, HOSTILE, type DroneVisual } from "./presentation.ts";
import { BreachHud } from "./hud.ts";
import { Lightning, reducedMotion } from "./storm.ts";
import { StationSound, defineSounds } from "./sound.ts";
import { Spring } from "@blackiron-studio/engine/core";
import { type BoltFx, Fx, type MuzzleFlash, TRACER_SPEED, mixColor, rand, randDir, seedRandom } from "./fx.ts";
import {
  BreachRun,
  SPAWN,
  WEAPONS,
  WAVES,
  RELAYS,
  ENEMY_SPAWNS,
} from "./level.ts";
import { inBox, touchLayout } from "./touch.ts";
interface Enemy {
  id: number;
  health: number;
  maxHealth: number;
  heavy: boolean;
  /** Placed and turned by the game. */
  node: Node3D;
  /** Under `node`: banking, recoil and hit jolts. */
  rig: Node3D;
  core: Mesh3D;
  eye: Material3D;
  visual: DroneVisual;
  body: ReturnType<PhysicsBackend3D["createBody"]>;
  removeTarget: () => void;
  position: Vec3;
  cooldown: number;
  flash: number;
  path: Vec3[];
  repath: number;
  yaw: number;
  vel: Vec3;
  last: Vec3;
  jolt: [Spring, Spring, Spring];
  tilt: [Spring, Spring];
  kick: Spring;
  /** Seconds of charge left before it fires, or -1. */
  charge: number;
  smoke: number;
  barrel: number;
  rotor: number;
}
interface Bolt {
  shot: Projectile3D;
  fx: BoltFx;
}
/** Apps whose shaders and geometry are already warm. */
const prepared = new WeakSet<App>();
/** The rain volume repeats every this many metres; it is drawn in strips across it. */
const RAIN_SPAN = 31;
const RAIN_STRIPS = 12;
/** How long a drone's eye charges before it fires. */
const CHARGE = { light: 0.45, heavy: 0.6 };
interface Settings {
  sensitivity: number;
  invertY: boolean;
  fov: number;
  muted: boolean;
  bindings: Record<string, string>;
  best: number;
}
const DEFAULT_SETTINGS: Settings = {
  sensitivity: 0.0022,
  invertY: false,
  fov: 68,
  muted: false,
  bindings: {},
  best: 0,
};
export class BreachScene extends Scene3D {
  private weather!: Weather3D;
  private readonly rain: Mesh3D[] = [];
  private steam: SpriteEmitter3D;
  private vaporTime = 0;
  private ventIndex = 0;
  private readonly vents = [-5.12, 5.12].flatMap((x) => [-17.2, -6.4, 4.4, 12.5].map((z) => new Vec3(x, 0.065, z)));
  private readonly draft = new Vec3();
  readonly state = new BreachRun();
  readonly look = new FirstPersonLook();
  readonly eye = new Vec3();
  readonly weapons = WEAPONS.map((d, i) => new Weapon3D(d, 202 + i));
  readonly combat: CombatWorld3D;
  readonly player: CharacterController3D;
  readonly art: BreachArt;
  readonly navigation: NavigationGrid3D;
  readonly enemies: Enemy[] = [];
  readonly bolts: Bolt[] = [];
  readonly fx: Fx;
  private readonly flashes: MuzzleFlash[];
  // First-person gun motion: springs kicked by each shot, sway from the mouse, and blends for
  // sprinting and drawing the gun.
  private readonly gunKick = { back: new Spring(260, 22), lift: new Spring(200, 18), pitch: new Spring(240, 20), roll: new Spring(160, 12), yaw: new Spring(180, 16) };
  private readonly sway = { x: new Spring(90, 14), y: new Spring(90, 14) };
  private readonly shake = new CameraShake3D("breach");
  private heat = 0;
  private sprintBlend = 0;
  private raise = 1;
  private boltTime = 1;
  private easeTime = 0;
  private pumpTime = -1;
  private pumpEjected = true;
  private lastLook = { yaw: 0, pitch: 0 };
  private wasGrounded = true;
  private fallSpeed = 0;
  private ventSmoke = 0;
  weaponIndex = 0;
  recoil = 0;
  stride = 0;
  settingsOpen = false;
  rebindAction: string | null = null;
  lock: PointerLockInput | NativePointerLockInput | null = null;
  message = "";
  nearestRelay = -1;
  private jump = false;
  private firePressed = false;
  private footsteps = 0;
  private nextEnemy = 0;
  private destroyed = false;
  private flash = 0;
  private debugHud = false;
  /** Preparing shaders and geometry behind the title. Starting early only skips the wait. */
  loading = false;
  /** Seconds of play so far this run, for the opening key help. */
  helpTime = 14;
  /** Where recent hits came from, as world bearings, newest last. */
  readonly hurtFrom: { angle: number; time: number }[] = [];
  /** Counts down after a kill, for the crosshair. */
  killMarker = 0;
  readonly calm = reducedMotion();
  private readonly lightning: Lightning;
  private readonly sound = new StationSound();
  private readonly patrol: DroneVisual[] = [];
  private titleTime = 0;
  private titleClock = -1;
  // Touch screens: a move stick on the left, a look stick under the right thumb (shown while
  // held), and the buttons drawn by touch.ts.
  private moveStick: VirtualSticks | null = null;
  private lookStick: VirtualSticks | null = null;
  private touchSeen = new Set<number>();
  private fireTouch: number | null = null;
  private touchSprint = false;
  /** Menu taps are ignored until this time, so the tap that ended play does not also pick a menu row. */
  private tapGuard = 0;
  touchFiring = false;
  settings: Settings;
  constructor(
    readonly physicsWorld: PhysicsBackend3D,
    settings: Settings,
  ) {
    super(1280, 720);
    // Every run plays its effects from the same seed.
    seedRandom("signal-breach");
    this.name = "signal-breach";
    this.settings = settings;
    this.physics3D = physicsWorld;
    this.camera3D.fov = settings.fov;
    this.camera3D.near = 0.14;
    this.camera3D.far = 520;
    this.look.sensitivity = settings.sensitivity;
    this.look.invertY = settings.invertY;
    // A storm at nightfall: cold light from a break in the cloud, warm work lamps, the cyan core.
    const asked = desktopQuality(),
      explicitCinematic = typeof location !== "undefined" && location.search.includes("quality=cinematic");
    this.background = 0x0b1116;
    Object.assign(this.environment, {
      ambient: 0x86a4b4,
      ambientIntensity: 0.94,
      groundColor: 0x33363a,
      // Night: the lamps and the sky's fill do all the lighting. With no sun its shadow map stays empty.
      sunIntensity: 0,
      fogColor: 0x2c3b45,
      fogDensity: 0.0036,
      lightShafts: 0,
      // Ten samples a pixel for a difference nobody can point at: cinematic only.
      contactOcclusion: explicitCinematic ? 1.15 : 0,
      indirectIntensity: 0.95,
      // Reflections in the wet deck, at every desktop quality.
      screenReflections: 1,
      localShadows: { spots: 4, points: 2, resolution: 512 },
      cascadeTarget: this.camera3D.position,
      exposure: 1.25,
      shadows: true,
      // "cinematic" adds a second sun map around the player and light shafts, redrawn every frame: ask for it with ?quality=cinematic.
      quality: asked === "cinematic" && !explicitCinematic ? "high" : asked,
      cinematic: cinematicPreset3D("action"),
      shadowMapSize: 128,
      shadowFilter: "linear",
      shadowExtent: 1,
      shadowBias: 0.0007,
    });
    this.environment.shadowTarget.set(0, -400, 0);
    this.environment.sunDirection.set(0, -1, 0);
    Object.assign(this.post, {
      bloom: 0.62,
      bloomThreshold: 0.78,
      bloomPasses: 2,
      vignette: 0.34,
      saturation: 1.04,
      contrast: 1.1,
      brightness: 1.0,
      tint: 0xd8e8ff,
      tintAmount: 0.04,
      grain: 0.03,
    });
    this.art = new BreachArt(this, physicsWorld);
    const count = typeof window !== "undefined" ? (this.environment.quality === "portable" ? 2100 : 4300) : 0;
    this.weather = this.resources.own(new Weather3D(this.environment, weatherPreset("rain"), count));
    this.weather.setSky(this.art.sky);
    for (const layer of this.weather.meshes) this.world3D.add(layer);
    if (this.weather.meshes.length) this.splitRain(this.weather.meshes[0]);
    this.steam = this.resources.own(this.world3D.add(new SpriteEmitter3D(this.camera3D, 80, 0x8db6ce, 188, "mist")));
    this.steam.acceleration.set(0.06, 0.17, 0);
    this.steam.material.opacity = 0.16;
    this.navigation = this.art.navigation();
    this.player = this.resources.own(
      new CharacterController3D(physicsWorld, {
        position: SPAWN,
        speed: 6.6,
        sprintMultiplier: 1.45,
      }),
    );
    this.combat = this.resources.own(new CombatWorld3D(physicsWorld));
    this.combat.register(this.player.collider.handle, {
      takeDamage: (e) => this.damage(e),
    });
    this.fx = new Fx(this.world3D, this.environment.quality === "cinematic");
    this.fx.cast = (o, d, len) => this.combat.cast(o, d, len, this.player.collider.handle);
    this.flashes = this.art.guns.map((g, i) => this.fx.muzzle(g.node, this.art.muzzles[i], i ? "scatter" : "pulse"));
    this.lightning = new Lightning(this.world3D, this.environment, this.art.sky);
    this.lastLook = { yaw: this.look.yaw, pitch: this.look.pitch };
    this.ui.add(new BreachHud(this));
    this.timeScale = 0;
    // Two drones on patrol behind the title.
    for (const heavy of [true, false]) this.patrol.push(this.art.drone(heavy));
    this.art.animate(0, 0, this.camera3D.position);
    physicsWorld.step(1 / 60);
    this.placeCamera();
  }
  /**
   * The engine's rain repeats round the camera every 31 m and knows nothing of roofs. Cut it into
   * strips by where each drop falls across the deck, so the strips over a gallery can be left out.
   */
  private splitRain(rain: Mesh3D): void {
    const { positions: p, normals: n, uvs } = rain.geometry;
    for (let k = 0; k < RAIN_STRIPS; k++) {
      const pos: number[] = [],
        nor: number[] = [],
        uv: number[] = [],
        idx: number[] = [];
      for (let v = 0; v < p.length / 3; v += 4) {
        if (Math.floor(p[v * 3] * RAIN_STRIPS) !== k) continue;
        const base = pos.length / 3;
        for (let j = v; j < v + 4; j++) {
          pos.push(p[j * 3], p[j * 3 + 1], p[j * 3 + 2]);
          nor.push(n[j * 3], n[j * 3 + 1], n[j * 3 + 2]);
          uv.push(uvs[j * 2], uvs[j * 2 + 1]);
        }
        idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
      }
      if (!idx.length) continue;
      const m = this.world3D.add(new Mesh3D(this.resources.own(new Geometry3D(pos, nor, idx, uv)), rain.material));
      m.frustumCulled = m.castShadow = m.receiveShadow = m.visible = false;
      m.name = String(k);
      this.rain.push(m);
    }
  }
  /** Advance the weather, then show only the strips of rain that fall outside the gallery roofs. */
  private advanceWeather(dt: number): void {
    this.weather.advance(dt);
    const all = this.weather.meshes[0];
    if (!all || !this.rain.length) return;
    const drift = this.weather.wind.travelX ?? 0,
      eye = this.camera3D.position.x;
    for (const m of this.rain) {
      const at = ((Number(m.name) + 0.5) / RAIN_STRIPS) * RAIN_SPAN + drift,
        x = Math.abs(at + RAIN_SPAN * Math.round((eye - at) / RAIN_SPAN));
      m.visible = all.visible && (x < 12.4 || x > 26);
    }
    all.visible = false;
  }
  /** Phones and tablets get the touch layout and on-screen controls; laptops never do. */
  get touchUI(): boolean {
    return this.screenInfo.touch;
  }
  /** Create or drop the sticks to match the screen, and place them clear of the notch. */
  private syncTouch(): void {
    if (!this.touchUI) {
      this.moveStick?.destroy();
      this.lookStick?.destroy();
      this.moveStick = this.lookStick = null;
      this.touchFiring = this.touchSprint = false;
      return;
    }
    if (!this.moveStick || !this.lookStick) {
      this.moveStick = this.ui.add(new VirtualSticks({ sticks: [{ zone: { x: 0, y: 0.2, w: 0.45, h: 0.8 } }], size: 56 }));
      this.lookStick = this.ui.add(new VirtualSticks({ sticks: [{ zone: { x: 0.5, y: 0.2, w: 0.5, h: 0.8 } }], size: 56, opacity: 0 }));
    }
    const l = touchLayout(this);
    this.moveStick.specs[0].rest = [(l.L + 92) / l.W, (l.B - 80) / l.H];
  }
  override onResize(): void {
    if (this.attachedApp) this.syncTouch();
  }
  /** Show and read the sticks only while playing (called by the HUD each frame). */
  showSticks(): void {
    const on = this.state.phase === "playing";
    for (const stick of [this.moveStick, this.lookStick])
      if (stick) {
        stick.always = on;
        stick.visible = on;
      }
  }
  /** The on-screen buttons: new touches press them, and the finger on FIRE holds the trigger. */
  private pollTouch(): void {
    const l = touchLayout(this),
      touches = this.app.pointer.touches,
      relay = this.nearestRelay >= 0;
    for (const [id, t] of touches) {
      if (this.touchSeen.has(id)) continue;
      const p = this.toUI(t.x, t.y);
      if (inBox(l.pause, p)) this.pause();
      else if (inBox(l.fire, p)) this.fireTouch = id;
      else if (inBox(l.jump, p)) this.onAction("jump", true);
      else if (inBox(l.reload, p)) this.onAction("reload", true);
      else if (inBox(l.swap, p)) this.onAction(this.weaponIndex === 0 ? "weapon2" : "weapon1", true);
      else if (relay && inBox(l.use, p)) this.interact();
      if (this.state.phase !== "playing") {
        this.tapGuard = this.app.time + 0.3;
        break;
      }
    }
    this.touchSeen = new Set(touches.keys());
    if (this.fireTouch !== null && !touches.has(this.fireTouch)) this.fireTouch = null;
    this.touchFiring = this.fireTouch !== null && this.state.phase === "playing";
  }
  /** A tap on the title or a menu, on a touch screen. `x`, `y` are logical; the layout is in UI units. */
  private touchTap(x: number, y: number): void {
    if (this.state.phase === "playing" || this.app.time < this.tapGuard) return;
    const p = this.toUI(x, y),
      l = touchLayout(this);
    if (this.settingsOpen) {
      if (inBox(l.less, p) || inBox(l.more, p)) {
        this.look.sensitivity = Math.max(0.0006, Math.min(0.006, this.look.sensitivity + (inBox(l.less, p) ? -0.0003 : 0.0003)));
        this.settings.sensitivity = this.look.sensitivity;
      } else if (inBox(l.invert, p)) {
        this.look.invertY = !this.look.invertY;
        this.settings.invertY = this.look.invertY;
      } else if (inBox(l.fov, p)) {
        this.settings.fov = this.settings.fov === 68 ? 82 : 68;
        this.camera3D.fov = this.settings.fov;
      } else if (inBox(l.sound, p)) {
        this.settings.muted = !this.settings.muted;
        this.app.audio.setMuted(this.settings.muted);
      } else if (inBox(l.back, p)) this.settingsOpen = false;
      else return;
      this.saveSettings();
      return;
    }
    if (this.state.phase === "title") {
      if (inBox(l.start, p)) this.start();
      else if (inBox(l.titleSettings, p)) this.settingsOpen = true;
    } else if (this.state.phase === "paused") {
      if (inBox(l.resume, p)) this.resume();
      else if (inBox(l.pauseSettings, p)) this.settingsOpen = true;
      else if (inBox(l.restart, p)) void this.restart();
    } else if (inBox(l.again, p)) void this.restart();
  }
  override ready(): void {
    this.app.audio.setMuted(this.settings.muted);
    // Models, textures and shaders outlive a scene, so only the first run in a page has anything to prepare.
    if (this.app.renderer.kind === "webgl2" && !prepared.has(this.app)) {
      prepared.add(this.app);
      // Compile every look and upload the drones before the first shot needs them.
      this.loading = true;
      this.fx.prime();
      void warmUp3D(this, { looks: [], resources: this.art.spares() }).then(() => (this.loading = false));
    }
    this.syncTouch();
    if (this.touchUI) {
      // No mouse to capture: the sticks and buttons drive the game.
      this.resources.defer(
        this.app.platform.onVisibility((v) => {
          if (!v) this.pause();
        }),
      );
      return;
    }
    if (this.app.platform.kind === "native") {
      const host = (
        this.app.platform as import("@blackiron-studio/engine/platform").NativePlatform
      ).host;
      const lock = this.resources.own(
        new NativePointerLockInput(host, this.app.input),
      );
      this.lock = lock;
      lock.onChange = (locked) => {
        if (!locked && this.state.phase === "playing") this.pause();
      };
      lock.onError = (message) => {
        this.message = message;
      };
    }
    if (this.app.canvas) {
      const canvas = this.app.canvas,
        lock = this.resources.own(new PointerLockInput(canvas, this.app.input));
      this.lock = lock;
      lock.onChange = (locked) => {
        if (this.destroyed) return;
        if (!locked && this.state.phase === "playing") this.pause();
        else if (locked && this.state.phase === "paused" && !this.settingsOpen)
          this.resume();
      };
      lock.onError = () => {
        if (this.state.phase === "playing" && !this.settingsOpen)
          lock.setDragFallback(true);
        this.message =
          "Mouse capture unavailable · hold right mouse to aim, left click fires";
      };
      const down = (event: PointerEvent) => {
        if (
          event.button !== 0 ||
          lock.locked ||
          lock.dragFallback ||
          this.settingsOpen
        )
          return;
        const rect = canvas.getBoundingClientRect(),
          x = ((event.clientX - rect.left) / rect.width) * 1280,
          y = ((event.clientY - rect.top) / rect.height) * 720;
        if (
          this.state.phase === "title" &&
          x >= 66 &&
          x <= 388 &&
          y >= 493 &&
          y <= 555
        ) {
          this.start();
          void lock.request();
        } else if (
          this.state.phase === "paused" &&
          !this.settingsOpen &&
          x >= 470 &&
          x <= 810 &&
          y >= 397 &&
          y <= 451
        ) {
          this.resume();
          void lock.request();
        } else if (this.state.phase === "playing") void lock.request();
      };
      canvas.addEventListener("pointerdown", down);
      this.resources.defer(() =>
        canvas.removeEventListener("pointerdown", down),
      );
      this.resources.defer(
        this.app.platform.onVisibility((v) => {
          if (!v) this.pause();
        }),
      );
    }
  }
  private saveSettings(): void {
    try {
      this.app.platform
        .storage()
        .set("blackiron.signal-breach.settings", JSON.stringify(this.settings));
    } catch {
      this.message = "Settings could not be saved on this device.";
    }
  }
  start(): void {
    if (this.state.phase !== "title") return;
    this.state.phase = "playing";
    this.timeScale = 1;
    this.player.teleport(SPAWN);
    this.look.yaw = 0;
    this.look.pitch = -0.025;
    for (const d of this.patrol.splice(0)) d.root.destroy();
    this.helpTime = 0;
    this.sound.start(this.app.audio);
    this.spawnWave();
    this.placeCamera();
    this.touchSeen = new Set(this.app.pointer.touches.keys());
    if (this.lock instanceof NativePointerLockInput) void this.lock.request();
  }
  pause(): void {
    if (this.state.phase !== "playing") return;
    this.state.phase = "paused";
    this.timeScale = 0;
    this.jump = false;
    this.firePressed = false;
    this.fireTouch = null;
    this.touchFiring = this.touchSprint = false;
    this.lock?.release();
    this.app.input.reset();
    this.app.audio.pause();
    for (const w of this.weapons) w.release();
  }
  resume(): void {
    if (this.state.phase !== "paused") return;
    this.settingsOpen = false;
    this.state.phase = "playing";
    this.timeScale = 1;
    this.app.audio.resume();
    this.app.input.reset();
    this.touchSeen = new Set(this.app.pointer.touches.keys());
    this.lock?.clear();
    if (this.lock instanceof NativePointerLockInput) void this.lock.request();
  }
  async restart(): Promise<void> {
    if (this.destroyed) return;
    const app = this.app;
    this.lock?.release();
    this.timeScale = 0;
    this.sound.stop();
    app.audio.resume();
    this.message = "Rebuilding relay station…";
    const world = await createPhysics3D();
    if (this.destroyed) {
      world.dispose();
      return;
    }
    app.scenes.change(new BreachScene(world, this.settings));
  }
  private spawnWave(): void {
    const wave = this.state.wave,
      count = WAVES[wave];
    if (count === undefined) return;
    this.notice(`SECURITY RESPONSE ${wave + 1} / 3`, 2.5);
    for (let i = 0; i < count; i++) {
      const p = ENEMY_SPAWNS[(i + wave * 2) % ENEMY_SPAWNS.length].clone(),
        heavy = wave > 0 && i % 3 === 0;
      const visual = this.art.drone(heavy);
      visual.root.position.set(p.x, 1.6, p.z);
      const body = this.physicsWorld.createBody({
        type: "kinematic",
        position: { x: p.x, y: 1.6, z: p.z },
        sensor: true,
        shape: { kind: "sphere", radius: heavy ? 0.78 : 0.66 },
      });
      // Each drone's eye has its own material so it can flare as it charges.
      const eye = new Material3D({ color: HOSTILE, shading: "unlit", emissive: HOSTILE, emissiveIntensity: 0.6 });
      visual.core.material = eye;
      const toPlayer = this.player.position.clone().sub(p);
      const enemy: Enemy = {
        id: this.nextEnemy++,
        health: heavy ? 100 : 58,
        maxHealth: heavy ? 100 : 58,
        heavy,
        node: visual.root,
        rig: visual.rig,
        core: visual.core,
        eye,
        visual,
        body,
        removeTarget: () => {},
        position: p,
        cooldown: 1.5 + i * 0.5,
        flash: 0,
        path: [],
        repath: 0,
        yaw: Math.atan2(-toPlayer.x, -toPlayer.z),
        vel: new Vec3(),
        last: visual.root.position.clone(),
        jolt: [new Spring(70, 8), new Spring(70, 8), new Spring(70, 8)],
        tilt: [new Spring(40, 7), new Spring(40, 7)],
        kick: new Spring(120, 11),
        charge: -1,
        smoke: 0,
        barrel: 0,
        rotor: rand(0, 1) * 6,
      };
      enemy.removeTarget = this.combat.register(body.collider(0).handle, {
        takeDamage: (e) => this.damageEnemy(enemy, e),
      });
      this.enemies.push(enemy);
    }
  }
  private damage(e: DamageEvent3D): void {
    if (e.source === "player") return;
    const before = this.state.health;
    this.state.damage(e.amount);
    if (this.state.health !== before) {
      this.app.audio.play("breach-hurt");
      this.app.haptic("medium");
      this.hurtFrom.push({ angle: Math.atan2(-e.direction.x, e.direction.z), time: 1.1 });
      if (this.hurtFrom.length > 4) this.hurtFrom.shift();
    }
    if (this.state.phase === "lost") {
      this.sound.end(false);
      this.timeScale = 0;
      this.lock?.release();
      this.app.input.reset();
    }
  }
  private damageEnemy(enemy: Enemy, e: DamageEvent3D): void {
    if (enemy.health <= 0 || e.source !== "player") return;
    enemy.health = Math.max(0, enemy.health - e.amount);
    enemy.flash = 0.12;
    this.state.hitMarker = 0.16;
    // Knocked along the shot and set wobbling (in the drone's own frame).
    const k = (enemy.heavy ? 0.55 : 1) * Math.min(1.4, e.amount / 22),
      c = Math.cos(enemy.yaw),
      sn = Math.sin(enemy.yaw),
      d = e.direction;
    enemy.jolt[0].velocity += (d.x * c - d.z * sn) * 2.4 * k;
    enemy.jolt[1].velocity += d.y * 2.4 * k + 0.3 * k;
    enemy.jolt[2].velocity += (d.x * sn + d.z * c) * 2.4 * k;
    enemy.tilt[0].velocity += rand(-3.6, 3.6) * k;
    enemy.tilt[1].velocity += rand(-4.6, 4.6) * k;
    // Armour comes off in steps, so its state reads at a glance.
    const plates = enemy.visual.armour.length,
      total = enemy.heavy ? 4 : 2;
    if (plates && enemy.health > 0 && enemy.health / enemy.maxHealth < plates / (total + 0.6)) this.shedArmour(enemy, d);
    if (enemy.health === 0) {
      this.state.kills++;
      this.killMarker = 0.42;
      this.app.audio.play("breach-kill");
      enemy.removeTarget();
      this.physicsWorld.removeBody(enemy.body);
      // It blows when the killing shot's tracer reaches it.
      const delay = this.eye.distanceTo(e.point) / TRACER_SPEED[this.weaponIndex ? "pellet" : "pulse"],
        dir = new Vec3().copy(e.direction);
      this.fx.after(delay, () => this.wreck(enemy, dir));
      if (this.enemies.every((e) => e.health <= 0))
        this.notice("AREA CLEAR / FIND AN AMBER RELAY", 4);
    } else this.app.audio.play("breach-hit", { volume: 0.7, pitch: rand(0.94, 1.06) });
  }
  /** Knock the next armour plate off a drone, spinning away from the shot. */
  private shedArmour(enemy: Enemy, dir: Readonly<Vec3>): void {
    const plate = enemy.visual.armour.shift();
    if (!plate) return;
    const at = plate.node.getWorldPosition(),
      out = at.clone().sub(enemy.node.getWorldPosition()).normalize();
    this.fx.shed(at, out);
    this.fx.throwPiece(plate.node, {
      vel: out.multiplyScalar(rand(2, 3.4)).add(new Vec3(dir.x, 0.8, dir.z).multiplyScalar(rand(1, 2))),
      spin: randDir().multiplyScalar(rand(6, 14)),
      radius: plate.radius * 0.5,
      bounce: 0.35,
      life: rand(5, 7),
      smoke: 0.16,
      onBounce: (p, _n, v) => v > 1.5 && this.app.audio.play("breach-clank", this.at(p, Math.min(0.5, v * 0.1))),
    });
  }
  private reloadSound(): void {
    this.app.audio.play(this.weaponIndex ? "breach-reload2" : "breach-reload");
  }
  /** Play options for a sound at a place in the world. */
  private at(p: Readonly<Vec3>, volume = 1) {
    return { x: p.x, y: p.y, z: p.z, volume };
  }
  /** Blow a drone apart: fireball, its pieces flung out burning, a scorch below, a shake. */
  private wreck(enemy: Enemy, dir: Vec3): void {
    const v = enemy.visual,
      p = enemy.node.getWorldPosition(),
      s = enemy.heavy ? 1.3 : 1;
    this.fx.explode(p, s);
    v.breakUp();
    for (const m of v.hull) m.glow = 0;
    const dead = this.art.plain(0x1c1412, 0.6, 0.3);
    const darken = (n: Node3D) => {
      if (n instanceof Mesh3D && n.material.shading === "unlit") n.material = dead;
      for (const c of n.children) if (c instanceof Node3D) darken(c);
    };
    for (const [i, c] of [...v.chunks, ...v.armour].entries()) {
      darken(c.node);
      const w = c.node.getWorldPosition(),
        out = w.clone().sub(p);
      out.y += 0.15;
      if (out.length < 0.05) randDir(out);
      out.normalize();
      const vel =
        i === 0
          ? randDir().multiplyScalar(1.5).add(new Vec3(0, rand(1.5, 3), 0)).add(dir.clone().multiplyScalar(rand(1, 2.5)))
          : out
              .multiplyScalar(rand(2.5, 5.5))
              .add(new Vec3(0, rand(2, 4), 0))
              .add(dir.clone().multiplyScalar(rand(1, 3)));
      this.fx.throwPiece(c.node, {
        vel,
        spin: randDir().multiplyScalar(rand(5, 12) / (0.5 + c.radius)),
        radius: c.radius * 0.8,
        bounce: 0.3,
        life: rand(7, 10),
        smoke: i === 0 ? 0.08 : rand(0, 1) < 0.4 ? 0.18 : 0,
        fire: i === 0 ? 1.6 : rand(0, 1) < 0.35 ? rand(0.4, 0.9) : 0,
        spinners: v.rotors.filter((r) => r.chunk === c.node).map((r) => r.node),
        spinRate: 22,
        onBounce: (at, _n, speed) => speed > 2 && this.app.audio.play("breach-clank", this.at(at, Math.min(0.7, speed * 0.1))),
      });
    }
    enemy.node.destroy();
    const floor = this.combat.cast(p, new Vec3(0, -1, 0), 8, this.player.collider.handle);
    if (floor) {
      this.fx.scorch(floor.point, floor.normal, 2.7 * s, 0xff7a30, 30);
      this.fx.shockwave(floor.point, floor.normal, s);
    }
    const near = Math.max(0, 1 - this.eye.distanceTo(p) / 28);
    if (!this.calm) {
      this.shake.kick(0.06 * near * s, 0.5);
      this.look.punchPitch.velocity += rand(0.8, 1.6) * near * s;
      this.look.punchYaw.velocity += rand(-1.4, 1.4) * near * s;
    }
    this.app.audio.play("breach-blast", this.at(p, enemy.heavy ? 1 : 0.8));
  }
  private notice(text: string, seconds = 2): void {
    this.state.notice = text;
    this.state.noticeTime = seconds;
  }
  private interact(): void {
    if (this.state.phase !== "playing" || this.nearestRelay < 0) return;
    if (this.enemies.some((e) => e.health > 0)) {
      this.notice("CLEAR SECURITY DRONES FIRST");
      return;
    }
    const i = this.nearestRelay;
    this.state.relays[i] = true;
    this.art.activateRelay(i);
    this.state.health = Math.min(100, this.state.health + 30);
    for (const w of this.weapons) w.reserve += w.definition.magazine * 2;
    this.app.audio.play("breach-relay");
    this.fx.relayPulse(RELAYS[i]);
    this.notice("RELAY ONLINE / INTEGRITY +30 / AMMO RESTORED", 3);
    this.state.wave++;
    if (this.state.completed === 3) {
      this.sound.end(true);
      this.state.phase = "won";
      this.timeScale = 0;
      this.lock?.release();
      this.app.input.reset();
      const score = Math.max(
        0,
        Math.round(30000 - this.state.time * 40 + this.state.health * 20),
      );
      this.settings.best = Math.max(this.settings.best, score);
      this.saveSettings();
    } else this.spawnWave();
  }
  override onAction(action: string, pressed: boolean): void {
    if (!pressed) return;
    if (action === "weather" && this.state.phase === "playing" && !this.settingsOpen) {
      this.weather.cycle();
      return;
    }
    if (this.settingsOpen && (action === "confirm" || action === "pause")) {
      this.settingsOpen = false;
      this.rebindAction = null;
      return;
    }
    if (action === "confirm") {
      if (this.state.phase === "title") this.start();
      else if (this.state.phase === "paused") this.resume();
      else if (this.state.phase === "won" || this.state.phase === "lost")
        void this.restart();
    }
    if (action === "pause") {
      if (this.rebindAction) {
        this.rebindAction = null;
        return;
      }
      if (this.state.phase === "playing") this.pause();
      else if (this.state.phase === "paused") this.resume();
    }
    if (action === "settings") {
      if (this.state.phase === "playing") this.pause();
      if (this.state.phase === "paused" || this.state.phase === "title")
        this.settingsOpen = !this.settingsOpen;
    }
    if (action === "mute") {
      this.settings.muted = !this.settings.muted;
      this.app.audio.setMuted(this.settings.muted);
      this.saveSettings();
    }
    if (action === "debug") this.debugHud = !this.debugHud;
    if (this.state.phase !== "playing") return;
    if (action === "fire") this.firePressed = true;
    if (action === "jump") this.jump = true;
    if (action === "reload" && this.weapons[this.weaponIndex].reload()) this.reloadSound();
    if (action === "weapon1" || action === "weapon2") {
      this.weaponIndex = action === "weapon1" ? 0 : 1;
      for (const w of this.weapons) w.release();
      this.recoil = 0.1;
      this.app.audio.play("breach-draw");
      this.raise = 0;
      this.pumpTime = -1;
    }
    if (action === "interact") this.interact();
  }
  override onKey(code: string, down: boolean): boolean {
    if (this.rebindAction && down) {
      if (code !== "Escape") {
        if (!code.startsWith("Key") && code !== "Space") return true;
        this.settings.bindings[this.rebindAction] = code;
        this.app.input.bind(this.rebindAction, code);
        this.saveSettings();
      }
      this.rebindAction = null;
      return true;
    }
    return false;
  }
  override onPointerDown(x: number, y: number): void {
    if (this.touchUI) return this.touchTap(x, y);
    if (this.lock?.locked) return;
    if (this.settingsOpen) {
      if (x < 400 || x > 880) return;
      if (y > 215 && y < 270) {
        this.look.sensitivity = Math.max(
          0.0006,
          Math.min(0.006, this.look.sensitivity + (x < 640 ? -0.0003 : 0.0003)),
        );
        this.settings.sensitivity = this.look.sensitivity;
      }
      if (y > 275 && y < 320) {
        this.look.invertY = !this.look.invertY;
        this.settings.invertY = this.look.invertY;
      }
      if (y > 330 && y < 380) {
        this.settings.fov = this.settings.fov === 68 ? 82 : 68;
        this.camera3D.fov = this.settings.fov;
      }
      if (y > 390 && y < 435) this.rebindAction = x < 640 ? "up" : "jump";
      if (y > 462 && y < 517) this.settingsOpen = false;
      this.saveSettings();
      return;
    }
    if (this.state.phase === "title" && x < 400 && y > 560 && y < 610)
      this.settingsOpen = true;
    if (this.state.phase === "paused") {
      if (y > 470 && y < 512) this.settingsOpen = true;
      if (y > 538 && y < 580) void this.restart();
    }
    if (
      (this.state.phase === "won" || this.state.phase === "lost") &&
      x > 450 &&
      x < 830 &&
      y > 435 &&
      y < 495
    )
      void this.restart();
  }
  /** The title is alive while the game clock stands still: rain, sea, lightning and the patrol. */
  private animateTitle(): void {
    const now = this.app.time,
      dt = this.titleClock < 0 ? 0 : Math.min(0.05, now - this.titleClock);
    this.titleClock = now;
    this.titleTime += dt;
    const t = this.titleTime;
    this.advanceWeather(dt);
    this.lightning.update(dt, this.calm);
    for (const [i, d] of this.patrol.entries()) {
      const a = t * 0.16 + i * 2.6;
      d.root.position.set(i ? 7.6 + Math.sin(a) * 1.8 : 4.75 + Math.sin(a * 0.8) * 0.5, (i ? 3.3 : 2.35) + Math.sin(t * 1.3 + i * 2) * 0.09, i ? 2.4 + Math.cos(a) * 1.4 : 11.3 + Math.cos(a) * 0.5);
      d.root.rotation.y = (i ? 2.4 : 2.75) + Math.sin(t * 0.35 + i) * 0.35;
      d.rig.rotation.set(-0.05, 0, Math.sin(t * 0.9 + i) * 0.06);
      for (const [k, r] of d.rotors.entries()) r.node.rotation.y = t * 22 * (k % 2 ? -1 : 1);
    }
    this.placeCamera();
    this.art.animate(t, 0, this.camera3D.position);
  }
  /**
   * A machine that cannot draw the full image in time gets a slightly smaller one, in two steps, and
   * keeps it: the temporal filter rebuilds most of the detail and the HUD stays sharp.
   */
  private easeResolution(dt: number): void {
    this.easeTime += dt;
    if (this.easeTime < 2) return;
    this.easeTime = 0;
    const env = this.environment,
      gpu = (this.app.renderer.diagnostics as { gpu?: { samples: number; medianMs: number | null } } | undefined)?.gpu,
      scale = env.resolutionScale ?? 1;
    if (env.quality === "portable" || !gpu || gpu.samples < 200 || (gpu.medianMs ?? 0) < 15 || scale <= 0.75) return;
    env.resolutionScale = scale - 0.125;
  }
  override update(dt: number): void {
    if (this.state.phase === "title") return this.animateTitle();
    if (dt <= 0 || this.state.phase !== "playing") return;
    const s = this.state,
      input = this.app.input;
    s.time += dt;
    s.damageFlash = Math.max(0, s.damageFlash - dt);
    s.hitMarker = Math.max(0, s.hitMarker - dt);
    s.noticeTime = Math.max(0, s.noticeTime - dt);
    this.flash = Math.max(0, this.flash - dt);
    this.killMarker = Math.max(0, this.killMarker - dt);
    this.helpTime += dt;
    this.easeResolution(dt);
    for (const h of this.hurtFrom) h.time -= dt;
    while (this.hurtFrom.length && this.hurtFrom[0].time <= 0) this.hurtFrom.shift();
    this.recoil *= Math.exp(-dt * 14);
    const mouse = this.lock?.consume();
    if (mouse) this.look.mouse(mouse.x, mouse.y);
    let stickX = 0,
      stickY = 0;
    this.touchSprint = false;
    if (this.touchUI && this.moveStick && this.lookStick) {
      this.pollTouch();
      if (s.phase !== "playing") return;
      const m = this.moveStick.vector(0),
        v = this.lookStick.vector(0),
        // Finer near the centre, and scaled by the sensitivity setting.
        k = this.look.sensitivity / DEFAULT_SETTINGS.sensitivity;
      stickX = m.x;
      stickY = -m.y;
      // Pushing the stick to its edge sprints.
      this.touchSprint = Math.hypot(m.x, m.y) > 0.95 && -m.y > 0.5;
      this.lookStick.opacity = this.lookStick.held(0) ? 1 : 0;
      this.look.turn(v.x * Math.abs(v.x) * dt * 2.6 * k, -v.y * Math.abs(v.y) * dt * 1.7 * k * (this.look.invertY ? -1 : 1));
    }
    this.look.turn(
      input.axis("lookLeft", "lookRight") * dt * 1.8,
      input.axis("lookDown", "lookUp") * dt * 1.35,
    );
    const clamp = (v: number) => Math.max(-1, Math.min(1, v));
    const movement = this.look.movement(
      clamp(input.axis("left", "right") + stickX),
      clamp(input.axis("down", "up") + stickY),
    );
    this.player.move(movement, dt, {
      jump: this.jump,
      sprint: input.isDown("sprint") || this.touchSprint,
    });
    this.jump = false;
    if (this.player.position.y < -8) {
      this.player.teleport(SPAWN);
      s.damage(15);
    }
    this.stride +=
      Math.hypot(this.player.velocity.x, this.player.velocity.z) * dt;
    if (movement.length > 0.1 && this.player.grounded) {
      this.footsteps -= dt;
      if (this.footsteps <= 0) {
        this.footsteps = input.isDown("sprint") || this.touchSprint ? 0.26 : 0.36;
        this.app.audio.play("breach-step", { volume: rand(0.34, 0.46), pitch: rand(0.88, 1.12) });
      }
    }
    // Landing dips the view and the gun; a hard fall dips them more.
    if (!this.player.grounded) this.fallSpeed = Math.max(this.fallSpeed, -this.player.velocity.y);
    else if (!this.wasGrounded) {
      const hard = Math.min(9, this.fallSpeed);
      if (hard > 2) this.app.audio.play("breach-land", { volume: Math.min(0.8, hard * 0.1) });
      this.look.dip.velocity -= 0.35 + hard * 0.12;
      this.gunKick.lift.velocity -= 0.4 + hard * 0.1;
      this.fallSpeed = 0;
    }
    this.wasGrounded = this.player.grounded;
    for (const sp of [this.gunKick.back, this.gunKick.lift, this.gunKick.pitch, this.gunKick.roll, this.gunKick.yaw]) sp.step(dt);
    this.look.update(dt);
    this.shake.update(dt);
    this.placeCamera();
    const listener = this.app.audio.listener as { x: number; y: number; z?: number; right?: { x: number; y: number; z: number }; range: number };
    listener.x = this.eye.x;
    listener.y = this.eye.y;
    listener.z = this.eye.z;
    listener.right = this.look.right();
    listener.range = 46;
    for (const w of this.weapons) w.update(dt);
    const weapon = this.weapons[this.weaponIndex],
      directions = weapon.trigger(
        input.isDown("fire") || this.firePressed || this.touchFiring,
        this.look.forward(),
      );
    this.firePressed = false;
    if (directions.length) {
      const scatter = this.weaponIndex === 1;
      this.flash = scatter ? 0.07 : 0.05;
      this.recoil = scatter ? 0.22 : 0.075;
      this.look.turn(0, scatter ? 0.014 : 0.0028);
      this.app.audio.play(scatter ? "breach-scatter" : "breach-rifle", { pitch: rand(0.96, 1.04) });
      this.kickGun(scatter);
      const muzzle = this.muzzleWorld();
      this.fx.muzzleSmoke(muzzle, this.look.forward(), scatter, this.player.velocity);
      for (const dir of directions) {
        const hit = this.combat.hitscan(
          this.eye,
          dir,
          weapon.definition.range,
          weapon.definition.damage,
          this.player.collider.handle,
          "player",
        );
        const end =
          hit?.point ??
          this.eye
            .clone()
            .add(dir.clone().multiplyScalar(weapon.definition.range));
        const delay = this.fx.tracer(muzzle, end, scatter ? "pellet" : "pulse");
        if (hit) {
          const at = hit.point.clone(),
            n = hit.normal.clone(),
            d = dir.clone();
          if (hit.target) this.fx.after(delay, () => this.fx.hitDrone(at, n, d, scatter));
          else
            this.fx.after(delay, () => {
              this.fx.impact(at, n, d, scatter ? "pellet" : "pulse");
              if (!scatter || rand(0, 1) < 0.25) this.app.audio.play("breach-impact", { ...this.at(at, 0.5), pitch: rand(0.8, 1.25) });
            });
        }
      }
    }
    if (
      (input.isDown("fire") || this.touchFiring) &&
      weapon.ammo === 0 &&
      weapon.reserve > 0 &&
      weapon.reloadRemaining === 0 &&
      weapon.reload()
    )
      this.reloadSound();
    this.updateEnemies(dt);
    for (let i = this.bolts.length - 1; i >= 0; i--) {
      const b = this.bolts[i];
      const hit = b.shot.step(this.combat, dt);
      b.fx.move(b.shot.position, b.shot.velocity, dt, s.time, b.shot.position.distanceTo(this.eye));
      if (hit) {
        if (hit.collider === this.player.collider.handle) {
          if (!this.calm) {
            this.shake.kick(0.05, 0.3);
            this.look.punchPitch.velocity += rand(-1.1, 1.1);
            this.look.punchYaw.velocity += rand(-1.4, 1.4);
          }
        } else this.fx.impact(hit.point, hit.normal, b.shot.velocity.clone().normalize(), "bolt");
      }
      if (!b.shot.alive) {
        b.fx.end();
        this.bolts.splice(i, 1);
      }
    }
    this.nearestRelay = -1;
    for (let i = 0; i < RELAYS.length; i++) {
      const p = RELAYS[i];
      if (
        !s.relays[i] &&
        Math.hypot(this.player.position.x - p.x, this.player.position.z - p.z) <
          2.7 &&
        Math.abs(this.player.position.y - p.y) < 0.8
      )
        this.nearestRelay = i;
    }
    this.art.animate(s.time, s.completed, this.eye);
    this.lightning.update(dt, this.calm);
    if (this.lightning.thunder) this.app.audio.play("breach-thunder", { volume: rand(0.5, 0.9), pitch: rand(0.8, 1.1), pan: rand(-0.6, 0.6) });
    this.sound.update(dt, this.enemies.filter((e) => e.health > 0).map((e) => e.node.position));
    this.advanceWeather(dt);
    this.vaporTime += dt;
    while (this.vaporTime >= 0.033) {
      this.vaporTime -= 0.033;
      const wind = this.weather.wind;
      this.draft.set(wind.x * 0.2, 0.75, wind.z * 0.2);
      this.steam.emit(this.vents[this.ventIndex++ % this.vents.length], this.draft, 1, 0.05, 1.5, 0.5);
    }
    this.animateGun(dt);
    this.syncWeapon();
    this.fx.update(dt);
  }
  private updateEnemies(dt: number): void {
    const t = this.state.time;
    for (const e of this.enemies) {
      if (e.health <= 0) continue;
      e.flash = Math.max(0, e.flash - dt);
      // Its plating carries a faint light of its own, so it never sinks into a dark wall, and flares on a hit.
      for (const m of e.visual.hull) m.glow = 0.28 + (e.flash / 0.12) * 0.9;
      e.repath -= dt;
      const delta = this.player.position.clone().sub(e.position),
        distance = Math.hypot(delta.x, delta.z);
      if (e.repath <= 0) {
        e.path = this.navigation.findPath(e.position, this.player.position);
        e.repath = 0.65 + (e.id % 3) * 0.12;
      }
      const target = e.path.length > 1 ? e.path[1] : null;
      if (target && distance > 5) {
        const d = target.clone().sub(e.position);
        d.y = 0;
        const step = Math.min(d.length, (e.heavy ? 1.3 : 2.1) * dt);
        e.position.add(d.normalize().multiplyScalar(step));
        if (e.position.distanceTo(target) < 0.15) e.path.shift();
      }
      // Hover with a slow bob and a sideways weave (the hit body follows, so aim stays true).
      const side = distance > 0.01 ? 1 / distance : 0,
        weave = Math.sin(t * 0.9 + e.id * 2.1) * 0.35,
        hover = 1.6 + Math.sin(t * 2.4 + e.id) * 0.13 + Math.sin(t * 0.83 + e.id * 1.7) * 0.05;
      e.node.position.set(e.position.x - delta.z * side * weave, hover, e.position.z + delta.x * side * weave);
      e.body.setNextKinematicTranslation(e.node.position);
      // Velocity from how it actually moved, smoothed.
      const k = 1 - Math.exp(-dt * 6);
      e.vel.x += ((e.node.position.x - e.last.x) / dt - e.vel.x) * k;
      e.vel.y += ((e.node.position.y - e.last.y) / dt - e.vel.y) * k;
      e.vel.z += ((e.node.position.z - e.last.z) / dt - e.vel.z) * k;
      e.last.copy(e.node.position);
      // Turn smoothly to face the player.
      let turn = Math.atan2(-delta.x, -delta.z) - e.yaw;
      turn = Math.atan2(Math.sin(turn), Math.cos(turn)) * (1 - Math.exp(-dt * 5));
      e.yaw += turn;
      e.node.rotation.y = e.yaw;
      const hurt = e.health / e.maxHealth;
      // Bank into the motion: nose down when going forward, roll into strafes and turns.
      const c = Math.cos(e.yaw),
        sn = Math.sin(e.yaw),
        forward = -e.vel.x * sn - e.vel.z * c,
        right = e.vel.x * c - e.vel.z * sn,
        charging = e.charge >= 0 ? 1 - e.charge / (e.heavy ? CHARGE.heavy : CHARGE.light) : 0;
      const pitch = Math.max(-0.4, Math.min(0.4, -forward * 0.12 + charging * 0.12)),
        roll = Math.max(-0.45, Math.min(0.45, -right * 0.14 - (turn / Math.max(dt, 1e-4)) * 0.12));
      // Badly hurt drones fly unsteadily.
      if (hurt < 0.3) {
        e.tilt[0].velocity += rand(-1, 1) * dt * 40;
        e.tilt[1].velocity += rand(-1, 1) * dt * 60;
      }
      e.tilt[0].step(dt, pitch);
      e.tilt[1].step(dt, roll);
      for (const j of e.jolt) j.step(dt);
      e.kick.step(dt);
      e.rig.position.set(e.jolt[0].value, e.jolt[1].value, e.jolt[2].value + e.kick.value);
      e.rig.rotation.set(e.tilt[0].value - e.kick.value * 1.6, 0, e.tilt[1].value);
      // Rotors run faster as it works harder.
      e.rotor += dt * (16 + Math.hypot(e.vel.x, e.vel.z) * 4 + charging * 6);
      for (const [i, r] of e.visual.rotors.entries()) r.node.rotation.y = e.rotor * (i % 2 ? -1 : 1);
      // The eye: flares on hits and while charging, flickers when badly hurt.
      e.visual.lamp.intensity = (hurt < 0.3 && rand(0, 1) < 0.3 ? 6 : 30) * (1 + charging);
      e.eye.emissiveIntensity = e.flash > 0 ? 6 : 0.6 + charging * charging * 9 + (hurt < 0.3 ? rand(-0.5, 0.6) : 0);
      e.eye.color = e.eye.emissive = mixColor(HOSTILE, 0xffd8cc, e.flash > 0 ? 0.8 : charging * 0.6);
      const eyeScale = 1 + charging * 0.45;
      e.core.setScale(e.visual.coreScale[0] * eyeScale, e.visual.coreScale[1] * eyeScale, e.visual.coreScale[2]);
      // Damaged drones smoke, then burn and spit sparks.
      if (hurt < 0.6) {
        e.smoke -= dt;
        if (e.smoke <= 0) {
          e.smoke = hurt < 0.3 ? 0.045 : 0.1;
          this.fx.damage(e.visual.frame.localToWorld(new Vec3(rand(-0.25, 0.25), 0.3, rand(-0.1, 0.3))), hurt < 0.3);
        }
      }
      // Fire: lock on, charge the eye (a tell the player can react to), then shoot.
      const chargeTime = e.heavy ? CHARGE.heavy : CHARGE.light;
      e.cooldown -= dt;
      if (e.charge < 0) {
        if (e.cooldown <= chargeTime && distance < 34) {
          const origin = e.node.position.clone(),
            aim = this.eye.clone().sub(origin).normalize();
          const hit = this.combat.cast(origin, aim, distance + 2, e.body.collider(0).handle);
          if (hit?.collider === this.player.collider.handle && this.bolts.length < 32) {
            e.charge = chargeTime;
            this.app.audio.play("breach-charge", this.at(e.node.position, 0.55));
            this.fx.charge(e.visual.frame, new Vec3(e.visual.eye[0], e.visual.eye[1], e.visual.eye[2] - 0.3), chargeTime);
          } else e.cooldown = chargeTime + 0.25;
        }
      } else {
        e.charge -= dt;
        if (rand(0, 1) < dt * 16) this.fx.converge(e.visual.frame.localToWorld(new Vec3(...e.visual.eye)), 0.22);
        if (e.charge <= 0) {
          e.charge = -1;
          this.droneFire(e);
          e.cooldown = e.heavy ? 1.5 : 2.3;
        }
      }
    }
  }
  /** A drone's shot from one of its twin barrels, alternating. */
  private droneFire(e: Enemy): void {
    e.barrel ^= 1;
    const origin = e.visual.frame.localToWorld(new Vec3(...e.visual.muzzles[e.barrel])),
      aim = this.eye.clone().sub(origin).normalize();
    const speed = e.heavy ? 11 : 13;
    const shot = new Projectile3D(origin, aim.clone().multiplyScalar(speed), 4, e.heavy ? 12 : 8, e.body.collider(0).handle, "drone");
    this.bolts.push({ shot, fx: this.fx.bolt(origin, shot.velocity, e.heavy) });
    this.fx.droneFlash(origin.clone().add(aim.clone().multiplyScalar(0.18)), aim);
    // Recoil: shoved back, nose up, a twitch toward the firing barrel.
    e.kick.velocity += e.heavy ? 1.6 : 2.2;
    e.tilt[1].velocity += (e.barrel ? -1 : 1) * 2.5;
    this.app.audio.play("breach-drone", this.at(origin, 0.8));
  }
  /** The kick of one shot on the first-person gun and the view. */
  private kickGun(scatter: boolean): void {
    const k = this.gunKick;
    if (scatter) {
      k.back.velocity += 2.9;
      k.pitch.velocity += rand(4.6, 5.6);
      k.roll.velocity += rand(1.6, 2.8);
      k.yaw.velocity += rand(-1, 1);
      k.lift.velocity += 0.8;
      this.look.punchPitch.velocity += 1.3;
      this.look.punchYaw.velocity += rand(-0.6, 0.6);
      if (!this.calm) this.shake.kick(0.022, 0.18);
      this.heat = Math.min(1, this.heat + 0.22);
      this.pumpTime = 0;
      this.pumpEjected = false;
    } else {
      k.back.velocity += 1.15;
      k.pitch.velocity += rand(1.4, 2.1);
      k.roll.velocity += rand(-1.3, 1.3);
      k.yaw.velocity += rand(-0.7, 0.7);
      k.lift.velocity += 0.22;
      this.look.punchPitch.velocity += 0.32;
      this.look.punchYaw.velocity += rand(-0.15, 0.15);
      this.heat = Math.min(1, this.heat + 0.055);
      this.eject(0);
    }
    this.sprintBlend *= 0.3;
    this.boltTime = 0;
    this.flashes[this.weaponIndex].fire();
  }
  /** The current gun's muzzle in the world. */
  private muzzleWorld(): Vec3 {
    const i = this.weaponIndex;
    this.syncWeapon();
    return this.art.guns[i].node.localToWorld(new Vec3(...this.art.muzzles[i]));
  }
  /** Throw a spent casing (rifle) or shell (scattergun) out of the ejection port. */
  private eject(i: number): void {
    const gun = this.art.guns[i].node,
      port = this.art.ports[i];
    const at = gun.localToWorld(new Vec3(...port)),
      out = gun.localToWorld(new Vec3(port[0] + 1, port[1] + rand(0.5, 0.9), port[2] + rand(0.1, 0.4))).sub(at).normalize();
    const node = this.fx.root.add(this.art.casing(i === 1));
    node.position.copy(at);
    node.rotation.set(Math.PI / 2, rand(0, Math.PI), 0);
    this.fx.throwPiece(node, {
      vel: out.multiplyScalar(rand(2.2, 3.2)).add(this.player.velocity),
      spin: randDir().multiplyScalar(rand(14, 26)),
      radius: i ? 0.014 : 0.008,
      bounce: 0.45,
      life: rand(2.5, 3.5),
      onBounce: (p, _n, speed) => speed > 1.2 && this.app.audio.play(i ? "breach-shell" : "breach-casing", { ...this.at(p, 0.35), pitch: rand(0.85, 1.2) }),
    });
  }
  /** Per-frame gun motion that is not a spring: heat, sprint, draw, pump and vent smoke. */
  private animateGun(dt: number): void {
    const input = this.app.input,
      speed = Math.hypot(this.player.velocity.x, this.player.velocity.z);
    const sprinting = (input.isDown("sprint") || this.touchSprint) && speed > 5 && this.player.grounded && !input.isDown("fire") && !this.touchFiring && this.flash <= 0;
    this.sprintBlend += ((sprinting ? 1 : 0) - this.sprintBlend) * (1 - Math.exp(-dt * 8));
    this.raise = Math.min(1, this.raise + dt / 0.4);
    this.heat = Math.max(0, this.heat - dt * 0.45);
    this.boltTime += dt;
    for (const [i, g] of this.art.guns.entries()) {
      // The coil behind the vents goes from dark through orange to near white.
      const h = i === this.weaponIndex ? this.heat : 0;
      g.heat.color = mixColor(0x24110a, mixColor(0xff5a18, 0xffd9a0, h), Math.min(1, h * 3.2));
      g.heat.emissive = mixColor(0xff4a10, 0xffb060, h);
      g.heat.emissiveIntensity = h * 5;
    }
    const w0 = this.weapons[0];
    this.art.showAmmo(w0.ammo, w0.ammo <= 7);
    for (const f of this.flashes) f.update(dt);
    // Mouse sway: the gun lags behind the view.
    const dy = this.look.yaw - this.lastLook.yaw,
      dp = this.look.pitch - this.lastLook.pitch;
    this.lastLook = { yaw: this.look.yaw, pitch: this.look.pitch };
    this.sway.x.velocity -= Math.max(-0.25, Math.min(0.25, dy)) * 9;
    this.sway.y.velocity -= Math.max(-0.25, Math.min(0.25, dp)) * 9;
    this.sway.x.step(dt);
    this.sway.y.step(dt);
    this.sway.x.value = Math.max(-0.09, Math.min(0.09, this.sway.x.value));
    this.sway.y.value = Math.max(-0.07, Math.min(0.07, this.sway.y.value));
    // Scattergun: rack the pump after each shot and throw the shell at the back of the stroke.
    if (this.pumpTime >= 0) {
      this.pumpTime += dt;
      if (!this.pumpEjected && this.pumpTime > 0.3) {
        this.pumpEjected = true;
        this.eject(1);
      }
      if (this.pumpTime > 0.5) this.pumpTime = -1;
    }
    // Hot barrels breathe a little smoke from the vents.
    if (this.heat > 0.45) {
      this.ventSmoke -= dt;
      if (this.ventSmoke <= 0) {
        this.ventSmoke = 0.09 / this.heat;
        const gun = this.art.guns[this.weaponIndex].node,
          vx = rand(-1, 1) < 0 ? -0.034 : 0.034;
        this.fx.sprites.spawn({
          texture: "smoke",
          variant: 0,
          position: gun.localToWorld(new Vec3(vx, 0.05, rand(-0.6, -0.45))),
          velocity: new Vec3(rand(-0.1, 0.1), rand(0.25, 0.45), rand(-0.1, 0.1)).add(this.player.velocity),
          lifetime: rand(0.6, 0.9),
          size: 0.03,
          endSize: 0.16,
          opacity: 0.18 * this.heat,
          fadeIn: 0.2,
          colors: [0xb8c4c8],
          drag: 1.5,
          spin: rand(-1, 1),
        });
      }
    }
  }
  private placeCamera(): void {
    if (this.state.phase === "title") {
      const t = this.calm ? 0 : this.titleTime;
      this.camera3D.position.set(4.6 + Math.sin(t * 0.09) * 0.5, 1.5 + Math.sin(t * 0.13) * 0.08, 17.2);
      this.camera3D.lookAt(-6.4 + Math.sin(t * 0.07) * 0.4, 3.0, -5);
      this.art.weaponRoot.visible = false;
      return;
    }
    const moving = Math.min(
      1,
      Math.hypot(this.player.velocity.x, this.player.velocity.z) / 6.6,
    );
    this.eye
      .copy(this.player.position)
      .add(
        new Vec3(
          0,
          1.62 +
            (this.player.grounded
              ? Math.sin(this.stride * 2.3) * 0.024 * moving
              : 0),
          0,
        ),
      );
    // The view kicks with each shot and springs back (the look's punch), and dips on landing; the
    // aim itself only climbs a little.
    this.look.apply(this.camera3D, this.eye);
    const o = this.shake.offset;
    this.camera3D.position.add(o);
    this.camera3D.target.add(o);
    this.syncWeapon();
  }
  private syncWeapon(): void {
    const root = this.art.weaponRoot;
    root.visible = this.state.phase !== "title";
    // yaw parent, pitch child composition matches the look convention.
    root.position.copy(this.eye).add(this.shake.offset);
    root.position.y += this.look.dip.value;
    root.rotation.set(0, -this.look.yaw, 0);
    const k = this.gunKick,
      t = this.state.time,
      moving = Math.min(1, Math.hypot(this.player.velocity.x, this.player.velocity.z) / 6.6) * (this.player.grounded ? 1 : 0.25),
      ph = this.stride * 1.15,
      sp = this.sprintBlend,
      draw = 1 - (1 - this.raise) ** 3,
      ss = (a: number, b: number, x: number) => {
        const u = Math.max(0, Math.min(1, (x - a) / (b - a)));
        return u * u * (3 - 2 * u);
      };
    for (let i = 0; i < this.art.guns.length; i++) {
      const v = this.art.guns[i],
        gun = v.node;
      gun.visible = i === this.weaponIndex;
      if (!gun.visible) continue;
      // Reload: tilt the gun over, swap the cell (rifle) or feed shells (scattergun), settle.
      const w = this.weapons[i],
        rt = w.reloadRemaining > 0 ? 1 - w.reloadRemaining / w.definition.reloadSeconds : -1,
        rl = rt < 0 ? 0 : ss(0, 0.16, rt) * (1 - ss(0.84, 1, rt)),
        bump = (at: number, wide: number) => Math.exp(-(((rt - at) / wide) ** 2));
      let seat = 0,
        partY = 0,
        partZ = 0,
        rack = 0;
      const h = v.left;
      h.setPosition(...v.hold);
      h.rotation.set(0, 0, 0);
      if (i === 0) {
        if (rt >= 0) {
          // The support hand drops to the magazine, pulls it, brings up a fresh one, then racks the bolt.
          const grab = ss(0.02, 0.14, rt) * (1 - ss(0.68, 0.78, rt)),
            pull = rt < 0.4 ? ss(0.16, 0.36, rt) : 1 - ss(0.42, 0.62, rt),
            charge = ss(0.72, 0.8, rt) * (1 - ss(0.93, 1, rt));
          seat = bump(0.64, 0.035);
          partY = -0.36 * pull;
          partZ = 0.05 * pull;
          rack = Math.sin(Math.PI * ss(0.8, 0.92, rt));
          h.position.x += grab * 0.034 - pull * 0.03 - charge * 0.012;
          h.position.y += -grab * 0.2 + partY + charge * 0.052;
          h.position.z += grab * 0.2 + partZ + charge * (0.29 + rack * 0.06);
          h.rotation.set(grab * 0.35, 0, grab * 0.3 + charge * 0.2);
        }
        const cycle = this.boltTime < 0.075 ? Math.sin((Math.PI * this.boltTime) / 0.075) : 0;
        v.bolt!.position.z = 0.062 * Math.max(cycle, rack);
      } else {
        // Pump stroke: after a shot, and once at the end of a reload. Shells go in one by one.
        let stroke = this.pumpTime >= 0 ? Math.sin(Math.PI * ss(0.1, 0.46, this.pumpTime)) : 0;
        if (rt >= 0) {
          const feed = ss(0.06, 0.2, rt) * (1 - ss(0.68, 0.77, rt));
          let push = 0;
          for (const at of [0.3, 0.42, 0.54, 0.66]) {
            seat += bump(at, 0.025) * 0.6;
            push += bump(at, 0.035);
          }
          stroke = Math.max(stroke, Math.sin(Math.PI * ss(0.79, 0.94, rt)));
          h.position.x += feed * 0.02;
          h.position.y += feed * (-0.13 + push * 0.055);
          h.position.z += feed * (0.23 - push * 0.03);
          h.rotation.set(feed * 0.3, 0, feed * 0.35);
        }
        partZ = stroke * 0.085;
        h.position.z += partZ;
        rack = stroke;
      }
      v.part.position.set(0, partY, partZ);
      v.part.visible = partY > -0.34;
      const breath = this.calm ? 0 : 1;
      gun.rotation.set(
        this.look.pitch + k.pitch.value - sp * 0.34 + rl * 0.2 + seat * 0.05 + this.sway.y.value * 1.5 - (1 - draw) * 0.9 + Math.sin(t * 1.1) * 0.005 * breath,
        k.yaw.value - this.sway.x.value * 1.6 + sp * 0.62 + rl * 0.3,
        k.roll.value + Math.sin(ph) * 0.02 * moving - this.sway.x.value * 1.2 + sp * 0.32 - rl * 0.55 - (i ? rack * 0.09 : rack * 0.05) + (1 - draw) * 0.3,
      );
      // Draw the gun as through a 55 degree lens whatever the view's own: deeper by the ratio of the two.
      const lens = Math.tan((this.camera3D.fov * Math.PI) / 360) / 0.521;
      gun.setScale(1, 1, lens);
      const offset = new Vec3(
        0.158 + Math.sin(ph) * 0.009 * moving + this.sway.x.value * 0.6 - sp * 0.04 - rl * 0.035 + Math.sin(t * 0.83) * 0.0018 * breath,
        -0.186 + k.lift.value - Math.abs(Math.cos(ph)) * 0.012 * moving + Math.sin(t * 1.7) * 0.0028 * breath + this.sway.y.value * 0.5 - sp * 0.06 - rl * 0.02 + seat * 0.02 - (i ? rack * 0.012 : 0) - (1 - draw) * 0.32,
        (-0.425 + k.back.value + sp * 0.05 + rl * 0.02) * lens,
      );
      const c = Math.cos(this.look.pitch),
        s = Math.sin(this.look.pitch);
      gun.position.set(offset.x, offset.y * c - offset.z * s, offset.y * s + offset.z * c);
    }
    // The flash light rides at the live gun's muzzle.
    const gun = this.art.guns[this.weaponIndex].node,
      light = this.art.muzzleLight,
      lit = this.flashes?.[this.weaponIndex]?.lit ?? 0;
    if (light.parent !== gun) gun.add(light);
    const m = this.art.muzzles[this.weaponIndex];
    light.position.set(m[0], m[1] + 0.03, m[2] - 0.05);
    light.color = this.weaponIndex ? 0xffa050 : 0x8ff2e2;
    light.intensity = lit * (this.weaponIndex ? 34 : 16);
    light.range = this.weaponIndex ? 13 : 9;
  }
  get diagnostics() {
    return {
      phase: this.state.phase,
      health: this.state.health,
      wave: this.state.wave,
      kills: this.state.kills,
      relays: this.state.completed,
      player: { ...this.player.position },
      grounded: this.player.grounded,
      ammo: this.weapons.map((w) => w.ammo),
      enemies: this.enemies.filter((e) => e.health > 0).length,
      projectiles: this.bolts.length,
      physics: this.physicsWorld.stats,
      targets: this.combat.targetCount,
      locked: this.lock?.locked ?? false,
    };
  }
  override exit(): void {
    this.destroyed = true;
    this.sound.stop();
    this.lock?.dispose();
    for (const e of this.enemies) e.removeTarget();
  }
  get showDiagnostics(): boolean {
    return this.debugHud;
  }
}
export default async function main(app: App): Promise<void> {
  const settings: Settings = { ...DEFAULT_SETTINGS, bindings: {} };
  try {
    const raw = app.platform.storage().get("blackiron.signal-breach.settings");
    if (raw) {
      const stored = JSON.parse(raw);
      if (Number.isFinite(stored.sensitivity))
        settings.sensitivity = Math.max(
          0.0006,
          Math.min(0.006, stored.sensitivity),
        );
      settings.invertY = stored.invertY === true;
      settings.muted = stored.muted === true;
      if (stored.fov === 82) settings.fov = 82;
      if (Number.isFinite(stored.best))
        settings.best = Math.max(0, stored.best);
      for (const [a, k] of Object.entries(stored.bindings ?? {}))
        if (
          ["up", "jump"].includes(a) &&
          typeof k === "string" &&
          /^(Key[A-Z]|Space)$/.test(k)
        )
          settings.bindings[a] = k;
    }
  } catch {
    /* Invalid settings start from defaults. */
  }
  app.input.map({
    left: ["KeyA", "GamepadLeftStickLeft"],
    right: ["KeyD", "GamepadLeftStickRight"],
    up: ["KeyW", "GamepadLeftStickUp"],
    down: ["KeyS", "GamepadLeftStickDown"],
    jump: ["Space", "GamepadA"],
    sprint: ["ShiftLeft", "ShiftRight", "GamepadL3"],
    fire: ["Mouse0", "KeyJ", "GamepadR2"],
    reload: ["KeyR", "GamepadX"],
    weapon1: "Digit1",
    weapon2: "Digit2",
    interact: ["KeyE", "GamepadY"],
    lookLeft: ["ArrowLeft", "GamepadRightStickLeft"],
    lookRight: ["ArrowRight", "GamepadRightStickRight"],
    lookUp: ["ArrowUp", "GamepadRightStickUp"],
    lookDown: ["ArrowDown", "GamepadRightStickDown"],
    confirm: "Enter",
    pause: ["Escape", "GamepadStart"],
    settings: "F1",
    mute: "KeyM",
    weather: "KeyG",
    debug: "Backquote",
  });
  for (const [action, key] of Object.entries(settings.bindings))
    app.input.bind(action, key);
  defineSounds(app.audio);
  app.renderer.profiling = true;
  const physics = await createPhysics3D();
  try {
    app.scenes.change(new BreachScene(physics, settings));
  } catch (error) {
    physics.dispose();
    throw error;
  }
}

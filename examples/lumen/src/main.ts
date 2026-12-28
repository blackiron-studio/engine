import { CourierStudio } from "./studio.ts";
import { Courier } from "./courier.ts";
import { SUN, garden, gem, stoneMaterial, type Garden } from "./garden.ts";
import { WATER, landscape, type Landscape } from "./landscape.ts";
import { wilds } from "./wilds.ts";
import { Warden } from "./patrol.ts";
import { Beam, Magic } from "./fx.ts";
import { Hud } from "./hud.ts";
import { TAU, clamp01, lerp, mixHex, once, smooth } from "./kit.ts";
import { eveningSky } from "./sky.ts";
import { createSceneRegistry, parseSceneDocument } from "@blackiron-studio/engine/content";
import gateDocument from "../assets/scenes/main.blackiron.json";
import type { App } from "@blackiron-studio/engine/app";
import {
  CameraShake3D, Geometry3D, Material3D, Mesh3D, Node3D, PointLight3D, Scene3D, SkyDome3D, Vec3, Weather3D, WorldStream3D,
  cinematicPreset3D, desktopQuality, loadGltf, texturedBoxGeometry, warmUp3D, weatherPreset, type Mesh3D as MeshType,
} from "@blackiron-studio/engine/three";
import { CORES, createSalvage, droneMood, dronePosition, stepSalvage } from "./game.ts";

// Native hosts have neither a location nor URLSearchParams.
const query = (): { get(name: string): string | null } => (typeof location === "undefined" ? { get: () => null } : new URLSearchParams(location.search));
const YAW = 0.62;
/** Seconds the garden takes to wake after a core comes home. */
const WAKE = 2.6;
/** The play camera: how far back and how high it stands. */
const BACK = 16.4,
  HIGH = 11.6;

export class SalvageScene extends Scene3D {
  state = createSalvage();
  private weather!: Weather3D;
  private meadow!: WorldStream3D;
  private paper!: Material3D;
  private readonly scoutGround = new Vec3();
  private readonly scout = new Vec3(18, 2.1, -3);
  private exploring = false;
  private scoutAngle = 0.465;
  private scoutHeight = 3.17;
  private readonly launchTour = query().get("explore") === "1";
  private hero = new Courier();
  private heroLight!: PointLight3D;
  private garden!: Garden;
  private land!: Landscape;
  private magic!: Magic;
  private sky!: SkyDome3D;
  private wardens: Warden[] = [];
  private trails: MeshType[][] = [];
  private cores: { root: Node3D; stone: Mesh3D; hoops: Mesh3D[]; beam: Beam; light: PointLight3D; mark: Mesh3D }[] = [];
  private contact!: Mesh3D;
  private hud = new Hud(this, () => ({
    started: this.started, paused: this.pausedFlag, won: this.state.won, exploring: this.exploring, orthographic: this.orthographic,
    collected: this.state.collected, energy: this.state.energy, cooldown: this.state.dashCooldown, cells: this.meadow?.active ?? 0, weather: this.weather?.kind ?? "",
  }));
  private started = false;
  private pausedFlag = false;
  private jump = false;
  private dash = false;
  private angle = YAW;
  private orthographic = false;
  private readonly shake = new CameraShake3D("lumen");
  /** Visual clock: runs on the title and after victory, when the rules stand still. */
  private clock = 0;
  /** One value per core: 0 asleep, 1 awake. The title remembers the garden as it was. */
  private readonly life = CORES.map(() => 1);
  /** Seconds since each core was taken, for its flight to the beacon. */
  private readonly flight = CORES.map(() => -1);
  private beaconGlow = 1;
  private wonAt = -1;
  private cheers = 0;
  private hurtFor = 0;
  private blink = 0;
  private moving = 0;
  private lastLanding = -10;
  private readonly speed = new Vec3();
  private readonly pull = new Vec3();
  private turn = 0;
  private lean = 0;
  /** Where the camera looks, easing after the courier. */
  private readonly focus = new Vec3(0, 0.9, 4.6);
  /** 0 on the title, 1 in play. */
  private arrive = 0;
  private push = 0;
  private readonly point = new Vec3();
  private readonly glide = new Vec3();

  private get calm() {
    return this.app.accessibility.reducedMotion;
  }
  override ready(): void {
    const env = this.environment, w = this.world3D;
    this.name = "salvage";
    // Late golden hour: a low warm sun from the left, blue shade, and air that only marks distance.
    this.background = 0xf0cda4;
    const asked = query().get("quality"), tier = desktopQuality();
    env.quality = tier === "cinematic" && asked !== "cinematic" ? "high" : tier;
    if (tier === "cinematic") env.resolutionScale = 1;
    const rich = env.quality !== "portable";
    env.ambient = 0x9db2dc;
    env.groundColor = 0x7d6247;
    env.sunColor = 0xffc07a;
    env.sunIntensity = 6.4;
    env.sunDirection.set(...SUN);
    env.fogColor = 0xf0c79c;
    env.fogDensity = 0.0004;
    env.shadows = true;
    env.cinematic = { ...cinematicPreset3D("action"), atmosphere: { haze: 0.045, density: 0.004, baseHeight: -0.6, heightFalloff: 0.45, scattering: 0.16 } };
    // One map over the whole courtyard: it never moves, so neither do the edges of the shadows.
    env.shadowMapSize = rich ? 2048 : 1024;
    env.shadowFilter = rich ? "smooth" : "linear";
    env.shadowExtent = 21;
    env.shadowTarget.set(-1, 0, -1.5);
    env.stableShadows = true;
    env.shadowBias = 0.0011;
    env.screenReflections = rich ? 0.9 : 0;
    env.contactOcclusion = 0.62;
    env.lightShafts = 0.05;
    env.temporalWeight = 0.74;
    const cam = this.camera3D;
    cam.near = 0.25;
    cam.far = 330;
    this.post.bloom = 0.42;
    this.post.bloomThreshold = 0.8;
    this.post.vignette = 0.2;

    this.sky = w.add(new SkyDome3D(cam, once("sky", eveningSky)));
    env.reflectionMap = this.sky.material.map!;
    env.indirectIntensity = 0.62;

    this.garden = garden(this, rich);
    this.land = landscape(this, this.garden.awake, rich);
    const far = wilds(this, this.land.ground);
    this.meadow = far.stream;
    this.paper = far.paper;
    const gate = createSceneRegistry().instantiate(parseSceneDocument(gateDocument));
    this.resources.own(gate);
    w.add(gate.root);
    this.dressGate(gate.root as Node3D);

    this.weather = this.resources.own(new Weather3D(env, weatherPreset("blossom"), this.app.renderer.kind === "webgl2" ? (rich ? 3600 : 1800) : 0));
    this.weather.setSky(this.sky);
    this.weather.wind.obstacle = this.hero.position;
    this.weather.wind.radius = 1.3;
    for (const layer of this.weather.meshes) w.add(layer);
    this.streamBird();

    w.add(this.resources.own(this.hero));
    this.heroLight = w.add(new PointLight3D(0xffb45a, 3, 5.5));
    this.magic = new Magic(this, rich);
    this.hero.machine.onEvent = (marker) => {
      if (marker !== "step") return;
      const s = this.state, wet = this.inWater(s.x, s.z);
      this.magic.step(this.hero.position, wet, this.lit * 0.55);
      if (wet) this.app.audio.play("splash", { pitch: 0.9 + 0.2 * Math.abs(Math.sin(s.time * 9)) });
      else this.app.audio.play("step", { pitch: 0.92 + 0.16 * Math.abs(Math.sin(s.time * 7)) });
    };
    this.contact = w.add(new Mesh3D(this.resources.own(Geometry3D.ring(0.62, 0.55, 40)), new Material3D({ color: 0x9ff7e4, unlit: true, toneMapped: false, opacity: 0.85 })));
    this.contact.castShadow = false;
    this.buildCores();
    this.buildWardens();
    this.placeHero(0);
    this.hud.build();
    this.animate(0);
    this.placeCamera(0);
    // Compile and upload everything while the title is up, the free camera's cascades included.
    if (this.app.renderer.kind === "webgl2")
      void warmUp3D(this, { looks: rich ? [{ shadowCascades: { count: 3, distance: 110 } }] : [], localLights: false });
  }
  private get lit() {
    let sum = 0;
    for (const v of this.life) sum += v;
    return sum / this.life.length;
  }
  private inWater(x: number, z: number): boolean {
    const r = Math.hypot(x, z);
    if (r > 2.36 && r < 3.6) return this.lit > 0.08;
    return CORES.some(([a, b], i) => {
      const d = Math.hypot(x - a, z - b);
      return d > 0.6 && d < 1.2 && this.life[i] > 0.2;
    });
  }
  /** The gate comes from the scene document; here its stones get their true size and their moss. */
  private dressGate(root: Node3D): void {
    const stone = stoneMaterial(), brass = new Material3D({ color: 0xd79a45, metallic: 0.82, roughness: 0.3 });
    for (const node of root.findAll(Mesh3D)) {
      const s = node.scale;
      node.geometry = this.resources.own(texturedBoxGeometry(s.x, s.y, s.z, { uvScale: 0.6, bevel: Math.min(0.06, s.x * 0.2, s.y * 0.2, s.z * 0.2) }));
      node.material = s.x < 0.3 ? brass : stone;
      node.scale.set(1, 1, 1);
      node.tint = 0xffffff;
      node.staticShadow = true;
    }
  }
  private streamBird(): void {
    if (this.app.platform.kind === "headless") return;
    const platform = this.app.platform;
    // The sky cell streams independently so a slow request cannot block input.
    const birds = this.resources.own(
      new WorldStream3D(this.world3D, 64, async () => {
        const model = await loadGltf(platform, "assets/sunbird.glb"), bird = model.instantiate();
        bird.name = "Sunbird";
        bird.setScale(1.34);
        for (const m of bird.findAll(Mesh3D)) m.castShadow = false;
        bird.update = () => {
          const t = this.clock, a = t * 0.22 + 0.46;
          bird.setPosition(15 * Math.sin(a), 4.6 + 0.61 * Math.sin(1.4 * t), 15 * Math.cos(a));
          bird.rotation.y = a - Math.PI / 2;
          bird.rotation.z = 0.29 * Math.sin(a * 2);
          for (const clip of bird.clips) clip.sample(t % clip.duration);
        };
        bird.update(0);
        return { root: bird, dispose() { bird.dispose(); model.dispose(); } };
      }, (e) => console.warn("Could not stream the sunbird", e)),
    );
    birds.focus(0, 0, 0);
  }
  private buildCores(): void {
    const w = this.world3D;
    const amber = new Material3D({ color: 0xe0660c, emissive: 0xff6a00, emissiveIntensity: 0.42, roughness: 0.2 }),
      brass = new Material3D({ color: 0xf0a04a, metallic: 0.8, roughness: 0.26, emissive: 0xff7a18, emissiveIntensity: 0.16 }),
      ring = new Material3D({ color: 0xffb640, unlit: true, toneMapped: false, opacity: 0.95 });
    CORES.forEach(([x, z]) => {
      const root = w.add(new Node3D()).setPosition(x, 1.15, z);
      const stone = root.add(new Mesh3D(once("coreGem", () => gem(6, 0.27, 0.5, 0.5, 0.1)), amber));
      const hoops = [0.47, 0.58].map((r) => root.add(new Mesh3D(once("hoop" + r, () => Geometry3D.torus(r, 0.028, 44, 8)), brass)));
      const beam = w.add(new Beam(this.camera3D, 2.1, 8.5, 0xffb562)).setPosition(x, 0.1, z) as Beam;
      const light = w.add(new PointLight3D(0xff9430, 7, 5.5)).setPosition(x, 1.5, z);
      const mark = w.add(new Mesh3D(once("coreMark", () => Geometry3D.ring(1.5, 1.44, 56)), ring)).setPosition(x, 0.075, z);
      mark.castShadow = false;
      this.cores.push({ root, stone, hoops, beam, light, mark });
    });
  }
  private buildWardens(): void {
    const dash = once("trailMark", () => new Geometry3D([-0.16, 0, -0.07, 0, 0, 0.12, 0.16, 0, -0.07, 0, 0, 0.0], [0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0], [0, 1, 3, 3, 1, 2])),
      warn = new Material3D({ color: 0xff6a45, unlit: true, emissive: 0xff4a28, emissiveIntensity: 0.4, doubleSided: true });
    for (let i = 0; i < 2; i++) {
      this.wardens.push(this.world3D.add(new Warden()).setScale(1.12));
      // Where it goes next, drawn on the ground ahead of it.
      this.trails.push(Array.from({ length: 9 }, () => {
        const m = this.world3D.add(new Mesh3D(dash, warn));
        m.castShadow = false;
        return m;
      }));
    }
  }
  override onResize(): void {
    this.hud.resized();
  }
  override onAction(name: string, pressed: boolean): void {
    if (!pressed) return;
    const s = this.state;
    if (name === "explore" && this.started && !this.pausedFlag && !s.won) return this.toggleExplore();
    if (this.exploring && (name === "view" || name === "jump" || name === "dash")) return;
    if (name === "weather" && this.started && !this.pausedFlag) this.hud.notice(this.weather.cycle().toUpperCase(), 1.6);
    else if (name === "view" && !this.pausedFlag) {
      this.orthographic = !this.orthographic;
      this.camera3D.projection = this.orthographic ? "orthographic" : "perspective";
      if (this.started) this.arrive = 1;
      this.placeCamera(0);
      this.hud.refresh(0);
      this.uiChanged();
    } else if (name === "start" || (!this.started && name === "confirm")) this.begin();
    else if (name === "restart" || (s.won && name === "confirm")) this.app.scenes.change(new SalvageScene());
    else if (name === "pause" && this.started && !s.won) {
      this.pausedFlag = !this.pausedFlag;
      this.timeScale = this.pausedFlag ? 0 : 1;
      this.hud.panels();
    } else if (name === "jump" && this.started && !this.pausedFlag) this.jump = true;
    else if (name === "dash" && this.started && !this.pausedFlag) this.dash = true;
  }
  private begin(): void {
    if (this.started) return;
    this.started = true;
    this.app.audio.play("fade");
    if (this.calm || this.orthographic) this.arrive = 1;
    if (this.launchTour && !this.exploring) this.toggleExplore();
    this.hud.refresh(0);
    this.hud.panels();
  }
  private toggleExplore(): void {
    this.exploring = !this.exploring;
    this.jump = this.dash = false;
    this.arrive = 1;
    this.camera3D.projection = this.exploring || !this.orthographic ? "perspective" : "orthographic";
    // The free camera roams the valley: fit the shadows to its view. In play one still map is enough.
    this.environment.shadowCascades = this.exploring && this.environment.quality !== "portable" ? { count: 3, distance: 110 } : undefined;
    this.weather.wind.obstacle = this.exploring ? this.scoutGround : this.hero.position;
    this.hud.quiet();
    if (this.exploring) this.explore(0);
    else {
      this.animate(0);
      this.placeCamera(0);
    }
    this.hud.refresh(0);
    this.uiChanged();
  }
  private explore(dt: number): void {
    const input = this.app.input, cam = this.camera3D, p = this.scout;
    this.scoutAngle += input.axis("orbitLeft", "orbitRight") * dt * 1.25;
    const s = Math.sin(this.scoutAngle), c = Math.cos(this.scoutAngle), v = input.vector("left", "right", "up", "down");
    p.x += (c * v.x + s * v.y) * dt * 8;
    p.z += (-s * v.x + c * v.y) * dt * 8;
    const radius = Math.max(1, Math.hypot(p.x, p.z) / 72);
    p.x /= radius;
    p.z /= radius;
    this.scoutHeight = Math.max(1.05, Math.min(18, this.scoutHeight + dt * input.axis("dash", "jump") * 6));
    p.y = Math.max(WATER + 0.08, this.land.ground(p.x, p.z), Math.max(Math.abs(p.x), Math.abs(p.z)) < 12.5 ? 0 : -1) + this.scoutHeight;
    this.scoutGround.set(p.x, p.y - Math.min(this.scoutHeight, 1.5), p.z);
    cam.fov = 48;
    cam.position.copy(p);
    cam.target.set(p.x - s * 10, p.y - 0.84 - 0.33 * (this.scoutHeight - 2.45), p.z - c * 10);
    this.clock += dt;
    this.light(dt);
    this.garden.update(this.clock, dt, this.life);
    this.land.update(this.clock, dt, this.life);
    this.magic.update(this.clock, this.life, this.weather.wind.x);
    this.meadow.focus(p.x, p.z, 2, 1);
    this.hud.refresh(dt);
  }
  override update(dt: number): void {
    if (dt <= 0 || this.pausedFlag) return;
    if (this.exploring) return this.explore(dt);
    const s = this.state;
    if (this.started && !s.won) this.play(dt);
    this.animate(dt);
    this.placeCamera(dt);
    this.shake.update(this.app.accessibility.shakeScale > 0 && !this.calm ? dt : 1);
    this.hud.refresh(dt);
  }
  private play(dt: number): void {
    const input = this.app.input, s = this.state, v = input.vector("left", "right", "up", "down");
    this.angle += input.axis("orbitLeft", "orbitRight") * dt * 1.5;
    // Movement is relative to the play camera, also while it still glides in from the title.
    const c = Math.cos(this.angle), k = Math.sin(this.angle), over = Math.max(1, Math.hypot(v.x, v.y));
    const dx = (c * v.x + k * v.y) / over, dz = (-k * v.x + c * v.y) / over;
    const from = { x: s.x, y: s.y, z: s.z }, energy = s.energy, jumps = s.jumps;
    const event = stepSalvage(s, dx, dz, this.jump, dt, { dash: this.dash });
    this.jump = this.dash = false;
    const vx = (s.x - from.x) / dt, vz = (s.z - from.z) / dt;
    this.moving = Math.min(1, Math.hypot(vx, vz) / 5.4);
    if (event.hurt && s.energy === 3 && energy === 1) this.speed.set(0, 0, 0);
    else {
      this.pull.set((vx - this.speed.x) / dt, 0, (vz - this.speed.z) / dt);
      this.speed.set(vx, 0, vz);
    }
    const audio = this.app.audio;
    if (s.jumps !== jumps) {
      this.magic.jump(this.hero.position);
      audio.play("jump");
    }
    if (event.dashed) audio.play("dash");
    if (s.dashRemaining > 0 || event.dashed) this.magic.dash({ x: s.x, y: s.y, z: s.z }, s.dashX, s.dashZ, event.dashed);
    for (const i of event.collected) {
      const [x, z] = CORES[i], l = Math.hypot(x, z), count = s.collected.filter(Boolean).length;
      this.cheers = 1.15;
      this.flight[i] = 0;
      this.push = 1;
      this.magic.pickup({ x, y: 0, z }, -x / l, -z / l);
      this.hud.notice(count === 6 ? "THE LAST SPRING WAKES / RETURN TO THE BEACON" : `${SPRINGS[i]} / ${count} OF 6`, 2.4);
      audio.play("collect", { pitch: 2 ** (SCALE[count - 1] / 12) });
      audio.play("bloom", { pitch: 2 ** (SCALE[count - 1] / 12) });
      this.app.haptic("medium");
    }
    this.wardens.forEach((w, i) => {
      const d = dronePosition(s.time, i), gap = Math.hypot(s.x - d.x, s.z - d.z), mood = droneMood(s.time, i), before = droneMood(s.time - dt, i);
      if (mood.windup > 0.5 && before.windup <= 0.5 && gap < 9) audio.play("warn", { volume: clamp01(1.2 - gap / 9) });
      // Dashing clean through one leaves it reeling.
      if (gap < 0.95 && s.dashRemaining > 0 && !w.dizzy) {
        w.hit(d.x - s.x, d.z - s.z, 0.8);
        this.magic.arrive({ x: d.x, y: 0.7, z: d.z });
        audio.play("clang");
      }
      if (event.hurt && Math.hypot(from.x - d.x, from.z - d.z) < 1.4) {
        w.hit(d.x - from.x, d.z - from.z, 1);
        this.magic.hurt(from, { x: d.x, y: 0, z: d.z });
      }
    });
    if (event.hurt) {
      this.hurtFor = 0.5;
      this.blink = 2;
      this.shake.kick(0.34, 0.32);
      if (s.energy === 3) {
        this.magic.recall({ x: s.x, y: 0, z: s.z });
        this.hud.notice("CALLED BACK / THE GARDEN KEEPS ITS LIGHT", 2.2);
      } else this.hud.notice("JUMP WHEN ITS EYE TURNS RED", 2);
      audio.play("hurt");
      this.app.haptic("heavy");
    }
    if (from.y > 0.02 && s.y === 0 && !event.hurt) {
      this.magic.land(this.hero.position);
      if (this.inWater(s.x, s.z)) this.magic.ripple(s.x, 0.075, s.z, 2.6, 0.9);
      this.lastLanding = this.clock;
      audio.play("land");
    }
    if (event.won) {
      this.wonAt = this.clock;
      this.magic.win();
      this.hud.panels();
      audio.play("win");
      this.app.haptic("heavy");
    }
  }
  private placeHero(dt: number): void {
    const s = this.state, step = this.garden?.ground(s.x, s.z) ?? 0, hero = this.hero;
    hero.position.set(s.x, s.y > 0.02 ? Math.max(s.y, step) : lerp(hero.position.y > step + 0.3 ? step : hero.position.y, step, dt ? 1 - Math.exp(-dt * 22) : 1), s.z);
    // Turn with the run and bank into it.
    if (this.moving > 0.05 || s.dashRemaining > 0) {
      const want = Math.atan2(s.dashRemaining > 0 ? s.dashX : s.facingX, s.dashRemaining > 0 ? s.dashZ : s.facingZ);
      let d = want - this.turn;
      d -= Math.round(d / TAU) * TAU;
      const go = d * (1 - Math.exp(-dt * 17));
      this.turn += go;
      if (dt) this.lean = lerp(this.lean, Math.max(-0.3, Math.min(0.3, (-go / dt) * 0.028)), 1 - Math.exp(-dt * 10));
    } else {
      this.lean *= Math.exp(-dt * 9);
      // Until his first step he looks out of the title and into the game.
      if (this.started && !s.won && s.facingX === 0 && s.facingZ === 1) this.turn = lerp(this.turn, 0.4, 1 - Math.exp(-dt * 5));
    }
    const land = Math.max(0, 1 - (this.clock - this.lastLanding) / 0.24), air = s.y > 0.02 ? Math.min(1, Math.abs(s.vy) / 7) : 0;
    const stretch = 1 + 0.1 * air - 0.2 * land * land;
    hero.setScale(1.22 / Math.sqrt(stretch), 1.22 * stretch, 1.22 / Math.sqrt(stretch));
    const tilt = s.dashRemaining > 0 ? 0.5 : s.y > 0.02 ? -0.02 * s.vy : this.hurtFor > 0 ? -0.35 * this.hurtFor * 2 : 0.13 * this.moving;
    hero.rotation.set(lerp(hero.rotation.x, tilt, dt ? 1 - Math.exp(-dt * 14) : 1), this.turn, this.lean);
    const cs = Math.cos(this.turn), sn = Math.sin(this.turn);
    hero.drag.set(this.pull.x * cs - this.pull.z * sn, 0, this.pull.x * sn + this.pull.z * cs);
    this.pull.multiplyScalar(Math.exp(-dt * 12));
  }
  /** Everything that moves for show. The rules never read any of it. */
  private animate(dt: number): void {
    const s = this.state;
    this.clock += dt;
    const t = this.clock;
    // The title shows the garden whole. Then the light goes out of it, and each core gives a part back.
    for (let i = 0; i < CORES.length; i++) {
      if (this.flight[i] >= 0) this.flight[i] += dt;
      const awake = !this.started || s.collected[i];
      this.life[i] = clamp01(this.life[i] + (awake ? dt / WAKE : this.calm ? -1 : -dt / 1.5));
    }
    this.beaconGlow = lerp(this.beaconGlow, s.won || !this.started ? 1 : 0, 1 - Math.exp(-dt * (s.won ? 1.6 : 3)));
    this.garden.beacon.glow = this.beaconGlow;
    this.light(dt);
    this.garden.update(t, dt, this.life);
    this.land.update(t, dt, this.life);
    this.meadow.focus(s.x, s.z, 2, 1);

    if (!this.started) this.turn = -0.62 + 0.05 * Math.sin(t * 0.5);
    else if (s.won) this.turn += (Math.PI * 0.2 - this.turn) * (1 - Math.exp(-dt * 4));
    this.cheers = Math.max(0, this.cheers - dt);
    this.hurtFor = Math.max(0, this.hurtFor - dt);
    if (s.won) this.moving = 0;
    this.placeHero(dt);
    const landing = t - this.lastLanding < 0.2;
    const motion = !this.started && t % 9 > 1.2 && t % 9 < 3.6 ? "wave" : this.hurtFor > 0 ? "hurt" : s.dashRemaining > 0 ? "dash" : s.y > 0.015 ? "jump" : this.moving > 0.1 ? "run" : landing ? "land" : this.cheers > 0 || s.won ? "wave" : "idle";
    const face = this.hurtFor > 0 ? "surprise" : this.cheers > 0 || s.won ? "grin" : "bright";
    this.hero.pose(dt, motion, face, this.weather.wind.x);
    // Flicker after a hit, not through a dash.
    this.blink = Math.max(0, this.blink - dt);
    this.hero.visible = s.won || this.blink <= 0 || this.hurtFor > 0.2 || Math.floor(t * 11) % 3 !== 0;
    this.hero.lanternAt(this.heroLight.position);
    this.heroLight.intensity = lerp(4.6, 2.2, this.lit);
    const floor = this.garden.ground(s.x, s.z);
    this.contact.position.set(s.x, floor + 0.1, s.z);
    this.contact.setScale(1 + s.y * 0.28 + 0.03 * Math.sin(t * 4));
    this.contact.visible = this.started && !s.won;
    this.contact.tint = s.dashCooldown > 0 ? 0x8fa9a4 : 0xffffff;

    this.animateCores(t);
    this.animateWardens(dt);
    this.magic.update(t, this.life, this.weather.wind.x);
    this.fadeCrowns(dt);
    this.pointOut(t);
  }
  /** The hour: each core lifts the sun, warms the air and deepens the colour. */
  private light(dt: number): void {
    const env = this.environment, k = this.lit, home = this.beaconGlow, wx = this.weather;
    wx.advance(dt);
    // Petals here fall from real trees, so the engine's camera-bound blossom layer stays off.
    const blossom = wx.meshes[2];
    if (blossom) blossom.visible = false;
    env.sunIntensity *= lerp(0.5, 1, k) * (1 + 0.08 * home);
    env.sunColor = mixHex(0xf0b28c, 0xffb375, k);
    env.ambient = mixHex(0x8298c8, 0xa9bbe2, k);
    env.groundColor = mixHex(0x5c5a60, 0xa57f58, k);
    env.ambientIntensity = lerp(0.8, 0.74, k);
    env.exposure = lerp(1.02, 1.1, k);
    env.fogColor = mixHex(0xa3a4b8, 0xf5cb9c, k);
    env.indirectIntensity = lerp(0.42, 0.66, k);
    this.post.saturation = lerp(0.86, 1.1, k);
    this.post.contrast = lerp(1.05, 1.1, k);
    const dim = wx.wind ? this.sky.tint : 0xffffff;
    this.sky.tint = mixHex(mixHex(0x000000, dim, 0.72), dim, k);
    this.land.hour(k);
    this.paper.emissiveIntensity = lerp(0.12, 1.3, k);
  }
  private animateCores(t: number): void {
    const s = this.state;
    this.cores.forEach((core, i) => {
      const [x, z] = CORES[i], f = this.flight[i], gone = s.collected[i];
      core.beam.show(gone ? clamp01(1 - f * 1.4) * 1 : this.started ? 0.62 + 0.14 * Math.sin(t * 2 + i) : 0, gone ? 1 + f * 2 : 1);
      core.mark.visible = !gone && this.started;
      core.mark.setScale(1 + 0.045 * Math.sin(t * 3 + i));
      core.light.intensity = gone || !this.started ? 0 : 7 + 1.4 * Math.sin(t * 3 + i);
      core.light.visible = core.light.intensity > 0;
      core.stone.rotation.y = t * 1.1 + i;
      core.hoops[0].rotation.set(t * 0.9 + i, 0.4, t * 0.5);
      core.hoops[1].rotation.set(0.7, t * 0.7 + i * 2, -t * 0.6);
      const size = this.glide;
      if (!gone && this.started) {
        core.root.setPosition(x, 1.18 + Math.sin(t * 2 + i) * 0.13, z).setScale(1.12);
        core.root.visible = true;
        return;
      }
      // Rise, follow the channel home, then take a place in the ring round the crystal.
      this.garden.orbit(i, t, size);
      if (gone && f < 1.9) {
        const rise = smooth(0, 0.55, f), go = smooth(0.5, 1.9, f), arc = Math.sin(go * Math.PI) * 1.3;
        core.root.setPosition(lerp(x, size.x, go), lerp(1.18 + rise * 2.1, size.y, go) + arc, lerp(z, size.z, go)).setScale(lerp(1.12 + 0.5 * Math.sin(rise * Math.PI), 0.55, go));
        if (Math.floor(f * 40) !== Math.floor((f - 1 / 60) * 40)) this.magic.trail(core.root.position);
      } else {
        if (gone && f < 1.95) this.magic.arrive(size);
        core.root.setPosition(size.x, size.y, size.z).setScale(0.55);
      }
      core.root.visible = true;
    });
  }
  private animateWardens(dt: number): void {
    const s = this.state, t = s.time, still = !this.started, friendly = s.won || still ? 1 : 0;
    this.wardens.forEach((w, i) => {
      const p = dronePosition(t, i), ahead = dronePosition(t + 0.05, i), later = dronePosition(t + 0.3, i), mood = droneMood(t, i);
      const yaw = Math.atan2(ahead.x - p.x, ahead.z - p.z), next = Math.atan2(later.x - ahead.x, later.z - ahead.z);
      let bend = next - yaw;
      bend -= Math.round(bend / TAU) * TAU;
      w.setPosition(p.x, this.garden.ground(p.x, p.z) + (this.inWater(p.x, p.z) ? 0.03 : 0), p.z);
      w.rotation.y = yaw;
      const gx = s.x - p.x, gz = s.z - p.z, gap = Math.hypot(gx, gz), cs = Math.cos(yaw), sn = Math.sin(yaw);
      this.point.set((gx * cs - gz * sn) / Math.max(1, gap), 0, 0);
      w.pose(this.clock, dt, {
        windup: mood.windup, charge: mood.charge, alert: clamp01(1.25 - gap / 7), friendly, heading: bend / 0.3,
        look: { x: this.point.x, y: s.y > 0.4 && gap < 4 ? 0.9 : 0.1 },
      });
      if (dt > 0 && mood.charge > 0.55 && !friendly && Math.floor(this.clock * 24) !== Math.floor((this.clock - dt) * 24)) {
        const l = Math.hypot(ahead.x - p.x, ahead.z - p.z) || 1;
        this.magic.rush({ x: p.x, y: 0, z: p.z }, (ahead.x - p.x) / l, (ahead.z - p.z) / l);
      }
      const heat = Math.max(mood.windup, mood.charge);
      this.trails[i].forEach((m, j) => {
        const a = dronePosition(t + 0.32 + j * 0.17, i), b = dronePosition(t + 0.37 + j * 0.17, i), far = Math.hypot(a.x - p.x, a.z - p.z);
        m.visible = !friendly && far > 0.95;
        if (!m.visible) return;
        m.setPosition(a.x, this.garden.ground(a.x, a.z) + 0.095, a.z);
        m.rotation.y = Math.atan2(b.x - a.x, b.z - a.z);
        const beat = 0.5 + 0.5 * Math.sin(this.clock * 9 - j * 0.9);
        m.setScale((0.62 + 0.5 * heat + 0.16 * beat * heat) * (1 - j * 0.055));
        m.tint = mixHex(0x8a5a48, 0xffffff, 0.35 + 0.65 * heat * (0.6 + 0.4 * beat));
      });
    });
  }
  /** Thin a crown only where it crosses the sightline to the courier. */
  private fadeCrowns(dt: number): void {
    const s = this.state, cam = this.camera3D, ortho = cam.projection === "orthographic";
    const dx = cam.position.x - (ortho ? cam.target.x : s.x), dz = cam.position.z - (ortho ? cam.target.z : s.z);
    const rise = Math.max(0.1, cam.position.y - (ortho ? cam.target.y : s.y + 1.1));
    // The sightline passes the crown's skirt, middle and top at different spots.
    const crosses = (x: number, z: number) => CROWN.some(([y, r]) => {
      const h = (y - s.y - 1.1) / rise;
      return h > 0 && Math.hypot(x - s.x - h * dx, z - s.z - h * dz) < r;
    });
    for (const tree of this.garden.canopies) {
      const hides = this.started && !s.won && crosses(tree.x, tree.z);
      const goal = hides ? 0 : 1, next = lerp(tree.fade, goal, 1 - Math.exp(-dt * 9));
      tree.fade = Math.abs(next - goal) < 0.01 ? goal : next;
      for (const crown of tree.crowns) crown.opacity = tree.fade;
    }
  }
  /** Chevrons at the edge of the screen for cores out of view; for the beacon once all are home. */
  private pointOut(t: number): void {
    const s = this.state, on = this.started && !s.won && !this.exploring, all = s.collected.every(Boolean), pulse = 0.5 + 0.5 * Math.sin(t * 4);
    const cam = this.camera3D;
    CORES.forEach(([x, z], i) => {
      const show = on && (all ? i === 0 : !s.collected[i]);
      if (!show) return this.hud.point(i, null, 0);
      this.point.set(all ? 0 : x, 1, all ? 0 : z);
      const p = cam.project(this.point, this.width, this.height);
      this.hud.point(i, p, pulse);
    });
  }
  private placeCamera(dt: number): void {
    const s = this.state, cam = this.camera3D, o = this.shake.offset, calm = this.calm, t = this.clock;
    // Follow: most of the way with the courier, a little ahead of where he runs.
    const ease = dt ? 1 - Math.exp(-dt * 4.2) : 1, look = calm ? 0 : 0.2;
    this.focus.x = lerp(this.focus.x, s.x * 0.8 + this.speed.x * look, ease);
    this.focus.z = lerp(this.focus.z, s.z * 0.8 + this.speed.z * look - 0.5, ease);
    this.push = Math.max(0, this.push - dt / 1.6);
    if (this.started) this.arrive = Math.min(1, this.arrive + dt / 1.9);
    const near = calm ? 0 : Math.sin(Math.PI * this.push) * 1.7;
    let back = BACK - near, high = HIGH - near * 0.75, yaw = this.angle, tx = this.focus.x, ty = 0.9, tz = this.focus.z, fov = 42;
    if (s.won) {
      // A low, slow look at the beacon and the garden it has woken.
      const k = smooth(0, 3.2, t - this.wonAt), home = Math.round(yaw / TAU) * TAU + (calm ? 0 : 0.2 * Math.sin((t - this.wonAt) * 0.16));
      // Down the axis of the gate, between the trees.
      yaw = lerp(yaw, home, k);
      back = lerp(back, 14.6, k);
      high = lerp(high, 5.2, k);
      tx = lerp(tx, 0, k);
      tz = lerp(tz, 0, k);
      ty = lerp(ty, 1.75, k);
      fov = lerp(fov, 50, k);
    }
    let px = tx + Math.sin(yaw) * back, py = high, pz = tz + Math.cos(yaw) * back;
    if (cam.projection === "orthographic") {
      cam.orthoHeight = 17.5 - near;
      cam.orthoWidth = 27;
      py = 18;
      px = tx + Math.sin(yaw) * 22;
      pz = tz + Math.cos(yaw) * 22;
    } else if (this.arrive < 1) {
      // The title stands at the water's edge, at the courier's height, and looks across to the sun.
      const k = smooth(0, 1, this.arrive), d = calm ? 0 : t * 0.16;
      px = lerp(TITLE.eye[0] + 0.35 * Math.sin(d), px, k);
      py = lerp(TITLE.eye[1] + 0.12 * Math.sin(d * 1.3), py, k);
      pz = lerp(TITLE.eye[2] + 0.2 * Math.cos(d), pz, k);
      tx = lerp(TITLE.at[0], tx, k);
      ty = lerp(TITLE.at[1], ty, k);
      tz = lerp(TITLE.at[2], tz, k);
      fov = lerp(TITLE.fov, fov, k);
    }
    cam.fov = fov;
    cam.target.set(tx + o.x, ty + o.y, tz + o.z);
    cam.position.set(px + o.x, py + o.y, pz + o.z);
  }
}
const TITLE = { eye: [-2.7, 2.5, 13.6], at: [-3.3, 2.75, 3.6], fov: 46 } as const;
/** Heights and radii of a garden tree's crown, for the sightline test. */
const CROWN = [[2.9, 2.2], [4, 2.6], [5.1, 2.1]] as const;
/** What each core wakes. */
const SPRINGS = ["THE WEST TREE FLOWERS", "THE EAST TREE FLOWERS", "THE SUNSET TREE FLOWERS", "THE GARDEN TREE FLOWERS", "THE FALLS RUN AGAIN", "THE HEART SPRING WAKES"];
/** A pentatonic climb: six cores make a phrase. */
const SCALE = [0, 2, 4, 7, 9, 12];

export default async function main(app: App): Promise<void> {
  app.input.map({
    left: ["KeyA", "ArrowLeft", "GamepadLeftStickLeft"],
    right: ["KeyD", "ArrowRight", "GamepadLeftStickRight"],
    up: ["KeyW", "ArrowUp", "GamepadLeftStickUp"],
    down: ["KeyS", "ArrowDown", "GamepadLeftStickDown"],
    jump: ["Space", "GamepadA"],
    dash: ["ShiftLeft", "ShiftRight", "GamepadB"],
    confirm: ["Enter"],
    pause: ["Escape", "GamepadStart"],
    orbitLeft: ["KeyQ"],
    orbitRight: ["KeyE"],
    explore: ["KeyF"],
    weather: ["KeyG"],
    view: ["KeyV"],
  });
  const { audio } = app;
  audio.defineSfx("collect", { wave: "sine", freq: 523, freqEnd: 1046, duration: 0.32, volume: 0.24 });
  audio.defineSfx("bloom", { wave: "triangle", freq: 262, freqEnd: 392, duration: 1.1, volume: 0.13 });
  audio.defineSfx("hurt", { wave: "triangle", freq: 180, freqEnd: 70, duration: 0.2, volume: 0.2 });
  audio.defineSfx("land", { wave: "triangle", freq: 95, freqEnd: 50, duration: 0.06, volume: 0.09 });
  audio.defineSfx("jump", { wave: "sine", freq: 240, freqEnd: 420, duration: 0.12, volume: 0.08 });
  audio.defineSfx("dash", { wave: "sine", freq: 100, freqEnd: 540, duration: 0.15, volume: 0.18 });
  audio.defineSfx("win", { wave: "sine", freq: 520, freqEnd: 1100, duration: 0.6, volume: 0.3 });
  audio.defineSfx("step", { wave: "triangle", freq: 130, freqEnd: 80, duration: 0.03, volume: 0.03 });
  audio.defineSfx("splash", { wave: "sine", freq: 760, freqEnd: 320, duration: 0.09, volume: 0.05 });
  audio.defineSfx("warn", { wave: "triangle", freq: 330, freqEnd: 520, duration: 0.28, volume: 0.11 });
  audio.defineSfx("clang", { wave: "triangle", freq: 880, freqEnd: 410, duration: 0.18, volume: 0.13 });
  audio.defineSfx("fade", { wave: "sine", freq: 392, freqEnd: 130, duration: 1.2, volume: 0.12 });
  const play = () => app.scenes.change(new SalvageScene());
  if (
    typeof document !== "undefined" &&
    (query().get("studio") === "1" || document.documentElement.hasAttribute("data-courier-studio"))
  ) {
    app.scenes.change(new CourierStudio(play));
  } else play();
}

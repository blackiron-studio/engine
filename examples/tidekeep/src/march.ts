import { HitFlash } from "./regions.ts";
import {
  Geometry3D as G,
  Material3D,
  Mesh3D,
  Node3D,
  PointLight3D,
  Vec3,
  desktopQuality,
  cinematicPreset3D,
  EffectAtlas3D,
  type Scene3D,
} from "@blackiron-studio/engine/three";
import { Batch, brass, flagCloth, timber } from "./craft.ts";
import { Aftermath } from "./remains.ts";
import { Scars, scarMaterial } from "./impact.ts";
import {
  heading,
  travelTime,
  type Flight,
  type Impact,
  clamp,
  type Realm,
  type Piece,
  type Point,
  type Plan,
  radius,
} from "./realm.ts";
import { deck, woodland, type Land } from "./woodland.ts";
import { banner } from "./gothic.ts";
import { structure, figure, boots } from "./village.ts";
import { Spectacle } from "./spectacle.ts";
import { Life } from "./life.ts";
import { heavens } from "./sky.ts";
import { lanterns } from "./hamlet.ts";
import { SwordArm, armSection, silverSword, arcMaterial } from "./warden.ts";
type Actor = {
  disc: Mesh3D;
  step: number;

  arm?: SwordArm;
  scars: Scars;
  root: Node3D;
  body: Mesh3D;
  legs: Mesh3D[];
  load?: Mesh3D;
  ring: Mesh3D;
  smoke?: Vec3;
};
const slope = 0.72;
export const rise = Math.sqrt(1 - slope * slope);
/** Figures stand a little taller than their footprint, so they read against the houses. */
export const stature = 1.16;
const explicit = typeof location !== "undefined" && /[?&]quality=/.test(location.search);
const ease = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);
const lens = { focus: "cameraTarget" as const, focusRange: 3.4, strength: 0.4, aperture: 0.03, maxBlur: 5 };
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
export class March {
  x = -6.93;
  z = 0.969;
  zoom = 1;
  /** Where the camera is heading. The view eases towards it. */
  readonly goal = { x: -6.93, z: 0.969, zoom: 1 };
  /** 1 holds the opening shot, 0 is the strategy view. Values between are the flight down. */
  intro = 0;
  calm = false;
  private sky: Mesh3D;
  readonly show: Spectacle;
  private life: Life;
  private quad = G.plane(1, 1);
  private storm = 0;
  private ghost?: { root: Node3D; body: Mesh3D; reach: Mesh3D; plan: Plan };
  private clock = 0;
  readonly land: Land;
  private models = new Map<string, Mesh3D>();
  private actors = new Map<Piece, Actor>();
  private ring = G.ring(1, 0.945, 76);
  private hoop = G.ring(1, 0.988, 96);
  private rim = new Material3D({ unlit: true });
  private cloth = flagCloth();
  private banners = [banner(1), banner(2)];
  private foot = boots();
  private sleeve = armSection();
  private sword = silverSword();
  private arcs = [arcMaterial(1), arcMaterial(2)];
  private pack = G.box();
  private indicator: Mesh3D;
  private puff = 0;
  private plume = 0;
  private fires: PointLight3D[] = [];
  private braziers: Vec3[] = [];
  private fireClock = 0;
  private bolt = G.sphere(1, 8, 6);
  private orbs: { m: Mesh3D; start: Vec3; flight: Flight; arrow: boolean; side: number }[] = [];
  readonly aftermath: Aftermath;
  private flashes = new HitFlash();
  onImpact?: (hit: Impact, position: () => Vec3) => void;
  private cuts = scarMaterial(false);
  private fractures = scarMaterial(true);
  constructor(private scene: Scene3D) {
    const env = scene.environment,
      cam = scene.camera3D,
      w = scene.world3D;
    this.aftermath = new Aftermath(scene);
    this.show = this.scene.resources.own(new Spectacle(scene));
    cam.projection = "orthographic";
    Object.assign(env, {
      // The strategy view needs one sharp sun map. The extra near map stays an explicit choice.
      quality: desktopQuality() === "cinematic" && !explicit ? "high" : desktopQuality(),
      cinematic: {
        ...cinematicPreset3D("strategy"),
        antiAliasing: "fxaa",
        atmosphere: { haze: 0.012, density: 0.002, baseHeight: 0, heightFalloff: 0.5, scattering: 0.2 },
      },
      fogColor: 0x5a6c94,
      sunColor: 0xc4d3f8,
      sunIntensity: 4.1,
      ambient: 0x97a0c0,
      ambientIntensity: 0.74,
      groundColor: 0x4c414f,
      shadowExtent: 18,
      shadowMapSize: 2048,
      shadowBias: 0.0006,
      contactOcclusion: 0.9,
      fogDensity: 0,
      exposure: 1.02,
      colorGrade: 0.26,
      stableShadows: true,
      wetness: 0.5,
      // Keep stationary masonry on a fixed sample grid in WebGL HDR.
      temporalWeight: 0,
      screenBounce: 0,
      // Only the river and wet setts are glossy enough to mirror the fires.
      screenReflections: 0.42,
      lightShafts: 0,
      lighting: { rimColor: 0x9fc0ff, rimStrength: 0.1, fresnelPower: 3 },
    });
    env.sunDirection.set(-0.92, 1, -0.24);
    this.land = woodland(scene);
    this.life = new Life(scene);
    this.sky = w.add(heavens());
    this.sky.visible = false;
    // Two braziers share each lamp, which halves the lights a pixel has to weigh.
    for (const z of [-5, 4])
      for (const x of [-2.89, 2.89]) {
        this.fires.push(w.add(new PointLight3D(0xff9140, 14, 4.9)).setPosition(x, 1.7, z + 0.1));
        for (const d of [-1, 1]) this.braziers.push(new Vec3(x, 1.52, z + 1.14 * d));
      }
    for (const [x, z, a] of lanterns)
      w.add(new PointLight3D(0xffa956, 5.4, 3.6)).setPosition(x + 0.3 * Math.cos(a), 1.06, z + 0.3 * Math.sin(a) + 0.12);
    this.indicator = w.add(new Mesh3D(this.ring, this.rim));
    this.indicator.castShadow = false;
    this.indicator.visible = false;
    this.view();
  }
  get scale() {
    return 45 * this.zoom;
  }
  private get half() {
    return { w: this.scene.width / 2, h: this.scene.height / 2 };
  }
  screen({ x, z }: Point, h = 0) {
    const { w, h: v } = this.half;
    return { x: w + (x - this.x) * this.scale, y: v + ((z - this.z) * slope - h * rise) * this.scale };
  }
  ground(x: number, y: number) {
    const { w, h } = this.half;
    return { x: this.x + (x - w) / this.scale, z: this.z + (y - h) / (slope * this.scale) };
  }
  private limit(p: { x: number; z: number; zoom: number }) {
    const { w, h } = this.half;
    // A tall screen starts closer, so the view never runs off the northern cliffs.
    p.zoom = clamp(p.zoom, Math.max(0.87, h / (45 * slope * 18)), 2.3);
    const
      spanX = w / (45 * p.zoom),
      spanZ = h / (45 * p.zoom * slope);
    const reach = Math.max(0, 25.4 - spanX);
    p.x = clamp(p.x, -reach, reach);
    const north = Math.min(0, spanZ - 17.6),
      south = Math.max(0, 18.4 - spanZ);
    p.z = clamp(p.z, north, south);
  }
  /** Move the camera. Dragging needs it at once, everything else glides. */
  aim(x: number, z: number, zoom = this.goal.zoom, now = false) {
    Object.assign(this.goal, { x, z, zoom });
    this.limit(this.goal);
    if (now || this.calm) {
      this.x = this.goal.x;
      this.z = this.goal.z;
      this.zoom = this.goal.zoom;
      this.view();
    }
  }
  private glide(dt: number) {
    const g = this.goal,
      k = 1 - Math.exp(-dt * 11);
    if (Math.abs(g.x - this.x) + Math.abs(g.z - this.z) + Math.abs(g.zoom - this.zoom) > 0.0008) {
      this.x += (g.x - this.x) * k;
      this.z += (g.z - this.z) * k;
      this.zoom += (g.zoom - this.zoom) * k;
    } else Object.assign(this, { x: g.x, z: g.z, zoom: g.zoom });
  }
  view(shake?: Readonly<Vec3>) {
    const cam = this.scene.camera3D,
      env = this.scene.environment;
    this.limit(this);
    const sx = shake?.x ?? 0,
      sy = shake?.y ?? 0,
      sz = shake?.z ?? 0;
    const flying = this.intro > 0;
    this.sky.visible = flying;
    if (!flying) {
      cam.projection = "orthographic";
      cam.near = 0.1;
      cam.far = 90;
      cam.orthoHeight = this.scene.height / this.scale;
      cam.setPosition(this.x + sx, 32 * slope + sy, this.z + 32 * rise + sz).lookAt(this.x + sx, sy, this.z + sz);
      env.fogDensity = 0;
      // Reflections come in with the zoom. From high up they cost time and barely show.
      env.screenReflections = 0.42 * ease(clamp((this.zoom - 1.12) / 0.4, 0, 1));
      if (env.cinematic?.depthOfField) env.cinematic.depthOfField = false;
      env.shadowTarget.set(this.x, 0, this.z);
      env.shadowExtent = clamp(this.scene.width / this.scale / 2 + 4, 12, 21);
      return;
    }
    // A long lens far away matches the strategy view. Shorten it on the way down to the gate.
    const k = ease(clamp(this.intro, 0, 1)),
      t = this.clock,
      wide = this.scene.width > this.scene.height;
    const fov = mix(7, wide ? 34 : 46, k ** 0.6),
      span = mix(this.scene.height / this.scale, wide ? 8.6 : 14, k);
    const pitch = mix(Math.asin(slope), 0.075 + 0.01 * Math.sin(t * 0.17), k),
      yaw = mix(0, 0.52 + 0.05 * Math.sin(t * 0.11), k),
      far = span / (2 * Math.tan((fov * Math.PI) / 360));
    const tx = mix(this.x, wide ? -9.9 : -7.6, k),
      ty = mix(0, wide ? 2.3 : 0.9, k),
      tz = mix(this.z, -0.6, k);
    cam.projection = "perspective";
    cam.fov = fov;
    cam.near = Math.max(0.3, far - 40);
    cam.far = far + 130;
    cam.setPosition(
      tx + Math.sin(yaw) * Math.cos(pitch) * far,
      ty + Math.sin(pitch) * far,
      tz + Math.cos(yaw) * Math.cos(pitch) * far,
    ).lookAt(tx, ty, tz);
    env.fogDensity = 0.011 * k ** 6;
    if (env.cinematic) env.cinematic.depthOfField = lens;
    env.shadowTarget.set(this.x, 0, this.z);
    env.shadowExtent = 18;
  }
  mark(dest: Point, enemy: boolean) {
    this.show.order({ x: dest.x, y: 0.06 + deck(dest.x, dest.z), z: dest.z }, enemy);
  }
  /** Lightning over the eastern hills when a raid sets out. */
  thunder() {
    if (!this.calm) this.storm = 0.7;
  }
  /** Everything a battle can bring on later. Building it behind the title keeps play even. */
  templates() {
    for (const side of [1, 2] as const) {
      for (const k of ["guard", "sage", "worker"] as const) if (side === 1 || k !== "worker") this.model(k, side);
      if (side === 1) for (const k of ["tower", "farm", "barracks"] as const) this.model(k, side);
    }
    return [...this.models.values(), ...this.aftermath.prepare(), this.sword, this.sleeve, this.foot];
  }
  private model(kind: Piece["kind"], side: number) {
    const key = kind + side;
    let m = this.models.get(key);
    if (!m) {
      m = kind === "guard" || kind === "sage" || kind === "worker" ? figure(kind, side) : structure(kind, side);
      this.models.set(key, m);
    }
    return m;
  }
  preview(at: Point, plan?: Plan, ok = false) {
    this.indicator.visible = !!plan;
    if (plan) this.indicator.setPosition(at.x, 0.15, at.z).setScale(radius[plan]);
    this.indicator.tint = ok ? 0xf3d290 : 0xff4116;
    if (this.ghost && this.ghost.plan !== plan) {
      this.scene.world3D.remove(this.ghost.root);
      this.ghost = undefined;
    }
    if (!plan) return;
    if (!this.ghost) {
      const model = this.model(plan, 1),
        root = this.scene.world3D.add(new Node3D()),
        body = root.add(new Mesh3D(model.geometry, model.material)),
        reach = root.add(new Mesh3D(this.hoop, this.rim));
      body.opacity = 0.84;
      body.castShadow = reach.castShadow = false;
      reach.visible = plan === "tower";
      reach.y = 0.1;
      reach.setScale(5.25 + 0.34);
      this.ghost = { root, body, reach, plan };
    }
    const { root, body, reach } = this.ghost;
    root.setPosition(at.x, 0, at.z);
    root.rotation.y = plan === "barracks" ? 0.39 : plan === "farm" ? -0.337 : 0.13;
    body.tint = ok ? 0xffe9c4 : 0xff5a48;
    body.glow = ok ? 0.25 : 0.4;
    reach.tint = ok ? 0xc99a62 : 0x8a2a20;
  }
  private actor(p: Piece) {
    const root = this.scene.world3D.add(new Node3D());
    const model = this.model(p.kind, p.side);
    const body = root.add(new Mesh3D(model.geometry, model.material));
    const disc = root.add(new Mesh3D(this.quad, EffectAtlas3D.standard().material));
    EffectAtlas3D.standard().apply(disc, "glow");
    disc.castShadow = disc.receiveShadow = false;
    disc.visible = p.unit;
    disc.y = 0.035;
    disc.setScale(1.75, 1, 1.75);
    disc.tint = p.side === 2 ? 0x9cc6f0 : 0xf0503c;
    disc.opacity = p.kind === "worker" ? 0.1 : 0.24;
    const ring = root.add(new Mesh3D(this.ring, this.rim));
    ring.castShadow = false;
    ring.setScale(p.unit ? 0.531 : p.r + 0.47);
    ring.y = 0.096;
    const actor: Actor = { scars: new Scars(), root, body, ring, disc, step: 0, legs: [] };
    if (p.unit) {
      root.setScale(p.kind === "worker" ? 0.98 : stature);
      for (const d of [-1, 1])
      {
        const leg = root.add(new Mesh3D(this.foot.geometry, this.foot.material)).setPosition(d * 0.119, 0, 0);
        // The mantle already throws the shadow these would add.
        leg.castShadow = false;
        actor.legs.push(leg);
      }
      if (p.kind === "guard") actor.arm = new SwordArm(body, this.sleeve, this.sword, this.arcs[p.side - 1]);
      if (p.kind === "guard" && p.id % 4 === 1) {
        // One Warden in four carries the company colours.
        if (!this.models.has("colours")) {
          const b = new Batch();
          b.beam(timber, new Vec3(-0.16, 0.8, -0.3), new Vec3(-0.22, 2.55, -0.36), 0.026, 6);
          b.dot(brass, -0.22, 2.6, -0.36, 0.05, 0.08, 0.05);
          this.models.set("colours", b.build());
        }
        const pole = this.models.get("colours")!;
        body.add(new Mesh3D(pole.geometry, pole.material));
        body
          .add(new Mesh3D(this.cloth, this.banners[p.side - 1]))
          .setPosition(-0.2, 2.05, -0.35)
          .setScale(0.92, 1.12, 1).rotation.y = 2.5;
      }
      if (p.kind === "worker")
        actor.load = root
          .add(new Mesh3D(this.pack, this.rim))
          .setPosition(0, 0.962, -0.319)
          .setScale(0.391, 0.247, 0.25);
    } else if (p.side && p.kind !== "farm") {
      const b = new Batch(),
        h = p.kind === "keep" ? 3.965 : p.kind === "tower" ? 3.052 : 2.449;
      const x = p.kind === "keep" ? -0.421 : p.kind === "tower" ? 0 : -1.053,
        z = p.kind === "keep" ? -0.655 : p.kind === "tower" ? 0 : -0.437;
      b.round(timber, x, h + 0.516, z, 0.037, 1.294, 1, 7);
      b.dot(brass, x, h + 1.168, z, 0.085);
      const poleKey = "mast" + p.kind;
      if (!this.models.has(poleKey)) this.models.set(poleKey, b.build());
      const pole = this.models.get(poleKey)!;
      body.add(new Mesh3D(pole.geometry, pole.material));
      body
        .add(new Mesh3D(this.cloth, this.banners[p.side - 1]))
        .setPosition(x, h + 0.504, z)
        .setScale(1.544, 1.293, 1);
    }
    if (!p.unit) {
      const offset = p.kind === "keep" ? 1.94 : p.kind === "mine" ? 1.48 : 1.13;
      const light = new PointLight3D(p.side === 2 ? 0x83b4ff : 0xff8f42, p.kind === "keep" ? 24 : 12, p.kind === "keep" ? 6.4 : 4.6);
      body.add(light).setPosition(p.kind === "mine" ? -0.92 : 0, 1.1, offset);
    }
    this.actors.set(p, actor);
    return actor;
  }
  update(dt: number, s: Realm, selection: Piece[], hover?: Piece) {
    const t = (this.clock += dt);
    this.land.update(t);
    this.show.calm = this.calm;
    if ((this.fireClock -= dt) <= 0) {
      this.fireClock = 0.105;
      for (const [i, lamp] of this.fires.entries()) {
        lamp.intensity = 14.5 + 1.7 * Math.sin(9 * t + i) + 1.4 * Math.sin(16 * t - i * 3);
      }
      for (const at of this.braziers)
        if (Math.abs(at.x - this.x) < 18 && Math.abs(at.z - this.z) < 13) this.show.flame(at, 0.42, 0.05);
    }
    if (this.storm > 0) {
      this.storm = Math.max(0, this.storm - dt);
      const u = 0.7 - this.storm,
        flash = Math.exp(-u * 14) + 0.75 * Math.exp(-(((u - 0.22) / 0.05) ** 2));
      this.scene.environment.ambientIntensity = 0.74 + flash * 1.5;
    }
    this.glide(dt);
    this.life.update(
      dt,
      t,
      this.x,
      this.z,
      s.pieces.filter((p) => p.side === 2 && p.unit && p.x < -1),
    );
    for (let i = 0; i < 13; i++)
      for (let j = 0; j <= 1; j++) {
        const u = i / 12,
          k = (i * 2 + j) * 3;
        this.cloth.positions[k + 2] = 0.161 * u * Math.sin(10 * u - t * 5);
        this.cloth.positions[k + 1] = j * 0.423 + 0.09 * u * Math.sin(7 * u - t * 4) - u * 0.091;
      }
    this.cloth.touch(false);
    this.aftermath.update(dt);
    this.flashes.update(dt);
    this.puff -= dt;
    this.plume -= dt;
    for (const p of s.pieces) {
      const a = this.actors.get(p) ?? this.actor(p);
      const walk = p.moving ? Math.sin(t * 13 + p.id) : 0;
      const reach = a.arm?.update(p.swing, s.time, walk) ?? 0;
      const lunge = a.arm ? reach * 0.08 : p.unit && p.cool > 0.67 ? 0.133 * Math.sin((p.cool - 0.67) * 12) : 0;
      a.root.setPosition(p.x, p.unit ? deck(p.x, p.z) : 0, p.z);
      if (p.unit) {
        const turn = heading(p) - a.root.rotation.y;
        a.root.rotation.y += Math.atan2(Math.sin(turn), Math.cos(turn)) * (dt > 0 ? 1 - Math.exp(-dt * 14) : 1);
      } else a.root.rotation.y = heading(p);
      a.body.glow = p === hover ? 0.22 : p.unit ? 0.05 : 0;
      if (p.unit) {
        a.body.z = reach * 0.09;
        a.body.y = -0.08 * reach + Math.abs(walk) * 0.081 + 0.019 * Math.cos(t * 3 + p.id);
        a.body.rotation.x = lunge + Math.abs(walk) * 0.088;
        a.body.rotation.z = 0.052 * walk;
        if (p.lastHit) {
          const age = s.time - p.lastHit.time;
          const kick = Math.sin(Math.PI * clamp(age / 0.213, 0, 1)) * 0.167;
          const bearing = p.lastHit.bearing - p.angle;
          a.body.rotation.x -= kick * Math.cos(bearing);
          a.body.rotation.z += kick * Math.sin(bearing);
        }
        if (p.moving && (a.step -= dt) <= 0) {
          a.step = p.charging ? 0.17 : 0.36;
          if (p.charging || p.id % 2) this.show.dust({ x: p.x, y: deck(p.x, p.z), z: p.z }, p.charging ? 0.62 : 0.4, 1, 0.25);
        }
        if (p.charging) a.body.rotation.x += 0.16;
        a.legs.forEach((m, j) => {
          const shift = j ? walk : -walk;
          m.z = 0.166 * shift + (j ? 0.17 : -0.041) * reach;
          m.y = Math.max(0, 0.122 * shift);
        });
        if (a.load) {
          a.load.visible = !!p.load;
          a.load.tint = p.load === "gold" ? 0xffc42c : 0x916140;
        }
      } else {
        a.body.scale.y = 0.126 + 0.874 * p.progress;
        a.body.staticShadow = p.progress === 1;
        if (a.smoke && this.puff <= 0 && p.hp < p.max * 0.66) {
          this.show.burn(p, p.r, p.kind === "keep" ? 2.7 : p.kind === "tower" ? 2 : 1.6, clamp((1 - p.hp / p.max - 0.25) / 0.6, 0.2, 1));
        }
        if (p.progress < 1 && this.puff <= 0) this.show.dust({ x: p.x, y: 0.3, z: p.z + p.r * 0.7 }, 0.6, 1, 0.9, 0xb7a18c);
        if (this.plume <= 0 && p.progress === 1 && (p.kind === "farm" || p.kind === "barracks" || p.kind === "keep"))
          this.show.chimney({
            x: p.x + 0.62,
            y: p.kind === "keep" ? 3.86 : p.kind === "farm" ? 2.283 : 2.566,
            z: p.z - 0.326,
          });
      }
      a.ring.visible = selection.includes(p) || hover === p;
      a.ring.tint = p.side === 2 ? 0x79bdf8 : p.side === 0 ? 0xffe07a : selection.includes(p) ? 0xe5bc74 : 0xffedd7;
    }
    if (this.puff <= 0) this.puff = 0.13;
    if (this.plume <= 0) this.plume = 0.42;
    for (const e of s.effects) {
      if (e.flight) {
        const { from, altitude, hit } = e.flight,
          arrow = altitude > 2;
        const start = new Vec3(from.x, altitude * (arrow ? 1 : stature) + deck(from.x, from.z), from.z);
        const m = this.scene.world3D.add(new Mesh3D(this.bolt, this.rim));
        if (arrow) m.setScale(0.03, 0.03, 0.34);
        else m.setScale(0.115);
        m.rotation.y = hit.bearing;
        m.tint = arrow ? 0xffd9a0 : e.color;
        m.glow = 1.8;
        m.castShadow = false;
        const side = hit.color === 0xff233a ? 1 : 2;
        if (arrow) this.show.loose(start, new Vec3(hit.target.x, 0, hit.target.z));
        else this.show.cast(start, side);
        this.orbs.push({ m, start, flight: e.flight, arrow, side });
      } else if (e.hit) {
        const hit = e.hit,
          p = hit.target,
          a = this.actors.get(p);
        if (!a) continue;
        const end = a.scars.strike(
          a.body,
          hit,
          a.root.rotation.y,
          p.unit ? this.cuts : this.fractures,
          this.onImpact ? (at) => this.onImpact!(hit, () => a.body.localToWorld(at)) : undefined,
        );
        if (p.unit) this.flashes.show(a.body, hit.zone);
        if (!p.unit) a.smoke = end;
        const spell = hit.damage > 18 && p.lastHit?.time === hit.time && hit.color !== 0;
        if (p.unit) this.show.clash(end, hit.bearing, hit.zone, p.side);
        else {
          this.show.splinter(end, hit.bearing);
          if (spell) this.show.kick(0.035, 0.16);
        }
      } else this.show.bless({ x: e.at.x, y: 0.72 + deck(e.at.x, e.at.z), z: e.at.z }, e.color, 7);
    }
    s.effects.length = 0;
    this.orbs = this.orbs.filter(({ m, start, flight, arrow, side }) => {
      const t = 1 - (flight.arrival - s.time) / travelTime;
      const { target: p, bearing, height, across } = flight.hit;
      if (t >= 1 || p.hp <= 0) {
        if (!arrow) this.show.burst(m.position, side);
        this.scene.world3D.remove(m);
        return false;
      }
      const dx = Math.sin(bearing),
        dz = Math.cos(bearing);
      const end = new Vec3(p.x + p.r * dx + across * dz, deck(p.x, p.z) + height * (p.unit ? stature : 1), p.z + p.r * dz - across * dx);
      m.position.copy(start).lerp(end, t);
      m.y += Math.sin(Math.PI * t) * (arrow ? 0.7 : 0.4);
      this.show.trail(m.position, side, arrow);
      return true;
    });
    for (const [p, a] of this.actors) {
      if (s.pieces.includes(p)) continue;
      this.actors.delete(p);
      a.scars.dispose();
      a.arm?.release();
      a.ring.visible = false;
      if (a.load) a.load.visible = false;
      if (p.hp > 0) {
        this.scene.world3D.remove(a.root);
        continue;
      }
      a.body.glow = 0;
      a.disc.visible = false;
      if (!p.unit) this.show.collapse(p, p.r);
      else {
        this.show.dust({ x: p.x, y: deck(p.x, p.z), z: p.z }, 0.9, 3, 0.6);
        if (a.arm) this.show.disarm(a.arm.sword, p.lastHit?.bearing ?? 0);
      }
      a.body.staticShadow = false;
      this.aftermath.drop(p, a.root, a.body, a.legs);
    }
    this.view(this.show.update(dt));
  }
  resetEffects() {
    this.aftermath.reset();
    this.flashes.update(1);
    for (const a of this.actors.values()) {
      a.scars.dispose();
      a.arm?.release();
      this.scene.world3D.remove(a.root);
    }
    this.actors.clear();
    this.show.reset();
    this.preview({ x: 0, z: 0 });
    for (const orb of this.orbs) this.scene.world3D.remove(orb.m);
    this.orbs = [];
  }
  dispose() {
    this.resetEffects();
    this.aftermath.dispose();
    this.flashes.dispose();
    this.cloth.dispose();
    for (const m of [...this.banners, ...this.arcs, this.cuts, this.fractures]) m.map?.dispose();
    for (const m of [
      ...this.scene.world3D.findAll(Mesh3D),
      ...this.models.values(),
      this.foot,
      this.sword,
      this.sleeve,
    ]) {
      // The effect sprites share one atlas and quad with every other scene.
      if (m.material === EffectAtlas3D.standard().material) continue;
      m.geometry.dispose();
      for (const map of ["map", "emissiveMap", "normalMap", "detailMap"] as const) m.material[map]?.dispose();
    }
    this.bolt.dispose();
    this.quad.dispose();
    this.hoop.dispose();
    this.pack.dispose();
  }
}

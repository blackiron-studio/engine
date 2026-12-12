import { HitFlash } from "./regions.ts";
import {
  Geometry3D as G,
  Material3D,
  Mesh3D,
  Node3D,
  PointLight3D,
  Vec3,
  SpriteEmitter3D,
  desktopQuality,
  cinematicPreset3D,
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
import { deck, woodland } from "./woodland.ts";
import { banner } from "./gothic.ts";
import { structure, figure, boots } from "./village.ts";
import { SwordArm, armSection, silverSword, arcMaterial } from "./warden.ts";
type Actor = {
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
export class March {
  x = -6.93;
  z = 0.969;
  zoom = 1;
  private clock = 0;
  private water: (t: number) => void;
  private models = new Map<string, Mesh3D>();
  private actors = new Map<Piece, Actor>();
  private ring = G.ring(1, 0.945, 76);
  private rim = new Material3D({ unlit: true });
  private cloth = flagCloth();
  private banners = [banner(1), banner(2)];
  private spark: SpriteEmitter3D;
  private mist: SpriteEmitter3D;
  private foot = boots();
  private sleeve = armSection();
  private sword = silverSword();
  private arcs = [arcMaterial(1), arcMaterial(2)];
  private pack = G.box();
  private marker: Mesh3D;
  private indicator: Mesh3D;
  private countdown = 0;
  private puff = 0;
  private embers: SpriteEmitter3D;
  private fog: SpriteEmitter3D;
  private fires: PointLight3D[] = [];
  private fireClock = 0;
  private bolt = G.sphere(1, 8, 6);
  private orbs: { m: Mesh3D; start: Vec3; flight: Flight }[] = [];
  readonly aftermath: Aftermath;
  private flashes = new HitFlash();
  onImpact?: (hit: Impact, position: () => Vec3) => void;
  private cuts = scarMaterial(false);
  private fractures = scarMaterial(true);
  private dust: SpriteEmitter3D;
  private impacts: SpriteEmitter3D;
  constructor(private scene: Scene3D) {
    const env = scene.environment,
      cam = scene.camera3D,
      w = scene.world3D;
    this.aftermath = new Aftermath(scene);
    this.dust = w.add(new SpriteEmitter3D(cam, 116, 0x806968, 42, "mist"));
    this.dust.acceleration.set(0.06, 0.68, 0.02);
    this.impacts = w.add(new SpriteEmitter3D(cam, 184, 0xffd294, 63, "spark"));
    this.impacts.stretch = 0.084;
    this.impacts.acceleration.set(0, -9, 0);
    cam.projection = "orthographic";
    this.view();
    Object.assign(env, {
      quality: desktopQuality(),
      cinematic: cinematicPreset3D("strategy"),
      fogColor: 0x777794,
      sunColor: 0xafc2eb,
      sunIntensity: 2.36,
      ambient: 0xb3b6cc,
      ambientIntensity: 0.55,
      groundColor: 0x755d68,
      shadowExtent: 18,
      shadowMapSize: 2048,
      shadowBias: 0.0006,
      contactOcclusion: 1.04,
      fogDensity: 0,
      exposure: 0.93,
      colorGrade: 0.34,
      // Keep stationary masonry on a fixed sample grid in WebGL HDR.
      temporalWeight: 0,
      screenBounce: 0,
      screenReflections: 0,
      lightShafts: 0,
    });
    env.sunDirection.set(-0.81, 1, -0.38);
    this.water = woodland(scene);
    this.embers = w.add(new SpriteEmitter3D(cam, 196, 0xff6532, 146, "spark"));
    this.embers.acceleration.set(0.34, 0.42, 0);
    this.fog = w.add(new SpriteEmitter3D(cam, 130, 0x768094, 85, "mist"));
    this.fog.acceleration.set(0.015, 0, 0.053);
    for (const z of [-5, 4])
      for (const x of [-2.89, 2.89])
        for (const d of [-1, 1]) {
          this.fires.push(w.add(new PointLight3D(0xff6424, 5, 3.54)).setPosition(x, 1.52, z + 1.14 * d));
        }
    this.spark = w.add(new SpriteEmitter3D(cam, 180, 0xff9446, 71));
    this.mist = w.add(new SpriteEmitter3D(cam, 68, 0x897574, 92, "mist"));
    this.mist.acceleration.set(0.25, 0.36, 0);
    this.marker = w.add(new Mesh3D(this.ring, this.rim));
    this.indicator = w.add(new Mesh3D(this.ring, this.rim));
    this.marker.castShadow = this.indicator.castShadow = false;
    this.marker.visible = this.indicator.visible = false;
  }
  get scale() {
    return 45 * this.zoom;
  }
  screen({ x, z }: Point, h = 0) {
    return { x: 640 + (x - this.x) * this.scale, y: 360 + ((z - this.z) * slope - h * rise) * this.scale };
  }
  ground(x: number, y: number) {
    return { x: this.x + (x - 640) / this.scale, z: this.z + (y - 360) / (slope * this.scale) };
  }
  view() {
    const cam = this.scene.camera3D;
    this.x = clamp(this.x, -20 + 9 / this.zoom, 20 - 9 / this.zoom);
    this.z = clamp(this.z, -12 + 6 / this.zoom, 12 - 5 / this.zoom);
    this.zoom = clamp(this.zoom, 0.87, 2.3);
    cam.orthoHeight = 720 / this.scale;
    cam.setPosition(this.x, 32 * slope, this.z + 32 * rise).lookAt(this.x, 0, this.z);
    this.scene.environment.shadowTarget.set(this.x, 0, this.z);
  }
  mark(dest: Point, enemy: boolean) {
    this.marker.setPosition(dest.x, 0.133 + deck(dest.x, dest.z), dest.z);
    this.marker.tint = enemy ? 0x92d6ff : 0xead8a6;
    this.countdown = 0.585;
  }
  preview(at: Point, plan?: Plan, ok = false) {
    this.indicator.visible = !!plan;
    if (plan) this.indicator.setPosition(at.x, 0.15, at.z).setScale(radius[plan]);
    this.indicator.tint = ok ? 0xf3d290 : 0xff4116;
  }
  private actor(p: Piece) {
    const root = this.scene.world3D.add(new Node3D());
    const key = p.kind + p.side;
    if (!this.models.has(key)) this.models.set(key, p.unit ? figure(p.kind, p.side) : structure(p.kind, p.side));
    const model = this.models.get(key)!;
    const body = root.add(new Mesh3D(model.geometry, model.material));
    const ring = root.add(new Mesh3D(this.ring, this.rim));
    ring.castShadow = false;
    ring.setScale(p.unit ? 0.531 : p.r + 0.47);
    ring.y = 0.096;
    const actor: Actor = { scars: new Scars(), root, body, ring, legs: [] };
    if (p.unit) {
      for (const d of [-1, 1])
        actor.legs.push(root.add(new Mesh3D(this.foot.geometry, this.foot.material)).setPosition(d * 0.119, 0, 0));
      if (p.kind === "guard") actor.arm = new SwordArm(body, this.sleeve, this.sword, this.arcs[p.side - 1]);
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
      const light = new PointLight3D(p.side === 2 ? 0x83aaff : 0xff5b21, p.kind === "keep" ? 10 : 5.2, 3.37);
      body.add(light).setPosition(p.kind === "mine" ? -0.92 : 0, 1.1, offset);
    }
    this.actors.set(p, actor);
    return actor;
  }
  update(dt: number, s: Realm, selection: Piece[], hover?: Piece) {
    const t = (this.clock += dt);
    this.water(t);
    if ((this.fireClock -= dt) <= 0) {
      this.fireClock = 0.162;
      for (const [i, lamp] of this.fires.entries()) {
        lamp.intensity = 6.9 + Math.sin(9 * t + i) + 0.84 * Math.sin(16 * t - i * 3);
        this.embers.emit(lamp.position, new Vec3(0.22, 0.6, 0), 2, 0.383, 1.29, 0.061);
      }
      const k = Math.floor(t * 6.14);
      this.fog.emit(
        new Vec3(this.x + Math.sin(k * 2.39) * 14, 0.46, this.z + Math.cos(k * 5.31) * 8),
        new Vec3(0.47, 0.02, 0.133),
        2,
        0.17,
        6.1,
        3.91,
      );
    }
    this.marker.visible = (this.countdown -= dt) > 0;
    if (this.marker.visible) this.marker.setScale(0.246 + this.countdown);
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
    for (const p of s.pieces) {
      const a = this.actors.get(p) ?? this.actor(p);
      const walk = p.moving ? Math.sin(t * 13 + p.id) : 0;
      const reach = a.arm?.update(p.swing, s.time, walk) ?? 0;
      const lunge = a.arm ? reach * 0.08 : p.unit && p.cool > 0.67 ? 0.133 * Math.sin((p.cool - 0.67) * 12) : 0;
      a.root.setPosition(p.x, p.unit ? deck(p.x, p.z) : 0, p.z);
      a.root.rotation.y = heading(p);
      a.body.glow = p === hover ? 0.22 : 0;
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
        if (a.smoke && this.puff <= 0 && p.hp < p.max * 0.66) {
          this.dust.emit(a.smoke, new Vec3(0.18, 0.92, 0), 3, 0.28, 1.51, 0.94);
          if (p.hp < p.max * 0.32) this.embers.emit(a.smoke, new Vec3(0.084, 0.63, 0), 4, 0.46, 0.86, 0.084);
        }
        if (this.puff <= 0 && p.progress === 1 && (p.kind === "farm" || p.kind === "barracks" || p.kind === "keep"))
          this.mist.emit(
            new Vec3(p.x + 0.62, p.kind === "keep" ? 3.86 : p.kind === "farm" ? 2.283 : 2.566, p.z - 0.326),
            new Vec3(0.22, 0.58, 0.04),
            1,
            0.13,
            2.1,
            0.51,
          );
      }
      a.ring.visible = selection.includes(p) || hover === p;
      a.ring.tint = p.side === 2 ? 0x79bdf8 : p.side === 0 ? 0xffe07a : selection.includes(p) ? 0xe5bc74 : 0xffedd7;
    }
    if (this.puff <= 0) this.puff = 0.29;
    for (const e of s.effects) {
      if (e.flight) {
        const { from, altitude } = e.flight;
        const m = this.scene.world3D.add(new Mesh3D(this.bolt, this.rim)).setScale(0.108);
        m.tint = e.color;
        m.glow = 1.6;
        m.castShadow = false;
        this.orbs.push({ m, start: new Vec3(from.x, altitude + deck(from.x, from.z), from.z), flight: e.flight });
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
        const recoil = new Vec3(Math.sin(hit.bearing) * 1.12, 1.58, Math.cos(hit.bearing) * 1.12);
        this.impacts.emit(end, recoil, hit.zone === "Shield" ? 13 : 7, 2.35, 0.28, 0.116);
        if (!p.unit || p.hp <= 0)
          this.dust.emit(end, new Vec3(0, 0.45, 0), p.unit ? 3 : 7, 0.91, 0.816, p.unit ? 0.56 : 0.91);
      } else
        this.spark.emit(
          new Vec3(e.at.x, 0.72 + deck(e.at.x, e.at.z), e.at.z),
          new Vec3(0, 1.54, 0),
          12,
          2.36,
          0.41,
          0.126,
        );
    }
    s.effects.length = 0;
    this.orbs = this.orbs.filter(({ m, start, flight }) => {
      const t = 1 - (flight.arrival - s.time) / travelTime;
      const { target: p, bearing, height, across } = flight.hit;
      if (t >= 1 || p.hp <= 0) {
        this.scene.world3D.remove(m);
        return false;
      }
      const dx = Math.sin(bearing),
        dz = Math.cos(bearing);
      const end = new Vec3(p.x + p.r * dx + across * dz, deck(p.x, p.z) + height, p.z + p.r * dz - across * dx);
      m.position.copy(start).lerp(end, t);
      m.y += Math.sin(Math.PI * t) * 0.49;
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
      if (!p.unit) this.dust.emit(new Vec3(p.x, 0.39, p.z), new Vec3(0, 1.24, 0), 28, 1.96, 1.16, 1.47);
      this.aftermath.drop(p, a.root, a.body, a.legs);
    }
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
    for (const m of [this.dust, this.impacts, this.spark, this.mist]) m.update(10);
    this.indicator.visible = false;
    this.marker.visible = false;
    this.countdown = 0;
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
      m.geometry.dispose();
      m.material.map?.dispose();
      m.material.emissiveMap?.dispose();
    }
    this.bolt.dispose();
    this.pack.dispose();
  }
}

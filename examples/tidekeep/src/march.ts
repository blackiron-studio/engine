import {
  Geometry3D as G,
  Material3D,
  Mesh3D,
  Node3D,
  Vec3,
  SpriteEmitter3D,
  desktopQuality,
  type Scene3D,
} from "@blackiron-studio/engine/three";
import { Batch, brass, flagCloth, timber } from "./craft.ts";
import { clamp, type Realm, type Piece, type Point, type Plan, radius } from "./realm.ts";
import { deck, woodland } from "./woodland.ts";
import { structure, figure, boots, colors } from "./village.ts";
type Actor = { root: Node3D; body: Mesh3D; legs: Mesh3D[]; load?: Mesh3D; ring: Mesh3D };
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
  private ring = G.ring(1, 0.907, 52);
  private rim = new Material3D({ unlit: true });
  private cloth = flagCloth();
  private spark: SpriteEmitter3D;
  private mist: SpriteEmitter3D;
  private foot = boots();
  private pack = G.box();
  private marker: Mesh3D;
  private indicator: Mesh3D;
  private countdown = 0;
  private puff = 0;
  private bolt = G.sphere(1, 8, 6);
  private orbs: { m: Mesh3D; start: Vec3; end: Vec3; t: number }[] = [];
  constructor(private scene: Scene3D) {
    const env = scene.environment,
      cam = scene.camera3D,
      w = scene.world3D;
    cam.projection = "orthographic";
    this.view();
    Object.assign(env, {
      quality: desktopQuality(),
      sunColor: 0xffe4bc,
      sunIntensity: 2.61,
      ambient: 0xe1ecff,
      ambientIntensity: 0.691,
      groundColor: 0x857186,
      shadowExtent: 18,
      shadowMapSize: 2048,
      shadowBias: 0.0006,
      contactOcclusion: 1.04,
      fogDensity: 0,
      exposure: 1,
      temporalWeight: 0.4,
      screenBounce: 0,
      screenReflections: 0,
      lightShafts: 0,
    });
    env.sunDirection.set(-0.65, 1, 0.41);
    this.water = woodland(scene);
    this.spark = w.add(new SpriteEmitter3D(cam, 180, 0xffd375, 71));
    this.mist = w.add(new SpriteEmitter3D(cam, 68, 0xaea195, 92, "mist"));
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
    this.zoom = clamp(this.zoom, 0.87, 1.66);
    cam.orthoHeight = 720 / this.scale;
    cam.setPosition(this.x, 32 * slope, this.z + 32 * rise).lookAt(this.x, 0, this.z);
    this.scene.environment.shadowTarget.set(this.x, 0, this.z);
  }
  mark(dest: Point, enemy: boolean) {
    this.marker.setPosition(dest.x, 0.133 + deck(dest.x, dest.z), dest.z);
    this.marker.tint = enemy ? 0xff5523 : 0xffe959;
    this.countdown = 0.585;
  }
  preview(at: Point, plan?: Plan, ok = false) {
    this.indicator.visible = !!plan;
    if (plan) this.indicator.setPosition(at.x, 0.15, at.z).setScale(radius[plan]);
    this.indicator.tint = ok ? 0x59ff70 : 0xff4116;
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
    const actor: Actor = { root, body, ring, legs: [] };
    if (p.unit) {
      for (const d of [-1, 1])
        actor.legs.push(root.add(new Mesh3D(this.foot.geometry, this.foot.material)).setPosition(d * 0.119, 0, 0));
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
        .add(new Mesh3D(this.cloth, new Material3D({ doubleSided: true, color: colors[p.side] })))
        .setPosition(x, h + 0.504, z)
        .setScale(1.544, 1.293, 1);
    }
    this.actors.set(p, actor);
    return actor;
  }
  update(dt: number, s: Realm, selection: Piece[], hover?: Piece) {
    const t = (this.clock += dt);
    this.water(t);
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
    for (const [p, a] of this.actors)
      if (!s.pieces.includes(p)) {
        a.root.parent?.remove(a.root);
        this.actors.delete(p);
      }
    this.puff -= dt;
    for (const p of s.pieces) {
      const a = this.actors.get(p) ?? this.actor(p);
      const walk = p.moving ? Math.sin(t * 13 + p.id) : 0;
      const lunge = p.unit && p.cool > 0.67 ? 0.133 * Math.sin((p.cool - 0.67) * 12) : 0;
      a.root.setPosition(p.x, p.unit ? deck(p.x, p.z) : 0, p.z);
      a.root.rotation.y = p.unit
        ? p.angle
        : p.kind === "keep"
          ? -0.165
          : p.kind === "barracks"
            ? 0.39
            : p.kind === "farm"
              ? -0.337
              : p.kind === "grove"
                ? 0.4
                : 0.13;
      a.body.glow = p.flash > 0 ? 0.98 : p === hover ? 0.22 : 0;
      if (p.unit) {
        a.body.y = Math.abs(walk) * 0.081 + 0.019 * Math.cos(t * 3 + p.id);
        a.body.rotation.x = lunge + Math.abs(walk) * 0.088;
        a.body.rotation.z = 0.052 * walk;
        a.legs.forEach((m, j) => {
          const shift = j ? walk : -walk;
          m.z = 0.166 * shift;
          m.y = Math.max(0, 0.122 * shift);
        });
        if (a.load) {
          a.load.visible = !!p.load;
          a.load.tint = p.load === "gold" ? 0xffc42c : 0x9a5c2c;
        }
      } else {
        a.body.scale.y = 0.126 + 0.874 * p.progress;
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
      a.ring.tint = p.side === 2 ? 0xff5436 : p.side === 0 ? 0xffe07a : selection.includes(p) ? 0x72ff45 : 0xffec94;
    }
    if (this.puff <= 0) this.puff = 0.29;
    for (const e of s.effects) {
      const end = new Vec3(e.at.x, 0.72 + deck(e.at.x, e.at.z), e.at.z);
      if (e.from) {
        const m = this.scene.world3D.add(new Mesh3D(this.bolt, this.rim)).setScale(0.145);
        m.tint = e.color;
        m.glow = 1.6;
        m.castShadow = false;
        const start = new Vec3(e.from.x, 1.51 + deck(e.from.x, e.from.z), e.from.z);
        this.orbs.push({ m, start, end, t: 0 });
      } else this.spark.emit(end, new Vec3(0, 1.54, 0), 12, 2.36, 0.41, 0.126);
    }
    s.effects.length = 0;
    this.orbs = this.orbs.filter((o) => {
      o.t += dt * 3.76;
      o.m.position.copy(o.start).lerp(o.end, o.t);
      o.m.y += Math.sin(Math.PI * o.t) * 0.491;
      if (o.t < 1) return true;
      this.scene.world3D.remove(o.m);
      this.spark.emit(o.end, new Vec3(0, 2, 0), 16, 2, 0.396, 0.17);
      return false;
    });
  }
  resetEffects() {
    this.marker.visible = false;
    this.countdown = 0;
    for (const orb of this.orbs) this.scene.world3D.remove(orb.m);
    this.orbs = [];
  }
  dispose() {
    for (const m of [...this.scene.world3D.findAll(Mesh3D), ...this.models.values(), this.foot]) {
      m.geometry.dispose();
      m.material.map?.dispose();
    }
    this.bolt.dispose();
    this.pack.dispose();
  }
}

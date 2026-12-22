// Everything that stands on the flags, drawn from back to front: props, the knight, the Hollow, the
// pieces they leave, and the marks of the fight. It reads the rules' state and never changes it.

import { Rng } from "@blackiron-studio/engine/core";
import { type DrawContext, type LightPool, Node2D, ParticleEmitter } from "@blackiron-studio/engine/scene";
import type { Mat } from "@blackiron-studio/engine/render";
import { ANGLES, FOE_CLIPS, PIECES } from "./art/foes.ts";
import { ARC_FRAMES, DUST_FRAMES, FLAME_FRAMES, HIT_FRAMES } from "./art/fx.ts";
import { type Air, LAMPS, TUFTS, type Tuft, tuftFrame } from "./courtyard.ts";
import { BLOWS, FOES, type Foe, type FoeKind, type GameEvent, RULES, type Side, type Vigil } from "./game.ts";
import { ARENA, BRAZIERS, DUMMY } from "./layout.ts";
import { mixColor } from "./hour.ts";

const PROPS: { name: string; x: number; y: number; flip?: boolean }[] = [
  { name: "statue", x: 262, y: 224 },
  { name: "statue", x: 804, y: 224, flip: true },
  { name: "column.broken", x: 40, y: 246 },
  { name: "column.tall", x: 1006, y: 250 },
  { name: "column.stub", x: 668, y: 219 },
  { name: "column.fallen", x: 890, y: 226 },
  { name: "rubble.1", x: 716, y: 218 },
  { name: "rubble.2", x: 770, y: 222, flip: true },
  { name: "rubble.0", x: 636, y: 226 },
  { name: "rubble.3", x: 946, y: 232 },
  { name: "rubble.0", x: 84, y: 222, flip: true },
  { name: "rubble.2", x: 1010, y: 344 },
  { name: "rubble.1", x: 22, y: 350, flip: true },
];

interface FoeView {
  flash: number;
  squash: number;
  /** Where each piece lies before the suit rises. */
  lie: { x: number; y: number; a: number }[];
  clip: string;
}
interface Bit {
  sprite: string;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  a: number;
  va: number;
  t: number;
  flip: boolean;
}
interface Mark {
  strip: string;
  frames: number;
  x: number;
  y: number;
  /** Depth it sorts at, and whether it lies on the floor. */
  depth: number;
  t: number;
  time: number;
  flip: boolean;
  glow: boolean;
  sx: number;
  rot: number;
}
interface Ghost {
  name: string;
  x: number;
  y: number;
  flip: boolean;
  t: number;
}

export interface Seen {
  /** Sprite, without its rim suffix. */
  name: string;
  x: number;
  y: number;
  lift: number;
  flip: boolean;
}

/** Fractions of a strip to a frame. */
const frameOf = (t: number, time: number, frames: number) => Math.min(frames - 1, Math.floor((t / time) * frames));

export class Stage extends Node2D {
  readonly foes = new Map<number, FoeView>();
  private bits: Bit[] = [];
  private marks: Mark[] = [];
  private ghosts: Ghost[] = [];
  private rng = new Rng(5);
  private clock = 0;
  private flash = 0;
  private squash = 0;
  private dummyT = 9;
  private dummySide = 1;
  private stepT = 0;
  private lastGhost = 0;
  /** Facing the player, for the title. */
  posing = false;
  readonly sparks: ParticleEmitter;
  readonly cold: ParticleEmitter;
  readonly crumbs: ParticleEmitter;
  readonly mend: ParticleEmitter;
  readonly cinders: ParticleEmitter[] = [];
  private order: { y: number; draw: (ctx: DrawContext) => void }[] = [];
  private fixed: { y: number; draw: (ctx: DrawContext) => void }[] = [];
  lights: LightPool | null = null;

  constructor(
    private air: Air,
    public state: Vigil,
  ) {
    super();
    this.sparks = new ParticleEmitter({ life: [0.18, 0.5], speed: [60, 260], gravity: 420, drag: 1.5, size: [1, 2.4], sizeEnd: 0.4, alpha: [1, 0.6], colors: [0xffffff, 0xffe9a8, 0xffb44a, 0xe8622a], additive: true, spread: 4, max: 260, seed: 3 });
    this.cold = new ParticleEmitter({ life: [0.3, 0.9], speed: [20, 170], gravity: -70, drag: 2.4, size: [1, 2.6], sizeEnd: 0.3, alpha: [1, 0], colors: [0xffffff, 0xb4fbff, 0x5fdcec, 0x2fa0c4], additive: true, spread: 9, max: 260, seed: 4 });
    this.crumbs = new ParticleEmitter({ life: [0.3, 0.7], speed: [20, 110], angle: [-2.9, -0.24], gravity: 360, size: [1, 2], alpha: [1, 0.7], colors: [0x8783a3, 0x666284, 0x494565], spread: 6, max: 160, seed: 6 });
    this.mend = new ParticleEmitter({ life: [0.5, 1.1], speed: [14, 60], angle: [-2.4, -0.7], gravity: -60, drag: 1, size: [1, 2.4], alpha: [1, 0], colors: [0xfff6cc, 0xffd36a, 0xff9e3c], additive: true, spread: 16, max: 120, seed: 8 });
    for (const e of [this.sparks, this.cold, this.crumbs, this.mend]) {
      e.emitting = false;
      this.add(e);
    }
    for (const [i, l] of LAMPS.entries())
      this.cinders.push(this.add(new ParticleEmitter({ rate: l.big ? 9 : 4, life: [0.7, 2], speed: [6, 26], angle: [-2.1, -1], gravity: -22, drag: 0.6, size: [1, 1.6], alpha: [1, 0], colors: [0xffe9a8, 0xff9e3c, 0xe8622a], additive: true, spread: l.big ? 8 : 4, max: 40, seed: 20 + i }, l.x, l.y - 6)));

    for (const p of PROPS)
      this.fixed.push({ y: p.y, draw: (ctx) => {
        ctx.sprite(p.name, p.x, p.y, { flipX: p.flip });
        this.air.solids.push({ name: p.name, x: p.x, y: p.y, flip: !!p.flip, sx: 1, sy: 1 });
      } });
    for (const [i, b] of BRAZIERS.entries())
      this.fixed.push({ y: b.y, draw: (ctx) => {
        ctx.sprite("brazier", b.x, b.y);
        this.air.solids.push({ name: "brazier", x: b.x, y: b.y, flip: false, sx: 1, sy: 1 });
        const k = this.air.hour.fire;
        if (k > 0.12) this.air.glow(ctx, `blaze.${Math.floor(this.air.t * 12 + i * 4) % FLAME_FRAMES}`, b.x, b.y - 28, { sx: Math.min(1, k * 1.2), sy: Math.min(1, k * 1.2) });
      } });
    for (const t of TUFTS) this.fixed.push({ y: t.y, draw: (ctx) => ctx.sprite(tuftFrame(this.air, t, this.brush(t)), t.x, t.y) });
    this.fixed.sort((a, b) => a.y - b.y);
  }

  /** Grass leans away from feet. */
  private brush(t: Tuft): number {
    const k = this.state.knight;
    const dx = t.x - k.x;
    return Math.abs(dx) < 16 && Math.abs(t.y - k.y) < 9 ? Math.sign(dx || 1) * 1.2 : 0;
  }

  /** A new night: forget the last one's leavings. */
  reset(state: Vigil): void {
    this.state = state;
    this.foes.clear();
    this.bits = [];
    this.marks = [];
    this.ghosts = [];
    this.flash = this.squash = 0;
  }

  private mark(strip: string, frames: number, x: number, y: number, depth: number, time: number, o: Partial<Mark> = {}): void {
    this.marks.push({ strip, frames, x, y, depth, t: 0, time, flip: false, glow: true, sx: 1, rot: 0, ...o });
  }
  dust(x: number, y: number, flip = false): void {
    this.mark("dust", DUST_FRAMES, x, y + 1, y + 1, 0.42, { glow: false, flip });
  }

  /** Show what just happened. */
  play(e: GameEvent): void {
    const L = this.lights;
    switch (e.kind) {
      case "swing": {
        const f = e.face;
        const flip = f < 0;
        if (e.blow === 0) this.mark("arc.down", ARC_FRAMES, e.x + f * 16, e.y - 34, e.y + 6, 0.2, { flip, t: -0.05 });
        else if (e.blow === 1) this.mark("lance", ARC_FRAMES, e.x + f * 8, e.y - 41, e.y + 6, 0.2, { flip, t: -0.05 });
        else this.mark("arc.great", ARC_FRAMES, e.x + f * 14, e.y - 42, e.y + 6, 0.26, { flip, t: -0.14 });
        this.squash = -0.06;
        this.dust(e.x - f * 14, e.y, flip);
        break;
      }
      case "hit": {
        const v = this.foes.get(e.foe);
        if (v) {
          v.flash = 0.03;
          v.squash = 0.16;
        }
        const h = e.y - 38;
        this.mark("hit", HIT_FRAMES, e.x - e.face * 4, h + this.rng.range(-6, 6), e.y + 8, e.blow === 2 ? 0.26 : 0.2, { rot: this.rng.int(0, 3) * (Math.PI / 2) });
        this.sparks.burst(e.blow === 2 ? 22 : 12, e.x, h);
        this.cold.burst(e.damage > 1 ? 9 : 4, e.x, h);
        L?.flash(e.x, h, 0, { color: 0xffd9a0, radius: e.blow === 2 ? 130 : 95, life: 0.16, intensity: 1.1 });
        break;
      }
      case "slain": {
        this.shatter(e.foe, e.x, e.y, e.face);
        this.cold.burst(34, e.x, e.y - 34);
        this.mark("ghost", FLAME_FRAMES, e.x, e.y - 20, e.y + 2, 0.7);
        L?.flash(e.x, e.y - 34, 0, { color: e.foe === "warden" ? 0xff8a5a : 0x7fe8ff, radius: e.foe === "warden" ? 320 : 170, life: e.foe === "warden" ? 0.9 : 0.5, intensity: 1.2 });
        this.dust(e.x - 8, e.y);
        this.dust(e.x + 10, e.y, true);
        break;
      }
      case "dummy": {
        this.dummyT = 0;
        this.dummySide = e.face;
        this.mark("hit", HIT_FRAMES, e.x, e.y - 34, e.y + 6, 0.2);
        this.crumbs.burst(10, e.x, e.y - 30);
        break;
      }
      case "foeSwing": {
        const flip = e.face < 0;
        if (e.heavy) {
          this.mark("arc.hot", ARC_FRAMES, e.x + e.face * 24, e.y - 62, e.y + 6, 0.3, { flip });
          this.mark("shock", 5, e.x + e.face * 34, e.y, -1, 0.42, { t: -0.06 });
          this.crumbs.burst(26, e.x + e.face * 40, e.y);
          this.sparks.burst(20, e.x + e.face * 44, e.y - 4);
          L?.flash(e.x + e.face * 34, e.y - 10, 0, { color: 0xff7a40, radius: 240, life: 0.4, intensity: 1.2 });
          for (const q of [-30, 0, 30]) this.dust(e.x + e.face * 34 + q, e.y + 4, q > 0);
        } else if (e.type === "lancer") this.mark("lance.cold", ARC_FRAMES, e.x + e.face * 26, e.y - 32, e.y + 6, 0.24, { flip });
        else if (e.type === "warden") this.mark("arc.hot", ARC_FRAMES, e.x + e.face * 22, e.y - 58, e.y + 6, 0.26, { flip });
        else this.mark("arc.cold", ARC_FRAMES, e.x + e.face * 18, e.y - 34, e.y + 6, 0.22, { flip });
        this.dust(e.x - e.face * 12, e.y, flip);
        break;
      }
      case "block": {
        this.sparks.burst(14, e.x, e.y - 30);
        this.mark("hit", HIT_FRAMES, e.x, e.y - 30, e.y + 8, 0.16);
        this.squash = 0.08;
        L?.flash(e.x, e.y - 30, 0, { color: 0xffc070, radius: 80, life: 0.14 });
        this.dust(e.x - e.face * 26, e.y, e.face < 0);
        break;
      }
      case "parry": {
        this.sparks.burst(30, e.x, e.y - 32);
        this.cold.burst(14, e.x, e.y - 32);
        this.mark("parry", HIT_FRAMES, e.x, e.y - 32, e.y + 9, 0.3);
        this.flash = 0.06;
        L?.flash(e.x, e.y - 32, 0, { color: 0xc8f8ff, radius: 240, life: 0.32, intensity: 1.3 });
        break;
      }
      case "broken":
        this.sparks.burst(24, e.x, e.y - 30);
        this.crumbs.burst(10, e.x, e.y - 20);
        break;
      case "hurt":
        this.flash = 0.04;
        this.squash = 0.12;
        this.mark("hit", HIT_FRAMES, e.x, e.y - 34, e.y + 8, 0.2);
        L?.flash(e.x, e.y - 34, 0, { color: 0xff5040, radius: 110, life: 0.22, intensity: 0.7 });
        break;
      case "dash":
        this.dust(e.x, e.y);
        this.lastGhost = 0;
        break;
      case "rise": {
        const rng = this.rng;
        const f = this.state.foes.find((o) => o.id === e.foe);
        const kind = f?.kind ?? "husk";
        this.foes.set(e.foe, { flash: 0, squash: 0, clip: "", lie: PIECES[kind].map(() => ({ x: rng.range(-34, 34), y: rng.range(-9, 11), a: rng.int(1, ANGLES - 1) })) });
        this.cold.burst(18, e.x, e.y - 4);
        L?.flash(e.x, e.y - 14, 0, { color: 0x5fdcec, radius: 110, life: 1, intensity: 0.9, curve: "smooth" });
        break;
      }
      case "ember":
        this.mend.burst(10, e.x, e.y - 8);
        break;
      case "mend":
        this.mend.burst(34, e.x, e.y - 20);
        L?.flash(e.x, e.y - 24, 0, { color: 0xffc060, radius: 170, life: 0.6, curve: "smooth" });
        break;
    }
  }

  /** A suit comes apart: every piece is thrown on its own. */
  private shatter(kind: FoeKind, x: number, y: number, face: Side): void {
    const rng = this.rng;
    for (const p of PIECES[kind]) {
      this.bits.push({ sprite: `${kind}.piece.${p.name}`, x: x + p.x * -face, y: y + rng.range(-7, 9), z: p.y, vx: face * rng.range(30, 150) + rng.range(-40, 40), vy: rng.range(-16, 16), vz: rng.range(60, 210) * (p.name === "helm" ? 1.3 : 1), a: rng.int(0, ANGLES - 1), va: rng.range(-16, 16), t: 0, flip: face > 0 });
    }
    if (this.bits.length > 72) this.bits.splice(0, this.bits.length - 72);
  }

  override update(dt: number): void {
    this.clock += dt;
    this.flash = Math.max(0, this.flash - dt);
    this.squash *= Math.max(0, 1 - dt * 13);
    this.dummyT += dt;
    for (const v of this.foes.values()) {
      v.flash = Math.max(0, v.flash - dt);
      v.squash *= Math.max(0, 1 - dt * 12);
    }
    for (const id of [...this.foes.keys()]) if (!this.state.foes.some((f) => f.id === id)) this.foes.delete(id);
    for (const m of this.marks) m.t += dt;
    this.marks = this.marks.filter((m) => m.t < m.time);
    for (const g of this.ghosts) g.t += dt;
    this.ghosts = this.ghosts.filter((g) => g.t < 0.24);
    for (const b of this.bits) {
      b.t += dt;
      if (b.z > 0 || b.vz > 0) {
        b.x += b.vx * dt;
        b.y = Math.max(ARENA.y0 - 8, Math.min(ARENA.y1 + 12, b.y + b.vy * dt));
        b.vz -= 620 * dt;
        b.z += b.vz * dt;
        b.a += b.va * dt;
        if (b.z <= 0) {
          b.z = 0;
          if (b.vz < -90) {
            b.vz *= -0.38;
            b.vx *= 0.55;
            b.va *= 0.5;
          } else b.vz = b.vx = b.vy = b.va = 0;
        }
      }
    }
    this.bits = this.bits.filter((b) => b.t < 5);
    for (const c of this.cinders) c.emitting = this.air.hour.fire > 0.4;
    const k = this.state.knight;
    // Afterimages and footfalls.
    if (k.act === "dash" || (k.act === "blow" && k.t < BLOWS[k.blow].to)) {
      this.lastGhost -= dt;
      if (this.lastGhost <= 0) {
        const s = this.knight();
        this.ghosts.push({ name: s.name, x: s.x, y: s.y - s.lift, flip: s.flip, t: 0 });
        this.lastGhost = 0.035;
      }
    }
    if (k.moving && k.act === "free") {
      this.stepT += dt;
      if (this.stepT > 0.24) {
        this.stepT = 0;
        this.dust(k.x - k.face * 8, k.y, k.face < 0);
      }
    } else this.stepT = 0.18;
    for (const f of this.state.foes) if (f.act !== "rise") this.lights?.track(f.id, f.x + f.face * 6, f.y - (f.kind === "warden" ? 76 : 48), 0, { color: f.kind === "warden" ? 0xff7a4a : 0x62d8f0, radius: f.kind === "warden" ? 130 : 64, intensity: f.act === "wind" ? 0.95 : 0.5, fade: 0.2 });
    this.lights?.track("knight", k.x, k.y - 34, 0, { color: 0xffdcc0, radius: 125, intensity: 0.62 });
  }

  /** Which drawing of the knight fits the moment. */
  knight(): Seen {
    const k = this.state.knight;
    const breath = Math.floor(this.clock * 1.7) % 2 === 1;
    let name = breath ? "3b" : "3";
    let lift = 0;
    let dx = 0;
    if (this.posing && k.act === "free") name = breath ? "0b" : "0";
    else if (k.act === "free" && k.moving) {
      const i = Math.floor(this.clock * 9) % 4;
      name = ["7", "3", "7m", "3"][i];
      lift = i % 2 ? 2 : 0;
    } else if (k.act === "blow") {
      if (k.blow === 0) name = k.t < 0.055 ? "8" : "9";
      else if (k.blow === 1) {
        name = k.t < 0.045 ? "12" : "10";
        dx = k.t < 0.045 ? -3 : k.t < 0.2 ? 5 : 2;
      } else {
        name = k.t < 0.15 ? "14" : "9";
        lift = k.t < 0.15 ? Math.round(Math.sin((k.t / 0.15) * Math.PI) * 9) : 0;
      }
    } else if (k.act === "dash") name = "7";
    else if (k.act === "guard") name = breath ? "12b" : "12";
    else if (k.act === "hurt") {
      name = "13";
      lift = Math.round(Math.sin(Math.min(1, k.t / 0.26) * Math.PI) * 8);
    } else if (k.act === "broken") {
      name = "13";
      dx = Math.round(Math.sin(k.t * 30) * 1.4);
    } else if (k.act === "take") name = "15";
    else if (k.act === "down") {
      name = k.t < 0.5 ? "13" : "15";
      lift = k.t < 0.5 ? Math.round(Math.sin((k.t / 0.5) * Math.PI) * 12) : 0;
    } else if (k.act === "cheer") {
      name = breath ? "14b" : "14";
      lift = k.t < 1.6 ? Math.round(Math.abs(Math.sin(k.t * 5.2)) * 7) : 0;
    }
    return { name: `hero.${name}`, x: Math.round(k.x + dx * k.face), y: Math.round(k.y), lift, flip: k.face < 0 };
  }

  private foe(f: Foe): Seen {
    const s = FOES[f.kind];
    const at = (clip: string, i: number) => `${f.kind}.${clip}.${Math.max(0, Math.min(FOE_CLIPS[clip] - 1, i))}`;
    let name: string;
    const t = this.clock + f.id * 0.37;
    switch (f.act) {
      case "wind": {
        const p = f.t / (f.heavy ? 1.05 : s.wind);
        name = f.heavy ? at("slam", p < 0.3 ? 0 : 1) : at("wind", p < 0.18 ? 0 : p < 0.5 ? 1 : 2);
        break;
      }
      case "strike":
        name = f.heavy ? at("slammed", 0) : at("strike", f.t < 0.06 ? 0 : 1);
        break;
      case "recover":
        name = f.heavy && f.t < 0.5 ? at("slammed", 0) : f.t < 0.16 ? at("strike", 1) : at("recover", 0);
        break;
      case "stagger":
        name = at("stagger", Math.floor(t * 3) % 2);
        break;
      case "hurt":
        name = at("hurt", 0);
        break;
      default:
        name = f.moving ? at("walk", Math.floor(t * (f.kind === "warden" ? 6 : 8)) % 6) : at("idle", Math.floor(t * 4) % 4);
    }
    // A tremble as it holds the blow back.
    const shake = f.act === "wind" && f.t > s.wind * 0.5 ? (Math.floor(f.t * 40) % 2 ? 1 : 0) : 0;
    return { name, x: Math.round(f.x) + shake, y: Math.round(f.y), lift: 0, flip: f.face < 0 };
  }

  /** Light from each side of a point on the floor, to colour the rims. */
  private sides(x: number, y: number): { left: number; right: number; near: (typeof LAMPS)[number] | null; k: number } {
    let left = 0;
    let right = 0;
    let near: (typeof LAMPS)[number] | null = null;
    let best = 0;
    for (const l of LAMPS) {
      const d = Math.hypot(l.x - x, (l.ground - y) * 1.3);
      const k = Math.max(0, 1 - d / (l.big ? 210 : 170)) * this.air.level(l);
      if (k <= 0) continue;
      if (l.x < x) left += k;
      else right += k;
      if (k > best) {
        best = k;
        near = l;
      }
    }
    return { left, right, near, k: best };
  }

  /** Shadows on the flags: one soft patch at the feet, one thrown by the nearest fire and one by the moon. */
  private shadow(ctx: DrawContext, s: Seen, wide: number): void {
    const root = [...ctx.transform] as Mat;
    const a = ctx.alpha;
    const { near, k } = this.sides(s.x, s.y);
    const cast = (kx: number, ky: number, alpha: number) => {
      if (alpha < 0.03) return;
      ctx.setTransform([root[0], root[1], root[0] * -kx, root[3] * -ky, root[0] * s.x + root[4], root[3] * (s.y - 1) + root[5]], a);
      ctx.sprite(s.name, 0, 0, { flipX: s.flip, tint: 0x070412, alpha, material: { kind: "silhouette" } });
      ctx.setTransform(root, a);
    };
    cast(-0.5, 0.3, 0.26 * (1 - this.air.hour.dawn * 0.4));
    if (near) {
      const dx = s.x - near.x;
      const dy = (s.y - near.ground) * 1.3;
      const d = Math.hypot(dx, dy) || 1;
      cast((dx / d) * 0.95, Math.max(-0.42, Math.min(0.5, (dy / d) * 0.6 + 0.08)), Math.min(0.42, k * 0.62));
    }
    const lift = Math.max(0.6, 1 - s.lift / 40);
    ctx.sprite("shade", s.x, s.y, { sx: wide * lift, sy: wide * lift });
  }

  private figure(ctx: DrawContext, s: Seen, squash: number, flash: number, rim: { l: number; r: number; k: number } | null): void {
    const sx = 1 + squash;
    const sy = 1 - squash;
    const y = s.y - s.lift;
    ctx.sprite(s.name, s.x, y, { flipX: s.flip, sx, sy, material: flash > 0 ? { kind: "flash", p0: 0.55 } : null });
    this.air.solids.push({ name: s.name, x: s.x, y, flip: s.flip, sx, sy });
    const { left, right } = this.sides(s.x, s.y);
    const moon = this.air.hour.moon;
    // The sprite's own left is the screen's right once it is mirrored.
    const lit = (screenLeft: boolean) => {
      const f = Math.min(1, (screenLeft ? left : right) * 1.5);
      return { tint: rim ? (screenLeft ? rim.l : rim.r) : mixColor(moon, 0xffa050, Math.min(1, f * 1.6)), alpha: rim ? rim.k : Math.min(0.8, (screenLeft ? 0.12 : 0.34) + f * 0.6) };
    };
    for (const side of ["l", "r"] as const) {
      const c = lit((side === "l") !== s.flip);
      const o = { flipX: s.flip, sx, sy, tint: c.tint, alpha: c.alpha, additive: true };
      if (rim) this.air.glow(ctx, `${s.name}.${side}`, s.x, y, o);
      else ctx.sprite(`${s.name}.${side}`, s.x, y, o);
    }
  }

  /** A suit before it stands: pieces on the ground that rattle, then fly to their places. */
  private rising(ctx: DrawContext, f: Foe, v: FoeView): void {
    const time = f.kind === "warden" ? 1.9 : 1.15;
    const p = Math.min(1, f.t / time);
    const kx = f.face;
    PIECES[f.kind].forEach((piece, i) => {
      const lie = v.lie[i];
      const start = 0.28 + (i / PIECES[f.kind].length) * 0.34;
      const q = Math.max(0, Math.min(1, (p - start) / 0.3));
      const e = q * q * (3 - 2 * q);
      const rattle = q <= 0 && p > 0.1 ? Math.round(Math.sin(f.t * 55 + i * 2)) : 0;
      const x = Math.round(f.x + (lie.x + (piece.x - lie.x) * e) * kx + rattle);
      const y = Math.round(f.y + lie.y * (1 - e) - 3 - (piece.y - 3) * e - Math.sin(q * Math.PI) * 14);
      const a = Math.round(lie.a * (1 - e)) % ANGLES;
      const name = `${f.kind}.piece.${piece.name}.${a}`;
      ctx.sprite(name, x, y, { flipX: kx < 0, alpha: Math.min(1, p * 9) });
      this.air.solids.push({ name, x, y, flip: kx < 0, sx: 1, sy: 1 });
    });
    const big = f.kind === "warden";
    this.air.glow(ctx, `${big ? "blaze" : "ghost"}.${Math.floor(this.clock * 14 + f.id) % FLAME_FRAMES}`, f.x, f.y - 2 - p * (big ? 46 : 26), { alpha: Math.min(1, Math.sin(p * Math.PI) * 1.4) });
  }

  private drawFoe(ctx: DrawContext, f: Foe): void {
    const v = this.foes.get(f.id);
    if (!v) return;
    if (f.act === "rise") {
      this.rising(ctx, f, v);
      return;
    }
    const s = this.foe(f);
    const big = f.kind === "warden";
    const head = f.y - (big ? 88 : 54);
    const time = f.heavy ? 1.05 : FOES[f.kind].wind;
    const near = f.act === "wind" ? Math.max(0, (f.t / time - 0.35) / 0.65) : 0;
    const hue = f.heavy ? 0xff3a28 : 0x9ff6ff;
    const pulse = 0.5 + 0.5 * Math.sin(f.t * 34);
    // How far the pose throws the helm forward.
    const lean = f.act === "strike" || (f.act === "recover" && f.heavy && f.t < 0.5) ? 1 : f.act === "recover" ? 0.7 : f.act === "stagger" || f.act === "hurt" ? -0.5 : f.act === "wind" ? -0.25 : 0;
    // Ghost fire burns where a head would be, and shows past the helm.
    this.air.glow(ctx, `${big ? "blaze" : "ghost"}.${Math.floor(this.clock * 12 + f.id * 3) % FLAME_FRAMES}`, f.x - f.face * ((big ? 10 : 7) - lean * (big ? 34 : 20)), head + (big ? 6 : 2) + Math.abs(lean) * (big ? 22 : 12), { alpha: 0.92 });
    this.figure(ctx, s, v.squash, v.flash, near > 0 ? { l: hue, r: hue, k: near * (0.6 + pulse * 0.4) } : null);
    if (near > 0.35) {
      // The glint that says: now.
      const g = (near - 0.35) / 0.65;
      const gx = f.x - f.face * (f.kind === "lancer" ? 24 : big ? 26 : 8);
      const gy = f.y - (f.kind === "lancer" ? 34 : big ? 124 : 62);
      this.air.glow(ctx, `hit.${g < 0.35 ? 2 : 1}`, gx, gy, { tint: hue, alpha: 0.4 + g * 0.6 });
    }
    if (f.act === "stagger") {
      for (let i = 0; i < 3; i++) {
        const a = this.clock * 5 + (i / 3) * Math.PI * 2;
        this.air.glow(ctx, "star", f.x + Math.cos(a) * (big ? 26 : 16), head - 18 + Math.sin(a) * 4);
      }
    }
    if (!big && f.life < FOES[f.kind].life) {
      const w = 22;
      ctx.rect(Math.round(f.x) - w / 2 - 1, f.y + 7, w + 2, 4, 0x0d0916, 0.85);
      ctx.rect(Math.round(f.x) - w / 2, f.y + 8, Math.max(1, Math.round((w * f.life) / FOES[f.kind].life)), 2, 0x7fe8f8);
    }
  }

  private drawKnight(ctx: DrawContext): void {
    const k = this.state.knight;
    const s = this.knight();
    // Blink while nothing can touch him, but never vanish.
    const safe = k.safe > 0 && k.act !== "dash" && k.act !== "hurt" && Math.floor(this.clock * 14) % 2 === 0;
    if (safe) {
      ctx.sprite(s.name, s.x, s.y - s.lift, { flipX: s.flip, alpha: 0.45 });
      return;
    }
    this.figure(ctx, s, this.squash, this.flash, k.act === "guard" && k.guardT < RULES.parry ? { l: 0xfff0c0, r: 0xfff0c0, k: 0.9 } : null);
  }

  override render(ctx: DrawContext): void {
    const { air, state } = this;
    const k = state.knight;
    // Marks that lie on the floor, then every shadow, then what stands.
    for (const m of this.marks) if (m.depth < 0 && m.t >= 0) this.drawMark(ctx, m);
    const x0 = air.left - 90;
    const x1 = air.left + air.w + 90;
    for (const b of BRAZIERS) this.shadow(ctx, { name: "brazier", x: b.x, y: b.y, lift: 0, flip: false }, 0.9);
    for (const p of PROPS) if (p.x > x0 && p.x < x1) this.shadow(ctx, { name: p.name, x: p.x, y: p.y, lift: 0, flip: !!p.flip }, 1.1);
    const hang = this.dummyT < 1.1 ? Math.sin(this.dummyT * 17) * Math.exp(-this.dummyT * 3.4) * 2.4 * this.dummySide : 0;
    const dummy: Seen = { name: `dummy.${2 + Math.max(-2, Math.min(2, Math.round(hang)))}`, x: DUMMY.x, y: DUMMY.y, lift: 0, flip: false };
    this.shadow(ctx, dummy, 0.8);
    for (const b of this.bits) ctx.sprite("shade", Math.round(b.x), Math.round(b.y) + 2, { sx: 0.4, sy: 0.4, alpha: Math.min(1, 5 - b.t) });
    for (const e of state.embers) ctx.sprite("shade", e.x, e.y, { sx: 0.4, sy: 0.4 });
    for (const f of state.foes) if (f.act !== "rise") this.shadow(ctx, this.foe(f), f.kind === "warden" ? 1.7 : 1);
    this.shadow(ctx, this.knight(), 1);

    const order = this.order;
    order.length = 0;
    for (const b of this.bits) order.push({ y: b.y, draw: () => {
      const a = ((Math.round(b.a) % ANGLES) + ANGLES) % ANGLES;
      const gone = Math.max(0, b.t - 4.2) / 0.8;
      ctx.sprite(`${b.sprite}.${a}`, Math.round(b.x), Math.round(b.y - b.z) - 4, { flipX: b.flip, material: gone > 0 ? { kind: "dissolve", p0: gone } : null, tint: gone > 0 ? 0x7fe8ff : 0xffffff });
    } });
    order.push({ y: dummy.y, draw: () => {
      ctx.sprite(dummy.name, dummy.x, dummy.y, { material: this.dummyT < 0.06 ? { kind: "flash", p0: 0.8 } : null });
      air.solids.push({ name: dummy.name, x: dummy.x, y: dummy.y, flip: false, sx: 1, sy: 1 });
    } });
    for (const e of state.embers) order.push({ y: e.y, draw: () => {
      const bob = Math.round(Math.sin(e.t * 3) * 2) + 4;
      air.glow(ctx, `ember.${Math.floor(this.clock * 9) % 6}`, e.x, e.y - bob);
      air.glow(ctx, "__blob", e.x, e.y - bob - 4, { sx: 0.7, sy: 0.7, tint: 0xff9a40, alpha: 0.5, additive: true });
      this.lights?.track(`e${e.id}`, e.x, e.y - 8, 0, { color: 0xffa050, radius: 70, intensity: 0.8 });
    } });
    for (const f of state.foes) order.push({ y: f.y, draw: () => this.drawFoe(ctx, f) });
    for (const g of this.ghosts) order.push({ y: k.y - 0.5, draw: () => ctx.sprite(g.name, g.x, g.y, { flipX: g.flip, tint: k.act === "dash" ? 0x6fb8d8 : 0xffa860, alpha: 0.42 * (1 - g.t / 0.24), material: { kind: "silhouette" }, additive: true }) });
    order.push({ y: k.y, draw: () => this.drawKnight(ctx) });
    for (const m of this.marks) if (m.depth >= 0 && m.t >= 0) order.push({ y: m.depth, draw: () => this.drawMark(ctx, m) });
    order.sort((a, b) => a.y - b.y);
    // Merge with the props and grass, which are sorted once.
    let i = 0;
    for (const o of order) {
      while (i < this.fixed.length && this.fixed[i].y <= o.y) this.fixed[i++].draw(ctx);
      o.draw(ctx);
    }
    while (i < this.fixed.length) this.fixed[i++].draw(ctx);
  }

  private drawMark(ctx: DrawContext, m: Mark): void {
    const name = `${m.strip}.${frameOf(m.t, m.time, m.frames)}`;
    const o = { flipX: m.flip, sx: m.sx, rot: m.rot };
    if (m.glow) this.air.glow(ctx, name, m.x, m.y, o);
    else ctx.sprite(name, m.x, m.y, o);
  }
}

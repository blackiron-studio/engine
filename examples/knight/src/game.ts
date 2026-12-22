// The rules of the vigil, with no engine in sight: five bells, each calling more of the Hollow into
// the courtyard, and one knight with a sword, a shield and a quick step. Everything is measured in
// art pixels and seconds. The scene calls `step` and plays what `events` reports.

import { ARENA, BRAZIERS, DUMMY, GATE_X } from "./layout.ts";

export type FoeKind = "husk" | "lancer" | "warden";
export type Side = -1 | 1;

export interface Input {
  /** Move, each axis -1 to 1. */
  x: number;
  y: number;
  guard: boolean;
  /** True on the step the button went down. */
  attack: boolean;
  dash: boolean;
  take: boolean;
}
export const noInput = (): Input => ({ x: 0, y: 0, guard: false, attack: false, dash: false, take: false });

export interface Blow {
  time: number;
  /** The window in which it lands. */
  from: number;
  to: number;
  reach: number;
  damage: number;
  lunge: number;
}
/** The three cuts of the combo: down, thrust, great. */
export const BLOWS: readonly Blow[] = [
  { time: 0.32, from: 0.08, to: 0.16, reach: 58, damage: 1, lunge: 90 },
  { time: 0.32, from: 0.07, to: 0.16, reach: 72, damage: 1, lunge: 130 },
  { time: 0.52, from: 0.16, to: 0.27, reach: 76, damage: 2, lunge: 110 },
];

export const RULES = {
  life: 5,
  poise: 3,
  walk: 122,
  walkY: 78,
  guardWalk: 44,
  /** A guard raised this short a time before the blow turns it back. */
  parry: 0.2,
  /** Lowering and raising again too fast gives no second chance. */
  parryRest: 0.32,
  poiseBack: 1.5,
  dash: 0.24,
  dashSpeed: 350,
  dashRest: 0.5,
  hurt: 0.42,
  safe: 1,
  broken: 0.9,
  take: 0.5,
  /** How far apart in depth a blow still lands. */
  depth: 17,
  /** Foes that may attack at once. */
  tokens: 2,
  crowd: 5,
} as const;

export type Act = "free" | "blow" | "dash" | "guard" | "hurt" | "broken" | "take" | "down" | "cheer";

export interface Knight {
  x: number;
  y: number;
  vx: number;
  face: Side;
  act: Act;
  t: number;
  /** Which cut of the combo, while striking. */
  blow: number;
  /** Seconds left in which the next cut follows on. */
  chain: number;
  queued: boolean;
  struck: number[];
  life: number;
  poise: number;
  poiseT: number;
  guardT: number;
  sinceGuard: number;
  safe: number;
  dashRest: number;
  moving: boolean;
  dx: number;
  dy: number;
}

export interface FoeStats {
  life: number;
  speed: number;
  reach: number;
  wind: number;
  strike: number;
  recover: number;
  rest: number;
  radius: number;
  score: number;
}
export const FOES: Record<FoeKind, FoeStats> = {
  husk: { life: 4, speed: 52, reach: 54, wind: 0.62, strike: 0.24, recover: 0.6, rest: 0.9, radius: 13, score: 100 },
  lancer: { life: 3, speed: 60, reach: 92, wind: 0.78, strike: 0.24, recover: 0.75, rest: 1.2, radius: 12, score: 150 },
  warden: { life: 26, speed: 40, reach: 86, wind: 0.8, strike: 0.28, recover: 0.85, rest: 0.8, radius: 22, score: 1000 },
};

export type FoeAct = "rise" | "walk" | "wind" | "strike" | "recover" | "stagger" | "hurt";
export interface Foe {
  id: number;
  kind: FoeKind;
  x: number;
  y: number;
  vx: number;
  face: Side;
  act: FoeAct;
  t: number;
  life: number;
  rest: number;
  /** The warden's red blow: no shield stops it, though a parry still turns it. */
  heavy: boolean;
  landed: boolean;
  moving: boolean;
  /** Where it waits its turn, as an angle round the knight. */
  post: number;
}

export interface Ember {
  id: number;
  x: number;
  y: number;
  t: number;
}

export type GameEvent =
  | { kind: "swing"; blow: number; x: number; y: number; face: Side }
  | { kind: "hit"; x: number; y: number; face: Side; damage: number; blow: number; foe: number; dead: boolean }
  | { kind: "slain"; x: number; y: number; face: Side; foe: FoeKind; score: number }
  | { kind: "dummy"; x: number; y: number; face: Side; blow: number }
  | { kind: "wind"; foe: number; heavy: boolean }
  | { kind: "foeSwing"; foe: number; type: FoeKind; heavy: boolean; x: number; y: number; face: Side }
  | { kind: "block"; x: number; y: number; face: Side }
  | { kind: "parry"; x: number; y: number; face: Side; foe: number }
  | { kind: "broken"; x: number; y: number }
  | { kind: "hurt"; x: number; y: number; face: Side; life: number }
  | { kind: "dash"; x: number; y: number }
  | { kind: "rise"; foe: number; x: number; y: number }
  | { kind: "ember"; x: number; y: number }
  | { kind: "mend"; x: number; y: number }
  | { kind: "bell"; wave: number }
  | { kind: "won" }
  | { kind: "lost" };

export const WAVES: readonly (readonly FoeKind[])[] = [
  ["husk", "husk"],
  ["husk", "lancer", "husk"],
  ["husk", "lancer", "husk", "lancer"],
  ["husk", "husk", "lancer", "lancer", "husk", "husk"],
  ["warden", "husk", "lancer", "husk"],
];

export interface Vigil {
  time: number;
  phase: "calm" | "fight" | "won" | "lost";
  /** The bell now ringing, from 0. */
  wave: number;
  calm: number;
  toCome: FoeKind[];
  next: number;
  foes: Foe[];
  embers: Ember[];
  knight: Knight;
  score: number;
  streak: number;
  best: number;
  parries: number;
  hitsTaken: number;
  dummy: number;
  ids: number;
  rng: number;
  sinceEmber: number;
  events: GameEvent[];
}

export function createVigil(seed = 1): Vigil {
  return {
    time: 0,
    phase: "calm",
    wave: 0,
    calm: 2.6,
    toCome: [],
    next: 0,
    foes: [],
    embers: [],
    knight: { x: GATE_X - 70, y: 286, vx: 0, face: 1, act: "free", t: 0, blow: 0, chain: 0, queued: false, struck: [], life: RULES.life, poise: RULES.poise, poiseT: 0, guardT: 0, sinceGuard: 9, safe: 0, dashRest: 0, moving: false, dx: 1, dy: 0 },
    score: 0,
    streak: 0,
    best: 0,
    parries: 0,
    hitsTaken: 0,
    dummy: 0,
    ids: 1,
    rng: seed >>> 0 || 1,
    sinceEmber: 0,
    events: [],
  };
}

function random(v: Vigil): number {
  v.rng = (v.rng + 0x6d2b79f5) >>> 0;
  let t = v.rng;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
/** Points for each clean hit in a row: every fifth adds one to the multiplier, up to four. */
export const multiplier = (streak: number): number => Math.min(4, 1 + Math.floor(streak / 5));

function setAct(k: Knight, act: Act): void {
  k.act = act;
  k.t = 0;
}

/** Whether a blow from (x, y) facing `face` reaches a target. A little is allowed behind the back. */
export function reaches(x: number, y: number, face: Side, reach: number, tx: number, ty: number, radius: number, depth: number = RULES.depth): boolean {
  const ahead = (tx - x) * face;
  return ahead > -12 && ahead < reach + radius && Math.abs(ty - y) < depth;
}

/** The ember the knight could pick up from here, if any. */
export function emberNear(v: Vigil): Ember | null {
  const k = v.knight;
  for (const e of v.embers) if (Math.abs(e.x - k.x) < 26 && Math.abs(e.y - k.y) < 18) return e;
  return null;
}

/** Keep feet out of the braziers and the dummy. */
const POSTS = [...BRAZIERS.map((b) => ({ x: b.x, y: b.y, r: 15 })), { x: DUMMY.x, y: DUMMY.y, r: 11 }];
function settle(o: { x: number; y: number }): void {
  for (const p of POSTS) {
    const dx = o.x - p.x;
    const dy = (o.y - p.y) * 1.8;
    const d = Math.hypot(dx, dy);
    if (d < p.r && d > 0) {
      o.x = p.x + (dx / d) * p.r;
      o.y = p.y + ((dy / d) * p.r) / 1.8;
    }
  }
  o.x = clamp(o.x, ARENA.x0, ARENA.x1);
  o.y = clamp(o.y, ARENA.y0, ARENA.y1);
}

function stepKnight(v: Vigil, input: Input, dt: number): void {
  const k = v.knight;
  k.t += dt;
  k.safe = Math.max(0, k.safe - dt);
  k.dashRest = Math.max(0, k.dashRest - dt);
  k.chain = Math.max(0, k.chain - dt);
  if (k.act !== "guard") k.sinceGuard += dt;
  k.moving = false;
  if (k.act === "down" || k.act === "cheer") {
    k.vx *= 1 - Math.min(1, dt * 6);
    k.x = clamp(k.x + k.vx * dt, ARENA.x0, ARENA.x1);
    return;
  }
  if (k.poise < RULES.poise && k.act !== "guard" && k.act !== "broken") {
    k.poiseT += dt;
    if (k.poiseT >= RULES.poiseBack) {
      k.poise++;
      k.poiseT = 0;
    }
  }
  if (input.attack && k.act === "blow") k.queued = true;

  const len = Math.hypot(input.x, input.y);
  const mx = len > 1 ? input.x / len : input.x;
  const my = len > 1 ? input.y / len : input.y;
  const blow = BLOWS[k.blow];
  const canAct = k.act === "free" || k.act === "guard" || (k.act === "blow" && k.t > blow.to);

  if (canAct && input.dash && k.dashRest <= 0) {
    setAct(k, "dash");
    const l = Math.hypot(mx, my);
    k.dx = l > 0.2 ? mx / l : k.face;
    k.dy = l > 0.2 ? my / l : 0;
    k.dashRest = RULES.dashRest;
    k.safe = Math.max(k.safe, RULES.dash);
    if (Math.abs(k.dx) > 0.2) k.face = k.dx < 0 ? -1 : 1;
    v.events.push({ kind: "dash", x: k.x, y: k.y });
  } else if (canAct && input.guard && k.act !== "guard" && !(k.act === "blow" && k.queued)) {
    setAct(k, "guard");
    // A guard dropped and raised in a hurry is only a guard.
    k.guardT = k.sinceGuard >= RULES.parryRest ? 0 : RULES.parry;
  } else if (k.act === "free" && input.take && emberNear(v) && k.life < RULES.life) {
    setAct(k, "take");
  } else if ((k.act === "free" || k.act === "guard") && input.attack) startBlow(v, k.chain > 0 ? (k.blow + 1) % BLOWS.length : 0, mx);

  switch (k.act) {
    case "free": {
      if (len > 0.12) {
        k.moving = true;
        if (Math.abs(mx) > 0.15) k.face = mx < 0 ? -1 : 1;
        k.x += mx * RULES.walk * dt;
        k.y += my * RULES.walkY * dt;
      }
      break;
    }
    case "guard": {
      k.guardT += dt;
      k.sinceGuard = 0;
      if (!input.guard) setAct(k, "free");
      else if (len > 0.12) {
        k.moving = true;
        // The shield can turn, but slowly: the feet shuffle.
        if (Math.abs(mx) > 0.5) k.face = mx < 0 ? -1 : 1;
        k.x += mx * RULES.guardWalk * dt;
        k.y += my * RULES.guardWalk * 0.7 * dt;
      }
      break;
    }
    case "dash": {
      const e = 1 - k.t / RULES.dash;
      k.x += k.dx * RULES.dashSpeed * (0.45 + e * 0.75) * dt;
      k.y += k.dy * RULES.dashSpeed * 0.62 * (0.45 + e * 0.75) * dt;
      if (k.t >= RULES.dash) setAct(k, "free");
      break;
    }
    case "blow": {
      const b = BLOWS[k.blow];
      if (k.t < b.to) k.x += k.face * b.lunge * dt;
      if (k.t >= b.from && k.t <= b.to + dt) land(v, b);
      if (k.t >= b.time) {
        k.chain = 0.28;
        if (k.queued) startBlow(v, (k.blow + 1) % BLOWS.length, mx);
        else setAct(k, "free");
      }
      break;
    }
    case "hurt":
    case "broken": {
      k.x += k.vx * dt;
      k.vx *= Math.max(0, 1 - dt * 7);
      if (k.t >= (k.act === "hurt" ? RULES.hurt : RULES.broken)) {
        if (k.act === "broken") k.poise = RULES.poise;
        setAct(k, "free");
      }
      break;
    }
    case "take": {
      if (k.t >= RULES.take) {
        const e = emberNear(v);
        if (e) {
          v.embers = v.embers.filter((o) => o !== e);
          k.life = Math.min(RULES.life, k.life + 1);
          v.events.push({ kind: "mend", x: k.x, y: k.y });
        }
        setAct(k, "free");
      }
      break;
    }
  }
  settle(k);
}

function startBlow(v: Vigil, n: number, mx: number): void {
  const k = v.knight;
  if (Math.abs(mx) > 0.3) k.face = mx < 0 ? -1 : 1;
  k.blow = n;
  k.queued = false;
  k.struck = [];
  setAct(k, "blow");
  v.events.push({ kind: "swing", blow: n, x: k.x, y: k.y, face: k.face });
}

function land(v: Vigil, b: Blow): void {
  const k = v.knight;
  for (const f of [...v.foes]) {
    if (f.act === "rise" || k.struck.includes(f.id)) continue;
    if (!reaches(k.x, k.y, k.face, b.reach, f.x, f.y, FOES[f.kind].radius)) continue;
    k.struck.push(f.id);
    const damage = b.damage * (f.act === "stagger" ? 2 : 1);
    f.life -= damage;
    v.streak++;
    v.best = Math.max(v.best, v.streak);
    const dead = f.life <= 0;
    v.score += 10 * multiplier(v.streak);
    v.events.push({ kind: "hit", x: f.x, y: f.y, face: k.face, damage, blow: k.blow, foe: f.id, dead });
    if (dead) {
      const points = FOES[f.kind].score * multiplier(v.streak);
      v.score += points;
      v.foes = v.foes.filter((o) => o !== f);
      v.events.push({ kind: "slain", x: f.x, y: f.y, face: k.face, foe: f.kind, score: points });
      dropEmber(v, f);
      continue;
    }
    const heavy = f.kind === "warden";
    f.vx = k.face * (k.blow === 2 ? 190 : 110) * (heavy ? 0.25 : 1);
    // Mail gives way to a blow unless the foe is already committed; the great cut stops anyone but the warden.
    if (!heavy && f.act !== "stagger" && (k.blow === 2 || (f.act !== "wind" && f.act !== "strike"))) {
      f.act = "hurt";
      f.t = 0;
    }
  }
  if (!k.struck.includes(0) && reaches(k.x, k.y, k.face, b.reach, DUMMY.x, DUMMY.y, 10)) {
    k.struck.push(0);
    v.dummy = k.face;
    v.events.push({ kind: "dummy", x: DUMMY.x, y: DUMMY.y, face: k.face, blow: k.blow });
  }
}

function dropEmber(v: Vigil, f: Foe): void {
  v.sinceEmber++;
  const need = RULES.life - v.knight.life;
  // Sooner the more the knight needs one, and never more than two lying about.
  if (v.embers.length >= 2 || f.kind === "warden") return;
  if (v.sinceEmber >= 4 || random(v) < 0.12 + need * 0.13) {
    v.sinceEmber = 0;
    v.embers.push({ id: v.ids++, x: f.x, y: clamp(f.y, ARENA.y0 + 4, ARENA.y1 - 4), t: 0 });
    v.events.push({ kind: "ember", x: f.x, y: f.y });
  }
}

/** A foe's blow meets the knight. */
function strike(v: Vigil, f: Foe): void {
  const k = v.knight;
  const s = FOES[f.kind];
  if (f.landed || k.act === "down" || k.act === "cheer") return;
  const hit = f.heavy ? Math.hypot(k.x - (f.x + f.face * 30), (k.y - f.y) * 1.9) < 88 : reaches(f.x, f.y, f.face, s.reach, k.x, k.y, 8);
  if (!hit) return;
  const toward: Side = f.x < k.x ? -1 : 1;
  if (k.act === "guard" && k.face === toward) {
    if (k.guardT <= RULES.parry) {
      f.landed = true;
      f.act = "stagger";
      f.t = 0;
      f.vx = -f.face * 90;
      k.poise = RULES.poise;
      v.parries++;
      v.score += 50 * multiplier(v.streak);
      v.events.push({ kind: "parry", x: k.x + k.face * 20, y: k.y, face: k.face, foe: f.id });
      return;
    }
    if (!f.heavy) {
      f.landed = true;
      k.poise--;
      k.poiseT = 0;
      k.vx = 0;
      k.x -= k.face * 5;
      if (k.poise <= 0) {
        setAct(k, "broken");
        k.vx = -k.face * 120;
        k.safe = 0.5;
        v.events.push({ kind: "broken", x: k.x, y: k.y });
      } else v.events.push({ kind: "block", x: k.x + k.face * 20, y: k.y, face: k.face });
      return;
    }
  }
  if (k.safe > 0) return;
  f.landed = true;
  k.life -= f.heavy ? 2 : 1;
  v.streak = 0;
  v.hitsTaken++;
  k.vx = -toward * (f.heavy ? 330 : 210);
  k.safe = RULES.safe;
  k.queued = false;
  v.events.push({ kind: "hurt", x: k.x, y: k.y, face: (-toward) as Side, life: Math.max(0, k.life) });
  if (k.life <= 0) {
    k.life = 0;
    setAct(k, "down");
    v.phase = "lost";
    v.events.push({ kind: "lost" });
  } else setAct(k, "hurt");
}

function stepFoe(v: Vigil, f: Foe, dt: number): void {
  const k = v.knight;
  const s = FOES[f.kind];
  f.t += dt;
  f.rest = Math.max(0, f.rest - dt);
  f.moving = false;
  f.x += f.vx * dt;
  f.vx *= Math.max(0, 1 - dt * 8);
  const dx = k.x - f.x;
  const dy = k.y - f.y;
  const over = v.phase === "lost";
  switch (f.act) {
    case "rise":
      f.face = dx < 0 ? -1 : 1;
      if (f.t >= (f.kind === "warden" ? 1.9 : 1.15)) go(f, "walk");
      break;
    case "walk": {
      if (over) break;
      f.face = dx < 0 ? -1 : 1;
      const attacking = v.foes.filter((o) => o !== f && (o.act === "wind" || o.act === "strike")).length;
      const ready = f.rest <= 0 && attacking < RULES.tokens;
      const inReach = Math.abs(dx) < s.reach - 8 && Math.abs(dy) < 9;
      if (ready && inReach) {
        go(f, "wind");
        f.heavy = f.kind === "warden" && random(v) < (f.life < s.life / 2 ? 0.6 : 0.4);
        f.landed = false;
        v.events.push({ kind: "wind", foe: f.id, heavy: f.heavy });
        break;
      }
      // Those whose turn it is close in; the others keep a ring and wait.
      const gap = ready ? s.reach * 0.72 : s.reach * 0.72 + 46;
      const side = f.x < k.x ? -1 : 1;
      const tx = k.x + side * gap;
      const ty = k.y + (ready ? 0 : Math.sin(f.post + v.time * 0.6) * 34);
      const ex = tx - f.x;
      const ey = ty - f.y;
      const d = Math.hypot(ex, ey);
      if (d > 5) {
        f.moving = true;
        const pace = s.speed * (ready ? 1 : 0.7);
        f.x += (ex / d) * pace * dt;
        f.y += (ey / d) * pace * 0.8 * dt;
      }
      break;
    }
    case "wind": {
      const time = f.heavy ? 1.05 : s.wind;
      // It tracks the knight early in the wind-up, then commits.
      if (f.t < time * 0.55) {
        f.face = dx < 0 ? -1 : 1;
        f.y += clamp(dy, -30 * dt, 30 * dt);
      }
      if (f.t >= time) {
        go(f, "strike");
        f.vx = f.face * (f.heavy ? 40 : f.kind === "lancer" ? 230 : 150);
        v.events.push({ kind: "foeSwing", foe: f.id, type: f.kind, heavy: f.heavy, x: f.x, y: f.y, face: f.face });
      }
      break;
    }
    case "strike":
      if (f.t >= 0.05 && f.t < 0.17) strike(v, f);
      if (f.act === "strike" && f.t >= s.strike) go(f, "recover");
      break;
    case "recover":
      if (f.t >= s.recover) {
        go(f, "walk");
        f.rest = s.rest * (0.7 + random(v) * 0.7);
      }
      break;
    case "stagger":
      if (f.t >= (f.kind === "warden" ? 1.7 : 1.5)) go(f, "walk");
      break;
    case "hurt":
      if (f.t >= 0.34) {
        go(f, "walk");
        f.rest = Math.max(f.rest, 0.25);
      }
      break;
  }
  settle(f);
}
function go(f: Foe, act: FoeAct): void {
  f.act = act;
  f.t = 0;
}

/** Raise one foe somewhere the knight is not. */
export function spawn(v: Vigil, kind: FoeKind, x?: number, y?: number): Foe {
  const k = v.knight;
  const side = random(v) < 0.5 ? -1 : 1;
  let px = x ?? k.x + side * (130 + random(v) * 90);
  if (x === undefined && (px < ARENA.x0 + 20 || px > ARENA.x1 - 20)) px = k.x - side * (130 + random(v) * 90);
  const f: Foe = { id: v.ids++, kind, x: clamp(px, ARENA.x0 + 20, ARENA.x1 - 20), y: y ?? ARENA.y0 + 10 + random(v) * (ARENA.y1 - ARENA.y0 - 20), vx: 0, face: px < k.x ? 1 : -1, act: "rise", t: 0, life: FOES[kind].life, rest: 0.3 + random(v) * 0.6, heavy: false, landed: false, moving: false, post: random(v) * 6 };
  settle(f);
  v.foes.push(f);
  v.events.push({ kind: "rise", foe: f.id, x: f.x, y: f.y });
  return f;
}

export function step(v: Vigil, input: Input, dt: number): void {
  v.time += dt;
  stepKnight(v, input, dt);
  for (const f of [...v.foes]) if (v.foes.includes(f)) stepFoe(v, f, dt);
  // Bodies keep apart: the knight stops at a suit unless stepping through.
  const k = v.knight;
  if (k.act !== "dash" && k.act !== "down") {
    for (const f of v.foes) {
      if (f.act === "rise") continue;
      const need = FOES[f.kind].radius + 13;
      const dx = k.x - f.x;
      if (Math.abs(dx) >= need || Math.abs(k.y - f.y) > 11) continue;
      const push = (need - Math.abs(dx)) * Math.min(1, dt * 14) * (dx < 0 ? -1 : 1);
      const share = f.kind === "warden" ? 0.9 : 0.5;
      k.x += push * share;
      f.x -= push * (1 - share);
    }
    settle(k);
  }
  for (let i = 0; i < v.foes.length; i++) {
    const a = v.foes[i];
    for (let j = i + 1; j < v.foes.length; j++) {
      const b = v.foes[j];
      const need = FOES[a.kind].radius + FOES[b.kind].radius + 6;
      const dx = b.x - a.x || 0.01;
      const dy = (b.y - a.y) * 1.7;
      const d = Math.hypot(dx, dy);
      if (d >= need) continue;
      const push = ((need - d) / 2) * Math.min(1, dt * 9);
      a.x -= (dx / d) * push;
      b.x += (dx / d) * push;
      a.y -= ((dy / d) * push) / 1.7;
      b.y += ((dy / d) * push) / 1.7;
    }
  }
  for (const e of v.embers) e.t += dt;

  if (v.phase === "calm") {
    v.calm -= dt;
    if (v.calm <= 0) {
      v.phase = "fight";
      v.toCome = [...WAVES[v.wave]];
      v.next = 0;
      v.events.push({ kind: "bell", wave: v.wave });
    }
  } else if (v.phase === "fight") {
    v.next -= dt;
    if (v.toCome.length && v.next <= 0 && v.foes.length < RULES.crowd) {
      spawn(v, v.toCome.shift() as FoeKind);
      v.next = 1.1;
    }
    if (!v.toCome.length && !v.foes.length) {
      if (v.wave === WAVES.length - 1) {
        v.phase = "won";
        v.score += v.knight.life * 200;
        setAct(v.knight, "cheer");
        v.events.push({ kind: "won" });
      } else {
        v.wave++;
        v.phase = "calm";
        v.calm = 3;
      }
    }
  }
}

/** Take the events since the last call. */
export function drain(v: Vigil): GameEvent[] {
  const e = v.events;
  v.events = [];
  return e;
}

/** A plain but careful player, for tests and for the scene behind the title. */
export function bot(v: Vigil, skill = 1): Input {
  const k = v.knight;
  const o = noInput();
  let near: Foe | null = null;
  let threat: Foe | null = null;
  let brewing = false;
  for (const f of v.foes) {
    if (f.act === "rise") continue;
    if (!near || Math.hypot(f.x - k.x, (f.y - k.y) * 2) < Math.hypot(near.x - k.x, (near.y - k.y) * 2)) near = f;
    const time = f.heavy ? 1.05 : FOES[f.kind].wind;
    const soon = (f.act === "wind" && f.t > time - 0.12 * skill) || (f.act === "strike" && f.t < 0.17);
    if (f.act === "wind" && f.t > time - 0.34 && Math.abs(f.x - k.x) < FOES[f.kind].reach + 40) brewing = true;
    if (soon && !f.landed && Math.abs(f.x - k.x) < FOES[f.kind].reach + 40 && Math.abs(f.y - k.y) < 40) threat = f;
  }
  if (threat && skill > 0) {
    o.guard = true;
    if (Math.sign(threat.x - k.x) !== k.face) o.x = Math.sign(threat.x - k.x);
    return o;
  }
  if (k.life < RULES.life && v.embers.length && (!near || Math.hypot(near.x - k.x, near.y - k.y) > 90)) {
    const e = v.embers[0];
    if (emberNear(v)) o.take = true;
    else {
      o.x = clamp((e.x - k.x) / 20, -1, 1);
      o.y = clamp((e.y - k.y) / 12, -1, 1);
    }
    return o;
  }
  if (near) {
    const dx = near.x - k.x;
    const dy = near.y - k.y;
    if (Math.abs(dy) > 8) o.y = Math.sign(dy);
    if (Math.abs(dx) > 50) o.x = Math.sign(dx);
    else if (Math.abs(dy) < 13) {
      if (Math.sign(dx) !== k.face) o.x = Math.sign(dx);
      o.attack = (!brewing || skill === 0) && Math.floor(v.time * 60) % 6 === 0;
    }
  }
  return o;
}

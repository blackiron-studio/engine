export type Point = { x: number; z: number };
export type Side = 1 | 2;
export type Kind = "keep" | "barracks" | "tower" | "farm" | "guard" | "sage" | "worker" | "mine" | "grove";
export type Recruit = "worker" | "guard" | "sage";
export type Plan = "tower" | "farm" | "barracks";
export const names = {
  keep: "Highkeep",
  barracks: "Garrison",
  tower: "Watchtower",
  farm: "Homestead",
  guard: "Wardens",
  sage: "Veilweavers",
  worker: "Settlers",
  mine: "Gold mine",
  grove: "Timber camp",
};
// Gold, lumber and seconds of work.
export const cost = {
  guard: [45, 0, 4],
  worker: [30, 0, 3],
  sage: [65, 20, 6],
  tower: [55, 60, 8],
  farm: [35, 40, 6],
  barracks: [90, 80, 10],
};
export const radius = {
  keep: 1.75,
  barracks: 1.36,
  farm: 1.12,
  tower: 0.72,
  mine: 1.4,
  grove: 1.17,
  guard: 0.34,
  sage: 0.32,
  worker: 0.3,
};
const vitality = {
  keep: 900,
  barracks: 470,
  farm: 290,
  tower: 325,
  mine: 1,
  grove: 1,
  guard: 120,
  sage: 74,
  worker: 54,
};
export const river = (z: number) => 0.87 * Math.sin(0.51 * z) + 0.49 * Math.sin(0.956 * z + 0.45);
export const bridges = [-5, 4];
export const onBridge = (z: number) => bridges.some((h) => Math.abs(z - h) <= 1.06);
export const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.z - b.z);
export const clamp = (n: number, a: number, b: number) => Math.min(b, Math.max(a, n));
export const thickets = [
  [-18.6, -7.8, 2.4],
  [-14, -9, 2.1],
  [-9, -9.2, 2.35],
  [-4.7, -9.3, 2.3],
  [-19.8, -0.4, 1.9],
  [-20.8, 4, 1.52],
  [-16, 9.21, 1.96],
  [-12, 9.3, 2.55],
  [-6.4, 9.38, 1.87],
  [-3.9, 0.2, 1.07],
  [4.3, -0.93, 1.54],
  [5, -9, 2.3],
  [10, -9, 2],
  [15, -8.7, 2.66],
  [19, 1, 1.9],
  [16, 8, 2.5],
  [11, 8, 2.18],
  [5.3, 9, 2.3],
];
/** Yards and props that a new building must not cover. Units walk past them freely. */
export const yards = [
  [-12.75, 1.25, 0.5],
  [-8.2, 5.45, 0.7],
  [-13.05, 3.7, 0.7],
  [-13.4, -5.9, 1.25],
];
export const woods = (x: number, z: number, r = 0) =>
  thickets.some(([a, b, c]) => (x - a) ** 2 + (z - b) ** 2 < (c + r) ** 2);
export class Piece {
  hp: number;
  max: number;
  r: number;
  moving = false;
  /** Closing on a foe at a run. */
  charging = false;
  angle = 0;
  cool = 0;
  attacks = 0;
  swing?: Swing;
  // Independent wear by region. A fresh facing still protects its original area.
  wear = new Map<string, number>();
  lastHit?: Pick<Impact, "bearing" | "zone" | "damage" | "time">;
  route: Point[] = [];
  goal?: Point;
  target?: Piece;
  focus?: Piece;
  job?: Piece;
  load?: "gold" | "wood";
  work = 0;
  progress = 1;
  queue: Recruit[] = [];
  clock = 0;
  rethink = 0;
  constructor(
    readonly id: number,
    public kind: Kind,
    public side: 0 | Side,
    public x: number,
    public z: number,
  ) {
    this.max = this.hp = vitality[kind];
    this.r = radius[kind];
    this.angle = side === 2 ? -0.68 : 0.48;
  }
  get unit() {
    return this.kind === "worker" || this.kind === "guard" || this.kind === "sage";
  }
  get soldier() {
    return this.kind === "guard" || this.kind === "sage";
  }
}
export type Impact = {
  target: Piece;
  bearing: number;
  height: number;
  across: number;
  zone: string;
  damage: number;
  color: number;
  time: number;
};
export type Flight = { from: Point; altitude: number; hit: Impact; arrival: number };
export const travelTime = 0.26;
export const contactTime = 0.32;
export const swingDuration = 0.91;
export type Swing = { start: number; hit: Impact; resolved: boolean; reverse: boolean };
export type Effect = { at: Point; color: number; hit?: Impact; flight?: Flight };

export function heading(p: Piece) {
  if (p.unit) return p.angle;
  switch (p.kind) {
    case "keep":
      return -0.165;
    case "barracks":
      return 0.39;
    case "farm":
      return -0.337;
    case "grove":
      return 0.4;
    default:
      return 0.13;
  }
}

export function region(target: Piece, bearing: number, height: number, across: number) {
  const relative = bearing - heading(target),
    front = Math.cos(relative),
    side = Math.sin(relative);
  const left = side + across * front * 3 < 0;
  return target.unit
    ? height > 1.3
      ? target.kind === "guard"
        ? "Helm"
        : "Hood"
      : height < 0.65
        ? "Lower body"
        : target.kind === "guard" && front > 0.52 && left
          ? "Shield"
          : height >= 1.05
            ? left
              ? "Left shoulder"
              : "Right shoulder"
            : front < -0.5
              ? "Back"
              : "Torso"
    : Math.abs(front) > Math.abs(side)
      ? front > 0
        ? "Front wall"
        : "Rear wall"
      : side < 0
        ? "Left wall"
        : "Right wall";
}

// Sample a repeatable point across the presented silhouette, in the incoming view.
export function contact(source: Piece, target: Piece): Impact {
  const seed = source.id * 13 + target.id * 7 + source.attacks++ * 17;
  const bearing = Math.atan2(source.x - target.x, source.z - target.z);
  const lane = ((seed % 11) - 5) / 5;
  const height = target.unit
    ? [1.1, 0.75, 1.43, 0.95, 0.56, 1.17, 0.89][seed % 7]
    : (0.28 + 0.64 * ((seed % 13) / 12)) * (target.kind === "keep" ? 2.56 : target.kind === "tower" ? 1.94 : 1.41);
  const across = lane * (target.unit ? (height > 1.3 ? 0.091 : 0.153) : target.r * 0.65);
  const zone = region(target, bearing, height, across);
  const damage = source.kind === "guard" ? 15 : source.unit ? 21 : source.kind === "keep" ? 12 : 25;
  return { target, bearing, height, across, zone, damage, color: source.side === 1 ? 0xff233a : 0x94c7ff, time: 0 };
}

// Half-tile flood fill. The first free tile closest to an obstructed goal
// becomes the destination, so the same pathfinder serves work and combat.
const W = 85,
  H = 45,
  N = W * H;
const cell = (p: Point) => clamp(Math.round(2 * p.x) + 42, 0, W - 1) + W * clamp(Math.round(2 * p.z) + 22, 0, H - 1);
const point = (i: number) => ({ x: ((i % W) - 42) / 2, z: (Math.floor(i / W) - 22) / 2 });
const cells = Array.from({ length: N }, (_, i) => point(i));
export class Realm {
  pieces: Piece[] = [];
  time = 0;
  gold = 175;
  wood = 120;
  winner = 0;
  /** Soldiers and settlers lost, by side. */
  losses = [0, 0, 0];
  wave = 0;
  nextRaid = 38;
  effects: Effect[] = [];
  private flights: Flight[] = [];
  private serial = 0;
  private blocked = new Uint8Array(N);
  private parents = new Int16Array(N);
  private open = new Int16Array(N);
  blue: Piece;
  red: Piece;
  constructor() {
    this.blue = this.add("keep", 1, -10, -2.5);
    this.red = this.add("keep", 2, 13, -1);
    this.add("barracks", 1, -10.65, 3.8);
    this.add("farm", 1, -5.45, -4.83);
    this.add("tower", 2, 6.65, -4.65);
    this.add("barracks", 2, 10.2, 4.35);
    this.add("farm", 2, 16.3, -4.55);
    const mine = this.add("mine", 0, -16.2, -3.3),
      grove = this.add("grove", 0, -15.86, 3.46);
    this.add("mine", 0, 16.1, 3.2);
    this.rebuild();
    for (const [x, z] of [
      [-7.9, 0.55],
      [-6.65, 0.45],
      [-7.43, 2.18],
      [-6.04, 2.11],
    ])
      this.add("guard", 1, x, z);
    this.add("sage", 1, -8.68, 1.75);
    for (const [x, z] of [
      [4.8, 3.5],
      [5.6, 4.3],
      [10, 0],
      [11.3, -3.1],
    ])
      this.add("guard", 2, x, z);
    this.add("sage", 2, 11.3, 1.2);
    this.order([this.add("worker", 1, -12.1, -2.85), this.add("worker", 1, -14.5, -2.15)], mine);
    this.order([this.add("worker", 1, -14, 1.6)], grove);
  }
  // An optional opening with the same economy, armies and victory conditions.
  bridgeClash() {
    if (this.time > 0) return;
    const west = this.pieces.filter((p) => p.kind === "guard" && p.side === 1);
    const east = this.pieces.filter((p) => p.kind === "guard" && p.side === 2);
    for (const [i, x, z] of [
      [0, -1.13, 3.32],
      [1, 1.03, 4.62],
    ]) {
      const a = west[i],
        b = east[i];
      a.x = x - 0.69;
      b.x = x + 0.69;
      a.z = b.z = z;
      a.angle = Math.PI / 2;
      b.angle = -Math.PI / 2;
      a.cool = 0.22 + i * 0.28;
      b.cool = 0.38 + i * 0.26;
      this.order([a], b);
      this.order([b], a, 2);
    }
    const mage = this.pieces.find((p) => p.kind === "sage" && p.side === 1)!;
    this.order([west[2], west[3], mage], { x: 0.81, z: 4 });
    this.order([east[2], east[3]], { x: 1.04, z: 4 }, 2);
  }
  get used() {
    return this.pieces.reduce((n, p) => (p.side === 1 ? n + Number(p.unit) + p.queue.length : n), 0);
  }
  get cap() {
    return 7 + 5 * this.pieces.filter((p) => p.kind === "farm" && p.side === 1 && p.progress === 1).length;
  }
  private add(kind: Kind, side: Side | 0, x: number, z: number) {
    const p = new Piece(++this.serial, kind, side, x, z);
    this.pieces.push(p);
    return p;
  }
  private rebuild() {
    const fixed = this.pieces.filter((p) => !p.unit && p.hp > 0);
    cells.forEach(({ x, z }, i) => {
      const crossing = bridges.find((h) => Math.abs(z - h) <= 1);
      const wet = crossing === undefined ? Math.abs(x - river(z)) < 1.88 : false;
      this.blocked[i] = Number(
        wet || woods(x, z, 0.19) || fixed.some((p) => (x - p.x) ** 2 + (z - p.z) ** 2 < (p.r + 0.22) ** 2),
      );
    });
  }
  private path(start: Point, to: Point) {
    const S = cell(start),
      end = cell(to),
      back = this.parents,
      q = this.open;
    back.fill(-1);
    back[S] = S;
    q[0] = S;
    let best = S,
      d = Infinity;
    for (let i = 0, n = 1; i < n; i++) {
      const k = q[i],
        p = cells[k],
        score = (p.x - to.x) ** 2 + (p.z - to.z) ** 2;
      if (score < d) {
        best = k;
        d = score;
      }
      if (k === end) break;
      for (const delta of [1, -1, W, -W, W - 1, W + 1, -W + 1, -W - 1]) {
        const v = k + delta;
        if (v < 0 || v >= N || back[v] >= 0 || this.blocked[v] || Math.abs(cells[v].x - p.x) > 0.51) continue;
        if (
          Math.abs(delta) > 1 &&
          Math.abs(delta) !== W &&
          (this.blocked[k + Math.sign(delta) * W] || this.blocked[v - Math.sign(delta) * W])
        )
          continue;
        back[v] = k;
        q[n++] = v;
      }
    }
    const route: Point[] = [];
    for (let i = best; i !== S; i = back[i]) route.push(cells[i]);
    return route;
  }
  private move(p: Piece, dt: number) {
    const next = p.route.at(-1);
    if (!next) return;
    if (this.blocked[cell(next)]) {
      p.route = p.goal ? this.path(p, p.goal) : [];
      p.rethink = 0;
      return;
    }
    const d = distance(p, next),
      step = (p.kind === "worker" ? 1.94 : p.kind === "sage" ? 1.68 : p.charging ? 2.4 : 1.85) * dt;
    p.angle = Math.atan2(next.x - p.x, next.z - p.z);
    p.moving = true;
    const k = Math.min(1, step / (d || 1));
    p.x += (next.x - p.x) * k;
    p.z += (next.z - p.z) * k;
    if (d <= step) p.route.pop();
  }
  order(group: Piece[], dest: Point, side: Side = 1) {
    const target = dest instanceof Piece ? dest : undefined;
    const active = group.filter((p) => p.side === side && p.unit && p.hp > 0);
    const cols = Math.ceil(Math.sqrt(active.length));
    active.forEach((p, i) => {
      p.target = p.job = p.focus = undefined;
      p.swing = undefined;
      p.work = p.rethink = 0;
      p.route = [];
      p.goal = undefined;
      if (target && target.side && target.side !== side) p.focus = target;
      else if (target && p.kind === "worker" && (!target.side || target.progress < 1)) p.job = target;
      else {
        const x = dest.x + ((i % cols) - (cols - 1) / 2) * 0.94;
        const z = dest.z + (Math.floor(i / cols) - (Math.ceil(active.length / cols) - 1) / 2) * 0.94;
        p.goal = { x, z };
        p.route = this.path(p, p.goal);
      }
    });
  }
  private pay(kind: Recruit | Plan) {
    const [g, w] = cost[kind];
    if (this.gold < g || this.wood < w) return false;
    this.gold -= g;
    this.wood -= w;
    return true;
  }
  train(kind: Recruit, preferred?: Piece) {
    const type = kind === "worker" ? "keep" : "barracks";
    const sites = this.pieces
      .filter((p) => p.side === 1 && p.kind === type && p.progress === 1)
      .sort((a, b) => a.queue.length - b.queue.length);
    const site = preferred && sites.includes(preferred) ? preferred : sites[0];
    if (!site) return "Build a garrison first";
    if (this.used >= this.cap) return "Build a homestead for five more beds";
    if (site.queue.length >= 5) return "Training queue full";
    if (!this.pay(kind)) return "Gather more gold or timber";
    site.queue.push(kind);
    return "";
  }
  clearSite(k: Plan, { x, z }: Point) {
    const r = radius[k];
    return (
      x < -2.2 - r &&
      x > -20 + r &&
      Math.abs(z) < 10 - r &&
      !woods(x, z, r + 0.23) &&
      !yards.some(([a, b, c]) => (x - a) ** 2 + (z - b) ** 2 < (c + r) ** 2) &&
      !this.pieces.some((p) => distance({ x, z }, p) < p.r + r + (p.unit ? 0.03 : 0.57))
    );
  }
  build(k: Plan, dest: Point) {
    const worker = this.pieces
      .filter((p) => p.side === 1 && p.kind === "worker")
      .sort(
        (a, b) => Number(a.job?.side === 1) - Number(b.job?.side === 1) || distance(a, dest) - distance(b, dest),
      )[0];
    if (!worker) return "Recruit a settler first";
    if (!this.clearSite(k, dest)) return "Choose clear ground on the west bank";
    if (!this.pay(k)) return "Gather more gold or timber";
    const site = this.add(k, 1, dest.x, dest.z);
    site.progress = 0.01;
    site.hp = 20;
    this.rebuild();
    for (const p of this.pieces) if (p.goal) p.route = this.path(p, p.goal);
    this.order([worker], site);
    return "";
  }
  private labor(p: Piece, dt: number) {
    const job = p.job!;
    if (job.hp <= 0 || (job.side && job.progress === 1)) {
      p.job = undefined;
      p.route = [];
      return;
    }
    const to = p.load && job.side === 0 ? this.blue : job;
    if (distance(p, to) > to.r + 0.82) {
      if (!p.route.length) p.route = this.path(p, to);
      this.move(p, dt);
      return;
    }
    p.route = [];
    p.work += dt;
    p.angle = Math.atan2(to.x - p.x, to.z - p.z);
    if (job.side === 1) {
      const inc = dt / cost[job.kind as Plan][2];
      job.progress = Math.min(1, job.progress + inc);
      job.hp = Math.min(job.max, job.hp + inc * job.max);
      if (job.progress === 1) {
        this.effects.push({ at: job, color: 0xffcd46 });
        this.order([p], this.pieces.find((o) => o.kind === "grove")!);
      }
    } else if (p.load) {
      this[p.load] += p.load === "gold" ? 12 : 15;
      this.effects.push({ at: p, color: p.load === "gold" ? 0xffd54e : 0xb78b64 });
      p.load = undefined;
      p.work = 0;
    } else if (p.work > 1.55) {
      p.load = job.kind === "mine" ? "gold" : "wood";
      p.work = 0;
    }
  }
  private land(hit: Impact) {
    const p = hit.target;
    if (p.hp <= 0) return;
    // A unit may turn while a spell is in flight.
    hit.zone = region(p, hit.bearing, hit.height, hit.across);
    const wear = p.wear.get(hit.zone) ?? 0;
    // Successive impacts on the same part breach armour or weaken that wall.
    const threshold = p.unit ? 24 : 72;
    if (wear >= threshold) hit.damage += p.unit ? 3 : 5;
    else if (hit.zone === "Shield") hit.damage -= 3;
    p.wear.set(hit.zone, wear + hit.damage);
    hit.time = this.time;
    p.lastHit = { bearing: hit.bearing, zone: hit.zone, time: hit.time, damage: hit.damage };
    p.hp -= hit.damage;
    this.effects.push({ at: p, hit, color: hit.color });
  }
  private resolveSwing(p: Piece) {
    const swing = p.swing;
    if (!swing || swing.resolved || this.time - swing.start < contactTime) return;
    swing.resolved = true;
    const { hit } = swing,
      victim = hit.target;
    if (victim.hp <= 0 || distance(p, victim) > victim.r + 1.22) return;
    hit.bearing = Math.atan2(p.x - victim.x, p.z - victim.z);
    this.land(hit);
  }
  private fight(p: Piece, dt: number) {
    if (p.swing) {
      const victim = p.swing.hit.target;
      if (victim.hp > 0 && (!p.swing.resolved || this.time - p.swing.start < contactTime + 0.12)) {
        p.angle = Math.atan2(victim.x - p.x, victim.z - p.z);
        this.resolveSwing(p);
        if (this.time - p.swing.start < contactTime + 0.12) return true;
      }
      if (this.time - p.swing.start >= swingDuration) p.swing = undefined;
    }
    const melee = p.kind === "guard",
      range = melee ? 1.06 : p.unit ? 4.3 : p.kind === "keep" ? 4.8 : 5.25;
    if (p.focus && p.focus.hp <= 0) p.focus = undefined;
    let victim = p.focus;
    const marching = !!p.goal;
    if (!victim) {
      let best = melee ? (marching ? 1.5 : 3.2) : range;
      for (const o of this.pieces) {
        if (!o.side || o.side === p.side || o.hp <= 0) continue;
        const dist = distance(p, o) - o.r;
        if (dist <= best) {
          victim = o;
          best = dist;
        }
      }
    }
    // A marching squad engages nearby defenders before resuming the order.
    if (victim && p.focus && p.unit && distance(p, p.focus) > range + p.focus.r) {
      const closer = this.pieces.find((o) => o.unit && o.side !== p.side && o.hp > 0 && distance(p, o) <= range + o.r);
      if (closer) victim = closer;
    }
    if (victim !== p.target) {
      p.target = victim;
      p.rethink = 0;
      p.route = !victim && p.goal ? this.path(p, p.goal) : [];
    }
    if (!victim) return false;
    if (distance(p, victim) > range + victim.r) {
      if (p.unit) {
        if (p.rethink <= 0) {
          p.route = this.path(p, victim);
          p.rethink = 0.52;
        }
        p.charging = melee && victim.unit && distance(p, victim) < 4.6;
        this.move(p, dt);
      }
      return true;
    }
    p.angle = Math.atan2(victim.x - p.x, victim.z - p.z);
    p.route = [];
    if (p.cool <= 0) {
      p.cool = melee ? swingDuration : 1.28;
      const hit = contact(p, victim);
      if (melee) {
        p.swing = { start: this.time - dt, hit, resolved: false, reverse: (p.attacks + p.id) % 2 === 0 };
        this.resolveSwing(p);
      } else {
        const flight = {
          from: { x: p.x, z: p.z },
          altitude: p.unit ? 1.51 : 2.08,
          hit,
          arrival: this.time + travelTime,
        };
        this.flights.push(flight);
        this.effects.push({ at: victim, flight, color: hit.color });
      }
    }
    return true;
  }
  step(dt: number) {
    if (this.winner || dt <= 0 || !Number.isFinite(dt)) return;
    this.time += dt;
    while (this.flights.length && this.flights[0].arrival <= this.time) this.land(this.flights.shift()!.hit);
    if (this.time >= this.nextRaid) {
      this.wave++;
      const wing = this.wave % 2 ? 1 : -1,
        n = Math.min(9, 2 + this.wave);
      for (let j = 0; j < n; j++) {
        const p = this.add(
          j % 4 === 3 ? "sage" : "guard",
          2,
          7.58 + (j % 3) * 0.54,
          wing * (1.9 + 0.67 * Math.floor(j / 3)),
        );
        this.order([p], this.blue, 2);
      }
      this.nextRaid = this.time + Math.max(23, 39 - this.wave * 2);
    }
    for (const p of this.pieces) {
      p.moving = p.charging = false;
      p.cool -= dt;

      p.rethink -= dt;
      if (p.hp <= 0 || !p.side || p.progress < 1) continue;
      if (p.queue.length && (p.clock += dt) >= cost[p.queue[0]][2]) {
        const k = p.queue.shift()!;
        p.clock = 0;
        const gate = { x: p.x + 0.45, z: p.z + p.r + 0.67 };
        let spawn = gate;
        if (this.blocked[cell(gate)]) {
          let best = Infinity;
          cells.forEach((c, i) => {
            if (!this.blocked[i] && distance(c, gate) < best) {
              spawn = c;
              best = distance(c, gate);
            }
          });
        }
        const child = this.add(k, 1, spawn.x, spawn.z);
        if (k === "worker") this.order([child], this.pieces.find((o) => o.kind === "mine")!);
        else this.order([child], { x: -7 + (child.id % 4), z: 2.7 + 0.6 * (child.id % 3) });
        this.effects.push({ at: p, color: 0xffcf5a });
      }
      if (p.kind === "worker" && p.job) {
        this.labor(p, dt);
        continue;
      }
      if ((p.soldier || p.kind === "tower" || p.kind === "keep") && this.fight(p, dt)) continue;
      if (p.goal) {
        if (!p.route.length) p.goal = undefined;
        else this.move(p, dt);
      }
    }
    const units = this.pieces.filter((p) => p.unit && p.hp > 0);
    for (let i = 0; i < units.length; i++)
      for (let j = i + 1; j < units.length; j++) {
        const a = units[i],
          b = units[j],
          d = distance(a, b);
        const spacing = a.side !== b.side && a.soldier && b.soldier ? 1.31 : a.swing || b.swing ? 1.034 : 0.83;
        if (d > spacing) continue;
        const push = (p: Piece, sign: number) => {
          const k = (sign * (spacing - d) * Math.min(0.5, dt * 4)) / (d || 1);
          const x = p.x + (d ? a.x - b.x : 1) * k,
            z = p.z + (a.z - b.z) * k;
          if (
            Math.abs(x) <= 21 &&
            Math.abs(z) <= 11 &&
            (onBridge(z) || Math.abs(x - river(z)) >= 1.8) &&
            !this.blocked[cell({ x, z })]
          ) {
            p.x = x;
            p.z = z;
          }
        };
        push(a, 1);
        push(b, -1);
      }
    if (this.pieces.some((p) => p.hp <= 0)) {
      for (const p of this.pieces) if (p.hp <= 0 && p.unit) this.losses[p.side]++;
      this.pieces = this.pieces.filter((p) => p.hp > 0);
      this.rebuild();
      if (this.blue.hp <= 0) this.winner = 2;
      else if (this.red.hp <= 0) this.winner = 1;
    }
  }
}

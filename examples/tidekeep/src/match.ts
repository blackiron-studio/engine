export type Side = 0 | 1 | 2;
export type Admiral = 1 | 2;
export const islands = [
  { name: "Azure Bay", x: -11.35, z: 1.04, r: 2.88 },
  { name: "Windward", x: -5.94, z: -4.65, r: 2.21 },
  { name: "Rosehaven", x: -5.55, z: 5.86, r: 2.15 },
  { name: "The Crown", x: 0, z: 0.9, r: 2.57 },
  { name: "Pinewatch", x: 5.94, z: -4.65, r: 2.21 },
  { name: "Sunfall", x: 5.55, z: 5.86, r: 2.15 },
  { name: "Ember Bay", x: 11.35, z: 1.04, r: 2.88 },
];
export const lanes = [
  [0, 1],
  [0, 2],
  [0, 3],
  [1, 3],
  [1, 4],
  [2, 3],
  [2, 5],
  [3, 4],
  [3, 5],
  [3, 6],
  [4, 6],
  [5, 6],
];
export const linked = (a: number, b: number) => lanes.some(([i, j]) => (i === a && j === b) || (j === a && i === b));
export type Port = { owner: Side; crew: number; level: number; cooldown: number };
export type Convoy = {
  id: number;
  from: number;
  to: number;
  side: Admiral;
  size: number;
  travel: number;
  duration: number;
};
export type Event = {
  type: "claim" | "reinforce" | "contest" | "sail" | "expand" | "reserve";
  at: number;
  side: Admiral;
  amount: number;
};
export type Difficulty = "Calm" | "Normal" | "Gale";
export const holdTime = 30;
export const reservePrice = 12;
export const cost = (port: Port) => (port.level === 1 ? 16 : 26);
export function perk(i: number) {
  return i === 1 || i === 5
    ? "Windmill · fast growth"
    : i === 2 || i === 4
      ? "Light · fast departures"
      : i === 3
        ? "Double pearls"
        : "Capital";
}
export function recruits(i: number, p: Port) {
  return (i === 0 || i === 6 ? 1.12 : i === 3 ? 0.9 : i === 1 || i === 5 ? 0.96 : 0.65) + 0.5 * (p.level - 1);
}
export const capacity = (p: Port) => 42 + p.level * 18;
export const sent = (p: Port, percent: number) =>
  Math.max(0, Math.min(Math.floor(p.crew) - 1, Math.floor((p.crew * percent) / 100)));
export const distance = (a: number, b: number) => Math.hypot(islands[a].x - islands[b].x, islands[a].z - islands[b].z);
export function sailingTime(a: number, b: number) {
  return (1.5 + (distance(a, b) - islands[a].r - islands[b].r) / 1.32) * (a === 2 || a === 4 ? 0.74 : 1);
}
export class Match {
  phase: "ready" | "live" | "paused" | "over" = "ready";
  time = 0;
  winner: Side = 0;
  reason = "";
  ports: Port[] = islands.map((_, i) => ({
    owner: i === 0 ? 1 : i === 6 ? 2 : 0,
    crew: [34, 8, 10, 16, 8, 10, 34][i],
    level: 1,
    cooldown: 0,
  }));
  fleets: Convoy[] = [];
  pearls = [0, 10, 10];
  hold = [0, 0, 0];
  events: Event[] = [];
  nextAI: number;
  private serial = 0;
  constructor(readonly difficulty: Difficulty = "Normal") {
    this.nextAI = difficulty === "Calm" ? 9 : difficulty === "Gale" ? 2.4 : 5;
  }
  count(side: Admiral) {
    return this.ports.filter((p) => p.owner === side).length;
  }
  launch(side: Admiral, from: number, to: number, percent: number) {
    const p = this.ports[from];
    if (
      !p ||
      p.owner !== side ||
      !linked(from, to) ||
      !Number.isFinite(percent) ||
      percent <= 0 ||
      percent > 100 ||
      this.phase === "over" ||
      this.phase === "paused"
    )
      return false;
    const size = sent(p, percent);
    if (!size) return false;
    this.phase = "live";
    p.crew -= size;
    this.fleets.push({ id: ++this.serial, side, from, to, size, travel: 0, duration: sailingTime(from, to) });
    this.events.push({ type: "sail", side, at: from, amount: size });
    return true;
  }
  buy(side: Admiral, i: number, kind: "expand" | "reserve") {
    const p = this.ports[i];
    if (!p || p.owner !== side || this.phase !== "live") return false;
    const price = kind === "reserve" ? reservePrice : cost(p);
    if (this.pearls[side] < price) return false;
    let amount = 0;
    if (kind === "reserve") {
      if (p.cooldown > 0 || p.crew >= capacity(p) - 0.99) return false;
      p.cooldown = 12;
      amount = Math.min(10, capacity(p) - Math.floor(p.crew));
      p.crew = Math.min(capacity(p), p.crew + amount);
    } else {
      if (p.level >= 3) return false;
      p.level++;
      amount = p.level;
    }
    this.pearls[side] -= price;
    this.events.push({ type: kind, side, at: i, amount });
    return true;
  }
  private land(f: Convoy) {
    const p = this.ports[f.to],
      n = Math.floor(p.crew);
    const type = p.owner === f.side ? "reinforce" : f.size > n ? "claim" : "contest";
    if (type === "reinforce") p.crew = Math.min(capacity(p), p.crew + f.size);
    else if (type === "claim") {
      p.owner = f.side;
      p.crew = f.size - n;
      p.level = Math.max(1, p.level - 1);
      p.cooldown = 0;
    } else p.crew -= f.size;
    this.events.push({ type, at: f.to, side: f.side, amount: f.size });
  }
  private think() {
    let best = -Infinity,
      order: number[] = [];
    const hard = this.difficulty === "Gale";
    const delta = this.ports.map((p, i) =>
      this.fleets.reduce((n, f) => (f.to === i ? n + (f.side === 2 ? f.size : -f.size) : n), 0),
    );
    for (let i = 0; i < 7; i++) {
      const p = this.ports[i];
      if (p.owner !== 2) continue;
      if (delta[i] < -p.crew + 3) this.buy(2, i, "reserve");
      const available = Math.floor((p.crew + Math.min(0, delta[i])) * (hard ? 0.78 : 0.67));
      if (available < 5) continue;
      for (let j = 0; j < 7; j++) {
        if (!linked(i, j)) continue;
        const target = this.ports[j],
          friendly = target.owner === 2;
        if (friendly && (delta[j] + target.crew > 4 || delta[j] >= 0)) continue;
        if (!friendly && delta[j] > target.crew) continue;
        const needed = friendly
          ? Math.max(0, -delta[j] - target.crew)
          : target.crew - delta[j] + (target.owner === 1 ? sailingTime(i, j) * recruits(j, target) : 0);
        if (available <= needed && !friendly && p.crew < 48) continue;
        const score =
          (friendly ? 14 : target.owner === 1 ? 9 : 5) +
          (j === 3 ? 4 : 0) +
          Math.min(13, available - needed) -
          sailingTime(i, j);
        if (score > best) {
          best = score;
          order = [i, j, Math.min(92, (100 * (Math.min(available, Math.ceil(needed) + 6) + 0.25)) / p.crew)];
        }
      }
    }
    if (order.length) this.launch(2, order[0], order[1], order[2]);
    else {
      // Relay surplus to a frontier port when every immediate neighbour is friendly.
      for (const [i, p] of this.ports.entries()) {
        if (p.owner !== 2 || p.crew < 22) continue;
        const neighbours = this.ports.map((_, j) => j).filter((j) => linked(i, j));
        if (neighbours.some((j) => this.ports[j].owner !== 2)) continue;
        const dest = neighbours
          .filter((j) => this.ports.some((t, k) => linked(j, k) && t.owner !== 2))
          .sort((a, b) => this.ports[a].crew + delta[a] - this.ports[b].crew - delta[b])[0];
        if (dest !== undefined && this.ports[dest].crew < 40 && this.launch(2, i, dest, 50)) break;
      }
    }
    if (this.difficulty !== "Calm") for (const i of [3, 6, 4, 5, 1, 2, 0]) if (this.buy(2, i, "expand")) break;
  }
  step(dt: number) {
    if (this.phase !== "live" || dt <= 0 || !Number.isFinite(dt)) return;
    this.time += dt;
    for (const [i, p] of this.ports.entries())
      if (p.owner) {
        p.cooldown = Math.max(0, p.cooldown - dt);
        p.crew = Math.min(capacity(p), p.crew + dt * recruits(i, p));
        this.pearls[p.owner] = Math.min(99, this.pearls[p.owner] + dt * (i === 3 ? 0.66 : 0.33));
      }
    for (const f of this.fleets) if ((f.travel += dt) >= f.duration) this.land(f);
    this.fleets = this.fleets.filter((f) => f.travel < f.duration);
    for (const side of [1, 2] as const) {
      const n = this.count(side);
      this.hold[side] = n >= 4 ? this.hold[side] + dt : 0;
      if (!n && !this.fleets.some((f) => f.side === side)) {
        this.winner = side === 1 ? 2 : 1;
        this.reason = "All rival ports and fleets are gone.";
      } else if (this.hold[side] >= holdTime) {
        this.winner = side;
        this.reason = "Four or more ports held for 30 seconds.";
      }
      if (this.winner) {
        this.phase = "over";
        return;
      }
    }
    if (this.time >= this.nextAI) {
      this.nextAI = this.time + (this.difficulty === "Calm" ? 8 : this.difficulty === "Gale" ? 2.6 : 4.7);
      this.think();
    }
  }
}

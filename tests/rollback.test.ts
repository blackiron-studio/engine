// Two to three copies of one small deterministic game, played over a simulated network.

import { describe, expect, test } from "bun:test";
import { Rng } from "../src/core/index.ts";
import { actionHeld, Channel, LoopbackNet, type LoopbackOptions, Match, MatchRooms, type MatchStart, packActions, Peer, type RollbackGame, type RollbackOptions, RollbackSession, WebNet } from "../src/net/index.ts";
import { relayServer } from "../cli/commands/relay.ts";

interface State { x: number[]; hp: number[]; held: number[]; rng: number; frame: number }

/** Fighters that walk (1, 2) and punch (4) for random damage: order, timing and chance all matter. */
class Duel implements RollbackGame<State, number> {
  state: State;
  shown = 0;
  /** Set to break determinism from that frame on. */
  drift = Infinity;
  constructor(players: number, seed: number) {
    this.state = { x: Array.from({ length: players }, (_, i) => i * 40), hp: Array(players).fill(5000), held: Array(players).fill(0), rng: new Rng(seed).state, frame: 0 };
  }
  save(): State { return structuredClone(this.state); }
  load(s: State): void { this.state = structuredClone(s); }
  step(inputs: readonly number[], frame: number, replaying: boolean): void {
    const s = this.state, rng = new Rng();
    rng.state = s.rng;
    expect(frame).toBe(s.frame);
    inputs.forEach((bits, p) => {
      if (bits & 1) s.x[p] -= 2;
      if (bits & 2) s.x[p] += 2;
      if (bits & 4 && !(s.held[p] & 4)) s.x.forEach((x, o) => { if (o !== p && Math.abs(x - s.x[p]) < 50) s.hp[o] -= rng.int(1, 9); });
      s.held[p] = bits;
    });
    if (frame >= this.drift) s.x[0]++;
    s.rng = rng.state;
    s.frame++;
    if (!replaying) this.shown++;
  }
}

/** A player who holds things for a while, as thumbs do. */
function thumbs(seed: number): () => number {
  const rng = new Rng(seed);
  let bits = 0, left = 0;
  return () => {
    if (left-- <= 0) { bits = rng.int(0, 7); left = rng.int(3, 25); }
    return bits;
  };
}

interface Side { match: Match; channel: Channel; game: Duel; session: RollbackSession<State, number>; press: () => number; start: MatchStart; presence: string[]; refused: string[] }

function table(players: number, link: LoopbackOptions, extra: Partial<RollbackOptions<State, number>> = {}, rooms: { graceMs?: number } = {}) {
  const net = new LoopbackNet({ manual: true, seed: 3, ...link });
  const server = new MatchRooms({ players, timers: net.timers, ...rooms });
  net.listen("wss://play.test", (socket) => server.accept(new Peer(socket, { timers: net.timers })));
  const sides: Side[] = [];
  const sit = (opts = {}): Side => {
    const channel = new Channel({ net, url: "wss://play.test", backoff: { min: 100, max: 200 }, random: () => 0 });
    const side = { channel, match: new Match(channel, opts), press: thumbs(sides.length + 10), presence: [], refused: [] } as unknown as Side;
    side.match.onStart((start) => {
      side.start = start;
      side.game = new Duel(start.players, start.seed);
      side.session = side.match.play({ game: side.game, idle: 0, valid: (i) => Number.isInteger(i), ...extra });
    });
    side.match.onPresence((seat, now) => side.presence.push(`${seat} ${now}`));
    side.match.onRefused((r) => side.refused.push(r));
    channel.open();
    sides.push(side);
    return side;
  };
  /** Play `ticks` fixed steps on every side given. */
  const play = async (ticks: number, who = sides, still = false) => {
    for (let t = 0; t < ticks; t++) {
      for (const s of who) s.session?.advance(still ? 0 : s.press());
      await net.advance(1000 / 60);
    }
  };
  return { net, server, sides, sit, play };
}

/** Run everyone to the same frame with nothing pressed, so that all is settled. */
async function finish(t: ReturnType<typeof table>, who = t.sides): Promise<void> {
  await t.play(60, who, true);
  const end = Math.max(...who.map((s) => s.session.frame));
  for (let i = 0; i < 300 && who.some((s) => s.session.frame < end || s.session.confirmed < end - 1); i++) {
    for (const s of who) if (s.session.frame < end) s.session.advance(0); else s.session.resend();
    await t.net.advance(1000 / 60);
  }
  // The last corrections are made by the next frame.
  for (const s of who) { (s.session as unknown as { correct(): void }).correct(); expect(s.session.frame).toBe(end); }
}

describe("rollback", () => {
  test("two players on a bad connection end in the same state", async () => {
    const t = table(2, { latency: 35, jitter: 15, loss: 0.02 });
    t.sit({ data: "Ada" }); t.sit({ data: "Bo" });
    await t.net.advance(400);
    const [a, b] = t.sides;
    expect([a.start.seat, b.start.seat]).toEqual([0, 1]);
    expect(a.start.data).toEqual(["Ada", "Bo"]);
    expect(a.start.seed).toBe(b.start.seed);
    await t.play(600);
    expect(a.session.stats.rollbacks).toBeGreaterThan(20);
    expect(a.session.stats.deepest).toBeLessThanOrEqual(8);
    await finish(t);
    expect(a.game.state).toEqual(b.game.state);
    expect(a.game.state.hp[0]).toBeLessThan(5000);
    expect(a.session.desync ?? b.session.desync).toBeNull();
    // Every frame is shown once, however often it was corrected.
    expect(a.game.shown).toBe(a.session.frame);
    const held = (a.session as unknown as { states: Map<number, unknown>; inputs: Map<number, unknown>[] });
    expect(held.states.size).toBeLessThan(80);
    expect(held.inputs[0].size + held.inputs[1].size).toBeLessThan(80);
  }, 20000);

  test("a perfect link with delay enough never goes back", async () => {
    const t = table(2, { latency: 5 }, { inputDelay: 3 });
    t.sit(); t.sit();
    await t.net.advance(100);
    await t.play(200);
    expect(t.sides[0].session.stats.rollbacks + t.sides[1].session.stats.rollbacks).toBe(0);
    expect(t.sides[0].session.stats.waited).toBeLessThan(3);
  }, 20000);

  test("a side that started earlier lets the other catch up", async () => {
    const t = table(2, { latency: 30 });
    t.sit(); t.sit();
    await t.net.advance(300);
    const [a, b] = t.sides;
    await t.play(8, [a]);
    expect(a.session.frame - b.session.frame).toBeGreaterThan(5);
    await t.play(400);
    expect(Math.abs(a.session.frame - b.session.frame)).toBeLessThanOrEqual(1);
    expect(a.session.stats.skipped).toBeGreaterThan(3);
    expect(b.session.stats.skipped).toBeLessThanOrEqual(1);
  }, 20000);

  test("a dropped connection pauses both and play goes on after it returns", async () => {
    const t = table(2, { latency: 20 });
    t.sit(); t.sit();
    await t.net.advance(300);
    const [a, b] = t.sides;
    await t.play(100);
    t.net.dropAll();
    const at = a.session.frame;
    await t.play(5);
    expect(a.session.frame).toBeGreaterThan(at);
    expect(a.session.frame).toBeLessThan(at + 14);
    await t.play(120);
    expect(a.presence.concat(b.presence).join()).toContain("back");
    expect(a.session.frame).toBeGreaterThan(at + 60);
    await finish(t);
    expect(a.game.state).toEqual(b.game.state);
  }, 20000);

  test("three play on when one leaves", async () => {
    const t = table(3, { latency: 20, jitter: 10 }, {}, { graceMs: 500 });
    t.sit(); t.sit(); t.sit();
    await t.net.advance(300);
    const [a, b, c] = t.sides;
    await t.play(120);
    c.channel.close();
    await t.play(150, [a, b]);
    const seat = c.start.seat;
    expect(a.presence).toEqual([`${seat} away`, `${seat} left`]);
    expect(a.session.frame).toBeGreaterThan(180);
    await finish(t, [a, b]);
    expect(a.game.state).toEqual(b.game.state);
    expect(a.game.state.held[seat]).toBe(0);
    a.match.leave(); b.match.leave();
    await t.net.advance(100);
    expect(t.server.size).toBe(0);
  }, 20000);

  test("a rematch in the same room starts clean", async () => {
    const t = table(2, { latency: 25 });
    t.sit(); t.sit();
    await t.net.advance(300);
    await t.play(60);
    for (const s of t.sides) {
      s.game = new Duel(2, 99);
      s.session = s.match.play({ game: s.game, idle: 0 });
      await t.play(3, [s]);
    }
    await t.play(120);
    await finish(t);
    expect(t.sides[0].game.state).toEqual(t.sides[1].game.state);
    expect(t.sides[0].session.stats.waited).toBeLessThan(10);
  }, 20000);

  test("games that run apart are noticed", async () => {
    const found: unknown[] = [];
    const t = table(2, { latency: 20 }, { checkEvery: 30, onDesync: (d) => found.push(d) });
    t.sit(); t.sit();
    await t.net.advance(300);
    t.sides[1].game.drift = 70;
    await t.play(150);
    expect(found).toHaveLength(2);
    for (const player of [0, 1]) expect(found).toContainEqual({ frame: 90, player });
  }, 20000);

  test("rooms by code, full rooms, seats given up before the start", async () => {
    const t = table(2, { latency: 1 });
    const early = t.sit({ room: "KO" });
    await t.net.advance(20);
    early.match.leave();
    await t.net.advance(20);
    expect(t.server.size).toBe(0);
    const a = t.sit({ room: "KO" }), other = t.sit();
    await t.net.advance(20);
    expect([a.start, other.start]).toEqual([undefined, undefined] as never);
    const b = t.sit({ room: "KO" });
    await t.net.advance(20);
    const late = t.sit({ room: "KO" });
    await t.net.advance(20);
    expect([a.start.seat, b.start.seat]).toEqual([0, 1]);
    expect(late.refused).toEqual(["full"]);
    expect(other.start).toBeUndefined();
  });

  test("someone waiting moves up when the player before them goes", async () => {
    const t = table(3, { latency: 1 });
    const [a, b] = [t.sit(), t.sit()];
    await t.net.advance(20);
    a.channel.close();
    await t.net.advance(20);
    const c = t.sit(), d = t.sit();
    await t.net.advance(20);
    expect([b.start.seat, c.start.seat, d.start.seat]).toEqual([0, 1, 2]);
    // And their inputs go out under the number they ended up with.
    await t.play(30, [b, c, d]);
    expect(c.session.confirmed).toBeGreaterThan(10);
  });
});

describe("rollback without a network", () => {
  test("couch play: two local players, no delay, nothing sent", () => {
    const game = new Duel(2, 1);
    let sent = 0;
    const s = new RollbackSession({ game, players: 2, local: [0, 1], idle: 0, send: () => sent++ });
    for (let i = 0; i < 50; i++) expect(s.advance(2, 1)).toBe(true);
    expect(game.state.x).toEqual([100, -60]);
    expect([sent, s.stats.rollbacks, s.confirmed]).toEqual([0, 0, 49]);
    expect(() => s.advance(1)).toThrow("2 input");
  });

  test("malformed messages change nothing", () => {
    const game = new Duel(2, 1);
    const s = new RollbackSession<State, number>({ game, players: 2, local: 0, idle: 0, send: () => {}, valid: (i) => Number.isInteger(i) });
    const good = { p: 1, f: 0, i: [1], n: 1, a: [0, 0], v: [0, 0] };
    for (const bad of [null, 3, "x", {}, { ...good, p: 0 }, { ...good, p: 9 }, { ...good, f: -1 }, { ...good, i: "1" }, { ...good, i: ["x"] }, { ...good, n: "now" }, { ...good, f: 5 }]) s.receive(bad);
    expect((s as unknown as { last: number[] }).last).toEqual([1, -1]);
    s.receive({ ...good, i: Array(5000).fill(1), a: [9999, 0], v: ["?"] });
    expect((s as unknown as { last: number[] }).last).toEqual([1, 600]);
    expect(() => new RollbackSession({ game, players: 2, local: 2, idle: 0, send: () => {} })).toThrow("from 0 to 1");
  });

  test("actions pack into bits", () => {
    const names = ["left", "right", "punch"];
    const bits = packActions({ isDown: (n) => n !== "right" }, names);
    expect(names.map((n) => actionHeld(bits, names, n))).toEqual([true, false, true]);
    expect(actionHeld(bits, names, "kick")).toBe(false);
  });
});

test("a match over real WebSockets, through the relay command", async () => {
  const relay = relayServer({ port: 0, players: 2 });
  try {
    const sides = await Promise.all([0, 1].map(async (i) => {
      const channel = new Channel({ net: new WebNet(), url: `ws://localhost:${relay.port}` });
      const match = new Match(channel, { room: "real" });
      const start = new Promise<MatchStart>((done) => match.onStart(done));
      channel.open();
      const { players, seed } = await start;
      const game = new Duel(players, seed);
      return { channel, game, press: thumbs(i + 1), session: match.play({ game, idle: 0 }) };
    }));
    const until = Date.now() + 8000;
    while (Date.now() < until && sides.some((s) => s.session.confirmed < 119)) {
      for (const s of sides) if (s.session.frame < 120) s.session.advance(s.session.frame < 100 ? s.press() : 0); else s.session.resend();
      await new Promise((done) => setTimeout(done, 1));
    }
    for (const s of sides) (s.session as unknown as { correct(): void }).correct();
    expect(sides.map((s) => s.session.confirmed)).toEqual([119, 119]);
    expect(sides[0].game.state).toEqual(sides[1].game.state);
    for (const s of sides) s.channel.close();
  } finally {
    relay.stop();
  }
}, 15000);

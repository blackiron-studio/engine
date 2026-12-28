// Matches over a relay: a small server that seats players, starts them together and passes
// their inputs on, and the client's side of it. The server never runs the game, so one process
// carries many matches; every player's own `RollbackSession` does the rest.

import type { Channel, Peer } from "./realtime.ts";
import { realTimers, type Timers } from "./types.ts";
import { type RollbackMessage, type RollbackOptions, RollbackSession } from "./rollback.ts";

export interface MatchStart {
  /** This device's player, from 0. */
  seat: number;
  players: number;
  /** The same number for everyone: seed the game's Rng with it. */
  seed: number;
  /** What each player joined with, by seat: a name, a chosen fighter. From other players, so check it. */
  data: unknown[];
}

/** A player lost their connection and may return, returned, or is gone for good. */
export type Presence = "away" | "back" | "left";

interface Joining {
  room?: string;
  token?: string;
  data?: unknown;
}

interface Seat {
  token: string;
  peer: Peer | null;
  data: unknown;
  grace: unknown;
  left: boolean;
}

interface Room {
  code: string;
  open: boolean;
  seats: Seat[];
  seed: number;
  started: boolean;
}

export interface MatchRoomsOptions {
  /** Players a match starts with; 2 by default. */
  players?: number;
  /** Milliseconds a player may be disconnected before they have left; 15 seconds by default. */
  graceMs?: number;
  /** Rooms held at once; joining a new one beyond that is refused. 1000 by default. */
  maxRooms?: number;
  timers?: Timers;
}

/**
 * The server's side. Hand every accepted connection to `accept`:
 *
 *     const rooms = new MatchRooms({ players: 2 });
 *     onConnection((socket) => rooms.accept(new Peer(socket, { maxMessageLength: 16 * 1024 })));
 */
export class MatchRooms {
  private readonly rooms = new Map<string, Room>();
  private readonly players: number;
  private readonly grace: number;
  private readonly max: number;
  private readonly timers: Timers;
  private made = 0;

  constructor(opts: MatchRoomsOptions = {}) {
    this.players = opts.players ?? 2;
    if (!Number.isInteger(this.players) || this.players < 2) throw new RangeError(`A match needs at least two players, not ${this.players}`);
    this.grace = opts.graceMs ?? 15000;
    this.max = opts.maxRooms ?? 1000;
    this.timers = opts.timers ?? realTimers;
  }

  /** Rooms with somebody in them. */
  get size(): number {
    return this.rooms.size;
  }

  accept(peer: Peer): void {
    let room: Room | null = null;
    // Looked up each time: seats move up before the start, and a player who came back on
    // another connection took theirs over.
    const mine = () => {
      const seat = room ? room.seats.findIndex((s) => s.peer === peer) : -1;
      return room && seat >= 0 ? { room, seat } : null;
    };
    peer.on<Joining>("match:join", (j) => {
      if (mine()) return;
      const got = this.join(peer, j && typeof j === "object" ? j : {});
      if (typeof got === "string") peer.send("match:refused", { reason: got });
      else room = got;
    });
    peer.on<RollbackMessage<unknown>>("match:play", (m) => {
      const here = mine();
      if (!here?.room.started || !m || typeof m !== "object") return;
      // Nobody can play for somebody else.
      this.tell(here.room, "match:play", { ...m, p: here.seat }, here.seat);
    });
    peer.on("match:leave", () => {
      const here = mine();
      if (here) this.leave(here.room, here.seat);
    });
    peer.onClose(() => {
      const here = mine();
      if (here) this.away(here.room, here.seat);
    });
  }

  private tell(room: Room, type: string, data: unknown, except = -1): void {
    room.seats.forEach((s, i) => { if (i !== except) s.peer?.send(type, data); });
  }

  /** The room joined, or why not. */
  private join(peer: Peer, j: Joining): Room | string {
    if (typeof j.token === "string") {
      for (const room of this.rooms.values()) {
        const seat = room.seats.findIndex((s) => s.token === j.token && !s.left);
        if (seat < 0) continue;
        this.back(room, seat, peer);
        return room;
      }
      return "gone";
    }
    const named = typeof j.room === "string" && j.room !== "";
    if (named && (j.room as string).length > 64) return "bad room";
    let room = named ? this.rooms.get(`=${j.room}`) : [...this.rooms.values()].find((r) => r.open && !r.started);
    if (room?.started) return "full";
    if (!room) {
      if (this.rooms.size >= this.max) return "busy";
      const code = named ? `=${j.room}` : `~${++this.made}`;
      room = { code, open: !named, seats: [], seed: 0, started: false };
      this.rooms.set(code, room);
    }
    const seat = room.seats.push({ token: crypto.randomUUID(), peer, data: j.data, grace: null, left: false }) - 1;
    this.seat(room, seat);
    if (room.seats.length === this.players) {
      room.started = true;
      room.seed = crypto.getRandomValues(new Uint32Array(1))[0];
      room.seats.forEach((_, i) => this.start(room, i));
    }
    return room;
  }

  private seat(room: Room, seat: number): void {
    room.seats[seat].peer?.send("match:seat", { token: room.seats[seat].token });
  }

  private start(room: Room, seat: number): void {
    room.seats[seat].peer?.send("match:start", { seat, players: this.players, seed: room.seed, data: room.seats.map((s) => s.data ?? null) } satisfies MatchStart);
  }

  private back(room: Room, seat: number, peer: Peer): void {
    const s = room.seats[seat];
    this.timers.clear(s.grace);
    s.grace = null;
    const old = s.peer;
    s.peer = peer;
    // The old connection may not know yet that it is dead.
    if (old) old.close(4001, "joined again");
    this.seat(room, seat);
    if (room.started) {
      // They may have missed the start, or a player leaving.
      this.start(room, seat);
      room.seats.forEach((o, i) => { if (i !== seat && (o.left || !o.peer)) peer.send("match:presence", { seat: i, now: o.left ? "left" : "away" }); });
      this.tell(room, "match:presence", { seat, now: "back" }, seat);
    }
  }

  private away(room: Room, seat: number): void {
    const s = room.seats[seat];
    s.peer = null;
    if (!room.started) return this.leave(room, seat);
    this.tell(room, "match:presence", { seat, now: "away" });
    s.grace = this.timers.set(() => this.leave(room, seat), this.grace);
  }

  private leave(room: Room, seat: number): void {
    const s = room.seats[seat];
    s.peer = null;
    this.timers.clear(s.grace);
    if (room.started) {
      s.left = true;
      this.tell(room, "match:presence", { seat, now: "left" });
    } else {
      // Nobody has been told their number yet: close the gap. Those behind move up.
      room.seats.splice(seat, 1);
    }
    if (room.seats.every((o) => o.left)) this.rooms.delete(room.code);
  }
}

export interface MatchOptions {
  /** Players who give the same code meet; without one, with whoever is waiting. */
  room?: string;
  /** Told to everyone at the start: a name, a chosen fighter. JSON. */
  data?: unknown;
}

/** The player's side: joins over a `Channel`, comes back after a lost connection, and carries a session's messages. */
export class Match {
  /** Set once every seat is taken. */
  start: MatchStart | null = null;
  /** The session being played. */
  session: RollbackSession<unknown, unknown> | null = null;
  private readonly channel: Channel;
  private readonly opts: MatchOptions;
  private token: string | null = null;
  private round = 0;
  private readonly left = new Set<number>();
  private readonly startListeners = new Set<(s: MatchStart) => void>();
  private readonly presenceListeners = new Set<(seat: number, now: Presence) => void>();
  private readonly refusedListeners = new Set<(reason: string) => void>();
  private readonly unhook: (() => void)[];

  /** Joins as soon as the channel is open, and again each time it reopens. */
  constructor(channel: Channel, opts: MatchOptions = {}) {
    this.channel = channel;
    this.opts = opts;
    this.unhook = [
      channel.onStatus((s) => { if (s === "open") this.join(); }),
      channel.on<{ token: string }>("match:seat", (m) => { this.token = m.token; }),
      channel.on<MatchStart>("match:start", (m) => {
        if (this.start) return;
        this.start = m;
        for (const cb of [...this.startListeners]) cb(m);
      }),
      channel.on<{ seat: number; now: Presence }>("match:presence", (m) => {
        if (m.now === "left") {
          if (this.left.has(m.seat)) return;
          this.left.add(m.seat);
          this.session?.drop(m.seat);
        }
        for (const cb of [...this.presenceListeners]) cb(m.seat, m.now);
      }),
      channel.on<{ reason: string }>("match:refused", (m) => {
        // Our seat was given up before the match began: take a new one.
        if (m.reason === "gone" && !this.start) {
          this.token = null;
          return this.join();
        }
        for (const cb of [...this.refusedListeners]) cb(m.reason);
      }),
      channel.on<RollbackMessage<unknown> & { r: number }>("match:play", (m) => { if (m?.r === this.round) this.session?.receive(m); }),
    ];
    if (channel.status === "open") this.join();
  }

  private join(): void {
    this.channel.send("match:join", this.token ? { token: this.token } : { room: this.opts.room, data: this.opts.data });
  }

  /** Every seat is taken: make the game and its `play` session. Called at once if that already happened. */
  onStart(cb: (start: MatchStart) => void): () => void {
    this.startListeners.add(cb);
    if (this.start) cb(this.start);
    return () => this.startListeners.delete(cb);
  }

  /** Another player lost their connection, came back or left. After "left" the session plays on with their input idle. */
  onPresence(cb: (seat: number, now: Presence) => void): () => void {
    this.presenceListeners.add(cb);
    return () => this.presenceListeners.delete(cb);
  }

  /** The server turned us away: "full", "busy", "bad room", or "gone" when we were away too long. */
  onRefused(cb: (reason: string) => void): () => void {
    this.refusedListeners.add(cb);
    return () => this.refusedListeners.delete(cb);
  }

  /**
   * A session for this match, wired to the others. For a rematch call it again on every side:
   * messages of the last round are told apart.
   */
  play<S, I>(opts: Omit<RollbackOptions<S, I>, "players" | "local" | "send">): RollbackSession<S, I> {
    const { start } = this;
    if (!start) throw new Error("The match has not started: call play from onStart");
    const r = ++this.round;
    const session = new RollbackSession<S, I>({
      ...opts,
      players: start.players,
      local: start.seat,
      // While the link is down the session keeps what the others lack, so nothing need queue.
      send: (m) => { if (this.channel.status === "open") this.channel.send("match:play", { ...m, r }); },
    });
    this.session = session as unknown as RollbackSession<unknown, unknown>;
    for (const seat of this.left) session.drop(seat);
    return session;
  }

  /** Leave for good; the channel stays open. */
  leave(): void {
    if (this.channel.status === "open") this.channel.send("match:leave");
    for (const off of this.unhook) off();
    this.session = null;
  }
}

// Rollback play over any link: every player runs the whole game, sends only inputs, and guesses
// that the others keep doing what they did last. When a real input differs from the guess, the
// session goes back to that frame and runs forward again with the truth. This is how fighting
// games feel local online, and it fits co-op for two to four players as well.
//
// It asks one thing of the game: the same state and the same inputs must give the same next
// state. Keep the state in one place, step it by whole frames, and draw random numbers from an
// Rng whose `state` is saved with the rest.

import { hashString } from "../core/rng.ts";

export interface RollbackGame<S, I> {
  /** A copy of everything `step` reads or writes. Called every frame, so keep it small. */
  save(): S;
  /** Put a saved state back. Copy out of it: the same state may be loaded again. */
  load(state: S): void;
  /**
   * Play one frame with one input per player. While `replaying`, a frame that was already shown
   * is being corrected: change the state, but start no sounds, particles or shakes.
   */
  step(inputs: readonly I[], frame: number, replaying: boolean): void;
}

/** What one side tells the others, every frame. Plain JSON. */
export interface RollbackMessage<I> {
  /** Whose inputs these are. */
  p: number;
  /** Frame of the first input. */
  f: number;
  /** Inputs from `f` on: all the others have not acknowledged, so a lost message costs nothing. */
  i: I[];
  /** The frame the sender is on. */
  n: number;
  /** Last frame of each player's inputs the sender has. */
  a: number[];
  /** How far ahead of each player the sender sees itself, in frames. */
  v: number[];
  /** A settled frame and the checksum of the state before it. */
  c?: [number, number];
}

export interface Desync {
  /** The states differ at this frame, or up to `checkEvery` frames before. */
  frame: number;
  /** The player whose game went another way. */
  player: number;
}

export interface RollbackOptions<S, I> {
  game: RollbackGame<S, I>;
  /** Players in all. */
  players: number;
  /** The player or players on this device. With every player local, nothing is predicted or sent. */
  local: number | readonly number[];
  /** The input of a player doing nothing: before their first, and after they leave. */
  idle: I;
  /** Send a message to every other player's `receive`. */
  send(message: RollbackMessage<I>): void;
  /**
   * Frames between a press and its effect; 2 by default. Each one hides a frame of network delay
   * and adds 1/60 s before the player's own character answers.
   */
  inputDelay?: number;
  /** Frames to run ahead of the others' inputs before waiting for them; 8 by default. */
  maxRollback?: number;
  /** Compare two inputs. By their JSON when absent; give one for objects built in varying order. */
  same?(a: I, b: I): boolean;
  /** Whether something received is an input. Without it any JSON is taken. */
  valid?(input: unknown): boolean;
  /** A number that differs when two states do; a hash of the state's JSON by default. */
  checksum?(state: S): number;
  /** Frames between checksums; 60 by default, and 0 turns them off. */
  checkEvery?: number;
  /** Two games ran apart: a step that is not deterministic, or a different version. End the match. */
  onDesync?(d: Desync): void;
}

/** Most frames of input taken ahead of our own, so a faulty peer cannot fill the memory. */
const MAX_AHEAD = 600;

const isCount = (v: unknown): v is number => Number.isInteger(v);

export class RollbackSession<S, I> {
  /** The next frame to play. */
  frame = 0;
  /** True while the last `advance` waited for another player. */
  waiting = false;
  /** Set once two games ran apart. */
  desync: Desync | null = null;
  readonly stats = {
    /** Times play went back. */
    rollbacks: 0,
    /** Frames the last one went back, and the most so far. */
    depth: 0,
    deepest: 0,
    /** Frames held to wait for a player, and to let one who is behind catch up. */
    waited: 0,
    skipped: 0,
  };
  private readonly opts: RollbackOptions<S, I>;
  private readonly locals: readonly number[];
  private readonly remotes: readonly number[];
  private readonly delay: number;
  private readonly limit: number;
  private readonly checkEvery: number;
  /** Known inputs of each player by frame, without gaps up to `last`. */
  private readonly inputs: Map<number, I>[];
  private readonly last: number[];
  private readonly gone: boolean[];
  /** The inputs each frame was played with, to see which guesses were wrong. */
  private readonly used = new Map<number, I[]>();
  /** The state before each frame that may still change. */
  private readonly states = new Map<number, S>();
  /** First frame played on a wrong guess. */
  private wrong = Infinity;
  /** `acked[r][l]`: last frame of local player l's inputs that remote player r has. */
  private readonly acked: number[][];
  /** Frames we see ourselves ahead of each player, and they of us. */
  private readonly ahead: number[];
  private readonly theirs: number[];
  private lastSkip = 0;
  private nextCheck: number;
  private readonly sums = new Map<number, number>();
  private readonly theirSums = new Map<string, { frame: number; player: number; sum: number }>();
  private settled: [number, number] | null = null;

  constructor(opts: RollbackOptions<S, I>) {
    this.opts = opts;
    const n = opts.players;
    if (!isCount(n) || n < 1) throw new RangeError(`A match needs at least one player, not ${n}`);
    this.locals = typeof opts.local === "number" ? [opts.local] : [...opts.local];
    if (this.locals.length === 0 || new Set(this.locals).size !== this.locals.length || this.locals.some((p) => !isCount(p) || p < 0 || p >= n)) throw new RangeError(`Local players must be different numbers from 0 to ${n - 1}`);
    const everyone = Array.from({ length: n }, (_, p) => p);
    this.remotes = everyone.filter((p) => !this.locals.includes(p));
    // Nothing to hide when nobody is far away.
    this.delay = this.remotes.length ? (opts.inputDelay ?? 2) : (opts.inputDelay ?? 0);
    this.limit = opts.maxRollback ?? 8;
    this.checkEvery = opts.checkEvery ?? 60;
    for (const [name, v] of [["inputDelay", this.delay], ["maxRollback", this.limit], ["checkEvery", this.checkEvery]] as const) if (!isCount(v) || v < 0) throw new RangeError(`${name} must be a whole number of frames, not ${v}`);
    this.nextCheck = this.checkEvery || Infinity;
    this.inputs = everyone.map(() => new Map());
    this.last = everyone.map(() => -1);
    this.gone = everyone.map(() => false);
    this.acked = everyone.map(() => everyone.map(() => -1));
    this.ahead = everyone.map(() => 0);
    this.theirs = everyone.map(() => 0);
    for (const p of this.locals) for (let f = 0; f < this.delay; f++) this.put(p, opts.idle);
  }

  /** The last frame whose inputs are all known: what happened up to it is final. */
  get confirmed(): number {
    let c = this.frame - 1;
    for (let p = 0; p < this.last.length; p++) if (!this.gone[p]) c = Math.min(c, this.last[p]);
    return c;
  }

  /** Frames this side runs ahead of the slowest other player; `advance` holds a frame now and then to level it. */
  get lead(): number {
    let lead = 0;
    for (const p of this.remotes) if (!this.gone[p]) lead = Math.max(lead, (this.ahead[p] - this.theirs[p]) / 2);
    return lead;
  }

  private put(p: number, input: I): void {
    this.inputs[p].set(++this.last[p], input);
  }

  /**
   * Play the next frame: call it once per fixed step, with one input per local player in the
   * order of `local`. False when the frame was held, to wait for a player who is too far behind
   * or to let the others catch up; draw the state as it is and call again next step.
   */
  advance(...local: I[]): boolean {
    if (local.length !== this.locals.length) throw new RangeError(`advance needs ${this.locals.length} input(s), one per local player, not ${local.length}`);
    this.correct();
    // Playing this frame would guess every one after the last we know of everybody.
    let known = Infinity;
    for (const p of this.remotes) if (!this.gone[p]) known = Math.min(known, this.last[p]);
    this.waiting = this.frame - known > this.limit;
    if (this.waiting) {
      this.stats.waited++;
      // Their input or our last message may be lost: say it again, ten times a second.
      if (this.stats.waited % 6 === 0) this.resend();
      return false;
    }
    const lead = this.lead;
    if (lead >= 0.75 && this.frame - this.lastSkip >= Math.max(2, 30 / lead)) {
      this.lastSkip = this.frame;
      this.stats.skipped++;
      return false;
    }
    this.locals.forEach((p, k) => this.put(p, local[k]));
    this.states.set(this.frame, this.opts.game.save());
    this.play(this.frame, false);
    this.frame++;
    this.settle();
    this.resend();
    return true;
  }

  /** Send the inputs others may lack, without playing a frame; for a finished match that waits on its last ones. */
  resend(): void {
    if (this.remotes.every((p) => this.gone[p])) return;
    for (const p of this.locals) {
      let from = this.last[p];
      for (const r of this.remotes) if (!this.gone[r]) from = Math.min(from, this.acked[r][p]);
      const i: I[] = [];
      for (let f = from + 1; f <= this.last[p]; f++) i.push(this.inputs[p].get(f) as I);
      const m: RollbackMessage<I> = { p, f: from + 1, i, n: this.frame, a: [...this.last], v: this.ahead.map((v) => Math.round(v * 10) / 10) };
      if (this.settled) m.c = this.settled;
      this.opts.send(m);
    }
  }

  /** Take in what another player's session sent. Anything malformed is ignored. */
  receive(message: unknown): void {
    const m = message as RollbackMessage<I>;
    if (!m || typeof m !== "object" || !this.remotes.includes(m.p) || this.gone[m.p] || !isCount(m.f) || m.f < 0 || !Array.isArray(m.i) || !isCount(m.n)) return;
    if (this.opts.valid && !m.i.every((i) => this.opts.valid?.(i))) return;
    const p = m.p;
    for (let k = 0; k < m.i.length; k++) {
      const f = m.f + k;
      if (f <= this.last[p]) continue;
      if (f !== this.last[p] + 1 || f > this.frame + MAX_AHEAD) break;
      this.put(p, m.i[k]);
      const guess = this.used.get(f);
      if (guess && !this.same(guess[p], m.i[k])) this.wrong = Math.min(this.wrong, f);
    }
    if (Array.isArray(m.a)) for (const l of this.locals) if (isCount(m.a[l])) this.acked[p][l] = Math.max(this.acked[p][l], Math.min(m.a[l], this.last[l]));
    // Both sides see the other late by the same trip, so half the difference is the real lead.
    this.ahead[p] += (this.frame - m.n - this.ahead[p]) * 0.1;
    const v = Array.isArray(m.v) ? m.v[this.locals[0]] : 0;
    if (Number.isFinite(v)) this.theirs[p] += (v - this.theirs[p]) * 0.3;
    if (Array.isArray(m.c) && isCount(m.c[0]) && isCount(m.c[1]) && this.checkEvery) this.compare(m.c[0], p, m.c[1]);
  }

  /** A player left for good: play on without them, their input idle after the last one received. */
  drop(player: number): void {
    if (!this.remotes.includes(player) || this.gone[player]) return;
    this.gone[player] = true;
    for (let f = this.last[player] + 1; f < this.frame; f++) if (!this.same((this.used.get(f) as I[])[player], this.opts.idle)) {
      this.wrong = Math.min(this.wrong, f);
      break;
    }
  }

  private same(a: I, b: I): boolean {
    return this.opts.same ? this.opts.same(a, b) : a === b || JSON.stringify(a) === JSON.stringify(b);
  }

  private play(frame: number, replaying: boolean): void {
    const inputs = this.inputs.map((known, p) => {
      if (known.has(frame)) return known.get(frame) as I;
      if (this.gone[p] || this.last[p] < 0) return this.opts.idle;
      return known.get(this.last[p]) as I;
    });
    this.used.set(frame, inputs);
    this.opts.game.step(inputs, frame, replaying);
  }

  /** Go back to the first wrong guess and play forward again with what is known now. */
  private correct(): void {
    if (this.wrong >= this.frame) {
      this.wrong = Infinity;
      return;
    }
    const from = this.wrong;
    this.wrong = Infinity;
    this.stats.rollbacks++;
    this.stats.depth = this.frame - from;
    this.stats.deepest = Math.max(this.stats.deepest, this.stats.depth);
    this.opts.game.load(this.states.get(from) as S);
    for (let f = from; f < this.frame; f++) {
      if (f > from) this.states.set(f, this.opts.game.save());
      this.play(f, true);
    }
    this.settle();
  }

  /** Check and forget what can no longer change. */
  private settle(): void {
    // Guesses not corrected yet: the states after them are not final.
    const sure = Math.min(this.confirmed, this.wrong - 1);
    while (this.nextCheck <= sure + 1 && this.nextCheck < this.frame) {
      const f = this.nextCheck, state = this.states.get(f) as S;
      const sum = (this.opts.checksum ? this.opts.checksum(state) : hashString(JSON.stringify(state) ?? "")) >>> 0;
      this.settled = [f, sum];
      this.sums.set(f, sum);
      this.sums.delete(f - this.checkEvery * 10);
      this.nextCheck += this.checkEvery;
      for (const [key, t] of this.theirSums) if (t.frame <= f) {
        this.theirSums.delete(key);
        this.compare(t.frame, t.player, t.sum);
      }
    }
    for (const f of this.states.keys()) {
      if (f > sure) break;
      this.states.delete(f);
    }
    for (const f of this.used.keys()) {
      if (f > sure) break;
      this.used.delete(f);
    }
    this.inputs.forEach((known, p) => {
      // The latest is what the next guess repeats; ours are kept until everyone has them.
      let keep = Math.min(sure, this.last[p] - 1);
      if (this.locals.includes(p)) for (const r of this.remotes) if (!this.gone[r]) keep = Math.min(keep, this.acked[r][p]);
      for (const f of known.keys()) {
        if (f > keep) break;
        known.delete(f);
      }
    });
  }

  private compare(frame: number, player: number, sum: number): void {
    if (this.desync) return;
    const mine = this.sums.get(frame);
    if (mine === undefined) {
      // Theirs came first; ours follows once that frame is final here.
      if (frame >= this.nextCheck && frame < this.frame + MAX_AHEAD) this.theirSums.set(`${player}:${frame}`, { frame, player, sum });
    } else if (mine !== sum) {
      this.desync = { frame, player };
      this.opts.onDesync?.(this.desync);
    }
  }
}

/** Which of `names` are held, as bits: a small input to send every frame. At most 31 names. */
export function packActions(actions: { isDown(name: string): boolean }, names: readonly string[]): number {
  if (names.length > 31) throw new RangeError("packActions takes at most 31 actions");
  return names.reduce((bits, name, i) => (actions.isDown(name) ? bits | (1 << i) : bits), 0);
}

/** Whether `name` is held in bits from `packActions`. */
export const actionHeld = (bits: number, names: readonly string[], name: string): boolean => {
  const i = names.indexOf(name);
  return i >= 0 && ((bits >> i) & 1) === 1;
};

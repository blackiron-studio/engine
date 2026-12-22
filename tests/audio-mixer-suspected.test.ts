// Items the runtime audit had left as suspicions, proven here before they were fixed.

import { afterAll, describe, expect, test } from "bun:test";
import { existsSync, mkdtempSync, rmSync, writeFileSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { parseArgs } from "../cli/args.ts";
import { Rng } from "../src/core/rng.ts";
import { Channel, LoopbackNet, Peer, type Socket } from "../src/net/index.ts";

const URL_ = "wss://game.test/play";

describe("channel", () => {
  test("a connection that never opens is given up and tried again", async () => {
    const clock = new LoopbackNet({ manual: true });
    const closed: number[] = [];
    let dials = 0;
    const net = {
      timers: clock.timers,
      request: clock.request.bind(clock),
      connect: (url: string): Socket => {
        const n = dials++;
        return { url, state: "connecting", send: () => false, close: () => void closed.push(n), onOpen: () => () => {}, onMessage: () => () => {}, onClose: () => () => {} };
      },
    };
    const channel = new Channel({ net, url: URL_, connectTimeoutMs: 3000, backoff: { min: 100 }, random: () => 0 });
    const seen: string[] = [];
    channel.onStatus((s) => seen.push(s));
    channel.open();
    await clock.advance(2999);
    expect(seen).toEqual(["connecting"]);
    await clock.advance(200);
    expect([dials, closed]).toEqual([2, [0]]);
    expect(seen).toEqual(["connecting", "waiting", "connecting"]);
    channel.close();
    expect(closed).toEqual([0, 1]);
    await clock.advance(60_000);
    expect(dials).toBe(2);
  });

  test("so is an address that never resolves; a connection that opens is left alone", async () => {
    const net = new LoopbackNet({ manual: true, latency: 50 });
    net.listen(URL_, (s) => void new Peer(s, { timers: net.timers }));
    let asked = 0;
    const channel = new Channel({ net, url: () => (++asked === 1 ? new Promise<string>(() => {}) : URL_), connectTimeoutMs: 1000, backoff: { min: 10 }, random: () => 0 });
    channel.open();
    await net.advance(1500);
    expect([asked, channel.status]).toEqual([2, "open"]);
    await net.advance(20_000);
    expect([asked, channel.status]).toEqual([2, "open"]);
    channel.close();
  });

  test("a message over the limit is not parsed and ends the connection", async () => {
    const net = new LoopbackNet({ manual: true });
    let heard = 0;
    const reasons: number[] = [];
    net.listen(URL_, (s) => {
      const peer = new Peer(s, { timers: net.timers, maxMessageLength: 1000 });
      peer.on("say", () => void heard++);
    });
    const socket = net.connect(URL_);
    socket.onClose((e) => reasons.push(e.code));
    await net.advance(1);
    socket.send(JSON.stringify({ t: "say", d: "x".repeat(900) }));
    await net.advance(1);
    expect([heard, reasons]).toEqual([1, []]);
    socket.send(JSON.stringify({ t: "say", d: "x".repeat(1000) }));
    await net.advance(1);
    expect([heard, reasons]).toEqual([1, [1009]]);
  });
});

describe("Rng", () => {
  const first = (seed: number | string) => { const r = new Rng(seed); return [r.next(), r.next(), r.next()]; };

  test("fractional seeds differ from each other", () => {
    const all = [0.2, 0.7, 0.70001, 1.5, 1.25, -0.5].map((s) => first(s).join());
    expect(new Set(all).size).toBe(all.length);
    expect(first(0.2)).toEqual(first(0.2));
  });

  test("whole-number and text seeds keep their sequences", () => {
    // Recorded before the change.
    expect([1, 0, 42, -7, 1766400000000, 2 ** 32 + 5, "horde-12", NaN, Infinity].map((s) => first(s)[2])).toEqual([0.5274470399599522, 0.675290479324758, 0.8524657934904099, 0.5442695003002882, 0.8764587321784347, 0.21976301027461886, 0.41839291458018124, 0.675290479324758, 0.675290479324758]);
  });
});

describe("cli flags", () => {
  test("a switch does not take the next word for its value", () => {
    const a = parseArgs(["--update", "my-game", "--strict", "--port", "80", "--single-file=true", "--open", "false", "--name", "x"]);
    expect(a._).toEqual(["my-game"]);
    expect([a.bool("update"), a.bool("strict"), a.bool("single-file"), a.bool("open")]).toEqual([true, true, true, false]);
    expect([a.num("port", 0), a.str("name", "")]).toEqual([80, "x"]);
  });
});

describe("dev server", () => {
  const root = mkdtempSync(join(tmpdir(), "blackiron-shot-"));
  let proc: ReturnType<typeof Bun.spawn> | undefined;
  afterAll(async () => {
    proc?.kill();
    await proc?.exited;
    rmSync(root, { recursive: true, force: true });
  });

  test("another site cannot write screenshots into the project", async () => {
    mkdirSync(join(root, "src"));
    writeFileSync(join(root, "src", "main.ts"), "export default () => {};\n");
    writeFileSync(join(root, "blackiron.json"), JSON.stringify({ name: "shot" }));
    proc = Bun.spawn(["bun", resolve(import.meta.dir, "../cli/blackiron.ts"), "dev", "--port", "0"], { cwd: root, stdout: "pipe", stderr: "ignore" });
    let base = "";
    let out = "";
    for await (const chunk of proc.stdout as unknown as AsyncIterable<Uint8Array>) {
      out += new TextDecoder().decode(chunk);
      base = /http:\/\/localhost:\d+/.exec(out)?.[0] ?? "";
      if (base) break;
    }
    const post = (name: string, origin?: string) => fetch(`${base}/dev/screenshot?name=${name}`, { method: "POST", body: "data:image/png;base64,AAAA", headers: origin ? { origin } : {} });
    expect((await post("evil", "https://evil.example")).status).toBe(403);
    expect(existsSync(join(root, "screenshots", "evil.png"))).toBe(false);
    expect((await post("page", base)).status).toBe(200);
    expect((await post("tool")).status).toBe(200);
    expect(existsSync(join(root, "screenshots", "page.png"))).toBe(true);
  }, 20000);
});

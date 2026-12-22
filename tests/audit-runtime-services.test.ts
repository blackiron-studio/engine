// Runtime audit: reconnects, clocks, sessions, cloud saves and the reference server under races.

import { describe, expect, test } from "bun:test";
import { Channel, LoopbackNet, Peer } from "../src/net/index.ts";
import { memoryBackend } from "../src/save/store.ts";
import { AptevaProvider, CloudSaves, HttpProvider, Identity, MockProvider, ServiceError, type ServiceProvider } from "../src/services/index.ts";
import { createServiceHandler } from "../src/services/server.ts";

const URL_ = "wss://game.test/play";
const API = "https://api.test";

describe("channel", () => {
  test("closing from the 'waiting' status gives up for good", async () => {
    const net = new LoopbackNet({ manual: true });
    let dials = 0;
    const channel = new Channel({ net, url: () => (dials++, URL_), backoff: { min: 100 } });
    channel.onStatus((s) => {
      if (s === "waiting" && channel.attempts >= 2) channel.close();
    });
    channel.open();
    await net.advance(60_000);
    expect(channel.status).toBe("closed");
    expect(dials).toBe(2);
  });

  test("the server clock is measured afresh after a reconnect", async () => {
    const net = new LoopbackNet({ manual: true, latency: 5 });
    let base = 1_000_000;
    net.listen(URL_, (socket) => void new Peer(socket, { timers: net.timers, time: () => base + net.timers.now() }));
    const channel = new Channel({ net, url: URL_, backoff: { min: 10 }, heartbeatMs: 1000, random: () => 0 });
    channel.open();
    await net.advance(3000);
    expect(channel.clock.offset).toBeCloseTo(1_000_000, -1);
    // The server restarts: its clock begins again, and the new route is slower.
    net.dropAll();
    base = 0;
    net.latency = 40;
    await net.advance(1000);
    expect(channel.status).toBe("open");
    expect(Math.abs(channel.clock.offset)).toBeLessThan(100);
    channel.close();
  });
});

function http(now: () => number, opts: { net?: LoopbackNet } = {}) {
  const net = opts.net ?? new LoopbackNet();
  const handler = createServiceHandler({ now, tokenLifetimeMs: 60_000, verify: async (_p, c) => ({ subject: c }) });
  net.serve(API, handler);
  return { net, handler, provider: new HttpProvider(net, API) };
}

describe("sessions", () => {
  test("two calls at token expiry share one refresh; a linked player stays signed in", async () => {
    let t = 1000;
    const { provider } = http(() => t);
    const id = new Identity({ provider, storage: memoryBackend(), now: () => t });
    await id.signIn();
    const player = await id.link("apple", "ada");
    t += 120_000;
    const both = await Promise.allSettled([id.authorized((s) => provider.listSaves(s)), id.authorized((s) => provider.listSaves(s))]);
    expect(both.map((r) => r.status)).toEqual(["fulfilled", "fulfilled"]);
    expect(id.player?.id).toBe(player.id);
  });

  test("a server fault while refreshing does not sign a linked player out", async () => {
    let t = 1000;
    const mock = new MockProvider(() => t);
    mock.tokenLifetime = 60_000;
    const id = new Identity({ provider: mock, storage: memoryBackend(), now: () => t });
    await id.signIn();
    const player = await id.link("apple", "ada");
    const refresh = mock.refresh.bind(mock);
    mock.refresh = async () => { throw new ServiceError("rejected", "HTTP 500"); };
    t += 120_000;
    await expect(id.authorized((s) => mock.listSaves(s))).rejects.toThrow("HTTP 500");
    expect(id.player?.id).toBe(player.id);
    mock.refresh = refresh;
    expect(await id.authorized((s) => mock.listSaves(s))).toEqual([]);
  });

  test("signing out during a refresh stays signed out", async () => {
    let t = 1000;
    const mock = new MockProvider(() => t);
    mock.tokenLifetime = 60_000;
    const id = new Identity({ provider: mock, storage: memoryBackend(), now: () => t });
    await id.signIn();
    t += 120_000;
    const call = id.authorized((s) => mock.listSaves(s));
    id.signOut();
    await call.catch(() => {});
    expect(id.player).toBeNull();
  });
});

describe("cloud saves", () => {
  const still = { now: () => 0, set: () => 0, clear: () => {} };

  for (const [name, make] of [
    ["http", (net: LoopbackNet) => new HttpProvider(net, API)],
    ["apteva", (net: LoopbackNet) => new AptevaProvider(net, { url: API, game: "g" })],
  ] as [string, (net: LoopbackNet) => ServiceProvider][])
    test(`a 200 that is not a save list (a proxy's page) never wipes the device: ${name}`, async () => {
      const net = new LoopbackNet();
      const provider = make(net);
      const mock = new MockProvider();
      const real = { signInGuest: mock.signInGuest.bind(mock), pushSave: mock.pushSave.bind(mock) };
      const list = provider.listSaves.bind(provider);
      Object.assign(provider, real, { listSaves: mock.listSaves.bind(mock) });
      const storage = memoryBackend();
      const identity = new Identity({ provider, storage });
      const saves = new CloudSaves({ identity, local: storage, timers: still });
      saves.backend.set("slot", "forty hours");
      await saves.sync();
      expect(saves.pending).toBe(0);
      net.serve(API, () => new Response("<html>Welcome to hotel wifi</html>", { status: 200 }));
      provider.listSaves = list;
      const report = await saves.sync();
      expect(storage.get("slot")).toBe("forty hours");
      expect(report.pulled).toEqual([]);
      expect(saves.status).toBe("error");
    });

  test("a save written while its deletion is uploading is not forgotten", async () => {
    const mock = new MockProvider();
    const storage = memoryBackend();
    const identity = new Identity({ provider: mock, storage });
    const saves = new CloudSaves({ identity, local: storage, timers: still });
    saves.backend.set("slot", "old run");
    await saves.sync();
    saves.backend.remove("slot");
    const del = mock.deleteSave.bind(mock);
    mock.deleteSave = async (s, k) => {
      await del(s, k);
      saves.backend.set("slot", "new run");
    };
    await saves.sync();
    await new Promise((r) => setTimeout(r, 0));
    await saves.sync();
    expect((await identity.authorized((s) => mock.listSaves(s))).map((d) => d.data)).toEqual(["new run"]);
  });
});

describe("reference server", () => {
  const guest = async (handler: (r: Request) => Promise<Response>): Promise<string> =>
    ((await (await handler(new Request(`${API}/v1/session/guest`, { method: "POST", body: "{}" }))).json()) as { session: { token: string } }).session.token;

  test("two devices writing from the same revision: one wins, the other is told", async () => {
    const { handler } = http(() => 1000);
    const token = await guest(handler);
    const slow = (data: string) => {
      const text = JSON.stringify({ data, base_rev: 0 });
      const body = new ReadableStream<Uint8Array>({
        async start(c) {
          await new Promise((r) => setTimeout(r, 5));
          c.enqueue(new TextEncoder().encode(text));
          c.close();
        },
      });
      return handler(new Request(`${API}/v1/saves/slot`, { method: "PUT", headers: { authorization: `Bearer ${token}` }, body, duplex: "half" } as RequestInit));
    };
    const [a, b] = await Promise.all([slow("phone"), slow("tablet")]);
    expect([a.status, b.status].sort()).toEqual([200, 409]);
  });

  test("a body far larger than any save is refused without being parsed", async () => {
    const handler = createServiceHandler({ maxSaveBytes: 1000 });
    const big = JSON.stringify({ secret: "x".repeat(200_000) });
    expect((await handler(new Request(`${API}/v1/session/guest`, { method: "POST", body: big }))).status).toBe(413);
    // Streamed, with no length announced.
    const body = new Response(big).body!;
    expect((await handler(new Request(`${API}/v1/session/guest`, { method: "POST", body, duplex: "half" } as RequestInit))).status).toBe(413);
    const token = await guest(handler);
    // A full-size save whose every character is escaped still fits.
    const put = await handler(new Request(`${API}/v1/saves/slot`, { method: "PUT", headers: { authorization: `Bearer ${token}` }, body: JSON.stringify({ data: "\u0001".repeat(1000), base_rev: 0 }) }));
    expect(put.status).toBe(200);
  });

  test("a save called __proto__ is kept like any other", async () => {
    const { handler } = http(() => 1000);
    const token = await guest(handler);
    const headers = { authorization: `Bearer ${token}` };
    const put = (key: string) => handler(new Request(`${API}/v1/saves/${key}`, { method: "PUT", headers, body: JSON.stringify({ data: "d", base_rev: 0 }) }));
    expect((await put("__proto__")).status).toBe(200);
    expect((await put("__proto__")).status).toBe(409);
    const list = (await (await handler(new Request(`${API}/v1/saves`, { headers }))).json()) as { saves: { key: string }[] };
    expect(list.saves.map((s) => s.key)).toEqual(["__proto__"]);
  });
});

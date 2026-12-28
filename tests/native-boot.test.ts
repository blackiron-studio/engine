import { expect, test } from "bun:test";
import { resolve } from "node:path";
import { abortController } from "../src/core/abort.ts";

// Native hosts run a bare script engine. Anything a game or the engine takes from the browser
// must have another way there, or the game stops at its first frame on every phone and desktop.
// Not here: Tidekeep, which is for the web only, and Signal Breach, whose 3D physics is the
// host's own (`check:native-fps` plays it on a real one).
for (const game of ["lumen", "lowline", "demo", "knight", "sentry-yard", "bench"].map((n) => `examples/${n}`).concat(["blank", "isometric", "physics", "platformer", "tactics", "topdown"].map((n) => `templates/${n}`)))
  test(`${game} starts without the browser's globals`, async () => {
    const p = Bun.spawn([process.execPath, resolve(import.meta.dir, "shared/native-boot.ts"), game], { stdout: "pipe", stderr: "pipe" });
    const [out, err] = await Promise.all([new Response(p.stdout).text(), new Response(p.stderr).text(), p.exited]);
    expect(err).toBe("");
    expect(JSON.parse(out).problems).toEqual([]);
  }, 60_000);

test("the stand-in for AbortController tells its listeners once", () => {
  const real = globalThis.AbortController;
  try {
    (globalThis as { AbortController?: unknown }).AbortController = undefined;
    const c = abortController();
    expect(c).not.toBeInstanceOf(real);
    let heard = 0;
    const gone = () => { heard += 100; };
    c.signal.addEventListener("abort", () => heard++);
    c.signal.addEventListener("abort", gone);
    c.signal.removeEventListener("abort", gone);
    expect(c.signal.aborted).toBe(false);
    c.signal.throwIfAborted();
    c.abort();
    c.abort();
    expect(heard).toBe(1);
    expect(c.signal.aborted).toBe(true);
    expect(() => c.signal.throwIfAborted()).toThrow("aborted");
    expect((c.signal.reason as Error).name).toBe("AbortError");
  } finally {
    globalThis.AbortController = real;
  }
});

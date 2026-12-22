import { afterEach, expect, test } from "bun:test";
import { memoryBackend } from "../src/save/store.ts";
import { createSettings } from "../src/shell/index.ts";
import { createTestApp } from "../src/testkit/index.ts";

type Media = { matches: boolean; listeners: Set<() => void> };
const real = (globalThis as { matchMedia?: unknown }).matchMedia;
function system(on: boolean): Media & { set(v: boolean): void } {
  const m = { matches: on, listeners: new Set<() => void>(), set(v: boolean) { m.matches = v; for (const f of [...m.listeners]) f(); } };
  (globalThis as { matchMedia?: unknown }).matchMedia = () => ({
    get matches() { return m.matches; },
    addEventListener: (_: string, f: () => void) => m.listeners.add(f),
    removeEventListener: (_: string, f: () => void) => m.listeners.delete(f),
  });
  return m;
}
afterEach(() => { (globalThis as { matchMedia?: unknown }).matchMedia = real; });

test("a game follows the system's reduce motion, now and when it changes", async () => {
  const sys = system(true);
  const app = await createTestApp();
  expect(app.accessibility.reducedMotion).toBe(true);
  sys.set(false);
  expect(app.accessibility.reducedMotion).toBe(false);
  app.destroy();
  expect(sys.listeners.size).toBe(0);
});

test("the player's own setting wins and is remembered; the system's is not saved as theirs", async () => {
  const sys = system(true);
  const backend = memoryBackend();
  const app = await createTestApp();
  const settings = createSettings(app, { backend });
  expect(settings.data.reducedMotion).toBe(true);
  settings.set({ musicVolume: 0.3 });
  sys.set(false);
  expect(app.accessibility.reducedMotion).toBe(false);
  expect(createSettings(await createTestApp(), { backend }).data.reducedMotion).toBe(false);
  sys.set(true);
  settings.set({ reducedMotion: false });
  expect(app.accessibility.reducedMotion).toBe(false);
  const again = await createTestApp();
  createSettings(again, { backend });
  expect(again.accessibility.reducedMotion).toBe(false);
});

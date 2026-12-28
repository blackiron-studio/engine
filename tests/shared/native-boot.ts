// Starts a game as a native host would: a bare script engine with timers and a console, and none
// of the browser's globals. Run by tests/native-boot.test.ts, a process per game.
import { join, resolve } from "node:path";
import { existsSync, readFileSync } from "node:fs";
import { decodePNG } from "../../cli/png.ts";
import { App } from "../../src/app/app.ts";
import { NativePlatform } from "../../src/platform/native.ts";
import type { BlackironHostApi } from "../../src/render/native.ts";

const root = resolve(import.meta.dir, "../..", process.argv[2]);
const config = JSON.parse(readFileSync(join(root, "blackiron.json"), "utf8"));
const decoder = new TextDecoder();
const file = (path: string) => [join(root, path), join(root, "public", path), resolve(import.meta.dir, "../../src/kernel", path)].find((p) => existsSync(p));
let time = 0;
const store = new Map<string, string>();
const host = {
  screen: { width: 1280, height: 720, scale: 1, insets: [0, 0, 0, 0] },
  now: () => time,
  storageGet: (k: string) => store.get(k) ?? null,
  storageSet: (k: string, v: string) => void store.set(k, v),
  storageRemove: (k: string) => void store.delete(k),
  loadBytes: (p: string) => { const f = file(p); return f ? new Uint8Array(readFileSync(f)) : null; },
  loadText: (p: string) => { const f = file(p); return f ? decoder.decode(readFileSync(f)) : null; },
  loadImage: (p: string) => { const f = file(p); if (!f) return null; const { width, height, rgba } = decodePNG(new Uint8Array(readFileSync(f))); return { width, height, data: rgba }; },
  uploadTexture() {},
  submit3D() {},
  meshProtocol: () => 2,
  submit() {},
  showKeyboard() {},
  rasterizeGlyph: (_f: string, size: number) => ({ w: 4, h: 4, left: 0, top: -Math.round(size * 0.8), advance: Math.ceil(size * 0.6), ascent: size * 0.8, descent: size * 0.2, data: new Uint8Array(16).fill(255) }),
} as unknown as BlackironHostApi;

const problems: string[] = [];
for (const kind of ["error", "warn"] as const) console[kind] = (...a: unknown[]) => void problems.push(a.map((v) => (v instanceof Error ? v.stack : String(v))).join(" "));
process.on("unhandledRejection", (e) => problems.push(String((e as Error)?.stack ?? e)));

const game = await import(join(root, config.entry ?? "src/main.ts"));
const sleep = Bun.sleep;
for (const name of [
  "AbortController", "AbortSignal", "Blob", "DOMException", "DecompressionStream", "CompressionStream", "Event", "EventTarget", "File", "FormData", "Headers", "ReadableStream", "Request",
  "Response", "TextDecoder", "TextEncoder", "URL", "URLSearchParams", "WebSocket", "atob", "btoa", "crypto", "fetch", "location", "navigator", "performance", "queueMicrotask", "structuredClone",
]) {
  delete (globalThis as Record<string, unknown>)[name];
  if (name in globalThis) Object.defineProperty(globalThis, name, { value: undefined, configurable: true });
}
const app = await App.create({ platform: new NativePlatform(host), config });
app.bindHost();
await game.default(app);
for (let i = 0; i < 12; i++) {
  time += 1000 / 60;
  app.frame(1 / 60);
  await sleep(5);
}
if (!app.scene) problems.push("no scene");
console.log(JSON.stringify({ scene: app.scene?.name, problems }));
process.exit(problems.length ? 1 : 0);

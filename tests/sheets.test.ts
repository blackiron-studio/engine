// Art on several texture sheets, loading groups, mipmaps and block compression, without a GPU.

import { afterEach, describe, expect, spyOn, test } from "bun:test";
import { App } from "../src/app/index.ts";
import { downloadSizes } from "../cli/art.ts";
import { type Atlas, type AtlasManifest, assetGroup, atlasManifest, atlasRuntimeSnapshot, bakeAtlas, defineAnimation, defineSprite, getAnimation, resetSpriteRegistry } from "../src/art/index.ts";
import { type AtlasSheet, halveImage, makeSheet, mipChain, sheetBytes, sheetPixels, splitBySheet } from "../src/art/sheets.ts";
import { type AtlasSource, readAtlas } from "../src/art/prebaked.ts";
import { decodeTexture, encodedSize, encodeTexture, TEXTURE_FORMATS } from "../src/art/texture-codec.ts";
import { TsKernel } from "../src/kernel/index.ts";
import { StreamWriter } from "../src/kernel/stream.ts";
import { FakeRenderer } from "../src/render/index.ts";
import { Scene, Skin2D, Sprite } from "../src/scene/index.ts";

afterEach(() => resetSpriteRegistry());

const block = (name: string, colour: string, size = 60, more = {}) => defineSprite(name, { w: size, h: size, ...more }, (p) => p.clear(colour));

/** What a region shows in its middle, read the way a renderer would: from u and v alone. */
function texel(atlas: Atlas, name: string): number[] {
  const r = atlas.region(name);
  const u = (r.u0 + r.u1) / 2, v = (r.v0 + r.v1) / 2, index = Math.floor(u);
  const sheet = atlas.sheets[index] as AtlasSheet, data = sheetPixels(sheet) as Uint8ClampedArray;
  expect(index).toBe(r.sheet ?? 0);
  const i = (Math.floor(v * sheet.height) * sheet.width + Math.floor((u - index) * sheet.width)) * 4;
  return [...data.subarray(i, i + 4)];
}

describe("texture sheets", () => {
  test("art that does not fit one sheet goes on to the next, the engine's own first", () => {
    const names = Array.from({ length: 30 }, (_, i) => block(`s${i}`, `#${(i * 8 + 10).toString(16).padStart(2, "0")}4020`));
    const atlas = bakeAtlas({ maxTextureSize: 256 });
    expect(atlas.sheets.length).toBeGreaterThan(1);
    for (const s of atlas.sheets) expect(Math.max(s!.width, s!.height)).toBeLessThanOrEqual(256);
    names.forEach((n, i) => expect(texel(atlas, n)).toEqual([i * 8 + 10, 0x40, 0x20, 255]));
    expect(texel(atlas, "__white")).toEqual([255, 255, 255, 255]);
    expect(atlas.whiteU).toBe((atlas.region("__white").u0 + atlas.region("__white").u1) / 2);
    const roomy = bakeAtlas({ maxTextureSize: 512, maxWidth: 512, defs: [], images: Array.from({ length: 80 }, (_, i) => ({ name: `i${i}`, w: 60, h: 60, data: new Uint8ClampedArray(14400), origin: [0, 0] as [number, number] })) });
    expect(roomy.sheets.length).toBeGreaterThan(1);
    for (const r of roomy.all()) if (r.name.startsWith("__")) expect(r.sheet).toBeUndefined();
    // Nothing overlaps, with room for an outline between.
    const all = atlas.all();
    for (const a of all) for (const b of all) {
      if (a === b || (a.sheet ?? 0) !== (b.sheet ?? 0)) continue;
      const da = a.density ?? 1, db = b.density ?? 1;
      expect(a.x + a.w * da + 2 <= b.x || b.x + b.w * db + 2 <= a.x || a.y + a.h * da + 2 <= b.y || b.y + b.h * db + 2 <= a.y).toBe(true);
    }
    expect(() => bakeAtlas({ maxTextureSize: 256, maxSheets: 2 })).toThrow("2 are allowed");
    expect(() => bakeAtlas({ maxSheets: 65 })).toThrow("between 1 and 64");
  });

  test("a draw is cut where the sheet changes, and u comes out plain", () => {
    const quad = (sheet: number, slot = 0) => [[0, 0], [1, 0], [1, 1], [0, 1]].flatMap(([u, v]) => [0, 0, sheet + 0.25 + u * 0.5, v, 1, 1, 1, 1, 0, slot, 0, 0]);
    const v = new Float32Array([...quad(0), ...quad(2), ...quad(0, 2), ...quad(2), ...quad(1)]);
    const runs: number[][] = [];
    splitBySheet(v, 0, 20, (...r) => runs.push(r));
    // Text (slot 2) stays with the sheet it follows.
    expect(runs).toEqual([[0, 0, 4], [2, 4, 12], [1, 16, 4]]);
    for (let i = 0; i < 20; i++) expect(v[i * 12 + 2]).toBeLessThan(1);
    runs.length = 0;
    splitBySheet(new Float32Array(quad(0, 2)), 0, 4, (...r) => runs.push(r));
    expect(runs).toEqual([[0, 0, 4]]);
  });

  test("smooth art gets sheets with mipmaps, and pixel art stays apart", () => {
    block("pixel", "#ff0000", 20);
    block("photo", "#00ff00", 60, { smooth: true });
    const atlas = bakeAtlas({ mipmaps: true, compress: true });
    expect([atlas.region("pixel").sheet, atlas.region("photo").sheet]).toEqual([undefined, 1]);
    const [plain, smooth] = atlas.sheets as AtlasSheet[];
    expect([plain.mips, plain.compressible, smooth.mips, smooth.compressible]).toEqual([false, false, true, true]);
    expect([atlas.region("photo").x % 8, smooth.width % 32]).toEqual([0, 0]);
    expect(bakeAtlas().sheets).toHaveLength(1);
  });

  test("a shrunk edge keeps its colour", () => {
    const { data } = halveImage(new Uint8ClampedArray([255, 0, 0, 255, 0, 0, 0, 0, 255, 0, 0, 255, 0, 0, 0, 0]), 2, 2);
    expect([...data]).toEqual([255, 0, 0, 128]);
    const s = makeSheet(0, 64, 32, new Uint8ClampedArray(64 * 32 * 4), null, { mips: true });
    expect(mipChain(s.data!, 64, 32).map((l) => l.length)).toEqual([8192, 2048, 512, 128]);
    expect(sheetBytes(s)).toBe(10880);
  });
});

describe("block compression", () => {
  test("both forms keep colour and alpha close at a quarter of the size", () => {
    const N = 64, src = new Uint8ClampedArray(N * N * 4);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) src.set([x * 4, y * 4, 128 + 100 * Math.sin((x + y) / 9), x < 40 ? 255 : Math.max(0, 255 - (x - 40) * 20)], (y * N + x) * 4);
    for (const format of TEXTURE_FORMATS) {
      const packed = encodeTexture(format, src, N, N);
      expect(packed.length).toBe(encodedSize(N, N));
      expect(packed.length * 4).toBe(src.length);
      const out = decodeTexture(format, packed, N, N);
      let colour = 0, alpha = 0, seen = 0;
      for (let i = 0; i < src.length; i += 4) {
        alpha += (src[i + 3] - out[i + 3]) ** 2;
        if (src[i + 3] < 8) continue;
        seen += 3;
        for (let c = 0; c < 3; c++) colour += (src[i + c] - out[i + c]) ** 2;
      }
      expect(Math.sqrt(colour / seen)).toBeLessThan(5);
      expect(Math.sqrt(alpha / (N * N))).toBeLessThan(4);
      // Clear stays clear and solid solid: neither leaves a haze.
      const flat = decodeTexture(format, encodeTexture(format, new Uint8ClampedArray(64), 4, 4), 4, 4);
      expect([...flat].filter((_, i) => i % 4 === 3).every((a) => a === 0)).toBe(true);
      const solid = decodeTexture(format, encodeTexture(format, new Uint8ClampedArray(64).fill(255), 4, 4), 4, 4);
      expect([...solid].every((v) => v >= 254)).toBe(true);
    }
  });
});

const makeApp = (atlas?: Atlas) => App.create({ headless: true, atlas, config: { seed: 1, viewport: { width: 320, height: 180 }, fps: false } });

describe("loading groups", () => {
  const level = (name: string, colour: string) => assetGroup(name, () => { block(`${name}-wall`, colour); defineAnimation(`${name}-idle`, [`${name}-wall`]); });

  test("art in a group waits until it is asked for, and goes when let go", async () => {
    block("hero", "#102030");
    level("one", "#ff0000");
    level("two", "#0000ff");
    const app = await makeApp();
    const { atlas } = app, sheets = (app.renderer as FakeRenderer).sheets;
    const warn = spyOn(console, "warn").mockImplementation(() => {});
    expect([atlas.has("hero"), atlas.has("one-wall")]).toEqual([true, false]);
    expect(getAnimation("one-idle")?.frames).toEqual(["one-wall"]);
    expect(atlas.region("one-wall")).toBe(atlas.missing);
    expect(warn.mock.calls[0][0]).toContain('its art group "one" is not loaded');
    warn.mockRestore();

    await app.loadArt("one");
    expect(app.loadedArt).toEqual(["one"]);
    expect(texel(atlas, "one-wall")).toEqual([255, 0, 0, 255]);
    expect(texel(atlas, "hero")).toEqual([0x10, 0x20, 0x30, 255]);
    expect([...sheets]).toEqual([0, 1]);

    await app.useArt("two");
    expect(app.loadedArt).toEqual(["two"]);
    expect([atlas.has("one-wall"), texel(atlas, "two-wall")]).toEqual([false, [0, 0, 255, 255]] as never);
    expect(sheets.size).toBe(2);
    app.unloadArt("two", "never-loaded");
    expect([...sheets]).toEqual([0]);
    await expect(app.loadArt("three")).rejects.toThrow('No art group is called "three"; defined: one, two');
  });

  test("calls that overlap end where the last one asked", async () => {
    level("one", "#ff0000");
    level("two", "#0000ff");
    const app = await makeApp();
    await Promise.all([app.useArt("one"), app.useArt("two"), app.useArt("one", "two"), app.useArt("two")]);
    expect(app.loadedArt).toEqual(["two"]);
    const loading = app.loadArt("one");
    app.unloadArt("one");
    await loading;
    expect(app.loadedArt).toEqual(["two"]);
    await Promise.all([app.loadArt("one"), app.loadArt("one")]);
    expect(app.loadedArt).toEqual(["two", "one"]);
  });

  test("a sprite and a bent sprite on screen follow their group out and back", async () => {
    level("one", "#ff0000");
    const app = await makeApp();
    await app.loadArt("one");
    const scene = new Scene();
    scene.add(new Sprite("one-wall", 50, 50));
    scene.add(new Skin2D({ sprite: "one-wall", bones: [{ name: "b", x0: 0, y0: 0, x1: 0, y1: 20 }], material: { kind: "flash", p0: 1 } }, 150, 50));
    app.scenes.change(scene);
    app.frame(1 / 60);
    const ops = () => (app.renderer as FakeRenderer).ops.filter((o) => o.op === "mesh" || o.op === "sprite") as unknown as Record<string, unknown>[];
    expect(ops().find((o) => o.op === "mesh")?.material).toMatchObject({ kind: "flash", p0: 1 });
    const warn = spyOn(console, "warn").mockImplementation(() => {});
    app.unloadArt("one");
    app.frame(1 / 60);
    warn.mockRestore();
    await app.loadArt("one");
    app.frame(1 / 60);
    expect(JSON.stringify(ops())).toContain("one-wall");
  });

  test("a sprite is filtered as its art was defined, unless told otherwise", async () => {
    block("pixel", "#ff0000");
    block("photo", "#00ff00", 60, { smooth: true });
    const app = await makeApp();
    const scene = new Scene();
    const [pixel, photo, forced] = [new Sprite("pixel", 60, 60), new Sprite("photo", 160, 60), new Sprite("photo", 260, 60)];
    forced.smooth = false;
    for (const s of [pixel, photo, forced]) scene.add(s);
    app.scenes.change(scene);
    const draws: (boolean | undefined)[] = [];
    const real = app.renderer.sprite.bind(app.renderer);
    app.renderer.sprite = (d) => { draws.push(d.smooth ?? d.region.smooth); real(d); };
    app.frame(1 / 60);
    expect(draws).toEqual([undefined, true, false]);
  });

  test("groups are refused what would break later", () => {
    expect(() => assetGroup("../up", () => {})).toThrow("letters");
    expect(() => assetGroup("later", (async () => {}) as never)).toThrow("synchronously");
    block("hero", "#102030");
    const atlas = bakeAtlas();
    const clash = bakeAtlas({ font: false, builtins: false });
    expect(() => atlas.addGroup("g", clash)).toThrow('defines "hero", which is already loaded');
    expect(atlas.loadedGroups()).toEqual([]);
  });

  test("a loading bar follows the bytes, never goes back, and is full only when the art is there", async () => {
    assetGroup("big", () => { block("wall", "#ff0000"); });
    assetGroup("small", () => { block("cup", "#00ff00"); });
    const app = await makeApp();
    const bake = (group: string) => bakeAtlas({ group, font: false, builtins: false });
    expect(app.artProgress()).toBe(1);
    // Without a build's sizes every group counts the same.
    expect(app.artProgress("big", "small")).toBe(0);
    await app.loadArt("small");
    expect(app.artProgress("big", "small", "small")).toBe(0.5);
    expect(app.artProgress("small")).toBe(1);
    app.unloadArt("small");
    const finish: Record<string, () => void> = {};
    let hear: (n: number) => void = () => {};
    app.atlas.prebaked = {
      has: () => true,
      size: (g) => (g === "big" ? 900 : 100),
      load: (g, onBytes) => new Promise((done) => { hear = onBytes!; finish[g] = () => done(bake(g)); }),
    };
    const job = app.loadArt("big", "small");
    const heard = [450, 900, 0, 300, 5000].map((n) => { hear(n); return app.artProgress("big", "small"); });
    expect(heard).toEqual([0.45, 0.9, 0.9, 0.9, 0.9]);
    expect(app.artProgress("big")).toBe(0.99);
    finish.big();
    while (!finish.small) await Bun.sleep(1);
    expect(app.artProgress("big", "small")).toBe(0.9);
    finish.small();
    await job;
    expect(app.artProgress("big", "small")).toBe(1);
    app.unloadArt("big");
    expect(app.artProgress("big")).toBe(0);
  });

  test("a build knows what each kind of GPU will download", () => {
    const files = [["a.pack", 50], ["a.bc7", 20], ["a.etc2", 10], ["a_n.pack", 40], ["a_n.bc7", 9], ["a_n.etc2", 8], ["a.1.pack", 3]].map(([name, n]) => ({ name: name as string, data: new Uint8Array(n as number) }));
    const manifest = { sheets: [
      { width: 4, height: 4, color: { raw: "a.pack", bc7: "a.bc7", etc2: "a.etc2" }, normal: { raw: "a_n.pack", bc7: "a_n.bc7", etc2: "a_n.etc2" } },
      { width: 4, height: 4, color: { raw: "a.1.pack" } },
    ] } as unknown as AtlasManifest;
    expect(downloadSizes(manifest, files)).toEqual({ raw: 93, bc7: 32, etc2: 21 });
    expect(downloadSizes({} as AtlasManifest, files.slice(0, 1))).toEqual({ raw: 50, bc7: 50, etc2: 50 });
  });

  test("a build's files read back, exact or in the form the GPU takes", async () => {
    block("hero", "#102030");
    assetGroup("one", () => { block("wall", "#ff0000"); block("sky", "#4080c0", 64, { smooth: true }); });
    const before = atlasRuntimeSnapshot();
    const main = atlasManifest(bakeAtlas());
    const art = bakeAtlas({ group: "one", font: false, builtins: false, compress: true });
    const group = atlasManifest(art, before);
    const files: Record<string, Uint8Array> = { "atlas.bin": new Uint8Array(bakeAtlas().data) };
    group.sheets = art.sheets.map((s, i) => {
      files[`s${i}.bin`] = new Uint8Array(s!.data!);
      const color: Record<string, string> = { raw: `s${i}.bin` };
      if (s!.compressible) { files[`s${i}.etc2`] = encodeTexture("etc2", s!.data!, s!.width, s!.height); color.etc2 = `s${i}.etc2`; }
      return { width: s!.width, height: s!.height, color };
    });
    main.groups = { one: "one.json" };
    const read: string[] = [];
    const source = (formats: AtlasSource["formats"]): AtlasSource => ({ filtered: false, formats, json: async () => structuredClone(group), bytes: async (f) => { read.push(f); return files[f].slice(); } });
    for (const [formats, form] of [[["bc7", "etc2"], "etc2"], [["bc7"], "raw"], [[], "raw"]] as const) {
      read.length = 0;
      const app = await makeApp(await readAtlas(structuredClone(main), source([...formats]), { color: "atlas.bin", normal: "atlas_n.bin" }));
      const sheets = new Map<number, AtlasSheet>();
      app.renderer.uploadSheet = (s) => void sheets.set(s.index, s);
      await app.loadArt("one");
      expect(texel(app.atlas, "wall")).toEqual([255, 0, 0, 255]);
      const sky = app.atlas.region("sky").sheet as number;
      expect(sheets.get(sky)?.encoded?.format).toBe(form === "raw" ? undefined : "etc2");
      texel(app.atlas, "sky").forEach((v, i) => expect(Math.abs(v - [0x40, 0x80, 0xc0, 255][i])).toBeLessThan(5));
      expect(read.includes("s1.etc2")).toBe(form === "etc2");
      // Its pixels can be let go: they are read again when a lost context needs them.
      const sheet = sheets.get(sky)!;
      sheet.data = sheet.encoded = null;
      await sheet.reload!();
      expect(sheetPixels(sheet)).not.toBeNull();
    }
  });
});

test("a mesh carries its effect through the kernel", () => {
  const k = new TsKernel({ maxQuads: 16 });
  const w = new StreamWriter(k);
  w.begin(0, 320, 180);
  w.mesh([0, 0, 1.1, 0, 10, 0, 1.2, 0, 0, 10, 1.1, 0.5], 3, 0xffffff, 1, false, true, { kind: "outline", p0: 0.25, p1: 0.5 });
  w.end();
  k.run(w.length);
  const v = k.vertices;
  expect([v[8] >> 2, v[9], v[10], v[11]]).toEqual([3, 1, 0.25, 0.5]);
  expect(Math.floor(v[2])).toBe(1);
});

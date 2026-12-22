// Regressions found by the 0.32 audit in the renderers: full streams, lost contexts, glyph caches.
import { describe, expect, test } from "bun:test";
import { App } from "../src/app/app.ts";
import { bakeAtlas } from "../src/art/index.ts";
import { STAT, type Kernel } from "../src/kernel/protocol.ts";
import { StreamWriter } from "../src/kernel/stream.ts";
import { TsKernel } from "../src/kernel/ts.ts";
import { loadWasmKernel } from "../src/kernel/wasm.ts";
import { GlyphCache } from "../src/render/glyphs.ts";
import { type BlackironHostApi, NativeRenderer } from "../src/render/native.ts";
import { defaultPost } from "../src/render/types.ts";
import { WebGL2Renderer } from "../src/render/webgl2.ts";
import { Label, Scene } from "../src/scene/index.ts";

const FONT = { family: "Test", size: 12 };

for (const [name, create] of [["TypeScript", () => new TsKernel({ streamWords: 1024 })], ["Wasm", () => loadWasmKernel({ streamWords: 1024 })]] as [string, () => Kernel | Promise<Kernel | null>][]) {
  test(`a full command stream draws what fits instead of a blank frame (${name})`, async () => {
    const k = (await create())!;
    const w = new StreamWriter(k);
    // Whatever mix of commands filled it, and so however many words are left over.
    for (let lead = 0; lead < 15; lead++) {
      w.begin(0, 320, 240);
      w.pass(0, 0);
      for (let i = 0; i < lead; i++) w.rect(i, 0, 1, 1, 0xffffff, 1, false);
      for (let i = 0; i < 500; i++) {
        w.transform([1, 0, 0, 1, i, 0]);
        w.rect(0, 0, 1, 1, 0xffffff, 1, false);
      }
      w.pass(2, 0);
      w.end();
      k.run(w.length);
      expect(k.stats[STAT.DRAWS]).toBe(1);
      expect(k.stats[STAT.VERTICES]).toBeGreaterThan(200);
    }
    k.destroy?.();
  });
}

/** Just enough of a page and a WebGL2 context to run the renderer in: every call answers, none draws. */
function fakePage(measure = { n: 0 }) {
  const previous = globalThis.document;
  const page = {
    measure,
    advance: 6,
    pages: 0,
    fonts: new EventTarget(),
    lost: false,
    restore() { globalThis.document = previous; },
    canvas: null as unknown as HTMLCanvasElement & EventTarget,
  };
  const ctx = {
    font: "", setTransform() {}, clearRect() {}, fillText() {},
    measureText: (s: string) => { measure.n++; return { width: s.length * page.advance, actualBoundingBoxRight: 6, actualBoundingBoxAscent: 8, actualBoundingBoxDescent: 2, fontBoundingBoxAscent: 9, fontBoundingBoxDescent: 3 }; },
  };
  globalThis.document = { fonts: page.fonts, createElement: () => { page.pages++; return { width: 0, height: 0, getContext: () => ctx }; } } as unknown as Document;
  const gl = new Proxy({}, {
    get: (_t, p) => {
      if (typeof p === "string" && /^[A-Z][A-Z0-9_]*$/.test(p)) return 1;
      if (p === "isContextLost") return () => page.lost;
      if (p === "getParameter") return () => (page.lost ? null : 4096);
      if (p === "getExtension") return () => null;
      return () => (page.lost ? null : {});
    },
  });
  page.canvas = Object.assign(new EventTarget(), { width: 0, height: 0, getContext: () => gl }) as never;
  return page;
}

describe("WebGL2", () => {
  test("an atlas uploaded while the context is lost is kept for the restore", () => {
    const page = fakePage();
    try {
      const r = new WebGL2Renderer(page.canvas, 320, 240);
      page.lost = true;
      page.canvas.dispatchEvent(new Event("webglcontextlost"));
      expect(() => r.uploadAtlas(bakeAtlas({ defs: [] }))).not.toThrow();
      page.lost = false;
      page.canvas.dispatchEvent(new Event("webglcontextrestored"));
      r.resize(320, 240, 1);
      r.begin(0); r.rect(0, 0, 10, 10, 0xffffff); r.end(defaultPost());
      expect(r.stats.sprites).toBe(1);
    } finally { page.restore(); }
  });

  test("a game that keeps using new glyphs never runs out of pages", () => {
    const page = fakePage();
    try {
      const r = new WebGL2Renderer(page.canvas, 320, 240);
      r.resize(320, 240, 1);
      const draw = (from: number) => {
        r.begin(0);
        const text = Array.from({ length: 15 }, (_, i) => String.fromCodePoint(0x4e00 + from + i)).join("");
        r.text({ text, x: 0, y: 0, font: FONT, color: 0xffffff, alpha: 1, align: "left" });
        r.end(defaultPost());
      };
      const small = new GlyphCache(1, 64, 4);
      (r as unknown as { glyphs: GlyphCache }).glyphs = small;
      expect(() => { for (let i = 0; i < 40; i++) draw(i * 15); }).not.toThrow();
      expect(small.pages.length).toBeLessThanOrEqual(4);
    } finally { page.restore(); }
  });

  test("text measured before its web font arrived is measured and drawn again", async () => {
    const page = fakePage();
    try {
      const r = new WebGL2Renderer(page.canvas, 320, 240);
      const app = await App.create({ headless: true, renderer: r, config: { viewport: { width: 320, height: 240 }, fps: false } });
      const scene = app.scenes.change(new Scene());
      const label = scene.ui.add(new Label("abcd", 0, 0, { font: FONT, wrap: 100 }));
      app.frame(1 / 60);
      expect(label.width).toBe(24);
      page.advance = 9;
      page.fonts.dispatchEvent(new Event("loadingdone"));
      app.frame(1 / 60);
      expect(label.width).toBe(36);
      app.destroy();
    } finally { page.restore(); }
  });

  test("text that did not change is not measured again every frame", () => {
    const page = fakePage();
    try {
      const r = new WebGL2Renderer(page.canvas, 320, 240);
      r.resize(320, 240, 1);
      const frame = () => { r.begin(0); r.measureText("Score 100", FONT); r.text({ text: "Score 100", x: 0, y: 0, font: FONT, color: 0, alpha: 1, align: "center" }); r.end(defaultPost()); };
      frame();
      const n = page.measure.n;
      for (let i = 0; i < 10; i++) frame();
      expect(page.measure.n).toBe(n);
    } finally { page.restore(); }
  });
});

describe("native text", () => {
  /** A host whose glyphs are 100-pixel squares: a 1024 page holds under a hundred. */
  function host() {
    const uploads: { w: number; h: number; data: Uint8Array }[] = [];
    const api = {
      now: () => 0, storageGet: () => null, storageSet: () => {}, storageRemove: () => {}, loadBytes: () => null, loadText: () => null,
      uploadTexture: (slot: number, w: number, h: number, data: Uint8Array) => { if (slot === 1) uploads.push({ w, h, data: data.slice() }); },
      submit: () => {}, screen: { width: 320, height: 240, scale: 1, insets: [0, 0, 0, 0] },
      rasterizeGlyph: (_f: string, _s: number, _w: number, _st: string, ch: string) => ({ w: 100, h: 100, left: 0, top: 0, advance: 100, ascent: 90, descent: 10, data: new Uint8Array(100 * 100).fill(ch.codePointAt(0)! & 255 || 1) }),
    };
    return { api: api as unknown as BlackironHostApi, uploads };
  }

  test("filling the glyph page never swaps the pixels under text already drawn", () => {
    const { api, uploads } = host();
    const k = new TsKernel();
    const r = new NativeRenderer(api, 320, 240, {}, k);
    r.uploadAtlas(bakeAtlas({ defs: [] }));
    r.resize(320, 240, 1);
    const chars = Array.from({ length: 150 }, (_, i) => String.fromCodePoint(0x100 * (i + 1) + 1 + i));
    /** Draw every glyph and compare what each quad would sample with what it stands for. */
    const frame = () => {
      r.begin(0);
      r.setPass("overlay");
      for (const ch of chars) r.text({ text: ch, x: 0, y: 0, font: FONT, color: 0xffffff, alpha: 1, align: "left" });
      r.end(defaultPost());
      const page = uploads[uploads.length - 1];
      let right = 0, wrong = 0;
      for (let q = 0; q * 4 < k.stats[STAT.VERTICES]; q++) {
        const v = q * 48;
        const u = (k.vertices[v + 2] + k.vertices[v + 26]) / 2, t = (k.vertices[v + 3] + k.vertices[v + 27]) / 2;
        const got = page.data[(Math.floor(t * page.h) * page.w + Math.floor(u * page.w)) * 4 + 3];
        if (got === ((q + 1) & 255)) right++; else if (got !== 0) wrong++;
      }
      return { right, wrong };
    };
    expect(frame().wrong).toBe(0);
    // The next frame has room for all of them.
    expect(frame()).toEqual({ right: 150, wrong: 0 });
    const n = uploads.length;
    frame();
    expect(uploads.length).toBe(n);
  });
});

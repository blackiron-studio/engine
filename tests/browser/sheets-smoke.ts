import { type Atlas, bakeAtlas } from "../../src/art/atlas.ts";
import { assetGroup } from "../../src/art/groups.ts";
import { type AtlasSheet, mipChain, sheetPixels } from "../../src/art/sheets.ts";
import { defineSprite, resetSpriteRegistry } from "../../src/art/sprites.ts";
import { decodeTexture, encodeTexture, TEXTURE_FORMATS } from "../../src/art/texture-codec.ts";
import type { Painter } from "../../src/art/painter.ts";
import { loadWasmKernel } from "../../src/kernel/wasm.ts";
import { Canvas2DRenderer } from "../../src/render/canvas2d.ts";
import { defaultPost, type Renderer, type SpriteDraw } from "../../src/render/types.ts";
import { WebGL2Renderer } from "../../src/render/webgl2.ts";

const W = 512, H = 128;
const COLOURS = ["#ff0000", "#00ff00", "#0000ff", "#ffff00", "#ff00ff", "#00ffff"];

function fill(p: Painter, at: (x: number, y: number) => number[]): void {
  for (let y = 0; y < p.height; y++) for (let x = 0; x < p.width; x++) p.data.set(at(x, y), (y * p.width + x) * 4);
}

const post = () => Object.assign(defaultPost(), { bloom: 0, vignette: 0 });
const draw = (region: SpriteDraw["region"], x: number, y: number, more: Partial<SpriteDraw> = {}): SpriteDraw => ({ region, x, y, ox: region.ox, oy: region.oy, rot: 0, sx: 1, sy: 1, tint: 0xffffff, alpha: 1, additive: false, ...more }) as SpriteDraw;

/** Several sheets, loading groups, mipmaps, compression, turned normals and mesh effects, by their pixels. */
export async function sheetsSmoke(): Promise<Record<string, unknown>> {
  const report: Record<string, unknown> = {};
  const failures: string[] = [];
  const check = (ok: boolean, what: string) => { if (!ok) failures.push(what); };
  resetSpriteRegistry();
  const canvas = document.createElement("canvas");
  const kernel = await loadWasmKernel({ maxQuads: 512 });
  if (!kernel) throw new Error("Wasm kernel unavailable");
  const renderer = new WebGL2Renderer(canvas, W, H, { scale: 1 }, kernel);
  renderer.resize(W, H, 1);
  const gl = canvas.getContext("webgl2") as WebGL2RenderingContext;
  const frame = (body: () => void): Uint8Array => {
    renderer.begin(0);
    renderer.setTransform([1, 0, 0, 1, 0, 0]);
    body();
    renderer.end(post());
    const px = new Uint8Array(W * H * 4);
    gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, px);
    return px;
  };
  const at = (px: Uint8Array, x: number, y: number) => { const i = ((H - 1 - y) * W + x) * 4; return [px[i], px[i + 1], px[i + 2]]; };
  const near = (a: number[], b: number[], tolerance: number) => a.every((v, i) => Math.abs(v - b[i]) <= tolerance);
  const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

  try {
    // Art that spills over several sheets, with text between, and a group that comes and goes.
    COLOURS.forEach((c, i) => defineSprite(`c${i}`, { w: 60, h: 60 }, (p) => p.clear(c)));
    assetGroup("level", () => { defineSprite("extra", { w: 60, h: 60 }, (p) => p.clear("#ff8000")); });
    const atlas = bakeAtlas({ maxTextureSize: 256, maxWidth: 256 });
    report.sheets = atlas.sheets.length;
    check(atlas.sheets.length > 1, "art did not spill to a second sheet");
    renderer.uploadAtlas(atlas);
    const font = { family: "sans-serif", size: 12, weight: 400 };
    const row = (target: Renderer, extra: boolean) => {
      COLOURS.forEach((_, i) => {
        target.sprite(draw(atlas.region(`c${i}`), 36 + i * 64, 64));
        target.text({ text: "x", x: 6 + i * 64, y: 100, font, align: "left", color: 0xffffff, alpha: 1 });
      });
      if (extra) target.sprite(draw(atlas.region("extra"), 36 + 6 * 64, 64));
    };
    const colours = (px: Uint8Array) => COLOURS.every((c, i) => near(at(px, 36 + i * 64, 64), rgb(c), 2) && near(at(px, 36 + i * 64 - 28, 64), rgb(c), 2) && near(at(px, 36 + i * 64 + 28, 64), rgb(c), 2));
    check(colours(frame(() => row(renderer, false))), "a sprite on a later sheet has the wrong pixels");
    const group = () => bakeAtlas({ group: "level", font: false, builtins: false });
    for (const sheet of atlas.addGroup("level", group())) renderer.uploadSheet(sheet);
    const bytes = renderer.diagnostics.atlasBytes;
    let px = frame(() => row(renderer, true));
    check(colours(px) && near(at(px, 420, 64), rgb("#ff8000"), 2), "a loaded group does not draw");
    const region = atlas.region("extra");
    for (const index of atlas.removeGroup("level")) renderer.dropSheet(index);
    check(renderer.diagnostics.atlasBytes < bytes, "an unloaded group kept its texture memory");
    px = frame(() => { row(renderer, false); renderer.sprite(draw(region, 420, 64)); });
    check(colours(px) && near(at(px, 420, 64), [0, 0, 0], 0), "an unloaded group still draws");
    for (const sheet of atlas.addGroup("level", group())) renderer.uploadSheet(sheet);
    check(near(at(frame(() => row(renderer, true)), 420, 64), rgb("#ff8000"), 2), "a group does not come back");

    // The same scene through Canvas 2D.
    const plain = document.createElement("canvas");
    const soft = new Canvas2DRenderer(plain, W, H, { scale: 1 });
    soft.resize(W, H, 1);
    soft.uploadAtlas(atlas);
    soft.begin(0);
    soft.setTransform([1, 0, 0, 1, 0, 0]);
    row(soft, true);
    soft.end(post());
    const c2 = plain.getContext("2d") as CanvasRenderingContext2D;
    check([...COLOURS, "#ff8000"].every((c, i) => near([...c2.getImageData(36 + i * 64, 64, 1, 1).data].slice(0, 3), rgb(c), 2)), "Canvas 2D draws the wrong sheet");

    // A lost context comes back with every sheet.
    const lose = gl.getExtension("WEBGL_lose_context");
    if (lose) {
      const event = (name: string) => new Promise((done) => canvas.addEventListener(name, done, { once: true }));
      const lost = event("webglcontextlost");
      lose.loseContext();
      await lost;
      await new Promise((done) => setTimeout(done, 20));
      const back = event("webglcontextrestored");
      lose.restoreContext();
      await back;
      px = frame(() => row(renderer, true));
      check(colours(px) && near(at(px, 420, 64), rgb("#ff8000"), 2), "sheets are missing after a lost context");
      report.restored = true;
    }

    // Lighting follows a sprite however it is turned: a dome lit from one side is bright there.
    resetSpriteRegistry();
    const dome = (x: number, y: number) => { const u = (x + 0.5) / 32 - 1, v = (y + 0.5) / 32 - 1; return [u, v, u * u + v * v]; };
    const normal = (p: Painter) => fill(p, (x, y) => { const [u, v, r] = dome(x, y); return r > 0.95 ? [0, 0, 0, 0] : [u * 127.5 + 127.5, -v * 127.5 + 127.5, Math.sqrt(1 - r) * 127.5 + 127.5, 255]; });
    const ball = (p: Painter) => fill(p, (x, y) => (dome(x, y)[2] > 0.95 ? [0, 0, 0, 0] : [200, 200, 200, 255]));
    defineSprite("dome", { w: 64, h: 64, normal }, ball);
    defineSprite("smooth", { w: 64, h: 64, smooth: true, normal }, ball);
    for (const mipmaps of [false, true]) {
      const lit = bakeAtlas({ mipmaps });
      renderer.uploadAtlas(lit);
      const r = lit.region(mipmaps ? "smooth" : "dome");
      const turns: Partial<SpriteDraw>[] = [{}, { sx: -1 }, { sy: -1 }, { rot: Math.PI / 2 }, { rot: Math.PI }, { sx: -1, rot: 0.6 }];
      // The last is a mesh with its texture mirrored.
      const mesh = [[-32, -32, r.u1, r.v0], [32, -32, r.u0, r.v0], [-32, 32, r.u1, r.v1], [32, -32, r.u0, r.v0], [32, 32, r.u0, r.v1], [-32, 32, r.u1, r.v1]].flatMap(([x, y, u, v]) => [x + 40 + 6 * 70, y + 64, u, v]);
      for (const [side, x, y] of [["right", 1300, 64], ["left", -800, 64], ["above", 256, -1000]] as const) {
        px = frame(() => {
          turns.forEach((t, i) => renderer.sprite(draw(r, 40 + i * 70, 64, { ...t, smooth: r.smooth })));
          renderer.drawMesh(mesh, 6, 0xffffff, 1, false, !!r.smooth);
          renderer.setPass("light", 0x202020);
          renderer.drawLight({ x, y, radius: 2600, color: 0xffffff, intensity: 1, falloff: 0.3, height: 0.1 } as never);
          renderer.setPass("world");
        });
        for (let i = 0; i < 7; i++) {
          const cx = 40 + i * 70, L = at(px, cx - 22, 64)[0], R = at(px, cx + 22, 64)[0], T = at(px, cx, 42)[0], B = at(px, cx, 86)[0];
          const ok = side === "right" ? R > L + 30 && Math.abs(T - B) < 25 : side === "left" ? L > R + 30 && Math.abs(T - B) < 25 : T > B + 80 && Math.abs(L - R) < 60;
          check(ok, `light from ${side}${mipmaps ? " with mipmaps" : ""}: turn ${i} is lit wrongly (left ${L}, right ${R}, top ${T}, bottom ${B})`);
        }
      }
    }

    // Shrunk to an eighth: without mipmaps a fine pattern breaks up, with them it averages.
    resetSpriteRegistry();
    defineSprite("weave", { w: 256, h: 256, smooth: true }, (p) => fill(p, (x, y) => { const v = (x * 7 + y * 3) % 11 < 5 ? 230 : 25; return [v, v, v, 255]; }));
    const spread = (mipmaps: boolean) => {
      const a = bakeAtlas({ mipmaps });
      renderer.uploadAtlas(a);
      const image = frame(() => renderer.sprite(draw(a.region("weave"), 64, 64, { sx: 0.125, sy: 0.125, smooth: true })));
      let lo = 255, hi = 0;
      for (let y = 54; y < 74; y++) for (let x = 54; x < 74; x++) { const v = at(image, x, y)[0]; lo = Math.min(lo, v); hi = Math.max(hi, v); }
      return hi - lo;
    };
    report.shrunk = { plain: spread(false), mipmaps: spread(true) };
    check(spread(true) < 25 && spread(false) > 60, `mipmaps do not smooth a shrunk sprite: ${JSON.stringify(report.shrunk)}`);

    // Compressed blocks, as this GPU decodes them against the engine's own decoder.
    resetSpriteRegistry();
    defineSprite("photo", { w: 120, h: 120, smooth: true }, (p) => fill(p, (x, y) => {
      const d = Math.hypot(x - 60, y - 60);
      return [x * 2, y * 2, (Math.sin(x / 5) * Math.cos(y / 7) * 0.5 + 0.5) * 255, d < 50 ? 255 : d < 58 ? Math.round((58 - d) * 32) - 1 : 0];
    }));
    const supported = { bc7: gl.getExtension("EXT_texture_compression_bptc"), etc2: gl.getExtension("WEBGL_compressed_texture_etc") };
    const compressed: Record<string, unknown> = (report.compressed = {});
    for (const format of TEXTURE_FORMATS) {
      const a: Atlas = bakeAtlas({ compress: true, mipmaps: true });
      const sheet = a.sheets.find((s) => s?.compressible) as AtlasSheet;
      const levels = mipChain(sheetPixels(sheet) as Uint8ClampedArray, sheet.width, sheet.height);
      sheet.encoded = { format, color: levels.map((l, i) => encodeTexture(format, l, sheet.width >> i, sheet.height >> i)), normals: null };
      const own = decodeTexture(format, sheet.encoded.color[0], sheet.width, sheet.height);
      sheet.data = null;
      renderer.uploadAtlas(a);
      const r = a.region("photo");
      const image = frame(() => renderer.sprite(draw(r, 64, 64, { smooth: true })));
      let worst = 0;
      for (let y = 0; y < 120; y++) for (let x = 0; x < 120; x++) {
        const i = ((r.y + y) * sheet.width + r.x + x) * 4, alpha = own[i + 3] / 255, got = at(image, 4 + x, 4 + y);
        for (let c = 0; c < 3; c++) worst = Math.max(worst, Math.abs(got[c] - own[i + c] * alpha));
      }
      compressed[format] = { gpu: !!supported[format], worst: Math.round(worst * 10) / 10 };
      check(worst <= 3, `${format} blocks decode differently on the GPU (off by ${worst})`);
    }

    // Hit flash and outline on a mesh.
    resetSpriteRegistry();
    defineSprite("box", { w: 40, h: 40 }, (p) => fill(p, (x, y) => (x > 7 && x < 32 && y > 7 && y < 32 ? [200, 0, 0, 255] : [0, 0, 0, 0])));
    const boxes = bakeAtlas();
    renderer.uploadAtlas(boxes);
    const b = boxes.region("box");
    const quad = (x: number) => [[0, 0, b.u0, b.v0], [40, 0, b.u1, b.v0], [0, 40, b.u0, b.v1], [40, 0, b.u1, b.v0], [40, 40, b.u1, b.v1], [0, 40, b.u0, b.v1]].flatMap(([dx, dy, u, v]) => [x + dx, 40 + dy, u, v]);
    px = frame(() => {
      renderer.drawMesh(quad(20), 6, 0xffffff, 1, false, false, { kind: "flash", p0: 1 });
      renderer.drawMesh(quad(100), 6, 0x00ff00, 1, false, false, { kind: "outline", p0: 1 / boxes.width, p1: 1 / boxes.height });
    });
    check(near(at(px, 40, 60), [255, 255, 255], 2), `a mesh does not flash: ${at(px, 40, 60)}`);
    check(near(at(px, 120, 60), [200, 0, 0], 2) && near(at(px, 107, 60), [0, 255, 0], 2) && near(at(px, 105, 60), [0, 0, 0], 0), `a mesh has no outline: ${at(px, 107, 60)}`);

    // Grain stays within its strength, evenly spread, at whatever moment it is drawn.
    const grey = new Uint8Array(W * H * 4);
    for (let round = 0; round < 8; round++) {
      renderer.begin(0x808080);
      renderer.end(Object.assign(post(), { grain: 0.2 }));
      gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, grey);
      let lo = 255, hi = 0, sum = 0, squares = 0;
      for (let i = 0; i < grey.length; i += 4) { const v = grey[i]; lo = Math.min(lo, v); hi = Math.max(hi, v); sum += v; squares += (v - 128) ** 2; }
      const mean = sum / (W * H), deviation = Math.sqrt(squares / (W * H));
      report.grain = { lo, hi, mean: Math.round(mean), deviation: Math.round(deviation * 10) / 10 };
      check(lo >= 101 && hi <= 155 && Math.abs(mean - 128) < 1.5 && Math.abs(deviation - 14.7) < 1, `grain is out of bounds: ${JSON.stringify(report.grain)}`);
      await new Promise((done) => setTimeout(done, 37));
    }
    const glError = gl.getError();
    check(glError === 0, `WebGL error ${glError}`);
    if (failures.length) throw new Error(`Sheet rendering regression: ${failures.join("; ")}`);
    return report;
  } finally {
    renderer.destroy();
    resetSpriteRegistry();
  }
}

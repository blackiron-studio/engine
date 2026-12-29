// Art shipped as WebP pictures: what a build writes, and what the browser's worker makes of it.
// The decode itself needs a browser.

import { afterEach, describe, expect, spyOn, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { atlasFiles, downloadSizes } from "../cli/art.ts";
import type { Project } from "../cli/project.ts";
import { fillClear, maskPicture, normalPicture, webpQuality } from "../cli/webp.ts";
import { type AtlasManifest, atlasManifest, bakeAtlas, defineSprite, resetSpriteRegistry } from "../src/art/index.ts";
import { textureConverter } from "../src/art/converter.ts";
import type { PictureJob } from "../src/art/pictures.ts";
import { type AtlasSource, readAtlas } from "../src/art/prebaked.ts";
import { halveImage, halveNormals, mipChain } from "../src/art/sheets.ts";
import { decodeTexture, encodeTexture } from "../src/art/texture-codec.ts";

afterEach(() => resetSpriteRegistry());

/** A shaded disc with a soft edge and noise on it, on clear ground: the things paintings have. */
function painting(size: number): Uint8ClampedArray<ArrayBuffer> {
  const px = new Uint8ClampedArray(size * size * 4);
  for (let y = 0, i = 0; y < size; y++) for (let x = 0; x < size; x++, i += 4) {
    const d = Math.hypot(x - size / 2, y - size / 2) / (size / 2), grain = ((x * 73 + y * 151) % 29) - 14;
    const a = Math.max(0, Math.min(1, (0.9 - d) * size * 0.12));
    if (a) px.set([200 - 120 * d + grain, 90 + 100 * (x / size) + grain, 60 + 80 * (y / size), a * 255], i);
  }
  return px;
}
/** Mean squared error of what is seen over grey. */
function seen(a: Uint8ClampedArray, b: Uint8ClampedArray): number {
  let sum = 0;
  for (let i = 0; i < a.length; i += 4) for (let c = 0; c < 3; c++) sum += ((a[i + c] * a[i + 3] + 128 * (255 - a[i + 3]) - b[i + c] * b[i + 3] - 128 * (255 - b[i + 3])) / 255) ** 2;
  return sum / ((a.length / 4) * 3);
}

describe("the converter players run", () => {
  const convert = textureConverter(halveImage, halveNormals);

  test("comes close to the build's own compression", () => {
    const px = painting(128);
    const fast = seen(px, decodeTexture("bc7", convert.bc7(px, 128, 128), 128, 128)), slow = seen(px, decodeTexture("bc7", encodeTexture("bc7", px, 128, 128), 128, 128));
    expect(slow).toBeGreaterThan(0);
    expect(fast).toBeLessThan(slow * 1.15);
  });

  test("keeps solid art solid and clear art clear, at sizes that are not whole blocks", () => {
    const solid = new Uint8ClampedArray(7 * 5 * 4).map((_, i) => (i % 4 === 3 ? 255 : (i * 31) & 255));
    const back = decodeTexture("bc7", convert.bc7(solid, 7, 5), 7, 5);
    for (let i = 3; i < back.length; i += 4) expect(back[i]).toBe(255);
    const clear = new Uint8ClampedArray(64).map((_, i) => (i % 4 === 3 ? 0 : 90));
    const none = decodeTexture("bc7", convert.bc7(clear, 4, 4), 4, 4);
    expect([...none.subarray(0, 4)]).toEqual([90, 90, 90, 0]);
  });

  test("makes the same smaller copies as the build", () => {
    const px = painting(64);
    expect(convert.chain(px, 64, 64, 4, false).map((l) => l.length)).toEqual([4096, 1024, 256, 64]);
    const third = mipChain(px, 64, 64)[2] as Uint8ClampedArray<ArrayBuffer>;
    expect(convert.chain(px, 64, 64, 4, false)[2]).toEqual(convert.bc7(third, 16, 16));
  });

  test("works from its source text alone, as the worker gets it", () => {
    const px = painting(32);
    const again = new Function(`return (${textureConverter})(${halveImage},${halveNormals})`)() as typeof convert;
    expect(again.chain(px, 32, 32, 3, true)).toEqual(convert.chain(px, 32, 32, 3, true));
  });

  test("puts colour, alpha and light back together from the pictures", () => {
    const px = painting(32), normals = new Uint8ClampedArray(px.length);
    for (let i = 0; i < px.length; i += 4) if (px[i + 3] > 127) {
      const a = i * 0.01, x = Math.cos(a) * 0.6, y = Math.sin(a) * 0.6;
      normals.set([(x + 1) * 127.5, (y + 1) * 127.5, (Math.sqrt(1 - x * x - y * y) + 1) * 127.5, 255], i);
    }
    const color = fillClear(px, 32, 32) as typeof px, mask = maskPicture(px, normals) as typeof px;
    // The clear corner takes the colour of the disc, so a lossy picture has no edge to blur there.
    expect(color[0]).toBeGreaterThan(50);
    for (let i = 3; i < color.length; i += 4) expect(color[i] & mask[i]).toBe(255);
    convert.joinColor(color, mask);
    expect(seen(px, color)).toBe(0);
    const back = convert.joinNormals(normalPicture(normals) as typeof px, mask, 32, 32);
    for (let i = 0; i < back.length; i++) expect(Math.abs(back[i] - normals[i])).toBeLessThanOrEqual(2);
  });

  test("art with nothing in it fills to black, not to noise", () => {
    expect([...fillClear(new Uint8ClampedArray(3 * 2 * 4), 3, 2)]).toEqual(Array.from({ length: 6 }, () => [0, 0, 0, 255]).flat());
  });
});

test("the quality is checked", () => {
  expect([undefined, false, true, 60].map(webpQuality)).toEqual([null, null, 82, 60]);
  expect(() => webpQuality(0.8)).toThrow("1 to 100");
  expect(() => webpQuality(NaN)).toThrow("1 to 100");
});

describe("a build with webp", () => {
  const build = async (webp: boolean, target: "web" | "native" = "web") => {
    resetSpriteRegistry();
    defineSprite("disc", { w: 96, h: 96, smooth: true, normal: "bevel" }, (p) => p.circle(48, 48, 40, "#c08040"));
    defineSprite("pixel", { w: 8, h: 8 }, (p) => p.clear("#ff0000"));
    const atlas = bakeAtlas({ compress: true, mipmaps: true }), root = await mkdtemp(join(tmpdir(), "blackiron-webp-"));
    try {
      return await atlasFiles({ root, config: { render: { compress: true, mipmaps: true, webp } } } as unknown as Project, { group: "", atlas, manifest: atlasManifest(atlas) }, "a", target);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  };

  test("ships smooth sheets as pictures too, and exact pixels only for the rest", async () => {
    const { manifest, files } = await build(true), size = new Map(files.map((f) => [f.name, f.data.length]));
    const [pixel, smooth] = manifest.sheets!;
    expect(pixel.webp).toBeUndefined();
    expect(Object.keys(pixel.color)).toEqual(["raw"]);
    expect(smooth.webp).toEqual({ color: "a.1.webp", mask: "a.1_a.webp", normal: "a.1_n.webp" });
    expect(Object.keys(smooth.color)).toEqual(["bc7", "etc2"]);
    for (const name of Object.values(smooth.webp!)) expect(new TextDecoder().decode(files.find((f) => f.name === name)!.data.subarray(8, 12))).toBe("WEBP");
    const sizes = downloadSizes(manifest, files), exact = size.get(pixel.color.raw!)! + (size.get(pixel.normal?.raw ?? "") ?? 0);
    expect(sizes.webp).toBe(exact + size.get("a.1.webp")! + size.get("a.1_a.webp")! + size.get("a.1_n.webp")!);
    expect(sizes.webp!).toBeLessThan(sizes.bc7!);
  });

  test("leaves other builds as they were", async () => {
    const plain = await build(false), native = await build(true, "native");
    expect(Object.keys(plain.manifest.sheets![1].color)).toEqual(["bc7", "etc2", "raw"]);
    expect(downloadSizes(plain.manifest, plain.files).webp).toBeUndefined();
    for (const b of [plain, native]) expect(b.files.some((f) => f.name.endsWith(".webp"))).toBe(false);
  });

  test("reads the pictures where the browser can, and the ready-made blocks where it cannot", async () => {
    const { manifest, files } = await build(true);
    const read: string[] = [], jobs: PictureJob[] = [];
    const bytes = new Map(files.map((f) => [f.name, f.data[0] === 0x1f && f.data[1] === 0x8b ? Bun.gunzipSync(f.data as Uint8Array<ArrayBuffer>) : f.data]));
    const open = (formats: AtlasSource["formats"], pictures: AtlasSource["pictures"]) => {
      read.length = jobs.length = 0;
      return readAtlas(structuredClone(manifest) as AtlasManifest, { filtered: true, formats, pictures, json: async () => null, bytes: async (f) => (read.push(f), bytes.get(f)!.slice()) }, { color: "", normal: "" });
    };
    const level = new Uint8Array(4);
    const worker: AtlasSource["pictures"] = async (job) => (jobs.push(job), { color: [level], normals: [level] });
    let sheet = (await open(["bc7", "etc2"], worker)).sheets[1]!;
    expect(sheet.encoded).toEqual({ format: "bc7", color: [level], normals: [level] });
    expect(jobs[0]).toMatchObject({ levels: 4, blocks: true, width: sheet.width, height: sheet.height });
    expect(read.some((f) => f.startsWith("a.1") && !f.endsWith(".webp"))).toBe(false);
    sheet = (await open([], worker)).sheets[1]!;
    expect(jobs[0].blocks).toBe(false);
    expect([sheet.encoded, sheet.data?.length, sheet.normals?.length]).toEqual([null, 4, 4]);
    // A phone, and a browser whose worker gives up half way.
    expect((await open(["etc2"], null)).sheets[1]!.encoded?.format).toBe("etc2");
    const warn = spyOn(console, "warn").mockImplementation(() => {});
    expect((await open(["bc7"], async () => { throw new Error("no memory"); })).sheets[1]!.encoded?.color.length).toBe(4);
    expect(warn.mock.calls[0].join(" ")).toContain("no memory");
    warn.mockRestore();
  });
});

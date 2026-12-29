// Prebaked atlases. `blackiron build` paints every sprite once at build time and ships the
// atlas as a manifest plus packed pixels, so the game loads art instead of painting it at
// boot. Raw sheets on the web are packed with PNG's "up" filter (each byte minus the one above
// it) under gzip, which keeps them exact and compresses about as well as a PNG. Sheets of
// smooth art may come block-compressed instead, in the form the player's GPU reads.

import { Atlas, type AtlasManifest, type SheetFiles, type SheetManifest } from "./atlas.ts";
import type { PictureJob, PictureResult } from "./pictures.ts";
import { type AtlasSheet, MIP_LEVELS, makeSheet } from "./sheets.ts";
import { type TextureFormat, TEXTURE_FORMATS, encodedSize } from "./texture-codec.ts";

export interface PrebakedManifest extends AtlasManifest {
  /** Ties the atlas to the bundle built with it; a mismatch means paint at boot instead. */
  id: string;
}

/** Apply the up filter to RGBA rows `width` texels wide, in place on a copy. */
export function filterAtlasRows(data: Uint8Array | Uint8ClampedArray, width: number): Uint8Array<ArrayBuffer> {
  const row = width * 4,
    out = new Uint8Array(data.length);
  for (let i = 0; i < data.length; i++) out[i] = (data[i] - (i >= row ? data[i - row] : 0)) & 255;
  return out;
}

/** Undo the up filter in place. */
export function unfilterAtlasRows(bytes: Uint8Array, width: number): Uint8Array {
  const row = width * 4;
  for (let i = row; i < bytes.length; i++) bytes[i] = (bytes[i] + bytes[i - row]) & 255;
  return bytes;
}

/** Where a prebaked atlas is read from: files beside its manifest, and how raw sheets are stored. */
export interface AtlasSource {
  /** File contents, already gunzipped. `onBytes` hears how much of the file has arrived so far. */
  bytes(file: string, onBytes?: (received: number) => void): Promise<Uint8Array>;
  json(file: string): Promise<unknown>;
  /** Whether raw sheets went through `filterAtlasRows`. */
  filtered: boolean;
  /** Compressed forms the GPU samples, best first. */
  formats: readonly TextureFormat[];
  /** Turns WebP pictures into blocks or pixels, where this browser can. */
  pictures?: ((job: PictureJob) => Promise<PictureResult>) | null;
}

type OnFile = (file: string, received: number) => void;

const clamped = (b: Uint8Array): Uint8ClampedArray => new Uint8ClampedArray(b.buffer, b.byteOffset, b.byteLength);

async function rawPixels(source: AtlasSource, file: string, width: number, height: number, on?: OnFile): Promise<Uint8ClampedArray> {
  const bytes = await source.bytes(file, on && ((n) => on(file, n)));
  if (bytes.length !== width * height * 4) throw new Error(`${file}: expected ${width * height * 4} bytes, got ${bytes.length}`);
  return clamped(source.filtered ? unfilterAtlasRows(bytes, width) : bytes);
}

/** The levels of a compressed file, which holds them one after the other. */
async function encodedLevels(source: AtlasSource, file: string, width: number, height: number, mips: boolean, on?: OnFile): Promise<Uint8Array[]> {
  const bytes = await source.bytes(file, on && ((n) => on(file, n)));
  const levels: Uint8Array[] = [];
  let at = 0;
  for (let l = 0; l < (mips ? MIP_LEVELS : 1); l++) {
    const size = encodedSize(Math.max(1, width >> l), Math.max(1, height >> l));
    levels.push(bytes.subarray(at, at + size));
    at += size;
  }
  if (at !== bytes.length) throw new Error(`${file}: expected ${at} bytes, got ${bytes.length}`);
  return levels;
}

/** The form to read: one the GPU samples, else exact pixels, else a form to decompress in memory. */
function pickForm(color: SheetFiles, normal: SheetFiles | undefined, formats: readonly TextureFormat[]): "raw" | TextureFormat {
  const has = (f: "raw" | TextureFormat) => !!color[f] && (!normal || !!normal[f]);
  const form = formats.find(has) ?? (has("raw") ? "raw" : TEXTURE_FORMATS.find(has));
  if (!form) throw new Error("Atlas manifest lists a sheet without files");
  return form;
}

/** Fill a sheet from its WebP pictures, compressed when the GPU reads BC7. */
async function fromPictures(source: AtlasSource, convert: NonNullable<AtlasSource["pictures"]>, m: SheetManifest, files: NonNullable<SheetManifest["webp"]>, sheet: AtlasSheet, on?: OnFile): Promise<void> {
  const get = (file: string) => source.bytes(file, on && ((n) => on(file, n)));
  const [color, mask, normal] = await Promise.all([get(files.color), get(files.mask), files.normal ? get(files.normal) : null]);
  const blocks = source.formats.includes("bc7");
  const done = await convert({ width: m.width, height: m.height, levels: sheet.mips ? MIP_LEVELS : 1, blocks, color, mask, normal });
  if (blocks) sheet.encoded = { format: "bc7", color: done.color, normals: done.normals };
  else {
    sheet.data = clamped(done.color[0]);
    sheet.normals = done.normals && clamped(done.normals[0]);
  }
}

/** Put an atlas together from its manifest. `plain` names the files of a manifest without `sheets`. */
export async function readAtlas(manifest: AtlasManifest, source: AtlasSource, plain: { color: string; normal: string }, group = false, on?: OnFile): Promise<Atlas> {
  const list = manifest.sheets ?? [{ width: manifest.width, height: manifest.height, color: { raw: plain.color }, ...(manifest.normals ? { normal: { raw: plain.normal } } : {}) }];
  const sheets = await Promise.all(
    list.map(async (m, index) => {
      const sheet = makeSheet(index, m.width, m.height, null, null, { mips: !!m.mips, hasNormals: !!m.normal });
      const form = pickForm(m.color, m.normal, source.formats);
      const fill = async (on?: OnFile): Promise<void> => {
        if (m.webp && source.pictures) {
          try {
            return await fromPictures(source, source.pictures, m, m.webp, sheet, on);
          } catch (err) {
            console.warn("[blackiron] art could not be read as WebP, so its larger files are used:", String(err));
            source.pictures = null;
          }
        }
        const color = m.color[form] as string, normal = m.normal?.[form];
        if (form === "raw") {
          [sheet.data, sheet.normals] = await Promise.all([rawPixels(source, color, m.width, m.height, on), normal ? rawPixels(source, normal, m.width, m.height, on) : null]);
          return;
        }
        const [c, n] = await Promise.all([encodedLevels(source, color, m.width, m.height, sheet.mips, on), normal ? encodedLevels(source, normal, m.width, m.height, sheet.mips, on) : null]);
        sheet.encoded = { format: form, color: c, normals: n };
      };
      await fill(on);
      return { sheet, fill };
    }),
  );
  const first = sheets[0].sheet;
  const atlas = Atlas.fromManifest(manifest, first.data as Uint8ClampedArray, first.normals, sheets.map((s) => s.sheet));
  const groups = manifest.groups ?? {};
  atlas.prebaked = {
    has: (name) => Object.hasOwn(groups, name),
    size: (name) => {
      const sizes = manifest.groupSizes?.[name];
      return (source.pictures && sizes?.webp) || (sizes?.[source.formats[0] ?? "raw"] ?? null);
    },
    load: async (name, onBytes) => {
      const file = groups[name], received = new Map<string, number>();
      const tally = onBytes && ((part: string, n: number) => {
        received.set(part, n);
        let sum = 0;
        for (const v of received.values()) sum += v;
        onBytes(sum);
      });
      const stem = file.replace(/\.json$/, "");
      return readAtlas((await source.json(file)) as AtlasManifest, source, { color: `${stem}.${source.filtered ? "pack" : "bin"}`, normal: `${stem}_n.${source.filtered ? "pack" : "bin"}` }, true, tally);
    },
  };
  // A group's files can be read again, so a renderer lets go of the pixels once it holds them.
  if (group) for (const { sheet, fill } of sheets) sheet.reload = () => fill();
  return atlas;
}

let webFormats: TextureFormat[] | null = null;
/** Compressed forms this browser's GPU samples. */
export function webTextureFormats(): TextureFormat[] {
  if (webFormats) return webFormats;
  webFormats = [];
  try {
    const canvas = typeof OffscreenCanvas === "undefined" ? document.createElement("canvas") : new OffscreenCanvas(1, 1);
    const gl = canvas.getContext("webgl2") as WebGL2RenderingContext | null;
    if (gl?.getExtension("EXT_texture_compression_bptc")) webFormats.push("bc7");
    if (gl?.getExtension("WEBGL_compressed_texture_etc")) webFormats.push("etc2");
    gl?.getExtension("WEBGL_lose_context")?.loseContext();
  } catch {
    // No WebGL2: the Canvas 2D renderer draws from plain pixels.
  }
  return webFormats;
}

/** Pauses in ms before a failed download is tried again: five tries over about eight seconds. */
const RETRY_PAUSES: readonly number[] = [500, 1000, 2000, 4000];

/** Whether the same request may work a moment later. A missing file stays missing. */
const passing = (status: number): boolean => status === 408 || status === 425 || status === 429 || status >= 500;

/** Read a file over fetch. A lost connection or a busy server is tried again after each pause. */
async function download(url: string, pauses: readonly number[], onBytes?: (received: number) => void): Promise<Uint8Array<ArrayBuffer>> {
  for (let attempt = 0; ; attempt++) {
    let problem: string;
    try {
      const res = await fetch(url);
      if (res.ok) return await body(res, onBytes);
      problem = String(res.status);
      if (!passing(res.status)) attempt = pauses.length;
    } catch (err) {
      problem = String(err);
    }
    if (attempt >= pauses.length) throw new Error(`${url}: ${problem}`);
    onBytes?.(0);
    await new Promise((done) => setTimeout(done, pauses[attempt]));
  }
}

async function body(res: Response, onBytes?: (received: number) => void): Promise<Uint8Array<ArrayBuffer>> {
  if (!onBytes || !res.body) return new Uint8Array(await res.arrayBuffer());
  const parts: Uint8Array[] = [], reader = res.body.getReader();
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    parts.push(value);
    onBytes((size += value.length));
  }
  const out = new Uint8Array(size);
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

/** Files next to `base` over fetch, gunzipped here unless the host already did. */
function webSource(base: string, pauses: readonly number[]): AtlasSource {
  const dir = base.slice(0, base.lastIndexOf("/") + 1);
  return {
    filtered: true,
    formats: webTextureFormats(),
    json: async (file) => JSON.parse(new TextDecoder().decode(await download(dir + file, pauses))),
    bytes: async (file, onBytes) => {
      const bytes = await download(dir + file, pauses, onBytes);
      if (bytes[0] !== 0x1f || bytes[1] !== 0x8b) return bytes;
      const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"));
      return new Uint8Array(await new Response(stream).arrayBuffer());
    },
  };
}

/**
 * Load the atlas a web build shipped at `base` (`base.json` and the files it names; `base.pack`
 * and `base_n.pack` for a single plain sheet). Returns null, so the caller paints at boot, when
 * it is missing, from another build, or the browser cannot decompress it. A download that fails
 * is tried again after each of `pauses`, in ms; so are those of the atlas's loading groups.
 */
export async function loadPrebakedAtlas(base: string, id: string, pauses: readonly number[] = RETRY_PAUSES): Promise<Atlas | null> {
  if (typeof fetch === "undefined" || typeof DecompressionStream === "undefined") return null;
  try {
    const source = webSource(base, pauses), stem = base.slice(base.lastIndexOf("/") + 1);
    const manifest = (await source.json(`${stem}.json`)) as PrebakedManifest;
    if (manifest.id !== id) return null;
    // Phones read ETC2, which takes too long to make while the player waits: they get it ready-made.
    const { formats } = source, wanted = formats.includes("bc7") || !formats.length;
    if (wanted && (manifest.sheets?.some((s) => s.webp) || Object.values(manifest.groupSizes ?? {}).some((s) => s.webp))) {
      const { canReadPictures, readPictures } = await import("./pictures.ts");
      if (await canReadPictures()) source.pictures = readPictures;
    }
    return await readAtlas(manifest, source, { color: `${stem}.pack`, normal: `${stem}_n.pack` });
  } catch (err) {
    console.warn("[blackiron] the build's ready-made art could not be loaded, so it is made from its source pictures. This is slower and takes more memory. If a new version was just released, reloading the page helps.", String(err));
    return null;
  }
}

/** Load the atlas a native build put in its bundle, compressed for `formats` where the build has it. */
export async function loadBundledAtlas(platform: { loadBytes(path: string): Promise<ArrayBuffer | Uint8Array>; loadJson<T>(path: string): Promise<T> }, formats: readonly TextureFormat[] = []): Promise<Atlas> {
  const source: AtlasSource = {
    filtered: false,
    formats,
    json: (file) => platform.loadJson(file),
    bytes: async (file) => {
      const b = await platform.loadBytes(file);
      return b instanceof Uint8Array ? b : new Uint8Array(b);
    },
  };
  return readAtlas(await platform.loadJson<AtlasManifest>("atlas.json"), source, { color: "atlas.bin", normal: "atlas_n.bin" });
}

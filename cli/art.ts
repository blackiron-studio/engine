// Writes a project's art for a build: the main atlas and every loading group, each as a manifest
// plus its sheets, raw or block-compressed.

import { mkdir } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { type Atlas, type AtlasManifest, type SheetFiles, atlasManifest, atlasRuntimeSnapshot, bakeAtlas } from "../src/art/atlas.ts";
import { assetGroupNames } from "../src/art/groups.ts";
import { resolveAssets } from "../src/art/images.ts";
import { filterAtlasRows } from "../src/art/prebaked.ts";
import { type AtlasSheet, mipChain } from "../src/art/sheets.ts";
import { type TextureFormat, encodeTexture } from "../src/art/texture-codec.ts";
import { HeadlessPlatform } from "../src/platform/headless.ts";
import type { Project } from "./project.ts";
import { encodePicture, webpQuality } from "./webp.ts";

export interface ArtFile {
  /** Path inside the output folder. */
  name: string;
  data: Uint8Array;
}

export interface BuiltAtlas {
  /** The group it holds; "" for the main atlas. */
  group: string;
  atlas: Atlas;
  manifest: AtlasManifest;
}

/** Paint the main atlas and every group the project's art module defines. */
export async function bakeProjectArt(project: Project): Promise<BuiltAtlas[]> {
  if (!project.artPath) return [];
  await import(project.artPath);
  const platform = new HeadlessPlatform({ root: project.root });
  const { mipmaps, compress } = project.config.render ?? {};
  if (webpQuality(project.config.render?.webp) !== null && !compress) console.warn('  "webp" does nothing without "compress"; add it to "render" in blackiron.json');
  const main = bakeAtlas({ images: await resolveAssets(platform), mipmaps, compress });
  const out: BuiltAtlas[] = [{ group: "", atlas: main, manifest: atlasManifest(main) }];
  for (const group of assetGroupNames()) {
    const before = atlasRuntimeSnapshot();
    const atlas = bakeAtlas({ group, images: await resolveAssets(platform, group), font: false, builtins: false, mipmaps, compress });
    // Two groups may share a name between them (they can be meant never to be loaded together), but not with the main atlas.
    const taken = atlas.names().find((n) => main.has(n));
    if (taken) throw new Error(`Art group "${group}" defines "${taken}", which the main atlas has too`);
    out.push({ group, atlas, manifest: atlasManifest(atlas, before) });
  }
  return out;
}

/** Keeps what `make` returns in .blackiron, as encoding takes seconds. */
async function kept(project: Project, about: string, pixels: readonly Uint8ClampedArray[], make: () => Uint8Array | Promise<Uint8Array>): Promise<Uint8Array> {
  const hash = new Bun.CryptoHasher("sha256").update(`1:${about}:`);
  for (const p of pixels) hash.update(p);
  const cached = resolve(project.root, ".blackiron", "textures", hash.digest("hex"));
  if (await Bun.file(cached).exists()) return Bun.file(cached).bytes();
  const encoded = await make();
  await mkdir(dirname(cached), { recursive: true });
  await Bun.write(cached, encoded);
  return encoded;
}

/** Compressed pixels of a sheet with its mip levels, one after the other. */
function encodeSheet(project: Project, sheet: AtlasSheet, kind: "color" | "normals", format: TextureFormat): Promise<Uint8Array> {
  const pixels = sheet[kind === "color" ? "data" : "normals"] as Uint8ClampedArray;
  return kept(project, `${format}:${kind}:${sheet.mips}:${sheet.width}x${sheet.height}`, [pixels], () => {
    const levels = sheet.mips ? mipChain(pixels, sheet.width, sheet.height, kind) : [pixels];
    return Buffer.concat(levels.map((level, l) => encodeTexture(format, level, Math.max(1, sheet.width >> l), Math.max(1, sheet.height >> l))));
  });
}

/** The files of one atlas and the manifest naming them. `stem` starts every name. */
export async function atlasFiles(project: Project, built: BuiltAtlas, stem: string, target: "web" | "native"): Promise<{ manifest: AtlasManifest; files: ArtFile[] }> {
  const { atlas, manifest } = built;
  const web = target === "web";
  const files: ArtFile[] = [];
  const quality = web ? webpQuality(project.config.render?.webp) : null;
  const add = (name: string, data: Uint8Array, packed = false): string => {
    files.push({ name, data: web && !packed ? Bun.gzipSync(data as Uint8Array<ArrayBuffer>, { level: 9 }) : data });
    return name;
  };
  const sheets = atlas.sheets.filter((s): s is AtlasSheet => !!s);
  const list: AtlasManifest["sheets"] = [];
  for (const sheet of sheets) {
    const base = sheet.index ? `${stem}.${sheet.index}` : stem;
    const write = async (kind: "color" | "normals"): Promise<SheetFiles> => {
      const pixels = sheet[kind === "color" ? "data" : "normals"] as Uint8ClampedArray, name = kind === "color" ? base : `${base}_n`;
      const out: SheetFiles = {};
      if (sheet.compressible) for (const format of ["bc7", "etc2"] as const) out[format] = add(`${name}.${format}`, await encodeSheet(project, sheet, kind, format));
      // The web can fetch exact pixels where the GPU reads neither form; a native bundle would
      // carry them for nothing, and decompresses instead.
      if ((web && quality === null) || !sheet.compressible) out.raw = add(`${name}.${web ? "pack" : "bin"}`, web ? filterAtlasRows(pixels, sheet.width) : new Uint8Array(pixels.buffer, pixels.byteOffset, pixels.byteLength));
      return out;
    };
    let webp: NonNullable<AtlasManifest["sheets"]>[number]["webp"];
    if (quality !== null && sheet.compressible) {
      const picture = async (part: "color" | "mask" | "normal", name: string) =>
        add(name, await kept(project, `webp:${part}:${part === "mask" ? "" : quality}:${sheet.width}x${sheet.height}:${sheet.hasNormals}`, [sheet.data as Uint8ClampedArray, ...(sheet.normals ? [sheet.normals] : [])], () => encodePicture(sheet, part, quality)), true);
      webp = { color: await picture("color", `${base}.webp`), mask: await picture("mask", `${base}_a.webp`), ...(sheet.hasNormals ? { normal: await picture("normal", `${base}_n.webp`) } : {}) };
    }
    list.push({ width: sheet.width, height: sheet.height, ...(sheet.mips ? { mips: true } : {}), color: await write("color"), ...(sheet.hasNormals ? { normal: await write("normals") } : {}), ...(webp ? { webp } : {}) });
  }
  // One plain sheet needs no list: its files have the names every version knows.
  const plain = sheets.length === 1 && !sheets[0].mips && !sheets[0].compressible;
  return { manifest: plain ? manifest : { ...manifest, sheets: list }, files };
}

/** Bytes a browser downloads for an atlas, by the form its GPU prefers. */
export function downloadSizes(manifest: AtlasManifest, files: readonly ArtFile[]): NonNullable<AtlasManifest["groupSizes"]>[string] {
  const size = new Map(files.map((f) => [f.name, f.data.length]));
  const total = (form: "raw" | "webp" | TextureFormat): number => {
    if (!manifest.sheets) return files.reduce((n, f) => n + f.data.length, 0);
    let n = 0;
    for (const { color, normal, webp } of manifest.sheets) {
      if (form === "webp" && webp) {
        n += (size.get(webp.color) ?? 0) + (size.get(webp.mask) ?? 0) + (size.get(webp.normal ?? "") ?? 0);
        continue;
      }
      const from = form !== "webp" && color[form] ? form : "raw";
      n += (size.get(color[from] ?? "") ?? 0) + (size.get(normal?.[from] ?? "") ?? 0);
    }
    return n;
  };
  return { raw: total("raw"), bc7: total("bc7"), etc2: total("etc2"), ...(manifest.sheets?.some((s) => s.webp) ? { webp: total("webp") } : {}) };
}

/** What a build prints about one atlas. */
export function describeAtlas(built: BuiltAtlas): string {
  const { atlas, group } = built;
  const count = atlas.names().filter((n) => !n.startsWith("__")).length;
  const sizes = atlas.sheets.map((s) => `${s?.width}x${s?.height}`).join(", ");
  return `${count} sprites${group ? ` of group "${group}"` : ""} into ${sizes}`;
}

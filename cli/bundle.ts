import type { Project } from "./project.ts";

export interface BundleResult {
  js: string;
  map: string | null;
  chunks: { path: string; bytes: Uint8Array<ArrayBuffer> }[];
  ms: number;
}

export interface BundleOptions {
  split?: boolean;
  minify?: boolean;
  sourcemap?: "inline" | "linked" | "none";
  /** Entry file; defaults to the project's entry. */
  entry?: string;
  format?: "esm" | "iife";
}

/** Bundle for the browser or a native host, in memory. */
export async function bundle(p: Project, opts: BundleOptions = {}): Promise<BundleResult> {
  const t0 = performance.now();
  const result = await Bun.build({
    entrypoints: [opts.entry ?? p.entryPath],
    target: "browser",
    format: opts.format ?? "esm",
    minify: opts.minify ?? false,
    sourcemap: opts.sourcemap ?? "none",
    splitting: opts.split ?? false,
    naming: { entry: "game.[ext]", chunk: "[name]-[hash].[ext]" },
  });
  if (!result.success) {
    const msgs = result.logs.map((l) => String(l)).join("\n");
    throw new Error(`Build failed:\n${msgs}`);
  }
  let js = "";
  let map: string | null = null;
  const chunks: BundleResult["chunks"] = [];
  for (const out of result.outputs) {
    if (out.kind === "entry-point") js = await out.text();
    else if (out.kind === "sourcemap" && out.path.endsWith("/game.js.map")) map = await out.text();
    else if (opts.split) {
      const path = out.path.replace(/^\.\//, "");
      if (!/^[\w.-]+\.js(\.map)?$/.test(path)) throw Error("Unexpected chunk path " + path);
      chunks.push({ path, bytes: new Uint8Array(await out.arrayBuffer()) });
    }
  }
  return { js, map, chunks, ms: performance.now() - t0 };
}

export function gzipSize(text: string): number {
  return Bun.gzipSync(Buffer.from(text)).byteLength;
}

export function kb(bytes: number): string {
  return `${(bytes / 1024).toFixed(1)} KB`;
}

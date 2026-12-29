// Reads art a build shipped as WebP pictures (`cli/webp.ts` writes them), in a worker so the game
// stays smooth: decode, put colour and alpha back together, make the smaller copies, and compress
// it all into the blocks the GPU samples. Loaded only by games that ship pictures.

import { type Converter, textureConverter } from "./converter.ts";
import { halveImage, halveNormals } from "./sheets.ts";

export interface PictureJob {
  width: number;
  height: number;
  /** Sizes to make, the full one included. */
  levels: number;
  /** Compress to BC7; otherwise the result is the full size alone, in plain RGBA. */
  blocks: boolean;
  color: Uint8Array;
  mask: Uint8Array;
  normal: Uint8Array | null;
}
export interface PictureResult {
  color: Uint8Array[];
  normals: Uint8Array[] | null;
}

type Reply = { id: number; error?: string } & Partial<PictureResult>;
interface WorkerScope {
  onmessage: ((e: { data: PictureJob & { id: number } }) => void) | null;
  postMessage(message: Reply, transfer: ArrayBuffer[]): void;
}

/** The worker's whole program. It runs from its source text, so it uses no name from outside. */
function pictureWorker(make: typeof textureConverter, halveColor: typeof halveImage, halveNormal: typeof halveNormals): void {
  const scope = globalThis as unknown as WorkerScope;
  const convert: Converter = make(halveColor, halveNormal);
  /** Pixels of an opaque picture, read in strips: a canvas of the whole would double the memory. */
  const read = async (file: Uint8Array, width: number, height: number) => {
    const bitmap = await createImageBitmap(new Blob([file as Uint8Array<ArrayBuffer>], { type: "image/webp" }), { premultiplyAlpha: "none", colorSpaceConversion: "none" });
    if (bitmap.width !== width || bitmap.height !== height) throw new Error(`expected a ${width}x${height} picture, got ${bitmap.width}x${bitmap.height}`);
    const strip = Math.min(512, height), out = new Uint8ClampedArray(width * height * 4);
    const ctx = new OffscreenCanvas(width, strip).getContext("2d", { alpha: false, willReadFrequently: true }) as OffscreenCanvasRenderingContext2D;
    for (let y = 0; y < height; y += strip) {
      ctx.drawImage(bitmap, 0, -y);
      out.set(ctx.getImageData(0, 0, width, Math.min(strip, height - y)).data, y * width * 4);
    }
    bitmap.close();
    return out;
  };
  const run = async (job: PictureJob): Promise<PictureResult> => {
    const { width, height, levels, blocks } = job;
    const mask = await read(job.mask, width, height);
    const finish = (rgba: Uint8ClampedArray<ArrayBuffer>, normals: boolean): Uint8Array[] =>
      blocks ? convert.chain(rgba, width, height, levels, normals) : [new Uint8Array(rgba.buffer)];
    const color = await read(job.color, width, height);
    convert.joinColor(color, mask);
    const out: PictureResult = { color: finish(color, false), normals: null };
    if (job.normal) out.normals = finish(convert.joinNormals(await read(job.normal, width, height * 2), mask, width, height), true);
    return out;
  };
  scope.onmessage = (e) => {
    const { id } = e.data;
    run(e.data).then(
      (r) => scope.postMessage({ id, ...r }, [...r.color, ...(r.normals ?? [])].map((l) => l.buffer as ArrayBuffer)),
      (err) => scope.postMessage({ id, error: String(err) }, []),
    );
  };
}

let worker: Worker | null = null;
let script = "";
let nextId = 0;
let idle: ReturnType<typeof setTimeout> | undefined;
const waiting = new Map<number, { done(r: PictureResult): void; fail(e: Error): void }>();

function stop(problem?: string): void {
  worker?.terminate();
  if (script) URL.revokeObjectURL(script);
  script = "";
  worker = null;
  for (const w of waiting.values()) w.fail(new Error(problem ?? "stopped"));
  waiting.clear();
}

function start(): Worker {
  script = URL.createObjectURL(new Blob([`(${pictureWorker})(${textureConverter},${halveImage},${halveNormals})`], { type: "text/javascript" }));
  const w = new Worker(script);
  w.onerror = (e) => stop(`the art worker failed: ${e.message ?? "could not start"}`);
  w.onmessage = (e: MessageEvent<Reply>) => {
    const { id, error, color, normals } = e.data, job = waiting.get(id);
    waiting.delete(id);
    // Its heap is worth giving back once a level is loaded.
    if (!waiting.size) idle = setTimeout(stop, 5000);
    if (error) job?.fail(new Error(error));
    else job?.done({ color: color as Uint8Array[], normals: normals ?? null });
  };
  return w;
}

/** Turn a sheet's pictures into what the renderer uploads. Takes the files' memory with it. */
export function readPictures(job: PictureJob): Promise<PictureResult> {
  return new Promise((done, fail) => {
    clearTimeout(idle);
    const w = (worker ??= start()), id = nextId++;
    waiting.set(id, { done, fail });
    const files = [job.color, job.mask, ...(job.normal ? [job.normal] : [])];
    w.postMessage({ id, ...job }, [...new Set(files.map((f) => f.buffer as ArrayBuffer))]);
  });
}

/** Four by two texels, lossless: r = 60x + 10, g = 200y + 7x, b = 255 - 50x. */
const SAMPLE = "UklGRjwAAABXRUJQVlA4TC8AAAAvA0AAAD8gJCA0l/xPJooFU7w7pgQCSf5wKz3/QR+e4BmeAIEAGWtxYMqBiP6HEwA=";
let checked: Promise<boolean> | null = null;

/**
 * Whether this browser gives pictures back as they are. Some cannot in a worker, and privacy modes
 * change what a canvas returns; those take the art ready-made instead.
 */
export function canReadPictures(): Promise<boolean> {
  return (checked ??= (async () => {
    if (typeof Worker === "undefined" || typeof OffscreenCanvas === "undefined" || typeof createImageBitmap === "undefined") return false;
    const file = () => Uint8Array.from(atob(SAMPLE), (c) => c.charCodeAt(0));
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const slow = new Promise<never>((_, fail) => (timer = setTimeout(() => fail(new Error("no answer")), 4000)));
      const { color } = await Promise.race([readPictures({ width: 4, height: 2, levels: 1, blocks: false, color: file(), mask: file(), normal: null }), slow]);
      const near = (at: number, v: number) => Math.abs(color[0][at] - v) <= 2;
      for (let i = 0; i < 8; i++) {
        const x = i & 3, g = 200 * (i >> 2) + 7 * x;
        if (!near(i * 4, 60 * x + 10) || !near(i * 4 + 1, g) || !near(i * 4 + 2, 255 - 50 * x) || !near(i * 4 + 3, g)) return false;
      }
      return true;
    } catch (err) {
      stop(String(err));
      return false;
    } finally {
      clearTimeout(timer);
    }
  })());
}

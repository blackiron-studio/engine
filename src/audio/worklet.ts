import { fetchResource } from "../platform/resources.ts";
// The web audio backend: the kernel's synthesiser running inside an AudioWorklet, fed the
// same Wasm module the renderer uses. Commands travel over the worklet port.

import { KERNEL_WASM_BASE64 } from "../kernel/kernel.wasm.ts";
import { decodeBase64 } from "../kernel/wasm.ts";
import type { AudioBackend } from "./backend.ts";
import { createMixerCore, type MixMessage } from "./mixer-dsp.ts";

type AudioCtor = typeof AudioContext;

export function audioContextCtor(): AudioCtor | null {
  const g = globalThis as unknown as { AudioContext?: AudioCtor; webkitAudioContext?: AudioCtor };
  return g.AudioContext ?? g.webkitAudioContext ?? null;
}

/** Source of the worklet processor. It runs in the AudioWorkletGlobalScope, so no imports. */
const PROCESSOR = `
const createMixerCore = ${createMixerCore.toString()};
class BlackironAudioProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.a = 0;
    this.pending = [];
    this.mixer = createMixerCore(sampleRate);
    this.uploaded = new Set();
    this.left = new Float32Array(128);
    this.right = new Float32Array(128);
    this.port.onmessage = (e) => { this.onMessage(e.data); };
  }
  async onMessage(d) {
    if (d && d.wasm) {
      const { instance } = await WebAssembly.instantiate(d.wasm, {});
      this.x = instance.exports;
      this.a = this.x.blackiron_audio_new(sampleRate, 64);
      for (const c of this.pending) this.command(c);
      this.pending = [];
      this.port.postMessage("ready");
    } else if (d && d.mix) {
      this.mixer.handle(d.mix);
    } else if (d && d.sample !== undefined) {
      this.mixer.sample(d.sample, d.pcm);
      // The kernel plays samples only as music, so most never need a copy there.
      this.uploaded.delete(d.sample);
      if (d.music) this.upload(d.sample);
    } else if (d && d.stream !== undefined) {
      // An encoded file for the kernel's streaming decoder; the reply carries its rate, or 0.
      let rate = 0;
      if (this.a && this.x.blackiron_audio_stream_begin) {
        const bytes = new Uint8Array(d.bytes);
        if (this.x.blackiron_audio_stream_begin(this.a, d.stream, bytes.length)) {
          const cap = this.x.blackiron_audio_scratch_words(this.a) * 4;
          for (let off = 0; off < bytes.length; off += cap) {
            const n = Math.min(cap, bytes.length - off);
            new Uint8Array(this.x.memory.buffer, this.x.blackiron_audio_scratch(this.a), cap).set(bytes.subarray(off, off + n));
            this.x.blackiron_audio_stream_write(this.a, d.stream, n);
          }
          rate = this.x.blackiron_audio_stream_open(this.a, d.stream);
        }
      }
      this.port.postMessage({ stream: d.stream, rate });
    } else if (d && d.close !== undefined) {
      if (this.a && this.x.blackiron_audio_stream_close) this.x.blackiron_audio_stream_close(this.a, d.close);
    } else if (d instanceof Float32Array) {
      if (this.a) this.command(d); else this.pending.push(d);
    }
  }
  upload(id) {
    const pcm = this.mixer.pcm(id);
    if (!this.a || !pcm || this.uploaded.has(id)) return;
    if (!this.x.blackiron_audio_sample_begin(this.a, id, pcm.length)) return;
    this.uploaded.add(id);
    const cap = this.x.blackiron_audio_scratch_words(this.a);
    for (let off = 0; off < pcm.length; off += cap) {
      const n = Math.min(cap, pcm.length - off);
      this.scratch().set(pcm.subarray(off, off + n));
      this.x.blackiron_audio_sample_write(this.a, id, off, n);
    }
  }
  scratch() { return new Float32Array(this.x.memory.buffer, this.x.blackiron_audio_scratch(this.a), this.x.blackiron_audio_scratch_words(this.a)); }
  command(words) { if (words[0] === 2) this.upload(words[3]); this.scratch().set(words); this.x.blackiron_audio_command(this.a, words.length); }
  process(inputs, outputs) {
    const out = outputs[0];
    if (!this.a || !out || out.length === 0) return true;
    const n = out[0].length;
    this.x.blackiron_audio_render(this.a, currentFrame, n);
    const buf = new Float32Array(this.x.memory.buffer, this.x.blackiron_audio_out(this.a), n * 2);
    if (this.left.length !== n) { this.left = new Float32Array(n); this.right = new Float32Array(n); }
    const l = this.left, r = this.right;
    for (let i = 0; i < n; i++) { l[i] = buf[i * 2]; r[i] = buf[i * 2 + 1]; }
    this.mixer.render(currentFrame, l, r, n);
    if (out.length >= 2) {
      out[0].set(l);
      out[1].set(r);
      for (let c = 2; c < out.length; c++) out[c].set(l);
    } else {
      const m = out[0];
      for (let i = 0; i < n; i++) m[i] = (l[i] + r[i]) * 0.5;
    }
    return true;
  }
}
registerProcessor("blackiron-audio", BlackironAudioProcessor);
`;

/** Where the codec build of the kernel is served; next to the game, like physics.wasm. */
export const AUDIO_WASM_URL = "audio.wasm";

export class WorkletBackend implements AudioBackend {
  readonly kind = "worklet" as const;
  ctx: AudioContext | null = null;
  private node: AudioWorkletNode | null = null;
  private ready = false;
  private failed = false;
  /** Suspended by `suspend`, so `resume` may start it again. */
  private held = false;
  private setup: Promise<void> | null = null;
  private readonly queue: (Float32Array | { mix: MixMessage })[] = [];
  private readonly seconds = new Map<number, number>();
  private readonly streamWaits = new Map<number, (rate: number) => void>();
  /** Whether the processor runs the codec build, so streams can open. */
  codecs = false;

  get unlocked(): boolean {
    return this.ctx !== null && this.ctx.state === "running";
  }

  unlock(): void {
    const Ctor = audioContextCtor();
    if (!Ctor) return;
    if (!this.ctx) this.ctx = new Ctor();
    // Not only "suspended": iOS leaves a context "interrupted" after a call or another app's sound.
    if (this.ctx.state !== "running") this.start(this.ctx);
    this.held = false;
    this.setup ??= this.install().catch((err) => this.fail(err as Error));
  }

  private start(ctx: AudioContext): void {
    if (ctx.state !== "closed") void ctx.resume().catch(() => {});
  }

  /** Nothing will ever play these, so stop keeping them. */
  private fail(err: Error): void {
    console.warn("[blackiron] audio worklet failed:", err.message);
    this.failed = true;
    this.queue.length = 0;
  }

  suspend(): void {
    if (this.ctx?.state !== "running") return;
    this.held = true;
    void this.ctx.suspend().catch(() => {});
  }

  resume(): void {
    if (this.held && this.ctx) this.start(this.ctx);
    this.held = false;
  }

  private async install(): Promise<void> {
    const ctx = this.ctx as AudioContext;
    if (!ctx.audioWorklet) throw new Error("AudioWorklet is not available");
    const url = URL.createObjectURL(new Blob([PROCESSOR], { type: "application/javascript" }));
    try {
      await ctx.audioWorklet.addModule(url);
    } finally {
      URL.revokeObjectURL(url);
    }
    const node = new AudioWorkletNode(ctx, "blackiron-audio", { numberOfInputs: 0, numberOfOutputs: 1, outputChannelCount: [2] });
    node.port.onmessage = (e) => {
      const d = e.data;
      if (d === "ready") {
        this.ready = true;
        for (const c of this.queue) node.port.postMessage(c);
        this.queue.length = 0;
      } else if (d && typeof d === "object" && d.stream !== undefined) {
        const wait = this.streamWaits.get(d.stream);
        this.streamWaits.delete(d.stream);
        wait?.(d.rate);
      }
    };
    node.connect(ctx.destination);
    // The codec build when it is served, else the plain kernel (streams then fall back to samples).
    let bytes: Uint8Array | null = null;
    try {
      const res = await fetchResource(AUDIO_WASM_URL);
      if (res.ok && (res.headers.get("Content-Type") ?? "").includes("wasm")) {
        bytes = new Uint8Array(await res.arrayBuffer());
        this.codecs = true;
      }
    } catch {
      /* not served */
    }
    if (!bytes) bytes = decodeBase64(KERNEL_WASM_BASE64);
    node.port.postMessage({ wasm: bytes.buffer }, [bytes.buffer as ArrayBuffer]);
    this.node = node;
  }

  /** Wait for the processor to report ready. */
  private async whenReady(): Promise<AudioWorkletNode | null> {
    await this.setup;
    if (this.ready) return this.node;
    const node = this.node;
    if (!node) return null;
    await new Promise<void>((resolve) => {
      const prev = node.port.onmessage;
      node.port.onmessage = (e) => {
        prev?.call(node.port, e);
        if (e.data === "ready") resolve();
      };
    });
    return node;
  }

  async loadStream(id: number, bytes: ArrayBuffer): Promise<boolean> {
    const Ctor = audioContextCtor();
    if (!Ctor) return false;
    if (!this.ctx) this.ctx = new Ctor();
    this.setup ??= this.install().catch((err) => this.fail(err as Error));
    const node = await this.whenReady();
    if (!node || !this.codecs) return false;
    const rate = await new Promise<number>((resolve) => {
      this.streamWaits.set(id, resolve);
      const copy = bytes.slice(0);
      node.port.postMessage({ stream: id, bytes: copy }, [copy]);
    });
    return rate > 0;
  }

  closeStream(id: number): void {
    this.node?.port.postMessage({ close: id });
  }

  time(): number {
    return this.ctx?.currentTime ?? 0;
  }

  command(words: ArrayLike<number>): void {
    if (this.failed) return;
    const c = Float32Array.from(words);
    if (this.node && this.ready) this.node.port.postMessage(c);
    else this.queue.push(c);
  }

  mix(mix: MixMessage): void {
    if (this.failed) return;
    if (this.node && this.ready) this.node.port.postMessage({ mix });
    else this.queue.push({ mix });
  }

  sampleSeconds(id: number): number | undefined {
    return this.seconds.get(id);
  }

  async loadSample(id: number, bytes: ArrayBuffer, music = false): Promise<boolean> {
    const Ctor = audioContextCtor();
    if (!Ctor) return false;
    if (!this.ctx) this.ctx = new Ctor();
    this.setup ??= this.install().catch((err) => this.fail(err as Error));
    try {
      const buffer = await this.ctx.decodeAudioData(bytes.slice(0));
      const pcm = new Float32Array(buffer.length);
      for (let ch = 0; ch < buffer.numberOfChannels; ch++) {
        const d = buffer.getChannelData(ch);
        for (let i = 0; i < d.length; i++) pcm[i] += d[i] / buffer.numberOfChannels;
      }
      this.seconds.set(id, buffer.length / buffer.sampleRate);
      await this.setup;
      const post = () => this.node?.port.postMessage({ sample: id, pcm, music }, [pcm.buffer]);
      if (this.ready) post();
      else {
        // Deliver after the processor reports ready, keeping command order.
        const node = this.node;
        if (!node) return false;
        const prev = node.port.onmessage;
        node.port.onmessage = (e) => {
          prev?.call(node.port, e);
          if (e.data === "ready") post();
        };
      }
      return true;
    } catch (err) {
      console.warn(`[blackiron] could not decode sample ${id}:`, (err as Error).message);
      return false;
    }
  }

  destroy(): void {
    this.node?.disconnect();
    this.node = null;
    void this.ctx?.close();
    this.ctx = null;
    this.ready = false;
    this.setup = null;
  }
}

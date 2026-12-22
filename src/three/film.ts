import type { CinematicFrame3D } from "./cinematic.ts";
import { LightClusters } from "./clusters.ts";
import { mat4Identity, mat4Invert, Vec3 } from "./math.ts";
import type { PointLight3D, RenderFrame3D } from "./scene.ts";
import { RESOLVE_VERT, RESOLVE_FRAG, LENS_FRAG, FXAA_FRAG } from "./resolve.ts";

/** Vertex source, fragment source and uniform names. */
export type ShaderSource = readonly [vertex: string, fragment: string, uniforms: readonly string[]];
export const filmShaders = {
  resolve: [
    RESOLVE_VERT,
    RESOLVE_FRAG,
    "hdr depthMap surface history samePhase paired jitter shadowMap invVP vp prevVP lightVP sunRect sun eye haze pixel ao rays temporal reflections bounce exposure grade ortho forward curve".split(
      " ",
    ),
  ],
  fxaa: [RESOLVE_VERT, FXAA_FRAG, ["history", "pixel"]],
  lens: [RESOLVE_VERT, LENS_FRAG, ["history", "depthMap", "lens", "camera", "pixel"]],
} as const satisfies Record<string, ShaderSource>;

interface Shader {
  program: WebGLProgram;
  uniforms: Record<string, WebGLUniformLocation | null>;
}
// Opposite samples are centred on the pixel. Keep motion jitter small enough
// that neighbourhood rejection does not expose a full-pixel jump.
const motionPattern = [
  [-0.18, 0.06],
  [0.06, 0.18],
  [0.18, -0.06],
  [-0.06, -0.18],
];
const fixedPattern = [
  [-0.24, 0.18],
  [0.24, -0.18],
];
const wholeMap = [0, 0, 1, 1];
export class Film3D {
  private width = 0;
  private height = 0;
  private outputWidth = 0;
  private outputHeight = 0;
  private target: WebGLFramebuffer;
  private colors: WebGLTexture[] = [];
  private clusters = new LightClusters();
  private grid: WebGLTexture;
  private previous = mat4Identity();
  private inverse = mat4Identity();
  private camera?: RenderFrame3D["camera"];
  private step = 0;
  private fixedFrames = 0;
  private lastTaa = 0;
  private fxaa?: Shader;
  private offset = [0, 0];
  private resolve: Shader;
  private lens?: Shader;
  private lastCurve = 1;
  readonly projection = mat4Identity();
  get size() {
    return [this.width, this.height];
  }
  get bytes() {
    return (
      this.width * this.height * 16 +
      this.outputWidth * this.outputHeight * 4 * Math.max(0, this.colors.length - 3) +
      this.clusters.data.byteLength
    );
  }
  get lights() {
    return this.clusters.count;
  }
  get overflow() {
    return this.clusters.overflow;
  }

  constructor(
    private gl: WebGL2RenderingContext,
    /** Compiles or reuses a program. The caller owns it. */
    private compile: (...source: ShaderSource) => Shader,
  ) {
    this.resolve = compile(...filmShaders.resolve);
    this.target = gl.createFramebuffer()!;
    this.grid = this.texture(gl.RGBA32F, 96, 76, true);
  }
  private texture(format: number, w: number, h: number, nearest = false) {
    const g = this.gl,
      t = g.createTexture()!;
    g.activeTexture(g.TEXTURE0);
    g.bindTexture(g.TEXTURE_2D, t);
    g.texStorage2D(g.TEXTURE_2D, 1, format, w, h);
    const filter = nearest ? g.NEAREST : g.LINEAR;
    g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MIN_FILTER, filter);
    g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MAG_FILTER, filter);
    g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_S, g.CLAMP_TO_EDGE);
    g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_T, g.CLAMP_TO_EDGE);
    return t;
  }
  private bind(t: WebGLTexture, slot: number) {
    const g = this.gl;
    g.activeTexture(g.TEXTURE0 + slot);
    g.bindSampler(slot, null);
    g.bindTexture(g.TEXTURE_2D, t);
  }
  begin(
    w: number,
    h: number,
    frame: RenderFrame3D,
    outputWidth: number,
    outputHeight: number,
    settings: CinematicFrame3D,
    slots?: ReadonlyMap<PointLight3D, number>,
  ) {
    const g = this.gl;
    g.bindFramebuffer(g.FRAMEBUFFER, this.target);
    if (
      w !== this.width ||
      h !== this.height ||
      outputWidth !== this.outputWidth ||
      outputHeight !== this.outputHeight
    ) {
      this.outputWidth = outputWidth;
      this.outputHeight = outputHeight;
      this.width = w;
      this.height = h;
      for (const t of this.colors) g.deleteTexture(t);
      this.colors = [
        this.texture(g.RGBA16F, w, h),
        this.texture(g.DEPTH_COMPONENT24, w, h, true),
        this.texture(g.RGBA8, w, h, true),
        this.texture(g.RGBA8, outputWidth, outputHeight),
      ];
      [g.COLOR_ATTACHMENT0, g.DEPTH_ATTACHMENT, g.COLOR_ATTACHMENT1].forEach((a, i) =>
        g.framebufferTexture2D(g.FRAMEBUFFER, a, g.TEXTURE_2D, this.colors[i], 0),
      );
      g.drawBuffers([g.COLOR_ATTACHMENT0, g.COLOR_ATTACHMENT1]);
      if (g.checkFramebufferStatus(g.FRAMEBUFFER) !== g.FRAMEBUFFER_COMPLETE) return false;
      this.camera = undefined;
    }
    const camera = frame.camera;
    if (camera !== this.camera || this.lastCurve !== settings.curve || this.lastTaa !== settings.taa) this.step = 0;
    this.lastCurve = settings.curve;
    this.lastTaa = settings.taa;
    this.camera = camera;
    this.projection.set(camera.viewProjection);
    let fixed = settings.taa > 0;
    if (this.step) for (let i = 0; i < 16 && fixed; i++) fixed = this.projection[i] === this.previous[i];
    this.fixedFrames = fixed ? (this.step ? this.fixedFrames + 1 : 1) : 0;
    if (fixed && this.colors.length === 4) {
      this.colors.push(
        this.texture(g.RGBA8, outputWidth, outputHeight),
        this.texture(g.RGBA8, outputWidth, outputHeight),
      );
    } else if (!settings.taa && this.colors.length > 4) {
      for (const t of this.colors.splice(4)) g.deleteTexture(t);
    }
    const j = fixed ? fixedPattern[(this.fixedFrames - 1) % 2] : motionPattern[this.step % 4];
    // A lower temporal weight narrows the sample footprint. Equal weights
    // within a stationary pair keep the result independent of phase order.
    const radius = Math.min(1, settings.taa / 0.74);
    this.offset[0] = (radius * j[0]) / w;
    this.offset[1] = (radius * j[1]) / h;
    if (settings.taa > 0)
      for (let k = 0; k < 16; k += 4) {
        this.projection[k] += 2 * this.offset[0] * this.projection[k + 3];
        this.projection[k + 1] += 2 * this.offset[1] * this.projection[k + 3];
      }
    mat4Invert(this.inverse, this.projection);
    this.clusters.build(frame, w, h, slots);
    this.bind(this.grid, 7);
    g.texSubImage2D(g.TEXTURE_2D, 0, 0, 0, 96, 76, g.RGBA, g.FLOAT, this.clusters.data);
    return true;
  }
  lighting(u: Shader["uniforms"], frame: RenderFrame3D) {
    const g = this.gl,
      m = frame.camera.viewMatrix;
    g.uniform1i(u.uClusters, 7);
    g.uniform4fv(u.uBounds, this.clusters.bounds);
    g.uniform4f(u.uViewZ, -m[2], -m[6], -m[10], -m[14]);
    g.uniform1i(u.uPointCount, this.clusters.count);
    g.uniform1i(u.uProbe, 8);
    const e = frame.environment;
    g.uniform1f(u.uProbeGain, e.reflectionMap && !e.reflectionMap.disposed ? (e.indirectIntensity ?? 1) : 0);
  }
  finish(
    fbo: WebGLFramebuffer,
    frame: RenderFrame3D,
    eye: Vec3,
    sun: Vec3,
    light: Float32Array,
    settings: CinematicFrame3D,
    sunRect: ArrayLike<number> = wholeMap,
  ) {
    const g = this.gl,
      u = this.resolve.uniforms,
      e = frame.environment,
      m = frame.camera.viewMatrix;
    g.viewport(0, 0, this.outputWidth, this.outputHeight);
    g.bindFramebuffer(g.FRAMEBUFFER, fbo);
    // Leave attachment 1 to the 2D normal buffer. When fixed, the spare
    // history target receives the unblended sample for this jitter phase.
    const fixed = this.fixedFrames > 0;
    if (fixed) {
      g.framebufferTexture2D(g.FRAMEBUFFER, g.COLOR_ATTACHMENT2, g.TEXTURE_2D, this.colors[3], 0);
      g.drawBuffers([g.COLOR_ATTACHMENT0, g.NONE, g.COLOR_ATTACHMENT2]);
    } else g.drawBuffers([g.COLOR_ATTACHMENT0]);
    g.disable(g.BLEND);
    g.disable(g.DEPTH_TEST);
    g.disable(g.CULL_FACE);
    g.bindVertexArray(null);
    g.useProgram(this.resolve.program);
    for (const [i, name] of ["hdr", "depthMap", "surface", "history"].entries()) {
      this.bind(this.colors[fixed && i === 3 ? 4 : i], i);
      g.uniform1i(u[name], i);
    }
    this.bind(this.colors[fixed ? 5 : 3], 4);
    g.uniform1i(u.samePhase, 4);
    g.uniform1f(u.paired, Math.min(3, this.fixedFrames));
    g.uniform2f(u.jitter, this.offset[0], this.offset[1]);
    g.uniform1i(u.shadowMap, 6);
    g.uniformMatrix4fv(u.invVP, false, this.inverse);
    g.uniformMatrix4fv(u.vp, false, this.projection);
    g.uniformMatrix4fv(u.prevVP, false, this.previous);
    g.uniformMatrix4fv(u.lightVP, false, light);
    g.uniform4f(u.sunRect, sunRect[0], sunRect[1], sunRect[2], sunRect[3]);
    g.uniform3f(u.eye, eye.x, eye.y, eye.z);
    g.uniform3f(u.sun, sun.x, sun.y, sun.z);
    g.uniform3f(u.forward, -m[2], -m[6], -m[10]);
    g.uniform3f(u.haze, ((e.sunColor >> 16) & 255) / 255, ((e.sunColor >> 8) & 255) / 255, (e.sunColor & 255) / 255);
    g.uniform2f(u.pixel, 1 / this.width, 1 / this.height);
    g.uniform1f(u.ortho, frame.camera.projection === "orthographic" ? 1 : 0);
    g.uniform1f(u.ao, e.contactShadows ? 0 : (e.contactOcclusion ?? 0.86));
    g.uniform1f(u.rays, e.shadows && e.quality === "cinematic" ? (e.lightShafts ?? 0.12) : 0);
    g.uniform1f(u.temporal, this.step ? settings.taa : 0);
    g.uniform1f(u.curve, settings.curve);
    g.uniform1f(u.exposure, Math.max(0.01, e.exposure));
    g.uniform1f(u.grade, e.colorGrade ?? 0.7);
    g.uniform1f(u.reflections, Math.max(0, Math.min(1, e.screenReflections ?? (e.quality === "cinematic" ? 1 : 0))));
    g.uniform1f(u.bounce, Math.max(0, Math.min(3, e.screenBounce ?? 0)));
    g.drawArrays(g.TRIANGLES, 0, 3);
    if (fixed) {
      g.drawBuffers([g.COLOR_ATTACHMENT0]);
      g.framebufferTexture2D(g.FRAMEBUFFER, g.COLOR_ATTACHMENT2, g.TEXTURE_2D, null, 0);
      // Rotate raw samples. The oldest target can now hold the sharp result
      // for the lens and for a possible moving-camera frame.
      const current = this.colors[3];
      this.colors[3] = this.colors[5];
      this.colors[5] = this.colors[4];
      this.colors[4] = current;
    }
    this.bind(this.colors[3], 3);
    // Store display colour + nonlinear rejection depth, then restore opaque alpha for the 2D compositor.
    g.readBuffer(g.COLOR_ATTACHMENT0);
    g.copyTexSubImage2D(g.TEXTURE_2D, 0, 0, 0, 0, 0, this.outputWidth, this.outputHeight);
    const lens = settings.lens;
    if (settings.fxaa) {
      this.fxaa ??= this.compile(...filmShaders.fxaa);
      const v = this.fxaa.uniforms;
      g.useProgram(this.fxaa.program);
      g.uniform1i(v.history, 3);
      g.uniform2f(v.pixel, 1 / this.outputWidth, 1 / this.outputHeight);
      g.drawArrays(g.TRIANGLES, 0, 3);
      if (lens) g.copyTexSubImage2D(g.TEXTURE_2D, 0, 0, 0, 0, 0, this.outputWidth, this.outputHeight);
    }
    if (lens) {
      this.lens ??= this.compile(...filmShaders.lens);
      const v = this.lens.uniforms;
      g.useProgram(this.lens.program);
      g.uniform1i(v.history, 3);
      g.uniform1i(v.depthMap, 1);
      g.uniform2f(v.pixel, 1 / this.outputWidth, 1 / this.outputHeight);
      g.uniform3f(v.camera, frame.camera.near, frame.camera.far, frame.camera.projection === "orthographic" ? 1 : 0);
      g.uniform4f(v.lens, lens.distance, lens.range, lens.aperture * this.outputHeight, lens.limit);
      g.drawArrays(g.TRIANGLES, 0, 3);
    } else {
      g.colorMask(false, false, false, true);
      g.clearColor(0, 0, 0, 1);
      g.clear(g.COLOR_BUFFER_BIT);
      g.colorMask(true, true, true, true);
    }
    this.previous.set(frame.camera.viewProjection);
    this.step++;
  }
  /** Forget the accumulated history, after frames drawn with other settings. */
  restart() {
    this.step = 0;
  }
  destroy() {
    const g = this.gl;
    for (const t of this.colors) g.deleteTexture(t);
    g.deleteTexture(this.grid);
    g.deleteFramebuffer(this.target);
  }
}

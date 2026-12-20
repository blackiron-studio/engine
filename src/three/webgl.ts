import {ART_MASK_FRAG, ART_POST_FRAG} from "./art-post.ts";
import {RESOLVE_VERT} from "./resolve.ts";
import { ArtFrame3D } from "./art.ts";
import { resolveCinematic3D } from "./cinematic.ts";
import { surfaceCode } from "./material.ts";
import { hiddenByBox } from "./world.ts";
import { Film3D } from "./film.ts";
import { Texture3D } from "./texture.ts";
import { Geometry3D } from "./geometry.ts";
import { Material3D } from "./material.ts";
import {
  type Mat4,
  Vec3,
  mat4Identity,
  mat4Invert,
  mat4LookAt,
  mat4Multiply,
  mat4Orthographic,
  mat4Perspective,
  mat4Point,
} from "./math.ts";
import { Mesh3D, type RenderFrame3D, type RenderStats3D, frustumPlanes, sphereInFrustum } from "./scene.ts";
import { DEPTH3D_FRAG, DEPTH3D_VERT, MESH3D_FRAG, MESH3D_VERT } from "./shaders.ts";
/** Four matrix columns, RGB tint and opacity, glow, then the texture window: all per instance. */
const INSTANCE_FLOATS = 25;
const INSTANCE_STRIDE = INSTANCE_FLOATS * Float32Array.BYTES_PER_ELEMENT;

interface Program {
  program: WebGLProgram;
  uniforms: Record<string, WebGLUniformLocation | null>;
}
interface GeometryGpu {
  auxiliary: WebGLBuffer[];
  bones?: WebGLTexture;
  revision: number;
  vao: WebGLVertexArrayObject;
  position: WebGLBuffer;
  normal: WebGLBuffer;
  indices: WebGLBuffer;
  uv: WebGLBuffer;
  uvVersion: number;
  version: number;
  lastFrame: number;
}
interface Group {
  geometry: Geometry3D;
  material: Material3D;
  meshes: Mesh3D[];
  receiveShadow: boolean;
  mirrored: boolean;
  depth: number;
  /** Drawn blended, back to front: the material is see-through or a mesh's own opacity is below 1. */
  blend: boolean;
}
/** Internal WebGL stage. Writes directly into Blackiron's existing scene target before its 2D HUD. */
export class WebGL3DStage {
  private readonly mesh: Program;
  private enhanced?: Program;
  private film?: Film3D;
  private compressed: WEBGL_compressed_texture_s3tc | null;
  private blockers: RenderFrame3D["environment"]["occluders"];
  private nearClip = 0;
  private floatTargets = false;
  private nearMap: WebGLTexture | null = null;
  private nearFbo: WebGLFramebuffer | null = null;
  private nearSize = 0;
  private spotMap: WebGLTexture | null = null;
  private spotFbo: WebGLFramebuffer | null = null;
  private spotMatrix = mat4Identity();
  private readonly nearMatrix = mat4Identity();
  private readonly depth: Program;
  private readonly instanceBuffer: WebGLBuffer;
  private instanceCapacity = 0;
  private instanceData = new Float32Array(0);
  private readonly geometries = new Map<Geometry3D, GeometryGpu>();
  private readonly textures = new Map<Texture3D, { handle: WebGLTexture; version: number; lastFrame: number }>();
  private depthBuffer: WebGLRenderbuffer | null = null;
  private colorBuffer: WebGLRenderbuffer | null = null;
  private sceneFramebuffer: WebGLFramebuffer | null = null;
  private depthWidth = 0;
  private depthHeight = 0;
  private shadowTexture: WebGLTexture | null = null;
  private shadowFramebuffer: WebGLFramebuffer | null = null;
  private shadowSize = 0;
  private staticDepth: WebGLFramebuffer | null = null;
  private staticBuffer: WebGLRenderbuffer | null = null;
  private readonly depthKey = new StaticShadowKey();
  private readonly scenery: Mesh3D[] = [];
  private readonly moving: Mesh3D[] = [];
  private readonly maxSize: number;
  private readonly samples: number;
  private frame = 0;
  private readonly lightMatrix = mat4Identity();
  constructor(private readonly gl: WebGL2RenderingContext) {
    this.compressed = gl.getExtension("WEBGL_compressed_texture_s3tc");
    this.floatTargets = !!gl.getExtension("EXT_color_buffer_float");
    this.maxSize = gl.getParameter(gl.MAX_TEXTURE_SIZE);
    this.samples = Math.min(4, gl.getParameter(gl.MAX_SAMPLES));
    this.mesh = this.program(MESH3D_VERT, MESH3D_FRAG, [
      "uViewProjection",
      "uSkinned",
      "uBones",
      "uWind", "uObstacle", "uGrass",
      "uMotion",
      "uTerrain",
      "uDrift", "uRight", "uUp", "uParticle", "uRain", "uFieldSize", "uSurfaceField",
      "uBank",
      "uBounce",
      "uFieldGain",
      "uField",
      "uSurface",
      "uOcclusion",
      "uDetail",
      "uLightMatrix",
      "uColor",
      "uMap",
      "uNormalMap",
      "uMetallicRoughnessMap",
      "uEmissiveMap",
      "uMaps",
      "uAlphaCutoff",
      "uBlendAlpha",
      "uRoughness",
      "uMetallic",
      "uEmissive",
      "uOpacity",
      "uShading",
      "uToneMapped",
      "uLobe",
      "uLambertAmbient",
      "uLambertDiffuse",
      "uEye",
      "uAmbient",
      "uGround",
      "uSunDirection",
      "uSunColor",
      "uFogColor",
      "uArt[0]",
      "uAir",
      "uAirLight",
      "uCurve",
      "uFogDensity",
      "uExposure",
      "uPointCount",
      "uPointPositionRange[0]",
      "uPointColor[0]",
      "uShadow",
      "uShadowEnabled",
      "uShadowTexel",
      "uShadowBias",
      "uReceiveShadow",
    ]);
    this.depth = this.program(DEPTH3D_VERT, DEPTH3D_FRAG, [
      "uViewProjection",
      "uSkinned",
      "uBones",
      "uWind", "uObstacle", "uGrass",
      "uMotion",
      "uMap",
      "uHasMap",
      "uAlphaCutoff",
      "uOpacity",
    ]);
    this.instanceBuffer = gl.createBuffer()!;
  }
  private program(vs: string, fs: string, names: string[]): Program {
    const gl = this.gl,
      program = gl.createProgram()!;
    const shaders: WebGLShader[] = [];
    try {
      for (const [kind, source] of [
        [gl.VERTEX_SHADER, vs],
        [gl.FRAGMENT_SHADER, fs],
      ] as const) {
        const shader = gl.createShader(kind)!;
        shaders.push(shader);
        gl.shaderSource(shader, source);
        gl.compileShader(shader);
        if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS))
          throw new Error(`Blackiron3D shader: ${gl.getShaderInfoLog(shader)}`);
        gl.attachShader(program, shader);
      }
      gl.linkProgram(program);
      if (!gl.getProgramParameter(program, gl.LINK_STATUS))
        throw new Error(`Blackiron3D link: ${gl.getProgramInfoLog(program)}`);
    } catch (e) {
      gl.deleteProgram(program);
      throw e;
    } finally {
      for (const s of shaders) gl.deleteShader(s);
    }
    return {
      program,
      uniforms: Object.fromEntries(names.map((name) => [name, gl.getUniformLocation(program, name)])),
    };
  }
  private geometry(geometry: Geometry3D): GeometryGpu {
    let cached = this.geometries.get(geometry);
    if (cached) {
      if (cached.version !== geometry.version) {
        const gl = this.gl;
        gl.bindBuffer(gl.ARRAY_BUFFER, cached.position);
        gl.bufferData(gl.ARRAY_BUFFER, geometry.positions, gl.DYNAMIC_DRAW);
        gl.bindBuffer(gl.ARRAY_BUFFER, cached.normal);
        gl.bufferData(gl.ARRAY_BUFFER, geometry.normals, gl.DYNAMIC_DRAW);
        if (cached.uvVersion !== geometry.uvVersion) {
          gl.bindBuffer(gl.ARRAY_BUFFER, cached.uv);
          gl.bufferData(gl.ARRAY_BUFFER, geometry.uvs, gl.DYNAMIC_DRAW);
          cached.uvVersion = geometry.uvVersion;
        }
        cached.version = geometry.version;
      }
      cached.lastFrame = this.frame;
      return cached;
    }
    const gl = this.gl,
      vao = gl.createVertexArray()!,
      position = gl.createBuffer()!,
      normal = gl.createBuffer()!,
      indices = gl.createBuffer()!;
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, position);
    gl.bufferData(gl.ARRAY_BUFFER, geometry.positions, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, normal);
    gl.bufferData(gl.ARRAY_BUFFER, geometry.normals, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, indices);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, geometry.indices, gl.STATIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.instanceBuffer);
    for (let i = 0; i < 4; i++) {
      gl.enableVertexAttribArray(2 + i);
      gl.vertexAttribPointer(2 + i, 4, gl.FLOAT, false, INSTANCE_STRIDE, i * 16);
      gl.vertexAttribDivisor(2 + i, 1);
    }
    gl.enableVertexAttribArray(6);
    gl.vertexAttribPointer(6, 4, gl.FLOAT, false, INSTANCE_STRIDE, 64);
    gl.vertexAttribDivisor(6, 1);
    gl.enableVertexAttribArray(8);
    gl.vertexAttribPointer(8, 1, gl.FLOAT, false, INSTANCE_STRIDE, 80);
    gl.vertexAttribDivisor(8, 1);
    gl.enableVertexAttribArray(9);
    gl.vertexAttribPointer(9, 4, gl.FLOAT, false, INSTANCE_STRIDE, 84);
    gl.vertexAttribDivisor(9, 1);
    const uv = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, uv);
    gl.bufferData(gl.ARRAY_BUFFER, geometry.uvs, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(7);
    gl.vertexAttribPointer(7, 2, gl.FLOAT, false, 0, 0);
    const auxiliary: WebGLBuffer[] = [];
    const attribute = (slot: number, size: number, data: Float32Array) => {
      const buffer = gl.createBuffer()!;
      auxiliary.push(buffer);
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
      gl.enableVertexAttribArray(slot);
      gl.vertexAttribPointer(slot, size, gl.FLOAT, false, 0, 0);
    };
    if (geometry.skin) {
      attribute(10, 4, geometry.skin.indices);
      attribute(11, 4, geometry.skin.weights);
    }
    if (geometry.uv1) attribute(12, 2, geometry.uv1);
    cached = {
      auxiliary,
      revision: -1,
      vao,
      position,
      normal,
      indices,
      uv,
      uvVersion: geometry.uvVersion,
      version: geometry.version,
      lastFrame: this.frame,
    };
    this.geometries.set(geometry, cached);
    return cached;
  }
  private releaseGeometry(g: GeometryGpu): void {
    const gl = this.gl;
    for (const b of g.auxiliary) gl.deleteBuffer(b);
    if (g.bones) gl.deleteTexture(g.bones);
    gl.deleteVertexArray(g.vao);
    gl.deleteBuffer(g.position);
    gl.deleteBuffer(g.normal);
    gl.deleteBuffer(g.indices);
    gl.deleteBuffer(g.uv);
  }
  private targetDepth(width: number, height: number): void {
    const gl = this.gl;
    if (width !== this.depthWidth || height !== this.depthHeight || !this.depthBuffer) {
      gl.deleteRenderbuffer(this.depthBuffer);
      gl.deleteRenderbuffer(this.colorBuffer);
      gl.deleteFramebuffer(this.sceneFramebuffer);
      this.depthBuffer = gl.createRenderbuffer();
      this.colorBuffer = gl.createRenderbuffer();
      this.sceneFramebuffer = gl.createFramebuffer();
      this.depthWidth = width;
      this.depthHeight = height;
      const samples = this.samples;
      gl.bindRenderbuffer(gl.RENDERBUFFER, this.depthBuffer);
      gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, gl.DEPTH_COMPONENT24, width, height);
      gl.bindRenderbuffer(gl.RENDERBUFFER, this.colorBuffer);
      gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, gl.RGBA8, width, height);
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.sceneFramebuffer);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, this.depthBuffer);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, this.colorBuffer);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.sceneFramebuffer);
    gl.drawBuffers([gl.COLOR_ATTACHMENT0]);
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE)
      throw new Error("Blackiron3D multisample framebuffer incomplete");
  }
  private shadowTarget(requested: number): void {
    const gl = this.gl,
      max = this.maxSize,
      size = Math.max(128, Math.min(max, 4096, Math.round(requested)));
    if (this.shadowSize === size) return;
    if (this.shadowTexture) gl.deleteTexture(this.shadowTexture);
    if (this.shadowFramebuffer) gl.deleteFramebuffer(this.shadowFramebuffer);
    this.dropStaticDepth();
    this.shadowSize = size;
    this.shadowTexture = gl.createTexture();
    gl.activeTexture(gl.TEXTURE6);
    gl.bindTexture(gl.TEXTURE_2D, this.shadowTexture);
    gl.bindSampler(6, null);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT24, size, size, 0, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    this.shadowFramebuffer = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadowFramebuffer);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, this.shadowTexture, 0);
    gl.drawBuffers([gl.NONE]);
    gl.readBuffer(gl.NONE);
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE)
      throw new Error("Blackiron3D shadow framebuffer incomplete");
  }
  private dropStaticDepth(): void {
    this.gl.deleteFramebuffer(this.staticDepth);
    this.gl.deleteRenderbuffer(this.staticBuffer);
    this.staticDepth = this.staticBuffer = null;
  }

  private wind(u: Program["uniforms"], frame: RenderFrame3D) {
    const field = frame.environment.wind, p = field?.obstacle;
    this.gl.uniform3f(u.uWind, field?.x ?? 1, field?.z ?? 0, field?.gust ?? 0.6);
    this.gl.uniform4f(u.uObstacle, p?.x ?? 0, p?.y ?? 0, p?.z ?? 0, p ? field?.radius ?? 1 : 0);
  }

  private prepareShadows(frame: RenderFrame3D, eye: Vec3, stats: RenderStats3D, inner?: Mat4): void {
    const gl = this.gl,
      n = this.shadowSize;
    const planes = frustumPlanes(inner ?? this.lightMatrix);
    this.moving.length = this.scenery.length = 0;
    for (const m of frame.meshes) {
      if (
        !m.castShadow ||
        m.renderLayer === "viewmodel" ||
        m.opacity < 1 ||
        m.material.opacity < 1 ||
        m.material.alphaMode === "BLEND"
      )
        continue;
      (m.staticShadow && !m.geometry.skin && !m.material.grass && !m.material.wind && !m.material.water && m.material.alphaMode !== "MASK"
        ? this.scenery
        : this.moving
      ).push(m);
    }
    this.wind(this.depth.uniforms, frame);
    const draw = (casters: Mesh3D[]) => {
      for (const group of this.groups(casters, planes, true, eye, stats)) {
        const m = group.material,
          u = this.depth.uniforms;
        gl.uniform1f(u.uGrass, m.grass ? 1 : 0);
        gl.uniform3f(u.uMotion, frame.environment.windTime ?? 0, m.wind, m.water);
        const map = m.alphaMode === "MASK" ? m.map : null;
        this.bindTexture(map, 0);
        gl.uniform1i(u.uMap, 0);
        gl.uniform1f(u.uHasMap, map && !map.disposed ? 1 : 0);
        gl.uniform1f(u.uAlphaCutoff, m.alphaMode === "MASK" ? m.alphaCutoff : -1);
        gl.uniform1f(u.uOpacity, m.opacity);
        this.draw(group, this.depth);
        stats.shadowDrawCalls++;
      }
    };
    if (inner) {
      gl.clear(gl.DEPTH_BUFFER_BIT);
      draw(this.scenery);
      draw(this.moving);
      this.scenery.length = this.moving.length = 0;
      return;
    }
    if (this.scenery.length) {
      const changed = this.depthKey.changed(this.scenery, this.lightMatrix);
      if (!this.staticDepth || changed) {
        if (!this.staticDepth) {
          this.staticDepth = gl.createFramebuffer();
          this.staticBuffer = gl.createRenderbuffer();
          gl.bindRenderbuffer(gl.RENDERBUFFER, this.staticBuffer);
          gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, n, n);
          gl.bindFramebuffer(gl.FRAMEBUFFER, this.staticDepth);
          gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, this.staticBuffer);
          gl.drawBuffers([gl.NONE]);
          gl.readBuffer(gl.NONE);
          if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) {
            this.dropStaticDepth();
            gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadowFramebuffer);
            gl.clear(gl.DEPTH_BUFFER_BIT);
            draw(this.scenery);
            draw(this.moving);
            return;
          }
        }
        gl.bindFramebuffer(gl.FRAMEBUFFER, this.staticDepth);
        gl.clear(gl.DEPTH_BUFFER_BIT);
        draw(this.scenery);
      }
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, this.staticDepth);
      gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, this.shadowFramebuffer);
      gl.blitFramebuffer(0, 0, n, n, 0, 0, n, n, gl.DEPTH_BUFFER_BIT, gl.NEAREST);
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadowFramebuffer);
    } else {
      if (this.staticDepth) this.dropStaticDepth();
      gl.clear(gl.DEPTH_BUFFER_BIT);
    }
    draw(this.moving);
    this.scenery.length = this.moving.length = 0;
  }
  private groups(
    meshes: readonly Mesh3D[],
    planes: Float32Array | null,
    shadow: boolean,
    eye: Readonly<Vec3>,
    stats: RenderStats3D,
    art?: ArtFrame3D,
  ): Group[] {
    const map = new Map<string, Group>(),
      transparent: Group[] = [];
    const center = new Vec3();
    for (const mesh of meshes) {
      const blend = mesh.material.opacity < 1 || mesh.material.alphaMode === "BLEND" || mesh.opacity < 1;
      if (
        mesh.geometry.disposed ||
        mesh.material.opacity <= 0 ||
        mesh.opacity <= 0 ||
        (shadow && (mesh.renderLayer === "viewmodel" || !mesh.castShadow || blend))
      )
        continue;
      const m = mesh.worldMatrix;
      const determinant =
        m[0] * (m[5] * m[10] - m[9] * m[6]) - m[4] * (m[1] * m[10] - m[9] * m[2]) + m[8] * (m[1] * m[6] - m[5] * m[2]);
      if (Math.abs(determinant) < 1e-10) continue;
      mat4Point(m, mesh.geometry.center, center);
      // Frobenius norm remains conservative for nonuniform scales and hierarchical shear.
      const radius = mesh.geometry.radius * Math.hypot(m[0], m[1], m[2], m[4], m[5], m[6], m[8], m[9], m[10]);
      if (planes && mesh.frustumCulled && !sphereInFrustum(planes, center, radius)) {
        if (!shadow) stats.culled++;
        continue;
      }
      if (
        !shadow &&
        this.blockers &&
        mesh.frustumCulled &&
        mesh.renderLayer === "world" &&
        !mesh.material.grass &&
        !mesh.material.wind &&
        !mesh.material.water &&
        !(art?.geometry && art.hidden(art.group(mesh))) &&
        this.blockers.some((box) => hiddenByBox(eye, center, radius, box, this.nearClip))
      ) {
        stats.culled++;
        continue;
      }
      const mirrored = determinant < 0,
        key =
          shadow && !mesh.material.grass && !mesh.material.wind && !mesh.material.water && mesh.material.alphaMode !== "MASK"
            ? `${mesh.geometry.id}:${mirrored}:${mesh.material.doubleSided}`
            : `${mesh.geometry.id}:${mesh.material.id}:${mesh.receiveShadow}:${mirrored}:${mesh.material.doubleSided}`;
      if (!shadow) {
        stats.meshes++;
        stats.triangles += mesh.geometry.indices.length / 3;
      }
      if (!shadow && blend) {
        transparent.push({
          geometry: mesh.geometry,
          material: mesh.material,
          meshes: [mesh],
          receiveShadow: mesh.receiveShadow,
          mirrored,
          depth: center.distanceTo(eye),
          blend: true,
        });
        continue;
      }
      let group = map.get(key);
      if (!group) {
        group = {
          geometry: mesh.geometry,
          material: mesh.material,
          meshes: [],
          receiveShadow: mesh.receiveShadow,
          mirrored,
          depth: 0,
          blend: false,
        };
        map.set(key, group);
      }
      group.meshes.push(mesh);
    }
    transparent.sort((a, b) => b.depth - a.depth);
    // Back to front, then neighbours that share geometry, material and state draw as one instanced
    // call: instances keep their order, so blending stays correct inside the run.
    const runs: Group[] = [];
    for (const t of transparent) {
      const last = runs[runs.length - 1];
      if (
        last &&
        last.geometry === t.geometry &&
        last.material === t.material &&
        last.receiveShadow === t.receiveShadow &&
        last.mirrored === t.mirrored
      )
        last.meshes.push(t.meshes[0]);
      else runs.push(t);
    }
    return [...map.values(), ...runs];
  }
  private draw(group: Group, program: Program): void {
    const gl = this.gl,
      count = group.meshes.length;
    if (this.instanceCapacity < count) {
      this.instanceCapacity = Math.max(64, 2 ** Math.ceil(Math.log2(count)));
      this.instanceData = new Float32Array(this.instanceCapacity * INSTANCE_FLOATS);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.instanceBuffer);
      gl.bufferData(gl.ARRAY_BUFFER, this.instanceData.byteLength, gl.DYNAMIC_DRAW);
    }
    for (let i = 0; i < count; i++) {
      const mesh = group.meshes[i],
        offset = i * INSTANCE_FLOATS;
      this.instanceData.set(mesh.worldMatrix, offset);
      this.instanceData[offset + 16] = ((mesh.tint >> 16) & 255) / 255;
      this.instanceData[offset + 17] = ((mesh.tint >> 8) & 255) / 255;
      this.instanceData[offset + 18] = (mesh.tint & 255) / 255;
      this.instanceData[offset + 19] = Math.max(0, Math.min(1, mesh.opacity));
      this.instanceData[offset + 20] = Math.max(0, mesh.glow);
      this.instanceData.set(mesh.uvRect, offset + 21);
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, this.instanceBuffer);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.instanceData, 0, count * INSTANCE_FLOATS);
    const gpu = this.geometry(group.geometry),
      skin = group.geometry.skin;
    gl.uniform1i(program.uniforms.uSkinned, skin?.enabled ? 1 : 0);
    gl.uniform1i(program.uniforms.uBones, 11);
    if (skin?.enabled) {
      gl.activeTexture(gl.TEXTURE11);
      gl.bindSampler(11, null);
      if (!gpu.bones) {
        gpu.bones = gl.createTexture()!;
        gl.bindTexture(gl.TEXTURE_2D, gpu.bones);
        gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA32F, 8, skin.palette.length / 32);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      }
      gl.bindTexture(gl.TEXTURE_2D, gpu.bones);
      if (gpu.revision !== skin.revision) {
        // A newly created texture, restored context or skipped frame needs all rows.
        const contiguous = gpu.revision >= 0 && skin.revision === gpu.revision + 1;
        const first = contiguous ? skin.firstRow ?? 0 : 0;
        const end = contiguous ? skin.endRow ?? skin.palette.length / 32 : skin.palette.length / 32;
        gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, first, 8, end-first, gl.RGBA, gl.FLOAT, skin.palette, first*32);
        gpu.revision = skin.revision;
      }
    }
    gl.bindVertexArray(gpu.vao);
    gl.frontFace(group.mirrored ? gl.CW : gl.CCW);
    if (group.material.doubleSided) gl.disable(gl.CULL_FACE);
    else gl.enable(gl.CULL_FACE);
    gl.drawElementsInstanced(gl.TRIANGLES, group.geometry.indices.length, gl.UNSIGNED_INT, 0, count);
  }
  private releaseNear() {
    this.gl.deleteTexture(this.nearMap);
    this.gl.deleteFramebuffer(this.nearFbo);
    this.nearFbo = this.nearMap = null;
    this.nearSize = 0;
  }
  private releaseSpot() {
    this.gl.deleteTexture(this.spotMap);
    this.gl.deleteFramebuffer(this.spotFbo);
    this.spotFbo = this.spotMap = null;
  }
  private drawSpot(frame: RenderFrame3D, eye: Vec3, stats: RenderStats3D) {
    const gl = this.gl,
      light = frame.environment.projector!;
    if (!this.spotMap) {
      this.spotMap = gl.createTexture();
      this.spotFbo = gl.createFramebuffer();
      gl.activeTexture(gl.TEXTURE12);
      gl.bindTexture(gl.TEXTURE_2D, this.spotMap);
      gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, 512, 512);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.spotFbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, this.spotMap, 0);
      gl.drawBuffers([gl.NONE]);
      gl.readBuffer(gl.NONE);
    }
    const view = mat4LookAt(mat4Identity(), light.position, light.target);
    mat4Invert(view, view);
    mat4Multiply(
      this.spotMatrix,
      mat4Perspective(mat4Identity(), (light.fov * Math.PI) / 180, 1, 0.15, light.range),
      view,
    );
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.spotFbo);
    gl.viewport(0, 0, 512, 512);
    gl.uniformMatrix4fv(this.depth.uniforms.uViewProjection, false, this.spotMatrix);
    this.prepareShadows(frame, eye, stats, this.spotMatrix);
  }
  private drawNear(frame: RenderFrame3D, eye: Vec3, sun: Vec3, stats: RenderStats3D) {
    const gl = this.gl,
      env = frame.environment;
    const size = Math.min(1536, this.shadowSize);
    if (this.nearSize !== size) {
      this.releaseNear();
      this.nearSize = size;
      this.nearMap = gl.createTexture();
      gl.activeTexture(gl.TEXTURE9);
      gl.bindTexture(gl.TEXTURE_2D, this.nearMap);
      gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, size, size);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      this.nearFbo = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.nearFbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, this.nearMap, 0);
      gl.drawBuffers([gl.NONE]);
      gl.readBuffer(gl.NONE);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.nearFbo);
    const extent = Math.max(1, env.shadowExtent),
      target = env.cascadeTarget ?? env.shadowTarget;
    const view = mat4LookAt(
      mat4Identity(),
      sun
        .clone()
        .multiplyScalar(2 * extent)
        .add(target),
      target,
    );
    mat4Invert(view, view);
    mat4Multiply(this.nearMatrix, mat4Orthographic(mat4Identity(), extent * 0.64, 1, 0.1, extent * 4), view);
    // Stabilise the inner projection to one light-space texel.
    for (const i of [12, 13]) this.nearMatrix[i] = (Math.round(this.nearMatrix[i] * size * 0.5) * 2) / size;
    gl.viewport(0, 0, size, size);
    gl.uniformMatrix4fv(this.depth.uniforms.uViewProjection, false, this.nearMatrix);
    this.prepareShadows(frame, eye, stats, this.nearMatrix);
  }
  render(frame: RenderFrame3D, fbo: WebGLFramebuffer, width: number, height: number, clearColor = 0): RenderStats3D {
    const gl = this.gl,
      environment = frame.environment,
      camera = frame.camera,
      stats: RenderStats3D = {
        meshes: 0,
        culled: 0,
        triangles: 0,
        drawCalls: 0,
        shadowDrawCalls: 0,
      };
    const maskGroups:Group[]=[];
    const outputWidth=width, outputHeight=height;
    const settings = resolveCinematic3D(environment, camera);
    const implicitHDR =
      settings.lens !== undefined || settings.fxaa ||
      environment.cinematic?.antiAliasing === "taa" || environment.cinematic?.taa !== undefined;
    const requested = this.floatTargets && (environment.quality === "high" || environment.quality === "cinematic" ||
      (environment.quality === undefined && implicitHDR));
    if (requested) {
      this.enhanced ??= this.program(
        MESH3D_VERT,
        MESH3D_FRAG.replace("#version 300 es", "#version 300 es\n#define HDR"),
        [
          ...Object.keys(this.mesh.uniforms),
          "uClusters",
          "uBounds",
          "uViewZ",
          "uProbe",
          "uProbeGain",
          "uNearMatrix",
          "uNearShadow",
          "uCascade",
          "uProjector",
          "uLens",
          "uSource",
          "uPower",
        ],
      );
      this.film ??= new Film3D(gl, this.program.bind(this));
    } else if (this.film) {
      this.film.destroy();
      this.film = undefined;
    }
    const cascade = requested && environment.shadows && environment.quality === "cinematic";
    if ((!cascade || !environment.projector) && this.spotMap) this.releaseSpot();
    if (!cascade && this.nearMap) this.releaseNear();
    this.frame++;
    this.collectGarbage();
    for (const [geometry, cached] of this.geometries)
      if (geometry.disposed || this.frame - cached.lastFrame > 120) {
        this.releaseGeometry(cached);
        this.geometries.delete(geometry);
      }
    this.blockers = camera.projection === "perspective" ? environment.occluders : undefined;
    this.nearClip = camera.near;
    const eye = camera.getWorldPosition(),
      sun = environment.sunDirection.clone().normalize();
    if (sun.length === 0) sun.set(0, 1, 0);
    const extent = Math.max(1, environment.shadowExtent),
      lightEye = sun
        .clone()
        .multiplyScalar(extent * 2)
        .add(environment.shadowTarget),
      lightWorld = mat4LookAt(mat4Identity(), lightEye, environment.shadowTarget),
      lightView = mat4Identity(),
      lightProjection = mat4Orthographic(mat4Identity(), extent * 2, 1, 0.1, extent * 4);
    mat4Invert(lightView, lightWorld);
    mat4Multiply(this.lightMatrix, lightProjection, lightView);
    gl.disable(gl.SCISSOR_TEST);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
    gl.cullFace(gl.BACK);
    this.shadowTarget(environment.shadows ? environment.shadowMapSize : 128);
    if (environment.shadows) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadowFramebuffer);
      gl.viewport(0, 0, this.shadowSize, this.shadowSize);
      gl.clearDepth(1);
      gl.useProgram(this.depth.program);
      gl.uniformMatrix4fv(this.depth.uniforms.uViewProjection, false, this.lightMatrix);
      gl.enable(gl.POLYGON_OFFSET_FILL);
      gl.polygonOffset(1.5, 2);
      this.prepareShadows(frame, eye, stats);
      if (cascade) this.drawNear(frame, eye, sun, stats);
      if (cascade && environment.projector) this.drawSpot(frame, eye, stats);
      gl.disable(gl.POLYGON_OFFSET_FILL);
    }
    const scale = environment.resolutionScale ?? (environment.quality === "high" ? Math.min(1, 1440 / width) : 1);
    const fraction = Number.isFinite(scale) ? Math.max(0.5, Math.min(1, scale)) : 1;
    const worldWidth = Math.max(1, Math.round(width * fraction)),
      worldHeight = Math.max(1, Math.round(height * fraction));
    if (this.film && !this.film.begin(worldWidth, worldHeight, frame, width, height, settings)) {
      this.film.destroy();
      this.film = undefined;
      this.floatTargets = false;
    }
    const program = this.film ? this.enhanced! : this.mesh;
    const art = new ArtFrame3D(frame, !this.film);
    const userScale=environment.resolutionScale!==undefined;
    if (!this.film) this.targetDepth(userScale?worldWidth:width, userScale?worldHeight:height);
    else if (this.depthBuffer) {
      gl.deleteRenderbuffer(this.depthBuffer);
      gl.deleteRenderbuffer(this.colorBuffer);
      gl.deleteFramebuffer(this.sceneFramebuffer);
      this.sceneFramebuffer = this.depthBuffer = this.colorBuffer = null;
      this.depthWidth = this.depthHeight = 0;
    }
    if (this.film || userScale) {
      width = worldWidth;
      height = worldHeight;
    }
    gl.viewport(0, 0, width, height);
    gl.clearDepth(1);
    gl.clearColor(((clearColor >> 16) & 255) / 255, ((clearColor >> 8) & 255) / 255, (clearColor & 255) / 255, 1);
    gl.clear(gl.DEPTH_BUFFER_BIT | gl.COLOR_BUFFER_BIT);
    if (this.film) gl.clearBufferfv(gl.COLOR, 1, [0, 0, 0, 0]);
    gl.useProgram(program.program);
    const u = program.uniforms;
    const color = (loc: WebGLUniformLocation | null, value: number, intensity = 1) =>
      gl.uniform3f(
        loc,
        (((value >> 16) & 255) / 255) * intensity,
        (((value >> 8) & 255) / 255) * intensity,
        ((value & 255) / 255) * intensity,
      );
    gl.uniformMatrix4fv(u.uViewProjection, false, this.film?.projection ?? camera.viewProjection);
    gl.uniformMatrix4fv(u.uLightMatrix, false, this.lightMatrix);
    gl.uniform3f(u.uEye, eye.x, eye.y, eye.z);
    color(u.uAmbient, environment.ambient, Math.max(0, environment.ambientIntensity));
    color(u.uGround, environment.groundColor, Math.max(0, environment.ambientIntensity));
    color(u.uSunColor, environment.sunColor, Math.max(0, environment.sunIntensity));
    gl.uniform3f(u.uSunDirection, sun.x, sun.y, sun.z);
    color(u.uFogColor, environment.fogColor);
    gl.uniform1f(u.uCurve, settings.curve);
    const air = settings.air, view = camera.viewMatrix, ortho = camera.projection === "orthographic";
    gl.uniform4f(u.uAirLight, air?.scattering ?? 0, ortho ? -view[2] : 0, ortho ? -view[6] : 0, ortho ? -view[10] : 0);
    gl.uniform1f(u.uFogDensity, Math.max(0, environment.fogDensity));
    gl.uniform1f(u.uExposure, Math.max(0.01, environment.exposure));
    gl.activeTexture(gl.TEXTURE6);
    gl.bindTexture(gl.TEXTURE_2D, this.shadowTexture);
    gl.bindSampler(6, null);
    gl.uniform1i(u.uShadow, 6);
    gl.uniform1f(u.uShadowEnabled, environment.shadows ? 1 : 0);
    gl.uniform1f(u.uShadowTexel, environment.shadowFilter === "linear" ? 0 : 1 / this.shadowSize);
    gl.uniform1f(u.uShadowBias, Math.max(0, environment.shadowBias));
    if (this.film) {
      this.film.lighting(u, frame);
      this.bindTexture(environment.reflectionMap ?? null, 8);
      gl.activeTexture(gl.TEXTURE9);
      gl.bindSampler(9, null);
      gl.bindTexture(gl.TEXTURE_2D, this.nearMap ?? this.shadowTexture);
      gl.uniform1i(u.uNearShadow, 9);
      gl.activeTexture(gl.TEXTURE12);
      gl.bindSampler(12, null);
      gl.bindTexture(gl.TEXTURE_2D, this.spotMap ?? this.shadowTexture);
      gl.uniform1i(u.uProjector, 12);
      gl.uniformMatrix4fv(u.uLens, false, this.spotMatrix);
      const lamp = environment.projector;
      if (cascade && lamp) {
        gl.uniform4f(u.uSource, lamp.position.x, lamp.position.y, lamp.position.z, lamp.range);
        color(u.uPower, lamp.color, lamp.power);
      } else gl.uniform4f(u.uSource, 0, 0, 0, 0);
      gl.uniform1f(u.uCascade, cascade ? 1 : 0);
      gl.uniformMatrix4fv(u.uNearMatrix, false, this.nearMatrix);
    } else {
      const lights = [...frame.lights].sort((a, b) => lightScore(b, eye) - lightScore(a, eye)).slice(0, 8),
        pointPosition = new Float32Array(32),
        pointColor = new Float32Array(24);
      let li = 0;
      for (const light of lights) {
        const m = light.worldMatrix;
        pointPosition.set([m[12], m[13], m[14], light.range], li * 4);
        pointColor.set(
          [
            (((light.color >> 16) & 255) / 255) * light.intensity,
            (((light.color >> 8) & 255) / 255) * light.intensity,
            ((light.color & 255) / 255) * light.intensity,
          ],
          li * 3,
        );
        li++;
      }
      gl.uniform1i(u.uPointCount, li);
      gl.uniform4fv(u["uPointPositionRange[0]"], pointPosition);
      gl.uniform3fv(u["uPointColor[0]"], pointColor);
    }
    this.bindTexture(environment.irradiance?.map ?? null, 10);
    gl.uniform1i(u.uBounce, 10);
    gl.uniform1f(u.uFieldGain, environment.irradiance?.gain ?? 1);
    gl.uniform1f(u.uField, environment.irradiance?.extent ?? 0);
    this.wind(u, frame);
    const v = camera.viewMatrix;
    gl.uniform2f(u.uDrift, environment.wind?.travelX ?? 0, environment.wind?.travelZ ?? 0);
    gl.uniform3f(u.uRight, v[0], v[4], v[8]);
    gl.uniform3f(u.uUp, v[1], v[5], v[9]);
    gl.uniform1i(u.uSurfaceField, 14);
    gl.uniform1i(u.uTerrain, 13);
    gl.uniform1i(u.uOcclusion, 4);
    gl.uniform1i(u.uDetail, 5);
    const layers = [
      frame.meshes.filter((m) => m.renderLayer !== "viewmodel"),
      frame.meshes.filter((m) => m.renderLayer === "viewmodel"),
    ];
    let lastLight:Float32Array|undefined;
    let airEnabled = false;
    gl.uniform4f(u.uAir, 0, 0, 0, 0);
    for (let layer = 0; layer < layers.length; layer++) {
      // Reserve the nearest depth band for viewmodels. This preserves their own
      // occlusion without clearing a multisampled depth target mid-pass (costly on tile GPUs).
      gl.depthRange(layer === 0 ? 0.02 : 0, layer === 0 ? 1 : 0.02);
      for (const group of this.groups(layers[layer], frustumPlanes(camera.viewProjection), false, eye, stats,art)) {
        const material = group.material;
        if(art.geometry&&!group.blend&&layer===0)maskGroups.push(group);
        const light=art.material(material,layer===1);
        if(light!==lastLight){
          gl.uniform4fv(u["uArt[0]"],light);
          lastLight=light;
        }
        this.bindTexture(material.surfaceField, 14);
        gl.uniform1f(u.uFieldSize, material.surfaceField && !material.surfaceField.disposed ? material.fieldSize : 0);
        gl.uniform1f(u.uGrass, material.grass ? 1 : 0);
        gl.uniform1f(u.uParticle, material.particle === "rain" ? 1 : material.particle === "snow" ? 2 : material.particle ? 3 : 0);
        gl.uniform2f(u.uRain, Math.min(1, (environment.wetness ?? 0) * material.wettable), environment.rain ?? 0);
        this.bindTexture(material.terrainLayer, 13);
        gl.uniform2f(u.uBank, material.terrainLayer ? 1 : 0, material.shoreline);
        this.bindTexture(material.occlusionMap, 4);
        this.bindTexture(material.detailMap, 5);
        gl.uniform3f(
          u.uSurface,
          material.occlusionMap ? material.occlusionStrength : 0,
          material.detailMap ? material.detailScale : 0,
          material.occlusionUV,
        );
        gl.uniform3f(u.uMotion, environment.windTime ?? 0, material.wind, material.water);
        const maps = [material.map, material.normalMap, material.metallicRoughnessMap, material.emissiveMap];
        maps.forEach((map, slot) => this.bindTexture(map, slot));
        ["uMap", "uNormalMap", "uMetallicRoughnessMap", "uEmissiveMap"].forEach((name, slot) =>
          gl.uniform1i(u[name], slot),
        );
        gl.uniform4fv(
          u.uMaps,
          maps.map((map) => (map && !map.disposed ? 1 : 0)),
        );
        gl.uniform1f(u.uAlphaCutoff, material.alphaMode === "MASK" ? material.alphaCutoff : -1);
        gl.uniform1f(u.uBlendAlpha, group.blend ? 1 : 0);
        color(u.uColor, material.color);
        gl.uniform1f(u.uRoughness, Math.max(0.04, Math.min(1, material.roughness)));
        gl.uniform1f(u.uMetallic, Math.max(0, Math.min(1, material.metallic)));
        color(u.uEmissive, material.emissive, Math.max(0, material.emissiveIntensity));
        gl.uniform1f(u.uOpacity, Math.max(0, Math.min(1, material.opacity)));
        gl.uniform1i(u.uShading, material.shading === "unlit" ? 2 : material.shading === "lambert" ? 1 : 0);
        gl.uniform1f(u.uToneMapped, material.toneMapped ? 1 : 0);
        if (air && airEnabled !== (material.fog !== false && layer === 0)) {
          airEnabled = !airEnabled;
          if (airEnabled) gl.uniform4f(u.uAir, air.haze, air.density, air.base, air.falloff);
          else gl.uniform4f(u.uAir, 0, 0, 0, 0);
        }
        gl.uniform1f(u.uFogDensity, material.fog === false ? 0 : Math.max(0, environment.fogDensity));
        gl.uniform3f(u.uLobe, surfaceCode(material.surfaceModel),
          Math.max(0, Math.min(1, material.surfaceStrength)), Math.max(0, material.thickness));
        gl.uniform1f(u.uLambertAmbient, Math.max(0, material.lambertAmbient));
        gl.uniform1f(u.uLambertDiffuse, Math.max(0, material.lambertDiffuse));
        gl.uniform1f(u.uReceiveShadow, group.receiveShadow ? 1 : 0);
        if (group.blend) {
          gl.enable(gl.BLEND);
          gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
          gl.depthMask(false);
        } else {
          gl.disable(gl.BLEND);
          gl.depthMask(true);
        }
        this.draw(group, program);
        stats.drawCalls++;
      }
    }
    gl.depthRange(0, 1);
    if (this.film) {
      this.film.finish(fbo, frame, eye, sun, this.lightMatrix, settings);
      stats.drawCalls += settings.lens ? 2 : 1;
    } else {
      // The multisampled scene is cleared every frame. Tile GPUs can discard
      // depth now, and the multisampled color after the resolve.
      gl.invalidateFramebuffer(gl.FRAMEBUFFER, [gl.DEPTH_ATTACHMENT]);
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, this.sceneFramebuffer);
      gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, fbo);
      gl.drawBuffers([gl.COLOR_ATTACHMENT0]);
      gl.blitFramebuffer(0, 0, width, height, 0, 0, width, height, gl.COLOR_BUFFER_BIT, gl.NEAREST);
      gl.invalidateFramebuffer(gl.READ_FRAMEBUFFER, [gl.COLOR_ATTACHMENT0]);
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    }
    this.drawArt(art,frame,maskGroups,fbo,outputWidth,outputHeight,this.film?outputWidth:width,this.film?outputHeight:height,stats);
    gl.depthMask(true);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);
    gl.frontFace(gl.CCW);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.bindVertexArray(null);
    gl.activeTexture(gl.TEXTURE0);
    return stats;
  }
  private artTargets?: {
    width: number;
    height: number;
    sourceWidth: number;
    sourceHeight: number;
    scene: WebGLTexture;
    mask: WebGLTexture;
    depth: WebGLTexture;
    fbo: WebGLFramebuffer;
    geometry: boolean;
  };
  private artPost?: Program;
  private artMask?: Program;
  private artBuffer?: WebGLBuffer;
  private releaseArtTargets() {
    const t = this.artTargets,
      g = this.gl;
    if (!t) return;
    for (const tex of [t.scene, t.mask, t.depth]) g.deleteTexture(tex);
    g.deleteFramebuffer(t.fbo);
    this.artTargets = undefined;
  }
  private drawArt(
    art: ArtFrame3D,
    frame: RenderFrame3D,
    groups: Group[],
    target: WebGLFramebuffer,
    width: number,
    height: number,
    sourceWidth: number,
    sourceHeight: number,
    stats: RenderStats3D,
  ) {
    const g = this.gl;
    if (!art.post) {
      this.releaseArtTargets();
      return;
    }
    if (!this.artPost) {
      this.artPost = this.program(RESOLVE_VERT, ART_POST_FRAG, ["sceneTex", "maskTex", "depthTex", "lutTex"]);
      this.artBuffer = g.createBuffer()!;
      g.uniformBlockBinding(this.artPost.program, g.getUniformBlockIndex(this.artPost.program, "Art"), 0);
    }
    if (
      this.artTargets?.width !== width ||
      this.artTargets.height !== height ||
      this.artTargets.sourceWidth !== sourceWidth ||
      this.artTargets.sourceHeight !== sourceHeight ||
      this.artTargets.geometry !== art.geometry
    ) {
      this.releaseArtTargets();
      g.activeTexture(g.TEXTURE0);
      const allocate = (format: number, full: boolean, tw = width, th = height) => {
        const tex = g.createTexture()!;
        g.bindTexture(g.TEXTURE_2D, tex);
        g.texStorage2D(g.TEXTURE_2D, 1, format, full ? tw : 1, full ? th : 1);
        for (const param of [g.TEXTURE_MAG_FILTER, g.TEXTURE_MIN_FILTER])
          g.texParameteri(g.TEXTURE_2D, param, g.NEAREST);
        for (const param of [g.TEXTURE_WRAP_S, g.TEXTURE_WRAP_T]) g.texParameteri(g.TEXTURE_2D, param, g.CLAMP_TO_EDGE);
        return tex;
      };
      this.artTargets = {
        width,
        height,
        sourceWidth,
        sourceHeight,
        scene: allocate(g.RGBA8, true, sourceWidth, sourceHeight),
        mask: allocate(g.RGBA8, art.geometry),
        depth: allocate(g.DEPTH_COMPONENT24, art.geometry),
        fbo: g.createFramebuffer()!,
        geometry: art.geometry,
      };
      g.bindFramebuffer(g.FRAMEBUFFER, this.artTargets.fbo);
      g.framebufferTexture2D(g.FRAMEBUFFER, g.COLOR_ATTACHMENT0, g.TEXTURE_2D, this.artTargets.mask, 0);
      g.framebufferTexture2D(g.FRAMEBUFFER, g.DEPTH_ATTACHMENT, g.TEXTURE_2D, this.artTargets.depth, 0);
      if (g.checkFramebufferStatus(g.FRAMEBUFFER) !== g.FRAMEBUFFER_COMPLETE) throw Error("Incomplete art framebuffer");
    }
    const t = this.artTargets;
    g.viewport(0, 0, width, height);
    g.bindFramebuffer(g.FRAMEBUFFER, target);
    g.readBuffer(g.COLOR_ATTACHMENT0);
    g.activeTexture(g.TEXTURE0);
    g.bindTexture(g.TEXTURE_2D, t.scene);
    g.copyTexSubImage2D(g.TEXTURE_2D, 0, 0, 0, 0, 0, sourceWidth, sourceHeight);
    g.disable(g.BLEND);
    if (art.geometry) {
      this.artMask ??= this.program(MESH3D_VERT, ART_MASK_FRAG, [
        "uViewProjection",
        "uSkinned",
        "uBones",
        "uMotion",
        "uWind",
        "uObstacle",
        "uGrass",
        "uParticle",
        "uShading",
        "uMap",
        "uCutoff",
        "uIndex",
      ]);
      const mask = this.artMask,
        u = mask.uniforms;
      g.bindFramebuffer(g.FRAMEBUFFER, t.fbo);
      g.depthMask(true);
      g.enable(g.DEPTH_TEST);
      g.depthFunc(g.LEQUAL);
      g.clearBufferfv(g.COLOR, 0, [0.5, 0.5, 0, 0]);
      g.clearBufferfv(g.DEPTH, 0, [1]);
      g.useProgram(mask.program);
      g.uniformMatrix4fv(u.uViewProjection, false, frame.camera.viewProjection);
      this.wind(u, frame);
      g.uniform1i(u.uMap, 0);
      const draw = (batch: Group, id: number) => {
        const m = batch.material;
        g.uniform1f(u.uIndex, id);
        g.uniform1f(u.uGrass, m.grass ? 1 : 0);
        g.uniform3f(u.uMotion, frame.environment.windTime ?? 0, m.wind, m.water);
        const cut = m.alphaMode === "MASK" && !!m.map;
        this.bindTexture(cut ? m.map : null, 0);
        g.uniform1f(u.uCutoff, cut ? m.alphaCutoff : -1);
        this.draw(batch, mask);
        stats.drawCalls++;
      };
      const through: { batch: Group; id: number }[] = [];
      g.colorMask(true, true, true, false);
      for (const group of groups) {
        if (!frame.environment.outlines && !group.meshes.some((m) => m.outline)) {
          draw(group, 0);
          continue;
        }
        const byStyle = new Map<number, Mesh3D[]>();
        for (const mesh of group.meshes) {
          const id = art.group(mesh);
          if (!byStyle.has(id)) byStyle.set(id, []);
          byStyle.get(id)!.push(mesh);
        }
        for (const [id, meshes] of byStyle) {
          const batch = { ...group, meshes };
          draw(batch, id);
          if (art.hidden(id)) through.push({ batch, id });
        }
      }
      g.colorMask(false, false, false, true);
      g.disable(g.DEPTH_TEST);
      for (const { batch, id } of through) draw(batch, id);
      g.colorMask(true, true, true, true);
    }
    const post = this.artPost;
    g.bindFramebuffer(g.FRAMEBUFFER, target);
    g.drawBuffers([g.COLOR_ATTACHMENT0]);
    g.disable(g.DEPTH_TEST);
    g.disable(g.CULL_FACE);
    g.bindVertexArray(null);
    g.useProgram(post.program);
    g.bindBuffer(g.UNIFORM_BUFFER, this.artBuffer!);
    g.bufferData(g.UNIFORM_BUFFER, art.post, g.DYNAMIC_DRAW);
    g.bindBufferBase(g.UNIFORM_BUFFER, 0, this.artBuffer!);
    [t.scene, t.mask, t.depth].forEach((tex, i) => {
      g.activeTexture(g.TEXTURE0 + i);
      g.bindSampler(i, null);
      g.bindTexture(g.TEXTURE_2D, tex);
    });
    this.bindTexture(art.lut ?? null, 3);
    for (const [i, key] of ["sceneTex", "maskTex", "depthTex", "lutTex"].entries()) g.uniform1i(post.uniforms[key], i);
    g.drawArrays(g.TRIANGLES, 0, 3);
    stats.drawCalls++;
    g.bindBufferBase(g.UNIFORM_BUFFER, 0, null);
  }
  private bindTexture(texture: Texture3D | null, slot: number): void {
    const gl = this.gl;
    gl.activeTexture(gl.TEXTURE0 + slot);
    gl.bindSampler(slot, null);
    if (!texture || texture.disposed) {
      gl.bindTexture(gl.TEXTURE_2D, null);
      return;
    }
    let gpu = this.textures.get(texture);
    if (!gpu) {
      gpu = { handle: gl.createTexture()!, version: 0, lastFrame: this.frame };
      this.textures.set(texture, gpu);
    }
    gl.bindTexture(gl.TEXTURE_2D, gpu.handle);
    if (gpu.version !== texture.version) {
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      const compressed = this.compressed && texture.blocks;
      if (compressed) {
        compressed.forEach((level, i) =>
          gl.compressedTexImage2D(
            gl.TEXTURE_2D,
            i,
            this.compressed!.COMPRESSED_RGB_S3TC_DXT1_EXT,
            Math.max(1, texture.width >> i),
            Math.max(1, texture.height >> i),
            0,
            level,
          ),
        );
      } else
        gl.texImage2D(
          gl.TEXTURE_2D,
          0,
          gl.RGBA8,
          texture.width,
          texture.height,
          0,
          gl.RGBA,
          gl.UNSIGNED_BYTE,
          texture.data,
        );
      const filter = texture.filter === "nearest" ? gl.NEAREST : gl.LINEAR;
      const minFilters: Record<Texture3D["minFilter"], number> = {
        nearest: gl.NEAREST,
        linear: gl.LINEAR,
        "nearest-mipmap-nearest": gl.NEAREST_MIPMAP_NEAREST,
        "linear-mipmap-nearest": gl.LINEAR_MIPMAP_NEAREST,
        "nearest-mipmap-linear": gl.NEAREST_MIPMAP_LINEAR,
        "linear-mipmap-linear": gl.LINEAR_MIPMAP_LINEAR,
      };
      const wrap = (mode: Texture3D["wrap"]) =>
        mode === "clamp" ? gl.CLAMP_TO_EDGE : mode === "mirror" ? gl.MIRRORED_REPEAT : gl.REPEAT;
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, minFilters[texture.minFilter]);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap(texture.wrap));
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap(texture.wrapT));
      if (!compressed && texture.minFilter.includes("mipmap")) gl.generateMipmap(gl.TEXTURE_2D);
      gpu.version = texture.version;
    }
    gpu.lastFrame = this.frame;
  }
  collectGarbage(): void {
    for (const [texture, gpu] of this.textures)
      if (texture.disposed || this.frame - gpu.lastFrame > 120) {
        this.gl.deleteTexture(gpu.handle);
        this.textures.delete(texture);
      }
    for (const [geometry, gpu] of this.geometries)
      if (geometry.disposed || this.frame - gpu.lastFrame > 120) {
        this.releaseGeometry(gpu);
        this.geometries.delete(geometry);
      }
  }
  get resources() {
    let geometryBytes = 0,
      textureBytes = 0;
    for (const g of this.geometries.keys())
      geometryBytes +=
        g.positions.byteLength +
        g.normals.byteLength +
        g.indices.byteLength +
        g.uvs.byteLength +
        (g.uv1?.byteLength ?? 0) +
        (g.skin ? g.skin.weights.byteLength + g.skin.indices.byteLength + g.skin.palette.byteLength : 0);
    for (const t of this.textures.keys()) {
      if (this.compressed && t.blocks) {
        for (const b of t.blocks) textureBytes += b.length;
        continue;
      }
      let width = t.width,
        height = t.height;
      while (true) {
        textureBytes += width * height * 4;
        if (!t.minFilter.includes("mipmap") || (width === 1 && height === 1)) break;
        width = Math.max(1, width >> 1);
        height = Math.max(1, height >> 1);
      }
    }
    return {
      geometries: this.geometries.size,
      textures: this.textures.size,
      geometryBytes,
      textureBytes,
      instanceBytes: this.instanceData.byteLength,
      worldResolution: this.film?.size ?? [this.depthWidth, this.depthHeight],
      hdr: !!this.film,
      clusteredLights: this.film?.lights ?? 0,
      clusterOverflow: this.film?.overflow ?? 0,
      targetBytes:
        (this.film?.bytes ?? 0) +
        (this.artTargets ? this.artTargets.sourceWidth*this.artTargets.sourceHeight*4 + (this.artTargets.geometry ? this.artTargets.width*this.artTargets.height*8 : 8):0) +
        this.nearSize ** 2 * 4 +
        (this.spotMap ? 512 * 512 * 4 : 0) +
        this.depthWidth * this.depthHeight * 8 * this.samples +
        this.shadowSize ** 2 * (this.staticDepth ? 8 : 4),
    };
  }
  destroy(): void {
    const gl = this.gl;
    for (const cached of this.geometries.values()) this.releaseGeometry(cached);
    this.geometries.clear();
    for (const gpu of this.textures.values()) gl.deleteTexture(gpu.handle);
    this.textures.clear();
    this.dropStaticDepth();
    this.releaseArtTargets();
    if(this.artPost)gl.deleteProgram(this.artPost.program);
    if(this.artMask)gl.deleteProgram(this.artMask.program);
    if(this.artBuffer)gl.deleteBuffer(this.artBuffer);
    gl.deleteBuffer(this.instanceBuffer);
    this.film?.destroy();
    this.releaseNear();
    this.releaseSpot();
    if (this.enhanced) gl.deleteProgram(this.enhanced.program);
    gl.deleteProgram(this.mesh.program);
    gl.deleteProgram(this.depth.program);
    gl.deleteRenderbuffer(this.depthBuffer);
    gl.deleteRenderbuffer(this.colorBuffer);
    gl.deleteFramebuffer(this.sceneFramebuffer);
    gl.deleteTexture(this.shadowTexture);
    gl.deleteFramebuffer(this.shadowFramebuffer);
  }
}
function lightScore(light: RenderFrame3D["lights"][number], eye: Readonly<Vec3>): number {
  const m = light.worldMatrix;
  return light.intensity / (1 + (m[12] - eye.x) ** 2 + (m[13] - eye.y) ** 2 + (m[14] - eye.z) ** 2);
}

/** Exact comparisons, no identity-only cache hits for in-place transform edits. */
export class StaticShadowKey {
  private values: number[] = [];
  changed(meshes: readonly Mesh3D[], light: Mat4): boolean {
    let index = 0,
      dirty = false;
    const add = (value: number) => {
      if (this.values[index] !== value) dirty = true;
      this.values[index++] = value;
    };
    for (let j = 0; j < 16; j++) add(light[j]);
    for (const mesh of meshes) {
      add(mesh.geometry.id);
      add(mesh.geometry.version);
      add(+mesh.material.doubleSided);
      add(+mesh.frustumCulled);
      for (let j = 0; j < 16; j++) add(mesh.worldMatrix[j]);
    }
    if (index !== this.values.length) dirty = true;
    this.values.length = index;
    return dirty;
  }
}

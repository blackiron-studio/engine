import {ArtFrame3D} from "./art.ts";
import { resolveCinematic3D } from "./cinematic.ts";
import { surfaceCode } from "./material.ts";
import type { RenderFrame3D } from "./scene.ts";
import type { Geometry3D } from "./geometry.ts";
import type { Texture3D } from "./texture.ts";
import {
  mat4Identity,
  mat4Invert,
  mat4LookAt,
  mat4Multiply,
  mat4Orthographic,
} from "./math.ts";
/** Versioned retained-resource protocol consumed by Blackiron's wgpu stage, independent of the 2D vertex ABI. */
export class Native3DEncoder {
  constructor(private readonly protocol: 1 | 2 = 1) {}
  private readonly inverse = mat4Identity();
  private readonly scratch = Array.from({length: 4}, () => new Float64Array(8));
  private geometryVersions = new Map<Geometry3D, number>();
  private textureVersions = new Map<Texture3D, number>();
  encode(frame: RenderFrame3D | null): string {
    if (!frame) {
      this.geometryVersions.clear();
      this.textureVersions.clear();
      return JSON.stringify({
        version: 1,
        geometries: [],
        textures: [],
        meshes: [],
      });
    }
    const geometries: unknown[] = [],
      textures: unknown[] = [],
      usedGeometry = new Set<Geometry3D>(),
      usedTexture = new Set<Texture3D>();
    const e = frame.environment,
      { curve, air } = resolveCinematic3D(e, frame.camera),
      sun = e.sunDirection.clone().normalize(),
      eye = frame.camera.getWorldPosition();
    if (!sun.length) sun.set(0, 1, 0);
    const extent = Math.max(1, e.shadowExtent),
      lightEye = sun
        .clone()
        .multiplyScalar(extent * 2)
        .add(e.shadowTarget),
      lightView = mat4Identity(),
      lightMatrix = mat4Identity();
    mat4Invert(lightView, mat4LookAt(mat4Identity(), lightEye, e.shadowTarget));
    mat4Multiply(
      lightMatrix,
      mat4Orthographic(mat4Identity(), extent * 2, 1, 0.1, extent * 4),
      lightView,
    );
    const rgb = (c: number, s = 1) => [
      (((c >> 16) & 255) / 255) * s,
      (((c >> 8) & 255) / 255) * s,
      ((c & 255) / 255) * s,
    ];
    const lights = [...frame.lights]
      .sort((a, b) => {
        const score = (l: typeof a) =>
          l.intensity /
          (1 +
            (l.worldMatrix[12] - eye.x) ** 2 +
            (l.worldMatrix[13] - eye.y) ** 2 +
            (l.worldMatrix[14] - eye.z) ** 2);
        return score(b) - score(a);
      })
      .slice(0, 8);
    const retain = (t: Texture3D | null | undefined) => {
      if (!t || t.disposed) return 0;
      usedTexture.add(t);
      if (this.textureVersions.get(t) !== t.version) {
        textures.push({
          id: t.id,
          width: t.width,
          height: t.height,
          data: Array.from(t.data),
          filter: t.filter,
          minFilter: t.minFilter,
          wrap: t.wrap,
          wrapT: t.wrapT,
        });
        this.textureVersions.set(t, t.version);
      }
      return t.id;
    };
    const art = new ArtFrame3D(frame, true);
    const lut = retain(art.lut);
    type Entry = {
      geometry: number; maps: number[]; uniforms: number[]; blend: boolean;
      shadow: boolean; viewmodel: boolean; depth: number; instances?: number[];
    };
    const meshes: Entry[] = [];
    const view = frame.camera.viewMatrix;
    let previous: (typeof frame.meshes)[number] | undefined;
    for (const mesh of frame.meshes) {
      const viewmodel = mesh.renderLayer === "viewmodel";
      const g = mesh.geometry,
        m = mesh.material;
      if (m.particle || g.disposed || m.opacity <= 0 || mesh.opacity <= 0) continue;
      const inverse = this.inverse;
      if (!mat4Invert(inverse, mesh.worldMatrix, this.scratch)) continue;
      const base = meshes[meshes.length - 1];
      // V2 keeps one complete record per compatible opaque run. Every following
      // transform is a 32-bit change mask and its float values relative to that
      // first record. Blended entries must remain independent until depth sort.
      if (this.protocol === 2 && previous && !base.blend &&
          previous.geometry === g && previous.material === m && art.group(previous)===art.group(mesh) &&
          previous.renderLayer === mesh.renderLayer &&
          previous.receiveShadow === mesh.receiveShadow && previous.castShadow === mesh.castShadow &&
          previous.tint === mesh.tint && previous.opacity === mesh.opacity &&
          previous.glow === mesh.glow && mesh.uvRect.every((v, i) => previous!.uvRect[i] === v) &&
          mirrored(mesh.worldMatrix) === (base.uniforms[107] === 1)) {
        const run = base.instances ??= [];
        const at = run.length;
        run.push(0);
        let mask = 0;
        for (let i = 0; i < 32; i++) {
          const value = i < 16 ? mesh.worldMatrix[i] : inverse[(i % 4) * 4 + ((i - 16) >> 2)];
          if (value !== base.uniforms[i + 16]) {
            mask |= 1 << i;
            run.push(value);
          }
        }
        run[at] = mask >>> 0;
        continue;
      }
      previous = mesh;
      usedGeometry.add(g);
      if (this.geometryVersions.get(g) !== g.version) {
        geometries.push({
          id: g.id,
          positions: Array.from(g.positions),
          normals: Array.from(g.normals),
          uvs: Array.from(g.uvs),
          indices: Array.from(g.indices),
        });
        this.geometryVersions.set(g, g.version);
      }
      const maps = [
        m.map,
        m.normalMap,
        m.metallicRoughnessMap,
        m.emissiveMap,
      ].map(retain);
      // Uniform vectors: viewProjection, model, normal matrix, light matrix, then 16-byte fields.
      const u = new Float32Array(180);
      u.set(frame.camera.viewProjection, 0);
      u.set(mesh.worldMatrix, 16);
      for (let col = 0; col < 4; col++)
        for (let row = 0; row < 4; row++)
          u[32 + col * 4 + row] = inverse[row * 4 + col];
      u.set(lightMatrix, 48);
      const tint = rgb(mesh.tint),
        color = rgb(m.color);
      u.set(
        color.map((v, i) => v * tint[i]),
        64,
      );
      u[67] = m.opacity * Math.max(0, Math.min(1, mesh.opacity));
      u.set(
        [
          m.roughness,
          m.metallic,
          m.shading === "unlit" ? 2 : m.shading === "lambert" ? 1 : -surfaceCode(m.surfaceModel),
          m.toneMapped ? curve : 0,
        ],
        68,
      );
      u.set(rgb(m.emissive, m.emissiveIntensity), 72);
      u[75] = m.alphaMode === "MASK" ? m.alphaCutoff : -1;
      u.set([eye.x, eye.y, eye.z, e.exposure], 76);
      u.set(rgb(e.ambient, e.ambientIntensity), 80);
      u[83] = m.lambertAmbient;
      u.set(rgb(e.groundColor, e.ambientIntensity), 84);
      u[87] = m.lambertDiffuse;
      // Negative PBR codes reuse the two Lambert-only slots without changing the packet ABI.
      if (u[70] < 0) {
        u[83] = Math.max(0, Math.min(1, m.surfaceStrength));
        u[87] = Math.max(0, m.thickness);
      }
      u.set([sun.x, sun.y, sun.z, e.shadowBias], 88);
      u.set(rgb(e.sunColor, e.sunIntensity), 92);
      u[95] = e.shadows && mesh.receiveShadow && !viewmodel ? 1 : 0;
      u.set(rgb(e.fogColor), 96);
      u[99] = m.fog === false ? 0 : e.fogDensity;
      u.set(
        maps.map((id) => (id ? 1 : 0)),
        100,
      );
      const mm = mesh.worldMatrix;
      const blend = m.opacity < 1 || m.alphaMode === "BLEND" || mesh.opacity < 1;
      u.set(
        [lights.length, blend ? 1 : 0, m.doubleSided ? 1 : 0, mirrored(mm) ? 1 : 0],
        104,
      );
      for (let i = 0; i < lights.length; i++) {
        const l = lights[i];
        u.set(
          [l.worldMatrix[12], l.worldMatrix[13], l.worldMatrix[14], l.range],
          108 + i * 4,
        );
      }
      // Point colors have a separate vector array in the packet (the uniform is extended below),
      // then the per-instance texture window and glow.
      const uniforms = u;
      for (let i = 0; i < lights.length; i++)
        uniforms.set(rgb(lights[i].color, lights[i].intensity), 140 + i * 4);
      // Each point colour uses xyz. Its spare w holds scene data without growing the packet.
      if (air && m.fog !== false && !viewmodel) {
        uniforms[143] = air.haze;
        uniforms[147] = air.density;
        uniforms[151] = air.base;
        uniforms[155] = air.falloff;
        uniforms[159] = air.scattering;
      }
      if ((air || e.fogVolumes?.length) && m.fog!==false && !viewmodel) {
        if (frame.camera.projection === "orthographic") {
          const v = frame.camera.viewMatrix;
          uniforms[163] = -v[2];
          uniforms[167] = -v[6];
          uniforms[171] = -v[10];
        }
      }
      uniforms.set(mesh.uvRect, 172);
      uniforms[176] = Math.max(0, mesh.glow);
      // The final three words are shared per batch, including shadow draws.
      if (m.wind || m.water) {
        uniforms[177] = e.windTime ?? 0;
        uniforms[178] = m.wind * (e.wind ? Math.hypot(e.wind.x, e.wind.z) : 1);
        uniforms[179] = m.water;
      }
      const style=art.group(mesh);
      const packed=Array.from(uniforms);
      if(style || m.lighting || e.lighting || e.fogVolumes?.length){
        packed.push(...art.material(m,viewmodel));
        packed[195]=style;
        packed[211]=art.hidden(style)?1:0;
      }
      meshes.push({
        geometry: g.id,
        maps,
        uniforms: packed,
        blend,
        shadow: mesh.castShadow && !blend && !viewmodel,
        viewmodel,
        // Parallel views order see-through meshes along the view direction, like the WebGL stage.
        depth:
          frame.camera.projection === "orthographic"
            ? -(mm[12] * view[2] + mm[13] * view[6] + mm[14] * view[10])
            : Math.hypot(mm[12] - eye.x, mm[13] - eye.y, mm[14] - eye.z),
      });
    }
    for (const g of this.geometryVersions.keys())
      if (!usedGeometry.has(g)) this.geometryVersions.delete(g);
    for (const t of this.textureVersions.keys())
      if (!usedTexture.has(t)) this.textureVersions.delete(t);
    meshes.sort(
      (a, b) =>
        Number(a.viewmodel) - Number(b.viewmodel) || Number(a.blend) - Number(b.blend) || (a.blend ? b.depth - a.depth : 0),
    );
    return JSON.stringify({
      version: this.protocol,
      ...(art.post?{art:Array.from(art.post),lut}:{}),
      geometries,
      textures,
      meshes,
      shadows: e.shadows,
      shadowSize: Math.min(4096, Math.max(128, Math.round(e.shadowMapSize))),
    });
  }
}

function mirrored(m: ArrayLike<number>): boolean {
  return m[0] * (m[5] * m[10] - m[9] * m[6]) -
         m[4] * (m[1] * m[10] - m[9] * m[2]) +
         m[8] * (m[1] * m[6] - m[5] * m[2]) < 0;
}

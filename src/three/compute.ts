/// <reference types="@webgpu/types" />
import { frustumPlanes, type Environment3D } from "./scene.ts";
import type { MeshletSet3D } from "./meshlets.ts";
import type { Camera3D } from "./camera.ts";
import { Vec3 } from "./math.ts";

/** Returns null on hosts without WebGPU. The default canvas renderer is left untouched. */
export async function requestComputeDevice3D() {
  const adapter = await globalThis.navigator?.gpu?.requestAdapter();
  return adapter ? adapter.requestDevice() : null;
}

function buffer(device: GPUDevice, data: ArrayBufferView, usage: number) {
  const b = device.createBuffer({ size: data.byteLength, usage, mappedAtCreation: true });
  new Uint8Array(b.getMappedRange()).set(new Uint8Array(data.buffer, data.byteOffset, data.byteLength));
  b.unmap();
  return b;
}
function group(device: GPUDevice, pipeline: GPUComputePipeline | GPURenderPipeline, buffers: GPUBuffer[]) {
  return device.createBindGroup({
    layout: pipeline.getBindGroupLayout(0),
    entries: buffers.map((buffer, binding) => ({ binding, resource: { buffer } })),
  });
}

const sceneWGSL = `
struct Scene { vp:mat4x4f, planes:array<vec4f,6>, eye:vec4f, tint:vec4f }
@group(0) @binding(0) var<uniform> scene:Scene;
fn clip(p:vec3f)->vec4f{
 let c=scene.vp*vec4f(p,1.);
 return vec4f(c.xy,(c.z+c.w)*.5,c.w);
}
`;
const visibilityWGSL =
  sceneWGSL +
  `
struct Cluster{sphere:vec4f, first:u32, count:u32, pad:vec2u}
struct Box{lo:vec4f, hi:vec4f}
struct Command { count:atomic<u32>, instances:u32, first:u32, base:i32, instance:u32 }
@group(0) @binding(1) var<storage,read> clusters:array<Cluster>;
@group(0) @binding(2) var<storage,read> source:array<u32>;
@group(0) @binding(3) var<storage,read_write> visible:array<u32>;
@group(0) @binding(4) var<storage,read_write> draw:Command;
@group(0) @binding(5) var<storage,read> boxes:array<Box>;

// Reject only when the sphere's entire projected bounding cube fits inside a solid face.
fn hidden(s:vec4f,b:Box)->bool{
 let eye=scene.eye.xyz;
 let delta=s.xyz-eye;
 for(var a=0u;a<3u;a++){
   let side=select(-1.,1.,eye[a]<b.lo[a]);
   let plane=select(b.hi[a],b.lo[a],side>0.);
   if((plane-eye[a])*side<=scene.tint.w || (s[a]-plane)*side<=s.w){continue;}
   let t0=(plane-eye[a])/(delta[a]-s.w);
   let t1=(plane-eye[a])/(delta[a]+s.w);
   let c0=eye+delta*t0;
   let c1=eye+delta*t1;
   let lo=min(c0-s.w*t0,c1-s.w*t1);
   let hi=max(c0+s.w*t0,c1+s.w*t1);
   let j=(a+1u)%3u;
   let k=(a+2u)%3u;
   if(lo[j]>b.lo[j] && hi[j]<b.hi[j] && lo[k]>b.lo[k] && hi[k]<b.hi[k]){return true;}
 }
 return false;
}
var<workgroup> start:u32;
@compute @workgroup_size(64)
fn compact(@builtin(workgroup_id) id:vec3u,@builtin(local_invocation_index) lane:u32){
 let c=clusters[id.x];
 if(lane==0u){
   var keep=true;
   for(var i=0u;i<6u;i++){
     if(dot(scene.planes[i],vec4f(c.sphere.xyz,1.)) < -c.sphere.w){keep=false;}
   }
   for(var i=0u;keep && i<u32(scene.eye.w);i++){
     if(hidden(c.sphere,boxes[i])){keep=false;}
   }
   start=0xffffffffu;
   if(keep){start=atomicAdd(&draw.count,c.count);}
 }
 workgroupBarrier();
 if(start==0xffffffffu){return;}
 for(var i=lane;i<c.count;i+=64u){visible[start+i]=source[c.first+i];}
}
`;
const drawWGSL =
  sceneWGSL +
  `
struct Out{@builtin(position) pos:vec4f,@location(0) normal:vec3f}
@vertex fn vertex(@location(0) p:vec3f,@location(1) n:vec3f)->Out{
 return Out(clip(p),n);
}
@fragment fn fragment(in:Out)->@location(0) vec4f{
 let diffuse=max(0.,dot(normalize(in.normal),normalize(vec3f(.4,.8,.55))));
 return vec4f(scene.tint.rgb*(.18+.82*diffuse),1.);
}
`;
export interface ComputeTarget3D {
  format: GPUTextureFormat;
  depthFormat?: GPUTextureFormat;
}

type Pipelines = { compute: GPUComputePipeline; render: GPURenderPipeline };
const cache = new WeakMap<GPUDevice, Map<string, Pipelines>>();
function pagePipelines(device: GPUDevice, target: ComputeTarget3D) {
  const key = target.format + "/" + (target.depthFormat ?? "depth24plus");
  let entries = cache.get(device);
  if (!entries) {
    entries = new Map();
    cache.set(device, entries);
  }
  const known = entries.get(key);
  if (known) return known;
  const compute = device.createComputePipeline({
    layout: "auto",
    compute: { module: device.createShaderModule({ code: visibilityWGSL }), entryPoint: "compact" },
  });
  const module = device.createShaderModule({ code: drawWGSL });
  const render = device.createRenderPipeline({
    layout: "auto",
    vertex: {
      module,
      entryPoint: "vertex",
      buffers: [0, 1].map((shaderLocation) => ({
        arrayStride: 12,
        attributes: [{ shaderLocation, offset: 0, format: "float32x3" as const }],
      })),
    },
    fragment: { module, entryPoint: "fragment", targets: [{ format: target.format }] },
    depthStencil: { format: target.depthFormat ?? "depth24plus", depthWriteEnabled: true, depthCompare: "less" },
  });
  const pair = { compute, render };
  entries.set(key, pair);
  return pair;
}

/** One immutable world-space mesh page. Compute compacts indices and writes drawIndexedIndirect.
 * The output buffers are also public for custom WebGPU material passes. */
export class GPUPage3D {
  readonly indirect: GPUBuffer;
  readonly visibleIndices: GPUBuffer;
  readonly positions: GPUBuffer;
  readonly normals: GPUBuffer;
  private readonly scene: GPUBuffer;
  private readonly boxes: GPUBuffer;
  private readonly compute: GPUComputePipeline;
  private readonly render: GPURenderPipeline;
  private readonly cgroup: GPUBindGroup;
  private readonly rgroup: GPUBindGroup;
  private readonly owned: GPUBuffer[];
  private readonly count: number;
  private readonly params = new Float32Array(48);
  private readonly occluders = new Float32Array(8 * 64);
  readonly tint = new Vec3(1, 0.75, 0.48);
  constructor(
    private device: GPUDevice,
    set: MeshletSet3D,
    target: ComputeTarget3D,
  ) {
    this.count = set.clusters.length;
    const { geometry, indices } = set;
    const limit = device.limits.maxStorageBufferBindingSize;
    if (
      !this.count ||
      this.count > device.limits.maxComputeWorkgroupsPerDimension ||
      this.count * 32 > limit ||
      indices.byteLength > limit ||
      geometry.disposed ||
      geometry.skin ||
      Math.max(geometry.positions.byteLength, geometry.normals.byteLength) > device.limits.maxBufferSize
    )
      throw RangeError("Invalid WebGPU mesh page");
    const records = new Float32Array(this.count * 8),
      words = new Uint32Array(records.buffer);
    let first = 0;
    set.clusters.forEach((c, i) => {
      if (
        c.first !== first ||
        c.count <= 0 ||
        c.count % 3 ||
        !(c.radius >= 0) ||
        !Number.isFinite(c.center.length + c.radius)
      )
        throw RangeError("Malformed meshlet");
      records.set([c.center.x, c.center.y, c.center.z, c.radius], i * 8);
      words.set([c.first, c.count], i * 8 + 4);
      first += c.count;
    });
    if (first !== indices.length) throw Error("Meshlet index count mismatch");
    const U = GPUBufferUsage;
    this.scene = device.createBuffer({ size: 192, usage: U.UNIFORM | U.COPY_DST });
    this.boxes = device.createBuffer({ size: this.occluders.byteLength, usage: U.STORAGE | U.COPY_DST });
    this.positions = buffer(device, geometry.positions, U.VERTEX);
    this.normals = buffer(device, geometry.normals, U.VERTEX);
    const clusters = buffer(device, records, U.STORAGE),
      source = buffer(device, indices, U.STORAGE);
    this.visibleIndices = device.createBuffer({ size: indices.byteLength, usage: U.STORAGE | U.INDEX | U.COPY_SRC });
    this.indirect = buffer(device, new Uint32Array([0, 1, 0, 0, 0]), U.INDIRECT | U.STORAGE | U.COPY_DST | U.COPY_SRC);
    this.owned = [
      this.scene,
      this.boxes,
      this.positions,
      this.normals,
      clusters,
      source,
      this.visibleIndices,
      this.indirect,
    ];
    const pipelines = pagePipelines(device, target);
    this.compute = pipelines.compute;
    this.render = pipelines.render;
    this.cgroup = group(device, this.compute, [
      this.scene,
      clusters,
      source,
      this.visibleIndices,
      this.indirect,
      this.boxes,
    ]);
    this.rgroup = group(device, this.render, [this.scene]);
  }
  /** Call once per submission after updating the camera matrices. */
  cull(encoder: GPUCommandEncoder, camera: Camera3D, boxes: Environment3D["occluders"] = []) {
    const eye = camera.getWorldPosition(),
      params = this.params,
      n = camera.projection === "orthographic" ? 0 : Math.min(64, boxes.length);
    params.set(camera.viewProjection);
    params.set(frustumPlanes(camera.viewProjection), 16);
    params.set([eye.x, eye.y, eye.z, n, this.tint.x, this.tint.y, this.tint.z, camera.near], 40);
    for (let i = 0; i < n; i++) {
      const { min: a, max: b } = boxes[i];
      this.occluders.set([a.x, a.y, a.z, 0, b.x, b.y, b.z, 0], 8 * i);
    }
    if (n) this.device.queue.writeBuffer(this.boxes, 0, this.occluders, 0, n * 8);
    this.device.queue.writeBuffer(this.scene, 0, params);
    encoder.clearBuffer(this.indirect, 0, 4);
    const pass = encoder.beginComputePass();
    pass.setPipeline(this.compute);
    pass.setBindGroup(0, this.cgroup);
    pass.dispatchWorkgroups(this.count);
    pass.end();
  }
  draw(pass: GPURenderPassEncoder) {
    pass.setPipeline(this.render);
    pass.setBindGroup(0, this.rgroup);
    pass.setVertexBuffer(0, this.positions);
    pass.setVertexBuffer(1, this.normals);
    pass.setIndexBuffer(this.visibleIndices, "uint32");
    pass.drawIndexedIndirect(this.indirect, 0);
  }
  dispose() {
    for (const b of this.owned) b.destroy();
  }
}

const particlesWGSL = `
struct Params {vp:mat4x4f,right:vec4f,up:vec4f,origin:vec4f,speed:vec4f,gravity:vec4f,color:vec4f}
struct Particle { pos:vec4f, velocity:vec4f }
@group(0) @binding(0) var<uniform> u:Params;
fn hash(i:u32)->f32{
 var x=i;
 x=(x^(x>>16u))*0x7feb352du;
 x=(x^(x>>15u))*0x846ca68bu;
 return f32(x^(x>>16u))/4294967296.;
}
`;
const simulateWGSL =
  particlesWGSL +
  `
@group(0) @binding(1) var<storage,read_write> pool:array<Particle>;
@compute @workgroup_size(64)
fn simulate(@builtin(global_invocation_id) id:vec3u){
 if(id.x>=arrayLength(&pool)){return;}
 var s=pool[id.x];
 var dt=u.gravity.w;
 if(s.pos.w<=dt){
   let seed=id.x+u32(s.velocity.w)*65537u;
   let jitter=vec3f(hash(seed+71u),hash(seed+137u),hash(seed+209u))*2.-1.;
   dt=select(dt-s.pos.w,hash(seed+371u)*u.speed.w,s.velocity.w==0.);
   s.pos=vec4f(u.origin.xyz,u.speed.w);
   s.velocity=vec4f(u.speed.xyz+u.origin.w*jitter,s.velocity.w+1.);
 }
 s.pos=vec4f(s.pos.xyz+dt*(s.velocity.xyz+.5*dt*u.gravity.xyz),s.pos.w-dt);
 s.velocity=vec4f(s.velocity.xyz+dt*u.gravity.xyz,s.velocity.w);
 pool[id.x]=s;
}
`;
const sparkWGSL =
  particlesWGSL +
  `
@group(0) @binding(1) var<storage,read> pool:array<Particle>;
struct Out{@builtin(position) pos:vec4f,@location(0) uv:vec2f,@location(1) fade:f32}
@vertex fn vertex(@builtin(vertex_index) i:u32,@builtin(instance_index) index:u32)->Out{
 let uv=array<vec2f,6>(vec2f(-1.,-1.),vec2f(1.,-1.),vec2f(1.,1.),vec2f(-1.,-1.),vec2f(1.,1.),vec2f(-1.,1.))[i];
 let p=pool[index].pos;
 let a=clamp(p.w/u.speed.w,0.,1.);
 let c=u.vp*vec4f(p.xyz+u.color.w*(uv.x*u.right.xyz+uv.y*u.up.xyz),1.);
 return Out(vec4f(c.xy,(c.z+c.w)*.5,c.w),uv,4.*a*(1.-a));
}
@fragment fn fragment(in:Out)->@location(0) vec4f{
 let glow=max(0.,1.-dot(in.uv,in.uv));
 return vec4f(u.color.rgb*glow*glow*in.fade,0.);
}
`;

/** Continuously emitting GPU simulation and camera-facing additive quads. */
export class GPUParticles3D {
  readonly origin = new Vec3();
  readonly velocity = new Vec3(0, 1.8, 0);
  readonly acceleration = new Vec3(0, -1, 0);
  readonly color = new Vec3(0.9, 0.48, 0.12);
  size = 0.035;
  lifetime = 2;
  spread = 0.55;
  readonly state: GPUBuffer;
  private readonly params = new Float32Array(40);
  private readonly uniform: GPUBuffer;
  private readonly compute: GPUComputePipeline;
  private readonly render: GPURenderPipeline;
  private readonly cgroup: GPUBindGroup;
  private readonly rgroup: GPUBindGroup;
  constructor(
    private device: GPUDevice,
    readonly count: number,
    target: ComputeTarget3D,
  ) {
    if (
      !Number.isInteger(count) ||
      count <= 0 ||
      Math.ceil(count / 64) > device.limits.maxComputeWorkgroupsPerDimension ||
      count * 32 > device.limits.maxStorageBufferBindingSize
    )
      throw RangeError("Invalid WebGPU particle count");
    const U = GPUBufferUsage;
    this.state = device.createBuffer({ size: count * 32, usage: U.STORAGE | U.COPY_SRC });
    this.uniform = device.createBuffer({ size: 160, usage: U.UNIFORM | U.COPY_DST });
    this.compute = device.createComputePipeline({
      layout: "auto",
      compute: { module: device.createShaderModule({ code: simulateWGSL }), entryPoint: "simulate" },
    });
    const module = device.createShaderModule({ code: sparkWGSL });
    this.render = device.createRenderPipeline({
      layout: "auto",
      vertex: { module, entryPoint: "vertex" },
      fragment: {
        module,
        entryPoint: "fragment",
        targets: [
          {
            format: target.format,
            blend: { color: { srcFactor: "one", dstFactor: "one" }, alpha: { srcFactor: "zero", dstFactor: "one" } },
          },
        ],
      },
      depthStencil: {
        format: target.depthFormat ?? "depth24plus",
        depthWriteEnabled: false,
        depthCompare: "less-equal",
      },
    });
    this.cgroup = group(device, this.compute, [this.uniform, this.state]);
    this.rgroup = group(device, this.render, [this.uniform, this.state]);
  }
  simulate(encoder: GPUCommandEncoder, camera: Camera3D, dt: number) {
    if (
      dt < 0 ||
      this.lifetime <= 0 ||
      this.spread < 0 ||
      this.size <= 0 ||
      !Number.isFinite(
        dt +
          this.lifetime +
          this.size +
          this.spread +
          this.velocity.length +
          this.acceleration.length +
          this.color.length +
          this.origin.length,
      )
    )
      throw RangeError("Invalid WebGPU particle parameters");
    const m = camera.worldMatrix,
      p = this.params;
    p.set(camera.viewProjection);
    p.set(m.subarray(0, 8), 16);
    const put = (offset: number, v: Vec3, w: number) => p.set([v.x, v.y, v.z, w], offset);
    put(24, this.origin, this.spread);
    put(28, this.velocity, this.lifetime);
    put(32, this.acceleration, Math.min(dt, this.lifetime));
    put(36, this.color, this.size);
    this.device.queue.writeBuffer(this.uniform, 0, p);
    const pass = encoder.beginComputePass();
    pass.setPipeline(this.compute);
    pass.setBindGroup(0, this.cgroup);
    pass.dispatchWorkgroups(Math.ceil(this.count / 64));
    pass.end();
  }
  draw(pass: GPURenderPassEncoder) {
    pass.setPipeline(this.render);
    pass.setBindGroup(0, this.rgroup);
    pass.draw(6, this.count);
  }
  dispose() {
    this.state.destroy();
    this.uniform.destroy();
  }
}

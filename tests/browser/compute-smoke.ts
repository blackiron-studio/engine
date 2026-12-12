import {
  Camera3D,
  Geometry3D,
  Vec3,
  buildMeshlets3D,
  visibleMeshlets3D,
  GPUPage3D,
  GPUParticles3D,
  requestComputeDevice3D,
} from "../../src/three/index.ts";
async function probe() {
  const device = await requestComputeDevice3D();
  if (!device) throw Error("No WebGPU device available");
  device.pushErrorScope("validation");
  const target = { format: "rgba8unorm" as const };
  const camera = new Camera3D();
  camera.position.set(0, 0, 6);
  camera.lookAt(0, 0, 0);
  camera.updateMatrices(1);
  const set = buildMeshlets3D(Geometry3D.sphere(1, 64, 32));
  const page = new GPUPage3D(device, set, target);
  const particles = new GPUParticles3D(device, 2049, target);
  particles.origin.set(1.55, 0, 0);
  particles.size = 0.055;
  const color = device.createTexture({
    size: [128, 128],
    format: target.format,
    usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC,
  });
  const depth = device.createTexture({
    size: [128, 128],
    format: "depth24plus",
    usage: GPUTextureUsage.RENDER_ATTACHMENT,
  });
  const out = device.createBuffer({ size: 256 + 128 * 512, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
  const box = (x: number) => ({ min: new Vec3(-3, -3, 2), max: new Vec3(x, 3, 2.4) });
  const runs = [];
  for (const boxes of [[], [box(0)], [box(3)], []]) {
    const encoder = device.createCommandEncoder();
    page.cull(encoder, camera, boxes);
    particles.simulate(encoder, camera, 0.016);
    const p = encoder.beginRenderPass({
      colorAttachments: [{ view: color.createView(), loadOp: "clear", storeOp: "store", clearValue: [0, 0, 0, 1] }],
      depthStencilAttachment: {
        view: depth.createView(),
        depthLoadOp: "clear",
        depthClearValue: 1,
        depthStoreOp: "discard",
      },
    });
    page.draw(p);
    particles.draw(p);
    p.end();
    encoder.copyBufferToBuffer(page.indirect, 0, out, 0, 20);
    encoder.copyBufferToBuffer(particles.state, 2048 * 32, out, 32, 32);
    encoder.copyTextureToBuffer({ texture: color }, { buffer: out, offset: 256, bytesPerRow: 512 }, [128, 128]);
    device.queue.submit([encoder.finish()]);
    const err = await device.popErrorScope();
    if (err) throw Error(err.message);
    device.pushErrorScope("validation");
    await out.mapAsync(GPUMapMode.READ);
    const bytes = out.getMappedRange(),
      drawn = new Uint32Array(bytes)[0];
    const state = new Float32Array(bytes, 32, 8),
      y = state[1];
    const lit = new Uint8Array(bytes, 256).reduce((sum, v, i) => sum + Number(i % 4 === 0 && v > 0), 0);
    const center = new Uint8Array(bytes, 256)[(64 * 128 + 64) * 4];
    const reference = visibleMeshlets3D(set, camera, boxes).reduce((a, c) => a + c.count, 0);
    if (!state.every(Number.isFinite) || state[3] <= 0 || reference !== drawn || !lit || (!boxes.length && !center))
      throw Error(JSON.stringify({ reference, drawn, lit, center, state: [...state] }));
    runs.push({ drawn, y, lit, center });
    out.unmap();
  }
  if (
    runs[0].drawn !== set.indices.length ||
    runs[1].drawn >= runs[0].drawn ||
    !runs[1].drawn ||
    runs[2].drawn ||
    runs[2].center ||
    runs[0].y === runs[1].y ||
    runs[3].drawn !== runs[0].drawn
  )
    throw Error(JSON.stringify(runs));
  const error = await device.popErrorScope();
  if (error) throw Error(error.message);
  const driver = device.adapterInfo.vendor;
  page.dispose();
  particles.dispose();
  color.destroy();
  depth.destroy();
  out.destroy();
  device.destroy();
  return { driver, meshlets: set.clusters.length, particles: particles.count, runs };
}
probe()
  .catch((e) => ({ error: String(e) }))
  .then((report) => fetch("/result", { method: "POST", body: JSON.stringify(report) }));

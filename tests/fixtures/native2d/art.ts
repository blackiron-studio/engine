import { assetGroup, defineSprite, type Painter } from "@blackiron-studio/engine/art";

const fill = (p: Painter, at: (x: number, y: number) => number[]) => {
  for (let y = 0; y < p.height; y++) for (let x = 0; x < p.width; x++) p.data.set(at(x, y), (y * p.width + x) * 4);
};
/** A dome that bulges toward the viewer: lit from one side it is bright there. */
const dome = (normals: boolean) => (p: Painter) => fill(p, (x, y) => {
  const u = (x + 0.5) / 32 - 1, v = (y + 0.5) / 32 - 1, r = u * u + v * v;
  if (r > 0.95) return [0, 0, 0, 0];
  return normals ? [u * 127.5 + 127.5, -v * 127.5 + 127.5, Math.sqrt(1 - r) * 127.5 + 127.5, 255] : [200, 200, 200, 255];
});

defineSprite("main", { w: 40, h: 40 }, (p) => p.clear("#20c040"));
for (const [level, pixel, smooth] of [["one", "#ff0000", "#a02020"], ["two", "#0000ff", "#2040a0"]] as const) {
  assetGroup(level, () => {
    defineSprite(`${level}.pixel`, { w: 40, h: 40 }, (p) => p.clear(pixel));
    defineSprite(`${level}.smooth`, { w: 40, h: 40, smooth: true }, (p) => p.clear(smooth));
    defineSprite(`${level}.dome`, { w: 64, h: 64, normal: dome(true) }, dome(false));
    defineSprite(`${level}.ball`, { w: 64, h: 64, smooth: true, normal: dome(true) }, dome(false));
    defineSprite(`${level}.weave`, { w: 256, h: 256, smooth: true }, (p) => fill(p, (x, y) => { const v = (x * 7 + y * 3) % 11 < 5 ? 230 : 25; return [v, v, v, 255]; }));
  });
}

// The grade both scenes share: cool night, warm lamps, highlights that bloom. The light pass can
// only dim what is painted, so brightness gives back what the ambient light takes.

import type { Scene } from "@blackiron-studio/engine/scene";

export const ZOOM = 1.6;

let table: Uint8Array | null = null;
/** Lifted blue shadows and a warm shoulder, as a 256-entry curve for each channel. */
function curve(): Uint8Array {
  if (table) return table;
  table = new Uint8Array(768);
  for (let i = 0; i < 256; i++) {
    const t = i / 255, s = t * t * (3 - 2 * t), k = t * 0.62 + s * 0.38, dark = (1 - t) ** 3;
    table[i * 3] = Math.min(255, 255 * (k * 1.015 + dark * 0.006));
    table[i * 3 + 1] = Math.min(255, 255 * (k * 1.0 + dark * 0.012));
    table[i * 3 + 2] = Math.min(255, 255 * (k * 0.975 + dark * 0.036));
  }
  return table;
}

export function grade(scene: Scene): void {
  scene.background = 0x0b121b;
  Object.assign(scene.post, { bloom: 0.42, bloomThreshold: 0.8, bloomPasses: 2, vignette: 0.34, brightness: 1.5, saturation: 1.08, contrast: 1, lut: curve() });
}

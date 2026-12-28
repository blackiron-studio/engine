// The yard's art, painted once for every test file. It registers its sprites when first
// imported, which happens once per run: a file that cleared the registry and imported it again
// would find nothing, so whichever file comes second takes this atlas.

import { type Atlas, bakeAtlas, resetSpriteRegistry } from "@blackiron-studio/engine/art";

let painted: Promise<Atlas> | null = null;

export function yardAtlas(): Promise<Atlas> {
  return (painted ??= (async () => {
    // Clear what other tests left first.
    resetSpriteRegistry();
    await import("../src/scenes/play.ts");
    await import("../src/scenes/title.ts");
    await import("../src/main.ts");
    return bakeAtlas();
  })());
}

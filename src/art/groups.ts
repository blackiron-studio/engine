// Loading groups. Art defined inside `assetGroup("level-2", () => { … })` stays out of the
// atlas the game boots with: it is painted or fetched when `app.loadArt("level-2")` asks for
// it, on texture sheets of its own, and its memory is given back by `app.unloadArt`.

let current = "";
const known = new Set<string>();

/**
 * Define art that is loaded on demand. Every sprite, image, sheet, sprite set, rig and tile set
 * defined inside `define` belongs to the group. Animations and other names defined in code are
 * available at once; only the pixels wait.
 */
export function assetGroup(name: string, define: () => void): void {
  // The name becomes part of a file name in a build.
  if (!/^[a-z0-9][a-z0-9_-]*$/i.test(name)) throw new RangeError(`Art group "${name}" must be letters, digits, "-" and "_"`);
  const before = current;
  current = name;
  known.add(name);
  try {
    const result = define() as unknown;
    // Work after the first await would run once the group is closed, and land in the main atlas.
    if (result && typeof (result as Promise<unknown>).then === "function") throw new TypeError(`assetGroup("${name}") must define its art synchronously; import modules before calling it`);
  } finally {
    current = before;
  }
}

/** The group definitions belong to right now; "" is the main atlas. */
export const currentAssetGroup = (): string => current;

/** Every group defined so far, in order. */
export const assetGroupNames = (): string[] => [...known];

export const isAssetGroup = (name: string): boolean => known.has(name);

export function resetAssetGroups(): void {
  known.clear();
  current = "";
}

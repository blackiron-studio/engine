// The shell pieces the scenes share: settings and the save slot, created in main.ts.

import type { SaveSlots, Settings } from "@blackiron-studio/engine/shell";
import type { YardSave } from "./yard.ts";

export const UI_FONT = { family: "Chakra Petch", size: 16, weight: 600 } as const;

export interface Progress {
  yard: YardSave | null;
  cleared: number;
}

export const shell: { settings: Settings | null; saves: SaveSlots<Progress> | null } = { settings: null, saves: null };

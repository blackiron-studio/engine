import { createStore } from "@blackiron-studio/engine/save";

export interface SaveData {
  best: number;
  dawns: number;
  muted: boolean;
}

export const saves = createStore<SaveData>({
  key: "knight-vigil",
  version: 1,
  initial: () => ({ best: 0, dawns: 0, muted: false }),
  validate: (d): d is SaveData => typeof d === "object" && d !== null && typeof (d as SaveData).best === "number",
});

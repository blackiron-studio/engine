import { test, expect } from "bun:test";
import { NavigationGrid3D, Vec3 } from "../src/three/index.ts";

test("navigation reports budget, height discontinuities and invalid cells separately", () => {
  const a = new Vec3(0.5, 0, 0.5),
    b = new Vec3(95.5, 0, 0.5);
  const wall = new NavigationGrid3D(96, 96, 1, 0, 0, (x, z) => (Math.floor(x) === 48 && z < 95 ? null : 0));
  expect(wall.search(a, b).status).toBe("exhausted");
  expect(wall.search(a, b, 9216).path).toHaveLength(286);
  expect(wall.search(b, a, 9216).path).toHaveLength(286);
  expect(wall.search(a, a, 1).status).toBe("found");
  expect(wall.search(a, new Vec3(48, 0, 1)).status).toBe("invalid");
  const cliff = new NavigationGrid3D(96, 2, 1, 0, 0, (x) => (x < 50 ? 0 : 1));
  expect(cliff.search(a, b).status).toBe("unreachable");
});

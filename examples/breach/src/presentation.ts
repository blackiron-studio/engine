// Puts the station, its lights, the guns and the drones into the scene. The shapes come from
// station.ts, guns.ts and drones.ts, the surfaces from surfaces.ts; this file gives each finish its
// material, hangs the lamps and moves the few parts that move.

import {
  Geometry3D,
  Material3D,
  Mesh3D,
  Node3D,
  PointLight3D,
  SpotLight3D,
  Texture3D,
  SkyDome3D,
  Vec3,
  bakeIrradiance,
  computeNormals,
  eulerFromBasis,
  projectDecals,
  type Decal3D,
  type SurfaceTextures,
  type Scene3D,
  type PhysicsBackend3D,
  NavigationGrid3D,
} from "@blackiron-studio/engine/three";
import { RELAYS, SOLIDS } from "./level.ts";
import { type DroneModel, drone as droneModel } from "./drones.ts";
import { DIGITS, HEAT, type HandModel, READOUT, SEGMENTS, leftHand, pulseRifle, rifleBolt, rifleMag, rightHand, scatterPump, scattergun } from "./guns.ts";
import { type Finish, type Model, type V3, boxUV, merge } from "./sculpt.ts";
import { BEACONS, COOL, LAMPS, buildYard, coreRing, relayConsole } from "./station.ts";
import {
  MARKS,
  type Mark,
  bareSurface,
  beamTexture,
  clothSurface,
  concreteSurface,
  deckSurface,
  edgeSurface,
  flareTexture,
  grateSurface,
  hazardSurface,
  letterCell,
  letterTexture,
  macroMap,
  markTexture,
  microSurface,
  panelSurface,
  seaSurface,
  stationProbe,
  stippleSurface,
  stormSky,
  swatchSheet,
} from "./surfaces.ts";

/** Palette shared by the world and the HUD: storm slate, station cyan, relay amber; red is the enemy's. */
export const P = {
  chalk: 0xe9e6da,
  light: 0xd6d2c4,
  steel: 0x9aa8b0,
  dark: 0x1c2831,
  black: 0x070b0f,
  orange: 0xff8a3d,
  amber: 0xffb347,
  cyan: 0x5ff3d8,
  red: 0xff4b3e,
};

/** The red of a drone's eye, deep enough not to wash out to pink when it glows. */
export const HOSTILE = 0xff1a0e;

/** A drone in the scene (see BreachArt.drone). */
export interface DroneVisual {
  root: Node3D;
  rig: Node3D;
  frame: Node3D;
  core: Mesh3D;
  coreScale: V3;
  rotors: { node: Node3D; chunk: Node3D }[];
  chunks: { node: Node3D; center: V3; radius: number }[];
  /** Armour still on, next to go first. */
  armour: { node: Node3D; center: V3; radius: number }[];
  muzzles: V3[];
  eye: V3;
  scale: number;
  /** Its searchlight. */
  lamp: SpotLight3D;
  /** Its pale plating, which flashes when it is hit. */
  hull: Mesh3D[];
  /** Swap the whole model for its separate chunks, to fly apart. */
  breakUp: () => void;
}

/** A first-person gun: its moving parts, its hands and its own glow. */
export interface GunVisual {
  node: Node3D;
  /** The magazine or the pump. */
  part: Node3D;
  bolt: Node3D | null;
  left: Node3D;
  /** Where the support hand rests. */
  hold: V3;
  heat: Material3D;
}

type Look = { skin?: () => SurfaceTextures; color: number; rough: number; metal: number; wet?: number };
/** Scuffed chamfers, by the kind of finish they belong to. */
type Edge = "edgeDark" | "edgeSteel" | "edgePale" | "edgeWarm";
/** What a part is drawn with: a finish of its own, or `trim`, the one material all the small parts share. */
type Slot = Finish | "trim";
/** Every finish: its surface, colour, gloss and metal. */
const LOOKS: Record<Finish | Edge, Look> = {
  edgeDark: { skin: edgeSurface, color: 0x656d74, rough: 0.68, metal: 0.7 },
  edgeSteel: { skin: edgeSurface, color: 0x8b949a, rough: 0.6, metal: 0.8 },
  edgePale: { skin: edgeSurface, color: 0x8a9190, rough: 0.72, metal: 0.3 },
  edgeWarm: { skin: edgeSurface, color: 0xb98a52, rough: 0.72, metal: 0.3 },
  gunmetal: { skin: microSurface, color: 0x434a51, rough: 0.52, metal: 0.8 },
  polymer: { skin: stippleSurface, color: 0x20242a, rough: 0.72, metal: 0.02 },
  ceramic: { skin: microSurface, color: 0x646e6c, rough: 0.74, metal: 0.05 },
  bone: { skin: microSurface, color: 0x685a43, rough: 0.62, metal: 0.08 },
  steel: { skin: microSurface, color: 0xa5adb3, rough: 0.34, metal: 1 },
  rubber: { skin: stippleSurface, color: 0x121417, rough: 0.95, metal: 0 },
  orange: { skin: microSurface, color: 0xd8652a, rough: 0.6, metal: 0.05 },
  void: { color: 0x050607, rough: 1, metal: 0 },
  brass: { skin: microSurface, color: 0xd2a452, rough: 0.34, metal: 1 },
  glove: { skin: clothSurface, color: 0x3d3f3b, rough: 0.95, metal: 0 },
  sleeve: { skin: clothSurface, color: 0x323c3c, rough: 1, metal: 0 },
  leather: { skin: stippleSurface, color: 0x5a3d28, rough: 0.8, metal: 0 },
  shellRed: { skin: stippleSurface, color: 0xa02a20, rough: 0.55, metal: 0 },
  glass: { color: 0x9fd8e0, rough: 0.06, metal: 0 },
  hullLight: { skin: panelSurface, color: 0xb4babb, rough: 0.72, metal: 0.8 },
  hullDark: { skin: microSurface, color: 0x353c43, rough: 0.62, metal: 0.7 },
  armour: { skin: panelSurface, color: 0x929da2, rough: 0.7, metal: 1 },
  armourRed: { skin: microSurface, color: 0xc0392c, rough: 0.6, metal: 0.05 },
  mech: { skin: microSurface, color: 0x5d646a, rough: 0.5, metal: 0.9 },
  sheet: { skin: panelSurface, color: 0x97a2a5, rough: 1, metal: 1 },
  sheetDark: { skin: panelSurface, color: 0x4c565d, rough: 1, metal: 1 },
  sheetTeal: { skin: panelSurface, color: 0x4d7270, rough: 1, metal: 1 },
  sheetOrange: { skin: panelSurface, color: 0xc86a2c, rough: 1, metal: 1 },
  sheetRed: { skin: panelSurface, color: 0x9a3a2c, rough: 1, metal: 1 },
  sheetWhite: { skin: panelSurface, color: 0xc9cdca, rough: 1, metal: 1 },
  girder: { skin: bareSurface, color: 0x626d74, rough: 1, metal: 0.55 },
  bare: { skin: bareSurface, color: 0xb0b8bc, rough: 0.8, metal: 0.85 },
  concrete: { skin: concreteSurface, color: 0xb9bdbd, rough: 1, metal: 1 },
  grate: { skin: grateSurface, color: 0x98a0a4, rough: 1, metal: 0.6, wet: 0.7 },
  hazard: { skin: hazardSurface, color: 0xffffff, rough: 1, metal: 1 },
  yellow: { skin: microSurface, color: 0xc88f1f, rough: 0.8, metal: 0.05 },
  black: { skin: microSurface, color: 0x14181b, rough: 0.8, metal: 0.3 },
  cable: { skin: stippleSurface, color: 0x15181b, rough: 0.7, metal: 0 },
};

/** A quad facing +z, one unit across. */
const quad = () => new Geometry3D([-0.5, 0.5, 0, -0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0], [0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1], [0, 1, 2, 0, 2, 3], [0, 0, 0, 1, 1, 1, 1, 0]);

/** Which chamfer a finish wears. */
const EDGES: Partial<Record<Finish, Edge>> = {
  ceramic: "edgePale", bone: "edgeWarm", steel: "edgeSteel", orange: "edgeWarm", brass: "edgeWarm", shellRed: "edgeWarm",
  sheet: "edgePale", sheetTeal: "edgePale", sheetWhite: "edgePale", sheetOrange: "edgeWarm", sheetRed: "edgeWarm", bare: "edgeSteel", girder: "edgeSteel",
  concrete: "edgePale", grate: "edgeSteel", hazard: "edgeWarm", yellow: "edgeWarm",
};
/**
 * How a model's parts map to materials. Every material is a draw call per area, chunk or gun, and
 * those cost more than the triangles do. So chamfers, cables, rubber and other small parts all take
 * `trim`: one material whose map holds a swatch of each finish.
 */
type Palette = ReadonlySet<Finish>;
const YARD: Palette = new Set(["black", "cable", "sheetWhite", "rubber", "yellow", "orange", "polymer"]);
const PROP: Palette = new Set(["black", "cable", "sheetWhite", "rubber", "yellow", "orange", "polymer", "hazard", "girder", "bare"]);
const GUN: Palette = new Set(["cable", "void", "rubber", "orange", "brass", "shellRed"]);
const HAND: Palette = new Set(["cable", "void", "rubber", "orange", "polymer", "gunmetal", "ceramic", "steel"]);
const DRONE: Palette = new Set(["hullDark", "mech", "steel", "gunmetal", "cable", "armourRed", "rubber"]);

type Built = { g: Geometry3D; slot: Slot | null; color: number }[];
/** Geometry is built once per process and shared by every scene, so a restart does not model the station again. */
const cache = new Map<string, Built>();
const SWATCHES = Object.keys(LOOKS) as (Finish | Edge)[];
const CELLS = [8, Math.ceil(SWATCHES.length / 8)] as const;
/** The swatch sheet for `trim`: colour, gloss and metal of every finish, a little uneven. */
let trim: ReturnType<typeof swatchSheet> | undefined;
const trimSurface = () => (trim ??= swatchSheet(SWATCHES.map((n) => LOOKS[n]), CELLS[0], CELLS[1]));
/** Move a part's texture coordinates onto its swatch, keeping some drift along its length. */
function toSwatch(g: Geometry3D, name: Finish | Edge): Geometry3D {
  const i = SWATCHES.indexOf(name),
    cell = [i % CELLS[0], Math.floor(i / CELLS[0])],
    wave = (v: number) => Math.abs((v - Math.floor(v)) * 2 - 1);
  return new Geometry3D(g.positions, g.normals, g.indices, g.uvs.map((v, k) => (cell[k % 2] + 0.14 + 0.72 * wave(v * 0.63 + (k % 2) * 0.31)) / CELLS[k % 2]));
}
function build(key: string, make: () => Model, palette: Palette): Built {
  let list = cache.get(key);
  if (list && !list.some((p) => p.g.disposed)) return list;
  list = [];
  const m = make(),
    slots = new Map<Slot, Geometry3D[]>(),
    put = (slot: Slot, g: Geometry3D) => {
      const s = slots.get(slot);
      if (s) s.push(g);
      else slots.set(slot, [g]);
    };
  const glows = new Map<number, Geometry3D[]>();
  for (const p of m.parts) {
    const { body, edge } = p.shape.build();
    if (body) palette.has(p.finish) ? put("trim", toSwatch(body, p.finish)) : put(p.finish, body);
    if (edge) put("trim", toSwatch(edge, EDGES[p.finish] ?? "edgeDark"));
  }
  for (const gl of m.glows) {
    const g = gl.shape.buildOne();
    if (g) glows.set(gl.color, [...(glows.get(gl.color) ?? []), g]);
  }
  for (const [slot, g] of slots) list.push({ g: merge(g), slot, color: 0 });
  for (const [color, g] of glows) list.push({ g: merge(g), slot: null, color });
  cache.set(key, list);
  return list;
}
let yard: { area: string; list: Built }[] | undefined;
let droneModels: (DroneModel | undefined)[] = [];
let hands: { left: HandModel; right: HandModel } | undefined;

/** Game-specific art, exclusively constructed with engine geometry/material APIs. */
export class BreachArt {
  readonly cube: Geometry3D;
  readonly sphere: Geometry3D;
  readonly cylinder: Geometry3D;
  readonly quad: Geometry3D;
  private readonly materials = new Map<string, Material3D>();
  private readonly lettering = new Material3D({ map: letterTexture(), alphaMode: "BLEND", roughness: 0.7 });
  private readonly backlit = new Material3D({ map: letterTexture(), alphaMode: "BLEND", shading: "unlit" });
  readonly root: Node3D;
  readonly relays: Node3D[] = [];
  private readonly relayLights: PointLight3D[] = [];
  private readonly relayGlows: Material3D[] = [];
  private readonly relayScreens: Mesh3D[] = [];
  private readonly rings: Node3D[] = [];
  private readonly beacons: Mesh3D[] = [];
  private readonly beams: { mesh: Mesh3D; up: Vec3 }[] = [];
  private readonly flares: Mesh3D[] = [];
  readonly lamps: SpotLight3D[] = [];
  readonly coreLight: PointLight3D;
  private readonly plasma: Mesh3D[] = [];
  private readonly fans: Node3D[] = [];
  private readonly swell: Mesh3D;
  readonly sky: SkyDome3D;
  readonly weaponRoot = new Node3D();
  readonly guns: GunVisual[] = [];
  /** Muzzles and ejection ports in gun space. */
  readonly muzzles: V3[] = [
    [0, 0.012, -0.8],
    [0, 0.022, -0.765],
  ];
  readonly ports: V3[] = [
    [0.03, 0.024, -0.11],
    [0.044, 0.014, -0.12],
  ];
  readonly muzzleLight: PointLight3D;
  /** A faint lamp over the player's shoulder, so the hands and gun read in the dark parts of the deck. */
  readonly fill = new PointLight3D(0xdcebf2, 4.2, 2.4);
  private readonly digits: Mesh3D[] = [];
  private readonly readout: Material3D;
  private shown = -1;

  constructor(
    readonly scene: Scene3D,
    readonly physics: PhysicsBackend3D,
  ) {
    const root = (this.root = scene.world3D),
      env = scene.environment;
    const own = <T extends Geometry3D>(g: T) => scene.resources.own(g);
    this.cube = own(Geometry3D.beveledBox());
    this.sphere = own(Geometry3D.sphere(1, 20, 14));
    this.cylinder = own(Geometry3D.cylinder(1, 1, 24));
    this.quad = own(quad());

    // ------------------------------------------------------------ colliders
    for (const so of SOLIDS)
      physics.createBody({
        type: "fixed",
        position: { x: so.x, y: so.y, z: so.z },
        shape: { kind: "box", halfExtents: [so.w / 2, so.h / 2, so.d / 2] },
      });
    for (const sg of [-1, 1])
      for (const z of [-25, -16, -7, 2, 11, 20])
        physics.createBody({ type: "fixed", position: { x: sg * 13, y: 4, z }, shape: { kind: "box", halfExtents: [0.35, 4, 0.4] } });
    for (const p of RELAYS) physics.createBody({ type: "fixed", position: { x: p.x, y: p.y + 0.6, z: p.z }, shape: { kind: "box", halfExtents: [0.75, 0.6, 0.65] } });

    // ------------------------------------------------------------ deck
    const floor = SOLIDS[0],
      // Dry plate stays rougher than the renderer's cut-off for screen reflections, so only puddles pay for them.
      deckMat = this.surface(deckSurface(), { roughness: 1, metallic: 0.42, wettable: 1 });
    deckMat.detailMap = macroMap();
    deckMat.detailScale = 0.31;
    const slab = Geometry3D.box(floor.w, floor.h, floor.d),
      deck = new Mesh3D(own(new Geometry3D(slab.positions, slab.normals, slab.indices, boxUV(slab.positions, slab.normals, 0.25))), deckMat).setPosition(floor.x, floor.y, floor.z);

    // ------------------------------------------------------------ the static station
    yard ??= [...buildYard().areas.entries()].map(([area, kit]) => ({ area, list: build(`yard/${area}`, () => kit.done(), YARD) }));
    for (const { area, list } of yard)
      for (const p of list) {
        const m = root.add(new Mesh3D(p.g, this.look(p)));
        m.staticShadow = true;
        // The far rigs are out of every lamp's reach.
        m.castShadow = p.slot !== null && area !== "far";
      }
    // The deck follows what stands on it, so its shading is spent only where it shows.
    root.add(deck).staticShadow = true;
    this.decals(deck);

    // Service ramp: the tread is the collider's own mesh.
    const vertices = new Float32Array([-4, 0, 13, -1, 0, 13, -1, 1.2, 8, -4, 1.2, 8]),
      indices = new Uint32Array([0, 1, 2, 0, 2, 3]);
    const ramp = root.add(
      new Mesh3D(own(new Geometry3D(vertices, computeNormals(Array.from(vertices), Array.from(indices)), indices, [-2, 0, -0.5, 0, -0.5, 2.57, -2, 2.57])), this.surface(grateSurface(), { metallic: 0.6, color: 0xa8b0b4, doubleSided: true, wettable: 0.25 })),
    );
    ramp.staticShadow = true;
    physics.createBody({ type: "fixed", shape: { kind: "trimesh", vertices, indices } });
    physics.createBody({ type: "fixed", position: { x: -2.5, y: 0.6, z: 7 }, shape: { kind: "box", halfExtents: [1.5, 0.6, 1] } });

    // ------------------------------------------------------------ reactor core
    const glowing = (color: number, intensity: number, opacity = 1) =>
      new Material3D({ color, emissive: color, emissiveIntensity: intensity * 2.4, shading: "unlit", opacity, alphaMode: opacity < 1 ? "BLEND" : "OPAQUE" });
    const column = (r: number, h: number, m: Material3D) => {
      const c = root.add(new Mesh3D(this.cylinder, m)).setPosition(0, 4.6, -5).setScale(r, h, r);
      c.castShadow = c.receiveShadow = false;
      return c;
    };
    this.plasma.push(column(0.3, 2.85, glowing(0xd8fff6, 1.4)), column(0.52, 2.85, glowing(0x4ff0da, 0.9, 0.42)), column(0.8, 2.85, glowing(0x1fa898, 0.3, 0.2)));
    const glass = column(0.98, 2.8, new Material3D({ color: 0x9fe8ea, roughness: 0.05, metallic: 0, opacity: 0.16, alphaMode: "BLEND" }));
    glass.name = "core-glass";
    for (const y of [3.75, 4.6, 5.45]) {
      const ring = this.mount(root, "core-ring", coreRing, [0, y, -5]);
      this.rings.push(ring);
      // They turn inside the core light's reach: their shadows would redraw it every frame.
      for (const m of ring.findAll(Mesh3D)) m.castShadow = false;
    }
    this.coreLight = root.add(new PointLight3D(0x58f0dc, 130, 13)).setPosition(0, 4.55, -5);
    // Its six shadow maps cost more than the faint spokes they drew: cinematic only.
    this.coreLight.castShadow = env.quality === "cinematic";
    this.coreLight.shadowNear = 1.1;

    // ------------------------------------------------------------ relay consoles
    for (const [i, p] of RELAYS.entries()) {
      const node = root.add(new Node3D()).setPosition(p.x, p.y, p.z);
      this.relays.push(node);
      this.mount(node, "console", relayConsole);
      const lamp = glowing(P.amber, 0.5);
      this.relayGlows.push(lamp);
      const add = (x: number, y: number, z: number, w: number, h: number, d: number) => {
        const m = node.add(new Mesh3D(this.cube, lamp)).setPosition(x, y, z).setScale(w, h, d);
        m.castShadow = false;
        return m;
      };
      // The hoop's inner filament, status strips down both flanks and one pip per relay number.
      const hoop = node.add(new Mesh3D(own(Geometry3D.torus(0.585, 0.014, 40, 6)), lamp)).setPosition(0, 2.42, -0.32);
      hoop.rotation.x = Math.PI / 2;
      hoop.castShadow = false;
      for (const s of [-1, 1]) add(s * 0.735, 0.68, 0.05, 0.02, 0.05, 0.46);
      for (let k = 0; k <= i; k++) add(-0.09 * i + k * 0.18, 0.78, 0.562, 0.09, 0.05, 0.02);
      const screen = this.sign(`RELAY ${i + 1}  OFFLINE`, node, [0, 1.334, 0.158], 1.0, 0.29, P.amber);
      screen.rotation.x = -Math.atan2(0.6, 1);
      this.relayScreens.push(screen);
      this.relayLights.push(node.add(new PointLight3D(P.amber, 18, 5)).setPosition(0, 2.2, 0.7));
    }

    // ------------------------------------------------------------ lamps and their beams
    const beamMat = new Material3D({ map: beamTexture(), shading: "unlit", alphaMode: "BLEND", fog: false, doubleSided: true });
    const flareMat = new Material3D({ map: flareTexture(), shading: "unlit", alphaMode: "BLEND", fog: false, doubleSided: true });
    const flare = (at: V3, size: number, color: number, opacity: number) => {
      const f = root.add(new Mesh3D(this.quad, flareMat)).setPosition(...at).setScale(size);
      f.tint = color;
      f.opacity = opacity;
      f.castShadow = f.receiveShadow = false;
      this.flares.push(f);
      return f;
    };
    const spill: { position: Vec3; color: number; power: number }[] = [{ position: new Vec3(0, 3, -5), color: 0x58f0dc, power: 0.3 }];
    for (const l of LAMPS) {
      const lamp = root.add(new SpotLight3D(l.color, l.power, l.range, l.inner, l.outer)).setPosition(...l.at).aimAt(...l.aim);
      // Only the lamps over the open deck, where drones and people pass, throw shadows.
      lamp.castShadow = l.range >= 12;
      lamp.shadowNear = 0.3;
      this.lamps.push(lamp);
      spill.push({ position: new Vec3(l.aim[0], l.aim[1] + 1, l.aim[2]), color: l.color, power: l.power * 0.0016 });
      const h = Math.hypot(l.at[0] - l.aim[0], l.at[1] - l.aim[1], l.at[2] - l.aim[2]),
        beam = root.add(new Mesh3D(this.quad, beamMat)).setPosition(...([0, 1, 2].map((i) => (l.at[i] + l.aim[i]) / 2) as V3)).setScale(h * 0.95, h, 1);
      // Nearly white: a haze lit by the lamp, not coloured glass.
      beam.tint = l.color === COOL ? 0xc6d6e0 : 0xf0dcbc;
      beam.opacity = l.range < 11.5 && l.range > 10 ? 0.1 : 0.15;
      beam.castShadow = beam.receiveShadow = false;
      this.beams.push({ mesh: beam, up: new Vec3(l.at[0] - l.aim[0], l.at[1] - l.aim[1], l.at[2] - l.aim[2]).normalize() });
      flare([l.at[0], l.at[1] - 0.12, l.at[2] + 0.05], 1.7, l.color === COOL ? 0xe4f0f8 : 0xffe6c0, 0.7).glow = 1.5;
    }
    flare([0, 4.6, -5], 8, 0x58d0c2, 0.3);
    // Low fill for the south wall and the far corners goes into the baked field: a lamp each would be paid for in every pixel near it.
    for (const [x, z, c] of [[0, 22.5, 0xff8a52], [-19.5, 12, 0xffb070], [19.5, 12, 0x9fd0ff], [-11, -27, 0xffa860], [11, -27, 0x9fd0ff], [-3, 16, 0xffc890], [3.5, 9, 0xbfd8e8]] as const) spill.push({ position: new Vec3(x, 2.4, z), color: c, power: 0.42 });
    env.irradiance = bakeIrradiance(96, 34, spill);

    // ------------------------------------------------------------ signs and stencils
    this.sign("RELAY 07", root, [0, 6.45, -31.14], 9.2, 1.35, 0xf4efe0);
    this.sign("ARRAY ROOM  SEALED", root, [0, 4.95, -31.15], 4.6, 0.36, P.amber);
    for (const s of [-1, 1]) {
      this.stencil(s < 0 ? "01" : "02", [s * 13.445, 1.05, 0.0], -s * Math.PI / 2, 1.2, 1.0, 0xe8e6da);
      this.stencil(s < 0 ? "WEST RELAY" : "EAST RELAY", [s * 14.7, 1.2, 1.052], 0, 1.8, 0.26, 0xe8e6da);
      this.stencil(s < 0 ? "GEN 1" : "GEN 2", [s * 8 + 0.18, 1.62, 11.49], 0, 0.8, 0.2, 0xe8e6da);
      this.stencil("DANGER  600 V", [s * 6, 0.68, -18.44], 0, 1.7, 0.2, 0xe0a83a);
      this.stencil(s < 0 ? "SBU 4471-0" : "SBU 2093-6", [s * 10 + 0.72, 2.0, -0.985], 0, 0.95, 0.16, 0xe8e6da);
      this.stencil(s < 0 ? "SBU 4471-0" : "SBU 2093-6", [s * 8.42, 1.95, -3], -s * Math.PI / 2, 1.9, 0.32, 0xe8e6da);
    }
    for (const [ry, dx, dz] of [[0, 0, 2.94], [Math.PI / 2, 2.94, 0], [-Math.PI / 2, -2.94, 0], [Math.PI, 0, -2.94]] as const) this.stencil("07", [dx, 1.36, -5 + dz], ry, 1.7, 1.45, 0xe8e6da);
    this.stencil("AIRLOCK", [0, 3.95, 25.12], Math.PI, 1.9, 0.36, 0xe8e6da);

    // ------------------------------------------------------------ storm glass, sea and sky
    // Unlit: a full-width pane shaded by every lamp would cost more than the wall it stands in.
    const pane = new Material3D({ color: 0x40606c, shading: "unlit", opacity: 0.08, alphaMode: "BLEND", doubleSided: true });
    const window = (x: number, y: number, z: number, w: number, h: number, ry: number) => {
      const g = root.add(new Mesh3D(this.quad, pane)).setPosition(x, y, z).setScale(w, h, 1);
      g.rotation.y = ry;
      g.castShadow = false;
    };
    for (const s of [-1, 1]) {
      window(s * 24.62, 3.4, -3, 57, 4.4, -s * Math.PI / 2);
      window(s * 16.4, 4.2, -31.62, 15.4, 6.1, 0);
    }
    const seaMat = this.surface(seaSurface(), { roughness: 0.9, metallic: 0, color: 0xd6e6ea, wettable: 0 });
    seaMat.water = 0.05;
    // No fog on it: a dark sea under the bright strip of horizon.
    seaMat.fog = false;
    this.swell = root.add(new Mesh3D(own(swellGeometry()), seaMat)).setPosition(0, -9, 0);
    this.swell.castShadow = this.swell.receiveShadow = false;
    for (const [at, r] of BEACONS) {
      const b = root.add(new Mesh3D(this.sphere, this.glow(0xff3b30))).setPosition(...at).setScale(r);
      b.castShadow = false;
      this.beacons.push(b);
    }
    env.reflectionMap = stationProbe();
    // The sky comes last: what the station covers is never shaded twice.
    this.sky = root.add(new SkyDome3D(scene.camera3D, stormSky()));

    // ------------------------------------------------------------ first-person weapons
    this.muzzleLight = new PointLight3D(0xffc070, 0, 6);
    root.add(this.weaponRoot);
    hands ??= { left: leftHand(), right: rightHand() };
    for (const i of [0, 1]) {
      const heat = glowing(HEAT, 0);
      const swap = (n: Node3D) => {
        for (const m of n.findAll(Mesh3D)) if (m.material === this.glow(HEAT)) m.material = heat;
        return n;
      };
      const gun = swap(this.mount(this.weaponRoot, i ? "scattergun" : "rifle", i ? scattergun : pulseRifle, [0, 0, 0], GUN)),
        part = this.mount(gun, i ? "pump" : "mag", i ? scatterPump : rifleMag, [0, 0, 0], GUN),
        bolt = i ? null : this.mount(gun, "bolt", rifleBolt, [0, 0, 0], HAND);
      this.hand(gun, "right", hands.right);
      const left = this.hand(gun, "left", hands.left),
        hold: V3 = i ? [-0.012, -0.022, 0.012] : [0, -0.008, 0.062];
      left.setPosition(...hold);
      gun.visible = i === 0;
      this.guns.push({ node: gun, part, bolt, left, hold, heat });
    }
    // The reflex sight's lens and dot.
    const lens = this.guns[0].node.add(new Mesh3D(this.quad, new Material3D({ color: 0x8fd6e0, roughness: 0.03, metallic: 0, opacity: 0.14, alphaMode: "BLEND", doubleSided: true }))).setPosition(0, 0.0985, -0.084).setScale(0.038, 0.034, 1);
    lens.castShadow = false;
    const dot = this.guns[0].node.add(new Mesh3D(this.quad, flareMat)).setPosition(0, 0.099, -0.0835).setScale(0.012);
    dot.tint = 0xff5a3a;
    dot.glow = 2;
    // Two seven-segment digits on the rifle's flank count its rounds.
    this.readout = glowing(P.cyan, 0.4);
    const panel = this.guns[0].node.add(new Node3D()),
      z = READOUT.dir,
      xl = Math.hypot(z[2], z[0]),
      x: V3 = [z[2] / xl, 0, -z[0] / xl],
      y: V3 = [z[1] * x[2] - z[2] * x[1], z[2] * x[0] - z[0] * x[2], z[0] * x[1] - z[1] * x[0]];
    panel.setPosition(READOUT.at[0] + z[0] * 0.008, READOUT.at[1] + z[1] * 0.008, READOUT.at[2] + z[2] * 0.008);
    eulerFromBasis([...x, ...y, ...z], panel.rotation);
    for (let d = 0; d < 2; d++)
      for (const [sx, sy, w, h] of SEGMENTS) {
        const m = panel.add(new Mesh3D(this.cube, this.readout)).setPosition((d - 0.5) * 0.0165 + sx * 0.0135, sy * 0.0135, 0).setScale(w * 0.0135, h * 0.0135, 0.0004);
        this.digits.push(m);
      }
    this.weaponRoot.add(this.muzzleLight);
    this.weaponRoot.add(this.fill).setPosition(-0.5, 0.45, -0.65);
    for (const m of this.weaponRoot.findAll(Mesh3D)) {
      m.renderLayer = "viewmodel";
      m.castShadow = m.receiveShadow = false;
      m.frustumCulled = false;
    }
  }

  private surface(t: Omit<SurfaceTextures, "normalMap"> & Partial<SurfaceTextures>, o: ConstructorParameters<typeof Material3D>[0] = {}): Material3D {
    return new Material3D({ ...t.material, map: t.map, normalMap: t.normalMap, metallicRoughnessMap: t.metallicRoughnessMap, ...o });
  }
  private look(p: { slot: Slot | null; color: number }): Material3D {
    return p.slot === null ? this.glow(p.color) : this.finish(p.slot);
  }
  /** The surface material of a finish. */
  finish(name: Slot): Material3D {
    let m = this.materials.get(name);
    if (!m) {
      if (name === "trim") m = this.surface(trimSurface());
      else {
        const l = LOOKS[name],
          o = { color: l.color, roughness: l.rough, metallic: l.metal, wettable: l.wet ?? 0 };
        m = l.skin ? this.surface(l.skin(), o) : new Material3D(o);
      }
      this.materials.set(name, m);
    }
    return m;
  }
  /** An unlit accent that feeds bloom. */
  glow(color: number): Material3D {
    const key = `glow/${color}`;
    let m = this.materials.get(key);
    if (!m) this.materials.set(key, (m = new Material3D({ color, shading: "unlit", emissive: color, emissiveIntensity: color === HOSTILE ? 0.4 : 0.9 })));
    return m;
  }
  /** A plain paint, for scraps and scorched parts. */
  plain(color: number, roughness: number, metallic: number): Material3D {
    const key = `plain/${color}/${roughness}/${metallic}`;
    let m = this.materials.get(key);
    if (!m) this.materials.set(key, (m = new Material3D({ color, roughness, metallic })));
    return m;
  }
  /** Put a model in `parent`. Its geometry is built on first use and shared. */
  mount(parent: Node3D, key: string, make: () => Model, at: V3 = [0, 0, 0], palette: Palette = PROP): Node3D {
    const node = parent.add(new Node3D()).setPosition(...at);
    for (const p of build(key, make, palette)) {
      const m = node.add(new Mesh3D(p.g, this.look(p)));
      if (p.slot === null) m.castShadow = false;
    }
    return node;
  }
  private hand(gun: Node3D, side: string, h: HandModel): Node3D {
    const node = this.mount(gun, `hand/${side}`, () => h.hard, [0, 0, 0], HAND);
    node.add(new Mesh3D(h.glove, this.finish("glove")));
    node.add(new Mesh3D(h.sleeve, this.finish("sleeve")));
    return node;
  }

  /** Paint, spills and tyre marks on the deck, and the big stencils. */
  private decals(deck: Mesh3D): void {
    const marks: Partial<Record<Mark, Decal3D[]>> = {};
    let seed = 9;
    const r = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
    const put = (m: Mark, x: number, z: number, w: number, h: number, angle = 0) => {
      (marks[m] ??= []).push({ center: new Vec3(x, 0, z), width: w, height: h, depth: 0.12, angle, offset: 0.004 + MARKS.indexOf(m) * 0.0006 });
    };
    for (const s of [-1, 1]) for (const z of [14.6, 1.8, -10.6]) put("arrow", s * 3.7, z, 0.9, 1.7, 0);
    put("bars", 0, 22.6, 5.2, 1.5);
    put("ring", 0, 13.2, 4.6, 4.6);
    for (const [x, z] of [[8.6, 8.0], [-9.8, 12.6], [6.8, -5.6], [-7.6, -1.2], [1.4, -18.4], [-4.4, -22.6], [9.2, -14], [-9.6, -16.4]]) put("oil", x, z, 1.6 + r() * 1.7, 1.4 + r() * 1.5, r() * 6);
    for (let i = 0; i < 9; i++) put("tyre", (i % 2 ? 1 : -1) * (7.4 + r() * 2.6), 20 - i * 5.6, 1.5, 4.4, (r() - 0.5) * 0.7);
    for (let i = 0; i < 14; i++) put("rust", (r() - 0.5) * 44, 24 - r() * 54, 0.7 + r() * 1.1, 0.6 + r() * 1.2, r() * 6);
    for (let i = 0; i < 16; i++) put("scuff", (r() - 0.5) * 24, 22 - r() * 50, 1.4 + r() * 1.6, 1 + r(), r() * 6);
    // All of them in one mesh: each mark's corners are moved to its cell of the sheet.
    const all: Geometry3D[] = [];
    for (const [m, list] of Object.entries(marks) as [Mark, Decal3D[]][]) {
      const g = projectDecals(deck, list),
        i = MARKS.indexOf(m);
      if (g) all.push(new Geometry3D(g.positions, g.normals, g.indices, g.uvs.map((v, k) => (k % 2 ? (Math.floor(i / 4) + v) / 2 : ((i % 4) + v) / 4))));
    }
    this.root.add(new Mesh3D(this.scene.resources.own(merge(all)), new Material3D({ map: markTexture(), alphaMode: "BLEND", roughness: 0.6, wettable: 1 }))).castShadow = false;
    const words: Geometry3D[] = [];
    for (const [text, x, z, w, h] of [["07", 0, 13.2, 2.7, 1.9], ["DECK A", -9.2, 17.6, 2.6, 0.6], ["DECK B", 9.2, 17.6, 2.6, 0.6], ["KEEP CLEAR", 0, -21.9, 3.0, 0.42]] as const) {
      const g = projectDecals(deck, [{ center: new Vec3(x, 0, z), width: w, height: h, depth: 0.12, offset: 0.0095 }]),
        [u, v, cw, ch] = letterCell(text);
      // A projected mark runs its u to the west: turn the letters round.
      if (g) words.push(new Geometry3D(g.positions, g.normals, g.indices, g.uvs.map((t, k) => (k % 2 ? v + t * ch : u + (1 - t) * cw))));
    }
    this.root.add(new Mesh3D(this.scene.resources.own(merge(words)), new Material3D({ map: letterTexture(), color: 0xb98a2c, alphaMode: "BLEND", roughness: 0.65, wettable: 1 }))).castShadow = false;
  }
  /** Painted lettering on a face turned `ry` about y. All of it shares one sheet, so it draws together. */
  private stencil(text: string, at: V3, ry: number, w: number, h: number, color: number): void {
    const m = this.root.add(new Mesh3D(this.quad, this.lettering)).setPosition(...at).setScale(w, h, 1);
    m.uvRect.splice(0, 4, ...letterCell(text));
    m.tint = color;
    m.rotation.y = ry;
    m.castShadow = false;
  }
  /** Backlit lettering. */
  private sign(text: string, parent: Node3D, at: V3, w: number, h: number, color: number): Mesh3D {
    const m = parent.add(new Mesh3D(this.quad, this.backlit)).setPosition(...at).setScale(w, h, 1);
    m.uvRect.splice(0, 4, ...letterCell(text));
    m.tint = color;
    m.glow = 0.8;
    m.castShadow = false;
    return m;
  }

  /** A relay coming back online: its filament, strips, screen and light go from amber to cyan. */
  activateRelay(i: number): void {
    const g = this.relayGlows[i];
    g.color = g.emissive = P.cyan;
    g.emissiveIntensity = 1.5;
    this.relayScreens[i].uvRect.splice(0, 4, ...letterCell(`RELAY ${i + 1}  ONLINE`));
    this.relayScreens[i].tint = P.cyan;
    this.relayLights[i].color = P.cyan;
    this.relayLights[i].intensity = 26;
  }

  /** The station's slow movement: the core, the sea, beacons, lamp flares turned to the eye. */
  animate(time: number, online: number, eye: Readonly<Vec3>): void {
    this.scene.environment.windTime = time;
    const pulse = 0.5 + 0.5 * Math.sin(time * 2.3) * Math.sin(time * 1.1 + 2);
    for (const [i, r] of this.rings.entries()) r.rotation.y = time * (0.35 + online * 0.5) * (i % 2 ? -1 : 1);
    this.plasma[1].setScale(0.5 + pulse * 0.05, 2.85, 0.5 + pulse * 0.05);
    this.plasma[2].setScale(0.8 + Math.sin(time * 3.7) * 0.03, 2.85, 0.8 + Math.sin(time * 3.7) * 0.03);
    this.coreLight.intensity = 108 + pulse * 24 + online * 16;
    this.swell.position.x = -((time * 4.2) % 120);
    const on = Math.sin(time * 3.1) > 0.55;
    for (const b of this.beacons) b.visible = on;
    // A beam keeps its lamp's line and turns about it to face the eye.
    for (const { mesh, up } of this.beams) {
      const x = up.clone().cross(new Vec3(eye.x - mesh.position.x, eye.y - mesh.position.y, eye.z - mesh.position.z)).normalize(),
        z = x.clone().cross(up);
      eulerFromBasis([x.x, x.y, x.z, up.x, up.y, up.z, z.x, z.y, z.z], mesh.rotation);
    }
    for (const f of this.flares) {
      const dx = eye.x - f.position.x,
        dy = eye.y - f.position.y,
        dz = eye.z - f.position.z;
      f.rotation.set(0, 0, 0);
      // Yaw then pitch, as an XYZ Euler.
      const l = Math.hypot(dx, dy, dz) || 1,
        h = Math.hypot(dx, dz) || 1,
        zx = dx / l,
        zy = dy / l,
        zz = dz / l;
      eulerFromBasis([dz / h, 0, -dx / h, (-zy * dx) / h, h / l, (-zy * dz) / h, zx, zy, zz], f.rotation);
    }
    for (const fan of this.fans) fan.rotation.y = time * 9;
  }
  /** Show `n` rounds on the rifle's read-out, red when it is nearly dry. */
  showAmmo(n: number, low: boolean): void {
    if (n === this.shown) return;
    this.shown = n;
    for (let d = 0; d < 2; d++) {
      const bits = DIGITS[d ? n % 10 : Math.floor(n / 10) % 10];
      for (let s = 0; s < 7; s++) this.digits[d * 7 + s].visible = !!(bits & (1 << s));
    }
    this.readout.color = this.readout.emissive = low ? P.red : P.cyan;
  }

  /**
   * A drone: a root that the game places and turns, a `rig` under it for banking and recoil, and
   * the modelled body in chunks, each a node at its tumbling centre. The blades spin in each duct and
   * the eye glows (`core`). Armour chunks come off as it is hurt.
   */
  drone(heavy: boolean): DroneVisual {
    const dm = (droneModels[heavy ? 1 : 0] ??= droneModel(heavy)),
      id = heavy ? "bulwark" : "wasp";
    const root = this.root.add(new Node3D()),
      rig = root.add(new Node3D()),
      scale = heavy ? 1.14 : 1,
      frame = rig.add(new Node3D()).setScale(scale);
    // In one piece it draws as one model plus its armour; the separate chunks wait for the end.
    const whole = this.mount(frame, `${id}/whole`, () => ({ parts: dm.chunks.flatMap((c, i) => (dm.armour.includes(i) ? [] : c.model.parts)), glows: dm.chunks.flatMap((c, i) => (dm.armour.includes(i) ? [] : c.model.glows)) }), [0, 0, 0], DRONE),
      hidden: Node3D[] = [];
    const chunks = dm.chunks.map((c, i) => {
      const node = frame.add(new Node3D()).setPosition(...c.center),
        body = this.mount(node, `${id}/${i}`, () => c.model, [-c.center[0], -c.center[1], -c.center[2]], DRONE);
      for (const m of body.findAll(Mesh3D)) m.castShadow = false;
      if (!dm.armour.includes(i)) {
        body.visible = false;
        hidden.push(body);
      }
      return { node, center: c.center, radius: c.radius * scale };
    });
    const breakUp = () => {
      whole.visible = false;
      for (const n of hidden) n.visible = true;
    };
    // Rotors, the eye and the lights ride on the chunk nearest them.
    const solid = chunks.filter((_, i) => !dm.armour.includes(i)),
      near = (p: V3) => solid.reduce((a, b) => (Math.hypot(p[0] - b.center[0], p[1] - b.center[1], p[2] - b.center[2]) < Math.hypot(p[0] - a.center[0], p[1] - a.center[1], p[2] - a.center[2]) ? b : a));
    const local = (p: V3, c: (typeof chunks)[number]): V3 => [p[0] - c.center[0], p[1] - c.center[1], p[2] - c.center[2]];
    const rotors = dm.ducts.map(({ at, scale: s }) => {
      const c = near(at),
        node = this.mount(c.node, `${id}/blades`, () => dm.blades, local(at, c), DRONE).setScale(s, 1, s);
      for (const m of node.findAll(Mesh3D)) m.castShadow = false;
      return { node, chunk: c.node };
    });
    const ec = near(dm.eye.at),
      ball = (parent: Node3D, at: V3, scale3: V3) => {
        const m = parent.add(new Mesh3D(this.sphere, this.glow(HOSTILE))).setPosition(...at).setScale(...scale3);
        m.castShadow = false;
        return m;
      };
    const core = ball(ec.node, local(dm.eye.at, ec), dm.eye.scale);
    // A hot pupil inside the red lens.
    const pupil = core.add(new Mesh3D(this.sphere, this.glow(0xff7a48))).setPosition(0, 0, -0.7).setScale(0.27, 0.27, 0.36);
    pupil.castShadow = false;
    for (const l of dm.lights) {
      const c = near(l);
      ball(c.node, local(l, c), [0.026, 0.026, 0.026]);
    }
    const lamp = frame.add(new SpotLight3D(0xff6a50, 34, 6, 14, 40)).setPosition(dm.eye.at[0], dm.eye.at[1], dm.eye.at[2] - 0.1);
    lamp.direction.set(0, -0.36, -1);
    const paint = this.finish(heavy ? "armour" : "hullLight"),
      hull = frame.findAll(Mesh3D).filter((m) => m.material === paint);
    for (const m of hull) m.glow = 0.28;
    return { root, rig, frame, core, coreScale: dm.eye.scale, rotors, chunks: solid, armour: dm.armour.map((i) => chunks[i]), muzzles: dm.muzzles, eye: dm.eye.at, scale, lamp, hull, breakUp };
  }
  /** A spent casing (rifle) or shotgun shell, about to be thrown out of the port. */
  casing(shell: boolean): Node3D {
    const n = new Node3D();
    const add = (y: number, r: number, h: number, m: Material3D) => {
      const c = n.add(new Mesh3D(this.cylinder, m)).setPosition(0, y, 0).setScale(r, h, r);
      c.castShadow = false;
    };
    if (shell) {
      add(0.007, 0.0125, 0.05, this.finish("shellRed"));
      add(-0.024, 0.0135, 0.014, this.finish("brass"));
    } else {
      add(0, 0.0065, 0.03, this.finish("brass"));
      add(0.017, 0.0045, 0.006, this.finish("brass"));
    }
    return n;
  }
  /** Geometry the scene will need that is not in it yet, for the warm-up. */
  spares(): Geometry3D[] {
    const out: Geometry3D[] = [];
    for (const heavy of [false, true]) {
      const d = this.drone(heavy);
      for (const m of d.root.findAll(Mesh3D)) out.push(m.geometry);
      d.root.destroy();
    }
    return out;
  }
  navigation(): NavigationGrid3D {
    return new NavigationGrid3D(48, 56, 1, -24, -31, (x, z) => {
      for (const s of SOLIDS)
        if (s.kind !== "floor" && Math.abs(x - s.x) < s.w / 2 + 0.8 && Math.abs(z - s.z) < s.d / 2 + 0.8) return null;
      if (x > -5 && x < 0 && z > 5 && z < 14) return null;
      for (const sign of [-1, 1])
        for (let rz = -25; rz < 22; rz += 9) if (Math.abs(x - sign * 13) < 1.15 && Math.abs(z - rz) < 1.2) return null;
      for (const p of RELAYS) if (Math.hypot(x - p.x, z - p.z) < 1.5) return null;
      return 0;
    });
  }
}

/** A storm swell in rings that widen with distance: fine under the station, coarse at the horizon. It repeats every 120 m. */
function swellGeometry(): Geometry3D {
  const rings = 44,
    segs = 72,
    p: number[] = [],
    n: number[] = [],
    uv: number[] = [],
    idx: number[] = [];
  const k = (Math.PI * 2) / 120,
    waves = [
      [1, 0, 0.9, 0.3],
      [2, 1, 0.55, 1.7],
      [3, -2, 0.3, 4.1],
      [5, 2, 0.16, 2.2],
    ];
  for (let i = 0; i <= rings; i++) {
    const r = 10 + (i / rings) ** 2.4 * 900;
    for (let j = 0; j <= segs; j++) {
      const a = (j / segs) * Math.PI * 2,
        x = Math.cos(a) * r + 60,
        z = Math.sin(a) * r;
      let h = 0,
        dx = 0,
        dz = 0;
      const calm = Math.min(1, 260 / (r + 1));
      for (const [ax, az, amp, ph] of waves) {
        const t = (ax * x + az * z) * k + ph;
        h += Math.sin(t) * amp * calm;
        dx += Math.cos(t) * amp * ax * k * calm;
        dz += Math.cos(t) * amp * az * k * calm;
      }
      const l = Math.hypot(dx, 1, dz);
      p.push(x, h, z);
      n.push(-dx / l, 1 / l, -dz / l);
      uv.push(x / 80, z / 80);
    }
  }
  for (let i = 0; i < rings; i++)
    for (let j = 0; j < segs; j++) {
      const a = i * (segs + 1) + j,
        b = a + segs + 1;
      idx.push(a, a + 1, b, a + 1, b + 1, b);
    }
  return new Geometry3D(p, n, idx, uv);
}

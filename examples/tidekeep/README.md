# Tidekeep · The Pearl Isles

Command a fleet across seven islands in a single-player RTS. A fixed orthographic camera makes the 3D archipelago play like a 2D board.

## Your first crossing

You are blue. Azure Bay starts selected. Click or tap the windmill above it to send 17 crew to Windward. Until you give that first order or press Enter, the rival waits. Try taking Rosehaven next, then race Ember Bay to the golden dome.

- Select a blue port and click a linked destination. The dots show legal crossings. Pick a share of the port's crew before sailing. **All** leaves one behind.
- You take a port if more crew arrive than are defending it. A tie leaves the defender in control. Watch ships already in transit, since the numbers can change before you arrive.
- Drag from one blue port to another along a dotted route to reinforce it. Shift-click or right-click the destination also works.
- Hold at least **four ports for 30 uninterrupted seconds** to win. You can also win by eliminating the rival's last port and remaining fleets.

## Choices that matter

Windmills recruit faster than lighthouses. Crossings from a lighthouse take 26% less time. The central Crown earns twice the pearls of an ordinary port, but every other island has a route to it.

Spend 12 pearls for up to 10 crew at the selected port, with a 12-second cooldown. Upgrading to levels two and three costs 16 and 26 pearls respectively. Each level adds 18 to capacity and recruits another half crew per second. A captured port loses one upgrade level.

Press pause to choose Calm, Normal or Gale for a new match. Use **1–4** for fleet size, **R** for crew, **U** for an upgrade, **F** for double speed, **M** for sound, **H** for help and **Space** or **Esc** to pause.

## Run and extend

Open the standalone Tidekeep.html in a WebGL2 browser, or run these commands from the Blackiron repository.

```sh
bun run gallery
bun test examples/tidekeep/tests
bun run check:gallery --profile examples/tidekeep
```

For just this example, run `bun run dev` or `bun run build` inside `examples/tidekeep`. The game targets browsers with pointer or touch input. The interface uses HTML and CSS.

- `src/match.ts` contains the island graph, economy, travel, rival decisions and victory rules. The simulation tests use it directly without a renderer.
- `src/craft.ts` builds the miniatures from geometry and batches static pieces into palette-textured meshes.
- `src/isles.ts` assembles the scene, lights and sea, and animates the scenery and convoys.
- `src/main.ts` connects the simulation to scene updates, sound and the projected island buttons. `src/panel.ts` defines the interface and its compact and portrait layouts.

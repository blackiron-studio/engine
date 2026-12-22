# Tidekeep · Thornwood

Raise a company of Wardens and Veilweavers, defend the Sable Order’s keep by torchlight and cross the river to take the Ashen Keep.

The game opens on a title shot of Highkeep. Press **Enter** or **Begin the watch** and the camera flies down to the strategy view.

![Thornwood battlefield](preview.png)

## See the sword fight

Choose **Bridge clash** on the title, or press **B** before your first order. The camera moves to two pairs of Wardens facing off on the south bridge. Reinforcements follow. The fight is playable immediately and the regular objectives still apply. During a match, **Focus fight** or **B** finds active melee. Choose **New battle** in the pause menu to return to the settlement opening.

Wardens swing for 0.32 seconds before contact. Their trails follow the moving swords. A cancelled swing or a target that leaves reach before contact deals no damage. Floating labels identify the region hit and the hit points lost. Open the game with `?clash` to start at the bridge.

## Your first battle

The map waits for your first order. The panel at the upper left gives you five tasks, one at a time, and the bars at the top show both keeps and the time to the next raid. You control the crimson banners on the west bank. Your starting army is selected. Train a Warden and a Veilweaver, then decide whether to fortify the crossing or push into the east. Pale blue reinforcements from the Ashen Host arrive in waves. You win by bringing down the Ashen Keep and lose if your own falls.

- Click or tap a unit, drag a box around a group or hold Shift while selecting additional units. Double-click a unit to select everyone of its kind in view. **Q** or **Army** selects all your combat units.
- Click open ground to move. Click an enemy unit or building to attack. Your troops find a bridge and engage nearby defenders along the way.
- Pan with the arrow keys, WASD, Alt-drag, middle-drag or the minimap. Zoom with the wheel or the **+** and **−** controls. On a touch screen, drag to look around, pinch to zoom and use **Army** to select your troops. The interface has its own layouts for phones held either way and for tablets.
- Settlers carry gold and timber to your keep automatically. Select a settler, then click the mine or the timber camp to change jobs.
- Train settlers, Wardens and Veilweavers with **1–3**. Each trainee reserves a bed. The command panel shows gold costs in yellow and timber costs in tan.
- Choose **4** for a homestead with five additional beds, **5** for a defensive tower or **6** for another garrison. A preview of the building turns red where the ground is taken, and a tower shows its reach. Click clear land west of the river to send a builder. Cancel placement with Esc, right-click or the same building button.
- **H** opens the guide. **Space** or **Esc** pauses. The menu also lets you restart, mute audio and switch to the naval game. Starting a new match or switching games discards the current battle.

## Reading a fight

Zoom in to 2.3× to inspect shield marks, armour and cracked masonry. Each floating label points to the impact on the moving model. The affected area flashes amber for a shield or red for a body hit. In the selection panel, gold marks the latest hit and darker red shows earlier wear. For a company, the diagram follows its most recently hit member for 2.4 seconds. Select one injured unit to keep its diagram open. Select one fighter or building to see the last area hit and the damage taken. Spells take 0.26 seconds to reach their target. A unit that turns during flight can present a different side at impact.

A shield absorbs three points on each hit until it has taken 24 damage. After a unit region has taken 24 damage, further hits there deal three extra points. Each wall has its own 72-point threshold and takes five extra points per hit after it is breached. A damaged building burns below two-thirds health, and the fire spreads as it weakens. Zoomed out, the labels show only the numbers.

Fallen troops and ruins stay in place without blocking orders, travel or construction. The battlefield retains the latest 48 casualties and ruins combined. Starting a new match clears them all.

## The Pearl Isles

Choose **Play the Pearl Isles naval game** in the pause menu or open the game with `?isles`. Use the sailboat button or **V** to pause for a closer look. Drag the ship to rotate it, switch between the two fleets and choose **Back to map** to continue. Use your browser's Back command to return to Thornwood.

You are blue. Azure Bay starts selected. Click or tap the windmill above it to send 17 crew to Windward. Until you give that first order or press Enter, the rival waits. Try taking Rosehaven next, then race Ember Bay to the golden dome.

- Select a blue port and click a linked destination. The dots show legal crossings. Pick a share of the port's crew before sailing. **All** leaves one behind.
- You take a port if more crew arrive than are defending it. A tie leaves the defender in control. Watch ships already in transit, since the numbers can change before you arrive.
- Drag from one blue port to another along a dotted route to reinforce it. Shift-click or right-click the destination also works.
- Hold at least **four ports for 30 uninterrupted seconds** to win. You can also win by eliminating the rival's last port and remaining fleets.

### Island bonuses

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

- `src/realm.ts` runs the land economy, navigation, construction, formations and raids. `src/main.ts` handles orders and camera input.
- `src/march.ts` runs the camera, lights and actors, including the flight from the title (`src/sky.ts` paints its sky). `src/gothic.ts` and `src/village.ts` build the units, architecture, luminous windows and heraldry.
- `src/terrain.ts` paints the ground with its relief, the river and its foam, and the minimap picture. `src/woodland.ts`, `src/wildwood.ts` and `src/hamlet.ts` add trees, bridges, cliffs, mist and village yards. `src/life.ts` moves the villagers, animals, ravens and falling leaves. None of these affect the rules.
- `src/spectacle.ts` holds the recipes for sparks, spells, arrows, fires, dust and collapsing buildings. `src/command.ts` draws the interface.
- The interface is HTML over the canvas, so `blackiron screens` images show the world alone. The scene reports its buttons to the engine's audit, which measures their size.
- `src/impact.ts` projects scars onto the struck mesh. `src/remains.ts` animates falls and builds the shared resting poses and rubble.
- `src/ship.ts` creates the shared ship models for the map and the rotating inspection view.
- `src/match.ts` contains the island graph, economy, travel, rival decisions and victory rules. The simulation tests use it directly without a renderer.
- `src/craft.ts` builds the miniatures from geometry and batches static pieces into palette-textured meshes.
- `src/isles.ts` assembles the scene, lights and sea, and animates the scenery and convoys.
- `src/pearls.ts` connects the simulation to scene updates, sound and the projected island buttons. `src/panel.ts` defines the interface and its compact and portrait layouts.

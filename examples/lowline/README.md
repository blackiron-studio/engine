# Lowline

A top-down coastal city: walk the streets, borrow a car, collect an archive, escape the patrols and finish one last courier dispatch.

Run `bun run dev` here or `bun run gallery` from the engine. This is the fifth core example, alongside Wisp Hollow, Highground, Lumen Salvage and Signal Breach. It is an original game inspired by the early top-down open-city genre.

## Play

- **WASD / arrows:** walk; in a car, W accelerates, S brakes/reverses, A/D steer.
- **E:** enter/exit a nearby civilian car, collect the archive or deliver it.
- **Space:** handbrake/drift. **Shift:** sprint on foot.
- **M:** expand the city map. **H:** horn. **N:** mute.
- **Escape:** pause/resume. **Enter:** start, resume or continue after a result.
- **R:** new dispatch while paused, after a result or during free roam.

Walk toward the amber coupe and press E. Drive north to Northstar Records and press E near the amber marker. Picking up the archive starts a two-level pursuit: use speed and city blocks to break police sightlines for eight seconds. Then deliver to Pier 09. A successful delivery awards $2,400 and unlocks free roaming. Slow down before exiting vehicles; blocked doors cannot place the player inside a building.

While a patrol can see you the pursuit bar reads SPOTTED and the helicopter's searchlight sits on the car. Out of sight it reads HIDDEN, counts the seconds left, and the light starts to hunt. Civilian traffic pulls in to the kerb during a pursuit.

## Built with Blackiron

Everything visible is painted in code: no AI images, no downloaded or copied art. The code is split by what it draws:

- `game.ts`, `city.ts`: the rules, the traffic, the signals and the street grid. Nothing in them draws.
- `skyline.ts`: buildings, towers, trees, lamps, signs, the elevated line and its train, all at a height. `Lens` pushes a point away from the view's centre by its height, so walls and lit windows come into view as the camera moves. Each wall and roof is drawn again in the light pass, where it hides the street light behind it.
- `cars.ts`: seven bodies modelled as height fields and lit once, giving nine liveries. `vehicles.ts`: steering, lamps, indicators, strobes, lamp shadows, sliding highlights, dents and broken headlights.
- `life.ts`: pedestrians, the helicopter, rain, tyre marks, particles and the light pass. `presentation.ts`: the ground, reflections, route chevrons and `Mood`, which moves the city between calm, pursuit and storm.
- `sound.ts`: effects, three moods of music and synthesised loops (engine, tyres, rain, rotor, sirens, train) placed in the world. Loops need per-voice control, so native hosts play the short effects only.
- `hud.ts`, `touch.ts`: the HUD, title, map, result cards and the thumb controls.

- `looks.ts`: sprite names, car shapes and roof lights, shared by the game and the painters. The painters (`art.ts`, `cars.ts`, `kit.ts`, `paint.ts`) are a separate chunk: a build ships its atlas ready-made and never downloads them; dev and tests load them and paint at start.

### Reduced motion and flashing

Lowline follows the system's reduced-motion setting, and **F** switches it in the game (the pause screen shows its state). With it on, nothing flashes: patrol beacons hold steady red and blue, lightning keeps its thunder but not its light, neon, billboards, signals on cars and warning lights stay evenly lit, crashes throw no flash, and the camera leads, zooms and shakes less. Effects ask `Mood.wave` for their brightness, so a new one follows the setting if it does the same.

Without it, beacons turn in time with each other, lightning strikes at most twice in a second and failing neon dips at most three times. `motion.test.ts` checks both.

`@blackiron-studio/engine/physics` exports the driving:

- **ArcadeVehicle2D:** configurable acceleration, braking/reverse, steering, lateral grip and handbrake handling. Call `step(dt, { throttle, steer, handbrake }, world)` before rendering its position and angle.
- **ArcadeWorld2D:** static rectangle obstacles, substepped circle movement with wall sliding, safe-position queries and weighted separation of circular actors.

They are lightweight arcade dynamics; they do not implement rigid-body suspension or oriented vehicle collision meshes.

## Validation and scope

`bun run check:lowline` runs the actual WebGL2 game, walks to a car, enters it, drives to the archive, and escapes a police pursuit on the road network. It also checks delivery/free roam, pause, defeat and restart. The complete mission, including the final delivery, uses actual vehicle movement without teleporting. `bun test` covers collisions, frame-rate consistency, mission transitions, vehicle exits and scene replacement. `bun run check:reproducible` includes this example.

Lowline supports keyboard and touch controls. DrivePad supplies steering and action buttons on phones and tablets. The city has a single dispatch mission, arcade vehicle collisions, authored traffic loops and a road graph. Pedestrians, the helicopter, the train, damage marks, reflections and weather are cosmetic. Native device certification is still pending.

After completing the dispatch, enter free roam and visit the Night Market. Collect a fragile record and deliver it to Northstar Records within 45 seconds without losing health for a $900 bonus. A damaged or late parcel can be retried at the market.

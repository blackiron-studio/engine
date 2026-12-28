# Playing together

Two ways to share a game, and one way to write it so both work.

## On one screen: a controller each

Every controller has a number, from 1, and keeps it while it is connected. Its buttons arrive
as `Gamepad1A`, `Gamepad2DpadLeft`, `Gamepad2LeftStickUp`, and each also counts as the plain
`GamepadA`, so a game for one player, and every menu, still hears all of them.

```ts
import { playerActions } from "@blackiron-studio/engine/input";

const moves = { left: ["GamepadDpadLeft", "GamepadLeftStickLeft"], punch: "GamepadX" };
app.input.map({
  ...playerActions("p1-", 1, { ...moves, punch: ["KeyF", "GamepadX"] }), // p1-left, p1-punch …
  ...playerActions("p2-", 2, { ...moves, punch: ["KeyL", "GamepadX"] }),
});
if (app.input.justPressed("p2-punch")) …
```

- `app.input.lastPad` is the controller that last pressed something: enough for "press a button
  to join". To give a player another controller, map their actions again with its number.
- The controls menu keeps a player's action on that player's controller, whichever one is used
  to choose the new button.
- In the browser, `app.gamepad.pad(2)?.leftStick` is one controller's stick as a vector.
  Native hosts report sticks as directions only.

## Online: rollback

`RollbackSession` runs the whole game on every device and sends only inputs. It guesses that the
other players keep doing what they did last, and when it was wrong goes back to that frame and
plays forward again. A player's own character answers at once however far away the others are.

The game must be **deterministic**: the same state and the same inputs give the same next state.
Keep that state in one plain object, step it by whole frames, never read the clock,
`Math.random` or `input.justPressed` in it, and take chance from an `Rng` whose `state` is saved
with the rest.

```ts
import { Channel, Match, packActions, actionHeld } from "@blackiron-studio/engine/net";

const NAMES = ["left", "right", "punch"];
const channel = new Channel({ net: app.platform.net!, url: "wss://play.example.com/match" });
const match = new Match(channel, { room: "KO-4711", data: { fighter: "ada" } }); // no room: whoever is waiting
channel.open();

match.onStart(({ seat, players, seed, data }) => {
  const duel = new Duel(players, seed, data);
  session = match.play({
    idle: 0,
    valid: (i) => Number.isInteger(i),
    game: {
      save: () => structuredClone(duel.state),
      load: (s) => { duel.state = structuredClone(s); },
      step: (inputs, frame, replaying) => duel.step(inputs, { sound: !replaying }),
    },
    onDesync: () => endMatch("The two games no longer agree"),
  });
});
match.onPresence((seat, now) => { /* "away" | "back" | "left" */ });

// In the scene's update, once per fixed step:
session.advance(packActions(app.input, NAMES));
```

And the server, a relay that seats players and passes messages on but never runs the game:

```
blackiron relay --port 4260 --players 2
```

It is about twenty lines (`cli/commands/relay.ts`) over `MatchRooms`, to copy into a server of
your own; `AcceptedSocket` joins any WebSocket server to a `Peer`. In production put it behind
a proxy that adds TLS, limits connections per address, and checks who may play.

- **`advance` returns false** when it held the frame: another player is more than `maxRollback`
  frames behind (8 by default), or this side runs ahead and lets them catch up. Draw the state as
  it is and call again next step. `session.waiting` tells the two apart; show "waiting for the
  other player" when it lasts.
- **`inputDelay`** (2 frames by default) trades a little response for fewer corrections.
- **Replaying**: change the state, but start no sounds, particles or shakes. For something that
  must not be taken back, such as the end of a round, wait until `session.confirmed` has passed
  that frame.
- **Presses**: send what is held, and find the press inside the step by keeping last frame's
  bits in the state. A press between two frames would be lost otherwise.
- **Lost connections**: the `Channel` reconnects, the `Match` takes its seat back and play goes on
  from where it stood. After `graceMs` (15 seconds) the player has left; the others play on with
  that player's input idle.
- **Rematch**: call `match.play` again on every side.
- **Checks**: every `checkEvery` frames (60) the sides compare a checksum of the settled state.
  `onDesync` means a step was not deterministic, or two versions of the game met.
- **Couch play** uses the same game: `new RollbackSession({ players: 2, local: [0, 1], … })` and
  `advance(first, second)`, with no delay and nothing sent.
- **Another transport**: `new RollbackSession({ send })` with `receive` works over anything that
  carries JSON, in any order and with losses.

### What to expect of the network

Messages travel over a WebSocket, one ordered stream, through the relay. A lost packet holds up
those behind it, for about a fifth of a second on a mobile link, and play waits when that is
longer than `maxRollback`. There is no UDP, WebRTC or direct connection between players. Put the
relay near them.

The relay keeps players from sending inputs for one another. It cannot tell whether a player
sees through the fog or lets a program press the buttons: every device holds the whole game.
Ranked play for prizes needs a server that runs the game itself.

`LoopbackNet` plays a bad connection the same way every time, for tests; see
[SERVICES.md](SERVICES.md) and `tests/rollback.test.ts`.

# Audio: handles, buses, voice limits and ducking

`app.audio.play(name)` works as it always has. What is new is optional: it returns a handle,
sounds can play on named buses, and the engine decides who gives way when too much sounds at
once.

```ts
const { audio } = this.app;

// Once, at start.
audio.bus("voice", { parent: "master", volume: 0.9 });
audio.setSound("step", { max: 3, priority: -1 });
audio.setSound("growl", { bus: "voice", priority: 5, range: 900, near: 80 });
audio.duck("music", "voice", { level: 0.35, attack: 0.08, release: 0.6 });

// In play.
const engine = audio.play("engine", { loop: true, x: car.x, y: car.y });
engine.setPosition(car.x, car.y);
engine.pitch = 0.8 + car.speed / 400;
if (car.wrecked) engine.stop(0.4);
```

**Per-voice control works on the web only for now.** The native hosts (iOS, Android, desktop)
play the same sounds but cannot reach one once it has started. See
[Native hosts](#native-hosts) before relying on a handle in a game that ships there.

## Handles

`play` always returns a `SoundHandle`. Keep it or ignore it.

| Member | What |
|---|---|
| `playing` | Whether it still sounds. False from the start if it was not played: audio still locked, out of range, refused at a limit |
| `controllable` | Whether this host can change it while it plays |
| `volume`, `pitch`, `pan` | Read and set; volume and pan glide over about 15 ms, so they never click |
| `loop` | Samples only. Setting it false lets the current pass finish |
| `setPosition(x, y, z?)` | Move it; from then on it also follows `audio.listener` |
| `stop(fade = 0.03)` | Fade out and end |

A handle is safe to use after its sound has ended: nothing happens, and it never affects
another sound.

## Position

Volume falls as `(1 - distance / range)²`. `audio.listener` holds the position and the default
`range`; `setSound(name, { range, near })` changes the reach of one sound, with full volume
inside `near`.

- **2D:** pan follows the distance along x, full at half the listener's range.
- **3D:** give the listener a `z` and a `right` vector (the camera's) and sounds a `z`. Pan then
  follows the direction to the sound. This is stereo panning, not HRTF.

Looping sounds and sounds moved with `setPosition` follow the listener every frame. A plain
one-shot keeps the level and pan it started with. A loop started out of earshot is kept and
fades in as the listener approaches.

## Buses

| Bus | Plays into | Volume | While `audio.pause()` is on |
|---|---|---|---|
| `master` | the output | 1 (`masterVolume`) | |
| `sfx` | `master` | 0.8 (`sfxVolume`) | silent |
| `music` | `master` | 0.5 (`musicVolume`) | 0.35 |
| `ui` | `sfx` | 1 | unchanged |

`audio.bus(name, { parent, volume, muted, lowpass, whenPaused })` returns the bus, creating it
the first time; its properties can be set later. A new bus plays into `master` and is silent
while paused unless told otherwise. `sfxVolume` and `bus("sfx").volume` are the same number, so
the settings screen keeps working. Put menu sounds on `ui` to hear them while paused.

`lowpass` filters everything that plays through the bus. `setEffects("sfx" | "music", …)`
(reverb, echo, a second filter) is unchanged. The kernel has one filter for music, so music
gets the lowest cutoff among `setEffects` and the buses above it.

## Voice limits

- `audio.maxVoices` caps all sound effects together: 64 by default, up to 128. Music does not count.
- `setSound(name, { max })` caps copies of one sound.
- At a limit, the sound with the lowest priority gives way, if its priority is not above the
  new one's. Among equals it is the oldest, or the quietest with `audio.stealing = "quietest"`.
  It fades over 10 ms. If everything playing matters more, the new sound is not played.
- Give long loops a priority, or a burst of one-shots may end them.

## Ducking

`audio.duck(target, by, { level, attack, release })` lowers `target` while anything sounds on
`by` or a bus under it, and returns a function that removes it. Several ducks on one bus do not
add up: the lowest level wins. `by` must not play through `target`. Releases happen in
`audio.update()`, which the App calls every frame.

## Native hosts

The kernel's command interface can start a voice and stop a whole bus, but it cannot address
one voice, and it has one bus for effects. Until that changes, `handle.controllable` is false
and this is what happens:

| Feature | On native hosts |
|---|---|
| `handle.stop`, `volume`, `pitch`, `pan`, `loop`, `setPosition` | Remembered, not heard; `playing` stays true until the sound's own end. A loop ends only with `audio.stop("sfx")`, which stops every effect |
| Position | Applied as the sound starts; it does not follow. A loop out of earshot is not started |
| Bus volume and mute | `master`, `sfx` and `music` apply at once. Other buses set the level of sounds as they start |
| Bus low-pass | Works on `master`, `sfx` and `music`; on other buses only for synthesised sounds, as they start |
| `ui` while paused | Silent, like the rest of `sfx` |
| Voice limits | Nothing can be stolen: over a `max`, or over a `maxVoices` the game has set, the new sound is refused whatever its priority. With no `maxVoices` set, the kernel replaces its oldest voice at 64, as before |
| Ducking | Works for `sfx` and `music` as a whole; ducking another bus reaches only new sounds |
| `playing` | From the clock and the file's length (WAV, Ogg, constant-rate MP3); other files count as one second |

What the kernel and hosts would need: a voice id on `VOICE` and `SAMPLE`, one command to change
a voice (`id, gain, pitch, pan, loop, seconds`) and one to stop it (`id, fade`), more effect
buses with a parent and a filter, and a sample's length returned by `loadSample`.

## How the web version works

Sound effects run in a voice mixer in the AudioWorklet, beside the kernel, which still plays
moods, streamed tracks and music. `tests/audio-mixer-dsp.test.ts` renders both and compares
them: every waveform, sweep, filter, sample and bus effect matches the kernel to within 0.00001 of full scale.
Two things differ. The sum is limited once after the kernel's own limiter, so a mix that
already clipped may clip slightly differently. A changed volume glides instead of jumping.

import type { AudioEngine } from "@blackiron-studio/engine/audio";

const DORIAN = [0, 2, 3, 5, 7, 9, 10];

export function defineAudio(audio: AudioEngine): void {
  audio.defineSfx("swing", { wave: "noise", freq: 1500, freqEnd: 420, duration: 0.07, release: 0.1, volume: 0.16, lowpass: 2600 });
  audio.defineSfx("great", { wave: "noise", freq: 900, freqEnd: 180, duration: 0.14, release: 0.16, volume: 0.24, lowpass: 1700 });
  audio.defineSfx("hit", { wave: "square", freq: 340, freqEnd: 90, duration: 0.05, release: 0.12, volume: 0.24, lowpass: 2200 });
  audio.defineSfx("clang", { wave: "triangle", freq: 1240, freqEnd: 1180, duration: 0.03, release: 0.22, volume: 0.2 });
  audio.defineSfx("block", { wave: "square", freq: 200, freqEnd: 130, duration: 0.05, release: 0.14, volume: 0.28, lowpass: 1300 });
  audio.defineSfx("parry", { wave: "triangle", freq: 1760, freqEnd: 2640, duration: 0.05, release: 0.5, volume: 0.32, repeat: 2, repeatGap: 0.03 });
  audio.defineSfx("break", { wave: "sawtooth", freq: 260, freqEnd: 50, duration: 0.2, release: 0.25, volume: 0.3, lowpass: 1000 });
  audio.defineSfx("fall", { wave: "noise", freq: 700, freqEnd: 90, duration: 0.2, release: 0.35, volume: 0.24, lowpass: 1400, repeat: 3, repeatGap: 0.05 });
  audio.defineSfx("hurt", { wave: "sawtooth", freq: 230, freqEnd: 70, duration: 0.14, release: 0.2, volume: 0.32, lowpass: 1100 });
  audio.defineSfx("wind", { wave: "sine", freq: 420, freqEnd: 760, duration: 0.18, attack: 0.08, release: 0.14, volume: 0.1 });
  audio.defineSfx("heavy", { wave: "sawtooth", freq: 70, freqEnd: 150, duration: 0.6, attack: 0.3, release: 0.3, volume: 0.24, lowpass: 700 });
  audio.defineSfx("slam", { wave: "noise", freq: 260, freqEnd: 40, duration: 0.25, release: 0.5, volume: 0.45, lowpass: 600 });
  audio.defineSfx("dash", { wave: "noise", freq: 500, freqEnd: 1500, duration: 0.08, release: 0.1, volume: 0.12, lowpass: 2200 });
  audio.defineSfx("rise", { wave: "sine", freq: 110, freqEnd: 440, duration: 0.7, attack: 0.3, release: 0.4, volume: 0.13, vibrato: 14, vibratoRate: 6 });
  audio.defineSfx("mend", { wave: "sine", freq: 523, freqEnd: 1046, duration: 0.14, release: 0.35, volume: 0.28, repeat: 2, repeatGap: 0.06 });
  audio.defineSfx("bell", { wave: "sine", freq: 196, freqEnd: 194, duration: 0.1, release: 2.6, volume: 0.5 });
  audio.defineSfx("bell.over", { wave: "triangle", freq: 587, freqEnd: 584, duration: 0.05, release: 1.4, volume: 0.14 });
  audio.defineSfx("click", { wave: "square", freq: 660, duration: 0.03, release: 0.05, volume: 0.16 });

  audio.defineMood("watch", { tempo: 62, root: 146.8, scale: DORIAN, wave: "sine", density: 0.24, pad: true, bass: true, volume: 0.26, lowpass: 1500, seed: 5 });
  audio.defineMood("fight", { tempo: 116, root: 146.8, scale: DORIAN, wave: "triangle", density: 0.4, pad: true, bass: true, drums: true, drive: 0.4, volume: 0.28, lowpass: 1900, seed: 8, progression: [0, 0, 5, 4] });
  audio.defineMood("warden", { tempo: 132, root: 110, scale: [0, 1, 3, 5, 7, 8, 10], wave: "sawtooth", density: 0.42, pad: true, bass: true, drums: true, arp: true, drive: 0.7, volume: 0.24, lowpass: 1500, seed: 13, progression: [0, 1, 0, 5] });
}

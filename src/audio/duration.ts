// How long an encoded file plays, read from its headers: a host that decodes a file itself
// does not say, and voice limits, ducking and `handle.playing` need to know.

const tag = (b: Uint8Array, at: number, s: string): boolean => {
  for (let i = 0; i < s.length; i++) if (b[at + i] !== s.charCodeAt(i)) return false;
  return true;
};

/** Seconds of a WAV, Ogg (Vorbis or Opus) or constant-rate MP3 file, or null. */
export function encodedSeconds(b: Uint8Array): number | null {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  if (b.length >= 12 && tag(b, 0, "RIFF") && tag(b, 8, "WAVE")) {
    let rate = 0;
    for (let p = 12; p + 8 <= b.length; ) {
      const size = v.getUint32(p + 4, true);
      if (tag(b, p, "fmt ") && p + 20 <= b.length) rate = v.getUint32(p + 16, true);
      if (tag(b, p, "data")) return rate > 0 ? Math.min(size, b.length - p - 8) / rate : null;
      p += 8 + size + (size & 1);
    }
    return null;
  }
  if (b.length >= 58 && tag(b, 0, "OggS")) {
    const head = 27 + b[26]!;
    const opus = tag(b, head, "OpusHead");
    const rate = opus ? 48000 : tag(b, head + 1, "vorbis") && head + 16 <= b.length ? v.getUint32(head + 12, true) : 0;
    // The last page carries the position of its last frame.
    for (let p = b.length - 27; p > 0 && rate > 0; p--) if (tag(b, p, "OggS")) return (v.getUint32(p + 6, true) + v.getUint32(p + 10, true) * 2 ** 32) / rate;
    return null;
  }
  let p = tag(b, 0, "ID3") && b.length > 10 ? 10 + ((b[6]! << 21) | (b[7]! << 14) | (b[8]! << 7) | b[9]!) : 0;
  for (const last = Math.min(b.length - 4, p + 4096); p < last; p++) {
    // MPEG-1 or 2, layer III.
    if (b[p] !== 0xff || (b[p + 1]! & 0xe6) !== 0xe2) continue;
    const one = (b[p + 1]! & 0x18) === 0x18;
    const kbps = (one ? [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320] : [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160])[b[p + 2]! >> 4];
    if (kbps) return ((b.length - p) * 8) / (kbps * 1000);
  }
  return null;
}

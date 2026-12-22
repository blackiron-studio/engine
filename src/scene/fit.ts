// Fitting text into a width; its own module so both labels and buttons can use it.

/** Marks that belong to the character before them: accents, joiners, variation selectors, skin tones. */
const EXTENDS = /^[\p{M}\u200d\ufe0e\ufe0f\u{1f3fb}-\u{1f3ff}]/u;

/** Move a cut left until it no longer splits an emoji or takes an accent off its letter. */
export function safeCut(text: string, at: number): number {
  if (at <= 0 || at >= text.length) return at;
  while (at > 0) {
    const low = text.charCodeAt(at);
    const high = text.charCodeAt(at - 1);
    const splitsPair = low >= 0xdc00 && low <= 0xdfff && high >= 0xd800 && high <= 0xdbff;
    if (!splitsPair && high !== 0x200d && !EXTENDS.test(text.slice(at, at + 2))) break;
    at--;
  }
  return at;
}

/**
 * Cut `text` to fit `maxWidth`, ending with `mark`. Returns it unchanged when it already fits.
 * `measure` gives a string's width.
 */
export function ellipsize(text: string, maxWidth: number, measure: (s: string) => number, mark = "…"): string {
  if (measure(text) <= maxWidth) return text;
  let lo = 0,
    hi = text.length;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (measure(text.slice(0, mid).trimEnd() + mark) <= maxWidth) lo = mid;
    else hi = mid - 1;
  }
  return text.slice(0, safeCut(text, lo)).trimEnd() + mark;
}

// The HUD kit: warm paper and dark wood-ink panels, buttons, keycaps and the sun emblem.

import { defineSprite, linear, path, pen, radial } from "@blackiron-studio/engine/art";

/** Panel: rounded dusk-blue glass with a fine gold edge and a soft shadow (8 units of padding). */
defineSprite("ui.panel", { w: 64, h: 64, origin: [0, 0], density: 3, edge: "clear" }, (p) => {
  const v = pen(p);
  v.roundRect(8, 10, 48, 47, 13, "#0a1230", { opacity: 0.5 });
  p.blur(3);
  v.roundRect(8, 8, 48, 48, 13, "#000000", { blend: "erase" });
  v.roundRect(8, 8, 48, 48, 13, linear(0, 8, 0, 56, [[0, "#2b3a5ce6"], [1, "#1c2445ee"]]));
  v.stroke(path().roundRect(8.6, 8.6, 46.8, 46.8, 12.4), 1.1, linear(0, 8, 0, 56, [[0, "#ffdf9ecc"], [0.5, "#ffcf8055"], [1, "#ffcf8033"]]));
});

/** A pill for the counter and captions: 28 high at rest, sliced across. */
defineSprite("ui.pill", { w: 60, h: 60, origin: [0, 0], density: 3, edge: "clear" }, (p) => {
  const v = pen(p);
  v.roundRect(8, 9.6, 44, 43, 21.5, "#0a1230", { opacity: 0.45 }); p.blur(2.6); v.roundRect(8, 8, 44, 44, 22, "#000000", { blend: "erase" });
  v.roundRect(8, 8, 44, 44, 22, linear(0, 8, 0, 52, [[0, "#2b3a5cd0"], [1, "#1c2445dc"]])); v.stroke(path().roundRect(8.6, 8.6, 42.8, 42.8, 21.4), 1, "#ffdf9e", { opacity: 0.5 });
});

function button(name: string, top: string, bottom: string, border: string): void {
  defineSprite(name, { w: 40, h: 40, origin: [0, 0], density: 4, edge: "clear" }, (p) => {
    const v = pen(p);
    v.roundRect(2, 3.6, 36, 35, 11, "#0a1230", { opacity: 0.5 }); p.blur(1.4); v.roundRect(2, 2, 36, 35, 11, "#000000", { blend: "erase" });
    v.roundRect(2, 2, 36, 35, 11, linear(0, 2, 0, 37, [[0, top], [1, bottom]])); v.stroke(path().roundRect(2.5, 2.5, 35, 34, 10.5), 1, border);
    v.stroke(path().moveTo(11, 3.8).lineTo(29, 3.8), 0.9, "#ffffff", { opacity: 0.25 });
  });
}
button("ui.btn", "#38496ce8", "#232d52f0", "#ffdf9e77");
button("ui.btn.hover", "#4d608a", "#33406e", "#ffe9b4");
button("ui.btn.pressed", "#1f2949", "#1a2140", "#ffdf9e77");
button("ui.btn.gold", "#ffe48f", "#f2a63c", "#fff6cf");
button("ui.btn.gold.hover", "#fff3bd", "#ffc058", "#ffffff");

defineSprite("ui.pause", { w: 24, h: 24, density: 4 }, (p) => { const v = pen(p); v.roundRect(6, 4.6, 4.4, 14.8, 1.8, "#fff3d6"); v.roundRect(13.6, 4.6, 4.4, 14.8, 1.8, "#fff3d6"); });
defineSprite("ui.bar.track", { w: 12, h: 8, origin: [0, 0], density: 4, edge: "clear" }, (p) => { pen(p).roundRect(0, 0, 12, 8, 4, "#0d1433", { opacity: 0.75 }); });
defineSprite("ui.bar.fill", { w: 12, h: 8, origin: [0, 0], density: 4, edge: "clear" }, (p) => { const v = pen(p); v.roundRect(0, 0, 12, 8, 4, linear(0, 0, 0, 8, [[0, "#fff1b0"], [0.5, "#ffcb4c"], [1, "#ee8f35"]])); v.roundRect(2, 1.2, 8, 1.8, 0.9, "#ffffff", { opacity: 0.45 }); });
defineSprite("ui.key", { w: 24, h: 24, origin: [0, 0], density: 4, edge: "clear" }, (p) => { const v = pen(p); v.roundRect(1, 2.6, 22, 20.4, 6, "#141a38"); v.roundRect(1, 1, 22, 19.6, 6, linear(0, 1, 0, 20, [[0, "#fff6dd"], [1, "#e6cda0"]])); });
/** Darkness that fades to nothing on the right: keeps the title's words readable over the island. */
defineSprite("ui.scrim", { w: 128, h: 8, origin: [0, 0], density: 1, smooth: true, style: "none", edge: "extrude" }, (p) => {
  for (let y = 0; y < 8; y++) for (let x = 0; x < 128; x++) { const i = (y * 128 + x) * 4, t = 1 - x / 127; p.data[i] = 24; p.data[i + 1] = 26; p.data[i + 2] = 66; p.data[i + 3] = 255 * t * t * (3 - 2 * t); }
});

// The sun emblem for the title and the finish card.
defineSprite("ui.sun", { w: 64, h: 64, density: 4 }, (p) => {
  const v = pen(p), c = 32;
  v.circle(c, c, 32, radial(c, c, 32, [[0, "#ffe9a077"], [0.6, "#ffcf6a22"], [1, "#ffcf6a00"]]));
  for (let i = 0; i < 16; i++) v.with(() => { v.translate(c, c).rotate((i / 16) * Math.PI * 2); v.fill(path().moveTo(-2.8, -14).quadTo(i % 2 ? 1.6 : -2, -20, 0, i % 2 ? -23 : -28).quadTo(i % 2 ? 3 : 2.4, -18, 2.8, -14).close(), linear(0, -13, 0, -28, [[0, "#ffb63e"], [1, "#fff1a8"]])); });
  v.circle(c, c, 14.4, radial(27, 26, 20, [[0, "#fff8cf"], [0.5, "#ffd052"], [1, "#ec8f30"]]));
  v.circle(27.4, 30.4, 1.5, "#a8542a"); v.circle(36.6, 30.4, 1.5, "#a8542a"); v.stroke(path().moveTo(27.6, 35.4).quadTo(32, 40, 36.4, 35.4), 1.3, "#a8542a"); v.ellipse(24.4, 34, 2.4, 1.5, "#ff8a5c", { opacity: 0.5 }); v.ellipse(39.6, 34, 2.4, 1.5, "#ff8a5c", { opacity: 0.5 });
});

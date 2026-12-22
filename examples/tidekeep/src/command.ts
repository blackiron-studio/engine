import { cost, river } from "./realm.ts";

// Faceted heraldry, with a matching silhouette on the portrait and command key.
const guard =
  '<path fill="#710f20" d="M0 49L4 36 15 30H33L44 36 49 49"/><path fill="#292a32" d="M1 43L6 34 14 31 24 44 34 31 42 34 47 43 34 39 30 48H17L14 39Z"/>' +
  '<path fill="#6a6b75" stroke="#b09871" d="M8 10L16 13 24 2 32 13 40 10 37 26 33 37 24 44 15 37 11 26Z"/><path fill="#292832" d="M24 3L31 12 39 11 33 36 24 43Z"/>' +
  '<path fill="#101016" d="M9 17L24 22 39 17 36 26 24 30 12 26Z"/><path fill="#ff3d38" stroke="none" d="M12 20L22 23 21 25 14 23ZM36 20L26 23 27 25 34 23Z"/>' +
  '<path fill="#484c55" d="M11 27L24 24 37 27 32 37 24 44 16 37Z"/><path fill="#191a22" d="M24 25L37 27 32 37 24 44Z"/>' +
  '<path stroke="#d7bb83" d="M7 6L12 17 24 21 36 17 41 6M24 3V43M12 27L24 24 36 27"/><path d="M15 29L18 36M19 29L21 38M33 29L30 36M29 29L27 38"/><path fill="#ab0d25" stroke="#ebcc91" d="M24 8L27 14 24 20 21 14Z"/>';
const spire =
  '<path fill="#72707a" stroke="#cab193" d="M10 44L14 23 10 20H38L34 23 38 44Z"/><path fill="#33313a" d="M24 22H34L38 44H24Z"/><path fill="#343442" stroke="#b2ac9f" d="M8 21L14 17 24 1 34 17 40 21Z"/><path fill="#11101b" d="M24 2V20H38L33 17Z"/><path fill="#ffb143" d="M18 26L21 29V36H15V29ZM29 26L32 29V36H26V29Z"/><path stroke="#ada38c" d="M9 43H39M13 24H35"/>';
const pict: Record<string, string> = {
  guard,
  army: '<path stroke="#ab8d62" stroke-width="2" d="M7 13H41M24 3V45M10 12V44M38 12V44"/><path fill="#690e20" stroke="#b59569" d="M5 14H43V37L34 32H14L5 37Z"/><path fill="#8f1324" stroke="#d4b784" d="M14 9H34V34L24 41 14 34Z"/><path fill="#e1cfad" d="M24 13L29 23 24 33 19 23Z"/><path stroke="#deb685" d="M10 9H38M24 1V9"/>',
  sage: '<path fill="#5a1628" stroke="#b49272" d="M3 46L9 29 14 13 26 2 36 16 39 31 45 46Z"/><path fill="#101016" d="M13 24L23 10 34 23 25 39Z"/><path stroke="#ff4546" d="M17 23L22 25M31 23L26 25"/><path fill="#372534" stroke="#b59172" d="M4 28L24 40 44 28 37 45H11Z"/><path fill="#e52837" stroke="#fdd79d" d="M24 33L28 39 24 45 20 39Z"/>',
  worker:
    '<path fill="#5b4135" stroke="#bb9e7a" d="M3 45L9 34 15 31 10 18 16 8 28 5 38 15 35 31 42 35 46 45Z"/><path fill="#b28065" d="M13 21L26 13 35 22 31 32 23 37 16 31Z"/><path fill="#241b1b" d="M10 22L26 11 36 21 25 18 13 26ZM15 26L24 29 33 25 30 35 23 41 17 35Z"/><path stroke="#c79b75" d="M9 33L21 44M39 32L27 44M14 17L25 9 36 17"/>',
  gold: '<path fill="#b37735" d="M2 32L7 22 29 15 45 24 46 34 23 43Z"/><path fill="#ecbb5e" d="M3 32L26 23 26 33 3 39ZM5 20L28 11 44 19 21 28Z"/><path fill="#e9b64d" d="M9 19L13 12 30 6 36 10 39 19 20 26Z"/><path fill="#ffe5a0" d="M13 12L30 6 36 10 19 17Z"/>',
  wood: '<path fill="#81553d" d="M4 27L25 10 42 12 46 26 26 42 6 39Z"/><path fill="#a7764e" d="M9 22L30 4 38 7 39 16 19 32Z"/><path fill="#cd9760" d="M8 22L15 19 21 24 19 32 10 32ZM3 28L11 27 16 34 12 40 4 39ZM17 33L25 28 32 35 26 43 18 41Z"/><path stroke="#493124" d="M16 20L31 8M29 29L42 18M6 32L11 35M20 35L25 38"/>',
  food: '<path stroke="#d6af6b" stroke-width="2" d="M8 45L35 6M21 45L41 16"/><path fill="#dabc82" d="M30 14L37 1 37 11 30 18 19 13 15 4 26 11ZM27 20L42 12 36 21 24 25 12 20 9 11 21 18ZM20 29L35 23 28 31 17 34 6 29 4 21 15 26ZM15 37L24 34 19 41 10 42 3 34ZM29 39L45 25 40 36 25 44Z"/>',
  tower: spire,
  farm: '<path fill="#67504a" stroke="#c2ab8b" d="M6 44V24L24 9 42 25V44Z"/><path fill="#24232c" stroke="#b4a893" d="M2 28L20 6H33L46 27H34L21 13 8 28Z"/><path fill="#22181c" d="M15 44V29L21 21 27 29V44Z"/><path fill="#ffab49" d="M32 30H38V38H32ZM9 30H13V36H9Z"/><path stroke="#b59979" d="M5 44H43M11 26L21 16 31 26"/>',
  barracks:
    '<g transform="translate(-2 9) scale(.74)">' +
    spire +
    '</g><g transform="translate(15 9) scale(.74)">' +
    spire +
    '</g><g transform="translate(4 0) scale(.83 1)">' +
    spire +
    '</g><path fill="#231922" stroke="#c09e79" d="M18 44V36L24 30 30 36V44Z"/>',
  crest:
    '<path fill="#70655a" stroke="#d7bea0" d="M24 24L2 7 7 18 14 21 5 20 13 26 18 26 11 28 24 34 37 28 30 26 35 26 43 20 34 21 41 18 46 7Z"/><path fill="#460915" stroke="#d1ad75" d="M10 11L19 14 24 2 29 14 38 11 33 32 24 44 15 32Z"/><path fill="#d51428" stroke="#ffbd83" d="M24 10L30 23 24 37 18 23Z"/><path fill="#810516" stroke="none" d="M24 11L29 23 24 36Z"/>',
  clash:
    '<path fill="#d8d3cc" stroke="#2a2024" d="M6 5L12 6 33 31 28 35 7 11Z"/><path fill="#a9a4a3" stroke="#2a2024" d="M42 5L36 6 15 31 20 35 41 11Z"/><path stroke="#e4b063" stroke-width="4" d="M24 40L37 28M24 40L11 28"/><path stroke="#8c3a30" stroke-width="5" d="M32 36L40 44M16 36L8 44"/>',
  pause: '<path fill="#d3c3aa" d="M11 7h8v34h-8zm18 0h8v34h-8z"/>',
};
export const icon = (name: string) =>
  '<svg aria-hidden="true" viewBox="0 0 48 48" fill="none" stroke="#120f12" stroke-linejoin="miter" stroke-width="1.1">' +
  (pict[name] ?? pict.crest) +
  "</svg>";
export const actions = ["army", "worker", "guard", "sage", "farm", "tower", "barracks"] as const;
const actionNames = ["Army", "Settler", "Warden", "Weaver", "Home", "Tower", "Garrison"];
export const keys = ["Q", "1", "2", "3", "4", "5", "6"];
const channel = Array.from({ length: 29 }, (_, i) => river(i - 14) + "," + (i - 14)).join(" ");
const bar = (id: string, side: string) => `<div class="keepbar ${side}"><i id="${id}"></i></div>`;
export function panel() {
  return `<div id="world"><div id="field"><div id="bars"></div><div id="marquee" hidden></div></div><div id="hits" aria-hidden="true"></div></div>
  <div id="hud">
  <div class="top">
    <div class="title">${icon("crest")}<div>Tidekeep<small>THORNWOOD</small></div></div>
    <div class="resources">${["gold", "wood", "food"].map((k, i) => '<div id="box-' + k + '" title="' + ["Gold", "Timber", "Beds used"][i] + '">' + icon(k) + '<b id="' + k + '"></b></div>').join("")}</div>
    <div class="duel" title="Highkeep and the Ashen Keep"><div class="ends"><span>Highkeep</span><span>Ashen Keep</span></div><div class="lines">${bar("ours", "red")}${icon("clash")}${bar("theirs", "blue")}</div>
      <div id="raid"><i></i><span></span></div></div>
    <button id="help" title="How to play (H)">?</button><button id="pause" aria-label="Pause" title="Pause (Esc)">${icon("pause")}</button></div>
  <div id="quest"><small id="step"></small><strong id="task"></strong><span id="hint"></span></div>
  <div id="toast" hidden></div>
  <button id="clash" title="Start a bridge clash or focus on a fight (B)">Bridge clash</button>
  <div class="zoom"><button id="plus" aria-label="Zoom in">+</button><button id="minus" aria-label="Zoom out">−</button></div>
  <div class="base">
    <div id="map" class="frame" title="Drag to move the camera">
      <svg viewBox="-23 -14 46 28" preserveAspectRatio="none"><image id="chart" x="-23" y="-14" width="46" height="28" preserveAspectRatio="none"/>
      <polyline points="${channel}" stroke="#7fb0d055" fill="none" stroke-width=".3"/>
      <g id="pins"></g><rect id="view" fill="#fff2d8" fill-opacity=".07" stroke="#ffe3b0" stroke-width=".32"/></svg>
    </div>
    <div class="info frame"><div id="portrait"></div><div class="data"><small id="faction"></small><strong id="name"></strong><div class="meter"><div id="health"></div></div><div id="stats"></div></div></div>
    <div class="commands frame">${actions
      .map((k, i) => {
        const [g, w] = k === "army" ? [0, 0] : cost[k];
        const title =
          k === "army" ? "Select all troops" : actionNames[i] + " · " + g + " gold" + (w ? " · " + w + " timber" : "");
        return (
          '<button data-action="' +
          k +
          '" title="' +
          title +
          " (" +
          keys[i] +
          ')"><span>' +
          icon(k) +
          "<i>" +
          keys[i] +
          '</i><u></u><b class="q" id="n-' + k + '"></b></span><em class="n">' +
          actionNames[i] +
          "</em><small>" +
          (g ? "<em>" + g + "</em>" + (w ? " <b>" + w + "</b>" : "") : "Select") +
          "</small></button>"
        );
      })
      .join("")}</div>
  </div></div>
  <div id="herald" hidden><small></small><b></b></div>
  <div id="opening" hidden><div class="plate">
    <small>THE SABLE ORDER HOLDS THE WEST BANK</small>
    <h1>Tidekeep</h1><div class="rule"><i></i>${icon("crest")}<i></i></div>
    <p>Fortify the crossings of Thornwood. Break the Ashen raids. Bring down the keep in the east.</p>
    <div class="choices"><button id="begin">Begin the watch<kbd>Enter</kbd></button><button id="skirmish">Bridge clash<kbd>B</kbd></button></div>
    <div class="more"><button id="lore">Field guide</button><a href="?isles">Pearl Isles</a></div>
  </div></div>
  <div id="shade" hidden><div class="frame book" role="dialog" aria-modal="true">
   <small>TIDEKEEP   ◆   THORNWOOD</small><h1 id="heading"></h1><div id="tally"></div><div id="guide"></div>
   <div class="choices"><button id="resume">Resume</button><button id="restart">New battle</button><button id="mute">Sound on</button></div>
   <a href="?isles">Play the Pearl Isles naval game</a>
  </div></div>`;
}
const row = (glyph: string, title: string, text: string) =>
  `<li>${icon(glyph)}<div><b>${title}</b>${text}</div></li>`;
export const guide = (touch: boolean) =>
  "<ul>" +
  row("army", "Command", touch ? "Tap Army, then tap ground to march or a blue foe to attack. Drag to look around, pinch to zoom." : "Drag a box or press Q. Click ground to march, or a blue foe to attack. WASD and the wheel move the view.") +
  row("worker", "Gather", "Settlers work the mine and the timber camp by themselves. Select one, then pick another site to change its job.") +
  row("guard", "Raise an army", "Wardens hold the line and Veilweavers strike from behind it. Homesteads add beds.") +
  row("tower", "Fortify", "Pick a building, then clear ground west of the river. Towers loose arrows at anything that crosses.") +
  row("crest", "Win", "Bring down the Ashen Keep. You lose if Highkeep falls.") +
  "</ul>";
export const tally = (rows: [string, string][]) =>
  rows.map(([k, n]) => "<div><b>" + n + "</b><small>" + k + "</small></div>").join("");
export const style = `
#march{position:fixed;z-index:3;isolation:isolate;overflow:hidden;color:#e9dfcf;user-select:none;-webkit-user-select:none;touch-action:none;pointer-events:none;font:600 16px/1.15 Georgia,serif;text-shadow:0 1px 2px #0a0507;--gold:#f0dcb8;--rim:#8a7055;--ink:#0e0c11;--metal:linear-gradient(#26222bf2,#131117f5 70%,#1b161cf2);--l:0px;--r:0px;--t:0px;--b:0px}
#march *{box-sizing:border-box}#march [hidden]{display:none!important}
#march #world,#march #hud,#march #opening,#march #shade,#march #herald{position:absolute;left:0;top:0;transform-origin:0 0}
#march #field{position:absolute;inset:0;pointer-events:auto;overflow:hidden;touch-action:none}
#march #marquee{position:absolute;border:1.5px solid #ffe1a8;background:#ffcf7a1f;box-shadow:0 0 12px #ffb85055,inset 0 0 18px #ffcf7a22}
#march #hits{position:absolute;inset:0;overflow:hidden}
#march #hits span{position:absolute;transform:translate(-50%,-100%);white-space:nowrap;color:#fff4d8;font:700 calc(17px*var(--s,1)) Georgia,serif;text-shadow:0 1px 3px #000,1px 1px 2px #000,-1px -1px 2px #000}
#march #hits .plain{font-size:calc(15px*var(--s,1))}
#march.phone #hits i,#march.tall #hits i{display:none}
#march #hits .pointer{position:absolute;height:1px;transform-origin:0 50%;background:linear-gradient(90deg,#ffdfa4c0,#ffdea640)}
#march #hits .pointer:before{content:"";position:absolute;top:-4px;left:-4px;width:7px;height:7px;border:1.5px solid #fff3bd;transform:rotate(45deg)}
#march #hits i{font:700 calc(12px*var(--s,1)) system-ui;letter-spacing:1px;text-transform:uppercase;margin-right:6px}
#march #bars span{position:absolute;transform:translate(-50%,-50%);background:#0d0a0fd9;box-shadow:0 0 0 1px #09070b,0 1px 3px #000a;height:4px;overflow:hidden}
#march #bars span.big{height:6px}
#march #bars span b{height:100%;display:block}
#march svg{flex-shrink:0;width:38px;height:38px;filter:drop-shadow(1px 2px 1px #0008)}
#march button{pointer-events:auto;cursor:pointer;color:inherit;font:inherit;text-shadow:inherit;position:relative;border:1px solid var(--rim);border-radius:2px;background:var(--metal);box-shadow:inset 0 1px #ffffff14,0 0 0 1px #060507,0 2px 5px #0008;padding:0;touch-action:manipulation}
#march button:hover{color:#fff6e4;border-color:#e3c08d;filter:brightness(1.16)}
#march button:focus-visible{outline:2px solid #ffd98f;outline-offset:2px}
#march button:active{transform:translateY(1px)}
#march small{display:block;color:#e2685c;font:700 12px/1.3 system-ui;letter-spacing:1.4px}
#march .frame{border:1px solid #6f5d4c;background:var(--metal);border-radius:3px;box-shadow:0 0 0 1px #09080a,inset 0 1px #ffffff12,0 3px 10px #0009;position:relative}
#march .top{position:absolute;inset:0 0 auto;display:flex;align-items:center;gap:14px;height:calc(58px + var(--t));padding:var(--t) calc(12px + var(--r)) 0 calc(14px + var(--l));background:linear-gradient(#0d0b11f5,#0d0b11d0 62%,#0d0b1100);pointer-events:none}
#march .top>*{pointer-events:auto}
#march .title{display:flex;align-items:center;gap:9px;font:500 23px/1.05 Georgia,serif;text-transform:uppercase;letter-spacing:3px;color:var(--gold)}
#march .title svg{width:44px;height:44px}
#march .title small{letter-spacing:5px;margin-top:2px}
#march .resources{display:flex;align-items:center;gap:8px;margin-left:12px}
#march .resources>div{display:flex;align-items:center;gap:6px;min-width:92px;background:#0b0a0dcc;border:1px solid #463c38;border-radius:3px;padding-right:12px;height:36px;font-size:20px;font-variant-numeric:tabular-nums}
#march .resources svg{width:38px;height:38px;margin-left:-5px}
#march .resources .short{border-color:#d8402f;color:#ff9d86;animation:tk-shake .32s}
#march .resources .gain{animation:tk-gain .5s}
@keyframes tk-shake{25%{transform:translateX(-4px)}60%{transform:translateX(4px)}}
@keyframes tk-gain{30%{color:#ffe08a;transform:scale(1.05)}}
#march .duel{margin-left:auto;width:372px;margin-right:6px}
#march .ends{display:flex;justify-content:space-between;font:600 13px/1.1 Georgia,serif;color:#e8d9c2;margin-bottom:3px}
#march .ends span:last-child{color:#cfe4ff}
#march .lines{display:flex;align-items:center;gap:5px}
#march .lines svg{width:20px;height:20px;margin:-4px 0}
#march .keepbar{flex:1;height:9px;background:#0a080c;border:1px solid #58483e;display:flex;overflow:hidden;border-radius:1px}
#march .keepbar i{display:block;height:100%;width:100%;transition:width .3s}
#march .keepbar.red i{background:linear-gradient(#ff5a50,#a3101f)}
#march .keepbar.blue{justify-content:flex-end}#march .keepbar.blue i{background:linear-gradient(#cfe8ff,#4f86c4)}
#march #raid{position:relative;height:18px;margin-top:3px;text-align:center;font:700 12px/15px system-ui;letter-spacing:.4px;color:#d9ccbb;font-variant-numeric:tabular-nums}
#march #raid i{position:absolute;left:0;bottom:0;height:1.5px;width:0;background:#e0a657}
#march #raid.now{color:#ffb09c}#march #raid.now i{background:#ff4b38}
#march .top button{font-size:24px;width:48px;height:48px}
#march #pause svg{width:22px;height:22px;vertical-align:middle}
#march #quest{position:absolute;left:calc(14px + var(--l));top:calc(70px + var(--t));max-width:330px;padding:9px 16px 10px 14px;background:linear-gradient(90deg,#0e0c12e0,#0e0c1299 70%,#0e0c1200);border-left:2px solid #c9343a}
#march #quest strong{font-size:18px;margin:2px 0 3px;white-space:normal}
#march #quest span{display:block;font:500 13px/1.36 system-ui;color:#d2c7ba}
#march #quest.done{border-color:#ffd078}#march #quest.done strong{color:#ffe0a0}
#march #clash{position:absolute;bottom:calc(152px + var(--b));right:calc(14px + var(--r));font-size:16px;height:48px;padding:0 18px;background:linear-gradient(#8c1d30,#430a14);color:#fff1cf;border-color:#c89d70}
#march .zoom{display:flex;position:absolute;bottom:calc(152px + var(--b));left:calc(14px + var(--l));gap:8px}
#march .zoom button{width:48px;height:48px;font-size:24px}
#march #toast{position:absolute;bottom:calc(158px + var(--b));left:50%;transform:translateX(-50%);padding:9px 20px;background:linear-gradient(90deg,#0e0b1000,#0e0b10ee 14%,#0e0b10ee 86%,#0e0b1000);border:solid #a7835f;border-width:1px 0;border-image:linear-gradient(90deg,#0000,#c39a6c 30%,#c39a6c 70%,#0000) 1;white-space:nowrap;font:400 17px Georgia,serif}
#march .base{position:absolute;inset:auto 0 0;display:grid;grid-template-columns:226px minmax(240px,360px) minmax(550px,1fr);justify-content:center;gap:8px;height:calc(142px + var(--b));padding:6px calc(10px + var(--r)) calc(8px + var(--b)) calc(10px + var(--l));pointer-events:none}
#march .base>*{pointer-events:auto}
#march #map{cursor:crosshair;overflow:hidden}
#march #map svg{width:100%;height:100%;display:block;position:absolute;inset:0;filter:none}
#march .ping{animation:tk-ping 1.1s infinite;transform-box:fill-box;transform-origin:center}
@keyframes tk-ping{from{transform:scale(.6);opacity:1}to{transform:scale(3);opacity:0}}
#march #herald>*{position:relative}
#march .info{display:flex;align-items:center;gap:14px;padding:10px 14px 10px 12px}
#march #portrait{width:86px;height:92px;flex-shrink:0;overflow:hidden;border:1px solid #96785c;border-radius:2px;background:radial-gradient(#9c202a,#410e18 63%,#110a0e);box-shadow:inset 0 0 14px #000a}
#march #portrait.ash{background:radial-gradient(#5f83ab,#1c2c42 63%,#0b0e14)}#march #portrait.land{background:radial-gradient(#6e6248,#2e271f 63%,#120f0d)}
#march #portrait svg{width:100%;height:100%;transform:translateY(4px) scale(1.04)}
#march #portrait.wear svg{transform:none}
#march .data{flex:1;min-width:0}
#march strong{display:block;font-weight:400;font-size:22px;margin:2px 0 6px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#march .meter{height:9px;border:1px solid #5b4a44;background:#0b080b;overflow:hidden}
#march #health{height:100%;background:linear-gradient(#ff5b50,#9c0f1e);transition:width .2s}
#march #stats{font:600 13px/1.35 system-ui;color:#cbc1b3;margin-top:6px;white-space:nowrap;letter-spacing:-.1px;overflow:hidden;text-overflow:ellipsis}
#march .commands{display:flex;align-items:center;justify-content:space-evenly;gap:6px;padding:6px 10px}
#march .commands button{border:none;box-shadow:none;background:none;width:76px;height:116px;display:flex;flex-direction:column;align-items:center;justify-content:center}
#march .commands span{display:block;position:relative;width:64px;height:62px;overflow:hidden;background:radial-gradient(at 50% 28%,#51434f,#241f28 66%,#0d0b11);border:1px solid #7d6853;border-radius:3px;box-shadow:0 0 0 1px #08080c,inset 0 1px #ffffff1a;margin-bottom:5px}
#march .commands button:hover span{border-color:#f0cb94;box-shadow:0 0 14px #ff9b4a55}
#march .commands button.chosen span{border-color:#ffdf9f;box-shadow:0 0 0 1px #ffdf9f,0 0 18px #ffab4a77}
#march .commands button.poor{filter:saturate(.35) brightness(.62)}
#march .commands svg{width:50px;height:50px;margin:5px auto 0;display:block}
#march .commands i{position:absolute;top:0;left:0;background:#0e0c11d9;border-radius:0 0 3px;min-width:17px;text-align:center;font:700 12px/17px system-ui;color:#d9c8ae}
#march .commands .q{position:absolute;right:4px;bottom:2px;color:#ffe9b8;font:700 14px/1 system-ui;text-shadow:0 1px 2px #000,0 0 3px #000}
#march .commands u{position:absolute;inset:auto 0 0;height:0;background:#ffcf7055;border-top:1px solid #ffdf9f}
#march .commands .n{font:400 15px/1.1 Georgia,serif;color:#eee2cf}
#march .commands small{font:600 13px/1.35 system-ui;letter-spacing:0;color:#c1afa1}
#march .commands small em{color:#f0c675;font-style:normal}
#march .commands small b{color:#d19f78}
#march .commands button:first-child span{background:radial-gradient(#6a2430,#1c090f)}
#march #herald{inset:0;display:grid;place-content:center;text-align:center;padding-bottom:30%;animation:tk-herald .7s both}
#march #herald b{font:400 74px/1 Georgia,serif;letter-spacing:14px;text-indent:14px;text-transform:uppercase;color:#ffeacb;text-shadow:0 0 34px #ff5a3c99,0 3px 14px #000}
#march #herald small{font-size:15px;letter-spacing:6px;color:#ffc9a4;margin-bottom:12px;text-shadow:0 1px 5px #000}
#march #herald.ash b{text-shadow:0 0 34px #4f9dffaa,0 3px 14px #000;color:#e4f1ff}#march #herald.ash small{color:#b9d7ff}
@keyframes tk-herald{from{opacity:0;letter-spacing:9px}}
#march #opening{inset:0;pointer-events:auto;background:linear-gradient(90deg,#07060ce6,#07060cb0 30%,#07060c00 58%),linear-gradient(0deg,#07060ca8,#07060c00 30%);transition:opacity .55s;display:flex;align-items:center;padding:0 calc(6% + var(--r)) 0 calc(6% + var(--l))}
#march #opening.gone{opacity:0;pointer-events:none}
#march .plate{max-width:470px}
#march .plate>small{letter-spacing:3.4px;color:#e8877a}
#march .plate h1{font:400 92px/1 Georgia,serif;letter-spacing:1px;margin:14px 0 8px -5px;background:linear-gradient(#fff8e8 18%,#e8c790 52%,#9a5a3a 84%);-webkit-background-clip:text;background-clip:text;color:transparent;text-shadow:none;filter:drop-shadow(0 3px 10px #000c)}
#march .rule{display:flex;align-items:center;gap:10px;margin:0 0 14px}
#march .rule i{flex:1;height:1px;background:linear-gradient(90deg,#c99b6a,#c99b6a55)}#march .rule svg{width:34px;height:34px}
#march .plate p{font:400 19px/1.5 Georgia,serif;color:#e6dccd;margin:0 0 24px}
#march .choices{display:flex;flex-wrap:wrap;gap:12px}
#march .choices button{min-height:52px;padding:0 22px;font-size:18px}
#march #begin{background:linear-gradient(#a3202f,#4b0a15);border-color:#e0b27e;color:#fff4dc;box-shadow:0 0 26px #ff5a3a4a,inset 0 1px #ffffff30}
#march kbd{font:600 12px/1 system-ui;border:1px solid #ffffff40;border-radius:3px;padding:3px 6px;margin-left:12px;color:#ffe9cc}
#march .more{display:flex;gap:22px;align-items:center;margin-top:16px}
#march .more button,#march .more a{background:none;border:none;box-shadow:none;color:#e2c49c;font:500 16px/44px Georgia,serif;min-width:48px;height:48px;display:inline-block;text-decoration:underline;text-underline-offset:4px;pointer-events:auto}
#march.wait #begin:before{content:"";position:absolute;left:0;bottom:0;height:3px;width:40%;background:#ffd48a;animation:tk-load 1.1s infinite alternate}
@keyframes tk-load{to{left:60%}}
#march #shade{inset:0;pointer-events:auto;display:grid;grid-template:minmax(0,1fr)/minmax(0,1fr);place-items:center;background:radial-gradient(#0d0b1499,#07060ce0);padding:8px calc(8px + var(--r)) 8px calc(8px + var(--l))}
#march .book{width:680px;max-width:100%;max-height:100%;overflow:auto;pointer-events:auto;touch-action:pan-y;text-align:center;padding:26px 32px 18px}
#march .book h1{font:400 46px/1.05 Georgia,serif;margin:10px auto 14px;color:var(--gold)}
#march .book ul{list-style:none;margin:0 0 18px;padding:0;text-align:left;display:grid;gap:10px}
#march .book li{display:flex;gap:14px;align-items:center;font:500 15px/1.42 system-ui;color:#ddd3c8}
#march .book li b{display:block;font:400 17px/1.25 Georgia,serif;color:#f4dfba}
#march .book li svg{width:42px;height:42px;background:#0b0a0d99;border:1px solid #51433a;border-radius:3px;padding:2px}
#march #guide p{font:400 18px/1.5 Georgia,serif;color:#e1d7ce;margin:0 0 18px}
#march #tally{display:flex;justify-content:center;gap:12px;margin:0 0 18px}
#march #tally:empty{display:none}
#march #tally div{flex:1;padding:12px 6px;background:#0b0a0dad;border:1px solid #4d4039;border-radius:3px}
#march #tally b{display:block;font:400 30px/1 Georgia,serif;color:#ffe6bd;margin-bottom:6px}
#march #tally small{color:#c3b5a6;letter-spacing:.6px}
#march .book .choices{justify-content:center}
#march .book a{display:inline-block;color:#e2c49c;margin-top:6px;font-size:16px;line-height:48px;pointer-events:auto}
#march.phone .title,#march.phone .ends,#march.phone .zoom{display:none}
#march.phone .top{height:calc(50px + var(--t));gap:7px;padding-left:calc(8px + var(--l));padding-right:calc(8px + var(--r))}
#march.phone .resources{margin:0;gap:5px}
#march.phone .resources>div{min-width:0;height:32px;font-size:16px;padding-right:9px}
#march.phone .resources svg{width:30px;height:30px}
#march.phone .duel{width:auto;flex:1;max-width:250px;margin:0 auto}
#march.phone .top button{width:46px;height:44px;font-size:21px}
#march.phone #quest{top:calc(52px + var(--t));left:calc(8px + var(--l));max-width:min(300px,46%);padding:5px 12px 6px 10px}
#march.phone #quest strong{font-size:15px;margin:1px 0}
#march.phone #quest small{font-size:11px}
#march.phone #quest span{font-size:12px;line-height:1.28}
#march.phone .base{height:calc(94px + var(--b));grid-template-columns:128px minmax(0,1fr) 374px;gap:6px;padding:0 calc(8px + var(--r)) calc(6px + var(--b)) calc(8px + var(--l))}
#march.phone #portrait{display:none}
#march.phone .info{padding:6px 10px}
#march.phone .info small{font-size:11px;letter-spacing:.7px;white-space:nowrap;overflow:hidden}
#march.phone strong{font-size:15px;margin:1px 0 4px}
#march.phone #stats{font-size:11px;margin-top:4px}
#march.phone .commands{gap:2px;padding:3px 4px}
#march.phone .commands button{width:50px;height:82px}
#march.phone .commands span{width:46px;height:42px;margin-bottom:3px}
#march.phone .commands svg{width:36px;height:36px;margin-top:3px}
#march.phone .commands i{display:none}
#march.phone .commands .n{font-size:12px}
#march.phone .commands small{font-size:12px;line-height:1.2}
#march.phone #clash{bottom:calc(102px + var(--b));right:calc(8px + var(--r));font-size:14px;padding:0 14px;height:44px}
#march.phone #toast{bottom:calc(104px + var(--b));font-size:14px;padding:7px 14px}
#march.phone .plate h1{font-size:58px;margin:6px 0 4px -3px}
#march.phone .plate p{font-size:15px;line-height:1.4;margin-bottom:12px}
#march.phone .plate{max-width:370px}
#march.phone .plate>small,#march.tall .plate>small{letter-spacing:1.3px;white-space:nowrap}
#march.phone .rule{margin-bottom:8px}
#march.phone .choices button{min-height:46px;font-size:16px;padding:0 16px}
#march.phone kbd,#march.tall kbd,#march.touch kbd{display:none}
#march.phone .more{margin-top:6px}
#march.phone .book{padding:10px 18px 6px;width:640px}
#march.phone .book>small{display:none}
#march.phone .book h1{font-size:25px;margin:2px 0 8px}
#march.phone .book ul{grid-template-columns:1fr 1fr;gap:7px 14px;margin-bottom:10px}
#march.phone .book li{font-size:12px;line-height:1.3;gap:9px}
#march.phone .book li b{font-size:14px}
#march.phone .book li svg{width:32px;height:32px}
#march.phone .book a{margin-top:0}
#march.phone #herald b{font-size:46px;letter-spacing:8px}
#march.phone #herald small{font-size:12px;letter-spacing:3px}
#march.phone #tally b{font-size:22px}#march.phone #tally div{padding:7px 4px}#march.phone #tally{margin-bottom:10px}
#march.tall .title,#march.tall .zoom,#march.tall .ends{display:none}
#march.tall .top{height:calc(104px + var(--t));flex-wrap:wrap;gap:0 7px;align-content:flex-start;padding:calc(8px + var(--t)) calc(10px + var(--r)) 0 calc(10px + var(--l))}
#march.tall .resources{margin:0;gap:5px;flex:1}
#march.tall .resources>div{min-width:0;flex:1;height:36px;font-size:16px;padding-right:4px}
#march.tall .resources svg{width:30px;height:30px}
#march.tall .duel{order:5;width:100%;margin:6px 0 0}
#march.tall .top button{width:46px;height:44px}
#march.tall #quest{top:calc(104px + var(--t));left:10px;right:10px;max-width:none}
#march.tall .base{height:calc(300px + var(--b));grid-template-columns:150px minmax(0,1fr);grid-template-rows:100px 1fr;padding:0 10px calc(8px + var(--b))}
#march.tall .commands{grid-column:span 2;display:grid;grid-template-columns:repeat(4,1fr);justify-items:center;padding:6px}
#march.tall .commands button{height:86px}
#march.tall .commands span{width:56px;height:46px;margin-bottom:3px}
#march.tall .commands svg{width:40px;height:40px;margin-top:3px}
#march.tall .commands i{display:none}
#march.tall #portrait{width:62px;height:70px}
#march.tall .info{padding:8px 10px;gap:10px}
#march.tall strong{font-size:17px}
#march.tall #clash{bottom:calc(310px + var(--b));right:10px}
#march.tall #toast{bottom:calc(366px + var(--b));font-size:15px;max-width:94%;white-space:normal;width:max-content;text-align:center}
#march.tall #opening{align-items:flex-end;padding:0 22px calc(26px + var(--b));background:linear-gradient(0deg,#07060cf5,#07060cc0 38%,#07060c00 62%)}
#march.tall .plate h1{font-size:68px}
#march.tall .plate p{font-size:17px}
#march.tall .choices button{flex:1 0 auto}
#march.tall #herald b{font-size:44px;letter-spacing:6px;text-indent:6px}
#march.tall #herald small{font-size:13px;letter-spacing:3px}
#march.tall .book{padding:16px 16px 4px}
#march.tall .book h1{font-size:32px;margin:6px auto 10px}
#march.tall .book .choices{gap:8px}
#march.tall .book .choices button{min-height:46px;padding:0 14px;font-size:16px;flex:1 0 30%}
#march.tall #tally{flex-wrap:wrap}#march.tall #tally div{flex:1 0 40%}
@media (prefers-reduced-motion:reduce){#march *{animation-duration:.01s!important;transition:none!important}}
`;

// A front view for inspecting wear, even when the unit faces away.
export function damagePortrait(zone: string, wear: Map<string, number>, guard: boolean) {
  const part = (name: string, d: string, base: string) => {
    const amount = wear.get(name) ?? 0;
    const fill = name === zone ? "#ffbb47" : amount >= 24 ? "#d33233" : amount > 0 ? "#97414a" : base;
    return (
      '<path fill="' +
      fill +
      '" stroke="' +
      (name === zone ? "#fff1c4" : "#17141a") +
      '" stroke-width="1.5" d="' +
      d +
      '"/>'
    );
  };
  return (
    '<svg viewBox="0 0 84 90" aria-hidden="true">' +
    part("Back", "M22 18 L62 18 73 79 50 70 42 79 33 70 11 79Z", "#4d2832") +
    part("Lower body", "M31 49H53L57 62 54 77 60 83H45L42 61 39 83H24L30 77 27 62Z", "#777481") +
    part("Torso", "M28 20L42 23 56 20 52 47 42 52 32 47Z", "#b9b1a2") +
    part("Left shoulder", "M28 18L32 32 23 36 13 32 17 22Z", "#94929a") +
    part("Right shoulder", "M56 18L52 32 61 36 71 32 67 22Z", "#94929a") +
    part(guard ? "Helm" : "Hood", "M42 2L52 9 50 20 42 24 34 20 32 9Z", "#ddd2b5") +
    '<path fill="#221d22" d="M33 10L42 13 51 10 50 14 43 16 42 21 41 16 34 14ZM59 36L67 35 65 54 59 58 55 54Z"/>' +
    '<path fill="none" stroke="#38292c" stroke-width="2" d="M32 30L42 35 52 30M32 43H52M42 35V42M27 67H38M46 67H56"/>' +
    (guard
      ? part("Shield", "M10 38L21 34 32 38 30 55 21 65 12 55Z", "#646571") +
        '<path stroke="#efd6a4" stroke-width="2" fill="none" d="M21 39L26 48 21 56 16 48Z"/>'
      : "") +
    "</svg>"
  );
}

import { cost, river, thickets } from "./realm.ts";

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
  pause: '<path fill="#d3c3aa" d="M11 7h8v34h-8zm18 0h8v34h-8z"/>',
};
export const icon = (name: string) =>
  '<svg aria-hidden="true" viewBox="0 0 48 48" fill="none" stroke="#120f12" stroke-linejoin="miter" stroke-width="1.1">' +
  (pict[name] ?? pict.crest) +
  "</svg>";
export const actions = ["army", "worker", "guard", "sage", "farm", "tower", "barracks"] as const;
const actionNames = ["Army", "Settler", "Warden", "Weaver", "Home", "Tower", "Garrison"];
export const keys = ["Q", "1", "2", "3", "4", "5", "6"];
const dots = thickets
  .map(([x, z, r]) => '<circle cx="' + x + '" cy="' + z + '" r="' + r + '" fill="#302028"/>')
  .join("");
const channel = Array.from({ length: 29 }, (_, i) => river(i - 14) + "," + (i - 14)).join(" ");
export function panel() {
  return `<div id="field"><div id="bars"></div><div id="marquee" hidden></div></div>
  <div class="top">
  <div class="title">${icon("crest")}<div>Tidekeep<small>THORNWOOD</small></div></div>
  <div class="resources">${["gold", "wood", "food"].map((k, i) => '<div title="' + ["Gold", "Timber", "Population"][i] + '">' + icon(k) + '<b id="' + k + '"></b></div>').join("")}</div>
  <div class="aim"><small>OBJECTIVE</small>Destroy the Ashen Keep</div>
  <button id="help" title="How to play (H)">?</button><button id="pause" aria-label="Pause" title="Pause (Esc)">${icon("pause")}</button></div>
  <div id="hits" aria-hidden="true"></div>
  <div id="toast" hidden></div>
  <button id="clash" title="Start a bridge clash or focus on a fight (B)">Bridge clash</button>
  <div class="base">
    <div id="map" class="frame" title="Drag to move the camera">
      <svg viewBox="-23 -14 46 28" preserveAspectRatio="none"><path fill="#16151d" d="M-23-14H23V14H-23Z"/><rect x="-20" y="-10" width="40" height="20" rx="8" fill="#63585a"/>
      <path d="M-16-3L-10-2 -5-5H8L13-1 16-4M-16 4H11L13-1M-10-3V4" stroke="#94867b" fill="none" stroke-width="1.6"/>${dots}
      <polyline points="${channel}" stroke="#375369" fill="none" stroke-width="3.3"/><path d="M-3-5H3M-3 4H3" stroke="#c2ad95" stroke-width="1.8"/>
      <g id="pins"></g><rect id="view" fill="#eee9dc" fill-opacity=".09" stroke="#dbc69f" stroke-width=".34"/></svg>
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
          "</i></span>" +
          actionNames[i] +
          "<small>" +
          (g ? "<em>" + g + "</em>" + (w ? " <b>" + w + "</b>" : "") : "Select") +
          "</small></button>"
        );
      })
      .join("")}</div>
    <div class="zoom"><button id="plus" aria-label="Zoom in">+</button><button id="minus" aria-label="Zoom out">−</button></div>
  </div>
  <div id="shade" hidden><div class="frame book" role="dialog" aria-modal="true">
   <small>TIDEKEEP   ◆   THORNWOOD</small><h1 id="heading"></h1><p id="guide"></p>
   <div><button id="resume">Resume</button><button id="restart">New battle</button><button id="mute">Sound on</button></div>
   <a href="?isles">Play the Pearl Isles naval game</a>
  </div></div>`;
}
export const style = `
#march{position:fixed;z-index:3;isolation:isolate;color:#e2d7c6;user-select:none;touch-action:none;pointer-events:none;font:600 16px/1.15 Georgia,serif;text-shadow:0 2px 2px #100905;--gold:#eadbc4;--rim:#7d664f;--dark:#16151a;--metal:repeating-linear-gradient(118deg,#c9c4ca06 0px,transparent 2px,#0b060709 3px),linear-gradient(#211e24,#120f14 72%,#1d171d)}
#march *{box-sizing:border-box}#march [hidden]{display:none!important}
#march #field,#march #shade{position:absolute;inset:0;pointer-events:auto;overflow:hidden}
#march #field{cursor:default}
#march #marquee{position:absolute;border:1.75px solid #e6c191;background:#a9845a29;pointer-events:none}
#march #bars{pointer-events:none}
#march #hits{position:absolute;inset:55px 0 139px;overflow:hidden;pointer-events:none}
#march #hits span{position:absolute;transform:translate(-50%,-100%);white-space:nowrap;color:#fff4d8;font:700 17px Georgia,serif;text-shadow:0 1px 3px #000,1px 1px 2px #000,-1px -1px 2px #000}
#march #hits .pointer{position:absolute;height:1px;transform-origin:0 50%;background:linear-gradient(90deg,#ffdfa4e0,#ffdea679);box-shadow:0 1px 2px #190914}
#march #hits .pointer:before{content:"";position:absolute;top:-5px;left:-5px;width:8px;height:8px;border:1.5px solid #fff3bd;transform:rotate(45deg);box-shadow:0 0 5px #ff692e,inset 0 0 3px #370c0a}
#march #hits i{font:700 11px system-ui;letter-spacing:1px;text-transform:uppercase;margin-right:6px}
#march #clash{position:absolute;bottom:150px;right:17px;font-size:17px;letter-spacing:.35px;padding:8px 18px;background:linear-gradient(#78182a,#370910);color:#fff1cf;border-color:#c49c71}
#march #clash:before{content:"⚔︎";margin-right:9px}
#march.vertical #hits{inset:0}
#march.vertical #clash{bottom:12px;right:12px;font-size:29px;padding:13px 22px}
#march.vertical #toast{left:16px;transform:none;font-size:24px;max-width:895px;overflow:hidden}
#march #bars span{position:absolute;transform:translate(-50%,-50%);background:#120e13;border:1px solid #09070b;box-shadow:0 1px 2px #0007;height:5px;border-radius:2px;overflow:hidden}
#march #bars span b{height:100%;display:block}
#march svg{flex-shrink:0;width:38px;height:38px;filter:drop-shadow(1px 2px 1px #0008)}
#march button{pointer-events:auto;cursor:pointer;color:inherit;font:inherit;text-shadow:inherit;position:relative;border:1px solid #8b7560;border-radius:1px;background:var(--metal);box-shadow:inset 0 0 0 2px #100f12,0 0 0 2px #060507;padding:0}
#march button:hover,#march button.chosen{color:#fff2dd;border-color:#d0b592;filter:brightness(1.19)}
#march button:active{transform:translateY(2px)}
#march .top{position:absolute;inset:0 0 auto;display:flex;align-items:center;gap:14px;height:55px;padding:0 21px 2px 16px;background:linear-gradient(#17151adc,#110e13eb 70%,#1e0e13ea),var(--metal);border-bottom:1px solid #85715f;box-shadow:0 3px 4px #130a03c7,inset 0 -4px 0 #0009;pointer-events:auto}
#march .title{display:flex;align-items:center;gap:10px;font:500 24px/1.1 Georgia,serif;text-transform:uppercase;letter-spacing:3.3px;color:var(--gold);margin-right:33px}
#march .title svg{width:48px;height:49px}
#march small{display:block;color:#d05a52;font:700 11px/1.36 system-ui;letter-spacing:1.55px}
#march .title small{font-size:10px;letter-spacing:5.53px;padding-left:1px;color:#d45a57}
#march .resources{display:flex;align-items:center;gap:17px}
#march .resources>div{display:flex;align-items:center;gap:7px;min-width:119px;color:#e6d9c6;background:#0e0e0f;border:1px solid #4c4340;border-top-color:black;box-shadow:0 1px #7162524a,inset 1px 2px 4px #000;border-radius:1px;padding-right:15px;height:35px;font-size:21px;font-variant-numeric:tabular-nums}
#march .resources svg{width:44px;height:44px;margin-left:-7px}
#march .aim{margin-left:auto;font-size:18px;font-weight:400;text-align:right;padding-right:8px}
#march .aim small{font-size:10px;letter-spacing:2px;color:#b8a08a;margin-bottom:2px}
#march .top button,#march .zoom button{font-size:27px;width:42px;height:39px}
#march #pause svg{width:25px;height:25px;vertical-align:middle}
#march .base{position:absolute;inset:auto 0 0;display:grid;grid-template-columns:220px 1fr 598px;gap:8px;height:139px;padding:7px 10px 9px;background:linear-gradient(#1e1b21,#06060a);border-top:1px solid #947d67;box-shadow:0 -4px 9px #0f0b0499;pointer-events:auto}
#march .frame{border:1px solid #736354;background:var(--metal);border-radius:1px;box-shadow:0 0 0 2px #09080a,inset 0 0 0 2px #0b0a0c,inset 0 0 0 3px #67504477,inset 0 0 18px #090706;position:relative}
#march .frame:before,#march .frame:after{content:"";position:absolute;inset:3px 3px auto auto;width:6px;height:5px;transform:rotate(45deg);background:radial-gradient(at 25% 20%,#f2d9ab,#805e43 60%);box-shadow:1px 1px 1px #130c07;pointer-events:none}
#march .frame:after{inset:auto auto 3px 3px}
#march #map{padding:5px;cursor:crosshair}
#march #map svg{width:100%;height:100%;display:block;position:absolute;inset:0;padding:4px}
#march .info{display:flex;align-items:center;gap:15px;padding:10px 17px 10px 13px}
#march #portrait{width:91px;height:91px;flex-shrink:0;overflow:hidden;border:1px solid #907561;border-radius:1px;background:radial-gradient(#9c202a,#410e18 63%,#110a0e);box-shadow:inset 3px 4px 12px #0008,0 0 0 2px #140b0b}
#march #portrait svg{width:100%;height:100%;transform:translateY(5px) scale(1.06)}
#march #portrait.wear svg{transform:none}
#march .data{flex:1;min-width:0}
#march strong{display:block;font-weight:400;font-size:24px;margin:2px 0 7px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#march .meter{height:10px;border:1px solid #6a5351;box-shadow:0 0 0 2px #140d09;background:#130b0b;border-radius:2px;overflow:hidden}
#march #health{height:100%;background:linear-gradient(#db3849,#8b0918)}
#march #stats{font:600 13px/1.4 system-ui;color:#bfb6a9;margin-top:5px}
#march .commands{display:flex;align-items:center;justify-content:center;gap:11px;padding:6px 12px}
#march .commands button{font-size:15px;font-weight:400;border:none;box-shadow:none;background:none;width:70px}
#march .commands span{display:block;position:relative;background:radial-gradient(at 50% 32%,#453946,#211e25 66%,#0c0a10);border:1px solid #756250;border-radius:1px;box-shadow:0 0 0 2px #08080c,inset 0 0 0 2px #100f13;margin:0 4px 5px}
#march .commands button:hover span,#march .commands button.chosen span{border-color:#dbb78c}
#march .commands svg{width:47px;height:47px;margin:3px auto 2px}
#march .commands i{position:absolute;top:-3px;left:-4px;background:#100e13;border:1px solid #725c48;border-radius:1px;min-width:16px;font:700 12px/16px system-ui}
#march .commands small{font:600 12px/1.32 system-ui;letter-spacing:0;color:#c1afa1}
#march .commands em{color:#e5bc72;font-style:normal}
#march .commands b{color:#c59572}
#march .zoom{display:flex;position:absolute;bottom:149px;left:15px;gap:7px}
#march .zoom button{width:34px;height:32px;font-size:23px}
#march #toast{position:absolute;bottom:151px;left:50%;transform:translateX(-50%);padding:8px 18px;background:#0e0b10ee;border:1px solid var(--rim);border-radius:1px;box-shadow:0 2px 4px #0009;white-space:nowrap;font:400 17px Georgia,serif;letter-spacing:.25px}
#march #shade{display:grid;place-items:center;backdrop-filter:blur(4px);background:#0d0b14a6}
#march #toast:before,#march #toast:after{content:"";position:absolute;top:calc(50% - 4px);left:-5px;width:7px;height:7px;background:#921225;border:1px solid #c5ab8e;transform:rotate(45deg)}
#march #toast:after{left:auto;right:-5px}
#march .commands button:first-child span{background:radial-gradient(#5c1e28,#1c090f)}
#march .commands button.chosen span{background:radial-gradient(#6f1b27,#290c11)}
#march .book{width:610px;text-align:center;padding:32px}
#march .book h1{font-size:42px;margin:12px auto;color:var(--gold)}
#march .book p{font:500 18px/1.58 system-ui;white-space:pre-line;color:#e1d7ce}
#march .book button{margin:8px;padding:10px 20px;font-size:18px}
#march .book a{display:block;color:#d8af8a;margin-top:22px;font-size:16px}
#march.compact .book{transform:scale(1.17)}
#march.vertical .base{height:306px;bottom:-314px;grid-template-columns:317px 1fr;grid-template-rows:132px 144px;gap:8px}
#march.vertical .commands{grid-column:span 2;justify-content:space-evenly}
#march.vertical .commands button{width:124px;font-size:24px}
#march.vertical .commands span{margin:auto auto 8px;width:95px}
#march.vertical .commands svg{width:65px;height:65px}
#march.vertical .commands i{display:none}
#march.vertical .commands small{font-size:21px}
#march.vertical .zoom{bottom:324px}
#march.vertical .zoom button{width:76px;height:76px;font-size:52px}
#march.vertical .top{height:132px;top:-138px}
#march.vertical .aim{display:none}
#march.vertical .title{font-size:49px}
#march.vertical .title small{font-size:19px}
#march.vertical .top button{width:85px;height:85px;margin-left:auto;font-size:53px}
#march.vertical #pause svg,#march.vertical .resources svg{width:60px;height:60px}
#march.vertical .resources>div{font-size:39px;height:73px;min-width:165px}
#march.vertical .book{transform:scale(1.8)}
#march.vertical #toast{font-size:30px;bottom:30px}
#march.vertical strong{font-size:35px}
#march.vertical #stats,#march.vertical .info small{font-size:22px}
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

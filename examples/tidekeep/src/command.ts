import { cost, river, thickets } from "./realm.ts";

const guard =
  '<path fill="#244ca0" d="M5 47l3-10 14-7h4l13 7 5 10"/><path fill="#2346a2" d="M16 14Q13-1 35 2l8 13-9-4 3 6-14-6"/><path fill="#539cff" d="M17 7Q28-2 40 10L27 6l-7 6z"/><path fill="#7c92aa" d="M9 29L8 16 15 9l12-1 10 6 2 17-11 11-2-12H22l-2 12z"/><path fill="#d4e5e9" d="M9 19l3-6 10-5 7 1-3 10zM9 22l6 4 2 10-6-4z"/><path fill="#172333" d="M10 19l14 3 14-4-2 8-12 3-13-4z"/><path fill="#ffe283" d="M22 8h5l-1 22-3 5-2-13-13-2v-3l14 2zM26 19l13-4v4l-13 4z"/><path d="M11 30l7 3m-6 1 6 3m14-7-3 4m7-6-4 8"/><path fill="#ffd465" d="M4 37l10 3 5 7H2zM44 37l-10 3-5 7h17z"/>';
const pict: Record<string, string> = {
  guard,
  army: guard,
  sage: '<path fill="#367cca" d="M4 46l7-21L24 2l14 24 6 20z"/><path fill="#091833" d="M12 28l12-14 12 14-9 10h-7z"/><path fill="#fffada" d="M14 30l10 4 10-4-10 17z"/><path stroke="#ffda59" stroke-width="3" d="M8 27L24 9l16 18"/><path fill="#68ffff" d="M18 23h3v3h-3zm9 0h3v3h-3z"/>',
  worker:
    '<path fill="#276fbd" d="M3 47l4-13 16-6 17 6 5 13"/><path fill="#efb674" d="M9 16h30l-4 18-11 4-12-5z"/><path fill="#903c22" d="M11 25l9 5 6-2 11-4-3 15-12 6-9-10z"/><path fill="#3784e9" d="M6 17L14 7l12-3 13 7 3 8-18-3z"/><path fill="#193970" d="M5 19l19-5 19 3-2 5-16-2-18 4z"/><path stroke-width="3" d="M17 23v4m13-4v4"/><path fill="#ffdb59" d="M20 5l7-4 5 5-8 3z"/>',
  gold: '<path fill="#dc7611" d="M2 32l7-13 12 1 5 17-13 4zM21 39l4-13 13-4 8 12-10 8z"/><path fill="#ffcf28" d="M2 32l9-10 12 6-10 5zm20 4 5-9 12-4-5 10zM11 21l8-14 13-1 7 12-16 9z"/><path fill="#fff994" d="M11 21l10-13 12-2-12 12zM3 30l6-10 5 1-5 7zM27 27l11-3-7 6z"/>',
  wood: '<path fill="#894423" d="M3 24L28 6l14 5-4 12-21 17zM17 35l19-16 9 4-1 9-17 13z"/><path stroke="#dea055" d="M14 31l22-18m-16 21 18-14M10 26 33 9"/><g fill="#eab570"><circle cx="12" cy="31" r="10"/><circle cx="26" cy="38" r="7"/></g><circle fill="#aa682c" cx="12" cy="31" r="5"/><path stroke="#3a8329" fill="#87b538" d="M20 14Q0 16 4 2zM25 10Q17-1 33 3z"/>',
  food: '<path stroke="#eda43a" stroke-width="4" d="M10 46L32 9m-8 36 13-18"/><path fill="#fadb68" d="M13 38L4 27l2-8 11 11 1-13-2-8 10 6L34 2l1 14-11 6 11-1-8 8-10 3 9 2zM29 40l4-8 11-6-4 10z"/>',
  tower:
    '<path fill="#a8afaf" d="M9 44l5-25-3-4V9h27v6l-4 4 5 25z"/><path fill="#4a5967" d="M25 44l-1-29h10l4 28z"/><path fill="#4c86e2" d="M3 14L23 2l21 12v4H3z"/><path fill="#ffc55d" d="M4 14h39v4H4zM20 25h5v8h-5z"/>',
  farm: '<path fill="#f5d496" d="M7 43V23l17-14 16 15v19z"/><path fill="#b3511f" d="M2 27L19 6h13l14 19-17 2-9-8L6 31z"/><path fill="#ffbd36" d="M2 24L18 5h16L18 12 8 25z"/><path fill="#7b3923" d="M11 43V31l10-2v14zM27 29h9v8h-9z"/>',
  barracks:
    '<path fill="#bbaca2" d="M4 43V19h10V9h20v10h10v24z"/><path fill="#21458b" d="M1 22l8-16 9 16zM31 22l8-16 7 16zM12 15l12-13 13 13z"/><path fill="#553126" d="M19 43V32q5-10 10 0v11z"/><path fill="#ffc859" d="M20 16h8v8l-4 3-4-3z"/>',
  crest:
    '<path fill="#f1b643" d="M3 7l21-5 21 5-4 23-17 16L7 30z"/><path fill="#184480" d="M7 10l17-4 17 4-4 19-13 12-13-12z"/><path fill="#4187d1" d="M8 10l16-4v34L11 29z"/><path fill="#ffe39b" d="M24 7l4 11 10 2-9 6-5 11-5-11-9-6 10-2z"/>',
  pause: '<path fill="#fddd89" d="M11 7h9v34h-9zm17 0h9v34h-9z"/>',
};
export const icon = (name: string) =>
  '<svg aria-hidden="true" viewBox="0 0 48 48" fill="none" stroke="#321d15" stroke-linejoin="round" stroke-width="1.55">' +
  (pict[name] ?? pict.crest) +
  "</svg>";
export const actions = ["army", "worker", "guard", "sage", "farm", "tower", "barracks"] as const;
const actionNames = ["Army", "Settler", "Warden", "Weaver", "Home", "Tower", "Garrison"];
export const keys = ["Q", "1", "2", "3", "4", "5", "6"];
const dots = thickets
  .map(([x, z, r]) => '<circle cx="' + x + '" cy="' + z + '" r="' + r + '" fill="#284c35"/>')
  .join("");
const channel = Array.from({ length: 29 }, (_, i) => river(i - 14) + "," + (i - 14)).join(" ");
export function panel() {
  return `<div id="field"><div id="bars"></div><div id="marquee" hidden></div></div>
  <div class="top">
  <div class="title">${icon("crest")}<div>Tidekeep<small>THORNWOOD</small></div></div>
  <div class="resources">${["gold", "wood", "food"].map((k, i) => '<div title="' + ["Gold", "Timber", "Population"][i] + '">' + icon(k) + '<b id="' + k + '"></b></div>').join("")}</div>
  <div class="aim"><small>OBJECTIVE</small>Destroy the Crimson Keep</div>
  <button id="help" title="How to play (H)">?</button><button id="pause" aria-label="Pause" title="Pause (Esc)">${icon("pause")}</button></div>
  <div id="toast" hidden></div>
  <div class="base">
    <div id="map" class="frame" title="Drag to move the camera">
      <svg viewBox="-23 -14 46 28" preserveAspectRatio="none"><path fill="#1e3c2c" d="M-23-14H23V14H-23Z"/><rect x="-20" y="-10" width="40" height="20" rx="8" fill="#849159"/>
      <path d="M-16-3L-10-2 -5-5H8L13-1 16-4M-16 4H11L13-1M-10-3V4" stroke="#b09a60" fill="none" stroke-width="1.6"/>${dots}
      <polyline points="${channel}" stroke="#338bb4" fill="none" stroke-width="3.3"/><path d="M-3-5H3M-3 4H3" stroke="#cda767" stroke-width="1.8"/>
      <g id="pins"></g><rect id="view" fill="#fff6bb" fill-opacity=".09" stroke="#ffedac" stroke-width=".34"/></svg>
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
#march{position:fixed;z-index:3;isolation:isolate;color:#ffe9b2;user-select:none;touch-action:none;pointer-events:none;font:600 16px/1.15 Georgia,serif;text-shadow:0 2px 2px #100905;--gold:#ffdf8a;--rim:#bf8b42;--dark:#16151a;--wood:repeating-linear-gradient(2deg,#592f1c33 0px,transparent 3px,#d2ac680a 4px),linear-gradient(#493127,#241913 72%,#36231c)}
#march *{box-sizing:border-box}#march [hidden]{display:none!important}
#march #field,#march #shade{position:absolute;inset:0;pointer-events:auto;overflow:hidden}
#march #field{cursor:default}
#march #marquee{position:absolute;border:1.75px solid #caff84;background:#aeff5029;pointer-events:none}
#march #bars{pointer-events:none}
#march #bars span{position:absolute;transform:translate(-50%,-50%);background:#201816;border:1.5px solid #211816;box-shadow:0 1px 2px #0007;height:6px;border-radius:2px;overflow:hidden}
#march #bars span b{height:100%;display:block}
#march svg{flex-shrink:0;width:38px;height:38px;filter:drop-shadow(1px 2px 1px #0008)}
#march button{pointer-events:auto;cursor:pointer;color:inherit;font:inherit;text-shadow:inherit;position:relative;border:2px outset #aa834b;border-radius:5px;background:var(--wood);box-shadow:inset 0 0 0 2px #2c1810,0 0 0 2px #170e0a;padding:0}
#march button:hover,#march button.chosen{color:#fff3b7;border-color:#ffe087;filter:brightness(1.19)}
#march button:active{transform:translateY(2px)}
#march .top{position:absolute;inset:0 0 auto;display:flex;align-items:center;gap:14px;height:66px;padding:0 21px 2px 16px;background:linear-gradient(#161317d9,#151216eb 70%,#291d19ea),var(--wood);border-bottom:3px ridge #bb904c;box-shadow:0 3px 4px #130a03c7,inset 0 -4px 0 #0009;pointer-events:auto}
#march .title{display:flex;align-items:center;gap:10px;font-size:30px;letter-spacing:-.7px;color:var(--gold);margin-right:33px}
#march .title svg{width:53px;height:56px}
#march small{display:block;color:#cca66e;font:700 11px/1.36 system-ui;letter-spacing:1.55px}
#march .title small{font-size:10px;letter-spacing:3.47px;padding-left:1px;color:#dab581}
#march .resources{display:flex;align-items:center;gap:17px}
#march .resources>div{display:flex;align-items:center;gap:7px;min-width:119px;color:#fff4cf;background:#0e0e0f;border:1px solid #5b4330;border-top-color:black;box-shadow:0 1px #a788494a,inset 1px 2px 4px #000;border-radius:4px;padding-right:15px;height:35px;font-size:21px;font-variant-numeric:tabular-nums}
#march .resources svg{width:44px;height:44px;margin-left:-7px}
#march .aim{margin-left:auto;font-size:18px;text-align:right;padding-right:8px}
#march .aim small{font-size:10px;letter-spacing:2px;color:#c4995b;margin-bottom:2px}
#march .top button,#march .zoom button{font-size:27px;width:42px;height:39px}
#march #pause svg{width:25px;height:25px;vertical-align:middle}
#march .base{position:absolute;inset:auto 0 0;display:grid;grid-template-columns:220px 1fr 598px;gap:8px;height:139px;padding:7px 10px 9px;background:linear-gradient(#493a2a,#1a1412);border-top:4px ridge #d1a256;box-shadow:0 -4px 9px #0f0b0499;pointer-events:auto}
#march .frame{border:3px ridge #9c733a;background:var(--wood);border-radius:8px;box-shadow:0 0 0 2px #120e0c,inset 0 0 0 3px #20150f,inset 0 0 18px #090706;position:relative}
#march .frame:before,#march .frame:after{content:"";position:absolute;inset:3px 3px auto auto;width:6px;height:6px;border-radius:50%;background:radial-gradient(at 25% 20%,#fff5b4,#96662f 60%);box-shadow:1px 1px 1px #130c07;pointer-events:none}
#march .frame:after{inset:auto auto 3px 3px}
#march #map{padding:5px;cursor:crosshair}
#march #map svg{width:100%;height:100%;display:block;position:absolute;inset:0;padding:4px}
#march .info{display:flex;align-items:center;gap:15px;padding:10px 17px 10px 13px}
#march #portrait{width:91px;height:91px;flex-shrink:0;overflow:hidden;border:3px ridge #d29d4f;border-radius:7px;background:radial-gradient(#587bac,#1a3348 63%,#111624);box-shadow:inset 3px 4px 12px #0008,0 0 0 2px #140b0b}
#march #portrait svg{width:100%;height:100%;transform:translateY(5px) scale(1.06)}
#march .data{flex:1;min-width:0}
#march strong{display:block;font-size:23px;margin:2px 0 7px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#march .meter{height:10px;border:1px solid #896230;box-shadow:0 0 0 2px #140d09;background:#130b0b;border-radius:2px;overflow:hidden}
#march #health{height:100%;background:linear-gradient(#afeb59,#41832c)}
#march #stats{font:600 13px/1.4 system-ui;color:#edcf98;margin-top:5px}
#march .commands{display:flex;align-items:center;justify-content:center;gap:11px;padding:6px 12px}
#march .commands button{font-size:15px;border:none;box-shadow:none;background:none;width:70px}
#march .commands span{display:block;position:relative;background:radial-gradient(at 50% 32%,#4a6173,#222838 66%,#11161d);border:3px outset #b99051;border-radius:6px;box-shadow:0 0 0 2px #190e0b,inset 0 0 0 2px #241a13;margin:0 4px 5px}
#march .commands button:hover span,#march .commands button.chosen span{border-color:#ffdf7b}
#march .commands svg{width:47px;height:47px;margin:3px auto 2px}
#march .commands i{position:absolute;top:-3px;left:-4px;background:#1a110b;border:1px solid #a87c43;border-radius:3px;min-width:16px;font:700 12px/16px system-ui}
#march .commands small{font:600 12px/1.32 system-ui;letter-spacing:0;color:#daaf71}
#march .commands em{color:#ffdc54;font-style:normal}
#march .commands b{color:#efb486}
#march .zoom{display:flex;position:absolute;bottom:149px;left:15px;gap:7px}
#march .zoom button{width:34px;height:32px;font-size:23px}
#march #toast{position:absolute;bottom:151px;left:50%;transform:translateX(-50%);padding:8px 18px;background:#161116ee;border:1px solid var(--rim);border-radius:6px;box-shadow:0 2px 4px #0009;white-space:nowrap;font-size:17px}
#march #shade{display:grid;place-items:center;backdrop-filter:blur(4px);background:#0d0b14a6}
#march .book{width:610px;text-align:center;padding:32px}
#march .book h1{font-size:42px;margin:12px auto;color:var(--gold)}
#march .book p{font:500 18px/1.58 system-ui;white-space:pre-line;color:#ffeccd}
#march .book button{margin:8px;padding:10px 20px;font-size:18px}
#march .book a{display:block;color:#edc681;margin-top:22px;font-size:16px}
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

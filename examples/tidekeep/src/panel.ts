const paths = {
  ship: '<path fill="currentColor" stroke="none" d="M12 1v15H3L12 1Zm2 3 7 11h-7zM1 17h22l-4 5H5z"/>',
  flag: '<path d="M5 22V2m1 2c5-5 8 4 15-1v11c-6 4-10-4-15 0" fill="currentColor"/>',
  anchor: '<circle cx="12" cy="5" r="3"/><path d="M12 8v14M6 11h12M2 14c2 10 18 10 20 0M2 14l4 2m16-2-4 2"/>',
  pause: '<path stroke-width="4" d="M7 5v14m10-14v14"/>',
  help: '<circle cx="12" cy="12" r="10"/><path d="M9 9a3 3 0 116 0c0 3-3 2-3 5m0 3v.2"/>',
  volume: '<path d="M2 9h4l6-5v16l-6-5H2zm14-1c2 2 2 6 0 8m3-11c4 4 4 10 0 14"/>',
  mute: '<path d="M2 9h4l6-5v16l-6-5H2zm14 0 6 6m-6 0 6-6"/>',
  fort: '<path d="M3 21V10L1 8V3h5v4h4V3h4v4h4V3h5v5l-2 2v11h-6v-5a3 3 0 0 0-6 0v5z"/>',
  pearl:
    '<circle stroke="#fff4c2" stroke-width="1.5" cx="12" cy="12" r="9" fill="#75cecd"/><circle fill="#dcfff8" stroke="none" cx="10" cy="10" r="6"/><circle fill="white" stroke="none" cx="9" cy="8" r="3"/>',
  compass:
    '<circle cx="12" cy="12" r="9" stroke-width=".7"/><circle cx="12" cy="12" r="8" stroke-width=".3"/><path fill="currentColor" stroke="none" d="M5 5l7 5 7-5-5 7 5 7-7-5-7 5 5-7z"/><path d="M12 0l2 10 10 2-10 2-2 10-2-10-10-2 10-2z" stroke-width=".65" fill="#193049"/><path d="M12 .2V12L10 10zm0 23.6V12l2 2zM0 12h12l-2 2zm24 0H12l2-2z" fill="#fff1b7" stroke="none"/>',
  crown: '<path fill="currentColor" d="M2 6l5 5 5-8 5 8 5-5-3 11H5zM5 20h14"/>',
};
export function icon(name: keyof typeof paths) {
  return (
    '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.9">' +
    paths[name] +
    "</svg>"
  );
}
export const panel = `
<div id="water"></div>
<div class="top">
 <div class="brand">${icon("compass")}<div>Tidekeep<small>THE PEARL ISLES</small></div></div>
 <div class="score rim"><div class="blue">${icon("flag")}<b id="you">1</b></div><div class="goal"><strong id="goal">Hold 4 ports for 30s</strong><div id="gems"></div></div><div class="red"><b id="foe">1</b>${icon("flag")}</div></div>
 <nav><span id="time" hidden></span><button id="fleet" title="Inspect ships (V)" aria-label="Inspect ships">${icon("ship")}</button><button id="speed" title="Game speed (F)">1×</button><button id="sound" title="Sound (M)" aria-label="Toggle sound">${icon("volume")}</button><button id="help" title="How to play (H)" aria-label="How to play">${icon("help")}</button><button id="pause" title="Pause (Space)" aria-label="Pause">${icon("pause")}</button></nav>
</div>
<div id="hint" role="status"></div>
<div id="command" class="rim">
 <div class="location"><span class="badge">${icon("anchor")}</span><div><h2 id="port">Azure Bay</h2><small id="level"></small></div></div>
 <div class="dispatch"><small id="amount"></small><div class="row">${[25, 50, 75, 100].map((n) => '<button data-share="' + n + '">' + (n === 100 ? "All" : n + "%") + "</button>").join("")}</div></div>
 <div class="balance" title="Earn pearls by holding ports">${icon("pearl")}<div><b id="pearls">10</b><small>PEARLS</small></div></div>
 <div class="row actions">
 <button id="reserve" title="Bring in ten crew (R)">${icon("ship")}<span>+10 crew<small id="reserveCost">12 pearls</small></span></button>
 <button id="expand" title="Increase crew growth and capacity (U)">${icon("fort")}<span>Upgrade<small id="price"></small></span></button>
 </div>
</div>
<div id="shipyard" hidden role="dialog" aria-modal="true" aria-label="Fleet inspection">
<div class="vessel"><small>FLEET  ·  PEARL ISLES</small><h2 id="shipname">Azure Swift</h2></div>
<button id="back">Back to map</button>
<div class="rig rim row"><button id="portside" aria-label="Rotate left">↶</button><button id="switch">View Ember</button><button id="starboard" aria-label="Rotate right">↷</button></div>
<small class="spin">DRAG TO ROTATE</small>
</div>
<div id="veil" hidden><div class="popup rim" role="dialog" aria-modal="true" aria-labelledby="heading">
 <div class="emblem">${icon("compass")}</div><small id="kicker"></small><h1 id="heading"></h1><p id="details"></p>
 <div id="levels"><small>RIVAL STRENGTH · NEW MATCH</small><div class="row">${["Calm", "Normal", "Gale"].map((n) => '<button data-mode="' + n + '">' + n + "</button>").join("")}</div></div>
 <div class="row"><button id="restart">New match</button><button id="resume">Resume</button></div>
</div></div>`;
export const css = `
#tide{position:fixed;z-index:3;isolation:isolate;user-select:none;touch-action:none;color:#fff4d6;font:600 16px/1.26 system-ui,sans-serif;pointer-events:none;--gold:#ffda8b;--edge:#bf9b59;--ink:#071e32;--panel:linear-gradient(170deg,#183d53f7,#081e34fa 88%);--aqua:#92dde5;--shade:0 6px 16px #041e33a6}
#tide *{box-sizing:border-box}#tide [hidden]{display:none!important}#tide svg{width:1.28em;height:1.28em;flex-shrink:0;vertical-align:middle}
#tide .rim,#tide nav button{border:1.5px solid var(--edge);background:var(--panel);box-shadow:0 0 0 3px #081827bd,inset 0 0 0 3px #0e2b3e,inset 0 0 0 4px #b992543a,var(--shade)}
#tide button{cursor:pointer;pointer-events:auto;font:inherit;color:inherit;border:1px solid #6795a771;background:#2c5368;border-radius:8px;min-height:38px;transition:background .12s,border .12s,filter .12s;touch-action:none}
#tide button:hover{border-color:var(--gold);filter:brightness(1.2)}#tide button:active{filter:brightness(.92)}
#tide button:focus-visible{outline:3px solid white;outline-offset:3px}
#tide small{font-size:11px;letter-spacing:1.45px;font-weight:700;color:var(--aqua);display:block}
#tide .top{display:flex;align-items:center;justify-content:space-between;position:absolute;inset:0 0 auto;padding:18px 26px 36px;background:linear-gradient(#02192edb,transparent)}
#tide .brand{display:flex;align-items:center;gap:12px;font:700 33px/1 Georgia,serif;letter-spacing:-1px;text-shadow:0 2px 6px #041623}
#tide .brand svg{color:var(--gold);width:54px;height:54px;filter:drop-shadow(0 2px 5px #062944)}
#tide .brand small{font:700 10px/1.6 system-ui;letter-spacing:2.33px;color:#ffe1a6;margin-top:3px}
#tide .score{position:absolute;left:50%;transform:translateX(-50%);height:62px;padding:0 20px;display:flex;gap:20px;align-items:center;border-radius:12px}
#tide .score>div:not(.goal){display:flex;align-items:center;gap:9px;font-size:19px}
#tide .blue{color:#5fcfff}#tide .red{color:#ff8262}#tide .red svg{transform:scaleX(-1)}
#tide .score b{font:700 29px Georgia,serif;color:#fff4d6}
#tide .goal{text-align:center;border-inline:1px solid #62839480;width:225px;line-height:1.05;font-size:16px}
#tide #gems{display:flex;justify-content:center;gap:12px;margin:9px 0 3px}
#tide #gems i{width:9px;height:9px;background:#486270;border:1px solid #c8d0bcb0;transform:rotate(45deg);border-radius:1px}
#tide #gems .s1{background:#44baff;box-shadow:0 0 6px #338fff}#tide #gems .s2{background:#ff653e;box-shadow:0 0 6px #ef5124}
#tide nav,#tide .row{display:flex;gap:7px;align-items:center}#tide nav{gap:11px}
#tide nav button{width:43px;height:43px;font-weight:700;border-radius:50%;border:1px solid #c3ae78}
#tide #speed{font-size:17px}
#tide #water{position:absolute;inset:0;pointer-events:auto;overflow:hidden}
#tide .isle{position:absolute;transform:translate(-50%,-50%);border-radius:48%;background:none;border:none;padding:0}
#tide .seal{position:absolute;left:50%;bottom:0;transform:translateX(-50%);display:flex;align-items:center;justify-content:center;gap:6px;color:white;font-size:19px;min-width:65px;height:33px;padding:0 11px;background:linear-gradient(#435665,#223543);border:2px solid #f1e0bb;border-radius:17px;box-shadow:0 3px 6px #051f3987,0 0 0 2px #1f2c3da3;text-shadow:0 1px 3px #0006}
#tide .seal svg{width:19px;height:19px;color:#ffefc6}
#tide .s1 .seal{background:linear-gradient(#1779d9,#0e418f);border-color:#a3eeff}
#tide .s2 .seal{background:linear-gradient(#e34a32,#932027);border-color:#ffb496}
#tide .isle[aria-pressed=true] .seal{border-color:var(--gold);color:#fff3cb;box-shadow:0 0 0 2px #5333089c,0 0 15px #ffbd2c}
#tide .seal sup{font-size:12px;color:var(--gold)}
#tide .convoy{position:absolute;border-radius:8px;padding:2px 6px;transform:translate(-50%,-50%);font-size:14px;box-shadow:0 2px 6px #052d47aa;border:1px solid #ffecd2ba;pointer-events:none}
#tide .pop{position:absolute;transform:translate(-50%,-50%);animation:tide-float 1.65s both;color:#fffdeb;background:#0b2947db;border:1px solid #ffde8a;border-radius:20px;box-shadow:var(--shade);padding:6px 13px;pointer-events:none}
@keyframes tide-float{0%{opacity:0}15%,70%{opacity:1}100%{opacity:0;transform:translate(-50%,-160%)}}
#tide #hint{position:absolute;left:50%;top:12.4%;transform:translateX(-50%);background:#061f35e0;border-radius:18px;box-shadow:0 4px 12px #112c4240;padding:7px 17px;font-size:14px;text-align:center;white-space:nowrap;color:#fff3d6}
#tide #hint:empty{display:none}
#tide #command{position:absolute;display:flex;bottom:2.25%;left:50%;transform:translateX(-50%);align-items:center;gap:20px;padding:13px 20px;border-radius:17px;white-space:nowrap;pointer-events:auto}
#tide .location,#tide .balance,#tide .actions button,#tide .badge{display:flex;align-items:center;justify-content:center;gap:10px}
#tide .location{width:194px;justify-content:flex-start}
#tide .badge{height:45px;width:45px;border-radius:50%;border:1px solid #e6ba71;box-shadow:inset 0 0 0 3px #12283b;background:linear-gradient(#246ba7,#124771);color:var(--gold);font-size:21px}
#tide h2{font:500 24px/1.2 Georgia,serif;margin:0 0 4px;color:#fff4da}
#tide .location small,#tide .balance small{font-size:10px;letter-spacing:1px}
#tide .dispatch{border-inline:1px solid #7396a276;padding:0 20px}
#tide .dispatch small{margin-bottom:4px;font-size:10px;text-align:center}
#tide .dispatch button{font-size:13px;min-height:32px;width:51px;border-radius:6px}
#tide button[aria-pressed=true]:not(.isle),#tide #resume{color:#352511;background:linear-gradient(#ffdf95,#ecad47);border-color:#fff1b2;box-shadow:0 2px 3px #0005;font-weight:750}
#tide .balance{gap:6px}#tide .balance svg{font-size:25px}#tide .balance b{font-size:21px}
#tide .actions button{height:53px;min-width:121px;text-align:left;background:#1f485b;border-color:#6292a7;line-height:1.5;gap:8px;font-size:15px}
#tide .actions small{color:#ffda85;letter-spacing:.3px;font-size:12px}
#tide .actions button.disabled{background:#193343;color:#adbec7;border-color:#3a5968}
#tide .actions button.disabled small{color:#b0c1c9}
#tide.inspecting>:not(#shipyard){display:none}
#tide #shipyard{position:absolute;inset:0;pointer-events:auto;cursor:grab;background:linear-gradient(180deg,#00162bbd,transparent 23%,transparent 80%,#00162bc4)}
#tide #shipyard:active{cursor:grabbing}
#tide .vessel{position:absolute;left:40px;top:32px;text-shadow:0 2px 6px #032448}
#tide .vessel small{font-size:14px;color:#ffdd91;letter-spacing:3px}
#tide .vessel h2{font-size:44px;font-weight:bold}
#tide #back{position:absolute;right:36px;top:32px;border-color:var(--gold);background:var(--panel);padding:11px 22px;border-radius:28px}
#tide .rig{position:absolute;bottom:24px;left:50%;transform:translateX(-50%);padding:8px;gap:8px;border-radius:17px}
#tide .rig button{min-width:50px;height:44px;font-size:26px}
#tide #switch{font-size:16px;min-width:140px;color:#ffda8b}
#tide .spin{position:absolute;bottom:46px;left:40px;font-size:14px;letter-spacing:2px;color:white}
#tide.compact #back{font-size:23px}
#tide.compact .rig{transform:translateX(-50%) scale(1.3);transform-origin:center bottom}
#tide.portrait .rig{bottom:-144px;transform:translateX(-50%) scale(2.6)}
#tide.portrait #back{top:-142px;font-size:41px;padding:24px 44px}
#tide.portrait .vessel{top:-142px;transform:scale(1.55);transform-origin:top left}
#tide.portrait .spin{bottom:22px;left:50%;transform:translateX(-50%);font-size:32px}
#tide #veil{position:absolute;inset:0;display:grid;place-items:center;pointer-events:auto;background:#02152bac;backdrop-filter:blur(4px)}
#tide .popup{width:420px;max-width:93%;text-align:center;padding:27px 30px 32px;border-radius:20px}
#tide .emblem{font-size:44px;color:var(--gold);margin-bottom:10px}
#tide h1{font:500 38px Georgia,serif;margin:7px 0 14px}
#tide p{font-size:15px;line-height:1.58;color:#e3e7e1;font-weight:500;white-space:pre-line}
#tide .popup button{flex:1;padding:12px 0}#tide #levels{margin:23px 0}#tide #levels small{margin-bottom:10px}

#tide #time{font-variant-numeric:tabular-nums;padding-right:4px;text-shadow:0 2px 4px #0e233c}
#tide .seal sup:empty{display:none}
#tide.compact .top{padding:10px 24px;min-height:84px}
#tide.compact nav button{width:63px;height:63px;font-size:23px}
#tide.compact #speed{font-size:23px}
#tide.compact #command{bottom:1%;width:1120px;padding:8px 18px;gap:14px;justify-content:space-between}
#tide.compact .dispatch button{font-size:19px;width:62px;min-height:44px}
#tide.compact .location small,#tide.compact .dispatch small,#tide.compact .balance small{font-size:14px}
#tide.compact .actions button{height:61px;min-width:146px;font-size:18px}
#tide.compact .actions small{font-size:15px}
#tide.compact #hint{font-size:19px;top:11.5%}
#tide.compact .seal{font-size:24px;height:40px}
#tide.compact .popup{width:580px;font-size:21px}
#tide.compact p{font-size:21px}
#tide.compact .popup small{font-size:16px}
#tide.compact .emblem{display:none}
#tide.portrait .top{top:max(-540px,calc(-1 * var(--room) + 32px));height:150px;padding:0 62px;background:none}
#tide.portrait .brand{font-size:70px}
#tide.portrait .brand svg{width:110px;height:110px}
#tide.portrait .brand small{font-size:23px}
#tide.portrait nav{gap:23px}
#tide.portrait nav button,#tide.portrait #speed{font-size:43px;width:112px;height:112px}
#tide.portrait #time{display:none}
#tide.portrait .score{top:180px;transform:translateX(-50%) scale(2.35);transform-origin:top center}
#tide.portrait #hint{top:-86px;font-size:33px;padding:14px 30px}
#tide.portrait .seal{font-size:40px;height:63px;min-width:120px;border-radius:33px}
#tide.portrait .seal svg{width:34px;height:34px}
#tide.portrait .pop,#tide.portrait .convoy{font-size:30px}
#tide.portrait #command{top:755px;bottom:auto;display:grid;grid-template-columns:1fr auto;width:1190px;padding:35px 48px;gap:32px;border-radius:38px}
#tide.portrait .location{width:auto;gap:24px}
#tide.portrait .location h2{font-size:58px}
#tide.portrait .location small,#tide.portrait .dispatch small,#tide.portrait .balance small{font-size:29px}
#tide.portrait .badge{width:106px;height:106px;font-size:48px}
#tide.portrait .dispatch{grid-column:span 2;grid-row:2;border:none;padding:0}
#tide.portrait .row{gap:18px}
#tide.portrait .dispatch button{height:110px;flex:1;font-size:40px}
#tide.portrait .dispatch small{margin-bottom:18px}
#tide.portrait .actions{grid-column:span 2}
#tide.portrait .actions button{height:135px;font-size:43px;flex:1;gap:28px}
#tide.portrait .actions small{font-size:31px}
#tide.portrait .balance b,#tide.portrait .balance svg{font-size:58px}
#tide.portrait #veil{inset:calc(-1 * var(--room)) 0}
#tide.portrait .popup{transform:scale(1.86)}
@media(orientation:portrait) and (min-aspect-ratio:3/4){
 #tide.portrait .top{top:-292px;transform:scale(.88)}
 #tide.portrait .score{top:150px;transform:translateX(-50%) scale(1.84)}
 #tide.portrait #hint{top:0}
 #tide.portrait #command{transform:translateX(-50%) scale(.78);transform-origin:center top;top:690px}
}
`;

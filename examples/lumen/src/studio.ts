import {
  Scene3D,
  Geometry3D,
  Material3D,
  Mesh3D,
  PointLight3D,
  SpriteEmitter3D,
  Vec3,
  ShapeBuilder3D,
  desktopQuality,
  cinematicPreset3D,
  decalTexture,
} from "@blackiron-studio/engine/three";
import { Courier, expressions, motions, type Motion, type Expression } from "./courier.ts";

/** The same rig as the playable courier, framed for animation inspection. */
export class CourierStudio extends Scene3D {
  readonly actor = new Courier(true);
  motion: Motion = "idle";
  expression: Expression = "bright";
  speed = 1;
  wind = 1;
  turn = -0.23;
  close = false;
  pausedMotion = false;
  private motes!: SpriteEmitter3D;
  private dust!: SpriteEmitter3D;
  private time = 0;
  private counter = 0;
  private label?: HTMLElement;
  constructor(private play: () => void) {
    super(1280, 720);
    this.name = "courier-studio";
    const q = new URLSearchParams(location.search);
    this.motion = motions.find((v) => v === q.get("motion")) ?? "idle";
    this.expression = expressions.find((v) => v === q.get("face")) ?? "bright";
    this.close = q.get("camera") === "face";
    this.turn = Number.isFinite(Number(q.get("turn"))) && q.has("turn") ? Number(q.get("turn")) : -0.23;
  }
  override ready() {
    const w = this.world3D,
      env = this.environment;
    this.background = 0x071624;
    env.quality = desktopQuality();
    env.ambient = 0xb6d6f1;
    env.groundColor = 0x88666f;
    env.ambientIntensity = 0.84;
    env.sunIntensity = 2.78;
    env.sunColor = 0xffecd4;
    env.sunDirection.set(-0.55, 0.72, 0.68);
    env.fogDensity = 0.003;
    env.shadowExtent = 2.45;
    env.shadowMapSize = 1024;
    env.shadowTarget.set(0, 1.1, 0);
    env.shadowBias = 0.0008;
    env.lightShafts = 0;
    env.contactOcclusion = 0.67;
    env.temporalWeight = 0.28;
    env.cinematic = { ...cinematicPreset3D("portrait"), taa: 0.28, bloom: 0.26,
      depthOfField: { focus: "cameraTarget", focusRange: 0.46, strength: 0.36, maxBlur: 7 } };
    this.post.bloom = 0.26;
    this.post.bloomThreshold = 0.77;
    this.post.vignette = 0.24;
    this.post.contrast = 1.04;
    this.post.saturation = 1.06;
    this.camera3D.near = 0.08;
    this.camera3D.far = 45;
    const glow = this.resources.own(
      decalTexture(256, (x, y) => {
        const v = Math.max(0, 1 - Math.hypot(x * 1.65, y * 1.65)) ** 1.7;
        const col = (6 + Math.round(19 * v)) * 65536 + (17 + Math.round(95 * v)) * 256 + 29 + Math.round(101 * v);
        return [col, 1];
      }),
    );
    const sky = w
      .add(new Mesh3D(Geometry3D.box(23, 16, 0.1), new Material3D({ map: glow, unlit: true, toneMapped: false })))
      .setPosition(0, 1, -6);
    sky.castShadow = false;
    const stone = new Material3D({ color: 0x15404d, roughness: 0.48, metallic: 0.26 }),
      gold = new Material3D({ color: 0xe6a24b, metallic: 0.75, roughness: 0.28 }),
      light = new Material3D({ color: 0x70ffe7, unlit: true, emissive: 0x26edd9, emissiveIntensity: 1.04 });
    const ring = (r: number, h: number, m: Material3D, t = 0.01) => {
      const mesh = w.add(new Mesh3D(Geometry3D.torus(r, t, 128, 8), m)).setPosition(0, h, 0);
      mesh.castShadow = false;
      return mesh;
    };
    w.add(new Mesh3D(Geometry3D.cylinder(1.43, 0.245, 128), stone)).y = -0.123;
    ring(1.423, -0.052, gold, 0.024);
    ring(1.413, -0.144, light, 0.019);
    ring(1.21, 0.002, gold);
    ring(0.97, 0.002, gold, 0.006);
    const dial = new ShapeBuilder3D();
    for (let i = 0; i < 80; i++) {
      const a = (2 * Math.PI * i) / 80;
      dial.box(i % 5 ? 0.011 : 0.031, 0.008, i % 5 ? 0.064 : 0.142, {
        at: [Math.sin(a) * 1.103, 0.003, Math.cos(a) * 1.103],
        rot: [0, a, 0],
      });
    }
    const rim = w.add(new Mesh3D(dial.buildOne()!, gold));
    rim.castShadow = false;
    const halo = new Material3D({ color: 0x559694, unlit: true, opacity: 0.43 });
    for (const radius of [1.71, 1.86]) {
      const arc = ring(radius, 1.37, halo, 0.005);
      arc.z = -1.98;
      arc.rotation.x = Math.PI / 2;
    }
    const ticks = new ShapeBuilder3D();
    for (let j = 0; j < 64; j++) {
      const a = (j * Math.PI) / 32;
      ticks.box(j % 4 ? 0.012 : 0.036, j % 4 ? 0.046 : 0.097, 0.01, {
        at: [1.79 * Math.sin(a), 1.37 + 1.79 * Math.cos(a), -1.98],
        rot: [0, 0, -a],
      });
    }
    w.add(new Mesh3D(ticks.buildOne()!, halo)).castShadow = false;
    w.add(new PointLight3D(0x5adbff, 15, 7)).setPosition(2.4, 2.4, -1.7);
    w.add(new PointLight3D(0xff9140, 10, 6)).setPosition(-1.6, 2.8, -1.7);
    w.add(new PointLight3D(0xffc7a6, 1.65, 5)).setPosition(0.83, 1.95, 2.1);
    this.motes = this.resources.own(w.add(new SpriteEmitter3D(this.camera3D, 90, 0xffcb70, 423)));
    this.motes.paused = true;
    this.motes.acceleration.set(0.008, 0.015, 0);
    this.motes.drag = 0.06;
    this.dust = this.resources.own(w.add(new SpriteEmitter3D(this.camera3D, 80, 0x68fff4, 748)));
    this.dust.paused = true;
    this.dust.acceleration.y = -1.7;
    this.dust.stretch = 0.19;
    w.add(this.resources.own(this.actor));
    this.actor.machine.onEvent = () => this.pulse(7);
    this.actor.machine.enter(this.motion, 0);
    this.actor.pose(0, this.motion, this.expression);
    this.frameActor();
    this.mountControls();
  }
  private pulse(n: number) {
    this.dust.emit(new Vec3(0, 0.086, 0), new Vec3(0, 0.85, 0), n, 1, 0.69, 0.124);
  }
  private frameActor() {
    const c = this.camera3D;
    c.fov = this.close ? 18 : 34;
    c.position.set(0, this.close ? 1.84 : 1.67, this.close ? 4.7 : 5.09);
    c.target.set(0, (this.close ? 1.749 : 1.222) + this.actor.y * 0.81, 0);
    this.actor.rotation.y = this.turn;
  }
  override update(dt: number) {
    if (dt <= 0 || this.pausedMotion) {
      this.frameActor();
      return;
    }
    this.tick(dt * this.speed);
  }
  private tick(dt: number) {
    this.time += dt;
    this.actor.pose(dt, this.motion, this.expression, this.wind);
    const phase = this.actor.machine.current === "jump" ? this.actor.machine.elapsed % 0.72 : 0;
    const arc = phase / 0.72;
    this.actor.y = arc > 0 ? 1.36 * arc * (1 - arc) : Math.max(0, this.actor.y - dt * 3.1);
    this.frameActor();
    this.counter += dt;
    while (this.counter > 0.078) {
      this.counter -= 0.078;
      const t = this.time;
      this.motes.emit(
        new Vec3(3.2 * Math.sin(t * 21.43), 0.2 + 1.15 * (1 + Math.cos(t * 39.13)), -1.64 + 0.88 * Math.cos(t * 8)),
        new Vec3(0.06 * this.wind, 0.32, 0),
        1,
        0.098,
        4,
        0.083,
      );
    }
    this.motes.update(dt);
    this.dust.update(dt);
    if (this.label) this.label.textContent = this.actor.machine.blending ? "Blending" : this.actor.machine.current;
  }
  override onAction(name: string, pressed: boolean) {
    if (name === "pause" && pressed) this.play();
  }
  private mountControls() {
    const sheet = document.createElement("style");
    sheet.textContent = `
    body{background:#06111d!important}
    #rig{position:fixed;inset:0;pointer-events:none;color:#f7ecdb;font:15px/1.35 "Instrument Sans",system-ui,sans-serif;user-select:none;z-index:4}
    #rig *{box-sizing:border-box}#rig .side{position:absolute;left:4%;top:50%;transform:translateY(-50%);width:clamp(170px,19vw,286px);pointer-events:auto}
    #rig .right{left:auto;right:4%;width:clamp(164px,16vw,236px)}
    #rig .bar{position:absolute;left:4%;right:4%;top:4%;display:flex;justify-content:space-between;align-items:center}
    #rig .brand{font-weight:700;letter-spacing:.13em}#rig .gold{color:#ffbc63}
    #rig h1{font:normal clamp(40px,5.9vw,95px)/1 Georgia,serif;letter-spacing:-.046em;margin:8px 0}
    #rig p{color:#a7bec3;margin:10px 0 24px;font-size:clamp(13px,1.15vw,18px)}
    #rig small{font:600 clamp(10px,.87vw,14px)/1.4 ui-monospace,Menlo,monospace;text-transform:uppercase;letter-spacing:.12em;color:#93cec6}
    #rig .buttons{display:grid;grid-template-columns:repeat(2,1fr);gap:7px;margin:9px 0 19px}
    #rig button{background:#10232fc9;cursor:pointer;border:1px solid #33515b;border-radius:8px;font:inherit;color:#e4ece8;padding:10px 9px;min-height:40px;pointer-events:auto}
    #rig button:hover{border-color:#ffcf79}#rig button[aria-pressed=true]{background:#fad28b;color:#15242e;border-color:#ffe8b7;font-weight:650}
    #rig .bar button{padding:9px 18px;font-weight:600}
    #rig input{display:block;width:100%;margin:12px 0 22px;accent-color:#ffc373;cursor:pointer}
    #rig .bottom{position:absolute;bottom:3%;left:0;right:0;text-align:center}
    #rig [data-k=state]{color:#ffcf77}
    #rig #camera{width:100%}#rig .right .buttons{grid-template-columns:1fr}
    @media(max-width:950px){#rig{font-size:13px}#rig .side{left:2%;width:21%}#rig .right{left:auto;right:2%;width:18%}#rig p{display:none}#rig .buttons{gap:4px}#rig button{padding:6px;min-height:34px}}
    @media(max-height:570px) and (orientation:landscape){#rig .bar{top:1%}#rig .brand,#rig h1,#rig .side>small:first-child,#rig .bottom{display:none}#rig button{padding:3px;min-height:26px}#rig .bar{justify-content:flex-end}#rig .side{top:54%}#rig .right .buttons{grid-template-columns:1fr 1fr}#rig .buttons,#rig input{margin:5px 0 9px}}
    @media(orientation:portrait){#rig .side{top:auto;bottom:2%;left:4%;transform:none;width:46%}#rig .right{left:auto;right:4%;width:41%}#rig .side>small:first-child,#rig h1,#rig .bottom{display:none}#rig .right .buttons{grid-template-columns:1fr 1fr}#rig .buttons,#rig input{margin:5px 0 7px}#rig button{min-height:32px}#rig .brand{font-size:11px}.blackiron-stage{transform:translateY(-9vh)}}
  `;
    const panel = document.createElement("div");
    panel.id = "rig";
    panel.innerHTML = `<div class="bar"><span class="brand"><span class="gold">◆</span> BLACKIRON　<small>0.28</small></span><button id="game">Play Lumen　↗</button></div>
    <div class="side"><small>Character studio</small><h1>Pip<span class="gold">.</span></h1><p>Sky courier of the lantern shore</p><small>Motion</small><div class="buttons" id="motions"></div><small>Playback</small><div class="buttons"><button id="pause">Pause</button><button id="step">Step</button></div><label><small>Speed　<span id="rate">1.0×</span></small><input type="range" min="0.1" max="2" step="0.1" value="1" id="speed"></label></div>
    <div class="side right"><small>Expression</small><div class="buttons" id="faces"></div><label><small>Wind</small><input type="range" min="-3" max="3" value="1" step=".1" id="wind"></label><button id="camera">Face close-up</button></div>
    <div class="bottom"><small><span data-k="state">Idle</span>　 /　 Drag to rotate</small></div>`;
    this.label = panel.querySelector('[data-k="state"]')!;
    const button = (id: string) => panel.querySelector<HTMLButtonElement>("#" + id)!;
    const group = <T extends string>(id: string, options: readonly T[], current: T, choose: (key: T) => void) => {
      const owner = panel.querySelector("#" + id)!;
      for (const key of options) {
        const b = document.createElement("button");
        b.textContent = key[0].toUpperCase() + key.slice(1);
        b.setAttribute("aria-pressed", String(key === current));
        b.onclick = () => {
          for (const child of owner.children) child.setAttribute("aria-pressed", String(child === b));
          choose(key);
        };
        owner.appendChild(b);
      }
    };
    group("motions", motions, this.motion, (id) => {
      if (id === this.motion) this.actor.machine.enter(id);
      this.motion = id;
      if (!this.pausedMotion) this.pulse(16);
    });
    group("faces", expressions, this.expression, (id) => {
      this.expression = id;
    });
    const pause = (value: boolean) => {
      this.pausedMotion = value;
      button("pause").textContent = value ? "Resume" : "Pause";
    };
    button("pause").onclick = () => pause(!this.pausedMotion);
    button("step").onclick = () => {
      pause(true);
      this.tick(1 / 60);
    };
    const zoom = () => {
      button("camera").textContent = this.close ? "Full body" : "Face close-up";
    };
    zoom();
    button("camera").onclick = () => {
      this.close = !this.close;
      zoom();
    };
    button("game").onclick = this.play;
    const slider = (id: string, apply: (n: number) => void) => {
      const range = panel.querySelector<HTMLInputElement>("#" + id)!;
      range.oninput = () => apply(range.valueAsNumber);
    };
    slider("speed", (n) => {
      this.speed = n;
      panel.querySelector("#rate")!.textContent = n.toFixed(1) + "×";
    });
    slider("wind", (n) => (this.wind = n));
    const canvas = this.app.canvas!;
    let drag: number | undefined;
    const down = (e: PointerEvent) => {
      canvas.setPointerCapture(e.pointerId);
      drag = e.clientX;
    };
    const move = (e: PointerEvent) => {
      if (drag !== undefined) {
        this.turn += (e.clientX - drag) * 0.012;
        drag = e.clientX;
      }
    };
    const end = () => {
      drag = undefined;
    };
    canvas.addEventListener("pointerdown", down);
    canvas.addEventListener("pointermove", move);
    canvas.addEventListener("lostpointercapture", end);
    document.head.append(sheet);
    document.body.append(panel);
    this.resources.defer(() => {
      canvas.removeEventListener("pointerdown", down);
      canvas.removeEventListener("pointermove", move);
      canvas.removeEventListener("lostpointercapture", end);
      sheet.remove();
      panel.remove();
    });
  }
}

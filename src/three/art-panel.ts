import { applyRenderingProfile3D, renderingProfile3D, type ProfileName3D, type RenderingProfile3D } from "./art.ts";
import type { Environment3D } from "./scene.ts";

/** Optional browser tools. No document access at import time, including on native hosts. */
export function mountArtPanel3D(
  root: HTMLElement,
  env: Environment3D,
  onChange?: (profile: RenderingProfile3D) => void,
) {
  const doc = root.ownerDocument;
  const initial: RenderingProfile3D = {};
  for (const k of Object.keys(renderingProfile3D("neutral")) as (keyof RenderingProfile3D)[])
    Object.assign(initial, { [k]: env[k] });
  let profile = initial,
    original = false;
  const panel = doc.createElement("div");
  root.append(panel);
  function update() {
    applyRenderingProfile3D(env, original ? initial : profile);
    onChange?.(profile);
  }
  function populate() {
    panel.replaceChildren();
    function row(title: string) {
      const label = doc.createElement("label");
      label.append(title);
      panel.append(label);
      return label;
    }
    function select(title: string, values: readonly string[], current: string, set: (v: string) => void) {
      const input = doc.createElement("select");
      for (const v of values) {
        const o = doc.createElement("option");
        o.value = v;
        o.textContent = v;
        input.append(o);
      }
      input.value = current;
      input.onchange = () => {
        set(input.value);
        update();
      };
      row(title).append(input);
    }
    function range(
      title: string,
      value: number,
      min: number,
      max: number,
      step: number,
      set: (n: number) => void,
      skipOne = false,
    ) {
      const label = row(title),
        output = doc.createElement("output"),
        input = doc.createElement("input");
      input.type = "range";
      input.min = String(min);
      input.max = String(max);
      input.step = String(step);
      input.value = String(value);
      output.value = String(value);
      input.oninput = () => {
        if (skipOne && input.valueAsNumber === 1) input.value = output.value === "0" ? "2" : "0";
        output.value = input.value;
        set(input.valueAsNumber);
        update();
      };
      label.append(output, input);
    }
    const { lighting: l, colorGrading: g, outlines: o, contactShadows: c } = profile;
    range(
      "Diffuse bands",
      l?.diffuseBands ?? 0,
      0,
      32,
      1,
      (n) => (profile = { ...profile, lighting: { ...profile.lighting, diffuseBands: n } }),
      true,
    );
    range(
      "Softness",
      l?.bandSoftness ?? 0.25,
      0,
      1,
      0.01,
      (n) => (profile = { ...profile, lighting: { ...profile.lighting, bandSoftness: n } }),
    );
    range(
      "Rim light",
      l?.rimStrength ?? 0,
      0,
      1,
      0.01,
      (n) => (profile = { ...profile, lighting: { ...profile.lighting, rimStrength: n } }),
    );
    range(
      "Contours",
      o?.strength ?? (o ? 0.7 : 0),
      0,
      1,
      0.01,
      (n) => (profile = { ...profile, outlines: n ? { ...profile.outlines, strength: n } : undefined }),
    );
    range(
      "Contact shadows",
      c?.strength ?? (c ? 0.75 : 0),
      0,
      1,
      0.01,
      (n) => (profile = { ...profile, contactShadows: { ...profile.contactShadows, strength: n } }),
    );
    range(
      "Ambient occlusion",
      c?.occlusion ?? 0,
      0,
      2,
      0.01,
      (n) => (profile = { ...profile, contactShadows: { strength: 0, ...profile.contactShadows, occlusion: n } }),
    );
    range(
      "Contrast",
      g?.contrast ?? 1,
      0,
      2,
      0.01,
      (n) => (profile = { ...profile, colorGrading: { ...profile.colorGrading, contrast: n } }),
    );
    range(
      "Saturation",
      g?.saturation ?? 1,
      0,
      2,
      0.01,
      (n) => (profile = { ...profile, colorGrading: { ...profile.colorGrading, saturation: n } }),
    );
    select(
      "Precision",
      ["full", "rgb555", "rgb565"],
      typeof g?.colorDepth === "string" ? g.colorDepth : "full",
      (v) =>
        (profile = {
          ...profile,
          colorGrading: { ...profile.colorGrading, colorDepth: v === "full" ? undefined : (v as "rgb555" | "rgb565") },
        }),
    );
    select(
      "Dithering",
      ["off", "bayer4", "bayer8", "blueNoise"],
      g?.dithering?.pattern ?? "off",
      (v) =>
        (profile = {
          ...profile,
          colorGrading: {
            ...profile.colorGrading,
            dithering:
              v === "off"
                ? undefined
                : { ...profile.colorGrading?.dithering, pattern: v as "bayer4" | "bayer8" | "blueNoise" },
          },
        }),
    );
    range(
      "Grain",
      g?.grain ?? 0,
      0,
      0.2,
      0.001,
      (n) => (profile = { ...profile, colorGrading: { ...profile.colorGrading, grain: n } }),
    );
    range(
      "Scanlines",
      g?.scanlines ?? 0,
      0,
      1,
      0.01,
      (n) => (profile = { ...profile, colorGrading: { ...profile.colorGrading, scanlines: n } }),
    );
    range(
      "Render scale",
      profile.resolutionScale ?? 1,
      0.5,
      1,
      0.05,
      (n) => (profile = { ...profile, resolutionScale: n }),
    );
  }
  populate();
  return {
    get profile() {
      return profile;
    },
    load(settings: RenderingProfile3D | ProfileName3D) {
      profile = typeof settings === "string" ? renderingProfile3D(settings) : settings;
      populate();
      update();
    },
    compare(value: boolean) {
      original = value;
      update();
    },
    dispose() {
      panel.remove();
      applyRenderingProfile3D(env, initial);
    },
  };
}

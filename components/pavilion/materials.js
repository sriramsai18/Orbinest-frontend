import * as THREE from "three";

/**
 * Light shared by every material in the room.
 *
 * Diffuse bounce comes from values ray-traced into the model:
 * skylight, lamps, and sunlight bounced at three times of day. Each is scaled
 * live, so the room brightens and warms with the clock. Reflections come from
 * a ray-traced picture of the room itself, corrected for where you stand.
 */
export function createLightUniforms() {
  return {
    uSky: { value: new THREE.Color() },
    uLamps: { value: new THREE.Color() },
    uBounce1: { value: new THREE.Color() },
    uBounce2: { value: new THREE.Color() },
    uBounce3: { value: new THREE.Color() },
    uReflection: { value: new THREE.Color(1, 1, 1) },
    uFurnished: { value: 0 },
    uFloorA: { value: null },
    uFloorB: { value: null },
  };
}

const VERTEX_PARS = /* glsl */ `
#ifdef BAKED_VERTEX
  attribute vec4 _gi0; attribute vec4 _gi1; centroid varying vec4 vGi0; centroid varying vec4 vGi1;
#endif
varying vec3 vRoom;
#include <common>`;

const FRAGMENT_PARS = /* glsl */ `
uniform vec3 uSky, uLamps, uBounce1, uBounce2, uBounce3, uReflection; uniform float uFurnished, uReveal; uniform vec2 uSpan;
uniform sampler2D uFloorA, uFloorB;
#ifdef BAKED_VERTEX
  centroid varying vec4 vGi0; centroid varying vec4 vGi1;
#endif
varying vec3 vRoom;
float hash(float n) { return fract(sin(n * 78.233) * 43758.5453); }
#include <common>`;

const BAKED_LIGHT = /* glsl */ `
#include <lights_fragment_maps>
{
  vec3 g = vec3(0.0); float open = 1.0;
  #if defined(BAKED_VERTEX)
    vec4 a = clamp(vGi0, 0.0, 1.0); vec4 b = clamp(vGi1, 0.0, 1.0); a *= a; b *= b;
    a.r = mix(max(a.r, 0.14), a.r, uFurnished); // before the furniture hides them, walls are still in open light
    g = uSky * a.r + uLamps * a.g + uBounce1 * a.b + uBounce2 * a.a + uBounce3 * b.r; open = vGi0.r;
  #elif defined(BAKED_FLOOR)
    vec2 f = vec2(vRoom.x / 7.4 + 0.5, vRoom.z / 5.2 + 0.5);
    vec3 a = texture2D(uFloorA, f).rgb; vec3 b = texture2D(uFloorB, f).rgb;
    float sky = mix(a.g, a.r, uFurnished); open = sky; b *= b;
    g = uSky * sky * sky + uLamps * a.b * a.b + uBounce1 * b.r + uBounce2 * b.g + uBounce3 * b.b;
  #else
    g = uSky * 0.45 + uLamps * 0.1;
  #endif
  iblIrradiance = g * PI; irradiance = vec3(0.0);
  #ifdef BAKED_FLOOR
    radiance *= 1.35; // matt oil still picks up the window
  #endif
  radiance = min(radiance, vec3(3.0)) * uReflection * mix(0.25, 1.0, smoothstep(0.03, 0.5, open));
}`;

// Reflections as seen from this point of the room, not from where the picture was taken.
const ROOM_REFLECTION = /* glsl */ `
vec3 boxed(vec3 d) {
  vec3 p = clamp(vRoom, vec3(-3.69, 0.01, -2.59), vec3(3.69, 3.19, 2.59));
  vec3 t = (mix(vec3(-3.7, 0.0, -2.6), vec3(3.7, 3.2, 2.6), step(vec3(0.0), d)) - p) / (d + vec3(1e-5));
  vec3 q = p + d * min(t.x, min(t.y, t.z)) - vec3(0.1, 1.25, -0.1);
  return normalize(vec3(-q.z, q.y, q.x));
}
#include <envmap_physical_pars_fragment>`;

/** Adds the baked light, room reflections and the dissolve-in to a standard or physical material. */
export function bakeInto(material, light, { mode = "vertex", reveal = { value: 1 }, span = { value: new THREE.Vector2(0, 3.2) } } = {}) {
  material.defines = { ...material.defines, [mode === "floor" ? "BAKED_FLOOR" : mode === "vertex" ? "BAKED_VERTEX" : "BAKED_NONE"]: "" };
  material.onBeforeCompile = (shader) => {
    // Sample shadows and normals inside the triangle only; otherwise smoothed edges sparkle.
    const steady = (chunk) => THREE.ShaderChunk[chunk].replace(/varying (vec4 vDirectionalShadowCoord|vec3 vNormal)/g, "centroid varying $1");
    ["vertex", "fragment"].forEach((stage) => ["shadowmap_pars", "normal_pars"].forEach((name) => {
      shader[`${stage}Shader`] = shader[`${stage}Shader`].replace(`#include <${name}_${stage}>`, steady(`${name}_${stage}`));
    }));
    Object.assign(shader.uniforms, light, { uReveal: reveal, uSpan: span });
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", VERTEX_PARS)
      .replace("#include <project_vertex>", `#include <project_vertex>
        vRoom = (modelMatrix * vec4(transformed, 1.0)).xyz;
        #ifdef BAKED_VERTEX
          vGi0 = _gi0; vGi1 = _gi1;
        #endif`);
    const reflections = THREE.ShaderChunk.envmap_physical_pars_fragment.replace("envMapRotation * reflectVec", "boxed(reflectVec)");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", FRAGMENT_PARS)
      .replace("#include <envmap_physical_pars_fragment>", ROOM_REFLECTION.replace("#include <envmap_physical_pars_fragment>", reflections))
      .replace("#include <clipping_planes_fragment>", `#include <clipping_planes_fragment>
        float scan = 1.0;
        if (uReveal < 0.999) {
          #ifdef BAKED_FLOOR
            // Oak boards are laid one after the other, from the west wall.
            float board = floor((vRoom.z + 2.6) / 0.26);
            scan = uReveal * 1.55 - hash(board + 3.0) * 0.5 - (vRoom.x + 3.7) / 7.4;
            if (scan < 0.0) discard;
          #else
            // Everything else is built up from the floor.
            scan = mix(uSpan.x - 0.02, uSpan.y + 0.03, uReveal) - vRoom.y;
            if (scan < 0.0) discard;
          #endif
        }`)
      .replace("#include <opaque_fragment>", `#include <opaque_fragment>
        if (uReveal < 0.999) gl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(2.6, 0.72, 0.09), (1.0 - smoothstep(0.004, 0.011, scan)) * 0.85);`)
      .replace("#include <lights_fragment_maps>", BAKED_LIGHT);
  };
  material.customProgramCacheKey = () => `pavilion-${mode}`;
  return material;
}

/** Real-world size of each texture tile is already in the model's UVs. */
const RECIPES = {
  oak: { tex: "oak", rough: true, normal: 0.8, envMapIntensity: 1 },
  wall: { tex: "plaster", rough: true, normal: 0.55, color: "#EAE6DF" },
  accent: { tex: "plaster", rough: true, normal: 0.5, color: "#4a4848" },
  ceil: { tex: "plaster", rough: true, normal: 0.35, color: "#F1EEE8" },
  walnut: { tex: "walnut", rough: true, normal: 0.9 },
  trav: { tex: "travertine", rough: true, normal: 1 },
  linen: { tex: "linen", color: "#dcd2c2", roughness: 0.92, normal: 1, sheen: 0.6 },
  boucle: { tex: "boucle", color: "#e6ddcf", roughness: 0.96, normal: 1, sheen: 0.6 },
  rust: { tex: "linen", color: "#a9562b", roughness: 0.92, normal: 1, sheen: 0.6 },
  moss: { tex: "linen", color: "#6c6a58", roughness: 0.92, normal: 1, sheen: 0.4 },
  sheer: { tex: "linen", color: "#f3eee6", roughness: 0.95, normal: 0.5, side: THREE.DoubleSide },
  rug: { tex: "rug", color: "#d9d0c1", roughness: 0.98, normal: 0.6, sheen: 0.3 },
  steel: { color: "#1b1c1e", roughness: 0.28, metalness: 0.85 },
  brass: { color: "#a98752", roughness: 0.36, metalness: 1 },
  bronze: { color: "#1e1b18", roughness: 0.5, metalness: 0.9 },
  ceramic: { color: "#cfc6b8", roughness: 0.62 },
  dark: { color: "#141416", roughness: 0.7 },
  white: { color: "#e9e6e0", roughness: 0.55 },
  paper: { color: "#ece6da", roughness: 0.9 },
  cover1: { color: "#d8d1c4", roughness: 0.55 },
  cover2: { color: "#26282a", roughness: 0.5 },
  cover3: { color: "#b0592e", roughness: 0.55 },
  art: { tex: "art", flat: true, roughness: 0.85 },
  art2: { tex: "art2", flat: true, roughness: 0.85 },
  paver: { tex: "stone", color: "#a8a299", roughness: 0.82, normal: 1 },
  planter: { tex: "stone", color: "#57534d", roughness: 0.85, normal: 1 },
  soil: { color: "#2a2119", roughness: 1 },
  stem: { color: "#6a4f36", roughness: 0.9 },
  leaf2: { color: "#6d7a55", roughness: 0.6, side: THREE.DoubleSide, baked: false },
  grass: { color: "#8a8659", roughness: 0.7, side: THREE.DoubleSide, baked: false },
};
export const TEXTURES = [
  "oak_color", "oak_normal", "oak_rough", "plaster_color", "plaster_normal", "plaster_rough", "walnut_color", "walnut_normal", "walnut_rough",
  "travertine_color", "travertine_normal", "travertine_rough", "linen_color", "linen_normal", "boucle_color", "boucle_normal", "rug_color", "rug_normal",
  "stone_color", "stone_normal", "art_color", "art2_color",
];

export function createMaterial(name, maps, light, reveal, span, group) {
  const r = RECIPES[name];
  if (!r) return null;
  const Type = r.sheen ? THREE.MeshPhysicalMaterial : THREE.MeshStandardMaterial;
  const m = new Type({ color: r.color || "#ffffff", roughness: r.roughness ?? 1, metalness: r.metalness ?? 0, side: r.side ?? THREE.FrontSide, envMapIntensity: 1 });
  m.name = name;
  if (r.sheen) { m.sheen = r.sheen; m.sheenRoughness = 0.8; m.sheenColor = new THREE.Color(r.color).lerp(new THREE.Color("#ffffff"), 0.4).multiplyScalar(0.35); }
  if (r.tex) {
    m.map = maps[`${r.tex}_color`];
    if (!r.flat) { m.normalMap = maps[`${r.tex}_normal`]; m.normalScale.set(r.normal, -r.normal); }
    if (r.rough) m.roughnessMap = maps[`${r.tex}_rough`];
  }
  if (["wall", "accent", "ceil"].includes(name)) m.shadowSide = THREE.DoubleSide; // no light through the corners
  if (name === "sheer") { m.transparent = false; m.shadowSide = THREE.DoubleSide; }
  return bakeInto(m, light, { reveal, span, mode: r.baked === false || group === "window" ? "none" : name === "oak" ? "floor" : "vertex" });
}

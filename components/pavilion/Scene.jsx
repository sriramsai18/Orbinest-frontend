"use client";

import { Suspense, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { Canvas, useFrame, useLoader, useThree } from "@react-three/fiber";
import { Environment, Lightformer, OrbitControls, Sky, useGLTF, useTexture } from "@react-three/drei";
import { Bloom, EffectComposer, N8AO, ToneMapping } from "@react-three/postprocessing";
import { ToneMappingMode } from "postprocessing";
import { bakeInto, createLightUniforms, createMaterial, TEXTURES } from "./materials";
import { drawBlueprint, SHEET } from "./blueprint";
import { cameraAt, ceilingAt, floorAt, framing, hourAt, panoramaAt, pieceAt, wallsAt } from "./choreography";
import { daylight, smooth, sunDirection } from "@/lib/pavilion/daylight";
import { ASSEMBLY, EYE, ROOM, WINDOW } from "@/lib/pavilion/plan";
import GI from "@/lib/pavilion/light-scale.json";

const P = "/pavilion/";
const UV_SCALE = 32; // texture coordinates are stored divided by this, to fit 16 bits
const FLOOR_LIGHT = [`${P}floor_light_a.webp`, `${P}floor_light_b.webp`];
const WALLS = ["wallN", "wallE", "wallW", "wallS", "window"];
const OUTSIDE = ["terrace", "foliage"];
const WARM = new THREE.Color(1, 0.8, 0.58), FLOOR_BOUNCE = new THREE.Color(1, 0.93, 0.84);

const SMALL = TEXTURES.map((t) => `${P}tex/s/${t}.webp`);
const MODELS = [`${P}pavilion.glb`, `${P}plant.glb`];

/**
 * Replaces small pictures with sharp ones while the page is idle, one at a time
 * so that no single frame has to take them all.
 * @param {[THREE.Texture, string][]} list
 */
function stream(list, invalidate, delay = 300) {
  let stopped = false;
  const idle = () => new Promise((r) => (window.requestIdleCallback ? window.requestIdleCallback(r, { timeout: 900 }) : setTimeout(r, 60)));
  (async () => {
    await new Promise((r) => setTimeout(r, delay));
    for (const [texture, url] of list) {
      const image = new Image();
      image.src = url;
      try { await image.decode(); } catch { continue; } // the small one stays
      await idle();
      if (stopped) return;
      texture.dispose(); // its storage has the old size
      texture.image = image;
      texture.needsUpdate = true;
      invalidate();
    }
  })();
  return () => { stopped = true; };
}

/** Called when the visitor leaves the page: give back what the loaders still hold. */
function release() {
  MODELS.forEach((file) => useGLTF.clear(file));
  useTexture.clear(SMALL);
  [`${P}garden.webp`, `${P}room360_s.webp`].forEach((file) => useTexture.clear(file));
  useTexture.clear(FLOOR_LIGHT);
}

/* ---------------------------------------------------------------- the room */
function Pavilion({ light, register, low }) {
  const { scene } = useGLTF(`${P}pavilion.glb`, false, true);
  const list = useTexture(SMALL);
  const gl = useThree((s) => s.gl), invalidate = useThree((s) => s.invalidate);

  const groups = useMemo(() => {
    const maps = {};
    TEXTURES.forEach((name, i) => {
      const t = list[i];
      t.flipY = false;
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.repeat.set(UV_SCALE, UV_SCALE);
      t.colorSpace = name.endsWith("_color") ? THREE.SRGBColorSpace : THREE.NoColorSpace;
      t.anisotropy = low ? 4 : Math.min(16, gl.capabilities.getMaxAnisotropy());
      t.needsUpdate = true;
      maps[name] = t;
    });
    const out = {};
    scene.children.slice().forEach((source) => {
      // The wrapper is what moves; the model's own transform undoes its compression.
      const node = new THREE.Group(), name = source.name, reveal = { value: 1 }, cache = {};
      const bounds = new THREE.Box3().setFromObject(source), span = { value: new THREE.Vector2(bounds.min.y, bounds.max.y) };
      node.name = name;
      node.add(source.clone(true));
      node.traverse((mesh) => {
        if (!mesh.isMesh) return;
        const key = mesh.material.name;
        if (key === "cove" || key === "glow") mesh.material = light[key];
        else if (key === "glass") { mesh.visible = false; return; }
        else mesh.material = cache[key] ||= createMaterial(key, maps, light.uniforms, reveal, span, name) || new THREE.MeshStandardMaterial({ color: "#888" });
        mesh.castShadow = !["floor", "rug", "lampGlow", "terrace"].includes(name);
        mesh.receiveShadow = true;
        mesh.frustumCulled = true;
      });
      out[name] = { node, reveal };
    });
    return out;
  }, [scene, list, light, low, gl]);

  useEffect(() => { register(groups); invalidate(); return () => register(null, groups); }, [groups, register, invalidate]);

  // The room opens with 128 px surfaces (20 KB in all). The sharp ones follow one by one.
  useEffect(() => stream(TEXTURES.map((name, i) => [list[i], `${P}tex/${low ? "m/" : ""}${name}.webp`]), invalidate), [list, low, invalidate]);
  return Object.values(groups).map(({ node }) => <primitive key={node.name} object={node} />);
}

/** The potted plant keeps its own scanned textures. */
function Plant({ light, register }) {
  const { scene } = useGLTF(`${P}plant.glb`, false, true);
  const item = useMemo(() => {
    const node = new THREE.Group(), reveal = { value: 1 };
    node.add(scene.clone(true));
    node.traverse((m) => {
      if (!m.isMesh) return;
      const s = m.material;
      m.material = bakeInto(new THREE.MeshStandardMaterial({ map: s.map, normalMap: s.normalMap, normalScale: new THREE.Vector2(0.8, -0.8), roughness: 0.72, alphaTest: s.map && s.name === "leaves" ? 0.5 : 0, side: THREE.DoubleSide }), light.uniforms, { reveal, span: { value: new THREE.Vector2(0, 1.3) } });
      m.castShadow = m.receiveShadow = true;
    });
    return { node, reveal };
  }, [scene, light]);
  const invalidate = useThree((s) => s.invalidate);
  useEffect(() => { register(item); invalidate(); return () => register(null, item); }, [item, register, invalidate]);
  return <primitive object={item.node} />;
}

/** Clear double glazing: real transmission on fast machines, a light reflective film on phones. */
function Glazing({ low, paneRef }) {
  const w = WINDOW.to - WINDOW.from;
  return (
    <mesh ref={paneRef} position={[0, WINDOW.top / 2, ROOM.depth / 2 + 0.16]} rotation={[0, Math.PI, 0]}>
      <planeGeometry args={[w, WINDOW.top]} />
      {low ? (
        <meshStandardMaterial transparent opacity={0.07} color="#dfe8ea" roughness={0.05} metalness={0.6} side={THREE.DoubleSide} depthWrite={false} />
      ) : (
        <meshPhysicalMaterial transmission={0.92} ior={1.5} thickness={0} roughness={0.05} color="#eef4f2" specularIntensity={0.7} envMapIntensity={0.35} side={THREE.DoubleSide} />
      )}
    </mesh>
  );
}

/** The tree line beyond the terrace: a ray-traced strip standing 26 m away. */
function Garden({ materialRef }) {
  const map = useTexture(`${P}garden.webp`);
  const geometry = useMemo(() => {
    const g = new THREE.BufferGeometry(), pos = [], uv = [], idx = [], nx = 64, ny = 8, r = 26, top = 30, bottom = -12;
    for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) {
      const u = i / nx, v = j / ny, a = (u - 0.5) * Math.PI, e = THREE.MathUtils.degToRad(bottom + (top - bottom) * v);
      pos.push(-Math.sin(a) * Math.cos(e) * r, 1.5 + Math.sin(e) * r, 2.9 + Math.cos(a) * Math.cos(e) * r);
      uv.push(u, v);
      if (i < nx && j < ny) { const k = j * (nx + 1) + i; idx.push(k, k + 1, k + nx + 2, k, k + nx + 2, k + nx + 1); }
    }
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    return g;
  }, []);
  useLayoutEffect(() => { map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 4; map.needsUpdate = true; }, [map]);
  return (
    <mesh geometry={geometry} renderOrder={-1}>
      {/* drawn with the solid objects, so the glass can show it */}
      <meshBasicMaterial ref={materialRef} map={map} blending={THREE.CustomBlending} blendSrc={THREE.SrcAlphaFactor} blendDst={THREE.OneMinusSrcAlphaFactor} side={THREE.DoubleSide} depthWrite={false} />
    </mesh>
  );
}

/** Shot 4: the ray-traced 360° picture, taken from exactly where the camera stops. */
function Panorama({ meshRef }) {
  const map = useTexture(`${P}room360_s.webp`), invalidate = useThree((s) => s.invalidate);
  useEffect(() => stream([[map, `${P}room360.webp`]], invalidate, 1500), [map, invalidate]);
  const [geometry, material] = useMemo(() => {
    const g = new THREE.SphereGeometry(20, 96, 64);
    g.scale(-1, 1, 1);
    g.rotateY(-Math.PI / 2);
    map.colorSpace = THREE.NoColorSpace;
    map.generateMipmaps = false;
    map.minFilter = THREE.LinearFilter;
    map.anisotropy = 8;
    map.needsUpdate = true;
    // The picture stores scene light, not finished colours, so it gets the same film curve as the live room.
    const m = new THREE.ShaderMaterial({
      uniforms: { uMap: { value: map }, uOpacity: { value: 0 } }, transparent: true, depthTest: false, depthWrite: false,
      vertexShader: "varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
      fragmentShader: `uniform sampler2D uMap; uniform float uOpacity; varying vec2 vUv;
        void main() { // The picture keeps the full range of light: stored as (x / (x + 0.35)) ^ (1 / 1.8).
          vec3 t = min(pow(texture2D(uMap, vUv).rgb, vec3(1.8)), vec3(0.97)); gl_FragColor = vec4(0.35 * t / (1.0 - t) * 1.2, uOpacity);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          gl_FragColor.rgb += (fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5) / 160.0; // no banding in the dark wall
        }`,
    });
    return [g, m];
  }, [map]);
  return <mesh ref={meshRef} geometry={geometry} material={material} position={EYE} renderOrder={50} visible={false} frustumCulled={false} />;
}

/* ---------------------------------------------------------------- everything that follows the scroll */
function Director({ progress, parts, light, refs, kick, onFrame, onLock, onSlow }) {
  const { camera, gl, size, invalidate } = useThree();
  const memory = useRef({ p: -1, hour: -1, locked: false, release: 0, v: new Array(7).fill(0), eye: new THREE.Object3D(), sun: new THREE.Vector3(), look: new THREE.Vector3(), count: 0, times: [] });
  // Nothing is drawn while nothing moves. The scroll asks for a new picture through `kick`.
  useEffect(() => { kick.current = invalidate; memory.current.count = 0; invalidate(); return () => { kick.current = null; }; }, [kick, invalidate, size]);

  useFrame((_, dt) => {
    const m = memory.current, p = progress.current.p, groups = parts.current.room, hour = hourAt(p), day = daylight(hour);
    const loaded = Boolean(groups);
    const pano = refs.pano.current ? panoramaAt(p) : 0;

    /* camera */
    cameraAt(p, m.v);
    const aspect = size.width / size.height;
    const { x: sideways, z: upwards, back, outside } = framing(p, aspect);
    m.v[0] += sideways; m.v[3] += sideways; m.v[2] += upwards; m.v[5] += upwards;
    let fov = m.v[6];
    if (aspect < 1.2) fov = THREE.MathUtils.lerp(Math.min(78, Math.max(fov, (2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(27)) / aspect) * 180) / Math.PI)), fov, outside);
    if (Math.abs(camera.fov - fov) > 0.01) { camera.fov = fov; camera.updateProjectionMatrix(); }
    const lock = p > 0.93 && pano > 0.99;
    if (lock !== m.locked) { m.locked = lock; m.release = lock ? 0 : 1; onLock(lock); }
    if (!lock) {
      m.eye.position.set(m.v[3] + (m.v[0] - m.v[3]) * back, m.v[4] + (m.v[1] - m.v[4]) * back, m.v[5] + (m.v[2] - m.v[5]) * back);
      m.eye.up.set(0, 1, 0);
      const look = new THREE.Vector3(m.v[3], m.v[4], m.v[5]);
      const q = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().lookAt(m.eye.position, look, m.eye.up));
      camera.position.copy(m.eye.position);
      if (m.release > 0) { m.release = Math.max(0, m.release - dt * 1.3); camera.quaternion.slerp(q, 1 - Math.exp(-dt * (4 + 20 * (1 - m.release)))); }
      else camera.quaternion.copy(q);
    }

    /* the drawing, then the building */
    const walls = loaded ? wallsAt(p) : 0, floor = loaded ? floorAt(p) : 0, ceiling = ceilingAt(p), inside = smooth(0.262, 0.285, p);
    if (refs.sheet.current) { refs.sheet.current.material.opacity = 1 - smooth(0.17, 0.262, p); refs.sheet.current.visible = refs.sheet.current.material.opacity > 0.001; }
    const changed = Math.abs(p - m.p) > 1e-5 || groups !== m.groups || parts.current.plant !== m.plant;
    if (loaded && changed) {
      const set = (name, reveal, y = 0) => { const g = groups[name]; if (!g) return; g.reveal.value = reveal; g.node.visible = reveal > 0.002; g.node.position.y = y; };
      WALLS.forEach((n) => { set(n, walls > 0.001 ? 1 : 0); if (groups[n]) groups[n].node.scale.y = Math.max(0.0001, walls); });
      set("floor", floor);
      set("ceiling", ceiling);
      OUTSIDE.forEach((n) => set(n, inside));
      Object.entries(ASSEMBLY).forEach(([n, start]) => {
        const t = pieceAt(p, start), e = 1 - (1 - t) ** 3;
        if (n === "plant") { const pl = parts.current.plant; if (pl) { pl.reveal.value = e; pl.node.visible = e > 0.002; pl.node.position.y = (1 - e) * 0.12; } }
        else set(n, e, (1 - e) * (n === "rug" ? 0 : 0.12));
      });
      light.uniforms.uFurnished.value = smooth(0.3, 0.42, p);
    }
    if (refs.glass.current) refs.glass.current.visible = loaded && walls > 0.98;

    /* light */
    if (Math.abs(hour - m.hour) > 1e-4 || m.count < 4) {
      const u = light.uniforms, lamps = 0.35 + 2.7 * day.evening * smooth(13, 17, hour);
      const tint = new THREE.Color(0.97, 0.985, 1).lerp(new THREE.Color(1, 0.8, 0.62), day.evening * smooth(13, 17, hour));
      u.uSky.value.copy(tint).multiplyScalar(GI.sky * day.sky);
      u.uLamps.value.copy(WARM).multiplyScalar(GI.lamps * lamps);
      [u.uBounce1, u.uBounce2, u.uBounce3].forEach((b, i) => b.value.copy(day.color).multiply(FLOOR_BOUNCE).multiplyScalar(GI[["8.5", "12.5", "16.75"][i]] * day.bounce[i]));
      u.uReflection.value.copy(tint).multiplyScalar(0.25 + 0.75 * day.sky);
      light.cove.color.setRGB(1, 0.72, 0.45).multiplyScalar(5 * lamps);
      light.glow.color.setRGB(1, 0.72, 0.45).multiplyScalar(14 * lamps);
      sunDirection(hour, m.sun);
      if (refs.sun.current) { refs.sun.current.position.copy(m.sun).multiplyScalar(16); refs.sun.current.color.copy(day.color); refs.sun.current.intensity = m.power = day.sun; }
      if (refs.sky.current) { const s = refs.sky.current.material.uniforms; s.sunPosition.value.copy(m.sun); s.rayleigh.value = 1.1 + 1.7 * day.evening; s.turbidity.value = 3.2 + 3.5 * day.evening; }
      if (refs.garden.current) refs.garden.current.color.copy(tint).lerp(day.color, 0.35).multiplyScalar(0.35 + 0.75 * Math.min(1.3, day.sky));
      m.hour = hour;
      gl.shadowMap.needsUpdate = true;
    }
    if (refs.sky.current) { refs.sky.current.visible = inside > 0; const late = day.evening * smooth(13, 17, hour); refs.sky.current.material.uniforms.uGain.value.setRGB(1 + 0.16 * late, 1 - 0.1 * late, 1 - 0.1 * late).multiplyScalar(inside * (0.55 + 0.9 * day.sky) * (1 + 1.6 * late)); }
    if (refs.sun.current) refs.sun.current.intensity = m.power * (0.5 + 0.5 * inside); // the model on the table is lit softer than the room
    if (refs.shell.current) refs.shell.current.visible = ceiling > 0.98;
    if (refs.gardenMesh.current) refs.gardenMesh.current.visible = inside > 0.02;
    if (changed) gl.shadowMap.needsUpdate = true;

    /* the 360° picture takes over */
    const sphere = refs.pano.current;
    if (sphere) { sphere.visible = pano > 0.001; sphere.material.uniforms.uOpacity.value = pano; }
    if (refs.stage.current) refs.stage.current.visible = pano < 0.999;

    // Slow while scrolling: change to the lighter version. Long gaps are pauses and do not count.
    if (p !== m.p && dt < 0.4 && loaded) {
      m.times.push(dt);
      if (m.times.length === 45) { if (m.times.sort((a, b) => a - b)[22] > 1 / 24) onSlow(); m.times = []; }
    }
    m.p = p; m.groups = groups; m.plant = parts.current.plant; m.count++;
    camera.updateMatrixWorld();
    const project = (point) => {
      m.look.set(...point).applyMatrix4(camera.matrixWorldInverse);
      const ahead = m.look.z < -0.1;
      m.look.applyMatrix4(camera.projectionMatrix);
      return { ahead, x: (m.look.x * 0.5 + 0.5) * size.width, y: (-m.look.y * 0.5 + 0.5) * size.height };
    };
    const e = camera.matrixWorld.elements; // its third column points backwards
    onFrame({ p, hour, size, fov: camera.fov, yaw: (Math.atan2(-e[8], e[10]) * 180) / Math.PI, project, loaded });
    if (m.count < 6 || m.release > 0) invalidate();
  });
  return null;
}

function SkyDome({ skyRef }) {
  useLayoutEffect(() => {
    const m = skyRef.current.material;
    if (m.uniforms.uGain) return;
    m.uniforms.uGain = { value: new THREE.Color(1, 1, 1) };
    m.fragmentShader = `uniform vec3 uGain;\n${m.fragmentShader}`.replace("gl_FragColor = vec4( texColor, 1.0 )", "gl_FragColor = vec4( texColor * uGain, 1.0 )");
    m.needsUpdate = true;
  }, [skyRef]);
  return <Sky ref={skyRef} renderOrder={-2} distance={200} sunPosition={[1, 0.3, 1]} turbidity={3.2} rayleigh={1.1} mieCoefficient={0.004} mieDirectionalG={0.86} />;
}

/** The colour to draw so that it still looks like `hex` after the film curve (neutral greys). */
function beforeFilm(hex) {
  const c = new THREE.Color(hex);
  const undo = (y) => { const a = 0.983729 * y - 1, b = 0.432951 * y - 0.0245786, d = 0.238081 * y + 0.000090537; return ((-b - Math.sqrt(b * b - 4 * a * d)) / (2 * a)) * (0.6 / 1.05); };
  return c.setRGB(undo(c.r), undo(c.g), undo(c.b));
}

/** Stops daylight showing through hairline joints between the walls. */
function Shell({ shellRef }) {
  const { width: w, depth: d, height: h, wall } = ROOM, x = w / 2 + wall + 0.04, z = d / 2 + wall + 0.04;
  return (
    <group ref={shellRef} visible={false}>
      {[[[0, h / 2, -z], [0, 0, 0], [2 * x, h + 1]], [[-x, h / 2, 0], [0, Math.PI / 2, 0], [2 * z - 0.1, h + 1]], [[x, h / 2, 0], [0, -Math.PI / 2, 0], [2 * z - 0.1, h + 1]], [[0, h + 0.45, 0], [Math.PI / 2, 0, 0], [2 * x, 2 * z]], [[0, -0.12, 0], [-Math.PI / 2, 0, 0], [2 * x, d]]].map(([p, r, s], i) => (
        <mesh key={i} position={p} rotation={r}><planeGeometry args={s} /><meshBasicMaterial color="#0c0b0a" side={THREE.DoubleSide} /></mesh>
      ))}
    </group>
  );
}

const UNDO_FILM = /* glsl */ `#include <opaque_fragment>
  {
    const mat3 I = mat3(0.59719, 0.07600, 0.02840, 0.35458, 0.90834, 0.13383, 0.04823, 0.01566, 0.83777);
    const mat3 O = mat3(1.60475, -0.10208, -0.00327, -0.53108, 1.10813, -0.07276, -0.07367, -0.00605, 1.07602);
    vec3 y = inverse(O) * min(gl_FragColor.rgb, vec3(0.8));
    vec3 a = 0.983729 * y - 1.0, b = 0.432951 * y - 0.0245786, d = 0.238081 * y + 0.000090537;
    gl_FragColor.rgb = max(vec3(0.0), inverse(I) * ((-b - sqrt(b * b - 4.0 * a * d)) / (2.0 * a)) * (0.6 / 1.05));
  }`;

function Sheet({ sheetRef, film }) {
  const texture = useMemo(() => drawBlueprint(window.innerWidth < 800 ? 3072 : 4096), []);
  const invalidate = useThree((s) => s.invalidate);
  useEffect(() => {
    let gone = false;
    // Draw the lettering again once its font has arrived.
    document.fonts?.load('400 20px "JetBrains Mono"').then(() => { if (gone) return; texture.image = drawBlueprint(texture.image.width).image; texture.needsUpdate = true; invalidate(); }).catch(() => {});
    return () => { gone = true; texture.dispose(); };
  }, [texture, invalidate]);
  return (
    <mesh ref={sheetRef} rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.02, 0]}>
      <planeGeometry args={[SHEET.width, SHEET.depth]} />
      <meshBasicMaterial map={texture} transparent toneMapped={false} depthWrite={false} onBeforeCompile={film ? (s) => { s.fragmentShader = s.fragmentShader.replace("#include <opaque_fragment>", UNDO_FILM); } : undefined} />
    </mesh>
  );
}

function Look({ locked }) {
  const camera = useThree((s) => s.camera), gl = useThree((s) => s.gl);
  useLayoutEffect(() => {
    if (!locked) return;
    // Creating the controls turns the camera, so aim it again at what the scroll ended on.
    const end = cameraAt(1, new Array(7)), d = new THREE.Vector3(end[3], end[4], end[5]).sub(new THREE.Vector3(...EYE)).normalize();
    camera.position.set(...EYE).addScaledVector(d, -0.01);
    camera.lookAt(...EYE);
  }, [locked, camera]);
  useEffect(() => { gl.domElement.style.touchAction = "pan-y"; });
  return locked ? <OrbitControls target={EYE} enableDamping dampingFactor={0.05} rotateSpeed={-0.5} enableZoom={false} enablePan={false} minPolarAngle={0.35} maxPolarAngle={2.75} /> : null;
}

export default function PavilionScene({ progress, kick, onFrame, onLock, onReady, locked, lowStart = false, fixed = false, active = true }) {
  const [low, setLow] = useState(lowStart);
  const [shadow, setShadow] = useState(lowStart ? 1024 : 2048);
  const parts = useRef({ room: null, plant: null });
  const refs = { sheet: useRef(null), sun: useRef(null), sky: useRef(null), garden: useRef(null), gardenMesh: useRef(null), pano: useRef(null), glass: useRef(null), shell: useRef(null), stage: useRef(null) };
  const light = useMemo(() => {
    const uniforms = createLightUniforms();
    return {
      uniforms,
      cove: new THREE.MeshBasicMaterial({ color: "#ffb773" }), glow: new THREE.MeshBasicMaterial({ color: "#ffb773" }),
    };
  }, []);
  const onSlow = () => { if (!low && !fixed) { setShadow(1024); setLow(true); } };
  useEffect(() => () => { light.cove.dispose(); light.glow.dispose(); release(); }, [light]);
  const registerRoom = useMemo(() => (g, old) => { if (g || parts.current.room === old) parts.current.room = g; if (g) onReady?.(); }, [onReady]);
  const registerPlant = useMemo(() => (g, old) => { if (g || parts.current.plant === old) parts.current.plant = g; }, []);

  return (
    <Canvas
      shadows={{ type: THREE.PCFShadowMap, autoUpdate: false }}
      dpr={low ? [1, 1.5] : [1, 2]}
      frameloop={active ? "demand" : "never"}
      gl={{ antialias: low, powerPreference: "high-performance", toneMapping: low ? THREE.ACESFilmicToneMapping : THREE.NoToneMapping, toneMappingExposure: 1.05 }}
      camera={{ fov: 38, near: 0.05, far: 400, position: [0, 12.2, 0.02] }}
      onCreated={({ gl }) => { gl.toneMappingExposure = 1.05; gl.domElement.style.touchAction = "pan-y"; }}
      key={low ? "low" : "high"}
    >
      <color attach="background" args={[low ? "#09090B" : beforeFilm("#09090B")]} />
      <Director progress={progress} parts={parts} light={light} refs={refs} kick={kick} onFrame={onFrame} onLock={onLock} onSlow={onSlow} />
      <Look locked={locked} />
      <Sheet sheetRef={refs.sheet} film={!low} />
      <group ref={refs.stage}>
        <directionalLight ref={refs.sun} castShadow shadow-mapSize={[shadow, shadow]} shadow-bias={-0.0004} shadow-normalBias={0.015} shadow-radius={2.2}>
          <orthographicCamera attach="shadow-camera" args={[-6.4, 6.4, 5.2, -5.2, 1, 34]} />
        </directionalLight>
        <SkyDome skyRef={refs.sky} />
        <Suspense fallback={null}>
          <RoomLight light={light} />
          <Pavilion light={light} register={registerRoom} low={low} />
          <Plant light={light} register={registerPlant} />
          <group ref={refs.gardenMesh}><Garden materialRef={refs.garden} /></group>
          <Glazing low={low} paneRef={refs.glass} />
          <Shell shellRef={refs.shell} />
        </Suspense>
      </group>
      <Suspense fallback={null}><Panorama meshRef={refs.pano} /></Suspense>
      {!low && (
        <EffectComposer multisampling={4} enableNormalPass={false}>
          <N8AO aoRadius={0.5} intensity={1.5} distanceFalloff={0.6} halfRes quality="medium" />
          <Bloom mipmapBlur luminanceThreshold={1.1} intensity={0.25} />
          <ToneMapping mode={ToneMappingMode.ACES_FILMIC} />
        </EffectComposer>
      )}
    </Canvas>
  );
}

/** What surfaces reflect: a ray-traced picture of this room, topped up with two soft panels. */
function RoomLight({ light }) {
  const [a, b] = useTexture(FLOOR_LIGHT);
  useLayoutEffect(() => {
    [a, b].forEach((t) => { t.flipY = false; t.colorSpace = THREE.NoColorSpace; t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; t.needsUpdate = true; });
    light.uniforms.uFloorA.value = a;
    light.uniforms.uFloorB.value = b;
  }, [a, b, light]);
  return (
    <Environment files={`${P}interior.hdr`} resolution={512} frames={1} environmentIntensity={0.65}>
      <Lightformer form="rect" intensity={0.35} color="#fff3e2" scale={[3, 2, 1]} position={[0, 4, 0]} rotation-x={Math.PI / 2} />
      <Lightformer form="rect" intensity={0.25} color="#eef4ff" scale={[5, 2.4, 1]} position={[-4, 0.6, 0]} rotation-y={Math.PI / 2} />
    </Environment>
  );
}

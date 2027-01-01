"use client";

import { useEffect, useRef } from "react";
import * as THREE from "three";
import { generateCaptureGrid } from "@/lib/captureGrid";

/**
 * RoomSphere
 * ----------
 * The app's real capture grid (72 photos) drawn as 72 photo tiles around one
 * 360° room. Every tile samples the same panorama by direction, so when the
 * tiles close up they join without a visible seam.
 *
 * The parent steers it by writing to `view.current`; the scene eases towards
 * those values every frame, so React never re-renders while it moves:
 *   open     0 = closed room, 1 = photos spread out
 *   cutaway  1 = only the side facing the camera opens, 0 = all sides open
 *   distance camera distance from the middle of the room (sphere radius is 1)
 *   yaw, pitch  where the camera looks, in degrees
 *   x        sideways offset of the sphere, in screen widths
 *   y        vertical offset, in screen heights
 *   fov      vertical field of view
 *   sun      brightness of the sun and rings behind the room
 */
export const DEFAULT_VIEW = {
  open: 0.9, cutaway: 1, distance: 3.6, yaw: 0, pitch: 0, x: 0, y: 0, fov: 42, sun: 1,
};

const TEXTURE_SMALL = "/room/sample-2k.webp";
const TEXTURE_LARGE = "/room/sample-4k.webp";
const RAD = Math.PI / 180;

const vertexShader = /* glsl */ `
  attribute vec3 aDir; attribute vec3 aRight; attribute vec3 aUp; attribute float aRand;
  uniform float uOpen; uniform float uCutaway; uniform float uIntro; uniform float uTime;
  uniform vec2 uHalf; uniform vec3 uToCamera;
  varying vec3 vDir; varying vec2 vEdge; varying float vOpen; varying float vFade;
  void main() {
    vec2 q = position.xy * 2.0;
    vec3 flatPoint = aDir + aRight * q.x * uHalf.x + aUp * q.y * uHalf.y;
    vDir = normalize(flatPoint);
    float facing = smoothstep(-0.35, 0.75, dot(aDir, uToCamera));
    float open = uOpen * mix(1.0, mix(0.06, 1.0, facing), uCutaway);
    float shrink = mix(1.0, 0.44, clamp(open, 0.0, 1.0));
    vec3 tile = aDir + (aRight * q.x * uHalf.x + aUp * q.y * uHalf.y) * shrink;
    tile = mix(normalize(tile), tile, clamp(open * 2.0, 0.0, 1.0));
    float drift = sin(uTime * 0.5 + aRand * 40.0) * 0.03 * open;
    vec3 p = tile + aDir * (open * (0.28 + aRand * 0.62) + drift);
    float arrive = smoothstep(aRand * 0.45, 0.55 + aRand * 0.45, uIntro);
    p *= mix(0.05, 1.0, arrive);
    vFade = arrive;
    vEdge = q; vOpen = clamp(open * 1.6, 0.0, 1.0);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
  }`;

const fragmentShader = /* glsl */ `
  uniform sampler2D uMap; uniform float uReady; uniform vec3 uStart; uniform vec2 uHalf;
  varying vec3 vDir; varying vec2 vEdge; varying float vOpen; varying float vFade;
  void main() {
    vec3 d = normalize(vDir);
    vec2 uv = vec2(0.5 + atan(d.x, -d.z) / 6.28318530718, 0.5 + asin(clamp(d.y, -1.0, 1.0)) / 3.14159265359);
    vec2 dx = dFdx(uv); vec2 dy = dFdy(uv);
    dx.x -= floor(dx.x + 0.5); dy.x -= floor(dy.x + 0.5);
    vec3 color = textureGrad(uMap, uv, dx, dy).rgb;
    vec2 border = (1.0 - abs(vEdge)) * uHalf;
    float inside = smoothstep(0.012, 0.016, min(border.x, border.y));
    color = mix(mix(color, vec3(0.94, 0.89, 0.80), 0.9 * vOpen), color, inside);
    if (!gl_FrontFacing) color *= mix(1.0, 0.5, vOpen);
    color = mix(uStart, color, uReady * vFade);
    gl_FragColor = vec4(color, 1.0);
  }`;

function buildTiles() {
  const grid = generateCaptureGrid();
  const base = new THREE.PlaneGeometry(1, 1, 8, 10);
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.index = base.index;
  geometry.setAttribute("position", base.attributes.position);
  const dir = [], right = [], up = [], rand = [];
  grid.forEach(({ pitch, yaw }, i) => {
    const p = pitch * RAD, y = yaw * RAD;
    dir.push(Math.cos(p) * Math.sin(y), Math.sin(p), -Math.cos(p) * Math.cos(y));
    right.push(Math.cos(y), 0, Math.sin(y));
    up.push(-Math.sin(p) * Math.sin(y), Math.cos(p), Math.sin(p) * Math.cos(y));
    rand.push((i * 0.61803398875) % 1);
  });
  geometry.setAttribute("aDir", new THREE.InstancedBufferAttribute(new Float32Array(dir), 3));
  geometry.setAttribute("aRight", new THREE.InstancedBufferAttribute(new Float32Array(right), 3));
  geometry.setAttribute("aUp", new THREE.InstancedBufferAttribute(new Float32Array(up), 3));
  geometry.setAttribute("aRand", new THREE.InstancedBufferAttribute(new Float32Array(rand), 1));
  geometry.instanceCount = grid.length;
  return geometry;
}

// Same colours as the sun on the splash screen.
function sunTexture() {
  const c = document.createElement("canvas");
  c.width = c.height = 512;
  const g = c.getContext("2d");
  const glow = g.createRadialGradient(256, 256, 120, 256, 256, 256);
  glow.addColorStop(0, "rgba(255,140,0,0.42)");
  glow.addColorStop(0.35, "rgba(255,120,0,0.12)");
  glow.addColorStop(1, "rgba(255,120,0,0)");
  g.fillStyle = glow;
  g.fillRect(0, 0, 512, 512);
  const disc = g.createRadialGradient(240, 240, 0, 240, 240, 156);
  disc.addColorStop(0, "#ffb31a");
  disc.addColorStop(0.65, "#ff8c00");
  disc.addColorStop(1, "#c75f00");
  g.fillStyle = disc;
  g.beginPath();
  g.arc(256, 256, 142, 0, Math.PI * 2);
  g.fill();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.NoColorSpace;
  return t;
}

/**
 * @param {Object} props
 * @param {{current: Object}} props.view      Target view, see above.
 * @param {boolean} [props.still]             Draw without easing or drift (reduced motion).
 * @param {boolean} [props.fromSun]           Photos start out the colour of the sun instead of dark.
 * @param {Function} [props.onFrame]          Called each frame with project(yaw, pitch) -> {x, y, visible}.
 * @param {Function} [props.onUnavailable]    Called when WebGL or the picture cannot be used.
 * @param {string} [props.className]
 */
export default function RoomSphere({ view, still = false, fromSun = false, onFrame, onUnavailable, className }) {
  const hostRef = useRef(null);
  const callbacks = useRef({});
  callbacks.current = { onFrame, onUnavailable };

  useEffect(() => {
    const host = hostRef.current;
    let renderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: "high-performance" });
    } catch {
      callbacks.current.onUnavailable?.();
      return undefined;
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
    renderer.outputColorSpace = THREE.LinearSRGBColorSpace; // colours are already sRGB
    renderer.domElement.style.display = "block";
    host.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(42, 1, 0.02, 40);
    const uniforms = {
      uMap: { value: null },
      uStart: { value: fromSun ? new THREE.Vector3(1, 0.62, 0.16) : new THREE.Vector3(0.05, 0.04, 0.035) }, uReady: { value: 0 }, uOpen: { value: 1 }, uCutaway: { value: 1 },
      uIntro: { value: still ? 1 : 0 }, uTime: { value: 0 },
      uToCamera: { value: new THREE.Vector3(0, 0, 1) },
      uHalf: { value: new THREE.Vector2(Math.tan(20 * RAD), Math.tan(26 * RAD)) },
    };
    const geometry = buildTiles();
    const material = new THREE.ShaderMaterial({ vertexShader, fragmentShader, uniforms, side: THREE.DoubleSide });
    const room = new THREE.Mesh(geometry, material);
    room.frustumCulled = false;
    scene.add(room);

    const sunMap = sunTexture();
    const sunMaterial = new THREE.SpriteMaterial({ map: sunMap, transparent: true, depthWrite: false });
    const sun = new THREE.Sprite(sunMaterial);
    sun.position.set(0, 0, -2.6);
    sun.renderOrder = -1;
    scene.add(sun);

    const ringGeometry = new THREE.TorusGeometry(1, 0.0016, 6, 220);
    const ringMaterial = new THREE.MeshBasicMaterial({ color: 0xd4a017, transparent: true });
    const rings = [[1.62, 1.25, 0.25], [1.72, 1.42, -0.3], [1.82, 1.62, 0.1]].map(([size, tilt, roll]) => {
      const ring = new THREE.Mesh(ringGeometry, ringMaterial);
      ring.scale.setScalar(size);
      ring.rotation.set(tilt, roll, 0);
      scene.add(ring);
      return ring;
    });

    let disposed = false;
    const loader = new THREE.TextureLoader();
    const load = (url) =>
      new Promise((resolve, reject) =>
        loader.load(url, (texture) => {
          if (disposed) return texture.dispose();
          texture.wrapS = THREE.RepeatWrapping;
          texture.colorSpace = THREE.NoColorSpace;
          texture.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
          uniforms.uMap.value?.dispose();
          uniforms.uMap.value = texture;
          return resolve();
        }, undefined, reject)
      );
    let pictureReady = false;
    load(TEXTURE_SMALL)
      .then(() => {
        pictureReady = true;
        const canUseLarge = renderer.capabilities.maxTextureSize >= 4096 && !navigator.connection?.saveData;
        if (canUseLarge) load(TEXTURE_LARGE).catch(() => {});
      })
      .catch(() => !disposed && callbacks.current.onUnavailable?.());

    const now = { ...DEFAULT_VIEW, ...view.current };
    const size = { w: 1, h: 1 };
    const resize = () => {
      size.w = Math.max(1, host.clientWidth);
      size.h = Math.max(1, host.clientHeight);
      renderer.setSize(size.w, size.h);
    };
    const resizeObserver = new ResizeObserver(resize);
    resizeObserver.observe(host);
    resize();

    const point = new THREE.Vector3();
    const project = (yaw, pitch) => {
      const p = pitch * RAD, y = yaw * RAD;
      point.set(Math.cos(p) * Math.sin(y), Math.sin(p), -Math.cos(p) * Math.cos(y));
      point.applyMatrix4(camera.matrixWorldInverse);
      const inFront = point.z < -0.05;
      point.applyMatrix4(camera.projectionMatrix);
      return {
        x: (point.x * 0.5 + 0.5) * size.w,
        y: (-point.y * 0.5 + 0.5) * size.h,
        visible: inFront && Math.abs(point.x) < 1 && Math.abs(point.y) < 1,
      };
    };

    let frame = 0, last = 0, onScreen = true;
    const draw = (time) => {
      frame = 0;
      const dt = Math.min(0.05, last ? (time - last) / 1000 : 0.016);
      last = time;
      const ease = still ? 1 : 1 - Math.exp(-dt * 5.5);
      for (const key of Object.keys(now)) now[key] += ((view.current[key] ?? DEFAULT_VIEW[key]) - now[key]) * ease;

      if (pictureReady) {
        uniforms.uReady.value = still ? 1 : Math.min(1, uniforms.uReady.value + dt * 1.4);
        uniforms.uIntro.value = Math.min(1, uniforms.uIntro.value + dt / 1.9);
      }
      uniforms.uTime.value = still ? 0 : time / 1000;
      uniforms.uOpen.value = now.open;
      uniforms.uCutaway.value = now.cutaway;

      // Outside, the camera circles the room. At distance 0 it stands in the middle.
      camera.fov = now.fov;
      camera.aspect = size.w / size.h;
      camera.rotation.set(now.pitch * RAD, -now.yaw * RAD, 0, "YXZ");
      uniforms.uToCamera.value.set(0, 0, 1).applyEuler(camera.rotation);
      camera.position.copy(uniforms.uToCamera.value).multiplyScalar(now.distance);
      camera.setViewOffset(size.w, size.h, -now.x * size.w, now.y * size.h, size.w, size.h);
      camera.updateMatrixWorld();

      const glow = now.sun * (0.25 + 0.75 * uniforms.uIntro.value);
      sunMaterial.opacity = Math.min(1, now.sun);
      sun.visible = now.sun > 0.01;
      sun.position.set(0, 0, -2.6).applyEuler(camera.rotation);
      sun.scale.setScalar(7.2);
      ringMaterial.opacity = 0.5 * glow;
      rings.forEach((ring, i) => {
        ring.visible = sun.visible;
        if (!still) ring.rotation.z += dt * (i % 2 ? -0.05 : 0.04);
      });

      renderer.render(scene, camera);
      callbacks.current.onFrame?.(project, now);
      schedule();
    };
    const schedule = () => {
      if (!frame && onScreen && !document.hidden && !disposed) frame = requestAnimationFrame(draw);
    };
    const onVisibility = () => { last = 0; schedule(); };
    document.addEventListener("visibilitychange", onVisibility);
    const seen = new IntersectionObserver(([entry]) => { onScreen = entry.isIntersecting; last = 0; schedule(); });
    seen.observe(host);
    const onLost = (event) => { event.preventDefault(); callbacks.current.onUnavailable?.(); };
    renderer.domElement.addEventListener("webglcontextlost", onLost);
    schedule();

    return () => {
      disposed = true;
      cancelAnimationFrame(frame);
      document.removeEventListener("visibilitychange", onVisibility);
      seen.disconnect();
      resizeObserver.disconnect();
      renderer.domElement.removeEventListener("webglcontextlost", onLost);
      uniforms.uMap.value?.dispose();
      [geometry, material, ringGeometry, ringMaterial, sunMap, sunMaterial].forEach((x) => x.dispose());
      renderer.dispose();
      renderer.domElement.remove();
    };
  }, [view, still, fromSun]);

  return <div ref={hostRef} className={className} aria-hidden="true" />;
}

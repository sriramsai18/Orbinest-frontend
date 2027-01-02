import * as THREE from "three";
import { bezier, EYE_HEIGHT, portalsOf, turnBetween } from "./geometry";

const RAD = Math.PI / 180;
const MAX_DOORS = 6;
const TRANSITION_MS = 450;
const easeStep = bezier(0.22, 1, 0.36, 1);
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

/**
 * What you see while a panorama loads, or when a room has none yet: the room's
 * own box drawn as a dark one-metre grid, with its doorways and an orange line
 * at eye level. Rooms without measurements get a 6 x 6 m box.
 */
const gridShader = {
  vertexShader: /* glsl */ `
    varying vec3 vDir;
    void main() { vDir = (modelMatrix * vec4(position, 0.0)).xyz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: /* glsl */ `
    uniform vec3 uMin; uniform vec3 uMax; uniform vec4 uDoors[${MAX_DOORS}]; uniform int uCount; uniform float uAlpha;
    varying vec3 vDir;
    float line(float v, float width) { float d = abs(fract(v - 0.5) - 0.5); float f = fwidth(v); return 1.0 - smoothstep(width * f, (width + 1.0) * f, d); }
    void main() {
      vec3 d = normalize(vDir);
      vec3 t = max((uMin) / d, (uMax) / d);
      float hit = min(t.x, min(t.y, t.z));
      vec3 p = d * hit;
      bool wallX = hit == t.x; bool level = hit == t.y;
      vec2 q = level ? p.xz : (wallX ? p.zy : p.xy);
      float height = p.y - uMin.y;
      if (!level) q.y = height;
      float fine = max(line(q.x * 2.0, 0.0), line(q.y * 2.0, 0.0));
      float bold = max(line(q.x, 0.25), line(q.y, 0.25));
      float fall = 1.0 / (1.0 + hit * 0.16);
      vec3 base = mix(vec3(0.035, 0.035, 0.043), vec3(0.075, 0.072, 0.075), level && p.y < 0.0 ? 0.85 : 0.35);
      // Distance to the nearest corner of the box; grid lines stop just before it.
      vec3 near = min(p - uMin, uMax - p);
      float corner = level ? min(near.x, near.z) : (wallX ? min(near.y, near.z) : min(near.y, near.x));
      float keep = smoothstep(0.012, 0.03, corner / hit);
      float edgeLine = 1.0 - smoothstep(0.0016, 0.0034, corner / hit);
      vec3 color = base + vec3(0.63, 0.63, 0.67) * ((fine * 0.05 + bold * 0.17) * keep * fall + edgeLine * 0.2);
      vec3 orange = vec3(0.976, 0.451, 0.086);
      float glow = exp(-abs(p.y) * 5.0) * 0.16;
      if (!level) color += orange * (glow + (1.0 - smoothstep(0.0, 1.5 * fwidth(p.y), abs(p.y))) * 0.75);
      for (int i = 0; i < ${MAX_DOORS}; i++) {
        if (i >= uCount || level) break;
        vec2 a = uDoors[i].xy; vec2 b = uDoors[i].zw; vec2 ab = b - a; float len = length(ab); vec2 u = ab / len;
        float s = dot(p.xz - a, u); float off = length(p.xz - a - u * s);
        if (off > 0.35) continue;
        float side = max(-s, s - len); float top = height - 2.2; float edge = max(side, top);
        float w = 1.5 * fwidth(edge);
        if (edge < 0.0) color = mix(color, vec3(0.02, 0.02, 0.025), 0.75);
        color = mix(color, orange, (1.0 - smoothstep(w, 2.0 * w, abs(edge))) * 0.95);
      }
      gl_FragColor = vec4(color, uAlpha);
    }`,
};

function gridMaterial(flat, room) {
  const { rect, camera } = room;
  const box = rect && camera
    ? [rect.x - camera.x, -(rect.y + rect.d - camera.y), rect.x + rect.w - camera.x, -(rect.y - camera.y)]
    : [-3, -3, 3, 3];
  const doors = rect && camera ? (flat.doors || []).filter((d) => d.rooms.includes(room.id)).slice(0, MAX_DOORS) : [];
  const segments = Array.from({ length: MAX_DOORS }, (_, i) => {
    const d = doors[i];
    if (!d) return new THREE.Vector4(0, 0, 1, 0);
    const ax = d.wall === "x" ? d.width / 2 : 0, ay = d.wall === "y" ? d.width / 2 : 0;
    return new THREE.Vector4(d.x - ax - camera.x, -(d.y - ay - camera.y), d.x + ax - camera.x, -(d.y + ay - camera.y));
  });
  return new THREE.ShaderMaterial({
    ...gridShader, transparent: true, depthTest: false, depthWrite: false,
    uniforms: {
      uMin: { value: new THREE.Vector3(box[0], -EYE_HEIGHT, box[1]) },
      uMax: { value: new THREE.Vector3(box[2], 1.4, box[3]) },
      uDoors: { value: segments }, uCount: { value: doors.length }, uAlpha: { value: 1 },
    },
  });
}

/**
 * The 360° view itself, without any React in it.
 *
 * @param {HTMLElement} host
 * @param {Object} options
 * @param {Object} options.flat        See lib/viewer/demoFlat.js.
 * @param {string} options.roomId      First room.
 * @param {boolean} options.calm       Reduced motion: short fades, no zoom.
 * @param {Function} options.onFrame   Every frame: {yaw, pitch, fov, hfov, width, height, project}.
 * @param {Function} options.onRoom    Room changed.
 * @param {Function} options.onPicture (roomId, "loading" | "ready" | "missing", pixelWidth)
 * @param {Function} options.onTouch   The person moved the view by hand.
 */
export function createScene(host, { flat, roomId, calm, onFrame, onRoom, onPicture, onTouch }) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, window.matchMedia("(pointer: coarse)").matches ? 1.5 : 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.autoClear = false;
  const canvas = renderer.domElement;
  Object.assign(canvas.style, { display: "block", width: "100%", height: "100%", touchAction: "none" });
  host.appendChild(canvas);

  // Seen from the inside. The quarter turn puts the picture's centre at -z, north.
  const sphere = new THREE.SphereGeometry(500, 96, 64);
  sphere.scale(-1, 1, 1);
  sphere.rotateY(-Math.PI / 2);

  const camera = new THREE.PerspectiveCamera(75, 1, 1, 1100);
  camera.rotation.order = "YXZ";
  const layers = new Map(); // room id -> { scene, grid, picture, shown, state }
  const loader = new THREE.TextureLoader();
  let disposed = false;

  function layerOf(id) {
    if (layers.has(id)) return layers.get(id);
    const room = flat.rooms.find((r) => r.id === id);
    const scene = new THREE.Scene();
    const grid = new THREE.Mesh(sphere, gridMaterial(flat, room));
    scene.add(grid);
    const picture = new THREE.Mesh(sphere, new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthTest: false, depthWrite: false }));
    picture.renderOrder = 1;
    picture.visible = false;
    scene.add(picture);
    const layer = { room, scene, grid, picture, shown: 0, state: "idle", ready: null };
    layers.set(id, layer);
    return layer;
  }

  function load(id) {
    const layer = layerOf(id);
    if (layer.ready) return layer.ready;
    if (!layer.room.panorama) {
      layer.state = "missing";
      onPicture?.(id, "missing");
      layer.ready = Promise.resolve();
      return layer.ready;
    }
    layer.state = "loading";
    onPicture?.(id, "loading");
    layer.ready = loader.loadAsync(layer.room.panorama).then(
      (texture) => {
        if (disposed) return texture.dispose();
        texture.colorSpace = THREE.SRGBColorSpace;
        texture.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
        texture.generateMipmaps = false;
        texture.minFilter = THREE.LinearFilter;
        layer.picture.material.map = texture;
        layer.picture.material.needsUpdate = true;
        layer.picture.visible = true;
        renderer.initTexture(texture); // upload now, not in the middle of a transition
        layer.state = "ready";
        onPicture?.(id, "ready", texture.image.width);
        return schedule();
      },
      () => {
        layer.state = "missing";
        if (!disposed) onPicture?.(id, "missing");
      }
    );
    return layer.ready;
  }

  const size = { w: 1, h: 1 };
  const view = { yaw: 0, pitch: 0, fov: 75 };
  const aim = { yaw: 0, pitch: 0, fov: 75 };
  const spin = { yaw: 0, pitch: 0 };
  let current = roomId, move = null, orbit = false, tilt = null, tiltOffset = 0;

  const start = layerOf(roomId).room.view || { yaw: 0, pitch: 0 };
  Object.assign(aim, start);
  Object.assign(view, start);

  const resize = () => {
    size.w = Math.max(1, host.clientWidth);
    size.h = Math.max(1, host.clientHeight);
    renderer.setSize(size.w, size.h, false);
  };
  resize();
  aim.fov = view.fov = size.w < size.h ? 86 : 75;
  const resizeObserver = new ResizeObserver(() => { resize(); schedule(); });
  resizeObserver.observe(host);

  /* ---- going to another room ---- */
  function preloadFrom(id) {
    portalsOf(flat, layerOf(id).room).forEach((p) => load(p.target.id));
  }
  async function goTo(id, { heading } = {}) {
    if (id === current || move) return;
    const pending = { to: id, waiting: true };
    move = pending;
    // Wait for the picture, but not for long: the grid stands in for it.
    await Promise.race([load(id), new Promise((r) => setTimeout(r, 2500))]);
    if (disposed) return;
    const through = heading !== undefined;
    const arrive = through ? { yaw: heading, pitch: -4 } : layerOf(id).room.view || { yaw: 0, pitch: 0 };
    spin.yaw = spin.pitch = 0;
    Object.assign(pending, {
      waiting: false, started: performance.now(), through,
      from: { ...view }, turn: through ? turnBetween(view.yaw, heading) : 0,
      look: through ? -10 : view.pitch, arrive, fov: aim.fov,
    });
    onRoom?.(id);
    schedule();
  }

  /* ---- dragging, pinching, scrolling ---- */
  const pointers = new Map();
  let pinch = 0;
  const gap = () => { const [a, b] = [...pointers.values()]; return Math.hypot(a.x - b.x, a.y - b.y); };
  const nudge = (yaw, pitch) => {
    if (tilt) tiltOffset += yaw;
    else { aim.yaw += yaw; aim.pitch = clamp(aim.pitch + pitch, -85, 85); }
    schedule();
  };
  const zoom = (amount) => { aim.fov = clamp(aim.fov + amount, 35, 95); onTouch?.(); schedule(); };
  const down = (e) => {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    try { canvas.setPointerCapture(e.pointerId); } catch { /* pointer already gone */ }
    spin.yaw = spin.pitch = 0;
    if (pointers.size === 2) pinch = gap();
    onTouch?.();
  };
  const drag = (e) => {
    const last = pointers.get(e.pointerId);
    if (!last) return;
    const dx = e.clientX - last.x, dy = e.clientY - last.y;
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.size === 2) {
      const now = gap();
      zoom((pinch - now) * 0.12);
      pinch = now;
      return;
    }
    const perPixel = view.fov / size.h;
    nudge(-dx * perPixel, dy * perPixel);
    spin.yaw = spin.yaw * 0.6 - dx * perPixel * 0.4;
    spin.pitch = spin.pitch * 0.6 + dy * perPixel * 0.4;
  };
  const up = (e) => { pointers.delete(e.pointerId); if (calm) spin.yaw = spin.pitch = 0; schedule(); };
  const wheel = (e) => { e.preventDefault(); zoom(clamp(e.deltaY, -120, 120) * 0.045); };
  canvas.addEventListener("pointerdown", down);
  canvas.addEventListener("pointermove", drag);
  canvas.addEventListener("pointerup", up);
  canvas.addEventListener("pointercancel", up);
  canvas.addEventListener("wheel", wheel, { passive: false });

  /* ---- drawing ---- */
  const point = new THREE.Vector3();
  const focal = () => size.h / 2 / Math.tan((view.fov * RAD) / 2);
  const project = (yaw, pitch) => {
    const y = yaw * RAD, p = pitch * RAD;
    point.set(Math.cos(p) * Math.sin(y), Math.sin(p), -Math.cos(p) * Math.cos(y)).applyMatrix4(camera.matrixWorldInverse);
    if (point.z > -0.08) return null;
    return { x: size.w / 2 + (point.x / -point.z) * focal(), y: size.h / 2 - (point.y / -point.z) * focal() };
  };
  const setCamera = (yaw, pitch, fov) => {
    camera.fov = fov;
    camera.aspect = size.w / size.h;
    camera.rotation.set(pitch * RAD, -yaw * RAD, 0);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
  };
  const drawLayer = (layer, alpha, dt) => {
    if (layer.state === "ready") layer.shown = Math.min(1, layer.shown + dt / 0.5);
    // A room that is ready when you walk in is simply there; only late pictures fade in over the grid.
    if (layer.state === "ready" && move && !move.waiting && layer.room.id === move.to) layer.shown = 1;
    const shown = layer.shown;
    layer.grid.visible = shown < 1;
    layer.grid.material.uniforms.uAlpha.value = alpha;
    layer.picture.material.opacity = shown * alpha;
    renderer.render(layer.scene, camera);
  };

  let frame = 0, last = 0, blur = -1;
  const setBlur = (px) => {
    const value = Math.round(px * 2) / 2;
    if (value !== blur) { blur = value; canvas.style.filter = value ? `blur(${value}px)` : ""; }
  };
  function draw(time) {
    frame = 0;
    const dt = Math.min(0.05, last ? (time - last) / 1000 : 0.016);
    last = time;
    renderer.clear();

    const t = move && !move.waiting ? clamp((time - move.started) / (calm ? 250 : TRANSITION_MS), 0, 1) : 0;
    if (move && !move.waiting && t < 1) {
      const e = easeStep(t);
      const fade = clamp((t - 0.25) / 0.75, 0, 1);
      // Leaving: turn to the doorway and zoom in.
      view.yaw = move.from.yaw + move.turn * e;
      view.pitch = move.from.pitch + (move.look - move.from.pitch) * (move.through ? e : 0);
      view.fov = calm ? move.from.fov : move.from.fov * (1 - 0.45 * e);
      setCamera(view.yaw, view.pitch, view.fov);
      drawLayer(layerOf(current), 1, dt);
      // Arriving: the next room starts a little wide and settles.
      const wide = calm ? 1 : 1 + 0.22 * (1 - e);
      view.yaw = move.arrive.yaw; view.pitch = move.arrive.pitch; view.fov = Math.min(110, move.fov * wide);
      setCamera(view.yaw, view.pitch, view.fov);
      drawLayer(layerOf(move.to), fade, dt);
      setBlur(calm ? 0 : Math.sin(Math.PI * Math.min(1, t * 1.15)) * 5);
    } else {
      if (move && !move.waiting) {
        current = move.to;
        Object.assign(aim, move.arrive, { fov: move.fov });
        Object.assign(view, aim);
        if (tilt) tiltOffset = turnBetween(tilt().yaw, move.arrive.yaw);
        move = null;
        setBlur(0);
        load(current).then(() => !disposed && preloadFrom(current));
      }
      if (tilt) {
        const reading = tilt();
        aim.yaw = view.yaw + turnBetween(view.yaw, reading.yaw + tiltOffset);
        aim.pitch = clamp(reading.pitch, -85, 85);
      } else if (!pointers.size) {
        if (Math.abs(spin.yaw) + Math.abs(spin.pitch) > 0.002) {
          const keep = Math.exp(-dt * 4.5);
          nudge(spin.yaw * dt * 60, spin.pitch * dt * 60); // asks for the next frame, so only while it still coasts
          spin.yaw *= keep; spin.pitch *= keep;
        } else spin.yaw = spin.pitch = 0;
        if (orbit) { aim.yaw += dt * 4; aim.pitch += (-4 - aim.pitch) * dt * 0.5; }
      }
      const follow = calm ? 1 : 1 - Math.exp(-dt * 14);
      view.yaw += (aim.yaw - view.yaw) * follow;
      view.pitch += (aim.pitch - view.pitch) * follow;
      view.fov += (aim.fov - view.fov) * follow;
      setCamera(view.yaw, view.pitch, view.fov);
      drawLayer(layerOf(current), 1, dt);
    }
    const hfov = (2 * Math.atan(Math.tan((view.fov * RAD) / 2) * (size.w / size.h))) / RAD;
    onFrame?.({ ...view, hfov, width: size.w, height: size.h, focal: focal(), project, moving: Boolean(move && !move.waiting) });
    // Rest when nothing moves, so a phone left open on a tour stays cool.
    const fading = [...layers.values()].some((l) => l.state === "ready" && l.shown < 1 && l.room.id === current);
    const settling = Math.abs(aim.yaw - view.yaw) + Math.abs(aim.pitch - view.pitch) + Math.abs(aim.fov - view.fov) > 0.01 || Math.abs(spin.yaw) + Math.abs(spin.pitch) > 0.002;
    if (move || tilt || orbit || fading || settling || pointers.size) schedule();
  }
  const schedule = () => { if (!frame && !disposed && !document.hidden) frame = requestAnimationFrame(draw); };
  const wake = () => { last = 0; schedule(); };
  document.addEventListener("visibilitychange", wake);

  load(roomId).then(() => !disposed && preloadFrom(roomId));
  schedule();

  return {
    goTo,
    zoom,
    nudge: (yaw, pitch) => { nudge(yaw, pitch); onTouch?.(); },
    setOrbit: (on) => { orbit = on; schedule(); },
    /** read() returns the phone's {yaw, pitch}; null switches back to dragging. */
    setTilt: (read) => {
      if (read) tiltOffset = turnBetween(read().yaw, view.yaw);
      tilt = read;
      schedule();
    },
    dispose() {
      disposed = true;
      cancelAnimationFrame(frame);
      resizeObserver.disconnect();
      document.removeEventListener("visibilitychange", wake);
      layers.forEach((l) => { l.picture.material.map?.dispose(); l.picture.material.dispose(); l.grid.material.dispose(); });
      sphere.dispose();
      renderer.dispose();
      canvas.remove();
    },
  };
}

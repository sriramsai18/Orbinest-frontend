"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import * as THREE from "three";
import {
  clamp,
  pointToSpherical,
  shortestYawDelta,
  sphericalToCartesian,
} from "@/lib/threeUtils";

const DRAG_SENSITIVITY = 0.15;
const WHEEL_ZOOM_SENSITIVITY = 0.05;
const PINCH_ZOOM_SENSITIVITY = 0.15;
const MOMENTUM_EPSILON = 0.001;
const FLY_TO_EASE = 0.09;
const SPHERE_RADIUS = 500;

const _scratchVec = new THREE.Vector3();
const _scratchView = new THREE.Vector3();
const _scratchNDC = new THREE.Vector3();

export function usePanoramaEngine({
  containerRef,
  panoramaUrl,
  previewUrl,
  initialFov = 75,
  minFov = 30,
  maxFov = 100,
  dampingFactor = 0.88,
  minPitch = -85,
  maxPitch = 85,
  initialYaw = 0,
  initialPitch = 0,
}) {
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState(null);
  const [isRecovering, setIsRecovering] = useState(false);

  const sceneRef = useRef(null);
  const cameraRef = useRef(null);
  const rendererRef = useRef(null);
  const sphereRef = useRef(null);
  const raycasterRef = useRef(null);

  const rafRef = useRef(null);
  const sizeRef = useRef({ width: 0, height: 0 });
  const frameListenersRef = useRef(new Set());

  const lonRef = useRef(initialYaw);
  const latRef = useRef(clamp(initialPitch, minPitch, maxPitch));
  const velocityRef = useRef({ x: 0, y: 0 });
  const isDraggingRef = useRef(false);
  const lastPointerRef = useRef({ x: 0, y: 0 });
  const activePointersRef = useRef(new Map());
  const pinchStartDistRef = useRef(null);
  const flyTargetRef = useRef(null);
  const wakeRef = useRef(() => {}); // draws the next frame; nothing is drawn while nothing moves

  const subscribeFrame = useCallback((callback) => {
    frameListenersRef.current.add(callback);
    wakeRef.current();
    return () => frameListenersRef.current.delete(callback);
  }, []);

  const project = useCallback((pitch, yaw) => {
    const camera = cameraRef.current;
    const { width, height } = sizeRef.current;
    if (!camera || width === 0 || height === 0) return { x: 0, y: 0, visible: false };
    const point = sphericalToCartesian(pitch, yaw, SPHERE_RADIUS);
    const viewSpace = point.clone().applyMatrix4(camera.matrixWorldInverse);
    const behindCamera = viewSpace.z > 0;
    const ndc = point.clone().project(camera);
    const x = (ndc.x * 0.5 + 0.5) * width;
    const y = (-ndc.y * 0.5 + 0.5) * height;
    const withinFrustum = ndc.x >= -1 && ndc.x <= 1 && ndc.y >= -1 && ndc.y <= 1;
    return { x, y, visible: !behindCamera && withinFrustum };
  }, []);

  const raycastAtClient = useCallback((clientX, clientY) => {
    const camera = cameraRef.current;
    const renderer = rendererRef.current;
    const sphere = sphereRef.current;
    const raycaster = raycasterRef.current;
    if (!camera || !renderer || !sphere || !raycaster) return null;
    const rect = renderer.domElement.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return null;
    const ndc = new THREE.Vector2(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1
    );
    raycaster.setFromCamera(ndc, camera);
    // An exact sphere. Testing the mesh misses taps that fall on an edge between two triangles.
    const point = raycaster.ray.intersectSphere(new THREE.Sphere(sphere.position, sphere.geometry.parameters.radius), new THREE.Vector3());
    if (!point) return null;
    const { pitch, yaw } = pointToSpherical(point);
    return { pitch, yaw, point };
  }, []);

  const focusOn = useCallback((pitch, yaw) => {
    flyTargetRef.current = { pitch: clamp(pitch, minPitch, maxPitch), yaw };
    wakeRef.current();
  }, [minPitch, maxPitch]);

  const setView = useCallback((pitch, yaw) => {
    flyTargetRef.current = null;
    latRef.current = clamp(pitch, minPitch, maxPitch);
    lonRef.current = yaw;
    velocityRef.current = { x: 0, y: 0 };
    wakeRef.current();
  }, [minPitch, maxPitch]);

  const zoomBy = useCallback((delta) => {
    const camera = cameraRef.current;
    if (!camera) return;
    camera.fov = clamp(camera.fov + delta, minFov, maxFov);
    camera.updateProjectionMatrix();
    wakeRef.current();
  }, [minFov, maxFov]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container || !panoramaUrl) return undefined;

    let disposed = false;
    setIsLoading(true);
    setError(null);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(
      initialFov,
      Math.max(container.clientWidth, 1) / Math.max(container.clientHeight, 1),
      0.1,
      1100
    );
    camera.position.set(0, 0, 0);

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, window.matchMedia("(pointer: coarse)").matches ? 1.5 : 2));
    renderer.setSize(container.clientWidth, container.clientHeight);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.NoToneMapping;
    container.appendChild(renderer.domElement);
    renderer.domElement.style.touchAction = "none";
    renderer.domElement.style.cursor = "grab";
    renderer.domElement.style.outline = "none";

    const geometry = new THREE.SphereGeometry(SPHERE_RADIUS, 128, 64);
    geometry.scale(-1, 1, 1);

    const material = new THREE.MeshBasicMaterial({ color: 0x111111 });
    exactPicture(material);
    const sphere = new THREE.Mesh(geometry, material);
    scene.add(sphere);

    sceneRef.current = scene;
    cameraRef.current = camera;
    rendererRef.current = renderer;
    sphereRef.current = sphere;
    raycasterRef.current = new THREE.Raycaster();
    sizeRef.current = { width: container.clientWidth, height: container.clientHeight };

    const loader = new THREE.TextureLoader();
    loader.crossOrigin = "anonymous";
    let texture = null;

    function applyTextureSettings(tex) {
      tex.colorSpace = THREE.SRGBColorSpace;

      // Enabled Mipmaps and Trilinear filtering. This stops the GPU from 
      // aggressively blurring the image and prevents aliasing shimmer.
      tex.generateMipmaps = true;
      tex.wrapS = THREE.RepeatWrapping; // the left and right edge are the same place
      tex.minFilter = THREE.LinearMipmapLinearFilter;
      tex.magFilter = THREE.LinearFilter;

      tex.needsUpdate = true;
    }

    let sharp = false;
    function startTextureLoad(url, full) {
      loader.load(
        url,
        (loaded) => {
          if (disposed || (sharp && !full)) return loaded.dispose();
          sharp ||= full;
          applyTextureSettings(loaded);
          texture?.dispose();
          texture = loaded;
          material.map = loaded;
          material.color.set(0xffffff);
          material.needsUpdate = true;
          setIsLoading(false);
          return wake();
        },
        undefined,
        () => {
          if (disposed || !full) return;
          setError("The panorama did not load. Check your connection and try again.");
          setIsLoading(false);
        }
      );
    }

    // The small picture first, so there is something to look at, then the sharp one.
    if (previewUrl) startTextureLoad(previewUrl, false);
    startTextureLoad(panoramaUrl, true);


    let movedAt = 0; // a finger that rests before it lets go does not throw the view
    function handlePointerDown(event) {
      activePointersRef.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
      renderer.domElement.setPointerCapture?.(event.pointerId);
      if (activePointersRef.current.size === 1) {
        isDraggingRef.current = true;
        flyTargetRef.current = null;
        lastPointerRef.current = { x: event.clientX, y: event.clientY };
        velocityRef.current = { x: 0, y: 0 };
        renderer.domElement.style.cursor = "grabbing";
      } else if (activePointersRef.current.size === 2) {
        pinchStartDistRef.current = getPinchDistance();
      }
    }

    function handlePointerMove(event) {
      if (!activePointersRef.current.has(event.pointerId)) return;
      activePointersRef.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
      if (activePointersRef.current.size === 2) {
        const dist = getPinchDistance();
        if (pinchStartDistRef.current != null && dist != null) {
          const delta = dist - pinchStartDistRef.current;
          applyFovDelta(-delta * PINCH_ZOOM_SENSITIVITY);
          pinchStartDistRef.current = dist;
        }
        return;
      }
      if (!isDraggingRef.current) return;
      const dx = event.clientX - lastPointerRef.current.x;
      const dy = event.clientY - lastPointerRef.current.y;
      lastPointerRef.current = { x: event.clientX, y: event.clientY };
      const dLon = -dx * DRAG_SENSITIVITY;
      const dLat = dy * DRAG_SENSITIVITY;
      lonRef.current += dLon;
      latRef.current = clamp(latRef.current + dLat, minPitch, maxPitch);
      velocityRef.current = { x: -dLon, y: dLat }; // animate() subtracts x and adds y
      movedAt = performance.now();
      wake();
    }

    function endPointer(event) {
      activePointersRef.current.delete(event.pointerId);
      renderer.domElement.releasePointerCapture?.(event.pointerId);
      if (activePointersRef.current.size < 2) pinchStartDistRef.current = null;
      if (activePointersRef.current.size === 0) {
        isDraggingRef.current = false;
        if (performance.now() - movedAt > 90) velocityRef.current = { x: 0, y: 0 };
        renderer.domElement.style.cursor = "grab";
        wake();
      }
    }

    function getPinchDistance() {
      const points = Array.from(activePointersRef.current.values());
      if (points.length < 2) return null;
      const [a, b] = points;
      return Math.hypot(a.x - b.x, a.y - b.y);
    }

    function applyFovDelta(delta) {
      const cam = cameraRef.current;
      if (!cam) return;
      cam.fov = clamp(cam.fov + delta, minFov, maxFov);
      cam.updateProjectionMatrix();
      wake();
    }

    function handleWheel(event) {
      event.preventDefault();
      applyFovDelta(event.deltaY * WHEEL_ZOOM_SENSITIVITY);
    }

    const dom = renderer.domElement;
    dom.addEventListener("pointerdown", handlePointerDown);
    dom.addEventListener("pointermove", handlePointerMove);
    dom.addEventListener("pointerup", endPointer);
    dom.addEventListener("pointercancel", endPointer);
    dom.addEventListener("pointerleave", endPointer);
    dom.addEventListener("wheel", handleWheel, { passive: false });

    function animate() {
      rafRef.current = 0;
      let moving = Boolean(flyTargetRef.current);
      if (flyTargetRef.current) {
        const target = flyTargetRef.current;
        const yawDelta = shortestYawDelta(lonRef.current, target.yaw);
        const pitchDelta = target.pitch - latRef.current;
        lonRef.current += yawDelta * FLY_TO_EASE;
        latRef.current = clamp(latRef.current + pitchDelta * FLY_TO_EASE, minPitch, maxPitch);
        if (Math.abs(yawDelta) < 0.05 && Math.abs(pitchDelta) < 0.05) {
          latRef.current = target.pitch;
          lonRef.current = target.yaw;
          flyTargetRef.current = null;
        }
      } else if (!isDraggingRef.current) {
        const v = velocityRef.current;
        if (Math.abs(v.x) > MOMENTUM_EPSILON || Math.abs(v.y) > MOMENTUM_EPSILON) {
          lonRef.current -= v.x;
          latRef.current = clamp(latRef.current + v.y, minPitch, maxPitch);
          v.x *= dampingFactor;
          v.y *= dampingFactor;
          moving = true;
        } else {
          v.x = 0; v.y = 0;
        }
      }
      lonRef.current = ((lonRef.current + 180) % 360 + 360) % 360 - 180;
      const targetPos = sphericalToCartesian(latRef.current, lonRef.current, SPHERE_RADIUS);
      camera.lookAt(targetPos);
      renderer.render(scene, camera);
      frameListenersRef.current.forEach((cb) => cb());
      if (moving) wake();
    }
    function wake() {
      if (!disposed && !rafRef.current) rafRef.current = requestAnimationFrame(animate);
    }
    wakeRef.current = wake;
    wake();

    const resizeObserver = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry) return;
      const { width, height } = entry.contentRect;
      if (width === 0 || height === 0) return;
      sizeRef.current = { width, height };
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      renderer.setSize(width, height);
      wake();
    });
    resizeObserver.observe(container);

    return () => {
      disposed = true;
      cancelAnimationFrame(rafRef.current);
      rafRef.current = 0;
      wakeRef.current = () => {};
      resizeObserver.disconnect();
      dom.removeEventListener("pointerdown", handlePointerDown);
      dom.removeEventListener("pointermove", handlePointerMove);
      dom.removeEventListener("pointerup", endPointer);
      dom.removeEventListener("pointercancel", endPointer);
      dom.removeEventListener("pointerleave", endPointer);
      dom.removeEventListener("wheel", handleWheel);
      geometry.dispose();
      material.dispose();
      if (texture) texture.dispose();
      renderer.dispose();
      if (renderer.domElement.parentElement === container) {
        container.removeChild(renderer.domElement);
      }
      sceneRef.current = null;
      cameraRef.current = null;
      rendererRef.current = null;
      sphereRef.current = null;
      raycasterRef.current = null;
      frameListenersRef.current.clear();
    };
    // The other options are only read once, when the room opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [containerRef, panoramaUrl, previewUrl]);

  const redraw = useCallback(() => wakeRef.current(), []);

  return {
    isLoading,
    error,
    isRecovering,
    cameraRef,
    sceneRef,
    rendererRef,
    sphereRef,
    subscribeFrame,
    redraw,
    project,
    raycastAtClient,
    focusOn,
    setView,
    zoomBy,
  };
}

/**
 * Looks up the picture for every pixel by its own direction. Left alone, the
 * sphere stretches the picture across flat triangles, and that kinks straight
 * lines near the floor and the ceiling.
 */
function exactPicture(material) {
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vLook;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvLook = position;");
    shader.fragmentShader = shader.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec3 vLook;").replace("#include <map_fragment>", `
      #ifdef USE_MAP
        vec3 look = normalize(vLook);
        vec2 place = vec2(atan(look.z, look.x) / 6.28318530718, 0.5 + asin(clamp(look.y, -1.0, 1.0)) / 3.14159265359);
        float texels = max(length(dFdx(look)), length(dFdy(look))) * float(textureSize(map, 0).y) / 3.14159265359;
        diffuseColor *= textureLod(map, place, max(0.0, log2(texels)));
      #endif`);
  };
}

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

  const subscribeFrame = useCallback((callback) => {
    frameListenersRef.current.add(callback);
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
    const hits = raycaster.intersectObject(sphere, false);
    if (!hits.length) return null;
    const point = hits[0].point.clone();
    const { pitch, yaw } = pointToSpherical(point);
    return { pitch, yaw, point };
  }, []);

  const focusOn = useCallback((pitch, yaw) => {
    flyTargetRef.current = { pitch: clamp(pitch, minPitch, maxPitch), yaw };
  }, [minPitch, maxPitch]);

  const setView = useCallback((pitch, yaw) => {
    flyTargetRef.current = null;
    latRef.current = clamp(pitch, minPitch, maxPitch);
    lonRef.current = yaw;
    velocityRef.current = { x: 0, y: 0 };
  }, [minPitch, maxPitch]);

  const zoomBy = useCallback((delta) => {
    const camera = cameraRef.current;
    if (!camera) return;
    camera.fov = clamp(camera.fov + delta, minFov, maxFov);
    camera.updateProjectionMatrix();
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
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(container.clientWidth, container.clientHeight);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.NoToneMapping;
    container.appendChild(renderer.domElement);
    renderer.domElement.style.touchAction = "none";
    renderer.domElement.style.cursor = "grab";
    renderer.domElement.style.outline = "none";

    // FIX: Increased segments to 256x256 to prevent low-poly distortion on zoom
    const geometry = new THREE.SphereGeometry(SPHERE_RADIUS, 256, 256);
    geometry.scale(-1, 1, 1);

    const material = new THREE.MeshBasicMaterial({ color: 0x111111 });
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

      // FIX: Enabled Mipmaps and Trilinear filtering. This stops the GPU from 
      // aggressively blurring the image and prevents aliasing shimmer.
      tex.generateMipmaps = true;
      tex.minFilter = THREE.LinearMipmapLinearFilter;
      tex.magFilter = THREE.LinearFilter;

      // FIX: Enabled Anisotropic Filtering. This makes floors and walls sharp 
      // when viewed at a grazing angle.
      tex.anisotropy = renderer.capabilities.getMaxAnisotropy();

      tex.needsUpdate = true;
    }

    function startTextureLoad(url) {
      loader.load(
        url,
        (loadedTexture) => {
          if (disposed) {
            loadedTexture.dispose();
            return;
          }
          applyTextureSettings(loadedTexture);
          material.map = loadedTexture;
          material.color.set(0xffffff);
          material.needsUpdate = true;
          texture = loadedTexture;
          setIsLoading(false);
        },
        undefined,
        (err) => {
          if (disposed) return;
          setError("Failed to load the panorama image.");
          setIsLoading(false);
        }
      );
    }

    async function preflightUrl(url) {
      try {
        const res = await fetch(url, { method: "GET", mode: "cors", credentials: "omit", cache: "no-store" });
        if (res.ok) {
          const ct = res.headers.get("content-type") || "";
          if (!ct.startsWith("image/")) return `URL returned HTTP 200 but content-type was "${ct}".`;
          return null;
        }
        return `Storage returned HTTP ${res.status}`;
      } catch (err) {
        return `Network or CORS error: ${err?.message || String(err)}`;
      }
    }

    async function loadTexture(url) {
      const preflightError = await preflightUrl(url);
      if (disposed) return;
      if (preflightError) {
        setError(preflightError);
        setIsLoading(false);
        return;
      }
      startTextureLoad(url);
    }

    loadTexture(panoramaUrl);

    // Pointer interactions (unchanged)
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
      velocityRef.current = { x: -dLon, y: -dLat };
    }

    function endPointer(event) {
      activePointersRef.current.delete(event.pointerId);
      renderer.domElement.releasePointerCapture?.(event.pointerId);
      if (activePointersRef.current.size < 2) pinchStartDistRef.current = null;
      if (activePointersRef.current.size === 0) {
        isDraggingRef.current = false;
        renderer.domElement.style.cursor = "grab";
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
      rafRef.current = requestAnimationFrame(animate);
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
        } else {
          v.x = 0; v.y = 0;
        }
      }
      lonRef.current = ((lonRef.current + 180) % 360 + 360) % 360 - 180;
      const targetPos = sphericalToCartesian(latRef.current, lonRef.current, SPHERE_RADIUS);
      camera.lookAt(targetPos);
      renderer.render(scene, camera);
      frameListenersRef.current.forEach((cb) => cb());
    }
    animate();

    const resizeObserver = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry) return;
      const { width, height } = entry.contentRect;
      if (width === 0 || height === 0) return;
      sizeRef.current = { width, height };
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      renderer.setSize(width, height);
    });
    resizeObserver.observe(container);

    return () => {
      disposed = true;
      cancelAnimationFrame(rafRef.current);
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
  }, [containerRef, panoramaUrl]);

  return {
    isLoading,
    error,
    isRecovering,
    cameraRef,
    sceneRef,
    rendererRef,
    sphereRef,
    subscribeFrame,
    project,
    raycastAtClient,
    focusOn,
    setView,
    zoomBy,
  };
}
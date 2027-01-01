"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Maximize2, Minimize2, MoveHorizontal } from "lucide-react";
import { usePanoramaEngine } from "@/hooks/usePanoramaEngine.js";
import { cn } from "@/lib/utils";

/**
 * BeforeAfterViewer
 * -----------------
 * A split-view panorama viewer for before/after comparison.
 * Uses scissor-based rendering to show two panoramas side by side.
 * Camera rotation is synchronized between both views.
 *
 * Use cases:
 * - Renovation before/after
 * - Construction progress
 * - Staging comparison
 *
 * @param {Object} props
 * @param {string} props.beforeUrl - URL of the "before" panorama
 * @param {string} props.afterUrl - URL of the "after" panorama
 * @param {string} props.beforeLabel - Label for before image
 * @param {string} props.afterLabel - Label for after image
 * @param {Object} props.initialView - { pitch, yaw, fov } initial view
 * @param {string} [props.className]
 */
export default function BeforeAfterViewer({
  beforeUrl,
  afterUrl,
  beforeLabel = "Before",
  afterLabel = "After",
  initialView = { yaw: 0, pitch: 0, fov: 75 },
  className,
}) {
  const containerRef = useRef(null);
  const canvasRef = useRef(null);

  const [splitPosition, setSplitPosition] = useState(50); // Percentage (0-100)
  const [isDragging, setIsDragging] = useState(false);
  const [viewMode, setViewMode] = useState("split"); // "split" | "before" | "after" | "slider"

  const { isLoading, error, subscribeFrame, project, focusOn, zoomBy } =
    usePanoramaEngine({
      containerRef,
      panoramaUrl: beforeUrl,
      initialFov: initialView.fov || 75,
      initialYaw: initialView.yaw || 0,
      initialPitch: initialView.pitch || 0,
    });

  // Sync camera between both views - handled by usePanoramaEngine

  const handlePointerDown = useCallback((e) => {
    if (viewMode !== "slider") return;
    setIsDragging(true);
    e.preventDefault();
  }, [viewMode]);

  const handlePointerMove = useCallback((e) => {
    if (!isDragging || !containerRef.current) return;

    const rect = containerRef.current.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const percentage = Math.max(0, Math.min(100, (x / rect.width) * 100));
    setSplitPosition(percentage);
  }, [isDragging]);

  const handlePointerUp = useCallback(() => {
    setIsDragging(false);
  }, []);

  useEffect(() => {
    if (isDragging) {
      window.addEventListener("pointermove", handlePointerMove);
      window.addEventListener("pointerup", handlePointerUp);
    }
    return () => {
      window.removeEventListener("pointermove", handlePointerMove);
      window.removeEventListener("pointerup", handlePointerUp);
    };
  }, [isDragging, handlePointerMove, handlePointerUp]);

  return (
    <div
      ref={containerRef}
      className={cn(
        "relative h-full w-full select-none overflow-hidden bg-black",
        className
      )}
      onPointerDown={handlePointerDown}
    >
      {/* Before Panoramas */}
      <div
        className={cn(
          "absolute inset-0 transition-opacity duration-200",
          viewMode === "after" ? "opacity-0" : "opacity-100"
        )}
      >
        <PanoramaCanvas
          url={beforeUrl}
          initialView={initialView}
          showOnly={viewMode === "before"}
        />
      </div>

      {/* After Panorama */}
      <div
        className={cn(
          "absolute inset-0 transition-opacity duration-200",
          viewMode === "before" ? "opacity-0" : "opacity-100"
        )}
        style={{
          clipPath: viewMode === "slider"
            ? `inset(0 0 0 ${splitPosition}%)`
            : undefined,
        }}
      >
        <PanoramaCanvas
          url={afterUrl}
          initialView={initialView}
          showOnly={viewMode === "after"}
        />
      </div>

      {/* Split Line / Slider Handle */}
      {viewMode === "slider" && (
        <div
          className="absolute inset-y-0 z-10"
          style={{ left: `${splitPosition}%` }}
        >
          <div className="absolute inset-y-0 -ml-px w-0.5 bg-white" />
          <div
            className={cn(
              "absolute top-1/2 -left-6 flex h-12 w-12 -translate-y-1/2 cursor-ew-resize items-center justify-center rounded-full border-2 border-white bg-black/60 backdrop-blur-md transition-transform hover:scale-110",
              isDragging && "scale-110"
            )}
          >
            <MoveHorizontal className="h-5 w-5 text-white" />
          </div>
        </div>
      )}

      {/* View Mode Controls */}
      <div className="absolute bottom-4 left-1/2 z-20 flex -translate-x-1/2 items-center gap-1 rounded-full border border-white/10 bg-black/60 p-1 backdrop-blur-md">
        <button
          type="button"
          onClick={() => setViewMode("before")}
          className={cn(
            "rounded-full px-3 py-1.5 text-xs font-medium transition-colors",
            viewMode === "before"
              ? "bg-white text-black"
              : "text-white/70 hover:text-white"
          )}
        >
          {beforeLabel}
        </button>
        <button
          type="button"
          onClick={() => setViewMode("split")}
          className={cn(
            "rounded-full px-3 py-1.5 text-xs font-medium transition-colors",
            viewMode === "split"
              ? "bg-white text-black"
              : "text-white/70 hover:text-white"
          )}
        >
          Split
        </button>
        <button
          type="button"
          onClick={() => setViewMode("slider")}
          className={cn(
            "rounded-full px-3 py-1.5 text-xs font-medium transition-colors",
            viewMode === "slider"
              ? "bg-white text-black"
              : "text-white/70 hover:text-white"
          )}
        >
          <MoveHorizontal className="mr-1 inline h-3 w-3" />
          Slider
        </button>
        <button
          type="button"
          onClick={() => setViewMode("after")}
          className={cn(
            "rounded-full px-3 py-1.5 text-xs font-medium transition-colors",
            viewMode === "after"
              ? "bg-white text-black"
              : "text-white/70 hover:text-white"
          )}
        >
          {afterLabel}
        </button>
      </div>

      {/* Loading State */}
      {isLoading && (
        <div className="absolute inset-0 z-30 flex items-center justify-center bg-black/50">
          <div className="text-sm text-white/70">Loading panoramas...</div>
        </div>
      )}

      {/* Error State */}
      {error && (
        <div className="absolute inset-0 z-30 flex items-center justify-center bg-black/50">
          <div className="text-sm text-red-400">{error}</div>
        </div>
      )}
    </div>
  );
}

/**
 * PanoramaCanvas
 * --------------
 * A simplified panorama canvas for the comparison viewer.
 */
function PanoramaCanvas({ url, initialView, showOnly = false }) {
  const canvasRef = useRef(null);
  const engine = usePanoramaEngine({
    containerRef: canvasRef,
    panoramaUrl: url,
    initialFov: initialView.fov || 75,
    initialYaw: initialView.yaw || 0,
    initialPitch: initialView.pitch || 0,
  });

  return (
    <div
      ref={canvasRef}
      className="absolute inset-0 h-full w-full"
    />
  );
}

/**
 * ComparisonSlider
 * ---------------
 * A draggable slider component for before/after comparisons.
 * Can be used standalone or with the BeforeAfterViewer.
 *
 * @param {Object} props
 * @param {React.ReactNode} props.before - Before content
 * @param {React.ReactNode} props.after - After content
 * @param {number} [props.position=50] - Initial position (0-100)
 * @param {Function} [props.onChange] - Callback when position changes
 */
export function ComparisonSlider({
  before,
  after,
  position = 50,
  onChange,
}) {
  const containerRef = useRef(null);
  const [isDragging, setIsDragging] = useState(false);
  const [currentPos, setCurrentPos] = useState(position);

  const handlePointerDown = useCallback((e) => {
    setIsDragging(true);
    e.preventDefault();
  }, []);

  const handlePointerMove = useCallback((e) => {
    if (!isDragging || !containerRef.current) return;

    const rect = containerRef.current.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const percentage = Math.max(0, Math.min(100, (x / rect.width) * 100));
    setCurrentPos(percentage);
    onChange?.(percentage);
  }, [isDragging, onChange]);

  const handlePointerUp = useCallback(() => {
    setIsDragging(false);
  }, []);

  useEffect(() => {
    if (isDragging) {
      window.addEventListener("pointermove", handlePointerMove);
      window.addEventListener("pointerup", handlePointerUp);
    }
    return () => {
      window.removeEventListener("pointermove", handlePointerMove);
      window.removeEventListener("pointerup", handlePointerUp);
    };
  }, [isDragging, handlePointerMove, handlePointerUp]);

  return (
    <div
      ref={containerRef}
      className="relative h-full w-full select-none overflow-hidden"
      onPointerDown={handlePointerDown}
    >
      {/* After (full width, behind) */}
      <div className="absolute inset-0 h-full w-full">
        {after}
      </div>

      {/* Before (clipped) */}
      <div
        className="absolute inset-0 h-full overflow-hidden"
        style={{ width: `${currentPos}%` }}
      >
        {before}
      </div>

      {/* Slider Handle */}
      <div
        className="absolute inset-y-0"
        style={{ left: `${currentPos}%` }}
      >
        <div className="absolute inset-y-0 -ml-px w-0.5 bg-white" />
        <div
          className={cn(
            "absolute top-1/2 -left-6 flex h-10 w-10 -translate-y-1/2 cursor-ew-resize items-center justify-center rounded-full border-2 border-white bg-black/60 shadow-lg transition-transform hover:scale-105",
            isDragging && "scale-105"
          )}
        >
          <MoveHorizontal className="h-4 w-4 text-white" />
        </div>
      </div>
    </div>
  );
}

export default BeforeAfterViewer;

"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Map as MapIcon, MapPin, Maximize2, Minimize2, X } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * FloorplanOverlay
 * ---------------
 * An interactive floorplan mini-map overlay for the panorama viewer.
 * Shows the current room highlighted and allows navigation between rooms.
 *
 * @param {Object} props
 * @param {string} props.svgContent - SVG content of the floorplan
 * @param {string} props.currentRoomId - ID of the currently viewed room
 * @param {Array<{id: string, name: string, pitch: number, yaw: number}>} props.rooms - Room data with navigation targets
 * @param {Function} props.onRoomSelect - Callback when a room is clicked
 * @param {boolean} [props.isOpen=true] - Whether the overlay is visible
 * @param {Function} [props.onToggle] - Callback to toggle the overlay
 */
export default function FloorplanOverlay({
  svgContent,
  currentRoomId,
  rooms = [],
  onRoomSelect,
  isOpen = true,
  onToggle,
}) {
  const [isExpanded, setIsExpanded] = useState(false);
  const svgRef = useRef(null);

  // Parse SVG content and add click handlers & active styling
  useEffect(() => {
    if (!svgRef.current || !svgContent) return undefined;

    const svg = svgRef.current;
    svg.style.pointerEvents = "auto";

    const handlers = new Map();
    const roomElements = svg.querySelectorAll("[data-room-id]");

    roomElements.forEach((el) => {
      const roomId = el.getAttribute("data-room-id");
      if (roomId) {
        el.style.cursor = "pointer";

        const floorRect = el.querySelector(".room-floor") || el;
        const pinCircle = el.querySelector(".room-pin-circle");

        // Set active highlight state
        if (roomId === currentRoomId) {
          if (floorRect) {
            floorRect.setAttribute("fill", "rgba(185, 151, 91, 0.35)");
            floorRect.setAttribute("stroke", "#E2C37E");
            floorRect.setAttribute("stroke-width", "2.5");
          }
          if (pinCircle) {
            pinCircle.setAttribute("fill", "#B9975B");
            pinCircle.setAttribute("r", "8");
          }
        }

        const handler = (e) => {
          e.stopPropagation();
          onRoomSelect?.(roomId);
        };

        el.addEventListener("click", handler);
        handlers.set(el, handler);
      }
    });

    return () => {
      handlers.forEach((handler, el) => {
        el.removeEventListener("click", handler);
      });
      handlers.clear();
    };
  }, [svgContent, currentRoomId, onRoomSelect]);

  const handleRoomClick = useCallback((roomId) => {
    onRoomSelect?.(roomId);
  }, [onRoomSelect]);

  if (!isOpen) {
    return (
      <button
        type="button"
        onClick={onToggle}
        className="absolute bottom-6 left-6 z-30 flex h-11 w-11 items-center justify-center rounded-full border border-white/20 bg-black/75 text-white backdrop-blur-md shadow-xl transition-all hover:bg-black hover:scale-105 active:scale-95"
        aria-label="Show floorplan mini-map"
      >
        <MapIcon className="h-5 w-5 text-[#B9975B]" />
      </button>
    );
  }

  return (
    <div
      className={cn(
        "absolute z-30 transition-all duration-300 pointer-events-auto",
        isExpanded
          ? "bottom-6 left-6 h-80 w-[360px] sm:w-[420px]"
          : "bottom-6 left-6 h-40 w-52 sm:w-60"
      )}
    >
      {/* Header */}
      <div className="mb-1.5 flex items-center justify-between px-1">
        <div className="flex items-center gap-1.5 text-white">
          <MapIcon className="h-3.5 w-3.5 text-[#B9975B]" />
          <span className="text-[11px] uppercase tracking-wider font-medium text-white/90">Flat Tour Map</span>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setIsExpanded(!isExpanded)}
            className="flex h-6 w-6 items-center justify-center rounded-full bg-black/40 text-white/70 hover:bg-white/10 hover:text-white transition-colors"
            title={isExpanded ? "Collapse floorplan" : "Expand floorplan"}
          >
            {isExpanded ? (
              <Minimize2 className="h-3.5 w-3.5" />
            ) : (
              <Maximize2 className="h-3.5 w-3.5" />
            )}
          </button>
          {onToggle && (
            <button
              type="button"
              onClick={onToggle}
              className="flex h-6 w-6 items-center justify-center rounded-full bg-black/40 text-white/70 hover:bg-white/10 hover:text-white transition-colors"
              title="Close floorplan"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* SVG Floorplan container */}
      <div
        className={cn(
          "relative overflow-hidden rounded-xl border border-white/15 bg-black/85 p-1.5 shadow-2xl backdrop-blur-md",
          isExpanded ? "h-[calc(100%-28px)]" : "h-32"
        )}
      >
        {svgContent ? (
          <div
            ref={svgRef}
            className="h-full w-full flex items-center justify-center [&_svg]:h-full [&_svg]:w-full [&_svg]:max-h-full [&_svg]:object-contain select-none"
            dangerouslySetInnerHTML={{ __html: svgContent }}
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center text-white/40">
            <span className="text-xs">Generating floorplan…</span>
          </div>
        )}

        {/* Street View Nav Hint */}
        <div className="absolute bottom-2 left-2 pointer-events-none rounded bg-black/60 px-1.5 py-0.5 text-[8.5px] uppercase tracking-wider text-white/50 backdrop-blur-sm">
          Click room to navigate
        </div>
      </div>

      {/* Room List (expanded) */}
      {isExpanded && rooms.length > 0 && (
        <div className="mt-2 max-h-24 overflow-auto rounded-lg border border-white/10 bg-black/80 p-2 backdrop-blur-md">
          <div className="space-y-1">
            {rooms.map((room) => (
              <button
                key={room.id}
                type="button"
                onClick={() => handleRoomClick(room.id)}
                className={cn(
                  "flex w-full items-center gap-2 rounded px-2 py-1 text-left text-xs transition-colors",
                  room.id === currentRoomId
                    ? "bg-[#F5C842]/20 text-[#F5C842]"
                    : "text-white/70 hover:bg-white/10 hover:text-white"
                )}
              >
                <MapPin className="h-3 w-3 shrink-0" />
                <span className="truncate">{room.name}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Close Button */}
      {onToggle && (
        <button
          type="button"
          onClick={onToggle}
          className="absolute -top-1 -right-1 flex h-5 w-5 items-center justify-center rounded-full border border-white/20 bg-black/80 text-white/60 hover:text-white"
        >
          <X className="h-3 w-3" />
        </button>
      )}
    </div>
  );
}

/**
 * FloorplanViewer
 * --------------
 * Standalone floorplan viewer component for the authoring workspace.
 *
 * @param {Object} props
 * @param {string} props.svgContent - SVG floorplan content
 * @param {Array} props.rooms - Room data
 * @param {string} props.currentRoomId - Currently selected room
 * @param {Function} props.onRoomSelect - Room selection callback
 */
export function FloorplanViewer({
  svgContent,
  rooms = [],
  currentRoomId,
  onRoomSelect,
}) {
  const [selectedRoom, setSelectedRoom] = useState(currentRoomId);

  useEffect(() => {
    setSelectedRoom(currentRoomId);
  }, [currentRoomId]);

  const handleRoomClick = useCallback((roomId) => {
    setSelectedRoom(roomId);
    onRoomSelect?.(roomId);
  }, [onRoomSelect]);

  return (
    <div className="flex h-full w-full flex-col">
      {/* Toolbar */}
      <div className="flex items-center justify-between border-b border-white/10 bg-black/50 p-3">
        <h3 className="text-sm font-medium text-white">Floorplan</h3>
        <span className="text-xs text-white/50">{rooms.length} rooms</span>
      </div>

      {/* SVG Viewer */}
      <div className="flex-1 overflow-auto bg-black/30 p-4">
        {svgContent ? (
          <div
            className="mx-auto max-w-lg"
            dangerouslySetInnerHTML={{ __html: svgContent }}
          />
        ) : (
          <div className="flex h-full items-center justify-center text-white/40">
            <p>No floorplan generated yet</p>
          </div>
        )}
      </div>

      {/* Per §1.4: Floorplans are approximate, not survey-grade */}
      <p className="px-4 pb-1 text-[10px] text-white/30 italic">
        Approximate — not survey-grade
      </p>

      {/* Room List */}
      <div className="border-t border-white/10 bg-black/50 p-3">
        <h4 className="mb-2 text-xs font-medium text-white/70">Rooms</h4>
        <div className="grid grid-cols-2 gap-2">
          {rooms.map((room) => (
            <button
              key={room.id}
              type="button"
              onClick={() => handleRoomClick(room.id)}
              className={cn(
                "flex items-center gap-2 rounded px-3 py-2 text-left text-sm transition-colors",
                room.id === selectedRoom
                  ? "bg-[#F5C842]/20 text-[#F5C842]"
                  : "bg-white/5 text-white/70 hover:bg-white/10 hover:text-white"
              )}
            >
              <MapPin className="h-4 w-4 shrink-0" />
              <span className="truncate">{room.name}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
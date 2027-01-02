"use client";

import { useEffect, useRef, useState } from "react";
import { Map as MapIcon, Maximize2, Minimize2, X } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * Small floor plan over the 360° view. The current room is orange; a tap on another room opens it.
 * @param {{ svgContent: string, currentRoomId: string, rooms: {id: string, name: string}[], onRoomSelect: Function, isOpen?: boolean, onToggle?: Function }} props
 */
export default function FloorplanOverlay({ svgContent, currentRoomId, rooms = [], onRoomSelect, isOpen = true, onToggle }) {
  const [large, setLarge] = useState(false);
  const svgRef = useRef(null);
  const selectRef = useRef(onRoomSelect);
  selectRef.current = onRoomSelect;

  useEffect(() => {
    svgRef.current?.querySelectorAll("[data-room-id]").forEach((el) => {
      el.style.cursor = "pointer";
      if (el.getAttribute("data-room-id") !== currentRoomId) return;
      const floor = el.querySelector(".room-floor") || el;
      floor.setAttribute("fill", "rgba(249, 115, 22, 0.35)");
      floor.setAttribute("stroke", "#F97316");
      floor.setAttribute("stroke-width", "2.5");
    });
  }, [svgContent, currentRoomId, isOpen]);

  const place = { left: "var(--safe-left)", top: "calc(var(--safe-top) + 3.75rem)" };
  const button = "flex h-9 w-9 items-center justify-center rounded-full text-slate hover:text-accent";
  if (!isOpen) return <button type="button" onClick={onToggle} aria-label="Show the floor plan" className="glass absolute z-30 flex h-11 w-11 items-center justify-center rounded-full hover:text-accent" style={place}><MapIcon className="h-5 w-5" /></button>;

  return (
    <div className={cn("glass absolute z-30 max-w-[calc(100%-2rem)] rounded-xl p-2 text-sm", large ? "w-[26rem]" : "w-56")} style={place}>
      <div className="flex items-center justify-between pl-2">
        <span className="text-xs font-semibold">Floor plan</span>
        <span className="flex">
          <button type="button" onClick={() => setLarge((v) => !v)} aria-label={large ? "Make the plan smaller" : "Make the plan larger"} className={button}>{large ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}</button>
          {onToggle && <button type="button" onClick={onToggle} aria-label="Hide the floor plan" className={button}><X className="h-4 w-4" /></button>}
        </span>
      </div>
      <div
        ref={svgRef} className="[&_svg]:h-auto [&_svg]:w-full" dangerouslySetInnerHTML={{ __html: svgContent }}
        onClick={(e) => { const id = e.target.closest("[data-room-id]")?.getAttribute("data-room-id"); if (id) selectRef.current?.(id); }}
      />
      {large && rooms.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-1">
          {rooms.map((room) => <button key={room.id} type="button" onClick={() => onRoomSelect?.(room.id)} className={cn("min-h-[36px] rounded-full px-3", room.id === currentRoomId ? "text-accent" : "text-slate hover:text-alabaster")}>{room.name}</button>)}
        </div>
      )}
    </div>
  );
}

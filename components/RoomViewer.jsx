"use client";

import dynamic from "next/dynamic";

/** The 360° viewer. Three.js is fetched when a room is opened; the small picture holds the space until then. */
const RoomViewer = dynamic(() => import("@/components/Custom360Viewer"), {
  ssr: false,
  loading: () => <p role="status" className="absolute inset-0 flex items-center justify-center bg-obsidian text-sm text-slate">Loading the room</p>,
});
export default RoomViewer;

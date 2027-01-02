"use client";

import dynamic from "next/dynamic";

/** The sample flat. Its 3D code is fetched after the page has painted. */
const SpatialViewer = dynamic(() => import("./SpatialViewer"), {
  ssr: false,
  loading: () => <p role="status" className="fixed inset-0 flex items-center justify-center bg-obsidian text-sm text-slate">Loading the sample flat</p>,
});

export default function DemoTour({ flat }) {
  return <SpatialViewer flat={flat} />;
}

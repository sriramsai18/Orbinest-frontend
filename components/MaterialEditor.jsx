"use client";

import { useState } from "react";
import dynamic from "next/dynamic";

const Admin360Editor = dynamic(() => import("@/components/Admin360Editor"), { ssr: false });

/** The panorama with its "Add Material Hotspot" button. The 3D code loads after the page. */
export default function MaterialEditor(props) {
  const [placing, setPlacing] = useState(false);
  return <Admin360Editor {...props} placing={placing} onPlacingChange={setPlacing} />;
}

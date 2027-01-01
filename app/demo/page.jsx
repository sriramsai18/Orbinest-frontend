import SpatialViewer from "@/components/viewer/SpatialViewer";
import { DEMO_FLAT } from "@/lib/viewer/demoFlat";

export const metadata = {
  title: "Sample Residence — Orbinest°",
  description: "Walk through a computer-made sample flat in 360°: lounge, kitchen, suite and balcony.",
};
export const viewport = { width: "device-width", initialScale: 1, viewportFit: "cover", themeColor: "#09090B" };

export default function DemoPage() {
  return <SpatialViewer flat={DEMO_FLAT} />;
}

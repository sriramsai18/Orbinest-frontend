import DemoTour from "@/components/viewer/DemoTour";
import { DEMO_FLAT } from "@/lib/viewer/demoFlat";

export const metadata = {
  title: "Sample flat | Orbinest°",
  description: "A computer-made sample flat in 360°. Walk from the lounge to the kitchen, the suite and the balcony.",
};
export const viewport = { width: "device-width", initialScale: 1, viewportFit: "cover", themeColor: "#09090B" };

export default function DemoPage() {
  return <DemoTour flat={DEMO_FLAT} />;
}

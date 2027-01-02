"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import SplashScreen from "@/components/SplashScreen";
import { ToastProvider } from "@/components/ui/Toast";
import { firstFrame } from "@/lib/firstFrame";

export default function ClientLayout({ children }) {
  const home = usePathname() === "/";
  const [finished, setFinished] = useState(false); // once per visit
  const splash = home && !finished;
  const wasHome = useRef(false);

  useEffect(() => {
    if (!splash) return undefined;
    wasHome.current = true;
    document.documentElement.style.overflow = "hidden";
    return () => { document.documentElement.style.overflow = ""; };
  }, [splash]);

  // Leaving the page during the animation also counts as having seen it.
  useEffect(() => { if (!home && wasHome.current) setFinished(true); }, [home]);

  return (
    <ToastProvider>
      {children}
      {splash && <SplashScreen ready={firstFrame} onComplete={() => setFinished(true)} />}
    </ToastProvider>
  );
}

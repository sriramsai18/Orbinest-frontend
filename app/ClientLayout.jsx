"use client";

import { useState, useEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import dynamic from "next/dynamic";
import { ToastProvider } from "@/components/ui/Toast";

const SplashScreen = dynamic(() => import("@/components/SplashScreen"), {
  ssr: false,
});

export default function ClientLayout({ children }) {
  const [showSplash, setShowSplash] = useState(true);
  const [splashComplete, setSplashComplete] = useState(false);
  const pathname = usePathname();
  const isHomePage = pathname === "/" || pathname === "";
  const hasShownSplash = useRef(false);

  useEffect(() => {
    // Only show splash on home page
    if (!isHomePage) {
      setShowSplash(false);
      setSplashComplete(true);
      return;
    }

    // Show splash on first visit to home page
    if (!hasShownSplash.current) {
      hasShownSplash.current = true;
      setShowSplash(true);
      setSplashComplete(false);
    } else {
      // Already showed splash, skip it
      setShowSplash(false);
      setSplashComplete(true);
    }
  }, [isHomePage]);

  // Fetch the home page's sample room while the splash screen plays.
  useEffect(() => {
    if (isHomePage) new Image().src = "/room/sample-2k.webp";
  }, [isHomePage]);

  const handleSplashComplete = () => {
    setShowSplash(false);
    setSplashComplete(true);
  };

  // Don't render children until splash is complete on home page
  if (isHomePage && !splashComplete) {
    return (
      <ToastProvider>
        <SplashScreen onComplete={handleSplashComplete} />
      </ToastProvider>
    );
  }

  return <ToastProvider>{children}</ToastProvider>;
}


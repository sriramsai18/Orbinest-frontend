"use client";

import React, { useState, useEffect, useMemo } from "react";
import { motion, AnimatePresence, useReducedMotion } from "framer-motion";

const CONFIG = {
  DURATION_MS: 2400, 
  HOLD_MS: 1200,
  EXIT_MS: 800,
  DOT_COUNT: 1,
};

const EASE_LUXURY = [0.22, 1, 0.36, 1];

export default function SplashScreen({ onComplete }) {
  const [progress, setProgress] = useState(0);
  const [isDone, setIsDone] = useState(false);
  const [isVisible, setIsVisible] = useState(true);
  const shouldReduceMotion = useReducedMotion();

  const diagonalDots = useMemo(() => {
    return Array.from({ length: CONFIG.DOT_COUNT }, (_, i) => ({
      left: 6 + i * 4.5,
      top: 6 + i * 4.5,
      size: i % 2 === 0 ? 3 : 2,
      opacity: 0.2 + (i / CONFIG.DOT_COUNT) * 0.45,
    }));
  }, []);

  useEffect(() => {
    const stepTime = CONFIG.DURATION_MS / 100;
    const interval = setInterval(() => {
      setProgress((prev) => {
        if (prev >= 100) {
          clearInterval(interval);
          return 100;
        }
        return prev + 1;
      });
    }, stepTime);
    return () => clearInterval(interval);
  }, []);

  useEffect(() => {
    if (progress === 100) {
      setIsDone(true);
      const dismissTimer = setTimeout(() => setIsVisible(false), CONFIG.HOLD_MS);
      return () => clearTimeout(dismissTimer);
    }
  }, [progress]);

  return (
    <AnimatePresence onExitComplete={onComplete}>
      {isVisible && (
        <motion.div
          key="orbinest-splash"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: CONFIG.EXIT_MS / 1000, ease: "easeInOut" }}
          className="fixed inset-0 z-[9999] flex items-center justify-center overflow-hidden bg-[#050505] select-none font-sans"
        >
          <div className="absolute inset-0 pointer-events-none z-0">
            {diagonalDots.map((dot, idx) => (
              <span
                key={idx}
                className="absolute rounded-full bg-[#d4a017]"
                style={{
                  left: `${dot.left}%`,
                  top: `${dot.top}%`,
                  width: `${dot.size}px`,
                  height: `${dot.size}px`,
                  opacity: dot.opacity,
                  boxShadow: "0 0 3px rgba(212, 160, 23, 0.4)",
                }}
              />
            ))}
          </div>

          <div className="relative w-full max-w-4xl h-[500px] flex items-center justify-center">
            
            <div className="absolute inset-0 pointer-events-none z-0">
              <div className="absolute top-[41%] left-[47%] w-0 h-0 z-0">
                
                {/* Inner Ring */}
                <motion.div
                  className="absolute rounded-full border-[1.5px] border-[#d4a017]/40"
                  style={{
                    width: 190, height: 190, right: 0, top: -95,
                    transformOrigin: "100% 50%", 
                  }}
                  initial={{ rotate: shouldReduceMotion ? -25 : -360 - 25 }}
                  animate={{ rotate: -25 }}
                  transition={{ duration: CONFIG.DURATION_MS / 1000, ease: EASE_LUXURY }}
                />

                {/* Middle Ring */}
                <motion.div
                  className="absolute rounded-full border-[1.5px] border-[#d4a017]/30"
                  style={{
                    width: 200, height: 200, right: 0, top: -100,
                    transformOrigin: "100% 50%",
                  }}
                  initial={{ rotate: shouldReduceMotion ? 45 : 300 + 45 }}
                  animate={{ rotate: 45 }}
                  transition={{ duration: CONFIG.DURATION_MS / 1000, ease: EASE_LUXURY }}
                />

                {/* Outer Ring - FIX: Bumped opacity to /25 and explicit border thickness */}
                <motion.div
                  className="absolute rounded-full border-[1.5px] border-[#d4a017]/25"
                  style={{
                    width: 210, height: 210, right: 0, top: -105,
                    transformOrigin: "100% 50%",
                  }}
                  initial={{ rotate: shouldReduceMotion ? -60 : -90 - 60 }}
                  animate={{ rotate: -60 }}
                  transition={{ duration: CONFIG.DURATION_MS / 1000, ease: EASE_LUXURY }}
                >
                  {/*<div className="absolute top-full left-1/2 w-[3px] h-[3px] bg-[#d4a017] rounded-full shadow-[0_0_5px_#d4a017] -translate-x-1/2 -translate-y-1/2" />*/}
                </motion.div>
              </div>

              <div className="absolute top-[46%] left-[57.5%] w-0 h-0 flex items-center justify-center z-0">
                <motion.div
                  initial={{ scale: 0.85, opacity: 0 }}
                  animate={{ scale: 0.99, opacity: 1 }}
                  transition={{ duration: 0.7, ease: EASE_LUXURY }}
                  className="absolute w-36 h-36 sm:w-40 sm:h-40 rounded-full"
                  style={{
                    background: "radial-gradient(circle at 45% 45%, #ffb31a 0%, #ff8c00 65%, #c75f00 100%)",
                    boxShadow: "0 0 10px 2px rgba(255, 140, 0, 0.15)",
                  }}
                />
              </div>
            </div>

            <AnimatePresence>
              {isDone && (
                <motion.div
                  key="foreground-text"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  transition={{ duration: 0.9, ease: "easeOut" }}
                  className="relative z-20 flex flex-col items-center justify-center text-center mt-2 pointer-events-none"
                >
                  <h1 className="text-3xl sm:text-[42px] font-light tracking-[0.45em] text-white uppercase drop-shadow-[0_2px_10px_rgba(0,0,0,0.95)] flex items-start leading-none pl-[0.45em]">
                    ORBINEST
                    <span className="text-[#ffaa00] text-2xl sm:text-[32px] font-medium -mt-2 ml-1 drop-shadow-none">
                      °
                    </span>
                  </h1>
                  <p className="mt-5 text-[9px] sm:text-[11px] tracking-[0.45em] uppercase text-white/80 font-light drop-shadow-[0_2px_8px_rgba(0,0,0,0.9)] pl-[0.45em]">
                    360° Virtual Tour Engine
                  </p>
                </motion.div>
              )}
            </AnimatePresence>

          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
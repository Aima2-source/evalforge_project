"use client";

import { useEffect } from "react";
import {
  motion,
  useMotionValue,
  useReducedMotion,
  useScroll,
  useSpring,
  useTransform,
} from "framer-motion";

interface FluidSignalRibbonProps {
  variant?: "hero" | "studio";
  className?: string;
}

export function FluidSignalRibbon({
  variant = "hero",
  className = "",
}: FluidSignalRibbonProps) {
  const shouldReduceMotion = useReducedMotion();

  const pointerX = useMotionValue(0);
  const pointerY = useMotionValue(0);

  const smoothX = useSpring(pointerX, { stiffness: 75, damping: 24, mass: 0.7 });
  const smoothY = useSpring(pointerY, { stiffness: 75, damping: 24, mass: 0.7 });
  const { scrollYProgress } = useScroll();

  useEffect(() => {
    if (shouldReduceMotion) return;
    const handlePointerMove = (e: PointerEvent) => {
      const nx = (e.clientX / Math.max(1, window.innerWidth)) * 2 - 1;
      const ny = (e.clientY / Math.max(1, window.innerHeight)) * 2 - 1;
      pointerX.set(nx);
      pointerY.set(ny);
    };
    window.addEventListener("pointermove", handlePointerMove, { passive: true });
    return () => window.removeEventListener("pointermove", handlePointerMove);
  }, [pointerX, pointerY, shouldReduceMotion]);

  // GPU-composited transforms (transform/opacity only — zero layout thrashing)
  const inkShiftX = useTransform(smoothX, [-1, 1], [-18, 18]);
  const inkShiftY = useTransform(smoothY, [-1, 1], [-12, 12]);
  const inkScrollRotate = useTransform(scrollYProgress, [0, 1], [-1.8, 3.2]);

  const terraShiftX = useTransform(smoothX, [-1, 1], [24, -24]);
  const terraShiftY = useTransform(smoothY, [-1, 1], [14, -14]);
  const terraScrollY = useTransform(scrollYProgress, [0, 1], [0, -36]);

  const amberShiftX = useTransform(smoothX, [-1, 1], [-12, 12]);
  const amberScaleY = useTransform(smoothY, [-1, 1], [0.95, 1.06]);

  const isHero = variant === "hero";

  return (
    <div
      aria-hidden="true"
      className={`pointer-events-none overflow-hidden select-none ${className}`}
    >
      <svg
        viewBox="0 0 1440 420"
        preserveAspectRatio="none"
        className="h-full w-full"
      >
        {/* Layer 1: Sweeping Dark Charcoal/Espresso Ink Ribbon */}
        <motion.g
          style={
            shouldReduceMotion
              ? undefined
              : {
                  x: inkShiftX,
                  y: inkShiftY,
                  rotate: inkScrollRotate,
                  transformOrigin: "center center",
                }
          }
        >
          <path
            d="M-80 285 C 180 95, 420 375, 720 190 C 980 30, 1210 310, 1520 115"
            fill="none"
            stroke="#1C1917"
            strokeWidth={isHero ? 32 : 16}
            strokeLinecap="round"
            opacity={isHero ? 0.085 : 0.045}
          />
          <path
            d="M-40 165 C 260 330, 560 40, 880 235 C 1140 385, 1320 110, 1500 220"
            fill="none"
            stroke="#1C1917"
            strokeWidth={isHero ? 1.5 : 1}
            opacity={isHero ? 0.22 : 0.12}
          />
        </motion.g>

        {/* Layer 2: Terracotta Fault Harmonic Ribbon (#8C3B2B) */}
        <motion.g
          style={
            shouldReduceMotion
              ? undefined
              : {
                  x: terraShiftX,
                  y: terraShiftY,
                  translateY: terraScrollY,
                }
          }
        >
          <path
            d="M-60 225 C 210 365, 470 55, 760 215 C 1020 360, 1260 65, 1500 205"
            fill="none"
            stroke="#8C3B2B"
            strokeWidth={isHero ? 3.2 : 2}
            strokeLinecap="round"
            opacity={isHero ? 0.42 : 0.22}
          />
          <circle
            cx="412"
            cy="152"
            r={isHero ? 5 : 3.5}
            fill="#F5F1EB"
            stroke="#8C3B2B"
            strokeWidth={2}
            opacity={isHero ? 0.7 : 0.35}
          />
          <circle
            cx="1048"
            cy="242"
            r={isHero ? 5 : 3.5}
            fill="#8C3B2B"
            opacity={isHero ? 0.65 : 0.3}
          />
        </motion.g>

        {/* Layer 3: Amber Signal Stream Guideline (#B45309) */}
        <motion.g
          style={
            shouldReduceMotion
              ? undefined
              : {
                  x: amberShiftX,
                  scaleY: amberScaleY,
                  transformOrigin: "center center",
                }
          }
        >
          <path
            d="M-80 120 C 240 20, 490 320, 810 155 C 1080 15, 1280 295, 1520 165"
            fill="none"
            stroke="#B45309"
            strokeWidth={isHero ? 1.6 : 1.1}
            strokeDasharray="7 9"
            opacity={isHero ? 0.5 : 0.26}
          />
        </motion.g>
      </svg>
    </div>
  );
}

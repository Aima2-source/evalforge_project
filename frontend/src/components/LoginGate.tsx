"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { motion, useReducedMotion } from "framer-motion";
import {
  Activity,
  ArrowDown,
  ArrowRight,
  ClipboardCheck,
  GraduationCap,
  Network,
  Terminal,
} from "lucide-react";
import {
  DEMO_SESSIONS,
  ROLE_DEFINITIONS,
  ROLE_ORDER,
  type UserRole,
} from "@/lib/roles";
import type { HealthResponse } from "@/lib/types";
import { FluidSignalRibbon } from "./FluidSignalRibbon";
import { ParticleSwarmCanvas } from "./ParticleSwarmCanvas";

interface LoginGateProps {
  health: HealthResponse | null;
  apiBaseUrl: string;
  onSignIn: (role: UserRole, displayName: string, identifier: string) => void;
  onQuickDemoLogin: (role: UserRole) => void;
}

const ROLE_ICONS: Record<UserRole, typeof GraduationCap> = {
  student: GraduationCap,
  teacher: ClipboardCheck,
  engineer: Terminal,
  architect: Network,
};

const ROLE_BENTO_THEME: Record<
  UserRole,
  {
    index: string;
    cardTitle: string;
    tag: string;
    spanClass: string;
    cardClass: string;
    badgeClass: string;
    metaClass: string;
    descClass: string;
    dividerClass: string;
    btnClass: string;
    restRotate: number;
    faultPreview: number;
  }
> = {
  student: {
    index: "01",
    cardTitle: "STUDENT WORKSPACE",
    tag: "LAB 01–03 · BILINGUAL EXPLAINER",
    spanClass: "sm:col-span-7",
    cardClass: "bg-[#1E4D3B] text-[#FAF8F5] border-[#163B2D]",
    badgeClass: "bg-[#FAF8F5] text-[#1E4D3B] border-[#FAF8F5]",
    metaClass: "text-[#D1FAE5]/85",
    descClass: "text-[#E7E5E4]",
    dividerClass: "border-[#FAF8F5]/20",
    btnClass:
      "border-[#FAF8F5]/50 bg-[#FAF8F5] text-[#1E4D3B] hover:bg-[#D99B26] hover:border-[#D99B26] hover:text-[#181615]",
    restRotate: -0.7,
    faultPreview: 0.18,
  },
  teacher: {
    index: "02",
    cardTitle: "TEACHER / EVALUATOR",
    tag: "RUBRICS · COHORT GRADING",
    spanClass: "sm:col-span-5",
    cardClass: "bg-[#8C3B2B] text-[#FAF8F5] border-[#6E261C]",
    badgeClass: "bg-[#D99B26] text-[#181615] border-[#D99B26]",
    metaClass: "text-[#FDE68A]/90",
    descClass: "text-[#F5EAE6]",
    dividerClass: "border-[#FAF8F5]/20",
    btnClass:
      "border-[#FAF8F5]/50 bg-[#FAF8F5] text-[#8C3B2B] hover:bg-[#D99B26] hover:border-[#D99B26] hover:text-[#181615]",
    restRotate: 0.8,
    faultPreview: 0.36,
  },
  engineer: {
    index: "03",
    cardTitle: "AI ENGINEER",
    tag: "JSON TRACES · PARETO SWEEP",
    spanClass: "sm:col-span-5",
    cardClass: "bg-[#B45309] text-[#FAF8F5] border-[#92400E]",
    badgeClass: "bg-[#1C1917] text-[#FAF8F5] border-[#1C1917]",
    metaClass: "text-[#FEF3C7]/90",
    descClass: "text-[#FAF8F5]/90",
    dividerClass: "border-[#FAF8F5]/20",
    btnClass:
      "border-[#1C1917] bg-[#1C1917] text-[#FAF8F5] hover:bg-[#EAE3D9] hover:border-[#EAE3D9] hover:text-[#1C1917]",
    restRotate: -0.6,
    faultPreview: 0.58,
  },
  architect: {
    index: "04",
    cardTitle: "SYSTEM ARCHITECT",
    tag: "SLA · COST / LATENCY MATRIX",
    spanClass: "sm:col-span-7",
    cardClass: "bg-[#EAE3D9] text-[#1C1917] border-[#C6BCB0]",
    badgeClass: "bg-[#1C1917] text-[#FAF8F5] border-[#1C1917]",
    metaClass: "text-[#57534E]",
    descClass: "text-[#44403C]",
    dividerClass: "border-[#C6BCB0]",
    btnClass:
      "border-[#1C1917] bg-[#1C1917] text-[#FAF8F5] hover:bg-[#8C3B2B] hover:border-[#8C3B2B]",
    restRotate: 0.5,
    faultPreview: 0.28,
  },
};

export function LoginGate({
  health,
  apiBaseUrl,
  onSignIn,
  onQuickDemoLogin,
}: LoginGateProps) {
  const shouldReduceMotion = useReducedMotion();
  const [selectedRole, setSelectedRole] = useState<UserRole>("student");
  const [displayName, setDisplayName] = useState<string>("");
  const [identifier, setIdentifier] = useState<string>("");
  const [pulseKey, setPulseKey] = useState<number>(0);

  const nameInputRef = useRef<HTMLInputElement | null>(null);
  const coordRef = useRef<HTMLSpanElement | null>(null);

  const roleDef = ROLE_DEFINITIONS[selectedRole];
  const demo = DEMO_SESSIONS[selectedRole];
  const activeTheme = ROLE_BENTO_THEME[selectedRole];

  // Zero-rerender pointer coordinate readout for technical telemetry bar
  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      if (!coordRef.current) return;
      const nx = ((e.clientX / Math.max(1, window.innerWidth)) * 2 - 1).toFixed(2);
      const ny = (-((e.clientY / Math.max(1, window.innerHeight)) * 2 - 1)).toFixed(2);
      coordRef.current.textContent = `VEC [${nx}, ${ny}] // GAIN 1.00`;
    };
    window.addEventListener("pointermove", onMove, { passive: true });
    return () => window.removeEventListener("pointermove", onMove);
  }, []);

  const handleSelectRole = (role: UserRole) => {
    setSelectedRole(role);
    setPulseKey((k) => k + 1);
  };

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    onSignIn(selectedRole, displayName, identifier);
  };

  return (
    <div className="relative min-h-screen overflow-x-hidden bg-[#F5F1EB] text-[#1C1917]">
      {/* Fluid Curved Ink / Signal Stream Layer (non-blocking) */}
      <FluidSignalRibbon
        variant="hero"
        className="fixed inset-x-0 top-12 z-0 h-[460px]"
      />

      {/* Editorial Technical Top Header */}
      <header className="relative z-20 flex h-12 items-center justify-between border-b border-[#DCD4C8] bg-[#FAF8F5]/90 px-5 lg:px-10">
        <div className="flex items-center gap-3">
          <span className="flex h-6 w-6 items-center justify-center border border-[#1C1917] bg-[#1C1917] text-[#FAF8F5]">
            <Activity className="h-3.5 w-3.5 stroke-[1.75]" />
          </span>
          <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.2em] text-[#1C1917]">
            STUDIO v2.4 // TELEMETRY & FAULT CHAOS
          </span>
        </div>

        <div className="flex items-center gap-3 font-mono text-[10px] uppercase tracking-[0.16em]">
          <span ref={coordRef} className="hidden text-[#57534E] md:inline">
            VEC [0.00, 0.00] // GAIN 1.00
          </span>
          <span className="hidden text-[#DCD4C8] md:inline">/</span>
          <div className="flex items-center gap-1.5 border border-[#DCD4C8] bg-[#F5F1EB] px-2.5 py-1 text-[#1C1917]">
            <span
              className={`h-2 w-2 rounded-full ${
                health ? "bg-[#1E4D3B]" : "bg-[#8C3B2B]"
              }`}
            />
            <span>
              {health
                ? `FASTAPI OK · ${health.registered_candidates} PIPELINES`
                : `API OFFLINE (${apiBaseUrl})`}
            </span>
          </div>
        </div>
      </header>

      <main className="relative z-10 mx-auto flex w-full max-w-7xl flex-col gap-9 px-5 py-7 lg:px-10 lg:py-9">
        {/* EDITORIAL HERO & FLOATING TILTED TELEMETRY STAGE */}
        <section className="border-b border-[#DCD4C8] pb-8">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2 font-mono text-[10px] uppercase tracking-[0.2em] text-[#57534E]">
            <span>NO. 01 · KALMAN DSP · OPENROUTER · GUARDED HYBRID</span>
            <span>FAULT SEVERITY SWEEPS [0.00 → 0.80]</span>
          </div>

          {/* Massive Full-Width Condensed Display Serif Wordmark */}
          <motion.h1
            initial={shouldReduceMotion ? false : { opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
            className="font-display w-full select-none text-center text-[clamp(4.4rem,15.5vw,12.25rem)] font-normal uppercase leading-[0.82] tracking-[-0.04em] text-[#1C1917]"
          >
            EVALFORGE
          </motion.h1>

          {/* Architectural Split: 3D Particle Swarm + Floating Tilted Fault Preview Card */}
          <div className="mt-6 grid grid-cols-1 gap-5 lg:grid-cols-12">
            <div className="relative h-64 overflow-hidden border border-[#1C1917] bg-[#181615] sm:h-72 lg:col-span-8">
              <ParticleSwarmCanvas
                particleCount={32000}
                dustCount={4500}
                faultIntensity={activeTheme.faultPreview}
                pulseKey={pulseKey}
                isEvaluating={false}
              />
              <div className="pointer-events-none absolute inset-x-3 top-2.5 flex items-center justify-between font-mono text-[10px] uppercase tracking-widest text-[#E7E5E4]">
                <span className="border border-[#2F2B28] bg-[#181615]/85 px-2 py-0.5">
                  36.5K GPU SIGNAL SWARM
                </span>
                <span className="border border-[#2F2B28] bg-[#181615]/85 px-2 py-0.5 text-[#E5A93C]">
                  CURSOR PROXIMITY GRAVITY
                </span>
              </div>
              <div className="pointer-events-none absolute inset-x-3 bottom-2.5 flex items-center justify-between font-mono text-[10px] text-[#D6D3D1]">
                <span className="border border-[#2F2B28] bg-[#181615]/85 px-2 py-0.5">
                  PREVIEW: {activeTheme.cardTitle} (FAULT {Math.round(activeTheme.faultPreview * 100)}%)
                </span>
                <a
                  href="#role-bento-grid"
                  className="pointer-events-auto inline-flex items-center gap-1.5 border border-[#2F2B28] bg-[#181615]/90 px-2.5 py-0.5 text-[#FAF8F5] hover:border-[#D99B26]"
                >
                  <span>SCROLL TO EXPLORE LABS</span>
                  <ArrowDown className="h-3 w-3" />
                </a>
              </div>
            </div>

            {/* Floating Tilted Editorial Issue & Fault Preview Card */}
            <div className="diff-perspective-stage lg:col-span-4">
              <motion.div
                whileHover={
                  shouldReduceMotion
                    ? undefined
                    : { y: -4, rotateX: 0, rotateY: 0, scale: 1.01 }
                }
                transition={{ type: "spring", stiffness: 320, damping: 24 }}
                style={
                  shouldReduceMotion
                    ? undefined
                    : { transform: "rotateX(1.2deg) rotateY(-1.5deg)" }
                }
                className="flex h-full flex-col justify-between border border-[#1C1917] bg-[#FAF8F5] p-5 shadow-[0_14px_30px_-18px_rgba(28,25,23,0.35)]"
              >
                <div>
                  <div className="flex items-center justify-between border-b border-[#DCD4C8] pb-2 font-mono text-[10px] font-semibold uppercase tracking-[0.18em]">
                    <span className="text-[#8C3B2B]">FAULT INJECTION</span>
                    <span className="text-[#57534E]">LAB 01 READY</span>
                  </div>
                  <p className="font-display mt-3 text-2xl italic leading-snug text-[#1C1917]">
                    Measure exactly when signal filters and LLMs bend, fracture, or recover.
                  </p>
                  <div className="mt-3 space-y-1 border border-[#DCD4C8] bg-[#EAE3D9] p-2.5 font-mono text-[10px] text-[#1C1917]">
                    <div className="flex justify-between">
                      <span>gaussian_noise</span>
                      <span className="text-[#8C3B2B]">sev 0.45 · σ=1.17</span>
                    </div>
                    <div className="flex justify-between">
                      <span>packet_dropout</span>
                      <span className="text-[#B45309]">sev 0.25 · null frames</span>
                    </div>
                    <div className="flex justify-between">
                      <span>schema_corruption</span>
                      <span className="text-[#1E4D3B]">hybrid guardrail PASS</span>
                    </div>
                  </div>
                </div>

                <div className="mt-4 pt-2">
                  <motion.button
                    type="button"
                    whileHover={shouldReduceMotion ? undefined : { y: -2, scale: 1.02 }}
                    whileTap={shouldReduceMotion ? undefined : { scale: 0.98 }}
                    transition={{ type: "spring", stiffness: 420, damping: 24 }}
                    onClick={() => {
                      if (displayName.trim() || identifier.trim()) {
                        onSignIn(selectedRole, displayName, identifier);
                      } else {
                        nameInputRef.current?.focus();
                        onQuickDemoLogin(selectedRole);
                      }
                    }}
                    className="inline-flex w-full items-center justify-center gap-2 rounded-full border border-[#1C1917] bg-[#1C1917] px-5 py-2.5 font-mono text-xs font-semibold uppercase tracking-widest text-[#FAF8F5] transition-colors hover:border-[#8C3B2B] hover:bg-[#8C3B2B]"
                  >
                    <span>→ ENTER STUDIO ({roleDef.shortLabel.toUpperCase()})</span>
                  </motion.button>
                </div>
              </motion.div>
            </div>
          </div>

          {/* Scroll to Explore Cue */}
          <div className="mt-5 flex items-center justify-center">
            <motion.a
              href="#role-bento-grid"
              animate={shouldReduceMotion ? undefined : { y: [0, 4, 0] }}
              transition={
                shouldReduceMotion
                  ? undefined
                  : { duration: 2.2, repeat: Infinity, ease: "easeInOut" }
              }
              className="inline-flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.22em] text-[#57534E] hover:text-[#1C1917]"
            >
              <span>SCROLL TO EXPLORE LABS & WORKSPACES</span>
              <ArrowDown className="h-3 w-3" />
            </motion.a>
          </div>
        </section>

        {/* FLOATING TILTED BENTO-BOX ROLE GRID + IDENTITY DOCK */}
        <section
          id="role-bento-grid"
          className="grid grid-cols-1 gap-6 lg:grid-cols-12"
        >
          <div className="diff-perspective-stage grid grid-cols-1 gap-4 sm:grid-cols-12 lg:col-span-8">
            {ROLE_ORDER.map((role) => {
              const def = ROLE_DEFINITIONS[role];
              const theme = ROLE_BENTO_THEME[role];
              const Icon = ROLE_ICONS[role];
              const active = selectedRole === role;

              return (
                <motion.div
                  key={role}
                  initial={shouldReduceMotion ? false : { opacity: 0, y: 18 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true, amount: "some" }}
                  animate={
                    shouldReduceMotion
                      ? undefined
                      : { rotate: active ? 0 : theme.restRotate }
                  }
                  whileHover={
                    shouldReduceMotion
                      ? undefined
                      : { y: -6, rotate: 0, scale: 1.012 }
                  }
                  whileTap={shouldReduceMotion ? undefined : { scale: 0.985 }}
                  transition={{ type: "spring", stiffness: 320, damping: 22 }}
                  onClick={() => handleSelectRole(role)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      handleSelectRole(role);
                    }
                  }}
                  className={`${theme.spanClass} ${theme.cardClass} flex cursor-pointer flex-col justify-between border p-5 shadow-[0_12px_26px_-16px_rgba(28,25,23,0.35)] ${
                    active
                      ? "ring-2 ring-[#1C1917] ring-offset-2 ring-offset-[#F5F1EB]"
                      : ""
                  }`}
                >
                  <div>
                    <div className="mb-4 flex items-center justify-between">
                      <div className="flex items-center gap-2.5">
                        <span
                          className={`${theme.badgeClass} inline-flex h-7 w-7 items-center justify-center border font-mono text-xs font-bold`}
                        >
                          {theme.index}
                        </span>
                        <span
                          className={`${theme.metaClass} font-mono text-[10px] font-semibold uppercase tracking-[0.16em]`}
                        >
                          {theme.tag}
                        </span>
                      </div>
                      <Icon className="h-4 w-4 opacity-90" />
                    </div>

                    <div className="font-mono text-[10px] font-semibold uppercase tracking-[0.18em] opacity-80">
                      {theme.cardTitle}
                    </div>
                    <h2 className="font-display mt-1 text-4xl leading-none tracking-[-0.02em] sm:text-5xl">
                      {def.shortLabel}
                    </h2>
                    <p className={`mt-2.5 text-xs leading-relaxed ${theme.descClass}`}>
                      {def.summary}
                    </p>
                  </div>

                  <div
                    className={`mt-5 flex items-center justify-between border-t pt-3 font-mono text-[10px] uppercase tracking-wider ${theme.dividerClass}`}
                  >
                    <span className="font-semibold">
                      {active ? "● SELECTED TILE" : "SELECT WORKSPACE"}
                    </span>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onQuickDemoLogin(role);
                      }}
                      className={`${theme.btnClass} border px-2.5 py-1 font-semibold transition-colors`}
                    >
                      Instant Demo →
                    </button>
                  </div>
                </motion.div>
              );
            })}
          </div>

          {/* Warm Editorial Session Identity Dock */}
          <motion.aside
            initial={shouldReduceMotion ? false : { opacity: 0, y: 18 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: "some" }}
            transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
            className="flex flex-col justify-between border border-[#DCD4C8] bg-[#FAF8F5] p-6 lg:col-span-4"
          >
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="border-b border-[#DCD4C8] pb-3">
                <div className="font-mono text-[10px] font-semibold uppercase tracking-[0.2em] text-[#8C3B2B]">
                  Session Credentials · {activeTheme.cardTitle}
                </div>
                <h3 className="font-display mt-1 text-3xl leading-none text-[#1C1917]">
                  {roleDef.label}
                </h3>
              </div>

              <ul className="space-y-1.5 font-mono text-[11px] text-[#57534E]">
                {roleDef.highlights.map((item) => (
                  <li key={item} className="flex items-center gap-2">
                    <span className="h-1.5 w-1.5 bg-[#1E4D3B]" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>

              <div className="space-y-3 border-t border-[#DCD4C8] pt-4">
                <div>
                  <label className="mb-1 block font-mono text-[10px] uppercase tracking-wider text-[#57534E]">
                    Display Name
                  </label>
                  <input
                    ref={nameInputRef}
                    type="text"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder={demo.displayName}
                    className="w-full border border-[#DCD4C8] bg-[#F5F1EB] px-3 py-2 text-xs text-[#1C1917] placeholder:text-[#A8A29E] focus:border-[#1E4D3B] focus:outline-none"
                  />
                </div>

                <div>
                  <label className="mb-1 block font-mono text-[10px] uppercase tracking-wider text-[#57534E]">
                    {roleDef.idFieldLabel}
                  </label>
                  <input
                    type="text"
                    value={identifier}
                    onChange={(e) => setIdentifier(e.target.value)}
                    placeholder={roleDef.idPlaceholder}
                    className="w-full border border-[#DCD4C8] bg-[#F5F1EB] px-3 py-2 font-mono text-xs text-[#1C1917] placeholder:text-[#A8A29E] focus:border-[#1E4D3B] focus:outline-none"
                  />
                </div>
              </div>

              <button
                type="submit"
                className="flex w-full items-center justify-center gap-2 border border-[#1E4D3B] bg-[#1E4D3B] px-4 py-2.5 font-mono text-xs font-semibold uppercase tracking-wider text-[#FAF8F5] transition-colors hover:bg-[#163B2D]"
              >
                <span>Enter {roleDef.shortLabel} Workspace</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </form>

            <p className="mt-4 border-t border-[#DCD4C8] pt-3 font-mono text-[10px] leading-relaxed text-[#57534E]">
              Blank inputs default to {demo.displayName} ({demo.identifier}). Switch roles anytime from the top studio bar.
            </p>
          </motion.aside>
        </section>
      </main>
    </div>
  );
}

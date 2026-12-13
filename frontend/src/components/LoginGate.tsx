"use client";

import { useRef, useState, type FormEvent } from "react";
import { motion } from "framer-motion";
import {
  Activity,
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

const ROLE_BADGES: Record<UserRole, { index: string; tag: string; faultPreview: number }> = {
  student: { index: "01", tag: "PRIMARY LAB FLOW", faultPreview: 0.18 },
  teacher: { index: "02", tag: "RUBRIC & GRADING", faultPreview: 0.35 },
  engineer: { index: "03", tag: "TRACES & SWEEPS", faultPreview: 0.58 },
  architect: { index: "04", tag: "SLA & PARETO", faultPreview: 0.28 },
};

export function LoginGate({
  health,
  apiBaseUrl,
  onSignIn,
  onQuickDemoLogin,
}: LoginGateProps) {
  const [selectedRole, setSelectedRole] = useState<UserRole>("student");
  const [displayName, setDisplayName] = useState<string>("");
  const [identifier, setIdentifier] = useState<string>("");
  const [pulseKey, setPulseKey] = useState<number>(0);
  const nameInputRef = useRef<HTMLInputElement | null>(null);

  const roleDef = ROLE_DEFINITIONS[selectedRole];
  const demo = DEMO_SESSIONS[selectedRole];
  const activeMeta = ROLE_BADGES[selectedRole];

  const handleSelectRole = (role: UserRole) => {
    setSelectedRole(role);
    setPulseKey((k) => k + 1);
  };

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    onSignIn(selectedRole, displayName, identifier);
  };

  return (
    <div className="relative min-h-screen overflow-x-hidden bg-[#0A0908] text-[#FAF8F5]">
      {/* Full-Bleed Interactive 36,500-Point 3D Particle Swarm Backdrop */}
      <div className="pointer-events-none fixed inset-0 z-0">
        <ParticleSwarmCanvas
          particleCount={32000}
          dustCount={4500}
          faultIntensity={activeMeta.faultPreview}
          pulseKey={pulseKey}
          isEvaluating={false}
        />
        {/* Crisp editorial scrim for typography contrast without hiding luminous dust */}
        <div className="absolute inset-0 bg-gradient-to-b from-[#0A0908]/45 via-[#0A0908]/15 to-[#0A0908]/85" />
      </div>

      {/* Foreground Editorial Content */}
      <div className="relative z-10 flex min-h-screen flex-col">
        {/* Hairline Top Strip */}
        <header className="flex h-14 items-center justify-between border-b border-[#2C2825]/80 bg-[#0A0908]/65 px-5 lg:px-10">
          <div className="flex items-center gap-3">
            <div className="flex h-7 w-7 items-center justify-center border border-[#E5A93C]/50 bg-[#141312] text-[#E5A93C]">
              <Activity className="h-4 w-4 stroke-[1.75]" />
            </div>
            <span className="font-mono text-[11px] font-semibold uppercase tracking-[0.2em] text-[#FAF8F5]">
              Edition 01 · Particle Telemetry Studio
            </span>
          </div>

          <div className="flex items-center gap-2 border border-[#2C2825] bg-[#141312]/90 px-2.5 py-1 font-mono text-[11px] text-[#E7E5E4]">
            <span
              className={`h-2 w-2 rounded-full ${
                health ? "bg-[#4ADE80]" : "bg-[#D97706]"
              }`}
            />
            <span>
              {health
                ? `FASTAPI OK · ${health.registered_candidates} PIPELINES`
                : `API OFFLINE (${apiBaseUrl})`}
            </span>
          </div>
        </header>

        <main className="mx-auto flex w-full max-w-7xl flex-1 flex-col justify-between gap-10 px-5 py-10 lg:px-10 lg:py-12">
          {/* HERO HEADER OVER GLOWING 3D SWARM */}
          <section className="flex flex-col items-start justify-between gap-6 border-b border-[#2C2825]/80 pb-10">
            <div className="flex w-full flex-wrap items-center justify-between gap-2 font-mono text-[11px] uppercase tracking-[0.22em] text-[#D6D3D1]">
              <span>00 / Interactive 36.5K Point Fault Field</span>
              <span>Move Cursor To Bend Signal · Scroll To Morph</span>
            </div>

            <div className="w-full">
              <h1 className="font-display text-[clamp(3.8rem,12vw,9.75rem)] font-black uppercase leading-[0.84] tracking-[-0.045em] text-[#FAF8F5]">
                EVALFORGE
              </h1>

              <div className="mt-6 flex flex-wrap items-center justify-between gap-5">
                <p className="max-w-xl text-sm leading-relaxed text-[#D6D3D1]">
                  Deterministic fault-injection, Kalman DSP filtering, and OpenRouter LLM evaluation studio. Test signal resilience under noise, packet dropout, latency stalls, and schema corruption.
                </p>

                <motion.button
                  type="button"
                  whileHover={{ y: -2, scale: 1.03 }}
                  whileTap={{ scale: 0.98 }}
                  transition={{ type: "spring", stiffness: 420, damping: 24 }}
                  onClick={() => {
                    if (displayName.trim() || identifier.trim()) {
                      onSignIn(selectedRole, displayName, identifier);
                    } else {
                      nameInputRef.current?.focus();
                      onQuickDemoLogin(selectedRole);
                    }
                  }}
                  className="inline-flex items-center gap-2.5 rounded-full border border-[#FAF8F5] bg-[#FAF8F5] px-6 py-3 font-mono text-xs font-semibold uppercase tracking-widest text-[#141312] shadow-[0_10px_30px_-10px_rgba(229,169,60,0.45)] transition-colors hover:border-[#E5A93C] hover:bg-[#E5A93C] hover:text-[#141312]"
                >
                  <span>→ ENTER STUDIO ({roleDef.shortLabel.toUpperCase()})</span>
                </motion.button>
              </div>
            </div>
          </section>

          {/* MODULAR BENTO ROLE GRID + SESSION DOCK */}
          <section className="grid grid-cols-1 gap-5 lg:grid-cols-12">
            {/* 4 Modular Bento Role Cards */}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:col-span-8">
              {ROLE_ORDER.map((role) => {
                const def = ROLE_DEFINITIONS[role];
                const meta = ROLE_BADGES[role];
                const Icon = ROLE_ICONS[role];
                const active = selectedRole === role;

                return (
                  <motion.div
                    key={role}
                    whileHover={{ y: -4, scale: 1.01 }}
                    whileTap={{ scale: 0.99 }}
                    transition={{ type: "spring", stiffness: 380, damping: 25 }}
                    onClick={() => handleSelectRole(role)}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        handleSelectRole(role);
                      }
                    }}
                    className={`group relative flex cursor-pointer flex-col justify-between border p-5 transition-colors ${
                      active
                        ? "border-[#E5A93C] bg-[#141312]/95 text-[#FAF8F5] shadow-[0_16px_40px_-16px_rgba(229,169,60,0.35)]"
                        : "border-[#DCD4C8] bg-[#FAF8F5]/95 text-[#1C1917] hover:border-[#E5A93C]"
                    }`}
                  >
                    <div>
                      <div className="mb-4 flex items-center justify-between">
                        <div className="flex items-center gap-2.5">
                          <span
                            className={`inline-flex h-7 w-7 items-center justify-center border font-mono text-xs font-bold ${
                              active
                                ? "border-[#E5A93C] bg-[#E5A93C] text-[#141312]"
                                : "border-[#1C1917] bg-[#EFE9E0] text-[#1C1917]"
                            }`}
                          >
                            {meta.index}
                          </span>
                          <span
                            className={`font-mono text-[10px] uppercase tracking-widest ${
                              active ? "text-[#E5A93C]" : "text-[#57534E]"
                            }`}
                          >
                            {meta.tag}
                          </span>
                        </div>
                        <Icon
                          className={`h-4 w-4 ${
                            active ? "text-[#E5A93C]" : "text-[#1E4D3B]"
                          }`}
                        />
                      </div>

                      <h2 className="font-display text-3xl font-black uppercase tracking-[-0.02em]">
                        {def.shortLabel}
                      </h2>
                      <p
                        className={`mt-2 text-xs leading-relaxed ${
                          active ? "text-[#D6D3D1]" : "text-[#57534E]"
                        }`}
                      >
                        {def.summary}
                      </p>
                    </div>

                    <div
                      className={`mt-5 flex items-center justify-between border-t pt-3 font-mono text-[11px] ${
                        active ? "border-[#2C2825]" : "border-[#DCD4C8]"
                      }`}
                    >
                      <span className={active ? "text-[#4ADE80]" : "text-[#1E4D3B]"}>
                        {active ? "ACTIVE ROLE" : "SELECT ROLE"}
                      </span>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onQuickDemoLogin(role);
                        }}
                        className={`border px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider transition-colors ${
                          active
                            ? "border-[#E5A93C] bg-[#E5A93C] text-[#141312] hover:bg-[#D97706]"
                            : "border-[#1E4D3B] bg-[#1E4D3B] text-[#FAF8F5] hover:bg-[#163B2D]"
                        }`}
                      >
                        Instant Demo →
                      </button>
                    </div>
                  </motion.div>
                );
              })}
            </div>

            {/* Warm Editorial Beige Identity Dock */}
            <aside className="flex flex-col justify-between border border-[#DCD4C8] bg-[#FAF8F5]/95 p-6 text-[#1C1917] lg:col-span-4">
              <form onSubmit={handleSubmit} className="space-y-4">
                <div className="border-b border-[#DCD4C8] pb-3">
                  <div className="font-mono text-[10px] uppercase tracking-widest text-[#1E4D3B]">
                    Workspace Access · {activeMeta.index}
                  </div>
                  <h3 className="font-display mt-1 text-2xl font-bold text-[#1C1917]">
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
                  <span>Enter {roleDef.shortLabel} Studio</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </form>

              <p className="mt-4 border-t border-[#DCD4C8] pt-3 font-mono text-[10px] leading-relaxed text-[#57534E]">
                Blank inputs use demo session ({demo.displayName} · {demo.identifier}). Role switcher stays available in the top bar.
              </p>
            </aside>
          </section>
        </main>
      </div>
    </div>
  );
}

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

const ROLE_BENTO_THEME: Record<
  UserRole,
  {
    index: string;
    tag: string;
    spanClass: string;
    cardClass: string;
    badgeClass: string;
    metaClass: string;
    descClass: string;
    dividerClass: string;
    btnClass: string;
    faultPreview: number;
  }
> = {
  student: {
    index: "01",
    tag: "GUIDED LABS · BILINGUAL",
    spanClass: "sm:col-span-7",
    cardClass: "bg-[#1E4D3B] text-[#FAF8F5] border-[#163B2D]",
    badgeClass: "bg-[#FAF8F5] text-[#1E4D3B] border-[#FAF8F5]",
    metaClass: "text-[#D1FAE5]/85",
    descClass: "text-[#E7E5E4]",
    dividerClass: "border-[#FAF8F5]/20",
    btnClass:
      "border-[#FAF8F5]/50 bg-[#FAF8F5] text-[#1E4D3B] hover:bg-[#D99B26] hover:border-[#D99B26] hover:text-[#181615]",
    faultPreview: 0.18,
  },
  teacher: {
    index: "02",
    tag: "RUBRICS · GRADING",
    spanClass: "sm:col-span-5",
    cardClass: "bg-[#6E261C] text-[#FAF8F5] border-[#541C14]",
    badgeClass: "bg-[#D99B26] text-[#181615] border-[#D99B26]",
    metaClass: "text-[#FDE68A]/85",
    descClass: "text-[#F5EAE6]",
    dividerClass: "border-[#FAF8F5]/20",
    btnClass:
      "border-[#FAF8F5]/50 bg-[#FAF8F5] text-[#6E261C] hover:bg-[#D99B26] hover:border-[#D99B26] hover:text-[#181615]",
    faultPreview: 0.36,
  },
  engineer: {
    index: "03",
    tag: "TRACES · SWEEPS",
    spanClass: "sm:col-span-5",
    cardClass: "bg-[#D99B26] text-[#181615] border-[#B47D19]",
    badgeClass: "bg-[#181615] text-[#FAF8F5] border-[#181615]",
    metaClass: "text-[#181615]/75",
    descClass: "text-[#181615]/90",
    dividerClass: "border-[#181615]/20",
    btnClass:
      "border-[#181615] bg-[#181615] text-[#FAF8F5] hover:bg-[#6E261C] hover:border-[#6E261C]",
    faultPreview: 0.58,
  },
  architect: {
    index: "04",
    tag: "SLA · PARETO",
    spanClass: "sm:col-span-7",
    cardClass: "bg-[#EFE9E0] text-[#1C1917] border-[#C6BCB0]",
    badgeClass: "bg-[#1E4D3B] text-[#FAF8F5] border-[#1E4D3B]",
    metaClass: "text-[#57534E]",
    descClass: "text-[#44403C]",
    dividerClass: "border-[#C6BCB0]",
    btnClass:
      "border-[#1C1917] bg-[#1C1917] text-[#FAF8F5] hover:bg-[#1E4D3B] hover:border-[#1E4D3B]",
    faultPreview: 0.28,
  },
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
  const activeTheme = ROLE_BENTO_THEME[selectedRole];

  const handleSelectRole = (role: UserRole) => {
    setSelectedRole(role);
    setPulseKey((k) => k + 1);
  };

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    onSignIn(selectedRole, displayName, identifier);
  };

  return (
    <div className="min-h-screen bg-[#F5F1EB] text-[#1C1917]">
      {/* Magazine Cover Top Corner Metadata Strip */}
      <header className="flex h-12 items-center justify-between border-b border-[#DCD4C8] bg-[#FAF8F5] px-5 lg:px-10">
        <div className="flex items-center gap-3">
          <span className="flex h-6 w-6 items-center justify-center border border-[#181615] bg-[#181615] text-[#FAF8F5]">
            <Activity className="h-3.5 w-3.5 stroke-[1.75]" />
          </span>
          <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.22em] text-[#1C1917]">
            SIGNAL & LLM CHAOS STUDIO
          </span>
        </div>

        <div className="flex items-center gap-3 font-mono text-[10px] uppercase tracking-[0.18em]">
          <span className="hidden text-[#57534E] sm:inline">V2.4</span>
          <span className="hidden text-[#DCD4C8] sm:inline">/</span>
          <div className="flex items-center gap-1.5 border border-[#DCD4C8] bg-[#F5F1EB] px-2.5 py-1 text-[#1C1917]">
            <span
              className={`h-2 w-2 rounded-full ${
                health ? "bg-[#1E4D3B]" : "bg-[#6E261C]"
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

      <main className="mx-auto flex w-full max-w-7xl flex-col gap-8 px-5 py-7 lg:px-10 lg:py-9">
        {/* EDITORIAL MAGAZINE COVER HERO */}
        <section className="border-b border-[#DCD4C8] pb-8">
          {/* Corner Editorial Folio Labels */}
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2 font-mono text-[10px] uppercase tracking-[0.2em] text-[#57534E]">
            <span>NO. 01 · DETERMINISTIC BENCHMARKING</span>
            <span>KALMAN DSP · OPENROUTER · GUARDED HYBRID</span>
            <span>V2.4</span>
          </div>

          {/* Massive Full-Width Editorial Serif Wordmark */}
          <h1 className="font-display w-full select-none text-center text-[clamp(4.4rem,15.5vw,12.25rem)] font-normal uppercase leading-[0.82] tracking-[-0.04em] text-[#1C1917]">
            EVALFORGE
          </h1>

          {/* Architectural Split: Dark-Espresso 3D Particle Swarm + Floating Magazine CTA */}
          <div className="mt-5 grid grid-cols-1 gap-4 lg:grid-cols-12">
            <div className="relative h-60 overflow-hidden border border-[#181615] bg-[#181615] sm:h-64 lg:col-span-8">
              <ParticleSwarmCanvas
                particleCount={32000}
                dustCount={4500}
                faultIntensity={activeTheme.faultPreview}
                pulseKey={pulseKey}
                isEvaluating={false}
              />
              <div className="pointer-events-none absolute inset-x-3 top-2.5 flex items-center justify-between font-mono text-[10px] uppercase tracking-widest text-[#E7E5E4]">
                <span className="border border-[#2F2B28] bg-[#181615]/85 px-2 py-0.5">
                  36.5K GPU TELEMETRY SWARM
                </span>
                <span className="border border-[#2F2B28] bg-[#181615]/85 px-2 py-0.5 text-[#E5A93C]">
                  MOVE CURSOR TO BEND FIELD
                </span>
              </div>
              <div className="pointer-events-none absolute inset-x-3 bottom-2.5 flex items-center justify-between font-mono text-[10px] text-[#D6D3D1]">
                <span className="border border-[#2F2B28] bg-[#181615]/85 px-2 py-0.5">
                  MODE: {roleDef.shortLabel.toUpperCase()} PREVIEW (FAULT {Math.round(activeTheme.faultPreview * 100)}%)
                </span>
                <span className="hidden border border-[#2F2B28] bg-[#181615]/85 px-2 py-0.5 sm:inline">
                  SCROLL TO MORPH MANIFOLD
                </span>
              </div>
            </div>

            <div className="flex flex-col justify-between border border-[#DCD4C8] bg-[#FAF8F5] p-5 lg:col-span-4">
              <div>
                <div className="font-mono text-[10px] font-semibold uppercase tracking-[0.2em] text-[#6E261C]">
                  Issue Brief
                </div>
                <p className="font-display mt-2 text-2xl italic leading-snug text-[#1C1917]">
                  Stress-test signal filters and language models before production chaos strikes.
                </p>
                <p className="mt-2.5 text-xs leading-relaxed text-[#57534E]">
                  Inject Gaussian noise, packet dropout, latency stalls, and schema corruption—then inspect 3D perspective diffs, Rank upgrades, and Pareto frontiers.
                </p>
              </div>

              <div className="mt-4 pt-3">
                <motion.button
                  type="button"
                  whileHover={{ y: -2, scale: 1.02 }}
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
                  className="inline-flex w-full items-center justify-center gap-2 rounded-full border border-[#181615] bg-[#181615] px-5 py-2.5 font-mono text-xs font-semibold uppercase tracking-widest text-[#FAF8F5] transition-colors hover:border-[#6E261C] hover:bg-[#6E261C]"
                >
                  <span>→ ENTER STUDIO ({roleDef.shortLabel.toUpperCase()})</span>
                </motion.button>
              </div>
            </div>
          </div>
        </section>

        {/* MODULAR BENTO-BOX ROLE GRID + IDENTITY DOCK */}
        <section className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* 4 Bold Richly Colored Bento Tiles */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-12 lg:col-span-8">
            {ROLE_ORDER.map((role) => {
              const def = ROLE_DEFINITIONS[role];
              const theme = ROLE_BENTO_THEME[role];
              const Icon = ROLE_ICONS[role];
              const active = selectedRole === role;

              return (
                <motion.div
                  key={role}
                  whileHover={{ y: -4, scale: 1.008 }}
                  whileTap={{ scale: 0.985 }}
                  transition={{ type: "spring", stiffness: 360, damping: 24 }}
                  onClick={() => handleSelectRole(role)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      handleSelectRole(role);
                    }
                  }}
                  className={`${theme.spanClass} ${theme.cardClass} flex cursor-pointer flex-col justify-between border p-5 transition-shadow ${
                    active
                      ? "ring-2 ring-[#181615] ring-offset-2 ring-offset-[#F5F1EB]"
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
                          className={`${theme.metaClass} font-mono text-[10px] font-semibold uppercase tracking-[0.18em]`}
                        >
                          {theme.tag}
                        </span>
                      </div>
                      <Icon className="h-4 w-4 opacity-90" />
                    </div>

                    <h2 className="font-display text-4xl leading-none tracking-[-0.02em] sm:text-5xl">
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
                      {active ? "● SELECTED TILE" : "SELECT ROLE"}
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
          <aside className="flex flex-col justify-between border border-[#DCD4C8] bg-[#FAF8F5] p-6 lg:col-span-4">
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="border-b border-[#DCD4C8] pb-3">
                <div className="font-mono text-[10px] font-semibold uppercase tracking-[0.2em] text-[#6E261C]">
                  Session Credentials · Tile {activeTheme.index}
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
          </aside>
        </section>
      </main>
    </div>
  );
}

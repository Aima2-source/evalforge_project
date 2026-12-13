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
import { TelemetryLatticeCanvas } from "./TelemetryLatticeCanvas";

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

const ROLE_BADGES: Record<UserRole, { index: string; tag: string }> = {
  student: { index: "01", tag: "PRIMARY LAB FLOW" },
  teacher: { index: "02", tag: "RUBRIC & GRADING" },
  engineer: { index: "03", tag: "TRACES & SWEEPS" },
  architect: { index: "04", tag: "SLA & PARETO" },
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
  const nameInputRef = useRef<HTMLInputElement | null>(null);

  const roleDef = ROLE_DEFINITIONS[selectedRole];
  const demo = DEMO_SESSIONS[selectedRole];

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    onSignIn(selectedRole, displayName, identifier);
  };

  return (
    <div className="flex min-h-screen flex-col bg-[#F5F1EB] text-[#1C1917]">
      {/* Editorial Hairline Header */}
      <header className="flex h-14 items-center justify-between border-b border-[#DCD4C8] bg-[#FAF8F5] px-5 lg:px-10">
        <div className="flex items-center gap-3">
          <div className="flex h-7 w-7 items-center justify-center border border-[#141312] bg-[#141312] text-[#FAF8F5]">
            <Activity className="h-4 w-4 stroke-[1.75]" />
          </div>
          <span className="font-mono text-[11px] font-semibold uppercase tracking-[0.18em] text-[#1C1917]">
            Edition 01 · Fault Studio
          </span>
        </div>

        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2 border border-[#DCD4C8] bg-[#F5F1EB] px-2.5 py-1 font-mono text-[11px]">
            <span
              className={`h-2 w-2 rounded-full ${
                health ? "bg-[#1E4D3B]" : "bg-[#B45309]"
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

      <main className="mx-auto flex w-full max-w-7xl flex-1 flex-col gap-8 px-5 py-8 lg:px-10 lg:py-10">
        {/* GIANT EDITORIAL HERO HEADER */}
        <section className="border-b border-[#DCD4C8] pb-8">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2 font-mono text-[11px] uppercase tracking-[0.2em] text-[#57534E]">
            <span>00 / Fault-Injected Telemetry & LLM Evaluation</span>
            <span>Kalman DSP · OpenRouter Free Tier · Hybrid Guardrail</span>
          </div>

          <div className="grid grid-cols-1 items-end gap-6 lg:grid-cols-12">
            <div className="lg:col-span-7">
              <h1 className="font-display text-[clamp(3.6rem,9.5vw,7.75rem)] font-black uppercase leading-[0.86] tracking-[-0.045em] text-[#1C1917]">
                EVALFORGE
              </h1>
              <div className="mt-5 flex flex-wrap items-center gap-4">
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
                  className="inline-flex items-center gap-2.5 rounded-full border border-[#141312] bg-[#141312] px-5 py-2.5 font-mono text-xs font-semibold uppercase tracking-wider text-[#FAF8F5] transition-colors hover:border-[#1E4D3B] hover:bg-[#1E4D3B]"
                >
                  <span>→ ENTER STUDIO ({roleDef.shortLabel.toUpperCase()})</span>
                </motion.button>
                <span className="max-w-sm text-xs leading-relaxed text-[#57534E]">
                  Benchmark pipeline resilience against noise, packet loss, latency stalls, and schema corruption—with side-by-side kinetic diffs and bilingual study guides.
                </span>
              </div>
            </div>

            <div className="lg:col-span-5">
              <TelemetryLatticeCanvas />
            </div>
          </div>
        </section>

        {/* MODULAR BENTO ROLE GRID + SESSION DOCK */}
        <section className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* 4 Bold Bento Role Cards */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:col-span-8">
            {ROLE_ORDER.map((role) => {
              const def = ROLE_DEFINITIONS[role];
              const meta = ROLE_BADGES[role];
              const Icon = ROLE_ICONS[role];
              const active = selectedRole === role;

              return (
                <motion.div
                  key={role}
                  whileHover={{ y: -4 }}
                  whileTap={{ scale: 0.99 }}
                  transition={{ type: "spring", stiffness: 360, damping: 26 }}
                  onClick={() => setSelectedRole(role)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      setSelectedRole(role);
                    }
                  }}
                  className={`group relative flex cursor-pointer flex-col justify-between border p-5 transition-colors ${
                    active
                      ? "border-[#141312] bg-[#141312] text-[#FAF8F5]"
                      : "border-[#DCD4C8] bg-[#FAF8F5] text-[#1C1917] hover:border-[#1C1917]"
                  }`}
                >
                  <div>
                    {/* Geometric Cutout Badge Row */}
                    <div className="mb-4 flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <span
                          className={`inline-flex h-7 w-7 items-center justify-center border font-mono text-xs font-bold ${
                            active
                              ? "border-[#4ADE80]/40 bg-[#1E4D3B] text-[#FAF8F5]"
                              : "border-[#1C1917] bg-[#EFE9E0] text-[#1C1917]"
                          }`}
                        >
                          {meta.index}
                        </span>
                        <span
                          className={`font-mono text-[10px] uppercase tracking-widest ${
                            active ? "text-[#A8A29E]" : "text-[#57534E]"
                          }`}
                        >
                          {meta.tag}
                        </span>
                      </div>
                      <Icon
                        className={`h-4 w-4 ${
                          active ? "text-[#4ADE80]" : "text-[#1E4D3B]"
                        }`}
                      />
                    </div>

                    {/* Oversized Condensed Serif Role Title */}
                    <h2 className="font-display text-3xl font-bold tracking-[-0.02em]">
                      {def.label}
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
                      {active ? "SELECTED ROLE" : "SELECT WORKSPACE"}
                    </span>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onQuickDemoLogin(role);
                      }}
                      className={`border px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider transition-colors ${
                        active
                          ? "border-[#4ADE80]/50 bg-[#1E4D3B] text-[#FAF8F5] hover:bg-[#26604A]"
                          : "border-[#DCD4C8] bg-[#EFE9E0] text-[#1C1917] hover:border-[#1E4D3B] hover:bg-[#1E4D3B] hover:text-[#FAF8F5]"
                      }`}
                    >
                      Quick Demo →
                    </button>
                  </div>
                </motion.div>
              );
            })}
          </div>

          {/* Editorial Sign-In Dock */}
          <aside className="flex flex-col justify-between border border-[#DCD4C8] bg-[#FAF8F5] p-6 lg:col-span-4">
            <form onSubmit={handleSubmit} className="space-y-5">
              <div className="border-b border-[#DCD4C8] pb-3">
                <div className="font-mono text-[10px] uppercase tracking-widest text-[#1E4D3B]">
                  Active Selection · {ROLE_BADGES[selectedRole].index}
                </div>
                <h3 className="font-display mt-1 text-2xl font-bold text-[#1C1917]">
                  {roleDef.label} Session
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

            <p className="mt-5 border-t border-[#DCD4C8] pt-3 font-mono text-[10px] leading-relaxed text-[#57534E]">
              Blank fields default to demo identity ({demo.displayName} · {demo.identifier}). Switch roles anytime from the top studio bar.
            </p>
          </aside>
        </section>
      </main>
    </div>
  );
}

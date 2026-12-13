"use client";

import { useState, type FormEvent } from "react";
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

export function LoginGate({
  health,
  apiBaseUrl,
  onSignIn,
  onQuickDemoLogin,
}: LoginGateProps) {
  const [selectedRole, setSelectedRole] = useState<UserRole>("student");
  const [displayName, setDisplayName] = useState<string>("");
  const [identifier, setIdentifier] = useState<string>("");

  const roleDef = ROLE_DEFINITIONS[selectedRole];
  const demo = DEMO_SESSIONS[selectedRole];

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    onSignIn(selectedRole, displayName, identifier);
  };

  return (
    <div className="flex min-h-screen flex-col bg-[#F5F1EB] text-[#1C1917]">
      {/* Minimal Header */}
      <header className="flex h-14 items-center justify-between border-b border-[#DCD4C8] bg-[#FAF8F5] px-6">
        <div className="flex items-center gap-3">
          <div className="flex h-7 w-7 items-center justify-center border border-[#1E4D3B] bg-[#1E4D3B] text-[#FAF8F5]">
            <Activity className="h-4 w-4 stroke-[1.75]" />
          </div>
          <span className="text-sm font-semibold tracking-tight text-[#1C1917]">
            EvalForge
          </span>
          <span className="border-l border-[#DCD4C8] pl-2.5 font-mono text-[11px] uppercase tracking-wider text-[#57534E]">
            Role-Adaptive Evaluation Studio
          </span>
        </div>

        <div className="flex items-center gap-2 border border-[#DCD4C8] bg-[#F5F1EB] px-2.5 py-1 font-mono text-[11px]">
          <span
            className={`h-2 w-2 rounded-full ${
              health ? "bg-[#1E4D3B]" : "bg-[#B45309]"
            }`}
          />
          <span>
            {health
              ? `FastAPI Connected · ${health.registered_candidates} pipelines`
              : `FastAPI Offline (${apiBaseUrl})`}
          </span>
        </div>
      </header>

      {/* Main Editorial Split Layout */}
      <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col justify-center gap-8 px-6 py-10 lg:flex-row lg:items-center lg:gap-12">
        {/* Left Editorial Column */}
        <section className="flex-1 space-y-6">
          <div className="space-y-3">
            <div className="inline-block border border-[#DCD4C8] bg-[#EFE9E0] px-2.5 py-1 font-mono text-[11px] uppercase tracking-wider text-[#57534E]">
              Deterministic Signal & LLM Fault Benchmarking
            </div>
            <h1 className="text-3xl font-semibold tracking-tight text-[#1C1917] sm:text-4xl">
              Sign in to your EvalForge workspace.
            </h1>
            <p className="max-w-xl text-sm leading-relaxed text-[#57534E]">
              Every role connects directly to the FastAPI fault-injection engine—comparing deterministic DSP pipelines, OpenRouter free-tier models, and guarded hybrid chains under noise, packet dropout, latency spikes, and schema corruption.
            </p>
          </div>

          {/* Active Role Preview Card */}
          <div className="border border-[#DCD4C8] bg-[#FAF8F5] p-5">
            <div className="mb-2 flex items-center justify-between border-b border-[#DCD4C8] pb-2">
              <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[#1E4D3B]">
                Selected Workspace · {roleDef.label}
              </span>
              <span className="font-mono text-[11px] text-[#57534E]">
                FastAPI v1 Wired
              </span>
            </div>
            <p className="text-xs leading-relaxed text-[#1C1917]">
              {roleDef.summary}
            </p>
            <ul className="mt-3 space-y-1.5 border-t border-[#DCD4C8] pt-3 font-mono text-[11px] text-[#57534E]">
              {roleDef.highlights.map((item) => (
                <li key={item} className="flex items-center gap-2">
                  <span className="h-1.5 w-1.5 bg-[#1E4D3B]" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>

          {/* Quick Demo Access */}
          <div className="space-y-2">
            <div className="font-mono text-[11px] uppercase tracking-wider text-[#57534E]">
              Quick Demo Session (1-Click Entry)
            </div>
            <div className="flex flex-wrap gap-2">
              {ROLE_ORDER.map((role) => (
                <button
                  key={role}
                  type="button"
                  onClick={() => onQuickDemoLogin(role)}
                  className="border border-[#DCD4C8] bg-[#FAF8F5] px-3 py-1.5 font-mono text-xs text-[#1C1917] transition-colors hover:border-[#1E4D3B] hover:bg-[#EAF1EE]/55"
                >
                  Demo {ROLE_DEFINITIONS[role].shortLabel}
                </button>
              ))}
            </div>
          </div>
        </section>

        {/* Right Login Form Card */}
        <section className="w-full max-w-md border border-[#DCD4C8] bg-[#FAF8F5] p-6">
          <form onSubmit={handleSubmit} className="space-y-5">
            <div>
              <div className="mb-2 font-mono text-[11px] font-semibold uppercase tracking-wider text-[#57534E]">
                1. Choose Workspace Role
              </div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {ROLE_ORDER.map((role) => {
                  const def = ROLE_DEFINITIONS[role];
                  const Icon = ROLE_ICONS[role];
                  const active = selectedRole === role;
                  return (
                    <button
                      key={role}
                      type="button"
                      onClick={() => setSelectedRole(role)}
                      className={`flex items-start gap-2.5 border p-3 text-left transition-colors ${
                        active
                          ? "border-[#1E4D3B] bg-[#EAF1EE]/65"
                          : "border-[#DCD4C8] bg-[#F5F1EB]/75 hover:border-[#C6BCB0]"
                      }`}
                    >
                      <Icon
                        className={`mt-0.5 h-4 w-4 shrink-0 ${
                          active ? "text-[#1E4D3B]" : "text-[#57534E]"
                        }`}
                      />
                      <div>
                        <div className="text-xs font-semibold text-[#1C1917]">
                          {def.label}
                        </div>
                        <div className="mt-0.5 font-mono text-[10px] text-[#57534E]">
                          {role === "student" ? "Primary Lab Flow" : def.shortLabel}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-3 border-t border-[#DCD4C8] pt-4">
              <div className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[#57534E]">
                2. Session Identity
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-[#1C1917]">
                  Full Name
                </label>
                <input
                  type="text"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder={demo.displayName}
                  className="w-full border border-[#DCD4C8] bg-[#F5F1EB] px-3 py-2 text-xs text-[#1C1917] placeholder:text-[#A8A29E] focus:border-[#1E4D3B] focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-[#1C1917]">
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
              className="flex w-full items-center justify-center gap-2 border border-[#1E4D3B] bg-[#1E4D3B] px-4 py-2.5 text-xs font-medium text-[#FAF8F5] transition-colors hover:bg-[#163B2D]"
            >
              <span>Enter {roleDef.label} Workspace</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>

            <p className="font-mono text-[10px] leading-relaxed text-[#57534E]">
              Leaving fields blank defaults to demo identity ({demo.displayName} · {demo.identifier}). Session state persists in localStorage and can be switched anytime from the top bar.
            </p>
          </form>
        </section>
      </main>
    </div>
  );
}

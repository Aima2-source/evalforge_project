"use client";

import { useState } from "react";
import {
  Activity,
  Play,
  RefreshCw,
  Server,
  SlidersHorizontal,
} from "lucide-react";
import type { HealthResponse } from "@/lib/types";

export type StudioTab = "studio" | "sweep" | "history";

interface TopBarProps {
  activeTab: StudioTab;
  onTabChange: (tab: StudioTab) => void;
  health: HealthResponse | null;
  healthError: string | null;
  apiBaseUrl: string;
  onApiBaseUrlChange: (nextUrl: string) => void;
  onRefreshHealth: () => void;
  onRunDiffEval: () => void;
  isRunning: boolean;
}

export function TopBar({
  activeTab,
  onTabChange,
  health,
  healthError,
  apiBaseUrl,
  onApiBaseUrlChange,
  onRefreshHealth,
  onRunDiffEval,
  isRunning,
}: TopBarProps) {
  const [showUrlPopover, setShowUrlPopover] = useState(false);
  const [draftUrl, setDraftUrl] = useState(apiBaseUrl);

  const tabs: { id: StudioTab; label: string }[] = [
    { id: "studio", label: "Studio & Diff Inspector" },
    { id: "sweep", label: "Stress Sweep & Pareto" },
    { id: "history", label: "Test Suites & History" },
  ];

  return (
    <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-[#DCD4C8] bg-[#FAF8F5] px-4 lg:px-6">
      {/* Brand */}
      <div className="flex items-center gap-3">
        <div className="flex h-7 w-7 items-center justify-center border border-[#1E4D3B] bg-[#1E4D3B] text-[#FAF8F5]">
          <Activity className="h-4 w-4 stroke-[1.75]" />
        </div>
        <div className="flex items-baseline gap-2.5">
          <span className="text-sm font-semibold tracking-tight text-[#1C1917]">
            EvalForge
          </span>
          <span className="hidden border-l border-[#DCD4C8] pl-2.5 font-mono text-[11px] uppercase tracking-wider text-[#57534E] sm:inline">
            Telemetry & Fault Studio
          </span>
        </div>
      </div>

      {/* Navigation Tabs */}
      <nav
        aria-label="Workspace views"
        className="flex items-center border border-[#DCD4C8] bg-[#EFE9E0] p-0.5"
      >
        {tabs.map((tab) => {
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => onTabChange(tab.id)}
              className={`px-3 py-1 text-xs font-medium transition-colors ${
                active
                  ? "bg-[#FAF8F5] text-[#1C1917] shadow-[0_1px_0_0_rgba(28,25,23,0.06)]"
                  : "text-[#57534E] hover:text-[#1C1917]"
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </nav>

      {/* Backend Health & Primary Run Action */}
      <div className="relative flex items-center gap-2.5">
        <button
          type="button"
          onClick={() => {
            setDraftUrl(apiBaseUrl);
            setShowUrlPopover((v) => !v);
          }}
          className="hidden items-center gap-2 border border-[#DCD4C8] bg-[#F5F1EB] px-2.5 py-1 text-xs text-[#1C1917] transition-colors hover:border-[#C6BCB0] md:flex"
          title="Configure FastAPI endpoint"
        >
          <span
            className={`h-2 w-2 rounded-full ${
              health ? "bg-[#1E4D3B]" : "bg-[#B45309]"
            }`}
          />
          <span className="font-mono text-[11px]">
            {health
              ? `API OK · ${health.registered_candidates}c / ${health.stored_runs}r`
              : "API Offline"}
          </span>
          <SlidersHorizontal className="h-3 w-3 text-[#57534E]" />
        </button>

        {health && (
          <span
            className={`hidden border px-2 py-1 font-mono text-[11px] xl:inline-block ${
              health.openrouter_configured
                ? "border-[#B8CEC4] bg-[#EAF1EE] text-[#1E4D3B]"
                : "border-[#DCD4C8] bg-[#EFE9E0] text-[#57534E]"
            }`}
          >
            {health.openrouter_configured
              ? "OpenRouter: Live"
              : "OpenRouter: Simulated Fallback"}
          </span>
        )}

        <button
          type="button"
          onClick={onRunDiffEval}
          disabled={isRunning || !health}
          className="inline-flex items-center gap-1.5 border border-[#1E4D3B] bg-[#1E4D3B] px-3 py-1.5 text-xs font-medium text-[#FAF8F5] transition-colors hover:bg-[#163B2D] disabled:cursor-not-allowed disabled:opacity-50"
        >
          {isRunning ? (
            <RefreshCw className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <Play className="h-3.5 w-3.5 fill-current" />
          )}
          <span>{isRunning ? "Evaluating..." : "Run Diff Eval"}</span>
        </button>

        {/* Backend Endpoint Popover */}
        {showUrlPopover && (
          <div className="absolute right-0 top-11 z-40 w-80 border border-[#DCD4C8] bg-[#FAF8F5] p-3 shadow-sm">
            <div className="mb-2 flex items-center justify-between">
              <span className="flex items-center gap-1.5 text-xs font-semibold text-[#1C1917]">
                <Server className="h-3.5 w-3.5 text-[#1E4D3B]" />
                FastAPI Backend Connection
              </span>
              <button
                type="button"
                onClick={onRefreshHealth}
                className="font-mono text-[11px] text-[#1E4D3B] hover:underline"
              >
                Ping
              </button>
            </div>
            <label className="mb-1 block font-mono text-[11px] text-[#57534E]">
              API Base URL
            </label>
            <div className="flex gap-1.5">
              <input
                type="url"
                value={draftUrl}
                onChange={(e) => setDraftUrl(e.target.value)}
                className="w-full border border-[#DCD4C8] bg-[#F5F1EB] px-2 py-1 font-mono text-xs text-[#1C1917] focus:border-[#1E4D3B] focus:outline-none"
                placeholder="http://localhost:8000/api/v1"
              />
              <button
                type="button"
                onClick={() => {
                  onApiBaseUrlChange(draftUrl.trim() || apiBaseUrl);
                  setShowUrlPopover(false);
                }}
                className="border border-[#1E4D3B] bg-[#1E4D3B] px-2.5 py-1 text-xs font-medium text-[#FAF8F5] hover:bg-[#163B2D]"
              >
                Apply
              </button>
            </div>
            {healthError && (
              <p className="mt-2 border-t border-[#DCD4C8] pt-2 font-mono text-[11px] text-[#B45309]">
                {healthError}
              </p>
            )}
          </div>
        )}
      </div>
    </header>
  );
}

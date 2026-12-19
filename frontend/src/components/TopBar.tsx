"use client";

import { useEffect, useState } from "react";
import {
  Activity,
  ChevronDown,
  LogOut,
  Play,
  RefreshCw,
  Server,
  SlidersHorizontal,
} from "lucide-react";
import {
  ROLE_DEFINITIONS,
  ROLE_ORDER,
  type RoleSession,
  type UserRole,
} from "@/lib/roles";
import { DEFAULT_API_BASE_URL } from "@/lib/api";
import type { HealthResponse } from "@/lib/types";

export type StudioTab =
  | "student_lab"
  | "teacher_desk"
  | "architect_sla"
  | "studio"
  | "sweep"
  | "history";

interface TopBarProps {
  session: RoleSession;
  onSwitchRole: (role: UserRole) => void;
  onSignOut: () => void;
  tabs: { id: StudioTab; label: string }[];
  activeTab: StudioTab;
  onTabChange: (tab: StudioTab) => void;
  health: HealthResponse | null;
  healthError: string | null;
  apiBaseUrl: string;
  onApiBaseUrlChange: (nextUrl: string) => void;
  onRefreshHealth: () => void;
  onRunPrimaryAction: () => void;
  primaryActionLabel: string;
  isRunning: boolean;
}

export function TopBar({
  session,
  onSwitchRole,
  onSignOut,
  tabs,
  activeTab,
  onTabChange,
  health,
  healthError,
  apiBaseUrl,
  onApiBaseUrlChange,
  onRefreshHealth,
  onRunPrimaryAction,
  primaryActionLabel,
  isRunning,
}: TopBarProps) {
  const [showUrlPopover, setShowUrlPopover] = useState(false);
  const [showRoleMenu, setShowRoleMenu] = useState(false);
  const [draftUrl, setDraftUrl] = useState(apiBaseUrl);

  useEffect(() => {
    setDraftUrl(apiBaseUrl);
  }, [apiBaseUrl]);

  const roleDef = ROLE_DEFINITIONS[session.role];
  const roleBadgeColor =
    session.role === "student"
      ? "border-[#1E4D3B] bg-[#1E4D3B] text-[#FAF8F5]"
      : session.role === "teacher"
        ? "border-[#6E261C] bg-[#6E261C] text-[#FAF8F5]"
        : session.role === "engineer"
          ? "border-[#D99B26] bg-[#D99B26] text-[#181615]"
          : "border-[#C6BCB0] bg-[#EFE9E0] text-[#1C1917]";

  return (
    <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-3 border-b border-[#DCD4C8] bg-[#FAF8F5] px-4 lg:px-6">
      {/* Brand + Active Role Badge */}
      <div className="flex items-center gap-3">
        <div className="flex h-7 w-7 items-center justify-center border border-[#181615] bg-[#181615] text-[#FAF8F5]">
          <Activity className="h-4 w-4 stroke-[1.75]" />
        </div>
        <div className="flex items-center gap-2.5">
          <span className="font-display text-2xl uppercase leading-none tracking-[-0.02em] text-[#1C1917]">
            EvalForge
          </span>
          <span className="hidden font-mono text-[10px] text-[#57534E] xl:inline">
            V2.4
          </span>
          <span
            className={`hidden border px-2 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider sm:inline-block ${roleBadgeColor}`}
          >
            {roleDef.shortLabel}
          </span>
        </div>
      </div>

      {/* Role-Adapted Navigation Tabs */}
      <nav
        aria-label="Workspace views"
        className="flex items-center overflow-x-auto border border-[#DCD4C8] bg-[#EFE9E0] p-0.5"
      >
        {tabs.map((tab) => {
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => onTabChange(tab.id)}
              className={`whitespace-nowrap px-2.5 py-1 text-xs font-medium transition-colors ${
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

      {/* Right Controls: Health + Role Switcher + Primary Action */}
      <div className="relative flex items-center gap-2">
        <button
          type="button"
          onClick={() => {
            setDraftUrl(apiBaseUrl);
            setShowUrlPopover((v) => !v);
            setShowRoleMenu(false);
          }}
          className="hidden items-center gap-1.5 border border-[#DCD4C8] bg-[#F5F1EB] px-2 py-1 text-xs text-[#1C1917] transition-colors hover:border-[#C6BCB0] xl:flex"
          title="Configure FastAPI endpoint"
        >
          <span
            className={`h-2 w-2 rounded-full ${
              health ? "bg-[#1E4D3B]" : "bg-[#B45309]"
            }`}
          />
          <span className="font-mono text-[11px]">
            {health
              ? `API OK · ${health.registered_candidates}c/${health.stored_runs}r`
              : "API Offline"}
          </span>
          <SlidersHorizontal className="h-3 w-3 text-[#57534E]" />
        </button>

        {/* Top-Bar Role Switcher */}
        <div className="relative">
          <button
            type="button"
            onClick={() => {
              setShowRoleMenu((v) => !v);
              setShowUrlPopover(false);
            }}
            className="flex items-center gap-1.5 border border-[#DCD4C8] bg-[#F5F1EB] px-2.5 py-1 text-xs text-[#1C1917] transition-colors hover:border-[#1E4D3B]"
          >
            <span className="max-w-[110px] truncate font-medium">
              {session.displayName}
            </span>
            <span className="hidden font-mono text-[10px] text-[#57534E] md:inline">
              ({roleDef.shortLabel})
            </span>
            <ChevronDown className="h-3 w-3 text-[#57534E]" />
          </button>

          {showRoleMenu && (
            <div className="absolute right-0 top-9 z-40 w-64 border border-[#DCD4C8] bg-[#FAF8F5] p-2 shadow-sm">
              <div className="border-b border-[#DCD4C8] px-2 pb-2 pt-1">
                <div className="text-xs font-semibold text-[#1C1917]">
                  {session.displayName}
                </div>
                <div className="font-mono text-[10px] text-[#57534E]">
                  {session.identifier} · {roleDef.label}
                </div>
              </div>

              <div className="py-1.5">
                <div className="px-2 pb-1 font-mono text-[10px] uppercase text-[#57534E]">
                  Switch Workspace Role
                </div>
                {ROLE_ORDER.map((role) => {
                  const def = ROLE_DEFINITIONS[role];
                  const active = session.role === role;
                  return (
                    <button
                      key={role}
                      type="button"
                      onClick={() => {
                        onSwitchRole(role);
                        setShowRoleMenu(false);
                      }}
                      className={`flex w-full items-center justify-between px-2 py-1.5 text-left text-xs ${
                        active
                          ? "bg-[#EAF1EE] font-semibold text-[#1E4D3B]"
                          : "text-[#1C1917] hover:bg-[#EFE9E0]"
                      }`}
                    >
                      <span>{def.label}</span>
                      {active && (
                        <span className="font-mono text-[10px]">ACTIVE</span>
                      )}
                    </button>
                  );
                })}
              </div>

              <div className="border-t border-[#DCD4C8] pt-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setShowRoleMenu(false);
                    onSignOut();
                  }}
                  className="flex w-full items-center gap-1.5 px-2 py-1.5 text-xs text-[#991B1B] hover:bg-[#FCECEC]"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  <span>Sign Out / Change Identity</span>
                </button>
              </div>
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={onRunPrimaryAction}
          disabled={isRunning || !health}
          className="inline-flex items-center gap-1.5 border border-[#1E4D3B] bg-[#1E4D3B] px-3 py-1.5 text-xs font-medium text-[#FAF8F5] transition-colors hover:bg-[#163B2D] disabled:cursor-not-allowed disabled:opacity-50"
        >
          {isRunning ? (
            <RefreshCw className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <Play className="h-3.5 w-3.5 fill-current" />
          )}
          <span>{isRunning ? "Running..." : primaryActionLabel}</span>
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
                placeholder={DEFAULT_API_BASE_URL}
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
            {health && (
              <div className="mt-2 font-mono text-[10px] text-[#57534E]">
                OpenRouter:{" "}
                {health.openrouter_configured ? "Live Key Active" : "Simulated Fallback"}
              </div>
            )}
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

"use client";

import { useState } from "react";
import {
  Download,
  ExternalLink,
  History,
  Layers,
  Play,
  RefreshCw,
} from "lucide-react";
import {
  exportRunAsCsv,
  exportRunAsJson,
  exportRunAsMarkdown,
} from "@/lib/export";
import type { PresetSpec, RunSummary, StoredRun } from "@/lib/types";

interface SuitesAndHistoryProps {
  presets: PresetSpec[];
  runs: RunSummary[];
  onRefreshRuns: () => void;
  onRunSuite: (preset: PresetSpec) => Promise<void>;
  onRunAllSuites: () => Promise<void>;
  onInspectRun: (runId: string) => Promise<void>;
  fetchRunDetail: (runId: string) => Promise<StoredRun>;
  isRunning: boolean;
  suiteProgress: string | null;
  backendOnline: boolean;
}

export function SuitesAndHistory({
  presets,
  runs,
  onRefreshRuns,
  onRunSuite,
  onRunAllSuites,
  onInspectRun,
  fetchRunDetail,
  isRunning,
  suiteProgress,
  backendOnline,
}: SuitesAndHistoryProps) {
  const [filterType, setFilterType] = useState<"all" | "evaluate" | "sweep">("all");
  const [exportingRunId, setExportingRunId] = useState<string | null>(null);

  const visibleRuns = runs.filter(
    (r) => filterType === "all" || r.run_type === filterType
  );

  const handleDownload = async (
    runId: string,
    format: "json" | "md" | "csv"
  ) => {
    setExportingRunId(runId);
    try {
      const detail = await fetchRunDetail(runId);
      if (format === "json") exportRunAsJson(detail);
      if (format === "md") exportRunAsMarkdown(detail);
      if (format === "csv") exportRunAsCsv(detail);
    } finally {
      setExportingRunId(null);
    }
  };

  return (
    <div className="flex-1 space-y-6 overflow-y-auto p-4 lg:p-6">
      {/* Predefined Test Suites */}
      <section>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-[#DCD4C8] pb-2">
          <div className="flex items-center gap-2">
            <Layers className="h-4 w-4 text-[#1E4D3B]" />
            <h2 className="text-xs font-semibold uppercase tracking-wider text-[#1C1917]">
              Predefined Fault Test Suites (/api/v1/presets)
            </h2>
          </div>

          <div className="flex items-center gap-2">
            {suiteProgress && (
              <span className="font-mono text-[11px] text-[#1E4D3B]">
                {suiteProgress}
              </span>
            )}
            <button
              type="button"
              disabled={isRunning || !backendOnline || presets.length === 0}
              onClick={onRunAllSuites}
              className="inline-flex items-center gap-1.5 border border-[#1E4D3B] bg-[#1E4D3B] px-3 py-1.5 text-xs font-medium text-[#FAF8F5] hover:bg-[#163B2D] disabled:opacity-50"
            >
              <Play className="h-3.5 w-3.5 fill-current" />
              <span>Run All {presets.length} Suites</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-4">
          {presets.map((preset) => (
            <div
              key={preset.preset_id}
              className="flex flex-col justify-between border border-[#DCD4C8] bg-[#FAF8F5] p-3.5"
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <h3 className="text-sm font-semibold text-[#1C1917]">
                    {preset.name}
                  </h3>
                  <span className="font-mono text-[10px] text-[#57534E]">
                    {preset.recommended_num_samples} samples
                  </span>
                </div>
                <p className="mt-1 text-xs leading-relaxed text-[#57534E]">
                  {preset.description}
                </p>

                <div className="mt-2.5 flex flex-wrap gap-1">
                  {preset.faults.length === 0 ? (
                    <span className="border border-[#B8CEC4] bg-[#EAF1EE] px-1.5 py-0.5 font-mono text-[10px] text-[#1E4D3B]">
                      clean-baseline
                    </span>
                  ) : (
                    preset.faults.map((f) => (
                      <span
                        key={f.fault_type}
                        className="border border-[#E8C9A6] bg-[#FBF1E6] px-1.5 py-0.5 font-mono text-[10px] text-[#B45309]"
                      >
                        {f.fault_type}@{f.severity.toFixed(2)}
                      </span>
                    ))
                  )}
                </div>
              </div>

              <button
                type="button"
                disabled={isRunning || !backendOnline}
                onClick={() => onRunSuite(preset)}
                className="mt-3 flex w-full items-center justify-center gap-1.5 border border-[#DCD4C8] bg-[#F5F1EB] px-2.5 py-1.5 text-xs font-medium text-[#1C1917] transition-colors hover:border-[#1E4D3B] hover:bg-[#EAF1EE]/50 disabled:opacity-50"
              >
                <Play className="h-3 w-3" />
                <span>Run Suite & Inspect Diff</span>
              </button>
            </div>
          ))}
        </div>
      </section>

      {/* Historical Run Ledger */}
      <section className="border border-[#DCD4C8] bg-[#FAF8F5]">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#DCD4C8] bg-[#EFE9E0] px-3.5 py-2">
          <div className="flex items-center gap-2">
            <History className="h-4 w-4 text-[#1E4D3B]" />
            <h2 className="text-xs font-semibold uppercase tracking-wider text-[#1C1917]">
              Run History Ledger ({visibleRuns.length})
            </h2>
          </div>

          <div className="flex items-center gap-2 font-mono text-[11px]">
            <div className="flex border border-[#DCD4C8] bg-[#FAF8F5]">
              {(["all", "evaluate", "sweep"] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setFilterType(t)}
                  className={`px-2.5 py-0.5 capitalize ${
                    filterType === t
                      ? "bg-[#1E4D3B] text-[#FAF8F5]"
                      : "text-[#57534E]"
                  }`}
                >
                  {t}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={onRefreshRuns}
              disabled={!backendOnline}
              className="inline-flex items-center gap-1 border border-[#DCD4C8] bg-[#FAF8F5] px-2 py-0.5 text-[#1C1917] hover:border-[#1E4D3B]"
            >
              <RefreshCw className="h-3 w-3" />
              Refresh
            </button>
          </div>
        </div>

        {visibleRuns.length === 0 ? (
          <div className="p-8 text-center font-mono text-xs text-[#57534E]">
            No runs recorded in the FastAPI RunStore yet. Run an evaluation, stress sweep, or preset suite above.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-[#DCD4C8] bg-[#F5F1EB] font-mono text-[10px] uppercase text-[#57534E]">
                  <th className="px-3.5 py-2">Run ID</th>
                  <th className="px-3.5 py-2">Type</th>
                  <th className="px-3.5 py-2">Created</th>
                  <th className="px-3.5 py-2">Recommended</th>
                  <th className="px-3.5 py-2">Summary</th>
                  <th className="px-3.5 py-2 text-right">Actions & Export</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#DCD4C8]">
                {visibleRuns.map((run) => (
                  <tr key={run.run_id} className="hover:bg-[#EFE9E0]/45">
                    <td className="px-3.5 py-2 font-mono text-[11px] font-semibold text-[#1C1917]">
                      {run.run_id}
                    </td>
                    <td className="px-3.5 py-2 font-mono text-[10px] uppercase">
                      <span
                        className={`border px-1.5 py-0.5 ${
                          run.run_type === "sweep"
                            ? "border-[#E8C9A6] bg-[#FBF1E6] text-[#B45309]"
                            : "border-[#B8CEC4] bg-[#EAF1EE] text-[#1E4D3B]"
                        }`}
                      >
                        {run.run_type}
                      </span>
                    </td>
                    <td className="px-3.5 py-2 font-mono text-[11px] tabular-nums text-[#57534E]">
                      {run.created_at.slice(0, 19).replace("T", " ")} UTC
                    </td>
                    <td className="px-3.5 py-2 font-mono text-[11px] text-[#1E4D3B]">
                      {run.recommended_candidate_id ?? "—"}
                    </td>
                    <td className="px-3.5 py-2 font-mono text-[11px] text-[#57534E]">
                      {run.summary}
                    </td>
                    <td className="px-3.5 py-2">
                      <div className="flex items-center justify-end gap-1 font-mono text-[10px]">
                        <button
                          type="button"
                          onClick={() => onInspectRun(run.run_id)}
                          className="inline-flex items-center gap-1 border border-[#1E4D3B] bg-[#EAF1EE] px-2 py-0.5 font-medium text-[#1E4D3B] hover:bg-[#1E4D3B] hover:text-[#FAF8F5]"
                        >
                          <ExternalLink className="h-3 w-3" />
                          Load
                        </button>
                        <button
                          type="button"
                          disabled={exportingRunId === run.run_id}
                          onClick={() => handleDownload(run.run_id, "json")}
                          className="inline-flex items-center gap-0.5 border border-[#DCD4C8] bg-[#FAF8F5] px-1.5 py-0.5 hover:border-[#1E4D3B]"
                        >
                          <Download className="h-2.5 w-2.5" />
                          JSON
                        </button>
                        <button
                          type="button"
                          disabled={exportingRunId === run.run_id}
                          onClick={() => handleDownload(run.run_id, "md")}
                          className="inline-flex items-center gap-0.5 border border-[#DCD4C8] bg-[#FAF8F5] px-1.5 py-0.5 hover:border-[#1E4D3B]"
                        >
                          MD
                        </button>
                        <button
                          type="button"
                          disabled={exportingRunId === run.run_id}
                          onClick={() => handleDownload(run.run_id, "csv")}
                          className="inline-flex items-center gap-0.5 border border-[#DCD4C8] bg-[#FAF8F5] px-1.5 py-0.5 hover:border-[#1E4D3B]"
                        >
                          CSV
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}

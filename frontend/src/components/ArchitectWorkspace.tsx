"use client";

import { useMemo, useState } from "react";
import { Cpu, Network, Play, ShieldCheck } from "lucide-react";
import type { RoleSession } from "@/lib/roles";
import type {
  CandidateInfo,
  DiffEvaluationBundle,
  PresetSpec,
  SweepRunResult,
} from "@/lib/types";

interface ArchitectWorkspaceProps {
  session: RoleSession;
  candidates: CandidateInfo[];
  presets: PresetSpec[];
  diffBundle: DiffEvaluationBundle | null;
  sweepResult: SweepRunResult | null;
  onRunPresetDiff: (preset: PresetSpec) => Promise<void>;
  onOpenSweepTab: () => void;
  isRunning: boolean;
  backendOnline: boolean;
}

const STAGE_PALETTE: Record<string, string> = {
  schema_sanitizer: "#1E4D3B",
  kalman_prefilter: "#2F6B54",
  kalman_filter: "#1C1917",
  signal_sanitize: "#57534E",
  dsp_classify: "#78716C",
  payload_extract: "#A8A29E",
  threshold_classify: "#B45309",
  prompt_serialization: "#78716C",
  openrouter_inference: "#B45309",
  confidence_gated_llm: "#92400E",
  response_parsing: "#57534E",
  output_guardrail: "#44403C",
};

export function ArchitectWorkspace({
  session,
  candidates,
  presets,
  diffBundle,
  sweepResult,
  onRunPresetDiff,
  onOpenSweepTab,
  isRunning,
  backendOnline,
}: ArchitectWorkspaceProps) {
  const [slaP95Ms, setSlaP95Ms] = useState(500);
  const [slaMinSurvival, setSlaMinSurvival] = useState(0.9);
  const [selectedPresetId, setSelectedPresetId] = useState("extreme-adversarial");

  const activePreset =
    presets.find((p) => p.preset_id === selectedPresetId) ?? presets[0];

  const evalRun = diffBundle?.faulted ?? null;
  const frontierMap = useMemo(() => {
    const map = new Map<
      string,
      { isOptimal: boolean; dominatedBy: string[] }
    >();
    for (const pt of evalRun?.pareto_frontier ?? []) {
      map.set(pt.candidate_id, {
        isOptimal: pt.is_pareto_optimal,
        dominatedBy: pt.dominated_by,
      });
    }
    return map;
  }, [evalRun]);

  return (
    <div className="flex-1 space-y-5 overflow-y-auto p-4 lg:p-6">
      {/* Architecture SLA Control Header */}
      <section className="border border-[#DCD4C8] bg-[#FAF8F5] p-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 font-mono text-[11px] text-[#1E4D3B]">
              <Network className="h-4 w-4" />
              <span>SYSTEM ARCHITECTURE & SLA WORKBENCH · {session.identifier}</span>
            </div>
            <h1 className="mt-1 text-lg font-semibold text-[#1C1917]">
              End-to-End Stage Resilience, Latency & Cost Trade-Offs
            </h1>
          </div>

          <div className="flex flex-wrap items-end gap-2.5">
            <div>
              <label className="mb-1 block font-mono text-[10px] uppercase text-[#57534E]">
                Stress Profile
              </label>
              <select
                value={selectedPresetId}
                onChange={(e) => setSelectedPresetId(e.target.value)}
                className="border border-[#DCD4C8] bg-[#F5F1EB] px-2.5 py-1.5 text-xs"
              >
                {presets.map((p) => (
                  <option key={p.preset_id} value={p.preset_id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block font-mono text-[10px] uppercase text-[#57534E]">
                SLA P95 (ms)
              </label>
              <input
                type="number"
                step={50}
                value={slaP95Ms}
                onChange={(e) => setSlaP95Ms(Number(e.target.value) || 500)}
                className="w-24 border border-[#DCD4C8] bg-[#F5F1EB] px-2 py-1.5 font-mono text-xs"
              />
            </div>
            <div>
              <label className="mb-1 block font-mono text-[10px] uppercase text-[#57534E]">
                Min Survival
              </label>
              <input
                type="number"
                step={0.05}
                min={0}
                max={1}
                value={slaMinSurvival}
                onChange={(e) => setSlaMinSurvival(Number(e.target.value) || 0.9)}
                className="w-24 border border-[#DCD4C8] bg-[#F5F1EB] px-2 py-1.5 font-mono text-xs"
              />
            </div>
            <button
              type="button"
              disabled={isRunning || !backendOnline || !activePreset}
              onClick={() => activePreset && void onRunPresetDiff(activePreset)}
              className="inline-flex items-center gap-1.5 border border-[#1E4D3B] bg-[#1E4D3B] px-3 py-1.5 text-xs font-medium text-[#FAF8F5] hover:bg-[#163B2D] disabled:opacity-50"
            >
              <Play className="h-3.5 w-3.5 fill-current" />
              <span>{isRunning ? "Benchmarking..." : "Run SLA Benchmark"}</span>
            </button>
          </div>
        </div>
      </section>

      {!evalRun ? (
        <section className="border border-[#DCD4C8] bg-[#FAF8F5] p-6">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase text-[#1E4D3B]">
            <Cpu className="h-4 w-4" />
            <span>Registered Topology ({candidates.length} Candidates)</span>
          </div>
          <p className="mt-2 text-xs text-[#57534E]">
            Click <span className="font-semibold text-[#1C1917]">Run SLA Benchmark</span> above to execute an end-to-end fault stress profile on FastAPI and inspect stage-level timing distribution, Pareto dominance, and SLA compliance.
          </p>
        </section>
      ) : (
        <>
          {/* SLA & Cost/Reliability Trade-Off Matrix */}
          <section className="border border-[#DCD4C8] bg-[#FAF8F5]">
            <div className="flex items-center justify-between border-b border-[#DCD4C8] bg-[#EFE9E0] px-4 py-2">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-[#1C1917]">
                SLA Compliance & Pareto Trade-Off Matrix ({evalRun.run_id})
              </h2>
              <span className="font-mono text-[11px] text-[#1E4D3B]">
                Recommended: {evalRun.recommended_candidate_id ?? "N/A"}
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-[#DCD4C8] bg-[#F5F1EB] font-mono text-[10px] uppercase text-[#57534E]">
                    <th className="px-3.5 py-2">Pipeline</th>
                    <th className="px-3.5 py-2">Tier</th>
                    <th className="px-3.5 py-2 text-right">Est $/1K Calls</th>
                    <th className="px-3.5 py-2 text-right">P50 ms</th>
                    <th className="px-3.5 py-2 text-right">P95 ms</th>
                    <th className="px-3.5 py-2 text-right">Survival</th>
                    <th className="px-3.5 py-2 text-right">Accuracy</th>
                    <th className="px-3.5 py-2">Pareto</th>
                    <th className="px-3.5 py-2">SLA Verdict</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#DCD4C8]">
                  {evalRun.candidate_metrics.map((m) => {
                    const pareto = frontierMap.get(m.candidate_id);
                    const slaOk =
                      m.p95_latency_ms <= slaP95Ms &&
                      m.fault_survival_rate >= slaMinSurvival;
                    return (
                      <tr key={m.candidate_id}>
                        <td className="px-3.5 py-2.5">
                          <div className="font-semibold text-[#1C1917]">
                            {m.candidate_name}
                          </div>
                          <div className="font-mono text-[10px] text-[#57534E]">
                            {m.candidate_id}
                          </div>
                        </td>
                        <td className="px-3.5 py-2.5 font-mono text-[11px] uppercase text-[#57534E]">
                          {m.kind} · {m.dominant_mode}
                        </td>
                        <td className="px-3.5 py-2.5 text-right font-mono tabular-nums">
                          ${m.estimated_cost_per_1k_calls.toFixed(2)}
                        </td>
                        <td className="px-3.5 py-2.5 text-right font-mono tabular-nums">
                          {m.p50_latency_ms.toFixed(2)}
                        </td>
                        <td
                          className={`px-3.5 py-2.5 text-right font-mono tabular-nums font-semibold ${
                            m.p95_latency_ms <= slaP95Ms
                              ? "text-[#1E4D3B]"
                              : "text-[#B45309]"
                          }`}
                        >
                          {m.p95_latency_ms.toFixed(2)}
                        </td>
                        <td className="px-3.5 py-2.5 text-right font-mono tabular-nums">
                          {(m.fault_survival_rate * 100).toFixed(1)}%
                        </td>
                        <td className="px-3.5 py-2.5 text-right font-mono tabular-nums">
                          {(m.accuracy * 100).toFixed(1)}%
                        </td>
                        <td className="px-3.5 py-2.5 font-mono text-[10px]">
                          {pareto?.isOptimal ? (
                            <span className="border border-[#B8CEC4] bg-[#EAF1EE] px-1.5 py-0.5 text-[#1E4D3B]">
                              Optimal
                            </span>
                          ) : (
                            <span className="text-[#57534E]">
                              Dominated ({pareto?.dominatedBy.join(", ") || "—"})
                            </span>
                          )}
                        </td>
                        <td className="px-3.5 py-2.5 font-mono text-[11px] font-semibold">
                          {slaOk ? (
                            <span className="text-[#1E4D3B]">MEETS SLA</span>
                          ) : (
                            <span className="text-[#991B1B]">SLA BREACH</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>

          {/* Per-Stage Timing Architecture Breakdown */}
          <section className="border border-[#DCD4C8] bg-[#FAF8F5] p-4">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-[#DCD4C8] pb-2">
              <div className="flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-[#1E4D3B]" />
                <h2 className="text-xs font-semibold uppercase tracking-wider text-[#1C1917]">
                  Mean Stage Latency Architecture (stage_breakdown_ms)
                </h2>
              </div>
              {sweepResult && (
                <button
                  type="button"
                  onClick={onOpenSweepTab}
                  className="font-mono text-[11px] text-[#1E4D3B] hover:underline"
                >
                  View Sweep Breaking Points →
                </button>
              )}
            </div>

            <div className="space-y-3">
              {evalRun.candidate_metrics.map((m) => {
                const entries = Object.entries(m.stage_breakdown_ms);
                const totalMean =
                  entries.reduce((acc, [, v]) => acc + v, 0) || 1;
                return (
                  <div
                    key={m.candidate_id}
                    className="border border-[#DCD4C8] bg-[#F5F1EB] p-3"
                  >
                    <div className="mb-1.5 flex items-center justify-between font-mono text-xs">
                      <span className="font-semibold text-[#1C1917]">
                        {m.candidate_name}
                      </span>
                      <span className="tabular-nums text-[#57534E]">
                        mean {m.mean_latency_ms.toFixed(2)} ms · p95{" "}
                        {m.p95_latency_ms.toFixed(2)} ms
                      </span>
                    </div>

                    <div className="flex h-3 w-full overflow-hidden border border-[#DCD4C8] bg-[#FAF8F5]">
                      {entries.map(([stage, ms]) => (
                        <div
                          key={stage}
                          title={`${stage}: ${ms.toFixed(2)} ms`}
                          style={{
                            width: `${Math.max(3, (ms / totalMean) * 100)}%`,
                            backgroundColor: STAGE_PALETTE[stage] ?? "#57534E",
                          }}
                        />
                      ))}
                    </div>

                    <div className="mt-2 flex flex-wrap gap-3 font-mono text-[10px] text-[#57534E]">
                      {entries.map(([stage, ms]) => (
                        <span key={stage} className="flex items-center gap-1">
                          <span
                            className="inline-block h-2 w-2"
                            style={{
                              backgroundColor: STAGE_PALETTE[stage] ?? "#57534E",
                            }}
                          />
                          <span>
                            {stage}: {ms.toFixed(2)}ms
                          </span>
                        </span>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        </>
      )}
    </div>
  );
}

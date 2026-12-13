"use client";

import { useMemo, useState } from "react";
import {
  Check,
  CheckCircle2,
  Copy,
  Download,
  GitCompare,
  ShieldCheck,
  XCircle,
} from "lucide-react";
import {
  exportRunAsCsv,
  exportRunAsJson,
  exportRunAsMarkdown,
} from "@/lib/export";
import type {
  CandidateMetrics,
  CandidatePrediction,
  CIGateRequest,
  CIGateResponse,
  DiffEvaluationBundle,
  StageMetric,
} from "@/lib/types";

interface DiffInspectorProps {
  bundle: DiffEvaluationBundle | null;
  selectedCandidateId: string | null;
  onSelectCandidateId: (id: string) => void;
  ciThresholds: CIGateRequest;
  onRerunCiGate: (candidateId: string) => void;
  isRunningGate: boolean;
}

function formatPct(value: number): string {
  return `${(value * 100).toFixed(1)}%`;
}

function StageWaterfall({
  stages,
  variant,
}: {
  stages: StageMetric[];
  variant: "baseline" | "faulted";
}) {
  const maxMs = Math.max(...stages.map((s) => s.latency_ms), 1);

  return (
    <div className="space-y-1.5">
      {stages.map((stage, idx) => {
        const widthPct = Math.max(4, Math.min(100, (stage.latency_ms / maxMs) * 100));
        const barColor = !stage.success
          ? "bg-[#991B1B]"
          : variant === "faulted"
            ? "bg-[#B45309]"
            : "bg-[#1E4D3B]";

        return (
          <div key={`${stage.stage_name}-${idx}`} className="text-[11px]">
            <div className="mb-0.5 flex items-center justify-between font-mono">
              <span className="text-[#1C1917]">
                {stage.stage_name}
                {!stage.success && (
                  <span className="ml-1.5 text-[10px] font-semibold text-[#991B1B]">
                    [FAIL]
                  </span>
                )}
              </span>
              <span className="tabular-nums text-[#57534E]">
                {stage.latency_ms.toFixed(2)} ms
              </span>
            </div>
            <div className="h-1.5 w-full bg-[#EFE9E0]">
              <div className={`h-full ${barColor}`} style={{ width: `${widthPct}%` }} />
            </div>
            {stage.detail && (
              <div className="mt-0.5 font-mono text-[10px] text-[#57534E]">
                {stage.detail}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

function PredictionCard({
  title,
  prediction,
  variant,
}: {
  title: string;
  prediction: CandidatePrediction | null;
  variant: "baseline" | "faulted";
}) {
  if (!prediction) {
    return (
      <div className="border border-[#DCD4C8] bg-[#FAF8F5] p-3">
        <div className="mb-2 font-mono text-[11px] font-semibold uppercase text-[#57534E]">
          {title}
        </div>
        <p className="text-xs text-[#57534E]">
          No clean baseline paired with this run. Use &ldquo;Run Baseline vs Fault&rdquo; to generate side-by-side diffs.
        </p>
      </div>
    );
  }

  return (
    <div
      className={`border p-3 ${
        !prediction.survived_fault || prediction.predicted_label === "error"
          ? "border-[#E5B8B8] bg-[#FCECEC]/45"
          : variant === "faulted"
            ? "border-[#E8C9A6] bg-[#FAF8F5]"
            : "border-[#B8CEC4] bg-[#FAF8F5]"
      }`}
    >
      <div className="mb-2.5 flex items-center justify-between border-b border-[#DCD4C8] pb-1.5">
        <span className="font-mono text-[11px] font-semibold uppercase tracking-wide text-[#1C1917]">
          {title}
        </span>
        <span
          className={`border px-1.5 py-0.5 font-mono text-[10px] font-medium ${
            prediction.survived_fault
              ? "border-[#B8CEC4] bg-[#EAF1EE] text-[#1E4D3B]"
              : "border-[#E5B8B8] bg-[#FCECEC] text-[#991B1B]"
          }`}
        >
          {prediction.survived_fault ? "SURVIVED" : "FAILED"}
        </span>
      </div>

      <dl className="mb-3 grid grid-cols-2 gap-x-3 gap-y-1.5 font-mono text-xs">
        <div>
          <dt className="text-[10px] uppercase text-[#57534E]">Predicted Label</dt>
          <dd
            className={`font-semibold ${
              prediction.predicted_label === "error"
                ? "text-[#991B1B]"
                : prediction.predicted_label === "anomaly"
                  ? "text-[#B45309]"
                  : "text-[#1E4D3B]"
            }`}
          >
            {prediction.predicted_label}
          </dd>
        </div>
        <div>
          <dt className="text-[10px] uppercase text-[#57534E]">Estimate</dt>
          <dd className="tabular-nums text-[#1C1917]">
            {prediction.predicted_value !== null
              ? `${prediction.predicted_value.toFixed(4)} mV`
              : "null"}
          </dd>
        </div>
        <div>
          <dt className="text-[10px] uppercase text-[#57534E]">Confidence</dt>
          <dd className="tabular-nums text-[#1C1917]">
            {(prediction.confidence * 100).toFixed(1)}%
          </dd>
        </div>
        <div>
          <dt className="text-[10px] uppercase text-[#57534E]">Total Latency</dt>
          <dd className="tabular-nums text-[#1C1917]">
            {prediction.total_latency_ms.toFixed(2)} ms
          </dd>
        </div>
      </dl>

      {prediction.error && (
        <div className="mb-3 border border-[#E5B8B8] bg-[#FAF8F5] px-2 py-1 font-mono text-[11px] text-[#991B1B]">
          Error: {prediction.error}
        </div>
      )}

      <div className="border-t border-[#DCD4C8] pt-2">
        <div className="mb-1.5 font-mono text-[10px] uppercase text-[#57534E]">
          Per-Stage Execution Waterfall ({prediction.mode})
        </div>
        <StageWaterfall stages={prediction.stage_metrics} variant={variant} />
      </div>
    </div>
  );
}

export function DiffInspector({
  bundle,
  selectedCandidateId,
  onSelectCandidateId,
  ciThresholds,
  onRerunCiGate,
  isRunningGate,
}: DiffInspectorProps) {
  const [sampleIdx, setSampleIdx] = useState(0);
  const [sampleFilter, setSampleFilter] = useState<"all" | "diverged" | "failed">("all");
  const [traceTab, setTraceTab] = useState<"sample" | "faulted" | "baseline" | "gate">("sample");
  const [copied, setCopied] = useState(false);

  const activeCandidateId = useMemo(() => {
    if (!bundle) return null;
    if (
      selectedCandidateId &&
      bundle.faulted.candidate_metrics.some(
        (m) => m.candidate_id === selectedCandidateId
      )
    ) {
      return selectedCandidateId;
    }
    return (
      bundle.faulted.recommended_candidate_id ??
      bundle.faulted.candidate_metrics[0]?.candidate_id ??
      null
    );
  }, [bundle, selectedCandidateId]);

  const baselineMap = useMemo(() => {
    const map = new Map<string, CandidateMetrics>();
    for (const m of bundle?.baseline?.candidate_metrics ?? []) {
      map.set(m.candidate_id, m);
    }
    return map;
  }, [bundle]);

  const frontierMap = useMemo(() => {
    const map = new Map<string, { isOptimal: boolean; dominatedBy: string[] }>();
    for (const pt of bundle?.faulted.pareto_frontier ?? []) {
      map.set(pt.candidate_id, {
        isOptimal: pt.is_pareto_optimal,
        dominatedBy: pt.dominated_by,
      });
    }
    return map;
  }, [bundle]);

  const activeFaultMetric = useMemo(
    () =>
      bundle?.faulted.candidate_metrics.find(
        (m) => m.candidate_id === activeCandidateId
      ) ?? null,
    [bundle, activeCandidateId]
  );

  const activeBaselineMetric = activeCandidateId
    ? baselineMap.get(activeCandidateId) ?? null
    : null;

  const filteredSamples = useMemo(() => {
    if (!activeFaultMetric) return [];
    return activeFaultMetric.sample_results
      .map((faultPred, idx) => ({
        idx,
        faultPred,
        basePred: activeBaselineMetric?.sample_results[idx] ?? null,
      }))
      .filter(({ faultPred, basePred }) => {
        if (sampleFilter === "failed") {
          return !faultPred.survived_fault || faultPred.predicted_label === "error";
        }
        if (sampleFilter === "diverged") {
          return (
            !faultPred.survived_fault ||
            (basePred !== null && basePred.predicted_label !== faultPred.predicted_label)
          );
        }
        return true;
      });
  }, [activeFaultMetric, activeBaselineMetric, sampleFilter]);

  const currentSamplePair =
    filteredSamples[Math.min(sampleIdx, Math.max(0, filteredSamples.length - 1))] ??
    null;

  const rawTraceJson = useMemo(() => {
    if (!bundle) return "";
    if (traceTab === "sample") {
      return JSON.stringify(
        {
          candidate_id: activeCandidateId,
          baseline_sample: currentSamplePair?.basePred ?? null,
          faulted_sample: currentSamplePair?.faultPred ?? null,
        },
        null,
        2
      );
    }
    if (traceTab === "baseline") {
      return JSON.stringify(bundle.baseline ?? { note: "No baseline run" }, null, 2);
    }
    if (traceTab === "gate") {
      return JSON.stringify(bundle.ciGate ?? { note: "CI gate not run yet" }, null, 2);
    }
    return JSON.stringify(bundle.faulted, null, 2);
  }, [bundle, traceTab, activeCandidateId, currentSamplePair]);

  if (!bundle) {
    return (
      <div className="flex flex-1 items-center justify-center p-8">
        <div className="max-w-lg border border-[#DCD4C8] bg-[#FAF8F5] p-6">
          <div className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#1E4D3B]">
            <GitCompare className="h-4 w-4" />
            <span>Execution & Diff Inspector</span>
          </div>
          <h3 className="text-base font-semibold text-[#1C1917]">
            Ready to evaluate pipelines under fault injection
          </h3>
          <p className="mt-2 text-xs leading-relaxed text-[#57534E]">
            Configure your candidates, seed, and fault injectors in the left studio pane, then click{" "}
            <span className="font-semibold text-[#1C1917]">Run Baseline vs Fault</span> to execute deterministic baseline and fault-injected runs against FastAPI and inspect side-by-side diffs, latency percentiles, CI assertions, and raw JSON traces.
          </p>
        </div>
      </div>
    );
  }

  const { baseline, faulted, ciGate } = bundle;
  const recommendedMetric =
    faulted.candidate_metrics.find(
      (m) => m.candidate_id === faulted.recommended_candidate_id
    ) ?? faulted.candidate_metrics[0];
  const recommendedBase = recommendedMetric
    ? baselineMap.get(recommendedMetric.candidate_id)
    : null;
  const paretoCount = faulted.pareto_frontier.filter((p) => p.is_pareto_optimal).length;

  return (
    <div className="flex-1 space-y-5 overflow-y-auto p-4 lg:p-6">
      {/* Top Run Header + Export Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#DCD4C8] pb-3">
        <div>
          <div className="flex items-center gap-2 font-mono text-xs text-[#57534E]">
            <span>RUN {faulted.run_id}</span>
            {baseline && <span>· BASELINE {baseline.run_id}</span>}
            <span>· SEED {faulted.seed}</span>
            <span>· {faulted.num_samples} SAMPLES</span>
          </div>
          <h2 className="mt-0.5 text-base font-semibold text-[#1C1917]">
            Side-by-Side Diff & Benchmark Inspector
          </h2>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => exportRunAsJson(faulted, baseline, ciGate)}
            className="inline-flex items-center gap-1 border border-[#DCD4C8] bg-[#FAF8F5] px-2.5 py-1 font-mono text-[11px] text-[#1C1917] hover:border-[#1E4D3B]"
          >
            <Download className="h-3 w-3" />
            JSON
          </button>
          <button
            type="button"
            onClick={() => exportRunAsMarkdown(faulted, baseline, ciGate)}
            className="inline-flex items-center gap-1 border border-[#DCD4C8] bg-[#FAF8F5] px-2.5 py-1 font-mono text-[11px] text-[#1C1917] hover:border-[#1E4D3B]"
          >
            <Download className="h-3 w-3" />
            MD
          </button>
          <button
            type="button"
            onClick={() => exportRunAsCsv(faulted)}
            className="inline-flex items-center gap-1 border border-[#DCD4C8] bg-[#FAF8F5] px-2.5 py-1 font-mono text-[11px] text-[#1C1917] hover:border-[#1E4D3B]"
          >
            <Download className="h-3 w-3" />
            CSV
          </button>
        </div>
      </div>

      {/* Summary KPI Row */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <div className="border border-[#DCD4C8] bg-[#FAF8F5] p-3">
          <div className="font-mono text-[10px] uppercase text-[#57534E]">
            Recommended (Pareto {paretoCount}/{faulted.pareto_frontier.length})
          </div>
          <div className="mt-1 truncate font-mono text-sm font-semibold text-[#1E4D3B]">
            {faulted.recommended_candidate_id ?? "N/A"}
          </div>
          <div className="mt-0.5 font-mono text-[11px] text-[#57534E]">
            {recommendedMetric ? `${recommendedMetric.kind.toUpperCase()} · ${recommendedMetric.dominant_mode}` : ""}
          </div>
        </div>

        <div className="border border-[#DCD4C8] bg-[#FAF8F5] p-3">
          <div className="font-mono text-[10px] uppercase text-[#57534E]">
            Recommended Accuracy
          </div>
          <div className="mt-1 flex items-baseline gap-2 font-mono">
            <span className="text-lg font-semibold tabular-nums text-[#1C1917]">
              {recommendedMetric ? formatPct(recommendedMetric.accuracy) : "—"}
            </span>
            {recommendedBase && recommendedMetric && (
              <span
                className={`text-xs tabular-nums ${
                  recommendedMetric.accuracy >= recommendedBase.accuracy
                    ? "text-[#1E4D3B]"
                    : "text-[#B45309]"
                }`}
              >
                (base {formatPct(recommendedBase.accuracy)})
              </span>
            )}
          </div>
        </div>

        <div className="border border-[#DCD4C8] bg-[#FAF8F5] p-3">
          <div className="font-mono text-[10px] uppercase text-[#57534E]">
            Fault Survival & P95
          </div>
          <div className="mt-1 flex items-baseline gap-2 font-mono">
            <span className="text-lg font-semibold tabular-nums text-[#1C1917]">
              {recommendedMetric ? formatPct(recommendedMetric.fault_survival_rate) : "—"}
            </span>
            <span className="text-xs tabular-nums text-[#57534E]">
              · P95 {recommendedMetric ? `${recommendedMetric.p95_latency_ms.toFixed(1)} ms` : "—"}
            </span>
          </div>
        </div>

        <div className="border border-[#DCD4C8] bg-[#FAF8F5] p-3">
          <div className="font-mono text-[10px] uppercase text-[#57534E]">
            CI Quality Gate
          </div>
          <div className="mt-1 flex items-center justify-between gap-2">
            {ciGate ? (
              <span
                className={`inline-flex items-center gap-1 font-mono text-sm font-semibold ${
                  ciGate.passed ? "text-[#1E4D3B]" : "text-[#991B1B]"
                }`}
              >
                {ciGate.passed ? (
                  <CheckCircle2 className="h-4 w-4" />
                ) : (
                  <XCircle className="h-4 w-4" />
                )}
                {ciGate.passed ? "PASSED" : "FAILED"}
              </span>
            ) : (
              <span className="font-mono text-xs text-[#57534E]">Pending</span>
            )}
            {activeCandidateId && (
              <button
                type="button"
                disabled={isRunningGate}
                onClick={() => onRerunCiGate(activeCandidateId)}
                className="border border-[#DCD4C8] bg-[#F5F1EB] px-2 py-0.5 font-mono text-[10px] text-[#1C1917] hover:border-[#1E4D3B]"
              >
                {isRunningGate ? "Checking..." : "Test Selected"}
              </button>
            )}
          </div>
          <div className="mt-0.5 truncate font-mono text-[10px] text-[#57534E]">
            {ciGate ? `target: ${ciGate.candidate_id}` : `min acc ${ciThresholds.min_accuracy}`}
          </div>
        </div>
      </div>

      {/* Candidate Comparison Matrix */}
      <section className="border border-[#DCD4C8] bg-[#FAF8F5]">
        <div className="flex items-center justify-between border-b border-[#DCD4C8] bg-[#EFE9E0] px-3 py-2">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-[#1C1917]">
            Candidate Comparison Matrix (Click row to inspect sample diff)
          </h3>
          <span className="font-mono text-[11px] text-[#57534E]">
            Faults:{" "}
            {faulted.faults.length > 0
              ? faulted.faults
                  .map((f) => `${f.fault_type}@${f.severity.toFixed(2)}`)
                  .join(", ")
              : "none (clean)"}
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-[#DCD4C8] bg-[#F5F1EB] font-mono text-[10px] uppercase text-[#57534E]">
                <th className="px-3 py-2">Candidate</th>
                <th className="px-3 py-2">Mode</th>
                <th className="px-3 py-2 text-right">Accuracy (Base → Fault)</th>
                <th className="px-3 py-2 text-right">Survival</th>
                <th className="px-3 py-2 text-right">P50 ms</th>
                <th className="px-3 py-2 text-right">P95 ms</th>
                <th className="px-3 py-2 text-right">MAE</th>
                <th className="px-3 py-2">Pareto</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#DCD4C8]">
              {faulted.candidate_metrics.map((metric) => {
                const base = baselineMap.get(metric.candidate_id);
                const accDelta = base ? metric.accuracy - base.accuracy : 0;
                const pareto = frontierMap.get(metric.candidate_id);
                const isSelected = metric.candidate_id === activeCandidateId;

                return (
                  <tr
                    key={metric.candidate_id}
                    onClick={() => {
                      onSelectCandidateId(metric.candidate_id);
                      setSampleIdx(0);
                    }}
                    className={`cursor-pointer transition-colors ${
                      isSelected
                        ? "bg-[#EAF1EE]/65"
                        : "hover:bg-[#EFE9E0]/55"
                    }`}
                  >
                    <td className="px-3 py-2">
                      <div className="font-medium text-[#1C1917]">
                        {metric.candidate_name}
                      </div>
                      <div className="font-mono text-[10px] text-[#57534E]">
                        {metric.candidate_id} · {metric.kind}
                      </div>
                    </td>
                    <td className="px-3 py-2 font-mono text-[11px] text-[#57534E]">
                      {metric.dominant_mode}
                    </td>
                    <td className="px-3 py-2 text-right font-mono tabular-nums">
                      {base ? (
                        <span>
                          <span className="text-[#57534E]">
                            {formatPct(base.accuracy)}
                          </span>{" "}
                          →{" "}
                          <span className="font-semibold text-[#1C1917]">
                            {formatPct(metric.accuracy)}
                          </span>
                          <span
                            className={`ml-1.5 text-[10px] ${
                              accDelta < -0.05 ? "text-[#B45309]" : "text-[#1E4D3B]"
                            }`}
                          >
                            ({accDelta >= 0 ? "+" : ""}
                            {(accDelta * 100).toFixed(1)}%)
                          </span>
                        </span>
                      ) : (
                        <span className="font-semibold text-[#1C1917]">
                          {formatPct(metric.accuracy)}
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-2 text-right font-mono tabular-nums">
                      <span
                        className={
                          metric.fault_survival_rate >= 0.85
                            ? "font-semibold text-[#1E4D3B]"
                            : "font-semibold text-[#B45309]"
                        }
                      >
                        {formatPct(metric.fault_survival_rate)}
                      </span>
                    </td>
                    <td className="px-3 py-2 text-right font-mono tabular-nums text-[#1C1917]">
                      {metric.p50_latency_ms.toFixed(2)}
                    </td>
                    <td className="px-3 py-2 text-right font-mono tabular-nums text-[#1C1917]">
                      {metric.p95_latency_ms.toFixed(2)}
                    </td>
                    <td className="px-3 py-2 text-right font-mono tabular-nums text-[#57534E]">
                      {metric.mae !== null ? metric.mae.toFixed(3) : "—"}
                    </td>
                    <td className="px-3 py-2">
                      {pareto?.isOptimal ? (
                        <span className="inline-block border border-[#B8CEC4] bg-[#EAF1EE] px-1.5 py-0.5 font-mono text-[10px] font-medium text-[#1E4D3B]">
                          Optimal
                        </span>
                      ) : (
                        <span
                          className="font-mono text-[10px] text-[#57534E]"
                          title={
                            pareto?.dominatedBy.length
                              ? `Dominated by: ${pareto.dominatedBy.join(", ")}`
                              : undefined
                          }
                        >
                          Dominated ({pareto?.dominatedBy.length ?? 0})
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* CI Gate Assertions */}
      {ciGate && (
        <section className="border border-[#DCD4C8] bg-[#FAF8F5] p-3">
          <div className="mb-2 flex items-center justify-between">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-[#1C1917]">
              <ShieldCheck className="h-4 w-4 text-[#1E4D3B]" />
              <span>CI/CD Gate Assertions — {ciGate.candidate_id}</span>
            </div>
            <span className="font-mono text-[11px] text-[#57534E]">
              {ciGate.summary}
            </span>
          </div>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            {ciGate.checks.map((chk) => (
              <div
                key={chk.metric_name}
                className={`flex items-center justify-between border px-2.5 py-2 font-mono text-xs ${
                  chk.passed
                    ? "border-[#B8CEC4] bg-[#EAF1EE]/50"
                    : "border-[#E5B8B8] bg-[#FCECEC]/50"
                }`}
              >
                <div>
                  <div className="text-[10px] uppercase text-[#57534E]">
                    {chk.metric_name}
                  </div>
                  <div className="font-semibold tabular-nums text-[#1C1917]">
                    {chk.actual_value.toFixed(3)}{" "}
                    <span className="text-[10px] font-normal text-[#57534E]">
                      ({chk.threshold})
                    </span>
                  </div>
                </div>
                <span
                  className={`text-[10px] font-semibold ${
                    chk.passed ? "text-[#1E4D3B]" : "text-[#991B1B]"
                  }`}
                >
                  {chk.passed ? "PASS" : "FAIL"}
                </span>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Side-by-Side Sample Diff Inspector */}
      {activeFaultMetric && (
        <section className="border border-[#DCD4C8] bg-[#FAF8F5]">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#DCD4C8] bg-[#EFE9E0] px-3 py-2">
            <div>
              <h3 className="text-xs font-semibold uppercase tracking-wider text-[#1C1917]">
                Sample Diff Inspector — {activeFaultMetric.candidate_name}
              </h3>
            </div>
            <div className="flex flex-wrap items-center gap-2 font-mono text-[11px]">
              <div className="flex border border-[#DCD4C8] bg-[#FAF8F5]">
                {(["all", "diverged", "failed"] as const).map((f) => (
                  <button
                    key={f}
                    type="button"
                    onClick={() => {
                      setSampleFilter(f);
                      setSampleIdx(0);
                    }}
                    className={`px-2 py-0.5 capitalize ${
                      sampleFilter === f
                        ? "bg-[#1E4D3B] text-[#FAF8F5]"
                        : "text-[#57534E] hover:text-[#1C1917]"
                    }`}
                  >
                    {f}
                  </button>
                ))}
              </div>
              <span className="text-[#57534E]">
                {filteredSamples.length > 0
                  ? `${Math.min(sampleIdx + 1, filteredSamples.length)} / ${filteredSamples.length}`
                  : "0 matches"}
              </span>
              <button
                type="button"
                disabled={sampleIdx <= 0}
                onClick={() => setSampleIdx((i) => Math.max(0, i - 1))}
                className="border border-[#DCD4C8] bg-[#FAF8F5] px-2 py-0.5 disabled:opacity-40"
              >
                Prev
              </button>
              <button
                type="button"
                disabled={sampleIdx >= filteredSamples.length - 1}
                onClick={() =>
                  setSampleIdx((i) => Math.min(filteredSamples.length - 1, i + 1))
                }
                className="border border-[#DCD4C8] bg-[#FAF8F5] px-2 py-0.5 disabled:opacity-40"
              >
                Next
              </button>
            </div>
          </div>

          <div className="p-3">
            {currentSamplePair ? (
              <div>
                <div className="mb-2 font-mono text-xs text-[#57534E]">
                  Inspecting{" "}
                  <span className="font-semibold text-[#1C1917]">
                    {currentSamplePair.faultPred.sample_id}
                  </span>
                </div>
                <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                  <PredictionCard
                    title="Baseline Output (Clean)"
                    prediction={currentSamplePair.basePred}
                    variant="baseline"
                  />
                  <PredictionCard
                    title="Fault-Injected Output"
                    prediction={currentSamplePair.faultPred}
                    variant="faulted"
                  />
                </div>
              </div>
            ) : (
              <p className="py-4 text-center font-mono text-xs text-[#57534E]">
                No samples matched the &ldquo;{sampleFilter}&rdquo; filter for this candidate.
              </p>
            )}
          </div>
        </section>
      )}

      {/* Raw JSON Trace Inspector */}
      <section className="border border-[#DCD4C8] bg-[#FAF8F5]">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#DCD4C8] bg-[#EFE9E0] px-3 py-1.5">
          <div className="flex items-center gap-1 font-mono text-[11px]">
            {[
              { id: "sample", label: "Sample Diff JSON" },
              { id: "faulted", label: "Faulted Run JSON" },
              { id: "baseline", label: "Baseline Run JSON" },
              { id: "gate", label: "CI Gate JSON" },
            ].map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() =>
                  setTraceTab(t.id as "sample" | "faulted" | "baseline" | "gate")
                }
                className={`px-2.5 py-1 ${
                  traceTab === t.id
                    ? "border border-[#DCD4C8] bg-[#FAF8F5] font-semibold text-[#1C1917]"
                    : "text-[#57534E] hover:text-[#1C1917]"
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => {
              navigator.clipboard.writeText(rawTraceJson);
              setCopied(true);
              setTimeout(() => setCopied(false), 1500);
            }}
            className="inline-flex items-center gap-1 border border-[#DCD4C8] bg-[#FAF8F5] px-2 py-0.5 font-mono text-[10px] text-[#1C1917] hover:border-[#1E4D3B]"
          >
            {copied ? <Check className="h-3 w-3 text-[#1E4D3B]" /> : <Copy className="h-3 w-3" />}
            {copied ? "Copied" : "Copy JSON"}
          </button>
        </div>

        <pre className="max-h-72 overflow-auto bg-[#F5F1EB] p-3 font-mono text-[11px] leading-relaxed text-[#1C1917]">
          {rawTraceJson}
        </pre>
      </section>
    </div>
  );
}

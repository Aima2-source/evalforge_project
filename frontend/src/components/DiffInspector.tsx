"use client";

import { useMemo, useState } from "react";
import { motion } from "framer-motion";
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

function scoreToGrade(acc: number, surv: number, gateOk = true): "A" | "B" | "C" | "F" {
  if (acc >= 0.9 && surv >= 0.9 && gateOk) return "A";
  if (acc >= 0.75 && surv >= 0.8 && gateOk) return "B";
  if (acc >= 0.6 && surv >= 0.6) return "C";
  return "F";
}

function computeRunRank(
  bundle: DiffEvaluationBundle,
  ciThresholds: CIGateRequest
): {
  grade: "A" | "B" | "C" | "F";
  rawGrade: "A" | "B" | "C" | "F";
  upgradeBadge: string | null;
  label: string;
  passingPipelines: number;
  totalPipelines: number;
  passedAssertions: number;
  totalAssertions: number;
  scoreRatio: number;
} {
  const metrics = bundle.faulted.candidate_metrics;
  const totalPipelines = metrics.length;
  const passingPipelines = metrics.filter(
    (m) =>
      m.accuracy >= ciThresholds.min_accuracy &&
      m.fault_survival_rate >= ciThresholds.min_fault_survival_rate &&
      m.p95_latency_ms <= ciThresholds.max_p95_latency_ms
  ).length;

  const checks = bundle.ciGate?.checks ?? [];
  const totalAssertions = checks.length;
  const passedAssertions = checks.filter((c) => c.passed).length;

  const rec =
    metrics.find((m) => m.candidate_id === bundle.faulted.recommended_candidate_id) ??
    metrics[0];

  const acc = rec?.accuracy ?? 0;
  const surv = rec?.fault_survival_rate ?? 0;
  const gateOk = bundle.ciGate ? bundle.ciGate.passed : true;

  let grade: "A" | "B" | "C" | "F" = scoreToGrade(acc, surv, gateOk || passingPipelines > 0);
  if (acc >= 0.9 && surv >= 0.9 && gateOk) grade = "A";
  const label =
    grade === "A"
      ? "Resilient Under Faults"
      : grade === "B"
        ? "Acceptable With Guardrails"
        : grade === "C"
          ? "Partial Fault Drift"
          : "Critical Degradation";

  // Compare against raw-threshold-baseline (or lowest pipeline) to highlight F -> A upgrade
  const rawBaselineMetric =
    metrics.find((m) => m.candidate_id === "raw-threshold-baseline") ??
    metrics.reduce(
      (worst, cur) =>
        cur.accuracy + cur.fault_survival_rate <
        worst.accuracy + worst.fault_survival_rate
          ? cur
          : worst,
      metrics[0]
    );
  const rawGrade = rawBaselineMetric
    ? scoreToGrade(
        rawBaselineMetric.accuracy,
        rawBaselineMetric.fault_survival_rate,
        rawBaselineMetric.accuracy >= ciThresholds.min_accuracy &&
          rawBaselineMetric.fault_survival_rate >= ciThresholds.min_fault_survival_rate
      )
    : grade;

  const rankOrder = { F: 0, C: 1, B: 2, A: 3 } as const;
  const upgradeBadge =
    rankOrder[grade] > rankOrder[rawGrade]
      ? `${rawGrade} → ${grade} RESILIENCE UPGRADE`
      : null;

  const scoreRatio = Math.max(
    0.05,
    Math.min(1, 0.55 * acc + 0.45 * surv)
  );

  return {
    grade,
    rawGrade,
    upgradeBadge,
    label,
    passingPipelines,
    totalPipelines,
    passedAssertions,
    totalAssertions,
    scoreRatio,
  };
}

function StageWaterfall({
  stages,
  variant,
  dark = false,
}: {
  stages: StageMetric[];
  variant: "baseline" | "faulted";
  dark?: boolean;
}) {
  const maxMs = Math.max(...stages.map((s) => s.latency_ms), 1);

  return (
    <div className="space-y-1.5">
      {stages.map((stage, idx) => {
        const ratio = Math.max(0.05, Math.min(1, stage.latency_ms / maxMs));
        const barColor = !stage.success
          ? "bg-[#EF4444]"
          : variant === "faulted"
            ? "bg-[#D97706]"
            : dark
              ? "bg-[#4ADE80]"
              : "bg-[#1E4D3B]";

        return (
          <div key={`${stage.stage_name}-${idx}`} className="text-[11px]">
            <div className="mb-0.5 flex items-center justify-between font-mono">
              <span className={dark ? "text-[#F5F1EB]" : "text-[#1C1917]"}>
                {stage.stage_name}
                {!stage.success && (
                  <span className="ml-1.5 text-[10px] font-semibold text-[#FCA5A5]">
                    [FAIL]
                  </span>
                )}
              </span>
              <span
                className={`tabular-nums ${
                  dark ? "text-[#A8A29E]" : "text-[#57534E]"
                }`}
              >
                {stage.latency_ms.toFixed(2)} ms
              </span>
            </div>
            <div
              className={`h-1.5 w-full overflow-hidden ${
                dark ? "bg-[#2C2825]" : "bg-[#EFE9E0]"
              }`}
            >
              <motion.div
                initial={{ scaleX: 0 }}
                animate={{ scaleX: ratio }}
                transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
                style={{ transformOrigin: "left center" }}
                className={`h-full w-full ${barColor}`}
              />
            </div>
            {stage.detail && (
              <div
                className={`mt-0.5 font-mono text-[10px] ${
                  dark ? "text-[#A8A29E]" : "text-[#57534E]"
                }`}
              >
                {stage.detail}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

function ObsidianDiffCard({
  title,
  prediction,
  baselinePrediction,
  variant,
}: {
  title: string;
  prediction: CandidatePrediction | null;
  baselinePrediction?: CandidatePrediction | null;
  variant: "baseline" | "faulted";
}) {
  const tiltClass =
    variant === "baseline" ? "diff-tilt-left" : "diff-tilt-right";

  if (!prediction) {
    return (
      <div
        className={`${tiltClass} border border-[#2F2B28] bg-[#181615] p-4 text-[#F5F1EB]`}
      >
        <div className="mb-2 font-mono text-[11px] font-semibold uppercase tracking-wider text-[#A8A29E]">
          {title}
        </div>
        <p className="font-mono text-xs leading-relaxed text-[#A8A29E]">
          No clean baseline paired with this run. Run &ldquo;Baseline vs Fault&rdquo; to inspect side-by-side signal deltas.
        </p>
      </div>
    );
  }

  const labelChanged =
    variant === "faulted" &&
    baselinePrediction &&
    baselinePrediction.predicted_label !== prediction.predicted_label;

  const isFailed =
    !prediction.survived_fault || prediction.predicted_label === "error";

  const valueDelta =
    variant === "faulted" &&
    baselinePrediction?.predicted_value != null &&
    prediction.predicted_value != null
      ? prediction.predicted_value - baselinePrediction.predicted_value
      : null;

  return (
    <div
      className={`${tiltClass} border p-4 text-[#F5F1EB] shadow-[0_14px_30px_-14px_rgba(24,22,21,0.55)] ${
        isFailed
          ? "border-[#6E261C] bg-[#181615]"
          : variant === "faulted"
            ? "border-[#B45309] bg-[#181615]"
            : "border-[#1E4D3B] bg-[#181615]"
      }`}
    >
      <div className="mb-3 flex items-center justify-between border-b border-[#2F2B28] pb-2">
        <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[#F5F1EB]">
          {title}
        </span>
        <span
          className={`border px-2 py-0.5 font-mono text-[10px] font-semibold ${
            prediction.survived_fault
              ? "border-[#1E4D3B] bg-[#1E4D3B]/45 text-[#86EFAC]"
              : "border-[#6E261C] bg-[#6E261C]/50 text-[#FCA5A5]"
          }`}
        >
          {prediction.survived_fault ? "+ SURVIVED" : "- FAILED"}
        </span>
      </div>

      {/* Tactile Git-Style Diff Lines */}
      <div className="mb-3 space-y-1 border border-[#2F2B28] bg-[#100F0E] p-2.5 font-mono text-[11px]">
        {variant === "faulted" && baselinePrediction && labelChanged && (
          <div className="bg-[#6E261C]/40 px-2 py-0.5 text-[#FCA5A5] line-through">
            - baseline_label: {baselinePrediction.predicted_label} (
            {baselinePrediction.predicted_value?.toFixed(3) ?? "null"} mV)
          </div>
        )}
        <div
          className={`px-2 py-0.5 ${
            isFailed
              ? "bg-[#6E261C]/40 text-[#FCA5A5] line-through"
              : "bg-[#1E4D3B]/45 text-[#86EFAC]"
          }`}
        >
          {isFailed ? "- " : "+ "}
          label: {prediction.predicted_label} ·{" "}
          {prediction.predicted_value !== null
            ? `${prediction.predicted_value.toFixed(4)} mV`
            : "null"}
          {valueDelta !== null && (
            <span className="ml-2 text-[10px] text-[#D99B26]">
              (Δ {valueDelta >= 0 ? "+" : ""}
              {valueDelta.toFixed(3)})
            </span>
          )}
        </div>

        <div className="flex items-center justify-between px-2 pt-1 text-[10px] text-[#A8A29E]">
          <span>confidence: {(prediction.confidence * 100).toFixed(1)}%</span>
          <span>total: {prediction.total_latency_ms.toFixed(2)} ms</span>
        </div>
      </div>

      {prediction.error && (
        <div className="mb-3 border border-[#6E261C] bg-[#6E261C]/25 px-2.5 py-1.5 font-mono text-[11px] text-[#FCA5A5]">
          - error: {prediction.error}
        </div>
      )}

      <div className="border-t border-[#2F2B28] pt-2.5">
        <div className="mb-2 font-mono text-[10px] uppercase tracking-wider text-[#A8A29E]">
          Stage Waterfall ({prediction.mode})
        </div>
        <StageWaterfall stages={prediction.stage_metrics} variant={variant} dark />
      </div>
    </div>
  );
}

function InlineDiffView({
  basePred,
  faultPred,
}: {
  basePred: CandidatePrediction | null;
  faultPred: CandidatePrediction;
}) {
  const rows = [
    {
      field: "predicted_label",
      baseVal: basePred?.predicted_label ?? "—",
      faultVal: faultPred.predicted_label,
      changed: basePred ? basePred.predicted_label !== faultPred.predicted_label : false,
      failed: faultPred.predicted_label === "error",
    },
    {
      field: "predicted_value",
      baseVal:
        basePred?.predicted_value != null
          ? `${basePred.predicted_value.toFixed(4)} mV`
          : "null",
      faultVal:
        faultPred.predicted_value != null
          ? `${faultPred.predicted_value.toFixed(4)} mV`
          : "null",
      changed:
        basePred?.predicted_value !== faultPred.predicted_value,
      failed: faultPred.predicted_value === null,
    },
    {
      field: "survived_fault",
      baseVal: basePred ? String(basePred.survived_fault) : "—",
      faultVal: String(faultPred.survived_fault),
      changed: basePred ? basePred.survived_fault !== faultPred.survived_fault : false,
      failed: !faultPred.survived_fault,
    },
    {
      field: "total_latency_ms",
      baseVal: basePred ? `${basePred.total_latency_ms.toFixed(2)} ms` : "—",
      faultVal: `${faultPred.total_latency_ms.toFixed(2)} ms`,
      changed: basePred
        ? Math.abs(faultPred.total_latency_ms - basePred.total_latency_ms) > 5
        : false,
      failed: false,
    },
  ];

  return (
    <div className="border border-[#2F2B28] bg-[#181615] p-4 font-mono text-xs text-[#F5F1EB]">
      <div className="mb-2.5 flex items-center justify-between border-b border-[#2F2B28] pb-2 text-[11px] uppercase tracking-wider text-[#A8A29E]">
        <span>Unified Inline Signal & Assertion Diff · {faultPred.sample_id}</span>
        <span>{faultPred.mode}</span>
      </div>
      <div className="space-y-1.5">
        {rows.map((row) => (
          <div
            key={row.field}
            className="border border-[#2F2B28] bg-[#100F0E] p-2"
          >
            <div className="mb-1 text-[10px] uppercase text-[#A8A29E]">
              {row.field}
            </div>
            {basePred && (row.changed || row.failed) && (
              <div className="bg-[#6E261C]/40 px-2 py-0.5 text-[#FCA5A5] line-through">
                - baseline: {row.baseVal}
              </div>
            )}
            <div
              className={`px-2 py-0.5 ${
                row.failed
                  ? "bg-[#6E261C]/40 text-[#FCA5A5] line-through"
                  : "bg-[#1E4D3B]/45 text-[#86EFAC]"
              }`}
            >
              {row.failed ? "- " : "+ "}faulted: {row.faultVal}
              {!row.changed && basePred && (
                <span className="ml-2 text-[10px] text-[#A8A29E]">
                  (held from baseline {row.baseVal})
                </span>
              )}
            </div>
          </div>
        ))}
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
  const [diffLayout, setDiffLayout] = useState<"side" | "inline">("side");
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
        <div className="max-w-xl border border-[#DCD4C8] bg-[#FAF8F5] p-6">
          <div className="mb-2 flex items-center gap-2 font-mono text-[11px] font-semibold uppercase tracking-widest text-[#1E4D3B]">
            <GitCompare className="h-4 w-4" />
            <span>Kinetic Diff & Rank Inspector</span>
          </div>
          <h3 className="font-display text-2xl font-bold text-[#1C1917]">
            Ready to benchmark pipelines under fault injection.
          </h3>
          <p className="mt-2 text-xs leading-relaxed text-[#57534E]">
            Configure candidates, seed, and fault injectors in the studio panel, then click{" "}
            <span className="font-semibold text-[#1C1917]">Run Baseline vs Fault</span> to generate your Rank & Grade verdict, 3D obsidian diff cards, CI assertions, and raw JSON traces.
          </p>
        </div>
      </div>
    );
  }

  const { baseline, faulted, ciGate } = bundle;
  const rank = computeRunRank(bundle, ciThresholds);
  const recommendedMetric =
    faulted.candidate_metrics.find(
      (m) => m.candidate_id === faulted.recommended_candidate_id
    ) ?? faulted.candidate_metrics[0];
  const recommendedBase = recommendedMetric
    ? baselineMap.get(recommendedMetric.candidate_id)
    : null;
  const paretoCount = faulted.pareto_frontier.filter((p) => p.is_pareto_optimal).length;

  const gradeBadgeStyle =
    rank.grade === "A"
      ? "border-[#1E4D3B] bg-[#1E4D3B] text-[#FAF8F5]"
      : rank.grade === "B"
        ? "border-[#4ADE80]/40 bg-[#1E4D3B]/80 text-[#FAF8F5]"
        : rank.grade === "C"
          ? "border-[#B45309] bg-[#B45309] text-[#FAF8F5]"
          : "border-[#991B1B] bg-[#991B1B] text-[#FAF8F5]";

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
      className="flex-1 space-y-5 p-4 lg:p-6"
    >
      {/* RANK & GRADE BADGE HEADER */}
      <section className="border border-[#2F2B28] bg-[#181615] p-5 text-[#F5F1EB]">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <div
              className={`flex h-16 w-20 flex-col items-center justify-center border ${gradeBadgeStyle}`}
            >
              <span className="font-mono text-[9px] uppercase tracking-widest opacity-85">
                RANK
              </span>
              <span className="font-display text-4xl leading-none">
                {rank.grade}
              </span>
            </div>

            <div>
              <div className="flex flex-wrap items-center gap-2 font-mono text-[10px] uppercase tracking-widest text-[#A8A29E]">
                <span>RUN {faulted.run_id}</span>
                {baseline && <span>· BASELINE {baseline.run_id}</span>}
                <span>· SEED {faulted.seed}</span>
                {rank.upgradeBadge && (
                  <span className="border border-[#D99B26]/60 bg-[#D99B26]/20 px-1.5 py-0.5 font-semibold text-[#D99B26]">
                    {rank.upgradeBadge}
                  </span>
                )}
              </div>
              <h2 className="font-display mt-1 text-3xl leading-none tracking-tight text-[#FAF8F5]">
                {rank.label}
              </h2>
              <p className="mt-1.5 font-mono text-[11px] text-[#D6D3D1]">
                {rank.passingPipelines}/{rank.totalPipelines} pipelines met SLA thresholds
                {rank.totalAssertions > 0
                  ? ` · ${rank.passedAssertions}/${rank.totalAssertions} CI gate assertions passed`
                  : ""}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => exportRunAsJson(faulted, baseline, ciGate)}
              className="inline-flex items-center gap-1 border border-[#2F2B28] bg-[#221F1D] px-2.5 py-1 font-mono text-[11px] text-[#F5F1EB] hover:border-[#D99B26]"
            >
              <Download className="h-3 w-3" />
              JSON
            </button>
            <button
              type="button"
              onClick={() => exportRunAsMarkdown(faulted, baseline, ciGate)}
              className="inline-flex items-center gap-1 border border-[#2F2B28] bg-[#221F1D] px-2.5 py-1 font-mono text-[11px] text-[#F5F1EB] hover:border-[#D99B26]"
            >
              <Download className="h-3 w-3" />
              MD
            </button>
            <button
              type="button"
              onClick={() => exportRunAsCsv(faulted)}
              className="inline-flex items-center gap-1 border border-[#2F2B28] bg-[#221F1D] px-2.5 py-1 font-mono text-[11px] text-[#F5F1EB] hover:border-[#D99B26]"
            >
              <Download className="h-3 w-3" />
              CSV
            </button>
          </div>
        </div>

        {/* Smooth Framer Motion Resilience Bar (GPU scaleX only) */}
        <div className="mt-4">
          <div className="mb-1 flex justify-between font-mono text-[10px] uppercase tracking-wider text-[#A8A29E]">
            <span>Composite Fault Resilience Index</span>
            <span className="tabular-nums text-[#86EFAC]">
              {Math.round(rank.scoreRatio * 100)} / 100
            </span>
          </div>
          <div className="h-1.5 w-full overflow-hidden bg-[#2F2B28]">
            <motion.div
              key={faulted.run_id}
              initial={{ scaleX: 0 }}
              animate={{ scaleX: rank.scoreRatio }}
              transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
              style={{ transformOrigin: "left center" }}
              className={`h-full w-full ${
                rank.grade === "A" || rank.grade === "B"
                  ? "bg-[#4ADE80]"
                  : "bg-[#D99B26]"
              }`}
            />
          </div>
        </div>
      </section>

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
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#DCD4C8] bg-[#EFE9E0] px-3 py-2">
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
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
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

      {/* KINETIC 3D OBSIDIAN DIFF INSPECTOR */}
      {activeFaultMetric && (
        <section className="border border-[#DCD4C8] bg-[#FAF8F5]">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#DCD4C8] bg-[#EFE9E0] px-3 py-2">
            <div className="flex items-center gap-2">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-[#1C1917]">
                Kinetic Sample Diff — {activeFaultMetric.candidate_name}
              </h3>
            </div>
            <div className="flex flex-wrap items-center gap-2 font-mono text-[11px]">
              {/* Side-by-Side vs Inline Diff Mode */}
              <div className="flex border border-[#DCD4C8] bg-[#FAF8F5]">
                <button
                  type="button"
                  onClick={() => setDiffLayout("side")}
                  className={`px-2 py-0.5 ${
                    diffLayout === "side"
                      ? "bg-[#181615] text-[#FAF8F5]"
                      : "text-[#57534E]"
                  }`}
                >
                  3D Side-by-Side
                </button>
                <button
                  type="button"
                  onClick={() => setDiffLayout("inline")}
                  className={`px-2 py-0.5 ${
                    diffLayout === "inline"
                      ? "bg-[#181615] text-[#FAF8F5]"
                      : "text-[#57534E]"
                  }`}
                >
                  Inline Diff
                </button>
              </div>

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

          <div className="p-4">
            {currentSamplePair ? (
              <div>
                <div className="mb-3 flex items-center justify-between font-mono text-xs text-[#57534E]">
                  <span>
                    Inspecting{" "}
                    <span className="font-semibold text-[#1C1917]">
                      {currentSamplePair.faultPred.sample_id}
                    </span>
                  </span>
                  <span className="text-[10px] uppercase tracking-wider">
                    Obsidian High-Contrast Diff Mode
                  </span>
                </div>

                {diffLayout === "side" ? (
                  <div className="diff-perspective-stage grid grid-cols-1 gap-4 md:grid-cols-2">
                    <ObsidianDiffCard
                      title="Baseline Output (Clean)"
                      prediction={currentSamplePair.basePred}
                      variant="baseline"
                    />
                    <ObsidianDiffCard
                      title="Fault-Injected Output"
                      prediction={currentSamplePair.faultPred}
                      baselinePrediction={currentSamplePair.basePred}
                      variant="faulted"
                    />
                  </div>
                ) : (
                  <InlineDiffView
                    basePred={currentSamplePair.basePred}
                    faultPred={currentSamplePair.faultPred}
                  />
                )}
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

        <pre className="max-h-72 overflow-auto bg-[#181615] p-3 font-mono text-[11px] leading-relaxed text-[#E7E5E4]">
          {rawTraceJson}
        </pre>
      </section>
    </motion.div>
  );
}

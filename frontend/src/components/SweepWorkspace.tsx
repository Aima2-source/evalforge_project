"use client";

import { useMemo, useState } from "react";
import { Download, Play, TrendingDown } from "lucide-react";
import { FAULT_META, exportRunAsCsv, exportRunAsJson, exportRunAsMarkdown } from "@/lib/export";
import type { CandidateInfo, FaultType, SweepRunResult } from "@/lib/types";

interface SweepWorkspaceProps {
  candidates: CandidateInfo[];
  selectedCandidateIds: string[];
  seed: number;
  deadlineMs: number;
  sweepResult: SweepRunResult | null;
  onRunSweep: (params: {
    faultTypes: FaultType[];
    severities: number[];
    numSamples: number;
    accuracyThreshold: number;
    survivalThreshold: number;
  }) => void;
  isRunning: boolean;
  backendOnline: boolean;
}

const SERIES_COLORS: Record<string, string> = {
  "hybrid-guarded-pipeline": "#1E4D3B",
  "kalman-dsp-chain": "#1C1917",
  "raw-threshold-baseline": "#B45309",
  "openrouter-qwen-2.5-7b": "#57534E",
  "openrouter-llama-3.2-3b": "#854D0E",
};

const ALL_FAULTS: FaultType[] = [
  "gaussian_noise",
  "packet_dropout",
  "latency_spike",
  "schema_corruption",
];

export function SweepWorkspace({
  candidates,
  selectedCandidateIds,
  sweepResult,
  onRunSweep,
  isRunning,
  backendOnline,
}: SweepWorkspaceProps) {
  const [faultTypes, setFaultTypes] = useState<FaultType[]>([
    "gaussian_noise",
    "packet_dropout",
  ]);
  const [severitiesText, setSeveritiesText] = useState(
    "0.0, 0.15, 0.35, 0.60, 0.80"
  );
  const [numSamples, setNumSamples] = useState(12);
  const [accThreshold, setAccThreshold] = useState(0.7);
  const [survThreshold, setSurvThreshold] = useState(0.75);
  const [metricMode, setMetricMode] = useState<"accuracy" | "fault_survival_rate">(
    "accuracy"
  );

  const parsedSeverities = useMemo(() => {
    const vals = severitiesText
      .split(",")
      .map((s) => Number(s.trim()))
      .filter((n) => Number.isFinite(n) && n >= 0 && n <= 1);
    return vals.length > 0 ? vals : [0.0, 0.15, 0.35, 0.6, 0.8];
  }, [severitiesText]);

  const toggleFault = (ft: FaultType) => {
    setFaultTypes((prev) => {
      if (prev.includes(ft)) {
        return prev.length > 1 ? prev.filter((x) => x !== ft) : prev;
      }
      return [...prev, ft];
    });
  };

  const chartData = useMemo(() => {
    if (!sweepResult || sweepResult.points.length === 0) return null;

    const width = 620;
    const height = 240;
    const padL = 44;
    const padR = 20;
    const padT = 18;
    const padB = 34;

    const sevs = sweepResult.points.map((p) => p.severity);
    const minSev = Math.min(...sevs);
    const maxSev = Math.max(...sevs) || 1;
    const spanSev = maxSev - minSev || 1;

    const toX = (sev: number) =>
      padL + ((sev - minSev) / spanSev) * (width - padL - padR);
    const toY = (val: number) =>
      height - padB - val * (height - padT - padB);

    const candIds = sweepResult.points[0].candidate_metrics.map(
      (m) => m.candidate_id
    );

    const series = candIds.map((cid) => {
      const pts = sweepResult.points.map((pt) => {
        const found = pt.candidate_metrics.find((m) => m.candidate_id === cid);
        const yVal = found ? found[metricMode] : 0;
        return {
          sev: pt.severity,
          val: yVal,
          x: toX(pt.severity),
          y: toY(yVal),
        };
      });
      return {
        candidateId: cid,
        color: SERIES_COLORS[cid] ?? "#57534E",
        polyline: pts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" "),
        pts,
      };
    });

    const thresholdVal =
      metricMode === "accuracy" ? accThreshold : survThreshold;
    const thresholdY = toY(thresholdVal);

    return {
      width,
      height,
      padL,
      padR,
      padT,
      padB,
      sevs,
      toX,
      toY,
      series,
      thresholdY,
      thresholdVal,
    };
  }, [sweepResult, metricMode, accThreshold, survThreshold]);

  const paretoChart = useMemo(() => {
    if (!sweepResult || sweepResult.overall_pareto_frontier.length === 0) {
      return null;
    }

    const width = 620;
    const height = 220;
    const padL = 48;
    const padR = 24;
    const padT = 18;
    const padB = 34;

    const pts = sweepResult.overall_pareto_frontier;
    const maxLat = Math.max(...pts.map((p) => p.p95_latency_ms), 10);
    const minAcc = Math.max(
      0,
      Math.min(...pts.map((p) => p.accuracy)) - 0.1
    );
    const accSpan = 1 - minAcc || 1;

    const toX = (lat: number) =>
      padL + (lat / (maxLat * 1.08)) * (width - padL - padR);
    const toY = (acc: number) =>
      height - padB - ((acc - minAcc) / accSpan) * (height - padT - padB);

    const optimalPts = pts
      .filter((p) => p.is_pareto_optimal)
      .sort((a, b) => a.p95_latency_ms - b.p95_latency_ms);

    const frontierLine = optimalPts
      .map((p) => `${toX(p.p95_latency_ms).toFixed(1)},${toY(p.accuracy).toFixed(1)}`)
      .join(" ");

    return {
      width,
      height,
      padL,
      padR,
      padT,
      padB,
      maxLat,
      minAcc,
      pts,
      toX,
      toY,
      frontierLine,
    };
  }, [sweepResult]);

  return (
    <div className="flex flex-1 flex-col lg:flex-row">
      {/* Left Sweep Controls */}
      <aside className="w-full border-b border-[#DCD4C8] bg-[#FAF8F5] p-4 lg:w-[360px] lg:shrink-0 lg:border-b-0 lg:border-r">
        <div className="mb-3 flex items-center gap-2 border-b border-[#DCD4C8] pb-2">
          <TrendingDown className="h-4 w-4 text-[#B45309]" />
          <h2 className="text-xs font-semibold uppercase tracking-wider text-[#1C1917]">
            Stress Sweep Configuration
          </h2>
        </div>

        <div className="space-y-4">
          <div>
            <label className="mb-1.5 block text-xs font-medium text-[#57534E]">
              Fault Types to Sweep Together
            </label>
            <div className="space-y-1.5">
              {ALL_FAULTS.map((ft) => {
                const checked = faultTypes.includes(ft);
                return (
                  <label
                    key={ft}
                    className={`flex cursor-pointer items-center justify-between border px-2.5 py-1.5 text-xs ${
                      checked
                        ? "border-[#E8C9A6] bg-[#FBF1E6]/60 text-[#1C1917]"
                        : "border-[#DCD4C8] bg-[#F5F1EB] text-[#57534E]"
                    }`}
                  >
                    <span className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleFault(ft)}
                        className="h-3.5 w-3.5 accent-[#B45309]"
                      />
                      {FAULT_META[ft].label}
                    </span>
                    <span className="font-mono text-[10px]">{ft}</span>
                  </label>
                );
              })}
            </div>
          </div>

          <div>
            <label className="mb-1 block font-mono text-[10px] uppercase text-[#57534E]">
              Severity Levels [0.0 – 1.0]
            </label>
            <input
              type="text"
              value={severitiesText}
              onChange={(e) => setSeveritiesText(e.target.value)}
              className="w-full border border-[#DCD4C8] bg-[#F5F1EB] px-2.5 py-1.5 font-mono text-xs text-[#1C1917] focus:border-[#1E4D3B] focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-3 gap-2">
            <div>
              <label className="mb-1 block font-mono text-[10px] text-[#57534E]">
                Samples
              </label>
              <input
                type="number"
                min={2}
                max={100}
                value={numSamples}
                onChange={(e) =>
                  setNumSamples(Math.max(2, Math.min(100, Number(e.target.value) || 10)))
                }
                className="w-full border border-[#DCD4C8] bg-[#F5F1EB] px-2 py-1 font-mono text-xs"
              />
            </div>
            <div>
              <label className="mb-1 block font-mono text-[10px] text-[#57534E]">
                Acc Gate
              </label>
              <input
                type="number"
                min={0}
                max={1}
                step={0.05}
                value={accThreshold}
                onChange={(e) => setAccThreshold(Number(e.target.value) || 0.7)}
                className="w-full border border-[#DCD4C8] bg-[#F5F1EB] px-2 py-1 font-mono text-xs"
              />
            </div>
            <div>
              <label className="mb-1 block font-mono text-[10px] text-[#57534E]">
                Surv Gate
              </label>
              <input
                type="number"
                min={0}
                max={1}
                step={0.05}
                value={survThreshold}
                onChange={(e) => setSurvThreshold(Number(e.target.value) || 0.75)}
                className="w-full border border-[#DCD4C8] bg-[#F5F1EB] px-2 py-1 font-mono text-xs"
              />
            </div>
          </div>

          <div className="border border-[#DCD4C8] bg-[#F5F1EB] p-2.5 font-mono text-[11px] text-[#57534E]">
            Evaluating{" "}
            <span className="font-semibold text-[#1C1917]">
              {selectedCandidateIds.length || candidates.length}
            </span>{" "}
            candidates across{" "}
            <span className="font-semibold text-[#1C1917]">
              {parsedSeverities.length}
            </span>{" "}
            severity points.
          </div>

          <button
            type="button"
            disabled={isRunning || !backendOnline}
            onClick={() =>
              onRunSweep({
                faultTypes,
                severities: parsedSeverities,
                numSamples,
                accuracyThreshold: accThreshold,
                survivalThreshold: survThreshold,
              })
            }
            className="flex w-full items-center justify-center gap-1.5 border border-[#1E4D3B] bg-[#1E4D3B] px-3 py-2 text-xs font-medium text-[#FAF8F5] transition-colors hover:bg-[#163B2D] disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Play className="h-3.5 w-3.5 fill-current" />
            <span>{isRunning ? "Running Sweep..." : "Run Stress Sweep"}</span>
          </button>
        </div>
      </aside>

      {/* Right Sweep Analytics */}
      <main className="flex-1 space-y-5 overflow-y-auto p-4 lg:p-6">
        {!sweepResult ? (
          <div className="border border-[#DCD4C8] bg-[#FAF8F5] p-6">
            <h3 className="text-sm font-semibold text-[#1C1917]">
              Multi-Severity Stress Sweep & Breaking Point Lab
            </h3>
            <p className="mt-1.5 text-xs leading-relaxed text-[#57534E]">
              Triggers <code className="font-mono text-[#1C1917]">POST /api/v1/sweep</code> across{" "}
              <code className="font-mono text-[#1C1917]">[0.0, 0.15, 0.35, 0.60, 0.80]</code> to identify where each DSP, OpenRouter LLM, and hybrid candidate drops below your SLA thresholds and maps the overall Pareto frontier.
            </p>
          </div>
        ) : (
          <>
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#DCD4C8] pb-3">
              <div>
                <div className="font-mono text-xs text-[#57534E]">
                  SWEEP {sweepResult.run_id} · FAULTS [{sweepResult.fault_types.join(", ")}]
                </div>
                <h2 className="text-base font-semibold text-[#1C1917]">
                  Degradation Curve & Pareto Frontier
                </h2>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => exportRunAsJson(sweepResult)}
                  className="inline-flex items-center gap-1 border border-[#DCD4C8] bg-[#FAF8F5] px-2.5 py-1 font-mono text-[11px] hover:border-[#1E4D3B]"
                >
                  <Download className="h-3 w-3" />
                  JSON
                </button>
                <button
                  type="button"
                  onClick={() => exportRunAsMarkdown(sweepResult)}
                  className="inline-flex items-center gap-1 border border-[#DCD4C8] bg-[#FAF8F5] px-2.5 py-1 font-mono text-[11px] hover:border-[#1E4D3B]"
                >
                  <Download className="h-3 w-3" />
                  MD
                </button>
                <button
                  type="button"
                  onClick={() => exportRunAsCsv(sweepResult)}
                  className="inline-flex items-center gap-1 border border-[#DCD4C8] bg-[#FAF8F5] px-2.5 py-1 font-mono text-[11px] hover:border-[#1E4D3B]"
                >
                  <Download className="h-3 w-3" />
                  CSV
                </button>
              </div>
            </div>

            {/* Degradation Curve */}
            {chartData && (
              <section className="border border-[#DCD4C8] bg-[#FAF8F5] p-4">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-[#1C1917]">
                    Severity Degradation Curve
                  </h3>
                  <div className="flex border border-[#DCD4C8] bg-[#EFE9E0] font-mono text-[11px]">
                    <button
                      type="button"
                      onClick={() => setMetricMode("accuracy")}
                      className={`px-2.5 py-1 ${
                        metricMode === "accuracy"
                          ? "bg-[#FAF8F5] font-semibold text-[#1C1917]"
                          : "text-[#57534E]"
                      }`}
                    >
                      Accuracy
                    </button>
                    <button
                      type="button"
                      onClick={() => setMetricMode("fault_survival_rate")}
                      className={`px-2.5 py-1 ${
                        metricMode === "fault_survival_rate"
                          ? "bg-[#FAF8F5] font-semibold text-[#1C1917]"
                          : "text-[#57534E]"
                      }`}
                    >
                      Survival Rate
                    </button>
                  </div>
                </div>

                <svg
                  viewBox={`0 0 ${chartData.width} ${chartData.height}`}
                  className="w-full border border-[#DCD4C8] bg-[#F5F1EB]"
                >
                  {[0, 0.25, 0.5, 0.75, 1.0].map((tick) => {
                    const y = chartData.toY(tick);
                    return (
                      <g key={tick}>
                        <line
                          x1={chartData.padL}
                          x2={chartData.width - chartData.padR}
                          y1={y}
                          y2={y}
                          stroke="#DCD4C8"
                          strokeWidth={1}
                        />
                        <text
                          x={chartData.padL - 6}
                          y={y + 3}
                          textAnchor="end"
                          fontSize={10}
                          fill="#57534E"
                          fontFamily="monospace"
                        >
                          {Math.round(tick * 100)}%
                        </text>
                      </g>
                    );
                  })}

                  {/* Threshold Line */}
                  <line
                    x1={chartData.padL}
                    x2={chartData.width - chartData.padR}
                    y1={chartData.thresholdY}
                    y2={chartData.thresholdY}
                    stroke="#B45309"
                    strokeDasharray="4 4"
                    strokeWidth={1.2}
                  />

                  {chartData.sevs.map((sev) => {
                    const x = chartData.toX(sev);
                    return (
                      <text
                        key={sev}
                        x={x}
                        y={chartData.height - 10}
                        textAnchor="middle"
                        fontSize={10}
                        fill="#57534E"
                        fontFamily="monospace"
                      >
                        {sev.toFixed(2)}
                      </text>
                    );
                  })}

                  {chartData.series.map((s) => (
                    <g key={s.candidateId}>
                      <polyline
                        fill="none"
                        stroke={s.color}
                        strokeWidth={2}
                        points={s.polyline}
                      />
                      {s.pts.map((pt, idx) => (
                        <circle
                          key={idx}
                          cx={pt.x}
                          cy={pt.y}
                          r={3.5}
                          fill={s.color}
                          stroke="#FAF8F5"
                          strokeWidth={1}
                        >
                          <title>{`${s.candidateId} @ sev ${pt.sev}: ${(pt.val * 100).toFixed(1)}%`}</title>
                        </circle>
                      ))}
                    </g>
                  ))}
                </svg>

                <div className="mt-2.5 flex flex-wrap gap-3 font-mono text-[11px]">
                  {chartData.series.map((s) => (
                    <span key={s.candidateId} className="flex items-center gap-1.5">
                      <span
                        className="inline-block h-2 w-3"
                        style={{ backgroundColor: s.color }}
                      />
                      <span className="text-[#1C1917]">{s.candidateId}</span>
                    </span>
                  ))}
                  <span className="ml-auto text-[#B45309]">
                    --- threshold {(chartData.thresholdVal * 100).toFixed(0)}%
                  </span>
                </div>
              </section>
            )}

            {/* Pareto Frontier Chart + Breaking Points Table */}
            <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
              {paretoChart && (
                <section className="border border-[#DCD4C8] bg-[#FAF8F5] p-4">
                  <h3 className="mb-3 text-xs font-semibold uppercase tracking-wider text-[#1C1917]">
                    Overall Pareto Frontier (Accuracy vs P95 Latency)
                  </h3>
                  <svg
                    viewBox={`0 0 ${paretoChart.width} ${paretoChart.height}`}
                    className="w-full border border-[#DCD4C8] bg-[#F5F1EB]"
                  >
                    {[paretoChart.minAcc, (paretoChart.minAcc + 1) / 2, 1].map((acc) => {
                      const y = paretoChart.toY(acc);
                      return (
                        <g key={acc}>
                          <line
                            x1={paretoChart.padL}
                            x2={paretoChart.width - paretoChart.padR}
                            y1={y}
                            y2={y}
                            stroke="#DCD4C8"
                          />
                          <text
                            x={paretoChart.padL - 6}
                            y={y + 3}
                            textAnchor="end"
                            fontSize={10}
                            fill="#57534E"
                            fontFamily="monospace"
                          >
                            {(acc * 100).toFixed(0)}%
                          </text>
                        </g>
                      );
                    })}

                    <polyline
                      fill="none"
                      stroke="#1E4D3B"
                      strokeDasharray="4 3"
                      strokeWidth={1.5}
                      points={paretoChart.frontierLine}
                    />

                    {paretoChart.pts.map((pt) => {
                      const cx = paretoChart.toX(pt.p95_latency_ms);
                      const cy = paretoChart.toY(pt.accuracy);
                      return (
                        <g key={pt.candidate_id}>
                          <circle
                            cx={cx}
                            cy={cy}
                            r={pt.is_pareto_optimal ? 6 : 4.5}
                            fill={pt.is_pareto_optimal ? "#1E4D3B" : "#A8A29E"}
                            stroke="#FAF8F5"
                            strokeWidth={1.5}
                          >
                            <title>{`${pt.candidate_id}: acc=${(pt.accuracy * 100).toFixed(1)}%, p95=${pt.p95_latency_ms.toFixed(1)}ms`}</title>
                          </circle>
                          <text
                            x={cx + 8}
                            y={cy + 3}
                            fontSize={10}
                            fill="#1C1917"
                            fontFamily="monospace"
                          >
                            {pt.candidate_id}
                          </text>
                        </g>
                      );
                    })}

                    <text
                      x={paretoChart.width / 2}
                      y={paretoChart.height - 8}
                      textAnchor="middle"
                      fontSize={10}
                      fill="#57534E"
                      fontFamily="monospace"
                    >
                      Max P95 Latency (ms) · 0 to {paretoChart.maxLat.toFixed(0)} ms
                    </text>
                  </svg>
                </section>
              )}

              <section className="border border-[#DCD4C8] bg-[#FAF8F5] p-4">
                <h3 className="mb-3 text-xs font-semibold uppercase tracking-wider text-[#1C1917]">
                  Breaking Point Analysis
                </h3>
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-left text-xs">
                    <thead>
                      <tr className="border-b border-[#DCD4C8] bg-[#EFE9E0] font-mono text-[10px] uppercase text-[#57534E]">
                        <th className="px-2.5 py-2">Candidate</th>
                        <th className="px-2.5 py-2 text-right">Breaks At</th>
                        <th className="px-2.5 py-2 text-right">Max Safe</th>
                        <th className="px-2.5 py-2">Reason</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#DCD4C8]">
                      {sweepResult.breaking_points.map((bp) => (
                        <tr key={bp.candidate_id}>
                          <td className="px-2.5 py-2 font-mono text-[11px] font-medium text-[#1C1917]">
                            {bp.candidate_id}
                          </td>
                          <td className="px-2.5 py-2 text-right font-mono tabular-nums">
                            {bp.breaking_severity !== null ? (
                              <span className="font-semibold text-[#B45309]">
                                {bp.breaking_severity.toFixed(2)}
                              </span>
                            ) : (
                              <span className="font-semibold text-[#1E4D3B]">
                                None
                              </span>
                            )}
                          </td>
                          <td className="px-2.5 py-2 text-right font-mono tabular-nums text-[#1C1917]">
                            {bp.max_survivable_severity.toFixed(2)}
                          </td>
                          <td className="px-2.5 py-2 font-mono text-[11px] text-[#57534E]">
                            {bp.reason ?? "Held thresholds across sweep"}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            </div>
          </>
        )}
      </main>
    </div>
  );
}

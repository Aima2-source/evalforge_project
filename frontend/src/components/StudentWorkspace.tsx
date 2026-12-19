"use client";

import { useMemo, useState } from "react";
import { motion, useReducedMotion } from "framer-motion";
import {
  BookOpen,
  CheckCircle2,
  Circle,
  Code2,
  Download,
  Languages,
  Play,
  Sliders,
  Sparkles,
} from "lucide-react";
import {
  FAULT_META,
  buildFaultConfigsFromState,
  buildPreviewSignal,
} from "@/lib/export";
import {
  BUILTIN_STUDENT_LABS,
  buildConceptExplanation,
  exportStudentLabReport,
} from "@/lib/labs";
import type { LabDefinition, RoleSession } from "@/lib/roles";
import type {
  CandidateInfo,
  CIGateRequest,
  DiffEvaluationBundle,
  FaultStateMap,
  FaultType,
  ParsedDatasetResponse,
} from "@/lib/types";
import { DiffInspector } from "./DiffInspector";
import { FluidSignalRibbon } from "./FluidSignalRibbon";
import { SignalSwarmPanel } from "./SignalSwarmPanel";

interface StudentWorkspaceProps {
  session: RoleSession;
  teacherChallenges: LabDefinition[];
  activeLabId: string;
  onSelectLab: (lab: LabDefinition) => void;
  candidates: CandidateInfo[];
  selectedCandidateIds: string[];
  onToggleCandidate: (id: string) => void;
  numSamples: number;
  onNumSamplesChange: (n: number) => void;
  seed: number;
  onSeedChange: (s: number) => void;
  deadlineMs: number;
  onDeadlineMsChange: (ms: number) => void;
  faultState: FaultStateMap;
  onFaultStateChange: (next: FaultStateMap) => void;
  ciThresholds: CIGateRequest;
  diffBundle: DiffEvaluationBundle | null;
  selectedDiffCandidateId: string | null;
  onSelectDiffCandidateId: (id: string) => void;
  onRunDiffEval: () => Promise<void>;
  onRerunCiGate: (candidateId: string) => Promise<void>;
  isRunning: boolean;
  isRunningGate: boolean;
  backendOnline: boolean;
  swarmPulseKey: number;
  uploadedDataset?: ParsedDatasetResponse | null;
}

const FAULT_ORDER: FaultType[] = [
  "gaussian_noise",
  "packet_dropout",
  "latency_spike",
  "schema_corruption",
];

export function StudentWorkspace({
  session,
  teacherChallenges,
  activeLabId,
  onSelectLab,
  candidates,
  selectedCandidateIds,
  onToggleCandidate,
  numSamples,
  onNumSamplesChange,
  seed,
  onSeedChange,
  deadlineMs,
  onDeadlineMsChange,
  faultState,
  onFaultStateChange,
  ciThresholds,
  diffBundle,
  selectedDiffCandidateId,
  onSelectDiffCandidateId,
  onRunDiffEval,
  onRerunCiGate,
  isRunning,
  isRunningGate,
  backendOnline,
  swarmPulseKey,
  uploadedDataset,
}: StudentWorkspaceProps) {
  const shouldReduceMotion = useReducedMotion();
  const [language, setLanguage] = useState<"en" | "ur">("en");
  const [studioTab, setStudioTab] = useState<"waveform" | "prompt">("waveform");
  const [previewSampleIdx, setPreviewSampleIdx] = useState<number>(1);
  const [customSignalText, setCustomSignalText] = useState<string>("");
  const [showAdvancedFaultParams, setShowAdvancedFaultParams] = useState(false);

  // Interactive lab checklist step states
  const [inspectedSignal, setInspectedSignal] = useState(true);
  const [reviewedConcept, setReviewedConcept] = useState(false);
  const [exportedReport, setExportedReport] = useState(false);

  const allLabs = useMemo(
    () => [...teacherChallenges, ...BUILTIN_STUDENT_LABS],
    [teacherChallenges]
  );

  const activeLab = useMemo(
    () => allLabs.find((lab) => lab.id === activeLabId) ?? allLabs[0],
    [allLabs, activeLabId]
  );

  const activeFaults = useMemo(
    () => buildFaultConfigsFromState(faultState, seed),
    [faultState, seed]
  );

  const customSignalOverride = useMemo(() => {
    const trimmed = customSignalText.trim();
    if (!trimmed) return null;
    const nums = trimmed
      .split(/[\s,]+/)
      .map((part) => Number(part))
      .filter((n) => Number.isFinite(n));
    return nums.length >= 4 ? nums : null;
  }, [customSignalText]);

  const effectiveSampleCount = uploadedDataset?.samples.length ?? numSamples;
  const clampedSampleIdx = Math.min(
    previewSampleIdx,
    Math.max(0, effectiveSampleCount - 1)
  );
  const activeUploadedSample = uploadedDataset?.samples[clampedSampleIdx] ?? null;

  const preview = useMemo(
    () =>
      buildPreviewSignal(
        seed,
        clampedSampleIdx,
        activeFaults,
        customSignalOverride,
        activeUploadedSample
      ),
    [seed, clampedSampleIdx, activeFaults, customSignalOverride, activeUploadedSample]
  );

  const previewSvg = useMemo(() => {
    const width = 320;
    const height = 88;
    const padX = 8;
    const padY = 10;

    const numericFaulted = preview.faulted.filter(
      (v): v is number => v !== null && Math.abs(v) < 50
    );
    const allVals = [...preview.clean, ...numericFaulted, 0.5, 3.8];
    const minVal = Math.min(...allVals);
    const maxVal = Math.max(...allVals);
    const span = maxVal - minVal || 1;
    const len = Math.max(2, preview.clean.length);

    const toX = (idx: number) =>
      padX + (idx / (len - 1)) * (width - padX * 2);
    const toY = (val: number) =>
      height - padY - ((val - minVal) / span) * (height - padY * 2);

    const cleanPoints = preview.clean
      .map((val, idx) => `${toX(idx).toFixed(1)},${toY(val).toFixed(1)}`)
      .join(" ");

    const faultSegments: string[] = [];
    let currentSegment: string[] = [];
    const dropoutCoords: { x: number; y: number }[] = [];
    const glitchCoords: { x: number; y: number }[] = [];

    preview.faulted.forEach((val, idx) => {
      if (val === null) {
        if (currentSegment.length > 0) {
          faultSegments.push(currentSegment.join(" "));
          currentSegment = [];
        }
        dropoutCoords.push({ x: toX(idx), y: height / 2 });
      } else if (Math.abs(val) >= 50) {
        glitchCoords.push({ x: toX(idx), y: padY });
      } else {
        currentSegment.push(`${toX(idx).toFixed(1)},${toY(val).toFixed(1)}`);
      }
    });
    if (currentSegment.length > 0) {
      faultSegments.push(currentSegment.join(" "));
    }

    return {
      width,
      height,
      cleanPoints,
      faultSegments,
      dropoutCoords,
      glitchCoords,
      thresholdY: toY(1.8),
    };
  }, [preview]);

  const conceptSteps = useMemo(
    () => buildConceptExplanation(diffBundle, activeFaults, deadlineMs),
    [diffBundle, activeFaults, deadlineMs]
  );

  const checklist = useMemo(
    () => [
      {
        id: "inspect",
        label: "1. Inspect Clean Signal & Prompt",
        completed: inspectedSignal,
        toggle: () => setInspectedSignal((v) => !v),
      },
      {
        id: "fault",
        label: "2. Configure Fault Injection",
        completed: activeFaults.length > 0,
        toggle: undefined,
      },
      {
        id: "eval",
        label: "3. Run Baseline vs Fault Eval",
        completed: Boolean(diffBundle),
        toggle: undefined,
      },
      {
        id: "review",
        label: "4. Review Concept Breakdown",
        completed: Boolean(diffBundle) && reviewedConcept,
        toggle: () => setReviewedConcept((v) => !v),
      },
      {
        id: "export",
        label: "5. Export Lab Report",
        completed: exportedReport,
        toggle: () => setExportedReport((v) => !v),
      },
    ],
    [inspectedSignal, activeFaults.length, diffBundle, reviewedConcept, exportedReport]
  );

  const completedStepsCount = checklist.filter((c) => c.completed).length;

  const updateFault = (
    faultType: FaultType,
    patch: Partial<FaultStateMap[FaultType]>
  ) => {
    onFaultStateChange({
      ...faultState,
      [faultType]: {
        ...faultState[faultType],
        ...patch,
      },
    });
  };

  const handleSelectLabTemplate = (lab: LabDefinition) => {
    onSelectLab(lab);
    setCustomSignalText("");
    setInspectedSignal(true);
    setReviewedConcept(false);
    setExportedReport(false);
  };

  const handleExportReport = (format: "markdown" | "json") => {
    if (!diffBundle) return;
    exportStudentLabReport({
      session,
      lab: activeLab,
      bundle: diffBundle,
      checklist: checklist.map((c) => ({ label: c.label, completed: c.completed })),
      format,
      language,
    });
    setExportedReport(true);
  };

  return (
    <div className="flex flex-1 flex-col lg:flex-row">
      {/* LEFT STUDENT LAB STUDIO PANE */}
      <aside className="flex w-full flex-col border-b border-[#DCD4C8] bg-[#FAF8F5] lg:w-[410px] lg:shrink-0 lg:border-b-0 lg:border-r">
        <div className="flex-1 space-y-5 overflow-y-auto p-4">
          {/* Active Lab Context Pill */}
          <section className="border border-[#181615] bg-[#181615] p-3 text-[#FAF8F5]">
            <div className="flex items-center justify-between font-mono text-[10px] uppercase tracking-wider text-[#D99B26]">
              <span className="flex items-center gap-1.5">
                <BookOpen className="h-3.5 w-3.5" />
                Active Lab · {activeLab.code}
              </span>
              <span>{allLabs.length} Available</span>
            </div>
            <div className="font-display mt-1 text-xl leading-tight text-[#FAF8F5]">
              {activeLab.title}
            </div>
            <div className="mt-1 font-mono text-[10px] text-[#A8A29E]">
              Switch labs anytime in the Bento Grid on the right.
            </div>
          </section>

          {/* Signal & Pipeline Controls */}
          <section>
            <div className="mb-2.5 flex items-center justify-between border-b border-[#DCD4C8] pb-2">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-[#1C1917]">
                Signal, Models & Parameters
              </h2>
              <span className="font-mono text-[10px] text-[#57534E]">
                {selectedCandidateIds.length} selected
              </span>
            </div>

            {/* Candidate Checkboxes */}
            <div className="mb-3 space-y-1">
              {candidates.map((cand) => {
                const checked = selectedCandidateIds.includes(cand.candidate_id);
                return (
                  <label
                    key={cand.candidate_id}
                    className={`flex cursor-pointer items-center justify-between border px-2.5 py-1.5 text-xs ${
                      checked
                        ? "border-[#1E4D3B] bg-[#EAF1EE]/45"
                        : "border-[#DCD4C8] bg-[#F5F1EB]/70"
                    }`}
                  >
                    <span className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => onToggleCandidate(cand.candidate_id)}
                        className="h-3.5 w-3.5 accent-[#1E4D3B]"
                      />
                      <span className="font-medium text-[#1C1917]">
                        {cand.name}
                      </span>
                    </span>
                    <span className="font-mono text-[10px] uppercase text-[#57534E]">
                      {cand.kind}
                    </span>
                  </label>
                );
              })}
            </div>

            {/* Compact Parameters */}
            <div className="mb-3 grid grid-cols-3 gap-2">
              <div>
                <label className="mb-1 block font-mono text-[10px] text-[#57534E]">
                  {uploadedDataset ? "File Rows" : "Samples"}
                </label>
                <input
                  type="number"
                  min={2}
                  max={200}
                  disabled={Boolean(uploadedDataset)}
                  value={effectiveSampleCount}
                  onChange={(e) =>
                    onNumSamplesChange(
                      Math.max(2, Math.min(200, Number(e.target.value) || 12))
                    )
                  }
                  className="w-full border border-[#DCD4C8] bg-[#F5F1EB] px-2 py-1 font-mono text-xs disabled:opacity-65"
                />
              </div>
              <div>
                <label className="mb-1 block font-mono text-[10px] text-[#57534E]">
                  Seed
                </label>
                <input
                  type="number"
                  value={seed}
                  onChange={(e) => onSeedChange(Number(e.target.value) || 42)}
                  className="w-full border border-[#DCD4C8] bg-[#F5F1EB] px-2 py-1 font-mono text-xs"
                />
              </div>
              <div>
                <label className="mb-1 block font-mono text-[10px] text-[#57534E]">
                  Deadline ms
                </label>
                <input
                  type="number"
                  min={200}
                  max={10000}
                  step={100}
                  value={deadlineMs}
                  onChange={(e) =>
                    onDeadlineMsChange(Math.max(200, Number(e.target.value) || 1500))
                  }
                  className="w-full border border-[#DCD4C8] bg-[#F5F1EB] px-2 py-1 font-mono text-xs"
                />
              </div>
            </div>

            {/* Signal Waveform & Prompt Preview */}
            <div className="border border-[#DCD4C8] bg-[#F5F1EB]">
              <div className="flex border-b border-[#DCD4C8] bg-[#EFE9E0]">
                <button
                  type="button"
                  onClick={() => {
                    setStudioTab("waveform");
                    setInspectedSignal(true);
                  }}
                  className={`flex flex-1 items-center justify-center gap-1 py-1.5 text-[11px] font-medium ${
                    studioTab === "waveform"
                      ? "border-b-2 border-[#1E4D3B] bg-[#FAF8F5] text-[#1C1917]"
                      : "text-[#57534E]"
                  }`}
                >
                  <Sliders className="h-3 w-3" />
                  <span>Signal Preview</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setStudioTab("prompt");
                    setInspectedSignal(true);
                  }}
                  className={`flex flex-1 items-center justify-center gap-1 py-1.5 text-[11px] font-medium ${
                    studioTab === "prompt"
                      ? "border-b-2 border-[#1E4D3B] bg-[#FAF8F5] text-[#1C1917]"
                      : "text-[#57534E]"
                  }`}
                >
                  <Code2 className="h-3 w-3" />
                  <span>Prompt & JSON</span>
                </button>
              </div>

              {studioTab === "waveform" ? (
                <div className="p-2.5">
                  <div className="mb-1.5 flex items-center justify-between font-mono text-[10px]">
                    <span className="text-[#57534E]">
                      {activeUploadedSample?.sample_id ??
                        `sample-${String(clampedSampleIdx).padStart(3, "0")}`}{" "}
                      ·{" "}
                      <span
                        className={
                          preview.label === "anomaly"
                            ? "font-semibold text-[#B45309]"
                            : "font-semibold text-[#1E4D3B]"
                        }
                      >
                        {preview.label.toUpperCase()}
                      </span>
                    </span>
                    <div className="flex gap-1">
                      <button
                        type="button"
                        onClick={() => setPreviewSampleIdx((i) => Math.max(0, i - 1))}
                        className="border border-[#DCD4C8] bg-[#FAF8F5] px-1.5 py-0.5"
                      >
                        Prev
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setPreviewSampleIdx((i) =>
                            Math.min(effectiveSampleCount - 1, i + 1)
                          )
                        }
                        className="border border-[#DCD4C8] bg-[#FAF8F5] px-1.5 py-0.5"
                      >
                        Next
                      </button>
                    </div>
                  </div>

                  <svg
                    viewBox={`0 0 ${previewSvg.width} ${previewSvg.height}`}
                    className="w-full border border-[#DCD4C8] bg-[#FAF8F5]"
                  >
                    <line
                      x1={0}
                      x2={previewSvg.width}
                      y1={previewSvg.thresholdY}
                      y2={previewSvg.thresholdY}
                      stroke="#DCD4C8"
                      strokeDasharray="3 3"
                    />
                    <polyline
                      fill="none"
                      stroke="#1E4D3B"
                      strokeWidth={1.6}
                      points={previewSvg.cleanPoints}
                    />
                    {previewSvg.faultSegments.map((pts, i) => (
                      <polyline
                        key={i}
                        fill="none"
                        stroke="#B45309"
                        strokeWidth={1.6}
                        points={pts}
                      />
                    ))}
                    {previewSvg.dropoutCoords.map((pt, i) => (
                      <circle
                        key={`d-${i}`}
                        cx={pt.x}
                        cy={pt.y}
                        r={2.5}
                        fill="#FAF8F5"
                        stroke="#B45309"
                        strokeWidth={1.3}
                      />
                    ))}
                    {previewSvg.glitchCoords.map((pt, i) => (
                      <rect
                        key={`g-${i}`}
                        x={pt.x - 2.5}
                        y={pt.y - 2}
                        width={5}
                        height={5}
                        fill="#991B1B"
                      />
                    ))}
                  </svg>

                  <div className="mt-2">
                    <label className="mb-1 block font-mono text-[10px] text-[#57534E]">
                      Signal Window Override (preview CSV floats)
                    </label>
                    <input
                      type="text"
                      value={customSignalText}
                      onChange={(e) => setCustomSignalText(e.target.value)}
                      placeholder={activeLab.sampleSignalHint}
                      className="w-full border border-[#DCD4C8] bg-[#FAF8F5] px-2 py-1 font-mono text-[11px] text-[#1C1917] placeholder:text-[#A8A29E] focus:border-[#1E4D3B] focus:outline-none"
                    />
                  </div>
                </div>
              ) : (
                <div className="p-2.5">
                  <pre className="max-h-40 overflow-auto border border-[#DCD4C8] bg-[#FAF8F5] p-2 font-mono text-[10px] leading-relaxed text-[#1C1917]">
                    {JSON.stringify(
                      {
                        sensor_id:
                          activeUploadedSample?.sample_id ??
                          `SENSOR-${String(clampedSampleIdx).padStart(3, "0")}`,
                        schema_version: preview.corruptedSchema
                          ? undefined
                          : activeUploadedSample
                            ? "custom-v1"
                            : "v1",
                        reading: preview.faulted[preview.faulted.length - 1],
                        readings: preview.faulted.slice(0, 6),
                        raw_payload: activeUploadedSample?.payload_json ?? undefined,
                        network_delay_ms: preview.delayMs || undefined,
                      },
                      null,
                      2
                    )}
                  </pre>
                </div>
              )}
            </div>
          </section>

          {/* Simplified Fault Controls */}
          <section>
            <div className="mb-2.5 flex items-center justify-between border-b border-[#DCD4C8] pb-2">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-[#1C1917]">
                Fault Injection Controls
              </h2>
              <button
                type="button"
                onClick={() => setShowAdvancedFaultParams((v) => !v)}
                className="font-mono text-[10px] text-[#8C3B2B] hover:underline"
              >
                {showAdvancedFaultParams ? "Hide params" : "Advanced params"}
              </button>
            </div>

            <div className="space-y-2">
              {FAULT_ORDER.map((faultType) => {
                const meta = FAULT_META[faultType];
                const state = faultState[faultType];
                return (
                  <motion.div
                    key={faultType}
                    whileHover={shouldReduceMotion ? undefined : { y: -2 }}
                    transition={{ type: "spring", stiffness: 380, damping: 26 }}
                    className={`border p-2.5 transition-colors ${
                      state.enabled
                        ? "border-[#8C3B2B]/55 bg-[#FBF1E6]/70"
                        : "border-[#DCD4C8] bg-[#F5F1EB]/60"
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <label className="flex cursor-pointer items-center gap-2 text-xs font-semibold text-[#1C1917]">
                        <input
                          type="checkbox"
                          checked={state.enabled}
                          onChange={(e) =>
                            updateFault(faultType, { enabled: e.target.checked })
                          }
                          className="h-3.5 w-3.5 accent-[#B45309]"
                        />
                        {meta.label}
                      </label>
                      <span className="font-mono text-[11px] tabular-nums text-[#B45309]">
                        {state.enabled ? `${Math.round(state.severity * 100)}%` : "Off"}
                      </span>
                    </div>

                    {state.enabled && (
                      <div className="mt-2 space-y-1.5">
                        <input
                          type="range"
                          min={0}
                          max={1}
                          step={0.05}
                          value={state.severity}
                          onChange={(e) =>
                            updateFault(faultType, {
                              severity: Number(e.target.value),
                            })
                          }
                          className="eval-slider fault-slider w-full"
                        />
                        {showAdvancedFaultParams && meta.paramKey && (
                          <div className="flex items-center justify-between font-mono text-[10px] text-[#57534E]">
                            <span>params.{meta.paramKey}</span>
                            <input
                              type="number"
                              min={meta.minParam}
                              max={meta.maxParam}
                              step={meta.stepParam}
                              value={state[meta.paramKey] ?? meta.defaultParam}
                              onChange={(e) =>
                                updateFault(faultType, {
                                  [meta.paramKey!]: Number(e.target.value),
                                })
                              }
                              className="w-20 border border-[#DCD4C8] bg-[#FAF8F5] px-1.5 py-0.5 text-right text-[#1C1917]"
                            />
                          </div>
                        )}
                      </div>
                    )}
                  </motion.div>
                );
              })}
            </div>
          </section>
        </div>

        {/* Sticky Run Button */}
        <div className="border-t border-[#DCD4C8] bg-[#EFE9E0] p-3">
          <button
            type="button"
            onClick={() => void onRunDiffEval()}
            disabled={isRunning || !backendOnline || selectedCandidateIds.length === 0}
            className="flex w-full items-center justify-center gap-2 border border-[#1E4D3B] bg-[#1E4D3B] px-3 py-2 text-xs font-medium text-[#FAF8F5] transition-colors hover:bg-[#163B2D] disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Play className="h-3.5 w-3.5 fill-current" />
            <span>{isRunning ? "Running Lab Evaluation..." : "Run Baseline vs Fault"}</span>
          </button>
        </div>
      </aside>

      {/* RIGHT STUDENT LEARNING & DIFF PANE */}
      <main className="relative flex-1 overflow-y-auto p-4 lg:p-6">
        <FluidSignalRibbon
          variant="studio"
          className="absolute inset-x-0 top-0 z-0 h-56 opacity-75"
        />
        <div className="relative z-10 space-y-5">
        {/* Interactive Bento-Box Guided Lab Selector */}
        <section>
          <div className="mb-2.5 flex items-center justify-between font-mono text-[10px] uppercase tracking-[0.18em] text-[#57534E]">
            <span>Bento Lab Modules · Select to Load Parameters & Fault Preset</span>
            <span>{allLabs.length} Modules</span>
          </div>
          <div className="diff-perspective-stage grid grid-cols-1 gap-3.5 md:grid-cols-3">
            {allLabs.map((lab, index) => {
              const selected = lab.id === activeLab.id;
              const restRotate = index % 3 === 0 ? -0.6 : index % 3 === 1 ? 0.6 : -0.4;
              const palette =
                lab.source === "teacher"
                  ? "bg-[#EAE3D9] text-[#1C1917] border-[#C6BCB0]"
                  : index % 3 === 0
                    ? "bg-[#1E4D3B] text-[#FAF8F5] border-[#163B2D]"
                    : index % 3 === 1
                      ? "bg-[#D99B26] text-[#181615] border-[#B47D19]"
                      : "bg-[#8C3B2B] text-[#FAF8F5] border-[#6E261C]";
              const badgeCls =
                lab.source === "teacher"
                  ? "bg-[#8C3B2B] text-[#FAF8F5]"
                  : index % 3 === 1
                    ? "bg-[#181615] text-[#FAF8F5]"
                    : "bg-[#FAF8F5] text-[#181615]";

              return (
                <motion.button
                  key={lab.id}
                  type="button"
                  initial={shouldReduceMotion ? false : { opacity: 0, y: 12 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true, amount: "some" }}
                  animate={
                    shouldReduceMotion
                      ? undefined
                      : { rotate: selected ? 0 : restRotate }
                  }
                  whileHover={
                    shouldReduceMotion
                      ? undefined
                      : { y: -4, rotate: 0, scale: 1.012 }
                  }
                  whileTap={shouldReduceMotion ? undefined : { scale: 0.985 }}
                  transition={{ type: "spring", stiffness: 360, damping: 24 }}
                  onClick={() => handleSelectLabTemplate(lab)}
                  className={`${palette} flex flex-col justify-between border p-4 text-left shadow-[0_10px_24px_-16px_rgba(28,25,23,0.35)] ${
                    selected
                      ? "ring-2 ring-[#1C1917] ring-offset-2 ring-offset-[#F5F1EB]"
                      : ""
                  }`}
                >
                  <div>
                    <div className="mb-2.5 flex items-center justify-between gap-2">
                      <span
                        className={`${badgeCls} px-2 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider`}
                      >
                        {lab.code}
                        {lab.source === "teacher" ? " · ASSIGNED" : ""}
                      </span>
                      <span className="font-mono text-[10px] opacity-85">
                        {lab.faults.length} fault{lab.faults.length === 1 ? "" : "s"}
                      </span>
                    </div>
                    <h3 className="font-display text-2xl leading-tight">
                      {lab.title}
                    </h3>
                    <p className="mt-1 text-[11px] leading-snug opacity-85">
                      {lab.subtitle}
                    </p>
                  </div>

                  <div className="mt-3 border-t border-current/20 pt-2 font-mono text-[10px] uppercase tracking-wider">
                    {selected ? "● Active Lab" : "Load Lab →"}
                  </div>
                </motion.button>
              );
            })}
          </div>
        </section>

        {/* Lab Header & Export Bar */}
        <section className="border border-[#DCD4C8] bg-[#FAF8F5] p-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="flex flex-wrap items-center gap-2 font-mono text-[11px] text-[#1E4D3B]">
                <span className="border border-[#B8CEC4] bg-[#EAF1EE] px-1.5 py-0.5 font-semibold">
                  {activeLab.code}
                </span>
                <span>
                  Student: {session.displayName} ({session.identifier})
                </span>
                {activeLab.authorName && (
                  <span className="text-[#57534E]">
                    · Assigned by {activeLab.authorName}
                  </span>
                )}
              </div>
              <h1 className="font-display mt-1.5 text-2xl leading-tight text-[#1C1917]">
                {activeLab.title}
              </h1>
              <p className="mt-1 max-w-3xl text-xs leading-relaxed text-[#57534E]">
                {language === "ur" ? activeLab.objectiveRomanUrdu : activeLab.objective}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={!diffBundle}
                onClick={() => handleExportReport("markdown")}
                className="inline-flex items-center gap-1.5 border border-[#1E4D3B] bg-[#1E4D3B] px-3 py-1.5 text-xs font-medium text-[#FAF8F5] hover:bg-[#163B2D] disabled:cursor-not-allowed disabled:opacity-45"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Download Lab Report (MD)</span>
              </button>
              <button
                type="button"
                disabled={!diffBundle}
                onClick={() => handleExportReport("json")}
                className="inline-flex items-center gap-1.5 border border-[#DCD4C8] bg-[#F5F1EB] px-2.5 py-1.5 font-mono text-xs text-[#1C1917] hover:border-[#1E4D3B] disabled:cursor-not-allowed disabled:opacity-45"
              >
                <Download className="h-3.5 w-3.5" />
                <span>JSON</span>
              </button>
            </div>
          </div>

          {/* Interactive Lab Checklist */}
          <div className="mt-4 border-t border-[#DCD4C8] pt-3">
            <div className="mb-2 flex items-center justify-between font-mono text-[11px]">
              <span className="uppercase tracking-wider text-[#57534E]">
                Lab Progress Checklist
              </span>
              <span className="font-semibold text-[#1E4D3B]">
                {completedStepsCount} / {checklist.length} completed
              </span>
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-5">
              {checklist.map((step) => (
                <button
                  key={step.id}
                  type="button"
                  onClick={step.toggle}
                  disabled={!step.toggle}
                  className={`flex items-center gap-2 border px-2.5 py-2 text-left text-[11px] transition-colors ${
                    step.completed
                      ? "border-[#B8CEC4] bg-[#EAF1EE]/65 text-[#1C1917]"
                      : "border-[#DCD4C8] bg-[#F5F1EB] text-[#57534E]"
                  }`}
                >
                  {step.completed ? (
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-[#1E4D3B]" />
                  ) : (
                    <Circle className="h-3.5 w-3.5 shrink-0 text-[#A8A29E]" />
                  )}
                  <span className="leading-tight">{step.label}</span>
                </button>
              ))}
            </div>
          </div>
        </section>

        {/* Collapsible 3D Signal Swarm Topology Visualizer */}
        <SignalSwarmPanel
          activeFaults={activeFaults}
          pulseKey={swarmPulseKey}
          isEvaluating={isRunning}
          diffBundle={diffBundle}
        />

        {/* Bilingual Step-by-Step Concept Explainer */}
        <section className="border border-[#DCD4C8] bg-[#FAF8F5]">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#DCD4C8] bg-[#EFE9E0] px-4 py-2.5">
            <div className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-[#1E4D3B]" />
              <h2 className="text-xs font-semibold uppercase tracking-wider text-[#1C1917]">
                Step-by-Step Concept Breakdown
              </h2>
            </div>

            <div className="flex items-center gap-2">
              <Languages className="h-3.5 w-3.5 text-[#57534E]" />
              <div className="flex border border-[#DCD4C8] bg-[#FAF8F5] font-mono text-[11px]">
                <button
                  type="button"
                  onClick={() => {
                    setLanguage("en");
                    if (diffBundle) setReviewedConcept(true);
                  }}
                  className={`px-2.5 py-1 ${
                    language === "en"
                      ? "bg-[#1E4D3B] font-semibold text-[#FAF8F5]"
                      : "text-[#57534E] hover:text-[#1C1917]"
                  }`}
                >
                  English
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setLanguage("ur");
                    if (diffBundle) setReviewedConcept(true);
                  }}
                  className={`px-2.5 py-1 ${
                    language === "ur"
                      ? "bg-[#1E4D3B] font-semibold text-[#FAF8F5]"
                      : "text-[#57534E] hover:text-[#1C1917]"
                  }`}
                >
                  Roman Urdu
                </button>
              </div>
              {diffBundle && !reviewedConcept && (
                <button
                  type="button"
                  onClick={() => setReviewedConcept(true)}
                  className="border border-[#1E4D3B] bg-[#EAF1EE] px-2 py-1 font-mono text-[10px] font-medium text-[#1E4D3B]"
                >
                  Mark Reviewed
                </button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 p-4 lg:grid-cols-3">
            {conceptSteps.map((step) => (
              <div
                key={step.stepNumber}
                className="flex flex-col justify-between border border-[#DCD4C8] bg-[#F5F1EB] p-3.5"
              >
                <div>
                  <div className="mb-1.5 flex items-center gap-2">
                    <span className="border border-[#DCD4C8] bg-[#FAF8F5] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[#1E4D3B]">
                      STEP {step.stepNumber}
                    </span>
                    <h3 className="text-xs font-semibold text-[#1C1917]">
                      {language === "ur" ? step.titleUr : step.titleEn}
                    </h3>
                  </div>
                  <p className="whitespace-pre-line text-xs leading-relaxed text-[#57534E]">
                    {language === "ur" ? step.bodyUr : step.bodyEn}
                  </p>
                </div>

                {step.formula && (
                  <pre className="mt-3 overflow-x-auto border border-[#DCD4C8] bg-[#FAF8F5] p-2.5 font-mono text-[10px] leading-relaxed text-[#1C1917]">
                    {step.formula}
                  </pre>
                )}
              </div>
            ))}
          </div>
        </section>

        {/* Live FastAPI Diff Inspector */}
        <div className="border border-[#DCD4C8] bg-[#FAF8F5]">
          <DiffInspector
            bundle={diffBundle}
            selectedCandidateId={selectedDiffCandidateId}
            onSelectCandidateId={(id) => {
              onSelectDiffCandidateId(id);
              if (diffBundle) setReviewedConcept(true);
            }}
            ciThresholds={ciThresholds}
            onRerunCiGate={(cid) => void onRerunCiGate(cid)}
            isRunningGate={isRunningGate}
          />
        </div>
        </div>
      </main>
    </div>
  );
}

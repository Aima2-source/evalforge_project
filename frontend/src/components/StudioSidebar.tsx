"use client";

import { useMemo, useState } from "react";
import { motion } from "framer-motion";
import {
  AlertTriangle,
  CheckSquare,
  Code2,
  Cpu,
  Play,
  Sliders,
  Square,
  Terminal,
} from "lucide-react";
import {
  FAULT_META,
  buildFaultConfigsFromState,
  buildPreviewSignal,
} from "@/lib/export";
import type {
  CandidateInfo,
  CIGateRequest,
  FaultStateMap,
  FaultType,
  ParsedDatasetResponse,
  PresetSpec,
} from "@/lib/types";

interface StudioSidebarProps {
  candidates: CandidateInfo[];
  selectedCandidateIds: string[];
  onToggleCandidate: (id: string) => void;
  onSelectCandidateGroup: (ids: string[]) => void;
  presets: PresetSpec[];
  activePresetId: string | null;
  onApplyPreset: (preset: PresetSpec) => void;
  numSamples: number;
  onNumSamplesChange: (n: number) => void;
  seed: number;
  onSeedChange: (s: number) => void;
  deadlineMs: number;
  onDeadlineMsChange: (ms: number) => void;
  faultState: FaultStateMap;
  onFaultStateChange: (next: FaultStateMap) => void;
  ciThresholds: CIGateRequest;
  onCiThresholdsChange: (next: CIGateRequest) => void;
  onRunDiffEval: () => void;
  onRunFaultOnly: () => void;
  isRunning: boolean;
  backendOnline: boolean;
  uploadedDataset?: ParsedDatasetResponse | null;
}

const FAULT_ORDER: FaultType[] = [
  "gaussian_noise",
  "packet_dropout",
  "latency_spike",
  "schema_corruption",
];

export function StudioSidebar({
  candidates,
  selectedCandidateIds,
  onToggleCandidate,
  onSelectCandidateGroup,
  presets,
  activePresetId,
  onApplyPreset,
  numSamples,
  onNumSamplesChange,
  seed,
  onSeedChange,
  deadlineMs,
  onDeadlineMsChange,
  faultState,
  onFaultStateChange,
  ciThresholds,
  onCiThresholdsChange,
  onRunDiffEval,
  onRunFaultOnly,
  isRunning,
  backendOnline,
  uploadedDataset,
}: StudioSidebarProps) {
  const [studioTab, setStudioTab] = useState<"waveform" | "prompt" | "assertions">("waveform");
  const [previewSampleIdx, setPreviewSampleIdx] = useState<number>(1);
  const [customSignalText, setCustomSignalText] = useState<string>("");
  const [customPromptNote, setCustomPromptNote] = useState<string>(
    "Classify sensor telemetry windows around nominal baseline 1.0 mV (anomaly if |delta| > 0.80 mV)."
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

  const activeFaultConfigs = useMemo(
    () => buildFaultConfigsFromState(faultState, seed),
    [faultState, seed]
  );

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
        activeFaultConfigs,
        customSignalOverride,
        activeUploadedSample
      ),
    [seed, clampedSampleIdx, activeFaultConfigs, customSignalOverride, activeUploadedSample]
  );

  const previewSvg = useMemo(() => {
    const width = 320;
    const height = 96;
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

    const thresholdY = toY(1.8);

    return {
      width,
      height,
      cleanPoints,
      faultSegments,
      dropoutCoords,
      glitchCoords,
      thresholdY,
    };
  }, [preview]);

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

  const openRouterCandidates = candidates.filter((c) => c.model_id !== null);

  return (
    <aside className="flex w-full flex-col border-b border-[#DCD4C8] bg-[#FAF8F5] lg:w-[420px] lg:shrink-0 lg:border-b-0 lg:border-r">
      <div className="flex-1 space-y-5 overflow-y-auto p-4">
        {/* SECTION 1: SIGNAL & PROMPT STUDIO */}
        <section>
          <div className="mb-3 flex items-center justify-between border-b border-[#DCD4C8] pb-2">
            <div className="flex items-center gap-2">
              <Cpu className="h-4 w-4 text-[#1E4D3B]" />
              <h2 className="text-xs font-semibold uppercase tracking-wider text-[#1C1917]">
                1. Signal & Prompt Studio
              </h2>
            </div>
            <span className="font-mono text-[11px] text-[#57534E]">
              {selectedCandidateIds.length}/{candidates.length} active
            </span>
          </div>

          {/* Candidate / OpenRouter Model Picker */}
          <div className="mb-3">
            <div className="mb-1.5 flex items-center justify-between">
              <span className="text-xs font-medium text-[#57534E]">
                Pipelines & OpenRouter Models
              </span>
              <div className="flex gap-1.5 font-mono text-[10px]">
                <button
                  type="button"
                  onClick={() =>
                    onSelectCandidateGroup(candidates.map((c) => c.candidate_id))
                  }
                  className="border border-[#DCD4C8] bg-[#F5F1EB] px-1.5 py-0.5 text-[#1C1917] hover:border-[#1E4D3B]"
                >
                  All
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onSelectCandidateGroup(
                      openRouterCandidates.map((c) => c.candidate_id)
                    )
                  }
                  className="border border-[#DCD4C8] bg-[#F5F1EB] px-1.5 py-0.5 text-[#1C1917] hover:border-[#1E4D3B]"
                >
                  OpenRouter
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onSelectCandidateGroup(
                      candidates
                        .filter((c) => c.kind === "dsp")
                        .map((c) => c.candidate_id)
                    )
                  }
                  className="border border-[#DCD4C8] bg-[#F5F1EB] px-1.5 py-0.5 text-[#1C1917] hover:border-[#1E4D3B]"
                >
                  DSP
                </button>
              </div>
            </div>

            <div className="space-y-1.5">
              {candidates.map((cand) => {
                const selected = selectedCandidateIds.includes(cand.candidate_id);
                return (
                  <button
                    key={cand.candidate_id}
                    type="button"
                    onClick={() => onToggleCandidate(cand.candidate_id)}
                    className={`flex w-full items-start gap-2.5 border p-2 text-left transition-colors ${
                      selected
                        ? "border-[#1E4D3B] bg-[#EAF1EE]/55"
                        : "border-[#DCD4C8] bg-[#F5F1EB]/70 hover:border-[#C6BCB0]"
                    }`}
                  >
                    <span className="mt-0.5 text-[#1E4D3B]">
                      {selected ? (
                        <CheckSquare className="h-3.5 w-3.5" />
                      ) : (
                        <Square className="h-3.5 w-3.5 text-[#78716C]" />
                      )}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate text-xs font-medium text-[#1C1917]">
                          {cand.name}
                        </span>
                        <span className="shrink-0 border border-[#DCD4C8] bg-[#FAF8F5] px-1.5 py-0.5 font-mono text-[10px] uppercase text-[#57534E]">
                          {cand.kind}
                        </span>
                      </div>
                      <div className="mt-0.5 truncate font-mono text-[10px] text-[#57534E]">
                        {cand.model_id ? cand.model_id : cand.candidate_id}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Pipeline Parameters */}
          <div className="mb-3 grid grid-cols-3 gap-2">
            <div>
              <label className="mb-1 block font-mono text-[10px] uppercase text-[#57534E]">
                {uploadedDataset ? "File Rows" : "Samples"}
              </label>
              <input
                type="number"
                min={1}
                max={200}
                disabled={Boolean(uploadedDataset)}
                value={effectiveSampleCount}
                onChange={(e) =>
                  onNumSamplesChange(
                    Math.max(1, Math.min(200, Number(e.target.value) || 12))
                  )
                }
                className="w-full border border-[#DCD4C8] bg-[#F5F1EB] px-2 py-1 font-mono text-xs text-[#1C1917] focus:border-[#1E4D3B] focus:outline-none disabled:opacity-65"
              />
            </div>
            <div>
              <label className="mb-1 block font-mono text-[10px] uppercase text-[#57534E]">
                Seed
              </label>
              <input
                type="number"
                value={seed}
                onChange={(e) => onSeedChange(Number(e.target.value) || 42)}
                className="w-full border border-[#DCD4C8] bg-[#F5F1EB] px-2 py-1 font-mono text-xs text-[#1C1917] focus:border-[#1E4D3B] focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block font-mono text-[10px] uppercase text-[#57534E]">
                Deadline ms
              </label>
              <input
                type="number"
                min={100}
                max={15000}
                step={50}
                value={deadlineMs}
                onChange={(e) =>
                  onDeadlineMsChange(Math.max(100, Number(e.target.value) || 1500))
                }
                className="w-full border border-[#DCD4C8] bg-[#F5F1EB] px-2 py-1 font-mono text-xs text-[#1C1917] focus:border-[#1E4D3B] focus:outline-none"
              />
            </div>
          </div>

          {/* Signal / Prompt / Assertions Tabs */}
          <div className="border border-[#DCD4C8] bg-[#F5F1EB]">
            <div className="flex border-b border-[#DCD4C8] bg-[#EFE9E0]">
              {[
                { id: "waveform", label: "Signal Preview", icon: Sliders },
                { id: "prompt", label: "Prompt & JSON", icon: Code2 },
                { id: "assertions", label: "CI Assertions", icon: Terminal },
              ].map((t) => {
                const Icon = t.icon;
                const active = studioTab === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() =>
                      setStudioTab(t.id as "waveform" | "prompt" | "assertions")
                    }
                    className={`flex flex-1 items-center justify-center gap-1 py-1.5 text-[11px] font-medium transition-colors ${
                      active
                        ? "border-b-2 border-[#1E4D3B] bg-[#FAF8F5] text-[#1C1917]"
                        : "text-[#57534E] hover:text-[#1C1917]"
                    }`}
                  >
                    <Icon className="h-3 w-3" />
                    <span>{t.label}</span>
                  </button>
                );
              })}
            </div>

            {studioTab === "waveform" && (
              <div className="p-2.5">
                <div className="mb-1.5 flex items-center justify-between">
                  <span className="font-mono text-[10px] text-[#57534E]">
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
                  <div className="flex items-center gap-1 font-mono text-[10px]">
                    <button
                      type="button"
                      onClick={() =>
                        setPreviewSampleIdx((i) => Math.max(0, i - 1))
                      }
                      className="border border-[#DCD4C8] bg-[#FAF8F5] px-1.5 py-0.5 hover:border-[#1E4D3B]"
                    >
                      Prev
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setPreviewSampleIdx((i) => Math.min(effectiveSampleCount - 1, i + 1))
                      }
                      className="border border-[#DCD4C8] bg-[#FAF8F5] px-1.5 py-0.5 hover:border-[#1E4D3B]"
                    >
                      Next
                    </button>
                  </div>
                </div>

                <svg
                  viewBox={`0 0 ${previewSvg.width} ${previewSvg.height}`}
                  className="w-full border border-[#DCD4C8] bg-[#FAF8F5]"
                >
                  {/* Anomaly Threshold Line */}
                  <line
                    x1={0}
                    x2={previewSvg.width}
                    y1={previewSvg.thresholdY}
                    y2={previewSvg.thresholdY}
                    stroke="#DCD4C8"
                    strokeDasharray="3 3"
                    strokeWidth={1}
                  />
                  {/* Clean Baseline */}
                  <polyline
                    fill="none"
                    stroke="#1E4D3B"
                    strokeWidth={1.6}
                    points={previewSvg.cleanPoints}
                    opacity={0.85}
                  />
                  {/* Faulted Signal */}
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
                      key={`drop-${i}`}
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
                      key={`gl-${i}`}
                      x={pt.x - 2.5}
                      y={pt.y - 2}
                      width={5}
                      height={5}
                      fill="#991B1B"
                    />
                  ))}
                </svg>

                <div className="mt-1.5 flex items-center justify-between font-mono text-[10px] text-[#57534E]">
                  <span className="flex items-center gap-2">
                    <span className="inline-block h-1.5 w-3 bg-[#1E4D3B]" /> Clean
                    <span className="inline-block h-1.5 w-3 bg-[#B45309]" /> Faulted
                  </span>
                  <span>
                    {preview.delayMs > 0 ? `+${preview.delayMs}ms delay` : "0ms delay"}
                    {preview.corruptedSchema ? " · schema corrupt" : ""}
                  </span>
                </div>

                <div className="mt-2">
                  <label className="mb-1 block font-mono text-[10px] text-[#57534E]">
                    Signal Window Override (preview CSV floats)
                  </label>
                  <input
                    type="text"
                    value={customSignalText}
                    onChange={(e) => setCustomSignalText(e.target.value)}
                    placeholder="e.g. 1.01, 0.99, 1.04, 2.95, 3.12, 3.08"
                    className="w-full border border-[#DCD4C8] bg-[#FAF8F5] px-2 py-1 font-mono text-[11px] text-[#1C1917] placeholder:text-[#A8A29E] focus:border-[#1E4D3B] focus:outline-none"
                  />
                </div>
              </div>
            )}

            {studioTab === "prompt" && (
              <div className="space-y-2 p-2.5">
                <div>
                  <label className="mb-1 block font-mono text-[10px] uppercase text-[#57534E]">
                    OpenRouter System Prompt Contract
                  </label>
                  <textarea
                    rows={3}
                    value={customPromptNote}
                    onChange={(e) => setCustomPromptNote(e.target.value)}
                    className="w-full border border-[#DCD4C8] bg-[#FAF8F5] p-2 font-mono text-[11px] text-[#1C1917] focus:border-[#1E4D3B] focus:outline-none"
                  />
                </div>
                <div>
                  <div className="mb-1 font-mono text-[10px] uppercase text-[#57534E]">
                    Sample Wire Payload Preview
                  </div>
                  <pre className="max-h-36 overflow-auto border border-[#DCD4C8] bg-[#FAF8F5] p-2 font-mono text-[10px] leading-relaxed text-[#1C1917]">
                    {JSON.stringify(
                      {
                        sensor_id: `SENSOR-${String(previewSampleIdx).padStart(3, "0")}`,
                        schema_version: preview.corruptedSchema ? undefined : "v1",
                        reading: preview.faulted[preview.faulted.length - 1],
                        readings: preview.faulted.slice(0, 6),
                        network_delay_ms: preview.delayMs || undefined,
                      },
                      null,
                      2
                    )}
                  </pre>
                </div>
              </div>
            )}

            {studioTab === "assertions" && (
              <div className="space-y-2.5 p-2.5">
                <p className="text-[11px] text-[#57534E]">
                  Thresholds sent to <code className="font-mono text-[#1C1917]">POST /runs/&#123;run_id&#125;/ci-gate</code> after evaluation.
                </p>
                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label className="mb-1 block font-mono text-[10px] text-[#57534E]">
                      Min Acc
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={1}
                      step={0.05}
                      value={ciThresholds.min_accuracy}
                      onChange={(e) =>
                        onCiThresholdsChange({
                          ...ciThresholds,
                          min_accuracy: Math.max(0, Math.min(1, Number(e.target.value) || 0)),
                        })
                      }
                      className="w-full border border-[#DCD4C8] bg-[#FAF8F5] px-2 py-1 font-mono text-xs"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block font-mono text-[10px] text-[#57534E]">
                      Min Surv
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={1}
                      step={0.05}
                      value={ciThresholds.min_fault_survival_rate}
                      onChange={(e) =>
                        onCiThresholdsChange({
                          ...ciThresholds,
                          min_fault_survival_rate: Math.max(
                            0,
                            Math.min(1, Number(e.target.value) || 0)
                          ),
                        })
                      }
                      className="w-full border border-[#DCD4C8] bg-[#FAF8F5] px-2 py-1 font-mono text-xs"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block font-mono text-[10px] text-[#57534E]">
                      Max P95 ms
                    </label>
                    <input
                      type="number"
                      min={10}
                      max={15000}
                      step={50}
                      value={ciThresholds.max_p95_latency_ms}
                      onChange={(e) =>
                        onCiThresholdsChange({
                          ...ciThresholds,
                          max_p95_latency_ms: Math.max(10, Number(e.target.value) || 2000),
                        })
                      }
                      className="w-full border border-[#DCD4C8] bg-[#FAF8F5] px-2 py-1 font-mono text-xs"
                    />
                  </div>
                </div>
              </div>
            )}
          </div>
        </section>

        {/* SECTION 2: FAULT INJECTION CONTROL PANEL */}
        <section>
          <div className="mb-3 flex items-center justify-between border-b border-[#DCD4C8] pb-2">
            <div className="flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 text-[#B45309]" />
              <h2 className="text-xs font-semibold uppercase tracking-wider text-[#1C1917]">
                2. Fault Injection Panel
              </h2>
            </div>
            <span className="font-mono text-[11px] text-[#B45309]">
              {activeFaultConfigs.length} enabled
            </span>
          </div>

          {/* Preset Loader */}
          <div className="mb-3">
            <label className="mb-1 block text-xs font-medium text-[#57534E]">
              Load Backend Fault Preset
            </label>
            <select
              value={activePresetId ?? ""}
              onChange={(e) => {
                const found = presets.find((p) => p.preset_id === e.target.value);
                if (found) onApplyPreset(found);
              }}
              className="w-full border border-[#DCD4C8] bg-[#F5F1EB] px-2.5 py-1.5 text-xs text-[#1C1917] focus:border-[#1E4D3B] focus:outline-none"
            >
              <option value="">Custom fault configuration</option>
              {presets.map((preset) => (
                <option key={preset.preset_id} value={preset.preset_id}>
                  {preset.name} ({preset.faults.length} faults)
                </option>
              ))}
            </select>
          </div>

          {/* Fault Injector Controls */}
          <div className="space-y-2.5">
            {FAULT_ORDER.map((faultType) => {
              const meta = FAULT_META[faultType];
              const state = faultState[faultType];

              return (
                <motion.div
                  key={faultType}
                  whileHover={{ y: -2 }}
                  transition={{ type: "spring", stiffness: 360, damping: 26 }}
                  className={`border p-2.5 transition-colors ${
                    state.enabled
                      ? "border-[#8C3B2B]/55 bg-[#FBF1E6]/60"
                      : "border-[#DCD4C8] bg-[#F5F1EB]/60"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <label className="flex cursor-pointer items-center gap-2">
                      <input
                        type="checkbox"
                        checked={state.enabled}
                        onChange={(e) =>
                          updateFault(faultType, { enabled: e.target.checked })
                        }
                        className="h-3.5 w-3.5 accent-[#B45309]"
                      />
                      <span className="text-xs font-semibold text-[#1C1917]">
                        {meta.label}
                      </span>
                    </label>
                    <span className="font-mono text-[11px] font-medium tabular-nums text-[#B45309]">
                      sev {state.enabled ? state.severity.toFixed(2) : "0.00"}
                    </span>
                  </div>

                  <p className="mt-1 text-[11px] leading-snug text-[#57534E]">
                    {meta.description}
                  </p>

                  {state.enabled && (
                    <div className="mt-2 space-y-2 border-t border-[#E8C9A6]/70 pt-2">
                      <div className="flex items-center gap-2">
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
                          className="eval-slider fault-slider flex-1"
                        />
                        <span className="w-10 text-right font-mono text-[11px] tabular-nums text-[#1C1917]">
                          {Math.round(state.severity * 100)}%
                        </span>
                      </div>

                      {meta.paramKey && (
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono text-[10px] text-[#57534E]">
                            params.{meta.paramKey}
                          </span>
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
                            className="w-20 border border-[#DCD4C8] bg-[#FAF8F5] px-1.5 py-0.5 text-right font-mono text-[11px] text-[#1C1917]"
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

      {/* Bottom Sticky Run Bar */}
      <div className="flex gap-2 border-t border-[#DCD4C8] bg-[#EFE9E0] p-3">
        <button
          type="button"
          onClick={onRunDiffEval}
          disabled={isRunning || !backendOnline || selectedCandidateIds.length === 0}
          className="flex flex-1 items-center justify-center gap-1.5 border border-[#1E4D3B] bg-[#1E4D3B] px-3 py-2 text-xs font-medium text-[#FAF8F5] transition-colors hover:bg-[#163B2D] disabled:cursor-not-allowed disabled:opacity-50"
        >
          <Play className="h-3.5 w-3.5 fill-current" />
          <span>Run Baseline vs Fault</span>
        </button>
        <button
          type="button"
          onClick={onRunFaultOnly}
          disabled={isRunning || !backendOnline || selectedCandidateIds.length === 0}
          className="border border-[#C6BCB0] bg-[#FAF8F5] px-3 py-2 text-xs font-medium text-[#1C1917] transition-colors hover:border-[#1E4D3B] disabled:cursor-not-allowed disabled:opacity-50"
        >
          Fault Only
        </button>
      </div>
    </aside>
  );
}

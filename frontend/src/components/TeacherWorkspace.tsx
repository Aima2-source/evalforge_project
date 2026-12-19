"use client";

import { useState, type ChangeEvent } from "react";
import {
  CheckCircle2,
  ClipboardCheck,
  Download,
  FileUp,
  Play,
  Plus,
  Trash2,
  XCircle,
} from "lucide-react";
import { evaluateCiGate, fetchRunById, runEvaluate } from "@/lib/api";
import {
  FAULT_META,
  buildFaultConfigsFromState,
  createDefaultFaultState,
} from "@/lib/export";
import type { LabDefinition, RoleSession } from "@/lib/roles";
import type {
  CandidateInfo,
  CIGateRequest,
  CIGateResponse,
  EvalRunResult,
  FaultStateMap,
  FaultType,
  ParsedDatasetResponse,
  RunSummary,
} from "@/lib/types";

interface TeacherWorkspaceProps {
  session: RoleSession;
  apiBaseUrl: string;
  candidates: CandidateInfo[];
  runs: RunSummary[];
  teacherChallenges: LabDefinition[];
  onAddChallenge: (challenge: LabDefinition) => void;
  onRemoveChallenge: (id: string) => void;
  onRefreshRuns: () => Promise<void>;
  onInspectRun: (runId: string) => Promise<void>;
  backendOnline: boolean;
  uploadedDataset?: ParsedDatasetResponse | null;
}

interface GradedEntry {
  id: string;
  label: string;
  source: "fastapi_run" | "student_report";
  candidateId: string;
  accuracy: number;
  survival: number;
  p95Ms: number;
  passed: boolean;
  summary: string;
}

const FAULT_ORDER: FaultType[] = [
  "gaussian_noise",
  "packet_dropout",
  "latency_spike",
  "schema_corruption",
];

export function TeacherWorkspace({
  session,
  apiBaseUrl,
  candidates,
  runs,
  teacherChallenges,
  onAddChallenge,
  onRemoveChallenge,
  onRefreshRuns,
  onInspectRun,
  backendOnline,
  uploadedDataset,
}: TeacherWorkspaceProps) {
  const [code, setCode] = useState("LAB 04");
  const [title, setTitle] = useState("Adversarial Telemetry Triage");
  const [objective, setObjective] = useState(
    "Diagnose how hybrid guardrails outperform raw thresholds under combined Gaussian noise and schema corruption."
  );
  const [numSamples, setNumSamples] = useState(14);
  const [seed, setSeed] = useState(77);
  const [deadlineMs, setDeadlineMs] = useState(1500);
  const [faultState, setFaultState] = useState<FaultStateMap>(
    createDefaultFaultState
  );
  const [rubric, setRubric] = useState<CIGateRequest>({
    min_accuracy: 0.78,
    min_fault_survival_rate: 0.85,
    max_p95_latency_ms: 1500,
  });

  const [referenceResult, setReferenceResult] = useState<{
    run: EvalRunResult;
    gate: CIGateResponse | null;
  } | null>(null);
  const [gradedEntries, setGradedEntries] = useState<GradedEntry[]>([]);
  const [isBusy, setIsBusy] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const updateFault = (
    faultType: FaultType,
    patch: Partial<FaultStateMap[FaultType]>
  ) => {
    setFaultState((prev) => ({
      ...prev,
      [faultType]: { ...prev[faultType], ...patch },
    }));
  };

  const handlePublishChallenge = () => {
    const faults = buildFaultConfigsFromState(faultState, seed);
    const challenge: LabDefinition = {
      id: `teacher-${Date.now()}`,
      code: code.trim() || "LAB",
      title: title.trim() || "Custom Lab Challenge",
      subtitle: `${faults.length} fault(s) · min acc ${(rubric.min_accuracy * 100).toFixed(0)}%`,
      objective: objective.trim(),
      objectiveRomanUrdu: `${objective.trim()} (Assigned by ${session.displayName})`,
      source: "teacher",
      authorName: session.displayName,
      candidateIds: candidates.map((c) => c.candidate_id),
      numSamples,
      seed,
      deadlineMs,
      faults,
      rubric,
      sampleSignalHint: "1.02, 0.99, 1.04, 2.95, 3.12, 3.05",
    };
    onAddChallenge(challenge);
    setStatusMessage(
      `Published "${challenge.code}: ${challenge.title}" to Student Guided Labs.`
    );
  };

  const handleRunReference = async () => {
    setIsBusy(true);
    setStatusMessage(null);
    try {
      const faults = buildFaultConfigsFromState(faultState, seed);
      const run = await runEvaluate(apiBaseUrl, {
        candidate_ids: candidates.map((c) => c.candidate_id),
        faults,
        num_samples: uploadedDataset?.sample_count ?? numSamples,
        seed,
        deadline_ms: deadlineMs,
        custom_samples: uploadedDataset?.samples ?? null,
        dataset_name: uploadedDataset?.filename ?? null,
      });
      const target = run.recommended_candidate_id ?? run.candidate_metrics[0]?.candidate_id;
      const gate = target
        ? await evaluateCiGate(apiBaseUrl, run.run_id, {
            ...rubric,
            candidate_id: target,
            run_data: run,
          })
        : null;
      setReferenceResult({ run, gate });
      await onRefreshRuns();
      setStatusMessage(`Reference evaluation ${run.run_id} completed.`);
    } catch (err) {
      setStatusMessage(
        err instanceof Error ? err.message : "Failed to run reference evaluation."
      );
    } finally {
      setIsBusy(false);
    }
  };

  const handleGradeRun = async (runId: string) => {
    setIsBusy(true);
    setStatusMessage(null);
    try {
      const detail =
        referenceResult?.run.run_id === runId
          ? referenceResult.run
          : await fetchRunById(apiBaseUrl, runId);
      const gate = await evaluateCiGate(apiBaseUrl, runId, {
        ...rubric,
        run_data: detail,
      });
      let acc = 0;
      let surv = 0;
      let p95 = 0;
      if (detail.run_type === "evaluate") {
        const m = detail.candidate_metrics.find(
          (item) => item.candidate_id === gate.candidate_id
        );
        if (m) {
          acc = m.accuracy;
          surv = m.fault_survival_rate;
          p95 = m.p95_latency_ms;
        }
      } else {
        acc = gate.checks.find((c) => c.metric_name === "accuracy")?.actual_value ?? 0;
        surv =
          gate.checks.find((c) => c.metric_name === "fault_survival_rate")
            ?.actual_value ?? 0;
        p95 =
          gate.checks.find((c) => c.metric_name === "p95_latency_ms")
            ?.actual_value ?? 0;
      }

      const entry: GradedEntry = {
        id: runId,
        label: runId,
        source: "fastapi_run",
        candidateId: gate.candidate_id,
        accuracy: acc,
        survival: surv,
        p95Ms: p95,
        passed: gate.passed,
        summary: gate.summary,
      };
      setGradedEntries((prev) => [entry, ...prev.filter((x) => x.id !== entry.id)]);
    } catch (err) {
      setStatusMessage(
        err instanceof Error ? err.message : "Failed to grade run."
      );
    } finally {
      setIsBusy(false);
    }
  };

  const handleImportStudentReport = async (
    event: ChangeEvent<HTMLInputElement>
  ) => {
    const file = event.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as {
        student?: { name?: string; student_id?: string };
        lab?: { code?: string };
        faulted_run?: EvalRunResult;
      };
      const run = parsed.faulted_run;
      if (!run || !run.candidate_metrics?.length) {
        setStatusMessage("Invalid student report JSON (missing faulted_run).");
        return;
      }
      const target =
        run.candidate_metrics.find(
          (m) => m.candidate_id === run.recommended_candidate_id
        ) ?? run.candidate_metrics[0];
      const passed =
        target.accuracy >= rubric.min_accuracy &&
        target.fault_survival_rate >= rubric.min_fault_survival_rate &&
        target.p95_latency_ms <= rubric.max_p95_latency_ms;

      const label = parsed.student?.name
        ? `${parsed.student.name} (${parsed.student.student_id ?? ""}) · ${
            parsed.lab?.code ?? run.run_id
          }`
        : file.name;

      const entry: GradedEntry = {
        id: `${file.name}-${Date.now()}`,
        label,
        source: "student_report",
        candidateId: target.candidate_id,
        accuracy: target.accuracy,
        survival: target.fault_survival_rate,
        p95Ms: target.p95_latency_ms,
        passed,
        summary: `${passed ? "PASS" : "FAIL"} vs rubric (acc ${(
          target.accuracy * 100
        ).toFixed(1)}%, surv ${(target.fault_survival_rate * 100).toFixed(
          1
        )}%, p95 ${target.p95_latency_ms.toFixed(1)}ms)`,
      };
      setGradedEntries((prev) => [entry, ...prev]);
      setStatusMessage(`Graded student report "${file.name}".`);
    } catch {
      setStatusMessage("Could not parse uploaded JSON report.");
    } finally {
      event.target.value = "";
    }
  };

  const exportGradeSheetCsv = () => {
    const rows = [
      "entry,source,candidate_id,accuracy,survival_rate,p95_latency_ms,status,summary",
      ...gradedEntries.map((g) =>
        [
          `"${g.label.replace(/"/g, '""')}"`,
          g.source,
          g.candidateId,
          g.accuracy,
          g.survival,
          g.p95Ms,
          g.passed ? "PASS" : "NEEDS_REVIEW",
          `"${g.summary.replace(/"/g, '""')}"`,
        ].join(",")
      ),
    ];
    const blob = new Blob([rows.join("\n")], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `evalforge-grading-sheet.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="flex flex-1 flex-col lg:flex-row">
      {/* Left Challenge & Rubric Builder */}
      <aside className="flex w-full flex-col border-b border-[#DCD4C8] bg-[#FAF8F5] lg:w-[420px] lg:shrink-0 lg:border-b-0 lg:border-r">
        <div className="flex-1 space-y-4 overflow-y-auto p-4">
          <div className="flex items-center justify-between border-b border-[#DCD4C8] pb-2">
            <div className="flex items-center gap-2">
              <ClipboardCheck className="h-4 w-4 text-[#1E4D3B]" />
              <h2 className="text-xs font-semibold uppercase tracking-wider text-[#1C1917]">
                Challenge & Rubric Builder
              </h2>
            </div>
            <span className="font-mono text-[10px] text-[#57534E]">
              {session.identifier}
            </span>
          </div>

          <div className="grid grid-cols-3 gap-2">
            <div>
              <label className="mb-1 block font-mono text-[10px] text-[#57534E]">
                Code
              </label>
              <input
                type="text"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                className="w-full border border-[#DCD4C8] bg-[#F5F1EB] px-2 py-1 font-mono text-xs"
              />
            </div>
            <div className="col-span-2">
              <label className="mb-1 block font-mono text-[10px] text-[#57534E]">
                Challenge Title
              </label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="w-full border border-[#DCD4C8] bg-[#F5F1EB] px-2 py-1 text-xs"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block font-mono text-[10px] text-[#57534E]">
              Learning Objective
            </label>
            <textarea
              rows={2}
              value={objective}
              onChange={(e) => setObjective(e.target.value)}
              className="w-full border border-[#DCD4C8] bg-[#F5F1EB] p-2 text-xs"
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
                onChange={(e) => setNumSamples(Number(e.target.value) || 12)}
                className="w-full border border-[#DCD4C8] bg-[#F5F1EB] px-2 py-1 font-mono text-xs"
              />
            </div>
            <div>
              <label className="mb-1 block font-mono text-[10px] text-[#57534E]">
                Seed
              </label>
              <input
                type="number"
                value={seed}
                onChange={(e) => setSeed(Number(e.target.value) || 42)}
                className="w-full border border-[#DCD4C8] bg-[#F5F1EB] px-2 py-1 font-mono text-xs"
              />
            </div>
            <div>
              <label className="mb-1 block font-mono text-[10px] text-[#57534E]">
                Deadline ms
              </label>
              <input
                type="number"
                step={50}
                value={deadlineMs}
                onChange={(e) => setDeadlineMs(Number(e.target.value) || 1500)}
                className="w-full border border-[#DCD4C8] bg-[#F5F1EB] px-2 py-1 font-mono text-xs"
              />
            </div>
          </div>

          {/* Rubric Thresholds */}
          <div className="border border-[#DCD4C8] bg-[#F5F1EB] p-3">
            <div className="mb-2 font-mono text-[10px] font-semibold uppercase text-[#57534E]">
              Grading Rubric Thresholds (FastAPI /ci-gate)
            </div>
            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="mb-1 block font-mono text-[10px] text-[#57534E]">
                  Min Acc
                </label>
                <input
                  type="number"
                  min={0}
                  max={1}
                  step={0.02}
                  value={rubric.min_accuracy}
                  onChange={(e) =>
                    setRubric({ ...rubric, min_accuracy: Number(e.target.value) || 0 })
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
                  step={0.02}
                  value={rubric.min_fault_survival_rate}
                  onChange={(e) =>
                    setRubric({
                      ...rubric,
                      min_fault_survival_rate: Number(e.target.value) || 0,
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
                  step={50}
                  value={rubric.max_p95_latency_ms}
                  onChange={(e) =>
                    setRubric({
                      ...rubric,
                      max_p95_latency_ms: Number(e.target.value) || 1500,
                    })
                  }
                  className="w-full border border-[#DCD4C8] bg-[#FAF8F5] px-2 py-1 font-mono text-xs"
                />
              </div>
            </div>
          </div>

          {/* Faults for Challenge */}
          <div className="space-y-2">
            <div className="font-mono text-[10px] font-semibold uppercase text-[#57534E]">
              Challenge Fault Profile
            </div>
            {FAULT_ORDER.map((ft) => {
              const st = faultState[ft];
              return (
                <div
                  key={ft}
                  className={`border p-2 ${
                    st.enabled
                      ? "border-[#E8C9A6] bg-[#FBF1E6]/60"
                      : "border-[#DCD4C8] bg-[#F5F1EB]"
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <label className="flex cursor-pointer items-center gap-2 text-xs font-medium">
                      <input
                        type="checkbox"
                        checked={st.enabled}
                        onChange={(e) =>
                          updateFault(ft, { enabled: e.target.checked })
                        }
                        className="accent-[#B45309]"
                      />
                      {FAULT_META[ft].label}
                    </label>
                    <span className="font-mono text-[11px] text-[#B45309]">
                      {st.enabled ? st.severity.toFixed(2) : "off"}
                    </span>
                  </div>
                  {st.enabled && (
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.05}
                      value={st.severity}
                      onChange={(e) =>
                        updateFault(ft, { severity: Number(e.target.value) })
                      }
                      className="eval-slider fault-slider mt-2 w-full"
                    />
                  )}
                </div>
              );
            })}
          </div>
        </div>

        <div className="flex gap-2 border-t border-[#DCD4C8] bg-[#EFE9E0] p-3">
          <button
            type="button"
            onClick={handlePublishChallenge}
            className="flex flex-1 items-center justify-center gap-1.5 border border-[#1E4D3B] bg-[#1E4D3B] px-3 py-2 text-xs font-medium text-[#FAF8F5] hover:bg-[#163B2D]"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Publish to Student Labs</span>
          </button>
          <button
            type="button"
            disabled={isBusy || !backendOnline}
            onClick={() => void handleRunReference()}
            className="inline-flex items-center gap-1.5 border border-[#C6BCB0] bg-[#FAF8F5] px-3 py-2 text-xs font-medium text-[#1C1917] hover:border-[#1E4D3B] disabled:opacity-50"
          >
            <Play className="h-3 w-3" />
            <span>Run Ref</span>
          </button>
        </div>
      </aside>

      {/* Right Educator Grading & Overview Canvas */}
      <main className="flex-1 space-y-5 overflow-y-auto p-4 lg:p-6">
        {statusMessage && (
          <div className="border border-[#B8CEC4] bg-[#EAF1EE] px-3 py-2 font-mono text-xs text-[#1E4D3B]">
            {statusMessage}
          </div>
        )}

        {/* Reference Solution Summary */}
        {referenceResult && (
          <section className="border border-[#DCD4C8] bg-[#FAF8F5] p-4">
            <div className="mb-2 flex items-center justify-between border-b border-[#DCD4C8] pb-2">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-[#1C1917]">
                Reference Run Benchmark ({referenceResult.run.run_id})
              </h3>
              {referenceResult.gate && (
                <span
                  className={`font-mono text-xs font-semibold ${
                    referenceResult.gate.passed
                      ? "text-[#1E4D3B]"
                      : "text-[#991B1B]"
                  }`}
                >
                  {referenceResult.gate.passed ? "RUBRIC PASS" : "RUBRIC FAIL"}
                </span>
              )}
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3 lg:grid-cols-5">
              {referenceResult.run.candidate_metrics.map((m) => (
                <div
                  key={m.candidate_id}
                  className="border border-[#DCD4C8] bg-[#F5F1EB] p-2.5 font-mono text-xs"
                >
                  <div className="truncate font-semibold text-[#1C1917]">
                    {m.candidate_id}
                  </div>
                  <div className="mt-1 text-[11px] text-[#57534E]">
                    Acc: {(m.accuracy * 100).toFixed(1)}%
                  </div>
                  <div className="text-[11px] text-[#57534E]">
                    Surv: {(m.fault_survival_rate * 100).toFixed(1)}%
                  </div>
                  <div className="text-[11px] text-[#57534E]">
                    P95: {m.p95_latency_ms.toFixed(1)} ms
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Published Challenges */}
        <section className="border border-[#DCD4C8] bg-[#FAF8F5] p-4">
          <h3 className="mb-2.5 text-xs font-semibold uppercase tracking-wider text-[#1C1917]">
            Published Teacher Challenges ({teacherChallenges.length})
          </h3>
          {teacherChallenges.length === 0 ? (
            <p className="font-mono text-xs text-[#57534E]">
              No custom challenges published yet. Configure a challenge on the left and click &ldquo;Publish to Student Labs&rdquo; to assign it to students.
            </p>
          ) : (
            <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
              {teacherChallenges.map((ch) => (
                <div
                  key={ch.id}
                  className="flex items-start justify-between border border-[#DCD4C8] bg-[#F5F1EB] p-3"
                >
                  <div>
                    <div className="font-mono text-[10px] font-semibold text-[#1E4D3B]">
                      {ch.code} · {ch.numSamples} samples · seed {ch.seed}
                    </div>
                    <div className="text-xs font-semibold text-[#1C1917]">
                      {ch.title}
                    </div>
                    <div className="mt-0.5 text-[11px] text-[#57534E]">
                      {ch.objective}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onRemoveChallenge(ch.id)}
                    className="p-1 text-[#57534E] hover:text-[#991B1B]"
                    title="Delete challenge"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Student Grading Desk */}
        <section className="border border-[#DCD4C8] bg-[#FAF8F5]">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#DCD4C8] bg-[#EFE9E0] px-4 py-2.5">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-[#1C1917]">
              Student Run Grading Desk
            </h3>
            <div className="flex items-center gap-2">
              <label className="inline-flex cursor-pointer items-center gap-1.5 border border-[#1E4D3B] bg-[#FAF8F5] px-2.5 py-1 font-mono text-[11px] font-medium text-[#1E4D3B] hover:bg-[#EAF1EE]">
                <FileUp className="h-3.5 w-3.5" />
                <span>Grade Student JSON Report</span>
                <input
                  type="file"
                  accept="application/json,.json"
                  onChange={handleImportStudentReport}
                  className="hidden"
                />
              </label>
              {gradedEntries.length > 0 && (
                <button
                  type="button"
                  onClick={exportGradeSheetCsv}
                  className="inline-flex items-center gap-1 border border-[#DCD4C8] bg-[#FAF8F5] px-2.5 py-1 font-mono text-[11px] hover:border-[#1E4D3B]"
                >
                  <Download className="h-3 w-3" />
                  Export Grades CSV
                </button>
              )}
            </div>
          </div>

          {/* Graded Submissions Table */}
          {gradedEntries.length > 0 && (
            <div className="border-b border-[#DCD4C8] p-3">
              <div className="mb-2 font-mono text-[10px] uppercase text-[#57534E]">
                Graded Submissions ({gradedEntries.length})
              </div>
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-[#DCD4C8] bg-[#F5F1EB] font-mono text-[10px] uppercase text-[#57534E]">
                      <th className="px-2.5 py-1.5">Submission / Run</th>
                      <th className="px-2.5 py-1.5">Candidate</th>
                      <th className="px-2.5 py-1.5 text-right">Accuracy</th>
                      <th className="px-2.5 py-1.5 text-right">Survival</th>
                      <th className="px-2.5 py-1.5 text-right">P95 ms</th>
                      <th className="px-2.5 py-1.5">Verdict</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#DCD4C8]">
                    {gradedEntries.map((item) => (
                      <tr key={item.id}>
                        <td className="px-2.5 py-1.5 font-mono text-[11px] text-[#1C1917]">
                          {item.label}
                        </td>
                        <td className="px-2.5 py-1.5 font-mono text-[11px] text-[#57534E]">
                          {item.candidateId}
                        </td>
                        <td className="px-2.5 py-1.5 text-right font-mono tabular-nums">
                          {(item.accuracy * 100).toFixed(1)}%
                        </td>
                        <td className="px-2.5 py-1.5 text-right font-mono tabular-nums">
                          {(item.survival * 100).toFixed(1)}%
                        </td>
                        <td className="px-2.5 py-1.5 text-right font-mono tabular-nums">
                          {item.p95Ms.toFixed(1)}
                        </td>
                        <td className="px-2.5 py-1.5 font-mono text-[11px] font-semibold">
                          {item.passed ? (
                            <span className="inline-flex items-center gap-1 text-[#1E4D3B]">
                              <CheckCircle2 className="h-3.5 w-3.5" /> PASS
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-[#991B1B]">
                              <XCircle className="h-3.5 w-3.5" /> NEEDS REVIEW
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* FastAPI Stored Runs to Grade */}
          <div className="p-3">
            <div className="mb-2 font-mono text-[10px] uppercase text-[#57534E]">
              Recent FastAPI Runs (Click Grade to verify against active rubric)
            </div>
            {runs.length === 0 ? (
              <p className="py-4 text-center font-mono text-xs text-[#57534E]">
                No runs stored yet. Run a reference evaluation above or let students run a lab.
              </p>
            ) : (
              <div className="space-y-1.5">
                {runs.slice(0, 10).map((run) => (
                  <div
                    key={run.run_id}
                    className="flex flex-wrap items-center justify-between gap-2 border border-[#DCD4C8] bg-[#F5F1EB] px-3 py-2 font-mono text-xs"
                  >
                    <div>
                      <span className="font-semibold text-[#1C1917]">
                        {run.run_id}
                      </span>{" "}
                      <span className="text-[#57534E]">· {run.summary}</span>
                    </div>
                    <div className="flex gap-1.5">
                      <button
                        type="button"
                        disabled={isBusy || !backendOnline}
                        onClick={() => void handleGradeRun(run.run_id)}
                        className="border border-[#1E4D3B] bg-[#EAF1EE] px-2.5 py-1 text-[11px] font-medium text-[#1E4D3B] hover:bg-[#1E4D3B] hover:text-[#FAF8F5]"
                      >
                        Grade Against Rubric
                      </button>
                      <button
                        type="button"
                        onClick={() => void onInspectRun(run.run_id)}
                        className="border border-[#DCD4C8] bg-[#FAF8F5] px-2 py-1 text-[11px] text-[#1C1917] hover:border-[#1E4D3B]"
                      >
                        Inspect
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>
      </main>
    </div>
  );
}

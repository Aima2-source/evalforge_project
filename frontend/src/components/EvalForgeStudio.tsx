"use client";

import { useCallback, useEffect, useState } from "react";
import { AlertCircle, RefreshCw } from "lucide-react";
import {
  DEFAULT_API_BASE_URL,
  evaluateCiGate,
  fetchCandidates,
  fetchHealth,
  fetchPresets,
  fetchRunById,
  fetchRuns,
  runEvaluate,
  runSweep,
} from "@/lib/api";
import {
  buildFaultConfigsFromState,
  createDefaultFaultState,
} from "@/lib/export";
import type {
  CandidateInfo,
  CIGateRequest,
  DiffEvaluationBundle,
  FaultStateMap,
  FaultType,
  HealthResponse,
  PresetSpec,
  RunSummary,
  SweepRunResult,
} from "@/lib/types";
import { DiffInspector } from "./DiffInspector";
import { StudioSidebar } from "./StudioSidebar";
import { SuitesAndHistory } from "./SuitesAndHistory";
import { SweepWorkspace } from "./SweepWorkspace";
import { TopBar, type StudioTab } from "./TopBar";

const API_URL_STORAGE_KEY = "evalforge_api_base_url";

export function EvalForgeStudio() {
  const [apiBaseUrl, setApiBaseUrl] = useState<string>(DEFAULT_API_BASE_URL);
  const [activeTab, setActiveTab] = useState<StudioTab>("studio");

  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [healthError, setHealthError] = useState<string | null>(null);
  const [candidates, setCandidates] = useState<CandidateInfo[]>([]);
  const [presets, setPresets] = useState<PresetSpec[]>([]);
  const [runs, setRuns] = useState<RunSummary[]>([]);

  // Studio & Pipeline Parameters
  const [selectedCandidateIds, setSelectedCandidateIds] = useState<string[]>([]);
  const [numSamples, setNumSamples] = useState<number>(12);
  const [seed, setSeed] = useState<number>(42);
  const [deadlineMs, setDeadlineMs] = useState<number>(1500);
  const [activePresetId, setActivePresetId] = useState<string | null>(
    "noisy-edge-sensor"
  );
  const [faultState, setFaultState] = useState<FaultStateMap>(
    createDefaultFaultState
  );
  const [ciThresholds, setCiThresholds] = useState<CIGateRequest>({
    min_accuracy: 0.75,
    min_fault_survival_rate: 0.8,
    max_p95_latency_ms: 2000,
  });

  // Execution state
  const [diffBundle, setDiffBundle] = useState<DiffEvaluationBundle | null>(null);
  const [selectedDiffCandidateId, setSelectedDiffCandidateId] = useState<
    string | null
  >(null);
  const [sweepResult, setSweepResult] = useState<SweepRunResult | null>(null);
  const [isRunning, setIsRunning] = useState<boolean>(false);
  const [isRunningGate, setIsRunningGate] = useState<boolean>(false);
  const [suiteProgress, setSuiteProgress] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  useEffect(() => {
    const saved = window.localStorage.getItem(API_URL_STORAGE_KEY);
    if (saved) {
      setApiBaseUrl(saved);
    }
  }, []);

  const bootstrapBackend = useCallback(async (baseUrl: string) => {
    try {
      setHealthError(null);
      const [h, cands, pres, runList] = await Promise.all([
        fetchHealth(baseUrl),
        fetchCandidates(baseUrl),
        fetchPresets(baseUrl),
        fetchRuns(baseUrl),
      ]);
      setHealth(h);
      setCandidates(cands);
      setPresets(pres);
      setRuns(runList);
      setSelectedCandidateIds((prev) =>
        prev.length > 0 ? prev : cands.map((c) => c.candidate_id)
      );
    } catch (err) {
      setHealth(null);
      setHealthError(
        err instanceof Error
          ? err.message
          : "Unable to reach FastAPI backend."
      );
    }
  }, []);

  useEffect(() => {
    void bootstrapBackend(apiBaseUrl);
  }, [apiBaseUrl, bootstrapBackend]);

  const refreshRunsAndHealth = useCallback(async () => {
    try {
      const [h, runList] = await Promise.all([
        fetchHealth(apiBaseUrl),
        fetchRuns(apiBaseUrl),
      ]);
      setHealth(h);
      setRuns(runList);
    } catch {
      // Handled by main health check.
    }
  }, [apiBaseUrl]);

  const handleApiBaseUrlChange = (nextUrl: string) => {
    window.localStorage.setItem(API_URL_STORAGE_KEY, nextUrl);
    setApiBaseUrl(nextUrl);
  };

  const handleToggleCandidate = (id: string) => {
    setSelectedCandidateIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleApplyPreset = (preset: PresetSpec) => {
    setActivePresetId(preset.preset_id);
    setNumSamples(preset.recommended_num_samples);
    const nextState: FaultStateMap = {
      gaussian_noise: { enabled: false, severity: 0.45, max_sigma: 2.6 },
      packet_dropout: { enabled: false, severity: 0.25, max_drop_rate: 0.9 },
      latency_spike: { enabled: false, severity: 0.5, max_spike_ms: 2100 },
      schema_corruption: { enabled: false, severity: 0.4 },
    };
    for (const f of preset.faults) {
      nextState[f.fault_type] = {
        ...nextState[f.fault_type],
        enabled: true,
        severity: f.severity,
      };
    }
    setFaultState(nextState);
  };

  const executeDiffEval = useCallback(
    async (withBaseline: boolean, presetOverride?: PresetSpec) => {
      if (selectedCandidateIds.length === 0) return;
      setIsRunning(true);
      setActionError(null);
      try {
        const faultsToRun = presetOverride
          ? presetOverride.faults.map((f) => ({ ...f, seed }))
          : buildFaultConfigsFromState(faultState, seed);
        const samplesToRun = presetOverride
          ? presetOverride.recommended_num_samples
          : numSamples;

        const basePromise = withBaseline
          ? runEvaluate(apiBaseUrl, {
              candidate_ids: selectedCandidateIds,
              faults: [],
              num_samples: samplesToRun,
              seed,
              deadline_ms: deadlineMs,
            })
          : Promise.resolve(null);

        const faultPromise = runEvaluate(apiBaseUrl, {
          candidate_ids: selectedCandidateIds,
          faults: faultsToRun,
          num_samples: samplesToRun,
          seed,
          preset_id: faultsToRun.length === 0 ? activePresetId : null,
          deadline_ms: deadlineMs,
        });

        const [baselineRes, faultRes] = await Promise.all([
          basePromise,
          faultPromise,
        ]);

        const gateTarget =
          faultRes.recommended_candidate_id ??
          faultRes.candidate_metrics[0]?.candidate_id ??
          null;
        const gateRes = gateTarget
          ? await evaluateCiGate(apiBaseUrl, faultRes.run_id, {
              ...ciThresholds,
              candidate_id: gateTarget,
            })
          : null;

        setDiffBundle({
          baseline: baselineRes,
          faulted: faultRes,
          ciGate: gateRes,
        });
        setSelectedDiffCandidateId(gateTarget);
        setActiveTab("studio");
        await refreshRunsAndHealth();
      } catch (err) {
        setActionError(
          err instanceof Error ? err.message : "Evaluation request failed."
        );
      } finally {
        setIsRunning(false);
      }
    },
    [
      apiBaseUrl,
      selectedCandidateIds,
      faultState,
      seed,
      numSamples,
      deadlineMs,
      activePresetId,
      ciThresholds,
      refreshRunsAndHealth,
    ]
  );

  const handleRerunCiGate = async (candidateId: string) => {
    if (!diffBundle) return;
    setIsRunningGate(true);
    setActionError(null);
    try {
      const gate = await evaluateCiGate(apiBaseUrl, diffBundle.faulted.run_id, {
        ...ciThresholds,
        candidate_id: candidateId,
      });
      setDiffBundle({ ...diffBundle, ciGate: gate });
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : "CI Gate evaluation failed."
      );
    } finally {
      setIsRunningGate(false);
    }
  };

  const handleRunSweep = async (params: {
    faultTypes: FaultType[];
    severities: number[];
    numSamples: number;
    accuracyThreshold: number;
    survivalThreshold: number;
  }) => {
    setIsRunning(true);
    setActionError(null);
    try {
      const result = await runSweep(apiBaseUrl, {
        candidate_ids:
          selectedCandidateIds.length > 0 ? selectedCandidateIds : null,
        fault_types: params.faultTypes,
        severities: params.severities,
        num_samples: params.numSamples,
        seed,
        deadline_ms: deadlineMs,
        accuracy_threshold: params.accuracyThreshold,
        survival_threshold: params.survivalThreshold,
      });
      setSweepResult(result);
      await refreshRunsAndHealth();
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : "Stress sweep failed."
      );
    } finally {
      setIsRunning(false);
    }
  };

  const handleRunSuite = async (preset: PresetSpec) => {
    handleApplyPreset(preset);
    await executeDiffEval(true, preset);
  };

  const handleRunAllSuites = async () => {
    setIsRunning(true);
    setActionError(null);
    try {
      for (let i = 0; i < presets.length; i++) {
        const preset = presets[i];
        setSuiteProgress(`Running ${i + 1}/${presets.length}: ${preset.name}`);
        await runEvaluate(apiBaseUrl, {
          candidate_ids:
            selectedCandidateIds.length > 0 ? selectedCandidateIds : null,
          faults: preset.faults.map((f) => ({ ...f, seed })),
          num_samples: preset.recommended_num_samples,
          seed,
          preset_id: preset.preset_id,
          deadline_ms: deadlineMs,
        });
      }
      setSuiteProgress(`Completed ${presets.length} suites`);
      await refreshRunsAndHealth();
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : "Batch suite execution failed."
      );
    } finally {
      setIsRunning(false);
    }
  };

  const handleInspectRun = async (runId: string) => {
    setIsRunning(true);
    setActionError(null);
    try {
      const detail = await fetchRunById(apiBaseUrl, runId);
      if (detail.run_type === "sweep") {
        setSweepResult(detail);
        setActiveTab("sweep");
      } else {
        const gate = detail.recommended_candidate_id
          ? await evaluateCiGate(apiBaseUrl, detail.run_id, {
              ...ciThresholds,
              candidate_id: detail.recommended_candidate_id,
            })
          : null;
        setDiffBundle({
          baseline: null,
          faulted: detail,
          ciGate: gate,
        });
        setSelectedDiffCandidateId(detail.recommended_candidate_id);
        setActiveTab("studio");
      }
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : "Failed to load run details."
      );
    } finally {
      setIsRunning(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col bg-[#F5F1EB] text-[#1C1917]">
      <TopBar
        activeTab={activeTab}
        onTabChange={setActiveTab}
        health={health}
        healthError={healthError}
        apiBaseUrl={apiBaseUrl}
        onApiBaseUrlChange={handleApiBaseUrlChange}
        onRefreshHealth={() => void bootstrapBackend(apiBaseUrl)}
        onRunDiffEval={() => void executeDiffEval(true)}
        isRunning={isRunning}
      />

      {/* Offline / Error Banners */}
      {!health && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E8C9A6] bg-[#FBF1E6] px-4 py-2 text-xs text-[#1C1917] lg:px-6">
          <div className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 text-[#B45309]" />
            <span>
              FastAPI backend is unreachable at{" "}
              <code className="font-mono font-semibold">{apiBaseUrl}</code>. Start it with{" "}
              <code className="border border-[#E8C9A6] bg-[#FAF8F5] px-1.5 py-0.5 font-mono text-[11px]">
                cd backend; .\.venv\Scripts\uvicorn.exe app.main:app --reload --port 8000
              </code>
            </span>
          </div>
          <button
            type="button"
            onClick={() => void bootstrapBackend(apiBaseUrl)}
            className="inline-flex items-center gap-1 border border-[#B45309] bg-[#FAF8F5] px-2.5 py-1 font-mono text-[11px] font-medium text-[#B45309] hover:bg-[#B45309] hover:text-[#FAF8F5]"
          >
            <RefreshCw className="h-3 w-3" />
            Retry Connection
          </button>
        </div>
      )}

      {actionError && (
        <div className="flex items-center justify-between border-b border-[#E5B8B8] bg-[#FCECEC] px-4 py-2 font-mono text-xs text-[#991B1B] lg:px-6">
          <span>Error: {actionError}</span>
          <button
            type="button"
            onClick={() => setActionError(null)}
            className="underline"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Active Workspace View */}
      <div className="flex flex-1 flex-col lg:flex-row">
        {activeTab === "studio" && (
          <>
            <StudioSidebar
              candidates={candidates}
              selectedCandidateIds={selectedCandidateIds}
              onToggleCandidate={handleToggleCandidate}
              onSelectCandidateGroup={setSelectedCandidateIds}
              presets={presets}
              activePresetId={activePresetId}
              onApplyPreset={handleApplyPreset}
              numSamples={numSamples}
              onNumSamplesChange={setNumSamples}
              seed={seed}
              onSeedChange={setSeed}
              deadlineMs={deadlineMs}
              onDeadlineMsChange={setDeadlineMs}
              faultState={faultState}
              onFaultStateChange={(next) => {
                setActivePresetId(null);
                setFaultState(next);
              }}
              ciThresholds={ciThresholds}
              onCiThresholdsChange={setCiThresholds}
              onRunDiffEval={() => void executeDiffEval(true)}
              onRunFaultOnly={() => void executeDiffEval(false)}
              isRunning={isRunning}
              backendOnline={Boolean(health)}
            />
            <DiffInspector
              bundle={diffBundle}
              selectedCandidateId={selectedDiffCandidateId}
              onSelectCandidateId={setSelectedDiffCandidateId}
              ciThresholds={ciThresholds}
              onRerunCiGate={(cid) => void handleRerunCiGate(cid)}
              isRunningGate={isRunningGate}
            />
          </>
        )}

        {activeTab === "sweep" && (
          <SweepWorkspace
            candidates={candidates}
            selectedCandidateIds={selectedCandidateIds}
            seed={seed}
            deadlineMs={deadlineMs}
            sweepResult={sweepResult}
            onRunSweep={(p) => void handleRunSweep(p)}
            isRunning={isRunning}
            backendOnline={Boolean(health)}
          />
        )}

        {activeTab === "history" && (
          <SuitesAndHistory
            presets={presets}
            runs={runs}
            onRefreshRuns={() => void refreshRunsAndHealth()}
            onRunSuite={handleRunSuite}
            onRunAllSuites={handleRunAllSuites}
            onInspectRun={handleInspectRun}
            fetchRunDetail={(runId) => fetchRunById(apiBaseUrl, runId)}
            isRunning={isRunning}
            suiteProgress={suiteProgress}
            backendOnline={Boolean(health)}
          />
        )}
      </div>
    </div>
  );
}

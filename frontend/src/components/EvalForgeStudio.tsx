"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { MotionConfig } from "framer-motion";
import { AlertCircle, RefreshCw } from "lucide-react";
import {
  DEFAULT_API_BASE_URL,
  evaluateCiGate,
  fetchCandidates,
  fetchHealth,
  fetchPresets,
  fetchRunById,
  fetchRuns,
  isLocalhostUrl,
  normalizeApiBaseUrl,
  parseDataset,
  resolveApiBaseUrl,
  runEvaluate,
  runSweep,
} from "@/lib/api";
import {
  buildFaultConfigsFromState,
  createDefaultFaultState,
} from "@/lib/export";
import { BUILTIN_STUDENT_LABS } from "@/lib/labs";
import {
  faultConfigsToStateMap,
  type LabDefinition,
  type UserRole,
} from "@/lib/roles";
import type {
  CandidateInfo,
  CIGateRequest,
  DiffEvaluationBundle,
  FaultStateMap,
  FaultType,
  HealthResponse,
  ParsedDatasetResponse,
  PresetSpec,
  RunSummary,
  StoredRun,
  SweepRunResult,
} from "@/lib/types";
import { ArchitectWorkspace } from "./ArchitectWorkspace";
import { CustomDatasetBar } from "./CustomDatasetBar";
import { DiffInspector } from "./DiffInspector";
import { EvalForgeAssistant } from "./EvalForgeAssistant";
import { FluidSignalRibbon } from "./FluidSignalRibbon";
import { LoginGate } from "./LoginGate";
import { useSession } from "./SessionContext";
import { SignalSwarmPanel } from "./SignalSwarmPanel";
import { StudentWorkspace } from "./StudentWorkspace";
import { StudioSidebar } from "./StudioSidebar";
import { SuitesAndHistory } from "./SuitesAndHistory";
import { SweepWorkspace } from "./SweepWorkspace";
import { TeacherWorkspace } from "./TeacherWorkspace";
import { TopBar, type StudioTab } from "./TopBar";

const API_URL_STORAGE_KEY = "evalforge_api_base_url";

function getTabsForRole(role: UserRole): { id: StudioTab; label: string }[] {
  if (role === "student") {
    return [
      { id: "student_lab", label: "Guided Lab Studio" },
      { id: "sweep", label: "Stress Sweep Lab" },
      { id: "history", label: "Lab History & Export" },
    ];
  }
  if (role === "teacher") {
    return [
      { id: "teacher_desk", label: "Challenge Builder & Grading" },
      { id: "studio", label: "Diff & Trace Inspector" },
      { id: "history", label: "Run Ledger" },
    ];
  }
  if (role === "architect") {
    return [
      { id: "architect_sla", label: "SLA & Stage Architecture" },
      { id: "sweep", label: "Stress Sweep & Pareto" },
      { id: "studio", label: "Diff & Trace Inspector" },
      { id: "history", label: "Run History" },
    ];
  }
  return [
    { id: "studio", label: "Studio & Diff Inspector" },
    { id: "sweep", label: "Stress Sweep & Pareto" },
    { id: "history", label: "Test Suites & History" },
  ];
}

function getDefaultTabForRole(role: UserRole): StudioTab {
  if (role === "student") return "student_lab";
  if (role === "teacher") return "teacher_desk";
  if (role === "architect") return "architect_sla";
  return "studio";
}

export function EvalForgeStudio() {
  const {
    session,
    hydrated,
    signIn,
    quickDemoLogin,
    switchRole,
    signOut,
    teacherChallenges,
    addTeacherChallenge,
    removeTeacherChallenge,
  } = useSession();

  const [apiBaseUrl, setApiBaseUrl] = useState<string>(DEFAULT_API_BASE_URL);
  const [hasResolvedApiUrl, setHasResolvedApiUrl] = useState<boolean>(false);
  const [activeTab, setActiveTab] = useState<StudioTab>("student_lab");

  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [healthError, setHealthError] = useState<string | null>(null);
  const [candidates, setCandidates] = useState<CandidateInfo[]>([]);
  const [presets, setPresets] = useState<PresetSpec[]>([]);
  const [runs, setRuns] = useState<RunSummary[]>([]);

  // Shared Studio & Lab Parameters
  const [activeLabId, setActiveLabId] = useState<string>(
    BUILTIN_STUDENT_LABS[0].id
  );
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
  const [swarmPulseKey, setSwarmPulseKey] = useState<number>(0);
  const [suiteProgress, setSuiteProgress] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  // User-uploaded custom CSV / JSON dataset state (shared across all workspaces)
  const [uploadedDataset, setUploadedDataset] =
    useState<ParsedDatasetResponse | null>(null);
  const [isParsingDataset, setIsParsingDataset] = useState<boolean>(false);
  const [datasetError, setDatasetError] = useState<string | null>(null);
  const cachedRunsRef = useRef<Record<string, StoredRun>>({});

  useEffect(() => {
    const runtimeDefault = resolveApiBaseUrl();
    const savedRaw = window.localStorage.getItem(API_URL_STORAGE_KEY);
    const saved = savedRaw ? normalizeApiBaseUrl(savedRaw) : "";
    const isDeployedHost = !isLocalhostUrl(window.location.origin);

    if (saved && !(isDeployedHost && isLocalhostUrl(saved))) {
      setApiBaseUrl(saved);
    } else {
      if (saved && isDeployedHost && isLocalhostUrl(saved)) {
        window.localStorage.removeItem(API_URL_STORAGE_KEY);
      }
      setApiBaseUrl(runtimeDefault);
    }
    setHasResolvedApiUrl(true);
  }, []);

  // Align active tab whenever the signed-in role changes
  useEffect(() => {
    if (!session) return;
    const allowed = getTabsForRole(session.role).map((t) => t.id);
    if (!allowed.includes(activeTab)) {
      setActiveTab(getDefaultTabForRole(session.role));
    }
  }, [session, activeTab]);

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
    if (!hasResolvedApiUrl) return;
    void bootstrapBackend(apiBaseUrl);
  }, [apiBaseUrl, bootstrapBackend, hasResolvedApiUrl]);

  const mergeSummariesWithCache = useCallback((serverList: RunSummary[]): RunSummary[] => {
    const byId = new Map<string, RunSummary>();
    for (const run of Object.values(cachedRunsRef.current)) {
      const summaryText =
        run.run_type === "evaluate"
          ? `${run.num_samples} samples | faults=[${
              run.faults.map((f) => f.fault_type).join(", ") || "clean"
            }]`
          : `sweep [${run.severities.join(", ")}] | faults=[${run.fault_types.join(", ")}]`;
      byId.set(run.run_id, {
        run_id: run.run_id,
        run_type: run.run_type,
        created_at: run.created_at,
        candidate_count:
          run.run_type === "evaluate"
            ? run.candidate_metrics.length
            : run.overall_pareto_frontier.length,
        recommended_candidate_id: run.recommended_candidate_id,
        summary: summaryText,
      });
    }
    for (const item of serverList) {
      byId.set(item.run_id, item);
    }
    return Array.from(byId.values()).sort(
      (a, b) => Date.parse(b.created_at) - Date.parse(a.created_at)
    );
  }, []);

  const cacheRuns = useCallback((items: (StoredRun | null | undefined)[]) => {
    for (const item of items) {
      if (item) {
        cachedRunsRef.current[item.run_id] = item;
      }
    }
    setRuns((prev) => mergeSummariesWithCache(prev));
  }, [mergeSummariesWithCache]);

  const refreshRunsAndHealth = useCallback(async () => {
    try {
      const [h, runList] = await Promise.all([
        fetchHealth(apiBaseUrl),
        fetchRuns(apiBaseUrl),
      ]);
      setHealth(h);
      setRuns(mergeSummariesWithCache(runList));
    } catch {
      // Handled by main health check.
    }
  }, [apiBaseUrl, mergeSummariesWithCache]);

  const handleApiBaseUrlChange = (nextUrl: string) => {
    const normalized = normalizeApiBaseUrl(nextUrl);
    if (!normalized) return;
    window.localStorage.setItem(API_URL_STORAGE_KEY, normalized);
    setApiBaseUrl(normalized);
  };

  const handleUploadDatasetFile = async (file: File) => {
    setIsParsingDataset(true);
    setDatasetError(null);
    setActionError(null);
    try {
      if (file.size > 1_800_000) {
        throw new Error("File is too large (max ~1.8 MB for serverless upload).");
      }
      const content = await file.text();
      const parsed = await parseDataset(apiBaseUrl, {
        filename: file.name,
        content,
      });
      setUploadedDataset(parsed);
      setNumSamples(parsed.sample_count);
    } catch (err) {
      setDatasetError(
        err instanceof Error ? err.message : "Could not parse uploaded file."
      );
    } finally {
      setIsParsingDataset(false);
    }
  };

  const handleClearDataset = () => {
    setUploadedDataset(null);
    setDatasetError(null);
    setActionError(null);
  };

  const handleToggleCandidate = (id: string) => {
    setSelectedCandidateIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleApplyPreset = (preset: PresetSpec) => {
    setActivePresetId(preset.preset_id);
    setNumSamples(preset.recommended_num_samples);
    setFaultState(faultConfigsToStateMap(preset.faults));
  };

  const handleSelectLab = useCallback(
    (lab: LabDefinition) => {
      setActiveLabId(lab.id);
      setActivePresetId(null);
      setNumSamples(lab.numSamples);
      setSeed(lab.seed);
      setDeadlineMs(lab.deadlineMs);
      setFaultState(faultConfigsToStateMap(lab.faults));
      setCiThresholds(lab.rubric);
      const availableIds = new Set(candidates.map((c) => c.candidate_id));
      const filtered = lab.candidateIds.filter((id) => availableIds.has(id));
      if (filtered.length > 0) {
        setSelectedCandidateIds(filtered);
      }
    },
    [candidates]
  );

  const handleSwitchRole = (role: UserRole) => {
    switchRole(role);
    setActiveTab(getDefaultTabForRole(role));
    if (role === "student") {
      handleSelectLab(BUILTIN_STUDENT_LABS[0]);
    } else if (role === "engineer" && candidates.length > 0) {
      setSelectedCandidateIds(candidates.map((c) => c.candidate_id));
    }
  };

  const executeDiffEval = useCallback(
    async (withBaseline: boolean, presetOverride?: PresetSpec, stayOnTab = false) => {
      const targetIds =
        selectedCandidateIds.length > 0
          ? selectedCandidateIds
          : candidates.map((c) => c.candidate_id);
      if (targetIds.length === 0) return;

      setIsRunning(true);
      setActionError(null);
      setSwarmPulseKey((k) => k + 1);
      try {
        const faultsToRun = presetOverride
          ? presetOverride.faults.map((f) => ({ ...f, seed }))
          : buildFaultConfigsFromState(faultState, seed);
        const samplesToRun = uploadedDataset
          ? uploadedDataset.sample_count
          : presetOverride
            ? presetOverride.recommended_num_samples
            : numSamples;

        const customSamples = uploadedDataset?.samples ?? null;
        const customName = uploadedDataset?.filename ?? null;

        const basePromise = withBaseline
          ? runEvaluate(apiBaseUrl, {
              candidate_ids: targetIds,
              faults: [],
              num_samples: samplesToRun,
              seed,
              deadline_ms: deadlineMs,
              custom_samples: customSamples,
              dataset_name: customName,
            })
          : Promise.resolve(null);

        const faultPromise = runEvaluate(apiBaseUrl, {
          candidate_ids: targetIds,
          faults: faultsToRun,
          num_samples: samplesToRun,
          seed,
          preset_id: faultsToRun.length === 0 ? activePresetId : null,
          deadline_ms: deadlineMs,
          custom_samples: customSamples,
          dataset_name: customName,
        });

        const [baselineRes, faultRes] = await Promise.all([
          basePromise,
          faultPromise,
        ]);
        cacheRuns([baselineRes, faultRes]);

        const gateTarget =
          faultRes.recommended_candidate_id ??
          faultRes.candidate_metrics[0]?.candidate_id ??
          null;
        const gateRes = gateTarget
          ? await evaluateCiGate(apiBaseUrl, faultRes.run_id, {
              ...ciThresholds,
              candidate_id: gateTarget,
              run_data: faultRes,
            })
          : null;

        setDiffBundle({
          baseline: baselineRes,
          faulted: faultRes,
          ciGate: gateRes,
        });
        setSwarmPulseKey((k) => k + 1);
        setSelectedDiffCandidateId(gateTarget);
        if (!stayOnTab && session?.role !== "student" && session?.role !== "architect") {
          setActiveTab("studio");
        }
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
      candidates,
      selectedCandidateIds,
      faultState,
      seed,
      numSamples,
      deadlineMs,
      activePresetId,
      ciThresholds,
      cacheRuns,
      refreshRunsAndHealth,
      session?.role,
      uploadedDataset,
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
        run_data: diffBundle.faulted,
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
        num_samples: uploadedDataset ? uploadedDataset.sample_count : params.numSamples,
        seed,
        deadline_ms: deadlineMs,
        accuracy_threshold: params.accuracyThreshold,
        survival_threshold: params.survivalThreshold,
        custom_samples: uploadedDataset?.samples ?? null,
        dataset_name: uploadedDataset?.filename ?? null,
      });
      cacheRuns([result]);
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
        const runRes = await runEvaluate(apiBaseUrl, {
          candidate_ids:
            selectedCandidateIds.length > 0 ? selectedCandidateIds : null,
          faults: preset.faults.map((f) => ({ ...f, seed })),
          num_samples: uploadedDataset
            ? uploadedDataset.sample_count
            : preset.recommended_num_samples,
          seed,
          preset_id: preset.preset_id,
          deadline_ms: deadlineMs,
          custom_samples: uploadedDataset?.samples ?? null,
          dataset_name: uploadedDataset?.filename ?? null,
        });
        cacheRuns([runRes]);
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
      const detail =
        cachedRunsRef.current[runId] ?? (await fetchRunById(apiBaseUrl, runId));
      cacheRuns([detail]);
      if (detail.run_type === "sweep") {
        setSweepResult(detail);
        setActiveTab("sweep");
      } else {
        const gate = detail.recommended_candidate_id
          ? await evaluateCiGate(apiBaseUrl, detail.run_id, {
              ...ciThresholds,
              candidate_id: detail.recommended_candidate_id,
              run_data: detail,
            })
          : null;
        setDiffBundle({
          baseline: null,
          faulted: detail,
          ciGate: gate,
        });
        setSelectedDiffCandidateId(detail.recommended_candidate_id);
        setActiveTab(session?.role === "student" ? "student_lab" : "studio");
      }
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : "Failed to load run details."
      );
    } finally {
      setIsRunning(false);
    }
  };

  const roleTabs = useMemo(
    () => (session ? getTabsForRole(session.role) : []),
    [session]
  );

  const assistantContext = useMemo(() => {
    const faults = buildFaultConfigsFromState(faultState, seed).map(
      (f) => f.fault_type
    );
    const allLabs = [...teacherChallenges, ...BUILTIN_STUDENT_LABS];
    const activeLab = allLabs.find((l) => l.id === activeLabId);
    const recId = diffBundle?.faulted.recommended_candidate_id ?? null;
    const recMetric = diffBundle?.faulted.candidate_metrics.find(
      (m) => m.candidate_id === recId
    );
    return {
      user_role: session?.role ?? "login_screen",
      active_tab: session ? activeTab : "landing",
      active_lab_title:
        session?.role === "student" ? activeLab?.title ?? null : null,
      dataset_name: uploadedDataset?.filename ?? null,
      dataset_sample_count: uploadedDataset?.sample_count ?? null,
      active_faults: faults,
      last_recommended_candidate: recId,
      last_accuracy: recMetric?.accuracy ?? null,
    };
  }, [
    session,
    activeTab,
    activeLabId,
    teacherChallenges,
    uploadedDataset,
    faultState,
    seed,
    diffBundle,
  ]);

  // Hydration-safe initial frame matching #F5F1EB canvas
  if (!hydrated) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F5F1EB] font-mono text-xs text-[#57534E]">
        Loading EvalForge studio...
      </div>
    );
  }

  const primaryActionLabel =
    session?.role === "student" ? "Run Lab Eval" : "Run Diff Eval";

  return (
    <MotionConfig reducedMotion="user">
      {!session ? (
        <LoginGate
          health={health}
          apiBaseUrl={apiBaseUrl}
          onSignIn={(role, name, id) => {
            signIn(role, name, id);
            setActiveTab(getDefaultTabForRole(role));
            if (role === "student") {
              handleSelectLab(BUILTIN_STUDENT_LABS[0]);
            }
          }}
          onQuickDemoLogin={(role) => {
            quickDemoLogin(role);
            setActiveTab(getDefaultTabForRole(role));
            if (role === "student") {
              handleSelectLab(BUILTIN_STUDENT_LABS[0]);
            }
          }}
        />
      ) : (
        <div className="flex min-h-screen flex-col bg-[#F5F1EB] text-[#1C1917]">
      <TopBar
        session={session}
        onSwitchRole={handleSwitchRole}
        onSignOut={signOut}
        tabs={roleTabs}
        activeTab={activeTab}
        onTabChange={setActiveTab}
        health={health}
        healthError={healthError}
        apiBaseUrl={apiBaseUrl}
        onApiBaseUrlChange={handleApiBaseUrlChange}
        onRefreshHealth={() => void bootstrapBackend(apiBaseUrl)}
        onRunPrimaryAction={() => void executeDiffEval(true, undefined, true)}
        primaryActionLabel={primaryActionLabel}
        isRunning={isRunning}
      />

      {/* Offline / Error Banners */}
      {!health && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E8C9A6] bg-[#FBF1E6] px-4 py-2 text-xs text-[#1C1917] lg:px-6">
          <div className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 text-[#B45309]" />
            <span>
              FastAPI backend is unreachable at{" "}
              <code className="font-mono font-semibold">{apiBaseUrl}</code>.{" "}
              {isLocalhostUrl(apiBaseUrl) ? (
                <>
                  Start it with{" "}
                  <code className="border border-[#E8C9A6] bg-[#FAF8F5] px-1.5 py-0.5 font-mono text-[11px]">
                    cd backend; .\.venv\Scripts\uvicorn.exe app.main:app --reload --port 8000
                  </code>
                </>
              ) : (
                <>Verify backend health at /api/v1/health or check CORS settings.</>
              )}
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

      {/* Shared Custom CSV/JSON File Upload Strip (available across all roles & tabs) */}
      <CustomDatasetBar
        uploadedDataset={uploadedDataset}
        isParsing={isParsingDataset}
        parseError={datasetError}
        backendOnline={Boolean(health)}
        onUploadFile={handleUploadDatasetFile}
        onClearDataset={handleClearDataset}
        onDismissError={() => setDatasetError(null)}
      />

      {/* Role-Adaptive Active View */}
      <div className="flex flex-1 flex-col lg:flex-row">
        {activeTab === "student_lab" && (
          <StudentWorkspace
            session={session}
            teacherChallenges={teacherChallenges}
            activeLabId={activeLabId}
            onSelectLab={handleSelectLab}
            candidates={candidates}
            selectedCandidateIds={selectedCandidateIds}
            onToggleCandidate={handleToggleCandidate}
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
            diffBundle={diffBundle}
            selectedDiffCandidateId={selectedDiffCandidateId}
            onSelectDiffCandidateId={setSelectedDiffCandidateId}
            onRunDiffEval={() => executeDiffEval(true, undefined, true)}
            onRerunCiGate={handleRerunCiGate}
            isRunning={isRunning}
            isRunningGate={isRunningGate}
            backendOnline={Boolean(health)}
            swarmPulseKey={swarmPulseKey}
            uploadedDataset={uploadedDataset}
          />
        )}

        {activeTab === "teacher_desk" && (
          <TeacherWorkspace
            session={session}
            apiBaseUrl={apiBaseUrl}
            candidates={candidates}
            runs={runs}
            teacherChallenges={teacherChallenges}
            onAddChallenge={addTeacherChallenge}
            onRemoveChallenge={removeTeacherChallenge}
            onRefreshRuns={refreshRunsAndHealth}
            onInspectRun={handleInspectRun}
            backendOnline={Boolean(health)}
            uploadedDataset={uploadedDataset}
          />
        )}

        {activeTab === "architect_sla" && (
          <ArchitectWorkspace
            session={session}
            candidates={candidates}
            presets={presets}
            diffBundle={diffBundle}
            sweepResult={sweepResult}
            onRunPresetDiff={(preset) => executeDiffEval(true, preset, true)}
            onOpenSweepTab={() => setActiveTab("sweep")}
            isRunning={isRunning}
            backendOnline={Boolean(health)}
          />
        )}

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
              uploadedDataset={uploadedDataset}
            />
            <div className="relative flex flex-1 flex-col overflow-y-auto">
              <FluidSignalRibbon
                variant="studio"
                className="absolute inset-x-0 top-0 z-0 h-56 opacity-70"
              />
              <div className="relative z-10 p-4 pb-0 lg:px-6 lg:pt-5">
                <SignalSwarmPanel
                  activeFaults={buildFaultConfigsFromState(faultState, seed)}
                  pulseKey={swarmPulseKey}
                  isEvaluating={isRunning}
                  diffBundle={diffBundle}
                />
              </div>
              <div className="relative z-10 flex-1">
                <DiffInspector
                  bundle={diffBundle}
                  selectedCandidateId={selectedDiffCandidateId}
                  onSelectCandidateId={setSelectedDiffCandidateId}
                  ciThresholds={ciThresholds}
                  onRerunCiGate={(cid) => void handleRerunCiGate(cid)}
                  isRunningGate={isRunningGate}
                />
              </div>
            </div>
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
            fetchRunDetail={async (runId) => {
              const cached = cachedRunsRef.current[runId];
              if (cached) return cached;
              const fetched = await fetchRunById(apiBaseUrl, runId);
              cacheRuns([fetched]);
              return fetched;
            }}
            isRunning={isRunning}
            suiteProgress={suiteProgress}
            backendOnline={Boolean(health)}
          />
        )}
      </div>
    </div>
      )}

      {/* Floating Beginner Guide Chatbot (accessible across landing & all workspaces) */}
      <EvalForgeAssistant
        apiBaseUrl={apiBaseUrl}
        backendOnline={Boolean(health)}
        context={assistantContext}
      />
    </MotionConfig>
  );
}

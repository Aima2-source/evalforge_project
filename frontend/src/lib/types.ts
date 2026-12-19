export type FaultType =
  | "gaussian_noise"
  | "packet_dropout"
  | "latency_spike"
  | "schema_corruption";

export type CandidateKind = "dsp" | "llm" | "hybrid";
export type ExecutionMode = "live" | "simulated_fallback" | "deterministic";
export type SignalLabel = "nominal" | "anomaly";
export type PredictedLabel = "nominal" | "anomaly" | "error";

export interface StageMetric {
  stage_name: string;
  latency_ms: number;
  success: boolean;
  detail: string | null;
  metadata: Record<string, unknown>;
}

export interface FaultConfig {
  fault_type: FaultType;
  severity: number;
  seed: number;
  params: Record<string, number | string | boolean>;
}

export interface CandidatePrediction {
  sample_id: string;
  candidate_id: string;
  predicted_label: PredictedLabel;
  predicted_value: number | null;
  confidence: number;
  survived_fault: boolean;
  total_latency_ms: number;
  stage_metrics: StageMetric[];
  mode: ExecutionMode;
  error: string | null;
  metadata: Record<string, unknown>;
}

export interface CandidateInfo {
  candidate_id: string;
  name: string;
  kind: CandidateKind;
  description: string;
  model_id: string | null;
  tags: string[];
  estimated_cost_per_1k_calls: number;
}

export interface CandidateMetrics {
  candidate_id: string;
  candidate_name: string;
  kind: CandidateKind;
  total_samples: number;
  accuracy: number;
  fault_survival_rate: number;
  p50_latency_ms: number;
  p95_latency_ms: number;
  mean_latency_ms: number;
  mae: number | null;
  estimated_cost_per_1k_calls: number;
  is_pareto_optimal: boolean;
  dominant_mode: ExecutionMode;
  stage_breakdown_ms: Record<string, number>;
  sample_results: CandidatePrediction[];
}

export interface ParetoPoint {
  candidate_id: string;
  candidate_name: string;
  kind: CandidateKind;
  accuracy: number;
  fault_survival_rate: number;
  p95_latency_ms: number;
  p50_latency_ms: number;
  estimated_cost_per_1k_calls: number;
  is_pareto_optimal: boolean;
  dominated_by: string[];
}

export interface CustomSampleInput {
  sample_id?: string | null;
  signal: (number | null)[];
  ground_truth_label?: SignalLabel | null;
  ground_truth_value?: number | null;
  context_text?: string | null;
  payload_json?: Record<string, unknown>;
  metadata?: Record<string, unknown>;
}

export interface DatasetParseRequest {
  filename: string;
  content: string;
}

export interface ParsedDatasetResponse {
  filename: string;
  detected_format: "csv" | "json" | "jsonl";
  detected_schema: string;
  sample_count: number;
  nominal_count: number;
  anomaly_count: number;
  normalized: boolean;
  notes: string[];
  samples: CustomSampleInput[];
}

export interface EvalRequest {
  candidate_ids?: string[] | null;
  faults: FaultConfig[];
  num_samples: number;
  seed: number;
  preset_id?: string | null;
  deadline_ms: number;
  custom_samples?: CustomSampleInput[] | null;
  dataset_name?: string | null;
}

export interface EvalRunResult {
  run_id: string;
  run_type: "evaluate";
  created_at: string;
  seed: number;
  faults: FaultConfig[];
  num_samples: number;
  candidate_metrics: CandidateMetrics[];
  pareto_frontier: ParetoPoint[];
  recommended_candidate_id: string | null;
  metadata: Record<string, unknown>;
}

export interface SweepRequest {
  candidate_ids?: string[] | null;
  fault_types: FaultType[];
  severities: number[];
  num_samples: number;
  seed: number;
  deadline_ms: number;
  accuracy_threshold: number;
  survival_threshold: number;
  custom_samples?: CustomSampleInput[] | null;
  dataset_name?: string | null;
}

export interface SweepPoint {
  severity: number;
  candidate_metrics: CandidateMetrics[];
  pareto_frontier: ParetoPoint[];
}

export interface BreakingPoint {
  candidate_id: string;
  breaking_severity: number | null;
  max_survivable_severity: number;
  reason: string | null;
}

export interface SweepRunResult {
  run_id: string;
  run_type: "sweep";
  created_at: string;
  seed: number;
  fault_types: FaultType[];
  severities: number[];
  points: SweepPoint[];
  breaking_points: BreakingPoint[];
  overall_pareto_frontier: ParetoPoint[];
  recommended_candidate_id: string | null;
  metadata: Record<string, unknown>;
}

export interface PresetSpec {
  preset_id: string;
  name: string;
  description: string;
  faults: FaultConfig[];
  recommended_num_samples: number;
}

export interface CIGateRequest {
  candidate_id?: string | null;
  min_accuracy: number;
  min_fault_survival_rate: number;
  max_p95_latency_ms: number;
  run_data?: EvalRunResult | SweepRunResult | null;
}

export interface CIGateCheck {
  metric_name: string;
  actual_value: number;
  threshold: string;
  passed: boolean;
}

export interface CIGateResponse {
  run_id: string;
  candidate_id: string;
  passed: boolean;
  checks: CIGateCheck[];
  summary: string;
}

export interface RunSummary {
  run_id: string;
  run_type: "evaluate" | "sweep";
  created_at: string;
  candidate_count: number;
  recommended_candidate_id: string | null;
  summary: string;
}

export interface HealthResponse {
  status: "ok";
  app_name: string;
  version: string;
  openrouter_configured: boolean;
  registered_candidates: number;
  stored_runs: number;
}

export interface ChatMessageInput {
  role: "user" | "assistant";
  content: string;
}

export interface AssistantContext {
  user_role?: string | null;
  active_tab?: string | null;
  active_lab_title?: string | null;
  dataset_name?: string | null;
  dataset_sample_count?: number | null;
  active_faults?: string[];
  last_recommended_candidate?: string | null;
  last_accuracy?: number | null;
  language?: "en" | "ur" | "auto";
}

export interface AssistantChatRequest {
  message: string;
  history?: ChatMessageInput[];
  context?: AssistantContext;
}

export interface AssistantChatResponse {
  reply: string;
  mode: ExecutionMode;
  model: string;
  suggested_prompts: string[];
}

export type StoredRun = EvalRunResult | SweepRunResult;

export interface FaultControlState {
  enabled: boolean;
  severity: number;
  max_sigma?: number;
  max_drop_rate?: number;
  max_spike_ms?: number;
}

export type FaultStateMap = Record<FaultType, FaultControlState>;

export interface DiffEvaluationBundle {
  baseline: EvalRunResult | null;
  faulted: EvalRunResult;
  ciGate: CIGateResponse | null;
}

"""Pydantic v2 domain schemas for EvalForge."""

from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator

FaultType = Literal[
    "gaussian_noise",
    "packet_dropout",
    "latency_spike",
    "schema_corruption",
]
CandidateKind = Literal["dsp", "llm", "hybrid"]
ExecutionMode = Literal["live", "simulated_fallback", "deterministic"]
SignalLabel = Literal["nominal", "anomaly"]
PredictedLabel = Literal["nominal", "anomaly", "error"]


class StageMetric(BaseModel):
    """Per-stage execution telemetry recorded during candidate evaluation."""

    model_config = ConfigDict(extra="forbid")

    stage_name: str
    latency_ms: float = Field(ge=0.0)
    success: bool = True
    detail: str | None = None
    metadata: dict[str, Any] = Field(default_factory=dict)


class FaultConfig(BaseModel):
    """Configuration for a deterministic fault injection pass."""

    model_config = ConfigDict(extra="forbid")

    fault_type: FaultType
    severity: float = Field(default=0.0, ge=0.0, le=1.0)
    seed: int = 42
    params: dict[str, Any] = Field(default_factory=dict)


class EvalSample(BaseModel):
    """Single telemetry evaluation sample flowing through fault injectors and candidates."""

    model_config = ConfigDict(extra="forbid")

    sample_id: str
    signal: list[float | None]
    ground_truth_label: SignalLabel
    ground_truth_value: float
    context_text: str
    payload_json: dict[str, Any] = Field(default_factory=dict)
    injected_faults: list[FaultType] = Field(default_factory=list)
    injected_latency_ms: float = Field(default=0.0, ge=0.0)
    corrupted_schema: bool = False
    metadata: dict[str, Any] = Field(default_factory=dict)


class CandidatePrediction(BaseModel):
    """Candidate prediction and stage-level timing breakdown for one sample."""

    model_config = ConfigDict(extra="forbid")

    sample_id: str
    candidate_id: str
    predicted_label: PredictedLabel
    predicted_value: float | None = None
    confidence: float = Field(default=0.0, ge=0.0, le=1.0)
    survived_fault: bool = True
    total_latency_ms: float = Field(default=0.0, ge=0.0)
    stage_metrics: list[StageMetric] = Field(default_factory=list)
    mode: ExecutionMode = "deterministic"
    error: str | None = None
    metadata: dict[str, Any] = Field(default_factory=dict)


class CandidateInfo(BaseModel):
    """Descriptive metadata for a registered evaluation candidate."""

    model_config = ConfigDict(extra="forbid")

    candidate_id: str
    name: str
    kind: CandidateKind
    description: str
    model_id: str | None = None
    tags: list[str] = Field(default_factory=list)
    estimated_cost_per_1k_calls: float = Field(default=0.0, ge=0.0)


class CandidateMetrics(BaseModel):
    """Aggregate benchmark metrics for a candidate across an evaluation run."""

    model_config = ConfigDict(extra="forbid")

    candidate_id: str
    candidate_name: str
    kind: CandidateKind
    total_samples: int = Field(ge=0)
    accuracy: float = Field(ge=0.0, le=1.0)
    fault_survival_rate: float = Field(ge=0.0, le=1.0)
    p50_latency_ms: float = Field(ge=0.0)
    p95_latency_ms: float = Field(ge=0.0)
    mean_latency_ms: float = Field(ge=0.0)
    mae: float | None = Field(default=None, ge=0.0)
    estimated_cost_per_1k_calls: float = Field(default=0.0, ge=0.0)
    is_pareto_optimal: bool = False
    dominant_mode: ExecutionMode = "deterministic"
    stage_breakdown_ms: dict[str, float] = Field(default_factory=dict)
    sample_results: list[CandidatePrediction] = Field(default_factory=list)


class ParetoPoint(BaseModel):
    """Multi-objective Pareto dominance classification for one candidate."""

    model_config = ConfigDict(extra="forbid")

    candidate_id: str
    candidate_name: str
    kind: CandidateKind
    accuracy: float = Field(ge=0.0, le=1.0)
    fault_survival_rate: float = Field(ge=0.0, le=1.0)
    p95_latency_ms: float = Field(ge=0.0)
    p50_latency_ms: float = Field(ge=0.0)
    estimated_cost_per_1k_calls: float = Field(default=0.0, ge=0.0)
    is_pareto_optimal: bool
    dominated_by: list[str] = Field(default_factory=list)


class CustomSampleInput(BaseModel):
    """User-supplied custom sample payload parsed from CSV or JSON."""

    model_config = ConfigDict(extra="forbid")

    sample_id: str | None = None
    signal: list[float | None] = Field(min_length=1, max_length=256)
    ground_truth_label: SignalLabel | None = None
    ground_truth_value: float | None = None
    context_text: str | None = None
    payload_json: dict[str, Any] = Field(default_factory=dict)
    metadata: dict[str, Any] = Field(default_factory=dict)


class DatasetParseRequest(BaseModel):
    """Payload containing a raw CSV or JSON/JSONL file uploaded from the UI."""

    model_config = ConfigDict(extra="forbid")

    filename: str = Field(min_length=1, max_length=255)
    content: str = Field(min_length=1, max_length=2_000_000)


class ParsedDatasetResponse(BaseModel):
    """Summary and normalized sample payloads extracted from an uploaded file."""

    model_config = ConfigDict(extra="forbid")

    filename: str
    detected_format: Literal["csv", "json", "jsonl"]
    detected_schema: str
    sample_count: int = Field(ge=0)
    nominal_count: int = Field(ge=0)
    anomaly_count: int = Field(ge=0)
    normalized: bool = False
    notes: list[str] = Field(default_factory=list)
    samples: list[CustomSampleInput] = Field(default_factory=list)


class EvalRequest(BaseModel):
    """Request payload for executing a single evaluation run."""

    model_config = ConfigDict(extra="forbid")

    candidate_ids: list[str] | None = None
    faults: list[FaultConfig] = Field(default_factory=list)
    num_samples: int = Field(default=12, ge=1, le=200)
    seed: int = 42
    preset_id: str | None = None
    deadline_ms: float = Field(default=1500.0, gt=0.0)
    custom_samples: list[CustomSampleInput] | None = Field(default=None, max_length=200)
    dataset_name: str | None = None


class EvalRunResult(BaseModel):
    """Stored result of a benchmark evaluation run."""

    model_config = ConfigDict(extra="forbid")

    run_id: str
    run_type: Literal["evaluate"] = "evaluate"
    created_at: datetime
    seed: int
    faults: list[FaultConfig] = Field(default_factory=list)
    num_samples: int
    candidate_metrics: list[CandidateMetrics] = Field(default_factory=list)
    pareto_frontier: list[ParetoPoint] = Field(default_factory=list)
    recommended_candidate_id: str | None = None
    metadata: dict[str, Any] = Field(default_factory=dict)


class SweepRequest(BaseModel):
    """Request payload for running a stress-sweep across fault severities."""

    model_config = ConfigDict(extra="forbid")

    candidate_ids: list[str] | None = None
    fault_types: list[FaultType] = Field(default_factory=lambda: ["gaussian_noise"])
    severities: list[float] = Field(default_factory=lambda: [0.0, 0.15, 0.35, 0.60, 0.80])
    num_samples: int = Field(default=10, ge=1, le=100)
    seed: int = 42
    deadline_ms: float = Field(default=1500.0, gt=0.0)
    accuracy_threshold: float = Field(default=0.70, ge=0.0, le=1.0)
    survival_threshold: float = Field(default=0.75, ge=0.0, le=1.0)
    custom_samples: list[CustomSampleInput] | None = Field(default=None, max_length=200)
    dataset_name: str | None = None

    @field_validator("fault_types")
    @classmethod
    def validate_fault_types(cls, value: list[FaultType]) -> list[FaultType]:
        if not value:
            raise ValueError("fault_types must contain at least one fault type.")
        return value

    @field_validator("severities")
    @classmethod
    def validate_severities(cls, value: list[float]) -> list[float]:
        if not value:
            raise ValueError("severities must contain at least one severity level.")
        for item in value:
            if not 0.0 <= item <= 1.0:
                raise ValueError(f"Severity {item} must be within [0.0, 1.0].")
        return value


class SweepPoint(BaseModel):
    """Evaluation summary at a single severity level inside a stress sweep."""

    model_config = ConfigDict(extra="forbid")

    severity: float = Field(ge=0.0, le=1.0)
    candidate_metrics: list[CandidateMetrics] = Field(default_factory=list)
    pareto_frontier: list[ParetoPoint] = Field(default_factory=list)


class BreakingPoint(BaseModel):
    """First severity where a candidate drops below accuracy or survival thresholds."""

    model_config = ConfigDict(extra="forbid")

    candidate_id: str
    breaking_severity: float | None = None
    max_survivable_severity: float = Field(ge=0.0, le=1.0)
    reason: str | None = None


class SweepRunResult(BaseModel):
    """Complete result of a multi-severity stress sweep."""

    model_config = ConfigDict(extra="forbid")

    run_id: str
    run_type: Literal["sweep"] = "sweep"
    created_at: datetime
    seed: int
    fault_types: list[FaultType]
    severities: list[float]
    points: list[SweepPoint] = Field(default_factory=list)
    breaking_points: list[BreakingPoint] = Field(default_factory=list)
    overall_pareto_frontier: list[ParetoPoint] = Field(default_factory=list)
    recommended_candidate_id: str | None = None
    metadata: dict[str, Any] = Field(default_factory=dict)


class PresetSpec(BaseModel):
    """Pre-configured fault-injection scenario preset."""

    model_config = ConfigDict(extra="forbid")

    preset_id: str
    name: str
    description: str
    faults: list[FaultConfig]
    recommended_num_samples: int = 12


class CIGateRequest(BaseModel):
    """Threshold configuration for evaluating a CI/CD quality gate on a stored or inline run."""

    model_config = ConfigDict(extra="forbid")

    candidate_id: str | None = None
    min_accuracy: float = Field(default=0.75, ge=0.0, le=1.0)
    min_fault_survival_rate: float = Field(default=0.80, ge=0.0, le=1.0)
    max_p95_latency_ms: float = Field(default=2000.0, gt=0.0)
    run_data: EvalRunResult | SweepRunResult | None = None


class CIGateCheck(BaseModel):
    """Individual threshold check result inside a CI gate evaluation."""

    model_config = ConfigDict(extra="forbid")

    metric_name: str
    actual_value: float
    threshold: str
    passed: bool


class CIGateResponse(BaseModel):
    """CI/CD release gate pass/fail outcome for a candidate on a stored run."""

    model_config = ConfigDict(extra="forbid")

    run_id: str
    candidate_id: str
    passed: bool
    checks: list[CIGateCheck]
    summary: str


class RunSummary(BaseModel):
    """Compact summary entry returned by GET /runs."""

    model_config = ConfigDict(extra="forbid")

    run_id: str
    run_type: Literal["evaluate", "sweep"]
    created_at: datetime
    candidate_count: int
    recommended_candidate_id: str | None = None
    summary: str


class HealthResponse(BaseModel):
    """Health check payload returned by /health."""

    model_config = ConfigDict(extra="forbid")

    status: Literal["ok"] = "ok"
    app_name: str
    version: str
    openrouter_configured: bool
    registered_candidates: int
    stored_runs: int


class ChatMessageInput(BaseModel):
    """Single message turn inside an assistant conversation."""

    model_config = ConfigDict(extra="forbid")

    role: Literal["user", "assistant"]
    content: str = Field(min_length=1, max_length=4000)


class AssistantContext(BaseModel):
    """Live frontend UI context sent to personalize EvalForge assistant help."""

    model_config = ConfigDict(extra="forbid")

    user_role: str | None = None
    active_tab: str | None = None
    active_lab_title: str | None = None
    dataset_name: str | None = None
    dataset_sample_count: int | None = None
    active_faults: list[str] = Field(default_factory=list)
    last_recommended_candidate: str | None = None
    last_accuracy: float | None = None
    language: Literal["en", "ur", "auto"] = "auto"


class AssistantChatRequest(BaseModel):
    """Request payload for the beginner-friendly EvalForge assistant chatbot."""

    model_config = ConfigDict(extra="forbid")

    message: str = Field(min_length=1, max_length=2000)
    history: list[ChatMessageInput] = Field(default_factory=list, max_length=12)
    context: AssistantContext = Field(default_factory=AssistantContext)


class AssistantChatResponse(BaseModel):
    """Response returned by the EvalForge guide chatbot."""

    model_config = ConfigDict(extra="forbid")

    reply: str
    mode: ExecutionMode
    model: str
    suggested_prompts: list[str] = Field(default_factory=list)

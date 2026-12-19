"""Evaluation, stress-sweep, run history, and CI gate endpoints."""

import numpy as np
from fastapi import APIRouter, Body, HTTPException, Query, Request

from app.domain.schemas import (
    AssistantChatRequest,
    AssistantChatResponse,
    CandidateInfo,
    CandidateMetrics,
    CIGateCheck,
    CIGateRequest,
    CIGateResponse,
    DatasetParseRequest,
    EvalRequest,
    EvalRunResult,
    ParsedDatasetResponse,
    PresetSpec,
    RunSummary,
    SweepRequest,
    SweepRunResult,
)
from app.engine.assistant import answer_guide_chat
from app.engine.custom_data import parse_uploaded_dataset
from app.engine.registry import DEFAULT_PRESETS
from app.storage.run_store import StoredRun

router = APIRouter()


def _resolve_candidate_metrics_for_gate(
    run: StoredRun,
    candidate_id: str | None,
) -> tuple[str, CandidateMetrics]:
    """Extract target candidate metrics from either an EvalRunResult or SweepRunResult."""
    target_id = candidate_id or run.recommended_candidate_id
    if isinstance(run, EvalRunResult):
        if not run.candidate_metrics:
            raise HTTPException(status_code=400, detail="Run contains no candidate metrics.")
        if target_id is None:
            target = run.candidate_metrics[0]
            return target.candidate_id, target
        for metric in run.candidate_metrics:
            if metric.candidate_id == target_id:
                return target_id, metric
        raise HTTPException(
            status_code=404,
            detail=f"Candidate '{target_id}' not found in run '{run.run_id}'.",
        )

    # SweepRunResult: aggregate across sweep points for the target candidate.
    if not run.points:
        raise HTTPException(status_code=400, detail="Sweep run contains no severity points.")
    if target_id is None:
        target_id = run.points[0].candidate_metrics[0].candidate_id

    matched = [
        metric
        for point in run.points
        for metric in point.candidate_metrics
        if metric.candidate_id == target_id
    ]
    if not matched:
        raise HTTPException(
            status_code=404,
            detail=f"Candidate '{target_id}' not found in sweep run '{run.run_id}'.",
        )

    agg = CandidateMetrics(
        candidate_id=target_id,
        candidate_name=matched[0].candidate_name,
        kind=matched[0].kind,
        total_samples=sum(m.total_samples for m in matched),
        accuracy=round(float(np.mean([m.accuracy for m in matched])), 4),
        fault_survival_rate=round(float(np.mean([m.fault_survival_rate for m in matched])), 4),
        p50_latency_ms=round(float(np.mean([m.p50_latency_ms for m in matched])), 4),
        p95_latency_ms=round(float(np.max([m.p95_latency_ms for m in matched])), 4),
        mean_latency_ms=round(float(np.mean([m.mean_latency_ms for m in matched])), 4),
        estimated_cost_per_1k_calls=matched[0].estimated_cost_per_1k_calls,
    )
    return target_id, agg


def _evaluate_ci_gate(
    run: StoredRun,
    gate_req: CIGateRequest,
) -> CIGateResponse:
    target_id, metrics = _resolve_candidate_metrics_for_gate(run, gate_req.candidate_id)

    checks = [
        CIGateCheck(
            metric_name="accuracy",
            actual_value=metrics.accuracy,
            threshold=f">= {gate_req.min_accuracy:.2f}",
            passed=metrics.accuracy >= gate_req.min_accuracy,
        ),
        CIGateCheck(
            metric_name="fault_survival_rate",
            actual_value=metrics.fault_survival_rate,
            threshold=f">= {gate_req.min_fault_survival_rate:.2f}",
            passed=metrics.fault_survival_rate >= gate_req.min_fault_survival_rate,
        ),
        CIGateCheck(
            metric_name="p95_latency_ms",
            actual_value=metrics.p95_latency_ms,
            threshold=f"<= {gate_req.max_p95_latency_ms:.1f}",
            passed=metrics.p95_latency_ms <= gate_req.max_p95_latency_ms,
        ),
    ]
    passed = all(c.passed for c in checks)
    failed_names = [c.metric_name for c in checks if not c.passed]
    summary = (
        f"CI gate PASSED for '{target_id}' on run '{run.run_id}'."
        if passed
        else f"CI gate FAILED for '{target_id}' on run '{run.run_id}': failed {', '.join(failed_names)}."
    )
    return CIGateResponse(
        run_id=run.run_id,
        candidate_id=target_id,
        passed=passed,
        checks=checks,
        summary=summary,
    )


@router.get("/candidates", response_model=list[CandidateInfo], summary="List registered candidates")
async def list_candidates(request: Request) -> list[CandidateInfo]:
    """Return all registered evaluation candidates."""
    return request.app.state.registry.list_infos()


@router.get("/presets", response_model=list[PresetSpec], summary="List fault-injection presets")
async def list_presets() -> list[PresetSpec]:
    """Return built-in fault-injection benchmark presets."""
    return DEFAULT_PRESETS


@router.post(
    "/datasets/parse",
    response_model=ParsedDatasetResponse,
    summary="Auto-detect and parse an uploaded CSV or JSON dataset",
)
async def parse_dataset(payload: DatasetParseRequest) -> ParsedDatasetResponse:
    """Parse user-uploaded CSV/JSON/JSONL telemetry into normalized evaluation samples."""
    try:
        return parse_uploaded_dataset(filename=payload.filename, content=payload.content)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.post(
    "/assistant/chat",
    response_model=AssistantChatResponse,
    summary="Beginner-friendly interactive assistant for operating EvalForge",
)
async def assistant_chat(
    payload: AssistantChatRequest,
    request: Request,
) -> AssistantChatResponse:
    """Answer user questions in Roman Urdu or English using OpenRouter with local guide fallback."""
    client = getattr(request.app.state, "openrouter_client", None)
    return await answer_guide_chat(payload, openrouter_client=client)


@router.post("/evaluate", response_model=EvalRunResult, summary="Run candidate evaluation")
async def evaluate_candidates(payload: EvalRequest, request: Request) -> EvalRunResult:
    """Execute a fault-injected evaluation run across selected candidates."""
    runner = request.app.state.runner
    try:
        return await runner.run_evaluation(payload)
    except KeyError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.post("/sweep", response_model=SweepRunResult, summary="Run severity stress sweep")
async def sweep_candidates(payload: SweepRequest, request: Request) -> SweepRunResult:
    """Execute a multi-severity stress sweep and detect breaking points."""
    runner = request.app.state.runner
    try:
        return await runner.run_sweep(payload)
    except KeyError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.get("/runs", response_model=list[RunSummary], summary="List stored runs")
async def list_runs(
    request: Request,
    limit: int = Query(default=50, ge=1, le=200),
) -> list[RunSummary]:
    """Return summaries of recent evaluation and sweep runs."""
    return request.app.state.run_store.list_summaries(limit=limit)


@router.get("/runs/{run_id}", summary="Get full stored run result")
async def get_run(run_id: str, request: Request) -> EvalRunResult | SweepRunResult:
    """Fetch full details for a previously executed run."""
    run = request.app.state.run_store.get(run_id)
    if run is None:
        raise HTTPException(status_code=404, detail=f"Run '{run_id}' not found.")
    return run


@router.post(
    "/runs/{run_id}/ci-gate",
    response_model=CIGateResponse,
    summary="Evaluate CI/CD gate thresholds for a run",
)
async def post_ci_gate(
    run_id: str,
    request: Request,
    payload: CIGateRequest | None = Body(default=None),
) -> CIGateResponse:
    """Evaluate release quality thresholds against a stored or inline evaluation/sweep run."""
    gate_req = payload or CIGateRequest()
    run = request.app.state.run_store.get(run_id)
    if run is None and gate_req.run_data is not None:
        run = gate_req.run_data
        request.app.state.run_store.save(run)
    if run is None:
        raise HTTPException(status_code=404, detail=f"Run '{run_id}' not found.")
    return _evaluate_ci_gate(run, gate_req)


@router.get(
    "/runs/{run_id}/ci-gate",
    response_model=CIGateResponse,
    summary="Evaluate CI/CD gate thresholds for a run (GET)",
)
async def get_ci_gate(
    run_id: str,
    request: Request,
    candidate_id: str | None = Query(default=None),
    min_accuracy: float = Query(default=0.75, ge=0.0, le=1.0),
    min_fault_survival_rate: float = Query(default=0.80, ge=0.0, le=1.0),
    max_p95_latency_ms: float = Query(default=2000.0, gt=0.0),
) -> CIGateResponse:
    """Evaluate release quality thresholds via query parameters."""
    run = request.app.state.run_store.get(run_id)
    if run is None:
        raise HTTPException(status_code=404, detail=f"Run '{run_id}' not found.")
    gate_req = CIGateRequest(
        candidate_id=candidate_id,
        min_accuracy=min_accuracy,
        min_fault_survival_rate=min_fault_survival_rate,
        max_p95_latency_ms=max_p95_latency_ms,
    )
    return _evaluate_ci_gate(run, gate_req)

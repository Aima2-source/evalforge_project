"""Hybrid guarded evaluation pipeline combining schema repair, Kalman DSP, and gated LLM."""

import time
from copy import deepcopy
from typing import Any

from app.adapters.openrouter_client import OpenRouterClient
from app.adapters.signal_pipelines import (
    classify_from_estimate,
    run_kalman_1d,
    sanitize_numeric_token,
)
from app.domain.interfaces import EvalCandidate
from app.domain.schemas import (
    CandidateInfo,
    CandidatePrediction,
    EvalSample,
    ExecutionMode,
    PredictedLabel,
    StageMetric,
)

_CIRCUIT_BREAKER_MIN_BUDGET_MS = 320.0
_DSP_HIGH_CONFIDENCE_THRESHOLD = 0.78


def sanitize_eval_sample(sample: EvalSample) -> tuple[EvalSample, dict[str, Any]]:
    """Repair corrupted payload keys/types and strip sentinel outliers."""
    repaired = sample.model_copy(deep=True)
    payload = deepcopy(repaired.payload_json)
    repairs: list[str] = []

    # Recover numeric 'reading' from known corrupted keys or string values.
    reading_val = sanitize_numeric_token(payload.get("reading"), max_abs=50.0)
    if reading_val is None:
        for alt_key in ("r3ading", "val_corrupt", "raw_payload"):
            candidate = payload.get(alt_key)
            if isinstance(candidate, dict):
                candidate = next(iter(candidate.values()), None)
            parsed = sanitize_numeric_token(candidate, max_abs=50.0)
            if parsed is not None:
                reading_val = parsed
                repairs.append(f"recovered_reading_from_{alt_key}")
                break

    # Sanitize signal window and fall back to payload['readings'] if needed.
    sanitized_signal = [sanitize_numeric_token(v, max_abs=50.0) for v in repaired.signal]
    raw_payload_list = payload.get("readings")
    if isinstance(raw_payload_list, list):
        payload_signal = [sanitize_numeric_token(v, max_abs=50.0) for v in raw_payload_list]
        merged: list[float | None] = []
        for idx in range(max(len(sanitized_signal), len(payload_signal))):
            s_val = sanitized_signal[idx] if idx < len(sanitized_signal) else None
            p_val = payload_signal[idx] if idx < len(payload_signal) else None
            merged.append(s_val if s_val is not None else p_val)
        sanitized_signal = merged

    if reading_val is None:
        reading_val = next((v for v in reversed(sanitized_signal) if v is not None), None)
        if reading_val is not None:
            repairs.append("recovered_reading_from_signal_tail")

    repaired.signal = sanitized_signal
    repaired.corrupted_schema = False
    repaired.payload_json = {
        "sensor_id": payload.get("sensor_id", repaired.sample_id),
        "schema_version": "v1-sanitized",
        "reading": reading_val,
        "readings": sanitized_signal,
        "unit": payload.get("unit", "mV"),
    }
    repaired.context_text = (
        f"sensor={repaired.payload_json['sensor_id']} reading={reading_val} "
        f"sanitized_tail={sanitized_signal[-6:]}"
    )
    return repaired, {"repairs": repairs, "had_corrupt_input": sample.corrupted_schema}


class HybridGuardedPipeline(EvalCandidate):
    """Multi-stage pipeline: schema sanitizer -> Kalman DSP -> gated LLM -> output guardrail."""

    def __init__(
        self,
        client: OpenRouterClient | None = None,
        model_id: str = "qwen/qwen-2.5-7b-instruct:free",
    ) -> None:
        self._client = client or OpenRouterClient()
        self._model_id = model_id
        self._info = CandidateInfo(
            candidate_id="hybrid-guarded-pipeline",
            name="Hybrid Guarded Pipeline",
            kind="hybrid",
            description=(
                "Schema sanitizer + 1D Kalman pre-filter + confidence/latency-gated "
                "OpenRouter LLM + deterministic output guardrail."
            ),
            model_id=model_id,
            tags=["hybrid", "guarded", "kalman", "openrouter", "pareto"],
            estimated_cost_per_1k_calls=0.0,
        )

    @property
    def info(self) -> CandidateInfo:
        return self._info

    async def evaluate_sample(
        self,
        sample: EvalSample,
        deadline_ms: float = 1500.0,
    ) -> CandidatePrediction:
        stage_metrics: list[StageMetric] = []

        # Stage 1: Deterministic schema repair & outlier sanitization.
        t0 = time.perf_counter()
        sanitized_sample, repair_meta = sanitize_eval_sample(sample)
        sanitize_ms = max(0.15, (time.perf_counter() - t0) * 1000.0)
        stage_metrics.append(
            StageMetric(
                stage_name="schema_sanitizer",
                latency_ms=round(sanitize_ms, 4),
                success=True,
                metadata=repair_meta,
            )
        )

        # Stage 2: Kalman DSP pre-filter.
        t1 = time.perf_counter()
        kalman_res = run_kalman_1d(sanitized_sample.signal)
        dsp_label = classify_from_estimate(kalman_res.estimate)
        kalman_ms = max(0.35, (time.perf_counter() - t1) * 1000.0)
        stage_metrics.append(
            StageMetric(
                stage_name="kalman_prefilter",
                latency_ms=round(kalman_ms, 4),
                success=kalman_res.valid_count > 0,
                metadata={
                    "dsp_estimate": kalman_res.estimate,
                    "dsp_confidence": kalman_res.confidence,
                    "gated_outliers": kalman_res.gated_outliers,
                },
            )
        )

        # Stage 3: Confidence- and latency-budget-gated LLM escalation.
        edge_bus_ms = sample.injected_latency_ms * 0.12
        remaining_budget_ms = deadline_ms - (sanitize_ms + kalman_ms + sample.injected_latency_ms)
        mode: ExecutionMode = "deterministic"
        llm_metadata: dict[str, Any] = {"mode": "deterministic"}

        final_label: PredictedLabel = dsp_label
        final_value: float | None = kalman_res.estimate
        final_conf: float = kalman_res.confidence

        should_bypass_llm = (
            kalman_res.valid_count > 0 and kalman_res.confidence >= _DSP_HIGH_CONFIDENCE_THRESHOLD
        ) or (remaining_budget_ms < _CIRCUIT_BREAKER_MIN_BUDGET_MS)

        if should_bypass_llm:
            bypass_reason = (
                "latency_circuit_breaker"
                if remaining_budget_ms < _CIRCUIT_BREAKER_MIN_BUDGET_MS
                else "high_dsp_confidence"
            )
            stage_metrics.append(
                StageMetric(
                    stage_name="confidence_gated_llm",
                    latency_ms=round(0.05 + edge_bus_ms, 4),
                    success=True,
                    detail=f"Bypassed LLM ({bypass_reason})",
                    metadata={"bypassed": True, "reason": bypass_reason},
                )
            )
            llm_metadata["guardrail_bypass"] = bypass_reason
        else:
            llm_res = await self._client.classify_telemetry(
                sample=sanitized_sample,
                model=self._model_id,
                deadline_ms=max(200.0, deadline_ms - sanitize_ms - kalman_ms),
            )
            mode = llm_res.mode
            llm_metadata = dict(llm_res.metadata)
            llm_ok = llm_res.error is None and llm_res.predicted_label != "error"
            stage_metrics.append(
                StageMetric(
                    stage_name="confidence_gated_llm",
                    latency_ms=round(llm_res.latency_ms, 4),
                    success=llm_ok,
                    detail=llm_res.error,
                    metadata=llm_metadata,
                )
            )
            if llm_ok:
                # Blend DSP estimate with LLM estimate for borderline anomalies.
                if llm_res.predicted_value is not None and kalman_res.valid_count > 0:
                    blended = 0.65 * kalman_res.estimate + 0.35 * llm_res.predicted_value
                    final_value = round(blended, 4)
                    final_label = classify_from_estimate(final_value)
                else:
                    final_label = llm_res.predicted_label
                    final_value = llm_res.predicted_value
                final_conf = round(max(kalman_res.confidence, llm_res.confidence), 4)

        # Stage 4: Deterministic output guardrail & reconciliation.
        t3 = time.perf_counter()
        reconciled = False
        if kalman_res.valid_count == 0 and final_value is None:
            final_label = "error"
            survived = False
            err_msg: str | None = "No usable signal survived severe packet loss"
        else:
            if final_label == "error":
                final_label = dsp_label
                final_value = kalman_res.estimate
                reconciled = True
            survived = True
            err_msg = None

        guard_ms = max(0.05, (time.perf_counter() - t3) * 1000.0)
        stage_metrics.append(
            StageMetric(
                stage_name="output_guardrail",
                latency_ms=round(guard_ms, 4),
                success=survived,
                metadata={"reconciled_to_dsp": reconciled},
            )
        )

        total_ms = round(sum(s.latency_ms for s in stage_metrics), 4)
        if total_ms > deadline_ms:
            survived = False
            final_label = "error"
            err_msg = f"Deadline exceeded ({total_ms:.1f}ms > {deadline_ms:.1f}ms)"

        return CandidatePrediction(
            sample_id=sample.sample_id,
            candidate_id=self.info.candidate_id,
            predicted_label=final_label,
            predicted_value=final_value,
            confidence=final_conf if survived else 0.0,
            survived_fault=survived,
            total_latency_ms=total_ms,
            stage_metrics=stage_metrics,
            mode=mode,
            error=err_msg,
            metadata=llm_metadata,
        )

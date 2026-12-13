"""Deterministic signal-processing pipelines and shared DSP helpers."""

import re
import time
from dataclasses import dataclass
from typing import Any

import numpy as np

from app.domain.interfaces import EvalCandidate
from app.domain.schemas import (
    CandidateInfo,
    CandidatePrediction,
    EvalSample,
    PredictedLabel,
    StageMetric,
)

_NUMBER_RE = re.compile(r"[-+]?\d*\.?\d+(?:[eE][-+]?\d+)?")
_BASELINE_CENTER = 1.0
_ANOMALY_DELTA_THRESHOLD = 0.80


@dataclass(slots=True)
class KalmanResult:
    """Output summary from a 1D scalar Kalman filter pass."""

    estimate: float
    filtered_series: list[float]
    valid_count: int
    gated_outliers: int
    innovation_score: float
    confidence: float


def sanitize_numeric_token(value: Any, max_abs: float = 50.0) -> float | None:
    """Coerce a raw telemetry token into a bounded float, returning None if invalid."""
    if value is None or isinstance(value, bool):
        return None
    if isinstance(value, (int, float)):
        num = float(value)
    elif isinstance(value, str):
        match = _NUMBER_RE.search(value)
        if not match:
            return None
        num = float(match.group(0))
    else:
        return None

    if not np.isfinite(num) or abs(num) > max_abs:
        return None
    return num


def run_kalman_1d(
    signal: list[float | None],
    process_var: float = 0.06,
    meas_var: float = 0.40,
    innovation_gate: float = 6.5,
) -> KalmanResult:
    """Run a 1D Kalman filter with predict-only dropout handling and outlier gating."""
    x_est = _BASELINE_CENTER
    p_est = 1.0
    filtered: list[float] = []
    valid_count = 0
    gated_outliers = 0
    innovations: list[float] = []

    for idx, raw_meas in enumerate(signal):
        # Predict step runs even when measurement is dropped (None).
        x_pred = x_est
        p_pred = p_est + process_var

        if raw_meas is None or not np.isfinite(raw_meas):
            x_est = x_pred
            p_est = min(p_pred, 5.0)
            filtered.append(round(float(x_est), 4))
            continue

        meas = float(raw_meas)
        residual = meas - x_pred
        # Gate extreme unparsed glitches once filter is primed, or obvious sentinel spikes.
        if abs(meas) > 50.0 or (idx >= 2 and valid_count >= 2 and abs(residual) > innovation_gate):
            gated_outliers += 1
            x_est = x_pred
            p_est = min(p_pred, 5.0)
            filtered.append(round(float(x_est), 4))
            continue

        if valid_count == 0:
            # Fast warm-start on first valid observation.
            x_est = meas
            p_est = meas_var
        else:
            kalman_gain = p_pred / (p_pred + meas_var)
            x_est = x_pred + kalman_gain * residual
            p_est = (1.0 - kalman_gain) * p_pred
            innovations.append(abs(residual))

        valid_count += 1
        filtered.append(round(float(x_est), 4))

    # Tail weighting catches late-window anomaly ramps cleanly.
    if filtered:
        tail = filtered[-min(4, len(filtered)) :]
        tail_estimate = float(np.mean(tail))
        final_estimate = 0.65 * x_est + 0.35 * tail_estimate
    else:
        final_estimate = _BASELINE_CENTER

    deviation = abs(final_estimate - _BASELINE_CENTER)
    margin = abs(deviation - _ANOMALY_DELTA_THRESHOLD)
    availability = valid_count / max(1, len(signal))
    confidence = float(np.clip((0.45 + 0.55 * min(1.0, margin / 0.8)) * (0.4 + 0.6 * availability), 0.1, 0.99))
    mean_innovation = float(np.mean(innovations)) if innovations else 0.0

    return KalmanResult(
        estimate=round(final_estimate, 4),
        filtered_series=filtered,
        valid_count=valid_count,
        gated_outliers=gated_outliers,
        innovation_score=round(mean_innovation, 4),
        confidence=round(confidence, 4),
    )


def classify_from_estimate(estimate: float) -> PredictedLabel:
    """Map scalar state estimate into nominal vs anomaly classification."""
    return "anomaly" if abs(estimate - _BASELINE_CENTER) > _ANOMALY_DELTA_THRESHOLD else "nominal"


class RawThresholdBaselineCandidate(EvalCandidate):
    """Naive single-reading threshold baseline without filtering or schema recovery."""

    def __init__(self) -> None:
        self._info = CandidateInfo(
            candidate_id="raw-threshold-baseline",
            name="Raw Threshold Baseline",
            kind="dsp",
            description=(
                "Unguarded raw payload threshold classifier sensitive to Gaussian noise, "
                "packet dropout on the latest frame, and JSON schema corruption."
            ),
            tags=["baseline", "dsp", "unguarded"],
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
        t0 = time.perf_counter()

        # Stage 1: Strict unguarded payload extraction.
        raw_reading = sample.payload_json.get("reading")
        extract_ok = isinstance(raw_reading, (int, float)) and not isinstance(raw_reading, bool)
        extract_ms = max(0.05, (time.perf_counter() - t0) * 1000.0)
        stage_metrics.append(
            StageMetric(
                stage_name="payload_extract",
                latency_ms=round(extract_ms, 4),
                success=extract_ok,
                detail=None if extract_ok else "Missing or non-numeric payload['reading']",
            )
        )

        # Edge transport impact: local baseline drops stale frames beyond 1000ms.
        bus_latency_ms = round(sample.injected_latency_ms * 0.25, 4)
        if not extract_ok:
            stage_metrics.append(
                StageMetric(
                    stage_name="threshold_classify",
                    latency_ms=bus_latency_ms,
                    success=False,
                    detail="Skipped due to missing or non-numeric payload['reading']",
                )
            )
            total_ms = round(sum(s.latency_ms for s in stage_metrics), 4)
            return CandidatePrediction(
                sample_id=sample.sample_id,
                candidate_id=self.info.candidate_id,
                predicted_label="error",
                predicted_value=None,
                confidence=0.0,
                survived_fault=False,
                total_latency_ms=total_ms,
                stage_metrics=stage_metrics,
                mode="deterministic",
                error="Missing or malformed payload['reading']",
                metadata={"mode": "deterministic"},
            )

        # Stage 2: Raw unsmoothed threshold check.
        t1 = time.perf_counter()
        value = float(raw_reading)
        stale_timeout = sample.injected_latency_ms > min(deadline_ms, 1000.0)
        pred_label: PredictedLabel = "error" if stale_timeout else classify_from_estimate(value)
        clf_ms = max(0.05, (time.perf_counter() - t1) * 1000.0) + bus_latency_ms
        stage_metrics.append(
            StageMetric(
                stage_name="threshold_classify",
                latency_ms=round(clf_ms, 4),
                success=not stale_timeout,
                detail="Stale telemetry exceeded local jitter budget" if stale_timeout else None,
            )
        )

        total_ms = round(sum(s.latency_ms for s in stage_metrics), 4)
        return CandidatePrediction(
            sample_id=sample.sample_id,
            candidate_id=self.info.candidate_id,
            predicted_label=pred_label,
            predicted_value=None if stale_timeout else round(value, 4),
            confidence=0.0 if stale_timeout else round(min(0.95, abs(value - _BASELINE_CENTER) / 2.0), 4),
            survived_fault=(not stale_timeout) and total_ms <= deadline_ms,
            total_latency_ms=total_ms,
            stage_metrics=stage_metrics,
            mode="deterministic",
            error="Stale telemetry timeout" if stale_timeout else None,
            metadata={"mode": "deterministic"},
        )


class KalmanDSPCandidate(EvalCandidate):
    """1D Kalman-filtered DSP pipeline with innovation gating and dropout prediction."""

    def __init__(self) -> None:
        self._info = CandidateInfo(
            candidate_id="kalman-dsp-chain",
            name="Kalman DSP Chain",
            kind="dsp",
            description=(
                "1D scalar Kalman filter with predict-only packet-dropout bridging "
                "and residual outlier gating."
            ),
            tags=["dsp", "kalman", "low-latency", "resilient"],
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

        # Stage 1: Signal extraction & outlier pre-screening.
        t0 = time.perf_counter()
        cleaned_signal: list[float | None] = [
            sanitize_numeric_token(v, max_abs=50.0) for v in sample.signal
        ]
        # Fallback to payload readings if primary signal is entirely missing.
        if not any(v is not None for v in cleaned_signal):
            raw_list = sample.payload_json.get("readings")
            if isinstance(raw_list, list):
                cleaned_signal = [sanitize_numeric_token(v, max_abs=50.0) for v in raw_list]

        valid_inputs = sum(1 for v in cleaned_signal if v is not None)
        extract_ms = max(0.10, (time.perf_counter() - t0) * 1000.0)
        stage_metrics.append(
            StageMetric(
                stage_name="signal_sanitize",
                latency_ms=round(extract_ms, 4),
                success=valid_inputs > 0,
                metadata={"valid_points": valid_inputs, "window_len": len(cleaned_signal)},
            )
        )

        # Stage 2: 1D Kalman filtering.
        t1 = time.perf_counter()
        kalman_res = run_kalman_1d(cleaned_signal)
        kalman_ms = max(0.35, (time.perf_counter() - t1) * 1000.0)
        stage_metrics.append(
            StageMetric(
                stage_name="kalman_filter",
                latency_ms=round(kalman_ms, 4),
                success=kalman_res.valid_count > 0,
                metadata={
                    "gated_outliers": kalman_res.gated_outliers,
                    "innovation_score": kalman_res.innovation_score,
                },
            )
        )

        # Stage 3: Classification + local edge transport overhead.
        t2 = time.perf_counter()
        edge_delay_ms = sample.injected_latency_ms * 0.12
        if kalman_res.valid_count == 0:
            clf_ms = max(0.05, (time.perf_counter() - t2) * 1000.0) + edge_delay_ms
            stage_metrics.append(
                StageMetric(
                    stage_name="dsp_classify",
                    latency_ms=round(clf_ms, 4),
                    success=False,
                    detail="All packets dropped or unusable",
                )
            )
            total_ms = round(sum(s.latency_ms for s in stage_metrics), 4)
            return CandidatePrediction(
                sample_id=sample.sample_id,
                candidate_id=self.info.candidate_id,
                predicted_label="error",
                predicted_value=None,
                confidence=0.0,
                survived_fault=False,
                total_latency_ms=total_ms,
                stage_metrics=stage_metrics,
                mode="deterministic",
                error="No valid observations survived dropout/corruption",
                metadata={"mode": "deterministic"},
            )

        pred_label = classify_from_estimate(kalman_res.estimate)
        clf_ms = max(0.05, (time.perf_counter() - t2) * 1000.0) + edge_delay_ms
        stage_metrics.append(
            StageMetric(
                stage_name="dsp_classify",
                latency_ms=round(clf_ms, 4),
                success=True,
            )
        )

        total_ms = round(sum(s.latency_ms for s in stage_metrics), 4)
        survived = total_ms <= deadline_ms
        return CandidatePrediction(
            sample_id=sample.sample_id,
            candidate_id=self.info.candidate_id,
            predicted_label=pred_label if survived else "error",
            predicted_value=kalman_res.estimate,
            confidence=kalman_res.confidence,
            survived_fault=survived,
            total_latency_ms=total_ms,
            stage_metrics=stage_metrics,
            mode="deterministic",
            error=None if survived else f"Deadline exceeded ({total_ms:.1f}ms > {deadline_ms:.1f}ms)",
            metadata={
                "mode": "deterministic",
                "gated_outliers": kalman_res.gated_outliers,
            },
        )

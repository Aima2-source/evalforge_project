"""Core evaluation and stress-sweep execution engine."""

from collections import Counter, defaultdict
from datetime import datetime, timezone
from uuid import uuid4

import numpy as np

from app.domain.interfaces import EvalCandidate
from app.domain.schemas import (
    BreakingPoint,
    CandidateMetrics,
    CandidatePrediction,
    EvalRequest,
    EvalRunResult,
    EvalSample,
    ExecutionMode,
    FaultConfig,
    SweepPoint,
    SweepRequest,
    SweepRunResult,
)
from app.engine.custom_data import custom_inputs_to_eval_samples
from app.engine.injectors import apply_faults, generate_eval_samples
from app.engine.pareto import (
    compute_pareto_frontier,
    compute_percentile,
    pick_recommended_candidate,
)
from app.engine.registry import CandidateRegistry, get_preset
from app.storage.run_store import RunStore


def _aggregate_candidate_metrics(
    candidate: EvalCandidate,
    samples: list[EvalSample],
    predictions: list[CandidatePrediction],
) -> CandidateMetrics:
    """Aggregate accuracy, survival rate, latency percentiles, MAE, and stage timings."""
    total = len(samples)
    if total == 0:
        return CandidateMetrics(
            candidate_id=candidate.info.candidate_id,
            candidate_name=candidate.info.name,
            kind=candidate.info.kind,
            total_samples=0,
            accuracy=0.0,
            fault_survival_rate=0.0,
            p50_latency_ms=0.0,
            p95_latency_ms=0.0,
            mean_latency_ms=0.0,
            estimated_cost_per_1k_calls=candidate.info.estimated_cost_per_1k_calls,
        )

    correct = sum(
        1
        for sample, pred in zip(samples, predictions)
        if pred.predicted_label == sample.ground_truth_label
    )
    survived = sum(1 for pred in predictions if pred.survived_fault)
    latencies = [pred.total_latency_ms for pred in predictions]
    abs_errors = [
        abs(pred.predicted_value - sample.ground_truth_value)
        for sample, pred in zip(samples, predictions)
        if pred.predicted_value is not None
    ]

    stage_totals: dict[str, list[float]] = defaultdict(list)
    for pred in predictions:
        for stage in pred.stage_metrics:
            stage_totals[stage.stage_name].append(stage.latency_ms)

    stage_breakdown = {
        name: round(float(np.mean(vals)), 4) for name, vals in stage_totals.items()
    }
    mode_counts = Counter(pred.mode for pred in predictions)
    dominant_mode: ExecutionMode = mode_counts.most_common(1)[0][0] if mode_counts else "deterministic"

    return CandidateMetrics(
        candidate_id=candidate.info.candidate_id,
        candidate_name=candidate.info.name,
        kind=candidate.info.kind,
        total_samples=total,
        accuracy=round(correct / total, 4),
        fault_survival_rate=round(survived / total, 4),
        p50_latency_ms=compute_percentile(latencies, 50.0),
        p95_latency_ms=compute_percentile(latencies, 95.0),
        mean_latency_ms=round(float(np.mean(latencies)), 4) if latencies else 0.0,
        mae=round(float(np.mean(abs_errors)), 4) if abs_errors else None,
        estimated_cost_per_1k_calls=candidate.info.estimated_cost_per_1k_calls,
        dominant_mode=dominant_mode,
        stage_breakdown_ms=stage_breakdown,
        sample_results=predictions,
    )


class EvalRunner:
    """Executes single evaluations and multi-severity stress sweeps."""

    def __init__(
        self,
        registry: CandidateRegistry,
        run_store: RunStore | None = None,
    ) -> None:
        self._registry = registry
        self._run_store = run_store

    async def _evaluate_candidates_on_faults(
        self,
        candidates: list[EvalCandidate],
        faults: list[FaultConfig],
        num_samples: int,
        seed: int,
        deadline_ms: float,
        custom_samples: list[EvalSample] | None = None,
    ) -> list[CandidateMetrics]:
        if custom_samples:
            clean_samples = [s.model_copy(deep=True) for s in custom_samples]
        else:
            clean_samples = generate_eval_samples(num_samples=num_samples, seed=seed)
        faulted_samples = apply_faults(clean_samples, faults)

        metrics_list: list[CandidateMetrics] = []
        for candidate in candidates:
            predictions: list[CandidatePrediction] = []
            for sample in faulted_samples:
                pred = await candidate.evaluate_sample(sample, deadline_ms=deadline_ms)
                predictions.append(pred)
            metrics_list.append(
                _aggregate_candidate_metrics(candidate, faulted_samples, predictions)
            )

        frontier = compute_pareto_frontier(metrics_list)
        optimal_ids = {p.candidate_id for p in frontier if p.is_pareto_optimal}
        for metric in metrics_list:
            metric.is_pareto_optimal = metric.candidate_id in optimal_ids
        return metrics_list

    async def run_evaluation(self, request: EvalRequest) -> EvalRunResult:
        """Run a full evaluation across selected candidates and fault injections."""
        candidates = self._registry.get_many(request.candidate_ids)

        faults = list(request.faults)
        if request.preset_id and not faults:
            preset = get_preset(request.preset_id)
            faults = [
                f.model_copy(update={"seed": request.seed}) for f in preset.faults
            ]

        resolved_custom = (
            custom_inputs_to_eval_samples(
                request.custom_samples,
                dataset_name=request.dataset_name,
            )
            if request.custom_samples
            else None
        )
        effective_num_samples = (
            len(resolved_custom) if resolved_custom else request.num_samples
        )

        metrics_list = await self._evaluate_candidates_on_faults(
            candidates=candidates,
            faults=faults,
            num_samples=effective_num_samples,
            seed=request.seed,
            deadline_ms=request.deadline_ms,
            custom_samples=resolved_custom,
        )
        frontier = compute_pareto_frontier(metrics_list)
        recommended_id = pick_recommended_candidate(metrics_list, frontier)

        result = EvalRunResult(
            run_id=f"eval-{uuid4().hex[:12]}",
            created_at=datetime.now(timezone.utc),
            seed=request.seed,
            faults=faults,
            num_samples=effective_num_samples,
            candidate_metrics=metrics_list,
            pareto_frontier=frontier,
            recommended_candidate_id=recommended_id,
            metadata={
                "preset_id": request.preset_id,
                "deadline_ms": request.deadline_ms,
                "dataset_source": (
                    request.dataset_name
                    or ("custom_upload" if resolved_custom else "synthetic")
                ),
                "custom_sample_count": len(resolved_custom) if resolved_custom else 0,
            },
        )
        if self._run_store is not None:
            self._run_store.save(result)
        return result

    async def run_sweep(self, request: SweepRequest) -> SweepRunResult:
        """Sweep fault severities (e.g., [0.0, 0.15, 0.35, 0.60, 0.80]) and compute breaking points."""
        candidates = self._registry.get_many(request.candidate_ids)
        ordered_severities = sorted(request.severities)
        resolved_custom = (
            custom_inputs_to_eval_samples(
                request.custom_samples,
                dataset_name=request.dataset_name,
            )
            if request.custom_samples
            else None
        )
        effective_num_samples = (
            len(resolved_custom) if resolved_custom else request.num_samples
        )

        points: list[SweepPoint] = []
        per_candidate_history: dict[str, list[tuple[float, CandidateMetrics]]] = defaultdict(list)

        for severity in ordered_severities:
            faults = [
                FaultConfig(fault_type=ft, severity=severity, seed=request.seed)
                for ft in request.fault_types
            ]
            metrics_list = await self._evaluate_candidates_on_faults(
                candidates=candidates,
                faults=faults,
                num_samples=effective_num_samples,
                seed=request.seed,
                deadline_ms=request.deadline_ms,
                custom_samples=resolved_custom,
            )
            frontier = compute_pareto_frontier(metrics_list)
            points.append(
                SweepPoint(
                    severity=severity,
                    candidate_metrics=metrics_list,
                    pareto_frontier=frontier,
                )
            )
            for metric in metrics_list:
                per_candidate_history[metric.candidate_id].append((severity, metric))

        breaking_points = self._compute_breaking_points(
            candidates=candidates,
            history=per_candidate_history,
            accuracy_threshold=request.accuracy_threshold,
            survival_threshold=request.survival_threshold,
        )
        aggregate_metrics = self._aggregate_sweep_metrics(candidates, per_candidate_history)
        overall_frontier = compute_pareto_frontier(aggregate_metrics)
        recommended_id = pick_recommended_candidate(aggregate_metrics, overall_frontier)

        result = SweepRunResult(
            run_id=f"sweep-{uuid4().hex[:12]}",
            created_at=datetime.now(timezone.utc),
            seed=request.seed,
            fault_types=list(request.fault_types),
            severities=ordered_severities,
            points=points,
            breaking_points=breaking_points,
            overall_pareto_frontier=overall_frontier,
            recommended_candidate_id=recommended_id,
            metadata={
                "num_samples": effective_num_samples,
                "deadline_ms": request.deadline_ms,
                "accuracy_threshold": request.accuracy_threshold,
                "survival_threshold": request.survival_threshold,
                "dataset_source": (
                    request.dataset_name
                    or ("custom_upload" if resolved_custom else "synthetic")
                ),
            },
        )
        if self._run_store is not None:
            self._run_store.save(result)
        return result

    @staticmethod
    def _compute_breaking_points(
        candidates: list[EvalCandidate],
        history: dict[str, list[tuple[float, CandidateMetrics]]],
        accuracy_threshold: float,
        survival_threshold: float,
    ) -> list[BreakingPoint]:
        results: list[BreakingPoint] = []
        for candidate in candidates:
            cid = candidate.info.candidate_id
            entries = history.get(cid, [])
            breaking_severity: float | None = None
            max_survivable = 0.0
            reason: str | None = None

            for severity, metric in entries:
                acc_ok = metric.accuracy >= accuracy_threshold
                surv_ok = metric.fault_survival_rate >= survival_threshold
                if acc_ok and surv_ok:
                    max_survivable = severity
                    continue

                breaking_severity = severity
                reasons: list[str] = []
                if not acc_ok:
                    reasons.append(f"accuracy {metric.accuracy:.2f} < {accuracy_threshold:.2f}")
                if not surv_ok:
                    reasons.append(
                        f"fault_survival_rate {metric.fault_survival_rate:.2f} < {survival_threshold:.2f}"
                    )
                reason = "; ".join(reasons)
                break

            results.append(
                BreakingPoint(
                    candidate_id=cid,
                    breaking_severity=breaking_severity,
                    max_survivable_severity=max_survivable,
                    reason=reason,
                )
            )
        return results

    @staticmethod
    def _aggregate_sweep_metrics(
        candidates: list[EvalCandidate],
        history: dict[str, list[tuple[float, CandidateMetrics]]],
    ) -> list[CandidateMetrics]:
        aggregates: list[CandidateMetrics] = []
        for candidate in candidates:
            cid = candidate.info.candidate_id
            entries = [m for _, m in history.get(cid, [])]
            if not entries:
                continue
            aggregates.append(
                CandidateMetrics(
                    candidate_id=cid,
                    candidate_name=candidate.info.name,
                    kind=candidate.info.kind,
                    total_samples=sum(m.total_samples for m in entries),
                    accuracy=round(float(np.mean([m.accuracy for m in entries])), 4),
                    fault_survival_rate=round(
                        float(np.mean([m.fault_survival_rate for m in entries])), 4
                    ),
                    p50_latency_ms=round(float(np.mean([m.p50_latency_ms for m in entries])), 4),
                    p95_latency_ms=round(float(np.max([m.p95_latency_ms for m in entries])), 4),
                    mean_latency_ms=round(float(np.mean([m.mean_latency_ms for m in entries])), 4),
                    estimated_cost_per_1k_calls=candidate.info.estimated_cost_per_1k_calls,
                    dominant_mode=entries[0].dominant_mode,
                )
            )
        return aggregates

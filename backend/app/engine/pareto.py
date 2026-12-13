"""Pareto frontier computation and latency percentile statistics."""

import numpy as np

from app.domain.schemas import CandidateMetrics, ParetoPoint

_EPS = 1e-9


def compute_percentile(values: list[float], percentile: float) -> float:
    """Return the linear-interpolated percentile of values, or 0.0 if empty."""
    if not values:
        return 0.0
    return round(float(np.percentile(np.asarray(values, dtype=float), percentile)), 4)


def dominates(
    candidate_a: CandidateMetrics,
    candidate_b: CandidateMetrics,
    include_cost: bool = False,
) -> bool:
    """Return True if candidate_a Pareto-dominates candidate_b.

    Objectives:
    - Maximize accuracy
    - Maximize fault_survival_rate
    - Minimize p95_latency_ms
    - Optionally minimize estimated_cost_per_1k_calls
    """
    no_worse = (
        candidate_a.accuracy + _EPS >= candidate_b.accuracy
        and candidate_a.fault_survival_rate + _EPS >= candidate_b.fault_survival_rate
        and candidate_a.p95_latency_ms <= candidate_b.p95_latency_ms + _EPS
    )
    strictly_better = (
        candidate_a.accuracy > candidate_b.accuracy + _EPS
        or candidate_a.fault_survival_rate > candidate_b.fault_survival_rate + _EPS
        or candidate_a.p95_latency_ms + _EPS < candidate_b.p95_latency_ms
    )

    if include_cost:
        no_worse = no_worse and (
            candidate_a.estimated_cost_per_1k_calls
            <= candidate_b.estimated_cost_per_1k_calls + _EPS
        )
        strictly_better = strictly_better or (
            candidate_a.estimated_cost_per_1k_calls + _EPS
            < candidate_b.estimated_cost_per_1k_calls
        )

    return bool(no_worse and strictly_better)


def compute_pareto_frontier(
    metrics_list: list[CandidateMetrics],
    include_cost: bool = False,
) -> list[ParetoPoint]:
    """Compute Pareto dominance relationships and frontier membership."""
    points: list[ParetoPoint] = []
    for candidate in metrics_list:
        dominated_by = [
            other.candidate_id
            for other in metrics_list
            if other.candidate_id != candidate.candidate_id
            and dominates(other, candidate, include_cost=include_cost)
        ]
        points.append(
            ParetoPoint(
                candidate_id=candidate.candidate_id,
                candidate_name=candidate.candidate_name,
                kind=candidate.kind,
                accuracy=candidate.accuracy,
                fault_survival_rate=candidate.fault_survival_rate,
                p95_latency_ms=candidate.p95_latency_ms,
                p50_latency_ms=candidate.p50_latency_ms,
                estimated_cost_per_1k_calls=candidate.estimated_cost_per_1k_calls,
                is_pareto_optimal=len(dominated_by) == 0,
                dominated_by=dominated_by,
            )
        )
    return points


def pick_recommended_candidate(
    metrics_list: list[CandidateMetrics],
    frontier: list[ParetoPoint],
) -> str | None:
    """Select the highest-utility Pareto-optimal candidate."""
    if not metrics_list:
        return None

    optimal_ids = {p.candidate_id for p in frontier if p.is_pareto_optimal}
    pool = [m for m in metrics_list if m.candidate_id in optimal_ids] or metrics_list
    max_lat = max((m.p95_latency_ms for m in pool), default=1.0) or 1.0

    def utility(metric: CandidateMetrics) -> tuple[float, float, float]:
        speed_score = max(0.0, 1.0 - (metric.p95_latency_ms / max_lat))
        score = (
            0.48 * metric.accuracy
            + 0.42 * metric.fault_survival_rate
            + 0.10 * speed_score
        )
        return (score, metric.accuracy, metric.fault_survival_rate)

    best = max(pool, key=utility)
    return best.candidate_id

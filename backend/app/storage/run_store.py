"""Thread-safe bounded in-memory store for evaluation and sweep results."""

from collections import OrderedDict
from threading import Lock

from app.domain.schemas import EvalRunResult, RunSummary, SweepRunResult

StoredRun = EvalRunResult | SweepRunResult


class RunStore:
    """Bounded FIFO/LRU-style in-memory repository for evaluation run results."""

    def __init__(self, max_runs: int = 200) -> None:
        self._max_runs = max_runs
        self._runs: OrderedDict[str, StoredRun] = OrderedDict()
        self._lock = Lock()

    def save(self, run: StoredRun) -> None:
        """Persist a run result, evicting the oldest entry if capacity is exceeded."""
        with self._lock:
            if run.run_id in self._runs:
                self._runs.move_to_end(run.run_id)
            self._runs[run.run_id] = run
            while len(self._runs) > self._max_runs:
                self._runs.popitem(last=False)

    def get(self, run_id: str) -> StoredRun | None:
        """Fetch a stored run by ID, or return None if absent."""
        with self._lock:
            return self._runs.get(run_id)

    def list_summaries(self, limit: int = 50) -> list[RunSummary]:
        """Return compact run summaries ordered most-recent first."""
        with self._lock:
            recent = list(reversed(self._runs.values()))[:limit]

        summaries: list[RunSummary] = []
        for run in recent:
            if isinstance(run, EvalRunResult):
                candidate_count = len(run.candidate_metrics)
                fault_names = ", ".join(f.fault_type for f in run.faults) or "clean"
                desc = f"{run.num_samples} samples | faults=[{fault_names}]"
            else:
                candidate_count = len(run.overall_pareto_frontier)
                fault_names = ", ".join(run.fault_types)
                desc = f"sweep {run.severities} | faults=[{fault_names}]"

            summaries.append(
                RunSummary(
                    run_id=run.run_id,
                    run_type=run.run_type,
                    created_at=run.created_at,
                    candidate_count=candidate_count,
                    recommended_candidate_id=run.recommended_candidate_id,
                    summary=desc,
                )
            )
        return summaries

    def count(self) -> int:
        """Return number of currently stored runs."""
        with self._lock:
            return len(self._runs)

    def clear(self) -> None:
        """Remove all stored runs."""
        with self._lock:
            self._runs.clear()

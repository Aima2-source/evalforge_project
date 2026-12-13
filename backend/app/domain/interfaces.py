"""Abstract domain interfaces for evaluation candidates and fault injectors."""

from abc import ABC, abstractmethod
from typing import Any

from app.domain.schemas import CandidateInfo, CandidatePrediction, EvalSample, FaultType


class FaultInjector(ABC):
    """Contract for deterministic, non-mutating fault injectors."""

    fault_type: FaultType

    @abstractmethod
    def inject(
        self,
        sample: EvalSample,
        severity: float,
        seed: int,
        **params: Any,
    ) -> EvalSample:
        """Return a new faulted EvalSample deterministically derived from inputs."""


class EvalCandidate(ABC):
    """Contract for signal, LLM, or hybrid evaluation pipelines."""

    @property
    @abstractmethod
    def info(self) -> CandidateInfo:
        """Return descriptive metadata for this candidate."""

    @abstractmethod
    async def evaluate_sample(
        self,
        sample: EvalSample,
        deadline_ms: float = 1500.0,
    ) -> CandidatePrediction:
        """Evaluate a single sample and report predictions plus per-stage timings."""

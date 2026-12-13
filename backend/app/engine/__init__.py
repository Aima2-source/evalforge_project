"""Core evaluation engine components."""

from app.engine.injectors import (
    GaussianNoiseInjector,
    LatencySpikeInjector,
    PacketDropoutInjector,
    SchemaCorruptionInjector,
    apply_faults,
    generate_eval_samples,
    get_injector,
)
from app.engine.pareto import compute_pareto_frontier, compute_percentile, dominates
from app.engine.registry import CandidateRegistry, DEFAULT_PRESETS, build_default_registry
from app.engine.runner import EvalRunner

__all__ = [
    "CandidateRegistry",
    "DEFAULT_PRESETS",
    "EvalRunner",
    "GaussianNoiseInjector",
    "LatencySpikeInjector",
    "PacketDropoutInjector",
    "SchemaCorruptionInjector",
    "apply_faults",
    "build_default_registry",
    "compute_pareto_frontier",
    "compute_percentile",
    "dominates",
    "generate_eval_samples",
    "get_injector",
]

"""Evaluation candidate adapters (DSP, OpenRouter LLM, and Hybrid)."""

from app.adapters.hybrid_pipelines import HybridGuardedPipeline
from app.adapters.openrouter_client import OpenRouterCandidate, OpenRouterClient
from app.adapters.signal_pipelines import KalmanDSPCandidate, RawThresholdBaselineCandidate

__all__ = [
    "HybridGuardedPipeline",
    "KalmanDSPCandidate",
    "OpenRouterCandidate",
    "OpenRouterClient",
    "RawThresholdBaselineCandidate",
]

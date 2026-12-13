"""Candidate registry and built-in benchmark presets."""

from collections import OrderedDict

from app.adapters.hybrid_pipelines import HybridGuardedPipeline
from app.adapters.openrouter_client import OpenRouterCandidate, OpenRouterClient
from app.adapters.signal_pipelines import KalmanDSPCandidate, RawThresholdBaselineCandidate
from app.config import Settings, get_settings
from app.domain.interfaces import EvalCandidate
from app.domain.schemas import CandidateInfo, FaultConfig, PresetSpec

DEFAULT_PRESETS: list[PresetSpec] = [
    PresetSpec(
        preset_id="clean-baseline",
        name="Clean Baseline",
        description="Zero-fault nominal and anomaly telemetry baseline.",
        faults=[],
        recommended_num_samples=12,
    ),
    PresetSpec(
        preset_id="noisy-edge-sensor",
        name="Noisy Edge Sensor",
        description="Moderate Gaussian sensor noise combined with packet dropout.",
        faults=[
            FaultConfig(fault_type="gaussian_noise", severity=0.45, seed=42),
            FaultConfig(fault_type="packet_dropout", severity=0.25, seed=42),
        ],
        recommended_num_samples=16,
    ),
    PresetSpec(
        preset_id="cloud-latency-chaos",
        name="Cloud Latency & Schema Chaos",
        description="Heavy network latency spikes paired with corrupted JSON payloads.",
        faults=[
            FaultConfig(fault_type="latency_spike", severity=0.60, seed=42),
            FaultConfig(fault_type="schema_corruption", severity=0.40, seed=42),
        ],
        recommended_num_samples=16,
    ),
    PresetSpec(
        preset_id="extreme-adversarial",
        name="Extreme Adversarial Mix",
        description="Combined noise, dropout, latency spikes, and schema corruption.",
        faults=[
            FaultConfig(fault_type="gaussian_noise", severity=0.55, seed=42),
            FaultConfig(fault_type="packet_dropout", severity=0.40, seed=42),
            FaultConfig(fault_type="latency_spike", severity=0.65, seed=42),
            FaultConfig(fault_type="schema_corruption", severity=0.60, seed=42),
        ],
        recommended_num_samples=20,
    ),
]


def get_preset(preset_id: str) -> PresetSpec:
    """Look up a built-in PresetSpec by identifier."""
    for preset in DEFAULT_PRESETS:
        if preset.preset_id == preset_id:
            return preset
    raise KeyError(f"Unknown preset_id: {preset_id}")


class CandidateRegistry:
    """Ordered registry of EvalCandidate implementations."""

    def __init__(self) -> None:
        self._candidates: OrderedDict[str, EvalCandidate] = OrderedDict()

    def register(self, candidate: EvalCandidate) -> None:
        """Register or replace an EvalCandidate by its candidate_id."""
        self._candidates[candidate.info.candidate_id] = candidate

    def get(self, candidate_id: str) -> EvalCandidate:
        """Return a registered EvalCandidate or raise KeyError."""
        if candidate_id not in self._candidates:
            raise KeyError(f"Unknown candidate_id: {candidate_id}")
        return self._candidates[candidate_id]

    def get_many(self, candidate_ids: list[str] | None = None) -> list[EvalCandidate]:
        """Return requested candidates in order, or all registered candidates if empty/None."""
        if not candidate_ids:
            return list(self._candidates.values())
        return [self.get(cid) for cid in candidate_ids]

    def list_infos(self) -> list[CandidateInfo]:
        """Return metadata descriptors for all registered candidates."""
        return [candidate.info for candidate in self._candidates.values()]

    def __len__(self) -> int:
        return len(self._candidates)


def build_default_registry(
    settings: Settings | None = None,
    openrouter_client: OpenRouterClient | None = None,
) -> CandidateRegistry:
    """Build the default EvalForge registry with all 5 core candidates."""
    resolved_settings = settings or get_settings()
    client = openrouter_client or OpenRouterClient(settings=resolved_settings)

    registry = CandidateRegistry()
    registry.register(KalmanDSPCandidate())
    registry.register(RawThresholdBaselineCandidate())
    registry.register(
        OpenRouterCandidate(
            candidate_id="openrouter-llama-3.2-3b",
            name="OpenRouter Llama 3.2 3B",
            model_id="meta-llama/llama-3.2-3b-instruct:free",
            description=(
                "Free-tier Llama 3.2 3B Instruct via OpenRouter with deterministic "
                "simulated fallback when API key is missing or rate-limited."
            ),
            client=client,
        )
    )
    registry.register(
        OpenRouterCandidate(
            candidate_id="openrouter-qwen-2.5-7b",
            name="OpenRouter Qwen 2.5 7B",
            model_id="qwen/qwen-2.5-7b-instruct:free",
            description=(
                "Free-tier Qwen 2.5 7B Instruct via OpenRouter with deterministic "
                "simulated fallback when API key is missing or rate-limited."
            ),
            client=client,
        )
    )
    registry.register(
        HybridGuardedPipeline(
            client=client,
            model_id="qwen/qwen-2.5-7b-instruct:free",
        )
    )
    return registry

"""Tests for deterministic fault injectors and synthetic telemetry generation."""

import pytest

from app.domain.schemas import FaultConfig
from app.engine.injectors import (
    GaussianNoiseInjector,
    LatencySpikeInjector,
    PacketDropoutInjector,
    SchemaCorruptionInjector,
    apply_faults,
    generate_eval_samples,
    get_injector,
)


def test_generate_eval_samples_is_deterministic_and_balanced() -> None:
    samples_a = generate_eval_samples(num_samples=10, seed=123)
    samples_b = generate_eval_samples(num_samples=10, seed=123)
    samples_c = generate_eval_samples(num_samples=10, seed=999)

    assert len(samples_a) == 10
    assert [s.model_dump() for s in samples_a] == [s.model_dump() for s in samples_b]
    assert samples_a[0].signal != samples_c[0].signal

    labels = [s.ground_truth_label for s in samples_a]
    assert labels.count("nominal") == 5
    assert labels.count("anomaly") == 5


@pytest.mark.parametrize(
    "fault_type",
    ["gaussian_noise", "packet_dropout", "latency_spike", "schema_corruption"],
)
def test_zero_severity_is_non_mutating_identity(fault_type: str) -> None:
    sample = generate_eval_samples(num_samples=1, seed=7)[0]
    snapshot = sample.model_copy(deep=True)
    injector = get_injector(fault_type)  # type: ignore[arg-type]

    result = injector.inject(sample, severity=0.0, seed=7)

    assert result.model_dump() == snapshot.model_dump()
    assert sample.model_dump() == snapshot.model_dump()


def test_gaussian_noise_determinism_and_perturbation() -> None:
    sample = generate_eval_samples(num_samples=1, seed=42)[0]
    injector = GaussianNoiseInjector()

    out_1 = injector.inject(sample, severity=0.5, seed=42)
    out_2 = injector.inject(sample, severity=0.5, seed=42)
    out_diff_seed = injector.inject(sample, severity=0.5, seed=77)

    assert out_1.model_dump() == out_2.model_dump()
    assert out_1.signal != sample.signal
    assert out_1.signal != out_diff_seed.signal
    assert "gaussian_noise" in out_1.injected_faults
    assert out_1.metadata["fault_details"]["gaussian_noise"]["sigma"] > 0.0


def test_packet_dropout_sets_none_and_tracks_loss_rate() -> None:
    sample = generate_eval_samples(num_samples=1, seed=42)[0]
    injector = PacketDropoutInjector()

    out_1 = injector.inject(sample, severity=0.60, seed=42)
    out_2 = injector.inject(sample, severity=0.60, seed=42)

    assert out_1.model_dump() == out_2.model_dump()
    assert "packet_dropout" in out_1.injected_faults
    assert any(v is None for v in out_1.signal)
    assert out_1.payload_json["packet_loss_rate"] > 0.0


def test_latency_spike_scales_with_severity_and_is_seeded() -> None:
    sample = generate_eval_samples(num_samples=1, seed=42)[0]
    injector = LatencySpikeInjector()

    low = injector.inject(sample, severity=0.15, seed=42)
    high_1 = injector.inject(sample, severity=0.80, seed=42)
    high_2 = injector.inject(sample, severity=0.80, seed=42)

    assert high_1.model_dump() == high_2.model_dump()
    assert low.injected_latency_ms > 0.0
    assert high_1.injected_latency_ms > low.injected_latency_ms
    assert "latency_spike" in high_1.injected_faults


def test_schema_corruption_breaks_payload_keys_and_inserts_sentinels() -> None:
    sample = generate_eval_samples(num_samples=1, seed=42)[0]
    injector = SchemaCorruptionInjector()

    out_1 = injector.inject(sample, severity=0.80, seed=42)
    out_2 = injector.inject(sample, severity=0.80, seed=42)

    assert out_1.model_dump() == out_2.model_dump()
    assert out_1.corrupted_schema is True
    assert "reading" not in out_1.payload_json
    assert "schema_corruption" in out_1.injected_faults
    assert any(v in (999.0, -999.0) for v in out_1.signal if v is not None)


def test_apply_faults_chains_multiple_injectors_cleanly() -> None:
    clean = generate_eval_samples(num_samples=4, seed=11)
    faults = [
        FaultConfig(fault_type="gaussian_noise", severity=0.35, seed=11),
        FaultConfig(fault_type="packet_dropout", severity=0.25, seed=11),
        FaultConfig(fault_type="latency_spike", severity=0.40, seed=11),
    ]
    faulted = apply_faults(clean, faults)

    assert len(faulted) == 4
    for sample in faulted:
        assert sample.injected_faults == [
            "gaussian_noise",
            "packet_dropout",
            "latency_spike",
        ]
        assert sample.injected_latency_ms > 0.0

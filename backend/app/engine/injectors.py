"""Seeded, deterministic fault injectors and synthetic telemetry generator."""

import hashlib
from copy import deepcopy
from typing import Any

import numpy as np

from app.domain.interfaces import FaultInjector
from app.domain.schemas import EvalSample, FaultConfig, FaultType


def _derive_seed(seed: int, sample_id: str, salt: str) -> int:
    """Derive a stable 64-bit integer seed from run seed, sample id, and salt."""
    digest = hashlib.sha256(f"{seed}:{sample_id}:{salt}".encode("utf-8")).digest()
    return int.from_bytes(digest[:8], "little")


def _format_context_text(sample: EvalSample) -> str:
    """Build deterministic textual telemetry context from sample fields."""
    reading = sample.payload_json.get("reading")
    packet_loss = sample.payload_json.get("packet_loss_rate", 0.0)
    delay_ms = sample.injected_latency_ms
    preview = sample.signal[-6:]
    return (
        f"sensor={sample.payload_json.get('sensor_id', sample.sample_id)} "
        f"reading={reading} packet_loss={packet_loss} delay_ms={delay_ms:.1f} "
        f"tail_window={preview}"
    )


class GaussianNoiseInjector(FaultInjector):
    """Adds seeded zero-mean Gaussian noise proportional to fault severity."""

    fault_type: FaultType = "gaussian_noise"

    def inject(
        self,
        sample: EvalSample,
        severity: float,
        seed: int,
        **params: Any,
    ) -> EvalSample:
        out = sample.model_copy(deep=True)
        if severity <= 0.0:
            return out

        rng = np.random.default_rng(_derive_seed(seed, out.sample_id, self.fault_type))
        max_sigma = float(params.get("max_sigma", 2.6))
        sigma = severity * max_sigma

        noisy_signal: list[float | None] = []
        for value in out.signal:
            if value is None:
                noisy_signal.append(None)
            else:
                noisy_signal.append(round(float(value + rng.normal(0.0, sigma)), 4))

        out.signal = noisy_signal
        latest_numeric = next((v for v in reversed(noisy_signal) if v is not None), None)
        if "reading" in out.payload_json or not out.corrupted_schema:
            out.payload_json["reading"] = latest_numeric
        if "readings" in out.payload_json:
            out.payload_json["readings"] = list(noisy_signal)

        if self.fault_type not in out.injected_faults:
            out.injected_faults.append(self.fault_type)
        out.metadata.setdefault("fault_details", {})[self.fault_type] = {
            "sigma": round(sigma, 4),
            "severity": severity,
        }
        out.context_text = _format_context_text(out)
        return out


class PacketDropoutInjector(FaultInjector):
    """Deterministically drops telemetry packets (sets entries to None) by severity."""

    fault_type: FaultType = "packet_dropout"

    def inject(
        self,
        sample: EvalSample,
        severity: float,
        seed: int,
        **params: Any,
    ) -> EvalSample:
        out = sample.model_copy(deep=True)
        if severity <= 0.0:
            return out

        rng = np.random.default_rng(_derive_seed(seed, out.sample_id, self.fault_type))
        max_drop_rate = float(params.get("max_drop_rate", 0.90))
        drop_prob = min(0.95, max(0.0, severity * max_drop_rate))

        dropped_indices: list[int] = []
        new_signal: list[float | None] = []
        for idx, value in enumerate(out.signal):
            if value is None or rng.random() < drop_prob:
                new_signal.append(None)
                dropped_indices.append(idx)
            else:
                new_signal.append(value)

        # Ensure high-severity dropout exercises missing tail reading deterministically.
        if severity >= 0.35 and len(new_signal) > 0 and rng.random() < severity:
            if new_signal[-1] is not None:
                new_signal[-1] = None
                if len(new_signal) - 1 not in dropped_indices:
                    dropped_indices.append(len(new_signal) - 1)

        out.signal = new_signal
        loss_rate = round(len(dropped_indices) / max(1, len(new_signal)), 4)
        out.payload_json["reading"] = new_signal[-1] if new_signal else None
        out.payload_json["readings"] = list(new_signal)
        out.payload_json["dropped_packets"] = len(dropped_indices)
        out.payload_json["packet_loss_rate"] = loss_rate

        if self.fault_type not in out.injected_faults:
            out.injected_faults.append(self.fault_type)
        out.metadata.setdefault("fault_details", {})[self.fault_type] = {
            "drop_probability": round(drop_prob, 4),
            "dropped_indices": sorted(dropped_indices),
            "packet_loss_rate": loss_rate,
        }
        out.context_text = _format_context_text(out)
        return out


class LatencySpikeInjector(FaultInjector):
    """Injects deterministic heavy-tailed network/upstream latency spikes."""

    fault_type: FaultType = "latency_spike"

    def inject(
        self,
        sample: EvalSample,
        severity: float,
        seed: int,
        **params: Any,
    ) -> EvalSample:
        out = sample.model_copy(deep=True)
        if severity <= 0.0:
            return out

        rng = np.random.default_rng(_derive_seed(seed, out.sample_id, self.fault_type))
        max_spike_ms = float(params.get("max_spike_ms", 2100.0))
        base_ms = max_spike_ms * (severity ** 1.3)
        spike_triggered = bool(rng.random() < min(1.0, 0.30 + 0.70 * severity))
        multiplier = float(rng.uniform(0.85, 1.30) if spike_triggered else rng.uniform(0.35, 0.70))
        added_ms = round(base_ms * multiplier, 2)

        out.injected_latency_ms = round(out.injected_latency_ms + added_ms, 2)
        out.payload_json["network_delay_ms"] = out.injected_latency_ms

        if self.fault_type not in out.injected_faults:
            out.injected_faults.append(self.fault_type)
        out.metadata.setdefault("fault_details", {})[self.fault_type] = {
            "added_latency_ms": added_ms,
            "spike_triggered": spike_triggered,
            "severity": severity,
        }
        out.context_text = _format_context_text(out)
        return out


class SchemaCorruptionInjector(FaultInjector):
    """Corrupts JSON keys, types, text framing, and inserts sentinel glitches."""

    fault_type: FaultType = "schema_corruption"

    def inject(
        self,
        sample: EvalSample,
        severity: float,
        seed: int,
        **params: Any,
    ) -> EvalSample:
        out = sample.model_copy(deep=True)
        if severity <= 0.0:
            return out

        rng = np.random.default_rng(_derive_seed(seed, out.sample_id, self.fault_type))
        corrupt_prob = min(1.0, 0.25 + 0.85 * severity)

        payload = deepcopy(out.payload_json)
        if rng.random() < corrupt_prob:
            out.corrupted_schema = True
            raw_reading = payload.pop("reading", None)
            alt_key = str(rng.choice(["r3ading", "val_corrupt", "raw_payload"]))
            if raw_reading is None:
                payload[alt_key] = "ERR_NONE"
            elif rng.random() < 0.65:
                payload[alt_key] = f"{raw_reading} mV!!#corrupt"
            else:
                payload[alt_key] = {"nested_bad": str(raw_reading)}

            payload.pop("schema_version", None)
            payload["corrupt_flag"] = True

            readings = payload.get("readings")
            if isinstance(readings, list) and readings:
                corrupted_readings: list[Any] = []
                for val in readings:
                    if val is not None and rng.random() < (0.20 + 0.45 * severity):
                        corrupted_readings.append(
                            str(rng.choice(["NaN_ERR", "BAD_PKT", f"{val}mV"]))
                        )
                    else:
                        corrupted_readings.append(val)
                payload["readings"] = corrupted_readings

        # At higher severities, inject unparsed sentinel spikes into the signal array.
        if severity >= 0.45 and out.signal:
            num_glitches = 1 if severity < 0.70 else 2
            glitch_indices = rng.choice(len(out.signal), size=min(num_glitches, len(out.signal)), replace=False)
            for idx in glitch_indices:
                out.signal[int(idx)] = float(rng.choice([999.0, -999.0]))

        out.payload_json = payload
        if out.corrupted_schema:
            out.context_text = (
                f"{{CORRUPT_JSON sensor={payload.get('sensor_id', out.sample_id)} "
                f"raw={payload.get('r3ading') or payload.get('val_corrupt') or payload.get('raw_payload')} "
                f"trunc=..."
            )
        else:
            out.context_text = _format_context_text(out)

        if self.fault_type not in out.injected_faults:
            out.injected_faults.append(self.fault_type)
        out.metadata.setdefault("fault_details", {})[self.fault_type] = {
            "corrupted_schema": out.corrupted_schema,
            "severity": severity,
        }
        return out


INJECTOR_REGISTRY: dict[FaultType, FaultInjector] = {
    "gaussian_noise": GaussianNoiseInjector(),
    "packet_dropout": PacketDropoutInjector(),
    "latency_spike": LatencySpikeInjector(),
    "schema_corruption": SchemaCorruptionInjector(),
}


def get_injector(fault_type: FaultType) -> FaultInjector:
    """Return the singleton deterministic FaultInjector for a fault type."""
    if fault_type not in INJECTOR_REGISTRY:
        raise ValueError(f"Unsupported fault type: {fault_type}")
    return INJECTOR_REGISTRY[fault_type]


def apply_faults(samples: list[EvalSample], faults: list[FaultConfig]) -> list[EvalSample]:
    """Apply a sequence of FaultConfig specifications cleanly to a list of samples."""
    result = [sample.model_copy(deep=True) for sample in samples]
    for fault in faults:
        injector = get_injector(fault.fault_type)
        result = [
            injector.inject(sample, severity=fault.severity, seed=fault.seed, **fault.params)
            for sample in result
        ]
    return result


def generate_eval_samples(num_samples: int, seed: int = 42, window_size: int = 16) -> list[EvalSample]:
    """Generate a balanced, deterministic synthetic sensor telemetry benchmark set."""
    rng = np.random.default_rng(_derive_seed(seed, "dataset", "evalforge"))
    samples: list[EvalSample] = []

    for idx in range(num_samples):
        is_anomaly = idx % 2 == 1
        sample_id = f"sample-{idx:03d}"

        if is_anomaly:
            # Sustained or ramp anomaly clearly separated from nominal baseline (~1.0).
            target_level = float(rng.uniform(2.65, 3.65))
            if idx % 4 == 3:
                prefix = rng.normal(1.0, 0.07, size=window_size // 3)
                excursion = rng.normal(target_level, 0.08, size=window_size - len(prefix))
                raw_wave = np.concatenate([prefix, excursion])
            else:
                raw_wave = rng.normal(target_level, 0.08, size=window_size)
            label = "anomaly"
            truth_value = round(target_level, 4)
        else:
            baseline = float(rng.uniform(0.88, 1.12))
            raw_wave = rng.normal(baseline, 0.07, size=window_size)
            label = "nominal"
            truth_value = round(baseline, 4)

        signal = [round(float(val), 4) for val in raw_wave]
        sensor_id = f"SENSOR-{idx:03d}"
        payload_json: dict[str, Any] = {
            "sensor_id": sensor_id,
            "schema_version": "v1",
            "reading": signal[-1],
            "readings": list(signal),
            "unit": "mV",
            "status": "active",
        }
        sample = EvalSample(
            sample_id=sample_id,
            signal=signal,
            ground_truth_label=label,
            ground_truth_value=truth_value,
            context_text="",
            payload_json=payload_json,
            metadata={"clean_reading": signal[-1]},
        )
        sample.context_text = _format_context_text(sample)
        samples.append(sample)

    return samples

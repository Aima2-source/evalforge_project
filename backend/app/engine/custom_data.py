"""Flexible CSV and JSON/JSONL parser for user-uploaded evaluation datasets."""

from __future__ import annotations

import csv
import io
import json
import math
from dataclasses import dataclass, field
from typing import Any, Literal

import numpy as np

from app.domain.schemas import (
    CustomSampleInput,
    EvalSample,
    ParsedDatasetResponse,
    SignalLabel,
)
from app.engine.injectors import _format_context_text

_MAX_CUSTOM_SAMPLES = 200
_DEFAULT_WINDOW_SIZE = 8

_ID_KEYS = {
    "sample_id",
    "id",
    "sensor_id",
    "name",
    "timestamp",
    "time",
    "date",
    "index",
    "idx",
}
_LABEL_KEYS = {
    "ground_truth_label",
    "label",
    "ground_truth",
    "status",
    "is_anomaly",
    "anomaly",
    "target",
    "class",
    "y",
}
_SIGNAL_KEYS = ("signal", "readings", "values", "series", "window")
_VALUE_KEYS = (
    "ground_truth_value",
    "reading",
    "value",
    "val",
    "measurement",
    "sensor_value",
    "score",
)
_ANOMALY_TOKENS = {
    "1",
    "true",
    "yes",
    "anomaly",
    "fault",
    "faulted",
    "error",
    "fail",
    "failed",
    "abnormal",
    "alert",
    "high",
}
_NOMINAL_TOKENS = {
    "0",
    "false",
    "no",
    "nominal",
    "normal",
    "ok",
    "pass",
    "passed",
    "healthy",
    "clean",
    "low",
}


@dataclass(slots=True)
class _RawRecord:
    sample_id: str | None
    signal: list[float | None]
    label: SignalLabel | None
    value: float | None
    payload_json: dict[str, Any] = field(default_factory=dict)
    metadata: dict[str, Any] = field(default_factory=dict)


def _parse_float_token(value: Any) -> float | None:
    if value is None or isinstance(value, bool):
        return None
    if isinstance(value, (int, float)):
        num = float(value)
        return round(num, 4) if math.isfinite(num) else None
    if isinstance(value, str):
        cleaned = value.strip()
        if not cleaned or cleaned.lower() in {"nan", "na", "null", "none", "err", "-"}:
            return None
        try:
            num = float(cleaned)
        except ValueError:
            return None
        return round(num, 4) if math.isfinite(num) else None
    return None


def _parse_label_token(value: Any) -> SignalLabel | None:
    if isinstance(value, bool):
        return "anomaly" if value else "nominal"
    if isinstance(value, (int, float)):
        if not math.isfinite(float(value)):
            return None
        return "anomaly" if float(value) >= 1.0 else "nominal"
    if isinstance(value, str):
        token = value.strip().lower()
        if token in _ANOMALY_TOKENS:
            return "anomaly"
        if token in _NOMINAL_TOKENS:
            return "nominal"
    return None


def _latest_numeric(signal: list[float | None]) -> float | None:
    return next((v for v in reversed(signal) if v is not None), None)


def _chunk_scalar_series(
    points: list[tuple[str | None, float | None, SignalLabel | None, dict[str, Any]]],
    window_size: int = _DEFAULT_WINDOW_SIZE,
) -> list[_RawRecord]:
    """Build sliding evaluation windows from scalar time-series rows."""
    records: list[_RawRecord] = []
    for idx, (sample_id, val, label, row_payload) in enumerate(points):
        start = max(0, idx - window_size + 1)
        window_vals = [points[j][1] for j in range(start, idx + 1)]
        if len(window_vals) < 3:
            pad_val = val if val is not None else _latest_numeric(window_vals)
            while len(window_vals) < 3:
                window_vals.insert(0, pad_val)
        records.append(
            _RawRecord(
                sample_id=sample_id or f"row-{idx + 1:03d}",
                signal=window_vals,
                label=label,
                value=val if val is not None else _latest_numeric(window_vals),
                payload_json=row_payload,
            )
        )
    return records


def _extract_from_json_object(obj: dict[str, Any], idx: int) -> tuple[
    str | None,
    list[float | None] | None,
    float | None,
    SignalLabel | None,
    dict[str, Any],
]:
    lowered_map = {str(k).strip().lower(): (k, v) for k, v in obj.items()}

    sample_id: str | None = None
    for key in ("sample_id", "sensor_id", "id", "name", "timestamp", "time"):
        if key in lowered_map and lowered_map[key][1] is not None:
            sample_id = str(lowered_map[key][1]).strip() or None
            if sample_id:
                break

    label: SignalLabel | None = None
    for key in ("ground_truth_label", "label", "ground_truth", "status", "is_anomaly", "anomaly", "target", "class", "y"):
        if key in lowered_map:
            parsed_label = _parse_label_token(lowered_map[key][1])
            if parsed_label is not None:
                label = parsed_label
                break

    signal: list[float | None] | None = None
    for key in _SIGNAL_KEYS:
        if key in lowered_map and isinstance(lowered_map[key][1], list):
            parsed_list = [_parse_float_token(x) for x in lowered_map[key][1]]
            if any(x is not None for x in parsed_list):
                signal = parsed_list
                break

    scalar_val: float | None = None
    for key in _VALUE_KEYS:
        if key in lowered_map:
            parsed_val = _parse_float_token(lowered_map[key][1])
            if parsed_val is not None:
                scalar_val = parsed_val
                break

    if scalar_val is None and signal is None:
        for norm_key, (_, raw_val) in lowered_map.items():
            if norm_key in _ID_KEYS or norm_key in _LABEL_KEYS:
                continue
            parsed_val = _parse_float_token(raw_val)
            if parsed_val is not None:
                scalar_val = parsed_val
                break

    if scalar_val is None and signal is not None:
        scalar_val = _latest_numeric(signal)

    payload = dict(obj)
    payload.setdefault("sensor_id", sample_id or f"custom-{idx + 1:03d}")
    return sample_id, signal, scalar_val, label, payload


def _records_from_json_items(items: list[Any]) -> tuple[list[_RawRecord], str]:
    if not items:
        raise ValueError("JSON array contains no items.")

    if all(_parse_float_token(x) is not None or x is None for x in items):
        scalar_points = [
            (f"pt-{idx + 1:03d}", _parse_float_token(val), None, {"reading": _parse_float_token(val)})
            for idx, val in enumerate(items)
        ]
        if not any(pt[1] is not None for pt in scalar_points):
            raise ValueError("JSON array contains no valid numeric values.")
        return _chunk_scalar_series(scalar_points), "numeric array -> sliding telemetry windows"

    dict_items = [item for item in items if isinstance(item, dict)]
    if not dict_items:
        raise ValueError("JSON items must be objects or numbers.")

    # Check whether items already include multi-point signal arrays or scalar points.
    extracted = [_extract_from_json_object(obj, idx) for idx, obj in enumerate(dict_items)]
    has_signal_arrays = any(sig is not None for _, sig, _, _, _ in extracted)

    if has_signal_arrays:
        records: list[_RawRecord] = []
        for idx, (sample_id, sig, val, label, payload) in enumerate(extracted):
            resolved_sig = sig if sig is not None else ([val, val, val] if val is not None else None)
            if resolved_sig is None or not any(x is not None for x in resolved_sig):
                continue
            resolved_val = val if val is not None else _latest_numeric(resolved_sig)
            records.append(
                _RawRecord(
                    sample_id=sample_id or f"json-{idx + 1:03d}",
                    signal=resolved_sig,
                    label=label,
                    value=resolved_val,
                    payload_json=payload,
                )
            )
        if not records:
            raise ValueError("No valid signal arrays or numeric readings found in JSON objects.")
        return records, "JSON records with signal arrays"

    scalar_points: list[tuple[str | None, float | None, SignalLabel | None, dict[str, Any]]] = []
    for idx, (sample_id, _, val, label, payload) in enumerate(extracted):
        if val is None:
            continue
        scalar_points.append((sample_id or f"json-{idx + 1:03d}", val, label, payload))

    if not scalar_points:
        raise ValueError("No numeric columns/values found inside JSON records.")
    return _chunk_scalar_series(scalar_points), "JSON scalar records -> sliding telemetry windows"


def _parse_json_content(
    content: str,
    is_jsonl_hint: bool,
) -> tuple[list[_RawRecord], Literal["json", "jsonl"], str]:
    stripped = content.strip()
    if is_jsonl_hint or ("\n" in stripped and not stripped.startswith(("[", "{"))):
        pass

    if not is_jsonl_hint:
        try:
            parsed = json.loads(stripped)
            if isinstance(parsed, list):
                records, schema = _records_from_json_items(parsed)
                return records, "json", schema
            if isinstance(parsed, dict):
                # Check common wrapper keys first
                for wrapper_key in ("samples", "data", "records", "rows", "items"):
                    if isinstance(parsed.get(wrapper_key), list):
                        records, schema = _records_from_json_items(parsed[wrapper_key])
                        return records, "json", f"JSON.{wrapper_key} -> {schema}"
                # Single exported EvalForge report support if user re-tests sample_results
                if isinstance(parsed.get("faulted_run"), dict):
                    metrics = parsed["faulted_run"].get("candidate_metrics") or []
                    if metrics and isinstance(metrics[0], dict) and isinstance(metrics[0].get("sample_results"), list):
                        raise ValueError(
                            "This file is an EvalForge report summary; upload raw CSV or JSON sample data instead."
                        )
                records, schema = _records_from_json_items([parsed])
                return records, "json", f"single JSON object -> {schema}"
        except json.JSONDecodeError:
            pass

    # Fallback: try newline-delimited JSONL
    lines = [line.strip() for line in stripped.splitlines() if line.strip()]
    jsonl_items: list[Any] = []
    for line in lines:
        try:
            jsonl_items.append(json.loads(line))
        except json.JSONDecodeError as exc:
            raise ValueError(f"Invalid JSON/JSONL format: {exc.msg}") from exc
    records, schema = _records_from_json_items(jsonl_items)
    return records, "jsonl", f"JSONL lines -> {schema}"


def _detect_csv_delimiter(sample_text: str) -> str:
    try:
        dialect = csv.Sniffer().sniff(sample_text[:4096], delimiters=",;\t|")
        return dialect.delimiter
    except csv.Error:
        return ","


def _parse_csv_content(content: str) -> tuple[list[_RawRecord], str]:
    delimiter = _detect_csv_delimiter(content)
    rows = [
        row
        for row in csv.reader(io.StringIO(content), delimiter=delimiter)
        if any(cell.strip() for cell in row)
    ]
    if not rows:
        raise ValueError("CSV file contains no non-empty rows.")

    first_row = [cell.strip() for cell in rows[0]]
    first_row_numeric_count = sum(1 for cell in first_row if _parse_float_token(cell) is not None)
    has_header = len(rows) > 1 and first_row_numeric_count < len(first_row)

    headers = first_row if has_header else [f"col_{i}" for i in range(max(len(r) for r in rows))]
    data_rows = rows[1:] if has_header else rows

    id_col_idx: int | None = None
    label_col_idx: int | None = None
    numeric_col_indices: list[int] = []

    if has_header:
        for idx, h in enumerate(headers):
            low = h.lower()
            if label_col_idx is None and low in _LABEL_KEYS:
                label_col_idx = idx
            elif id_col_idx is None and low in _ID_KEYS:
                id_col_idx = idx
            else:
                # Inspect sample values across first 10 rows to confirm numeric column
                col_vals = [
                    r[idx].strip()
                    for r in data_rows[:10]
                    if idx < len(r) and r[idx].strip()
                ]
                if col_vals and any(_parse_float_token(v) is not None for v in col_vals):
                    numeric_col_indices.append(idx)
    else:
        max_cols = max(len(r) for r in data_rows)
        for idx in range(max_cols):
            col_vals = [r[idx].strip() for r in data_rows[:10] if idx < len(r) and r[idx].strip()]
            if any(_parse_float_token(v) is not None for v in col_vals):
                numeric_col_indices.append(idx)
            elif label_col_idx is None and any(_parse_label_token(v) is not None for v in col_vals):
                label_col_idx = idx

    if not numeric_col_indices:
        raise ValueError(
            "No numeric reading columns found in CSV. Include numeric telemetry values (e.g. reading, voltage, or series columns)."
        )

    # Multi-column waveform CSV (each row has >= 3 numeric columns -> one signal window per row)
    if len(numeric_col_indices) >= 3:
        records: list[_RawRecord] = []
        for row_idx, row in enumerate(data_rows):
            signal = [
                _parse_float_token(row[c]) if c < len(row) else None
                for c in numeric_col_indices
            ]
            if not any(v is not None for v in signal):
                continue
            sample_id = (
                row[id_col_idx].strip()
                if id_col_idx is not None and id_col_idx < len(row) and row[id_col_idx].strip()
                else f"csv-{row_idx + 1:03d}"
            )
            label = (
                _parse_label_token(row[label_col_idx])
                if label_col_idx is not None and label_col_idx < len(row)
                else None
            )
            payload = {
                headers[i] if i < len(headers) else f"col_{i}": row[i].strip()
                for i in range(len(row))
            }
            payload.setdefault("sensor_id", sample_id)
            records.append(
                _RawRecord(
                    sample_id=sample_id,
                    signal=signal,
                    label=label,
                    value=_latest_numeric(signal),
                    payload_json=payload,
                )
            )
        if not records:
            raise ValueError("CSV rows contained no usable numeric signals.")
        return records, f"CSV multi-column waveform ({len(numeric_col_indices)} points/row)"

    # Scalar time-series CSV (1 or 2 numeric columns: build rolling windows over primary column)
    primary_col = numeric_col_indices[0]
    if has_header:
        for idx in numeric_col_indices:
            if headers[idx].lower() in _VALUE_KEYS or headers[idx].lower() in {"signal", "temp", "voltage"}:
                primary_col = idx
                break

    scalar_points: list[tuple[str | None, float | None, SignalLabel | None, dict[str, Any]]] = []
    for row_idx, row in enumerate(data_rows):
        val = _parse_float_token(row[primary_col]) if primary_col < len(row) else None
        if val is None:
            continue
        sample_id = (
            row[id_col_idx].strip()
            if id_col_idx is not None and id_col_idx < len(row) and row[id_col_idx].strip()
            else f"csv-{row_idx + 1:03d}"
        )
        label = (
            _parse_label_token(row[label_col_idx])
            if label_col_idx is not None and label_col_idx < len(row)
            else None
        )
        payload = {
            headers[i] if i < len(headers) else f"col_{i}": row[i].strip()
            for i in range(len(row))
        }
        payload.setdefault("sensor_id", sample_id)
        scalar_points.append((sample_id, val, label, payload))

    if not scalar_points:
        raise ValueError("CSV column contained no valid numeric readings.")

    primary_name = headers[primary_col] if primary_col < len(headers) else f"col_{primary_col}"
    return (
        _chunk_scalar_series(scalar_points),
        f"CSV time-series column '{primary_name}' -> sliding telemetry windows",
    )


def _infer_and_normalize(records: list[_RawRecord]) -> tuple[bool, list[str]]:
    """Infer missing labels via robust MAD statistics and align non-EvalForge scales cleanly."""
    notes: list[str] = []
    target_vals = [
        rec.value if rec.value is not None else _latest_numeric(rec.signal)
        for rec in records
    ]
    finite_targets = [v for v in target_vals if v is not None]
    if not finite_targets:
        raise ValueError("Dataset contains no finite numeric measurements.")

    arr = np.array(finite_targets, dtype=float)
    nominal_vals = [
        val
        for rec, val in zip(records, target_vals)
        if rec.label == "nominal" and val is not None
    ]
    baseline = float(np.median(nominal_vals)) if nominal_vals else float(np.median(arr))
    mad = float(np.median(np.abs(arr - baseline)))
    robust_sigma = max(0.05, 1.4826 * mad)

    inferred_count = 0
    is_native_scale = 0.45 <= baseline <= 1.80 and float(np.max(np.abs(arr))) <= 25.0
    threshold = 0.80 if is_native_scale else max(2.8 * robust_sigma, 0.08 * max(1.0, abs(baseline)))

    for rec, val in zip(records, target_vals):
        if rec.value is None:
            rec.value = val
        if rec.label is None:
            inferred_count += 1
            rec.label = (
                "anomaly"
                if val is not None and abs(val - baseline) > threshold
                else "nominal"
            )

    if inferred_count > 0:
        notes.append(
            f"Auto-inferred {inferred_count} nominal/anomaly labels from baseline={baseline:.3f}."
        )

    # Keep exact raw numbers if dataset is already within EvalForge's 1.0 mV scale.
    all_points = [v for rec in records for v in rec.signal if v is not None]
    max_abs_all = max((abs(v) for v in all_points), default=abs(baseline))
    if 0.45 <= baseline <= 1.80 and max_abs_all <= 25.0:
        for rec in records:
            rec.metadata.setdefault("raw_reading", rec.value)
        return False, notes

    # Affine-scale arbitrary numeric ranges (e.g. Celsius, %, 0..1000) into 1.0 mV telemetry scale.
    anom_vals = [
        rec.value
        for rec in records
        if rec.label == "anomaly" and rec.value is not None
    ]
    max_dev = max((abs(v - baseline) for v in all_points), default=1.0)
    if anom_vals:
        anom_dev = float(np.median([abs(v - baseline) for v in anom_vals]))
        scale = min(15.0 / max(max_dev, 1e-6), 2.1 / max(anom_dev, 1e-6))
    else:
        scale = min(1.0, 0.45 / max(max_dev, 1e-6))

    for rec in records:
        raw_val = rec.value
        rec.metadata["raw_reading"] = raw_val
        rec.metadata["scale_offset"] = round(baseline, 4)
        rec.metadata["scale_factor"] = round(scale, 6)
        rec.signal = [
            round(1.0 + (v - baseline) * scale, 4) if v is not None else None
            for v in rec.signal
        ]
        if rec.value is not None:
            rec.value = round(1.0 + (rec.value - baseline) * scale, 4)

    notes.append(
        f"Auto-scaled values around baseline={baseline:.3f} -> 1.0 mV (factor={scale:.4f}) so Kalman/LLM pipelines evaluate accurately."
    )
    return True, notes


def parse_uploaded_dataset(filename: str, content: str) -> ParsedDatasetResponse:
    """Auto-detect CSV or JSON/JSONL content and normalize into EvalForge samples."""
    cleaned = content.lstrip("\ufeff").strip()
    if not cleaned:
        raise ValueError("Uploaded file is empty.")

    low_name = filename.strip().lower()
    looks_json = low_name.endswith((".json", ".jsonl", ".ndjson")) or cleaned.startswith(("[", "{"))

    if looks_json:
        records, fmt, schema_desc = _parse_json_content(
            cleaned,
            is_jsonl_hint=low_name.endswith((".jsonl", ".ndjson")),
        )
    else:
        records, schema_desc = _parse_csv_content(cleaned)
        fmt = "csv"

    notes: list[str] = []
    if len(records) > _MAX_CUSTOM_SAMPLES:
        notes.append(
            f"Dataset truncated from {len(records)} to {_MAX_CUSTOM_SAMPLES} samples (per-run limit)."
        )
        records = records[:_MAX_CUSTOM_SAMPLES]

    normalized, infer_notes = _infer_and_normalize(records)
    notes.extend(infer_notes)

    custom_samples: list[CustomSampleInput] = []
    nominal_count = 0
    anomaly_count = 0
    for idx, rec in enumerate(records):
        label = rec.label or "nominal"
        if label == "anomaly":
            anomaly_count += 1
        else:
            nominal_count += 1
        custom_samples.append(
            CustomSampleInput(
                sample_id=rec.sample_id or f"custom-{idx + 1:03d}",
                signal=rec.signal,
                ground_truth_label=label,
                ground_truth_value=rec.value if rec.value is not None else _latest_numeric(rec.signal),
                payload_json=rec.payload_json,
                metadata=rec.metadata,
            )
        )

    return ParsedDatasetResponse(
        filename=filename,
        detected_format=fmt,
        detected_schema=schema_desc,
        sample_count=len(custom_samples),
        nominal_count=nominal_count,
        anomaly_count=anomaly_count,
        normalized=normalized,
        notes=notes,
        samples=custom_samples,
    )


def custom_inputs_to_eval_samples(
    items: list[CustomSampleInput],
    dataset_name: str | None = None,
) -> list[EvalSample]:
    """Convert CustomSampleInput payloads into full EvalSample objects."""
    eval_samples: list[EvalSample] = []
    for idx, item in enumerate(items):
        sample_id = item.sample_id or f"custom-{idx + 1:03d}"
        latest = _latest_numeric(item.signal)
        truth_val = (
            float(item.ground_truth_value)
            if item.ground_truth_value is not None
            else (latest if latest is not None else 1.0)
        )
        label: SignalLabel = item.ground_truth_label or (
            "anomaly" if abs(truth_val - 1.0) > 0.80 else "nominal"
        )

        payload_json = dict(item.payload_json)
        payload_json.setdefault("sensor_id", sample_id)
        payload_json.setdefault("schema_version", "custom-v1")
        # Keep numeric reading/readings consistent with the signal passed to fault injectors.
        payload_json["reading"] = latest if latest is not None else truth_val
        payload_json["readings"] = list(item.signal)
        payload_json.setdefault("unit", "mV")

        meta = dict(item.metadata)
        meta.setdefault("clean_reading", payload_json["reading"])
        if dataset_name:
            meta["dataset_name"] = dataset_name

        sample = EvalSample(
            sample_id=sample_id,
            signal=list(item.signal),
            ground_truth_label=label,
            ground_truth_value=round(truth_val, 4),
            context_text=item.context_text or "",
            payload_json=payload_json,
            metadata=meta,
        )
        if not sample.context_text:
            sample.context_text = _format_context_text(sample)
        eval_samples.append(sample)

    return eval_samples

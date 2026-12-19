"""Unit and API tests for custom CSV/JSON dataset auto-detection and evaluation."""

from fastapi.testclient import TestClient

from app.config import Settings
from app.engine.custom_data import parse_uploaded_dataset
from app.main import create_app


def _make_client() -> TestClient:
    app = create_app(settings=Settings(openrouter_api_key="your_key_here"))
    return TestClient(app)


def test_parse_csv_time_series_with_labels_and_scale_normalization() -> None:
    csv_text = "\n".join(
        [
            "timestamp,temp_c,status",
            "t1,24.1,normal",
            "t2,24.3,normal",
            "t3,24.0,normal",
            "t4,24.2,normal",
            "t5,49.5,anomaly",
            "t6,51.0,anomaly",
        ]
    )
    parsed = parse_uploaded_dataset("factory_temps.csv", csv_text)
    assert parsed.detected_format == "csv"
    assert parsed.sample_count == 6
    assert parsed.nominal_count == 4
    assert parsed.anomaly_count == 2
    assert parsed.normalized is True
    assert abs((parsed.samples[0].ground_truth_value or 0.0) - 1.0) < 0.25
    assert (parsed.samples[-1].ground_truth_value or 0.0) > 2.0


def test_parse_csv_multi_column_waveform_and_auto_labels() -> None:
    csv_text = "\n".join(
        [
            "1.01,0.98,1.02,0.99",
            "0.99,1.00,1.03,0.97",
            "1.02,0.97,1.01,1.00",
            "1.01,1.02,2.95,3.12",
        ]
    )
    parsed = parse_uploaded_dataset("waveforms.csv", csv_text)
    assert parsed.detected_format == "csv"
    assert parsed.sample_count == 4
    assert parsed.normalized is False
    assert parsed.samples[0].ground_truth_label == "nominal"
    assert parsed.samples[-1].ground_truth_label == "anomaly"


def test_parse_json_and_jsonl_variants() -> None:
    json_payload = """
    {
      "samples": [
        {"sample_id": "s-1", "signal": [1.0, 0.99, 1.02, 1.01], "label": "nominal"},
        {"sample_id": "s-2", "signal": [1.0, 1.03, 2.90, 3.15], "label": "anomaly"}
      ]
    }
    """
    parsed_json = parse_uploaded_dataset("custom.json", json_payload)
    assert parsed_json.detected_format == "json"
    assert parsed_json.sample_count == 2
    assert parsed_json.nominal_count == 1
    assert parsed_json.anomaly_count == 1

    jsonl_payload = "\n".join(
        [
            '{"id": "a1", "reading": 1.01, "is_anomaly": false}',
            '{"id": "a2", "reading": 0.98, "is_anomaly": false}',
            '{"id": "a3", "reading": 3.20, "is_anomaly": true}',
        ]
    )
    parsed_jsonl = parse_uploaded_dataset("stream.jsonl", jsonl_payload)
    assert parsed_jsonl.detected_format == "jsonl"
    assert parsed_jsonl.sample_count == 3
    assert parsed_jsonl.samples[2].ground_truth_label == "anomaly"


def test_parse_evaluate_and_sweep_endpoints_with_custom_file() -> None:
    client = _make_client()
    csv_text = "\n".join(
        [
            "id,reading,label",
            "r1,1.01,nominal",
            "r2,0.98,nominal",
            "r3,1.03,nominal",
            "r4,3.10,anomaly",
            "r5,3.25,anomaly",
            "r6,2.95,anomaly",
        ]
    )

    parse_res = client.post(
        "/api/v1/datasets/parse",
        json={"filename": "sensor_test.csv", "content": csv_text},
    )
    assert parse_res.status_code == 200
    parsed = parse_res.json()
    assert parsed["sample_count"] == 6

    eval_res = client.post(
        "/api/v1/evaluate",
        json={
            "candidate_ids": ["kalman-dsp-chain", "raw-threshold-baseline"],
            "faults": [{"fault_type": "gaussian_noise", "severity": 0.35, "seed": 42, "params": {}}],
            "num_samples": 12,
            "seed": 42,
            "custom_samples": parsed["samples"],
            "dataset_name": parsed["filename"],
        },
    )
    assert eval_res.status_code == 200
    eval_body = eval_res.json()
    assert eval_body["num_samples"] == 6
    assert eval_body["metadata"]["dataset_source"] == "sensor_test.csv"
    assert eval_body["candidate_metrics"][0]["sample_results"][0]["sample_id"] == "r1"

    sweep_res = client.post(
        "/api/v1/sweep",
        json={
            "candidate_ids": ["kalman-dsp-chain"],
            "fault_types": ["gaussian_noise"],
            "severities": [0.0, 0.4],
            "num_samples": 10,
            "seed": 42,
            "custom_samples": parsed["samples"],
            "dataset_name": parsed["filename"],
        },
    )
    assert sweep_res.status_code == 200
    sweep_body = sweep_res.json()
    assert sweep_body["metadata"]["num_samples"] == 6
    assert sweep_body["metadata"]["dataset_source"] == "sensor_test.csv"


def test_parse_endpoint_rejects_unusable_file() -> None:
    client = _make_client()
    res = client.post(
        "/api/v1/datasets/parse",
        json={"filename": "empty.csv", "content": "col_a,col_b\nfoo,bar\nbaz,qux"},
    )
    assert res.status_code == 400
    assert "No numeric" in res.json()["detail"]

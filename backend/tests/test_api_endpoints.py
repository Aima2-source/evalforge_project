"""API integration tests for FastAPI v1 endpoints and CORS headers."""

from fastapi.testclient import TestClient

from app.config import Settings
from app.main import create_app


def _make_client() -> TestClient:
    app = create_app(settings=Settings(openrouter_api_key="your_key_here"))
    return TestClient(app)


def test_health_and_cors_headers() -> None:
    client = _make_client()

    res_v1 = client.get("/api/v1/health", headers={"Origin": "http://localhost:3000"})
    assert res_v1.status_code == 200
    body = res_v1.json()
    assert body["status"] == "ok"
    assert body["registered_candidates"] == 5
    assert body["openrouter_configured"] is False
    assert res_v1.headers.get("access-control-allow-origin") == "http://localhost:3000"

    vercel_origin = "https://evalforge-frontend-zeta.vercel.app"
    res_vercel = client.get("/api/v1/health", headers={"Origin": vercel_origin})
    assert res_vercel.status_code == 200
    assert res_vercel.headers.get("access-control-allow-origin") == vercel_origin

    preflight = client.options(
        "/api/v1/evaluate",
        headers={
            "Origin": vercel_origin,
            "Access-Control-Request-Method": "POST",
        },
    )
    assert preflight.status_code == 200
    assert preflight.headers.get("access-control-allow-origin") == vercel_origin

    res_root = client.get("/health")
    assert res_root.status_code == 200
    assert res_root.json()["status"] == "ok"


def test_candidates_and_presets_endpoints() -> None:
    client = _make_client()

    cand_res = client.get("/api/v1/candidates")
    assert cand_res.status_code == 200
    cand_ids = [c["candidate_id"] for c in cand_res.json()]
    assert cand_ids == [
        "kalman-dsp-chain",
        "raw-threshold-baseline",
        "openrouter-llama-3.2-3b",
        "openrouter-qwen-2.5-7b",
        "hybrid-guarded-pipeline",
    ]

    presets_res = client.get("/api/v1/presets")
    assert presets_res.status_code == 200
    presets = presets_res.json()
    assert len(presets) >= 3
    assert any(p["preset_id"] == "noisy-edge-sensor" for p in presets)


def test_evaluate_runs_and_ci_gate_workflow() -> None:
    client = _make_client()

    eval_res = client.post(
        "/api/v1/evaluate",
        json={
            "num_samples": 10,
            "seed": 42,
            "preset_id": "noisy-edge-sensor",
        },
    )
    assert eval_res.status_code == 200
    eval_body = eval_res.json()
    run_id = eval_body["run_id"]
    assert len(eval_body["candidate_metrics"]) == 5
    assert len(eval_body["pareto_frontier"]) == 5

    runs_res = client.get("/api/v1/runs")
    assert runs_res.status_code == 200
    assert any(item["run_id"] == run_id for item in runs_res.json())

    single_run_res = client.get(f"/api/v1/runs/{run_id}")
    assert single_run_res.status_code == 200
    assert single_run_res.json()["run_id"] == run_id

    gate_pass = client.post(
        f"/api/v1/runs/{run_id}/ci-gate",
        json={
            "candidate_id": "hybrid-guarded-pipeline",
            "min_accuracy": 0.70,
            "min_fault_survival_rate": 0.85,
            "max_p95_latency_ms": 1500.0,
        },
    )
    assert gate_pass.status_code == 200
    assert gate_pass.json()["passed"] is True

    gate_fail = client.get(
        f"/api/v1/runs/{run_id}/ci-gate",
        params={
            "candidate_id": "raw-threshold-baseline",
            "min_accuracy": 0.99,
            "min_fault_survival_rate": 0.99,
            "max_p95_latency_ms": 1.0,
        },
    )
    assert gate_fail.status_code == 200
    assert gate_fail.json()["passed"] is False


def test_sweep_endpoint_and_error_handling() -> None:
    client = _make_client()

    sweep_res = client.post(
        "/api/v1/sweep",
        json={
            "fault_types": ["latency_spike"],
            "num_samples": 8,
            "seed": 42,
        },
    )
    assert sweep_res.status_code == 200
    body = sweep_res.json()
    assert body["severities"] == [0.0, 0.15, 0.35, 0.60, 0.80]
    assert len(body["points"]) == 5
    assert len(body["breaking_points"]) == 5

    bad_eval = client.post(
        "/api/v1/evaluate",
        json={"candidate_ids": ["non-existent-candidate"]},
    )
    assert bad_eval.status_code == 400

    missing_run = client.post("/api/v1/runs/missing-id/ci-gate")
    assert missing_run.status_code == 404


def test_stateless_ci_gate_accepts_inline_run_data_on_cold_worker() -> None:
    producer_client = _make_client()
    eval_res = producer_client.post(
        "/api/v1/evaluate",
        json={"num_samples": 6, "seed": 42, "preset_id": "noisy-edge-sensor"},
    )
    assert eval_res.status_code == 200
    eval_body = eval_res.json()

    # Simulate Vercel routing the CI-gate request to a second fresh serverless container.
    fresh_worker_client = _make_client()
    stateless_gate = fresh_worker_client.post(
        f"/api/v1/runs/{eval_body['run_id']}/ci-gate",
        json={
            "candidate_id": "kalman-dsp-chain",
            "min_accuracy": 0.70,
            "min_fault_survival_rate": 0.80,
            "max_p95_latency_ms": 1500.0,
            "run_data": eval_body,
        },
    )
    assert stateless_gate.status_code == 200
    assert stateless_gate.json()["run_id"] == eval_body["run_id"]
    assert stateless_gate.json()["passed"] is True

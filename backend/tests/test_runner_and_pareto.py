"""Tests for candidate registry, OpenRouter client fallback, runner, and Pareto frontier."""

import asyncio
import json

import httpx

from app.adapters.openrouter_client import OpenRouterClient
from app.config import Settings
from app.domain.schemas import (
    CandidateMetrics,
    EvalRequest,
    FaultConfig,
    SweepRequest,
)
from app.engine.injectors import generate_eval_samples
from app.engine.pareto import compute_pareto_frontier
from app.engine.registry import build_default_registry
from app.engine.runner import EvalRunner
from app.storage.run_store import RunStore


def test_registry_contains_all_five_required_candidates() -> None:
    registry = build_default_registry(Settings(openrouter_api_key=""))
    ids = [info.candidate_id for info in registry.list_infos()]
    assert ids == [
        "kalman-dsp-chain",
        "raw-threshold-baseline",
        "openrouter-llama-3.2-3b",
        "openrouter-qwen-2.5-7b",
        "hybrid-guarded-pipeline",
    ]


def test_openrouter_simulated_fallback_when_key_missing_or_placeholder() -> None:
    sample = generate_eval_samples(num_samples=1, seed=5)[0]

    for api_key in ("", "your_key_here"):
        client = OpenRouterClient(settings=Settings(openrouter_api_key=api_key))
        result = asyncio.run(
            client.classify_telemetry(
                sample=sample,
                model="meta-llama/llama-3.2-3b-instruct:free",
            )
        )
        assert result.mode == "simulated_fallback"
        assert result.metadata["mode"] == "simulated_fallback"
        assert result.predicted_label in {"nominal", "anomaly"}


def test_openrouter_live_and_rate_limit_fallback_with_mock_transport() -> None:
    sample = generate_eval_samples(num_samples=2, seed=9)[1]  # anomaly sample
    captured_urls: list[str] = []

    def ok_handler(request: httpx.Request) -> httpx.Response:
        captured_urls.append(str(request.url))
        return httpx.Response(
            200,
            json={
                "choices": [
                    {
                        "message": {
                            "content": json.dumps(
                                {
                                    "label": "anomaly",
                                    "estimated_value": 3.1,
                                    "confidence": 0.92,
                                }
                            )
                        }
                    }
                ],
                "usage": {"total_tokens": 42},
            },
        )

    live_client = OpenRouterClient(
        settings=Settings(openrouter_api_key="sk-test-valid"),
        transport=httpx.MockTransport(ok_handler),
    )
    live_res = asyncio.run(
        live_client.classify_telemetry(
            sample=sample,
            model="qwen/qwen-2.5-7b-instruct:free",
        )
    )
    assert captured_urls == ["https://openrouter.ai/api/v1/chat/completions"]
    assert live_res.mode == "live"
    assert live_res.metadata["mode"] == "live"
    assert live_res.predicted_label == "anomaly"

    def rate_limit_handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(429, json={"error": "rate limit exceeded"})

    rl_client = OpenRouterClient(
        settings=Settings(openrouter_api_key="sk-test-valid"),
        transport=httpx.MockTransport(rate_limit_handler),
    )
    rl_res = asyncio.run(
        rl_client.classify_telemetry(
            sample=sample,
            model="qwen/qwen-2.5-7b-instruct:free",
        )
    )
    assert rl_res.mode == "simulated_fallback"
    assert rl_res.metadata["mode"] == "simulated_fallback"
    assert rl_res.metadata["fallback_reason"] == "rate_limited_429"


def test_pareto_frontier_dominance_logic() -> None:
    a = CandidateMetrics(
        candidate_id="a",
        candidate_name="A",
        kind="dsp",
        total_samples=10,
        accuracy=0.95,
        fault_survival_rate=1.0,
        p50_latency_ms=1.5,
        p95_latency_ms=2.0,
        mean_latency_ms=1.6,
    )
    b = CandidateMetrics(
        candidate_id="b",
        candidate_name="B (Dominated by A)",
        kind="llm",
        total_samples=10,
        accuracy=0.85,
        fault_survival_rate=0.80,
        p50_latency_ms=200.0,
        p95_latency_ms=300.0,
        mean_latency_ms=210.0,
    )
    c = CandidateMetrics(
        candidate_id="c",
        candidate_name="C (Higher accuracy, higher latency)",
        kind="hybrid",
        total_samples=10,
        accuracy=0.99,
        fault_survival_rate=1.0,
        p50_latency_ms=12.0,
        p95_latency_ms=40.0,
        mean_latency_ms=18.0,
    )

    frontier = compute_pareto_frontier([a, b, c])
    by_id = {p.candidate_id: p for p in frontier}

    assert by_id["a"].is_pareto_optimal is True
    assert by_id["c"].is_pareto_optimal is True
    assert by_id["b"].is_pareto_optimal is False
    assert "a" in by_id["b"].dominated_by
    assert "c" in by_id["b"].dominated_by


def test_runner_evaluation_stage_metrics_and_resilience() -> None:
    registry = build_default_registry(Settings(openrouter_api_key="your_key_here"))
    store = RunStore()
    runner = EvalRunner(registry=registry, run_store=store)

    req = EvalRequest(
        num_samples=16,
        seed=42,
        faults=[
            FaultConfig(fault_type="gaussian_noise", severity=0.45, seed=42),
            FaultConfig(fault_type="schema_corruption", severity=0.60, seed=42),
        ],
    )
    result = asyncio.run(runner.run_evaluation(req))

    assert len(result.candidate_metrics) == 5
    assert store.get(result.run_id) is not None
    assert result.recommended_candidate_id is not None

    by_id = {m.candidate_id: m for m in result.candidate_metrics}
    for cid, metric in by_id.items():
        assert metric.total_samples == 16
        assert metric.p95_latency_ms >= metric.p50_latency_ms
        assert len(metric.stage_breakdown_ms) >= 2
        assert all(len(s.stage_metrics) >= 2 for s in metric.sample_results)
        if cid.startswith("openrouter-"):
            assert metric.dominant_mode == "simulated_fallback"
            assert all(s.metadata["mode"] == "simulated_fallback" for s in metric.sample_results)

    assert by_id["hybrid-guarded-pipeline"].fault_survival_rate > by_id["raw-threshold-baseline"].fault_survival_rate
    assert by_id["kalman-dsp-chain"].accuracy > by_id["raw-threshold-baseline"].accuracy


def test_runner_stress_sweep_default_severities_and_breaking_points() -> None:
    registry = build_default_registry(Settings(openrouter_api_key=""))
    runner = EvalRunner(registry=registry, run_store=RunStore())

    sweep_req = SweepRequest(
        fault_types=["gaussian_noise", "packet_dropout"],
        num_samples=12,
        seed=42,
    )
    sweep_res = asyncio.run(runner.run_sweep(sweep_req))

    assert sweep_res.severities == [0.0, 0.15, 0.35, 0.60, 0.80]
    assert len(sweep_res.points) == 5
    assert len(sweep_res.breaking_points) == 5
    assert len(sweep_res.overall_pareto_frontier) == 5

    bp_map = {bp.candidate_id: bp for bp in sweep_res.breaking_points}
    raw_bp = bp_map["raw-threshold-baseline"]
    hybrid_bp = bp_map["hybrid-guarded-pipeline"]
    assert raw_bp.breaking_severity is not None
    assert hybrid_bp.max_survivable_severity >= raw_bp.max_survivable_severity

"""Unit and API tests for the beginner-friendly EvalForge assistant chatbot."""

import json

import httpx
from fastapi.testclient import TestClient

from app.adapters.openrouter_client import OpenRouterClient
from app.config import Settings
from app.main import create_app


def _make_client(
    openrouter_api_key: str = "your_key_here",
    transport: httpx.AsyncBaseTransport | None = None,
) -> TestClient:
    settings = Settings(openrouter_api_key=openrouter_api_key)
    client = OpenRouterClient(settings=settings, transport=transport)
    app = create_app(settings=settings, openrouter_client=client)
    return TestClient(app)


def test_assistant_roman_urdu_fallback_guides_file_upload() -> None:
    client = _make_client()
    res = client.post(
        "/api/v1/assistant/chat",
        json={
            "message": "mjhe apni csv file upload krka test krni ha kaise karun",
            "context": {"user_role": "student", "active_tab": "student_lab"},
        },
    )
    assert res.status_code == 200
    body = res.json()
    assert body["mode"] == "simulated_fallback"
    assert "Upload CSV / JSON" in body["reply"]
    assert len(body["suggested_prompts"]) >= 2


def test_assistant_english_fallback_explains_faults() -> None:
    client = _make_client()
    res = client.post(
        "/api/v1/assistant/chat",
        json={
            "message": "What do Gaussian noise and packet dropout mean?",
            "context": {"user_role": "student", "language": "en"},
        },
    )
    assert res.status_code == 200
    body = res.json()
    assert body["mode"] == "simulated_fallback"
    assert "Gaussian Noise" in body["reply"]
    assert "Packet Dropout" in body["reply"]


def test_assistant_live_openrouter_and_rate_limit_fallback() -> None:
    def ok_handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(
            200,
            json={
                "choices": [
                    {
                        "message": {
                            "content": "Pehle LAB 01 select karein aur Run Lab Eval button dabayein."
                        }
                    }
                ]
            },
        )

    live_client = _make_client(
        openrouter_api_key="sk-test-valid-key",
        transport=httpx.MockTransport(ok_handler),
    )
    live_res = live_client.post(
        "/api/v1/assistant/chat",
        json={"message": "pehla test kaise chalayein?"},
    )
    assert live_res.status_code == 200
    live_body = live_res.json()
    assert live_body["mode"] == "live"
    assert "Run Lab Eval" in live_body["reply"]

    def rate_limit_handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(429, text=json.dumps({"error": "rate limit"}))

    limited_client = _make_client(
        openrouter_api_key="sk-test-valid-key",
        transport=httpx.MockTransport(rate_limit_handler),
    )
    fallback_res = limited_client.post(
        "/api/v1/assistant/chat",
        json={"message": "What is Rank A and Pareto Optimal?"},
    )
    assert fallback_res.status_code == 200
    fallback_body = fallback_res.json()
    assert fallback_body["mode"] == "simulated_fallback"
    assert "Rank" in fallback_body["reply"]

"""OpenRouter async LLM client with deterministic simulated fallback."""

import hashlib
import json
import re
import time
from dataclasses import dataclass, field
from typing import Any

import httpx
import numpy as np

from app.adapters.signal_pipelines import classify_from_estimate, sanitize_numeric_token
from app.config import Settings, get_settings
from app.domain.interfaces import EvalCandidate
from app.domain.schemas import (
    CandidateInfo,
    CandidatePrediction,
    EvalSample,
    ExecutionMode,
    PredictedLabel,
    StageMetric,
)

_JSON_BLOCK_RE = re.compile(r"\{.*\}", re.DOTALL)


@dataclass(slots=True)
class OpenRouterInferenceResult:
    """Normalized prediction returned by OpenRouterClient."""

    predicted_label: PredictedLabel
    predicted_value: float | None
    confidence: float
    latency_ms: float
    mode: ExecutionMode
    error: str | None = None
    metadata: dict[str, Any] = field(default_factory=dict)


def _stable_unit_float(key: str) -> float:
    digest = hashlib.sha256(key.encode("utf-8")).digest()
    return int.from_bytes(digest[:8], "little") / float(2**64 - 1)


def _extract_json_object(raw_text: str) -> dict[str, Any] | None:
    match = _JSON_BLOCK_RE.search(raw_text.strip())
    if not match:
        return None
    try:
        parsed = json.loads(match.group(0))
    except json.JSONDecodeError:
        return None
    return parsed if isinstance(parsed, dict) else None


class OpenRouterClient:
    """Async client calling OpenRouter /chat/completions with deterministic fallback."""

    def __init__(
        self,
        settings: Settings | None = None,
        transport: httpx.AsyncBaseTransport | None = None,
    ) -> None:
        self._settings = settings or get_settings()
        self._transport = transport

    @property
    def base_url(self) -> str:
        return self._settings.openrouter_base_url.rstrip("/")

    @property
    def has_live_key(self) -> bool:
        token = self._settings.openrouter_api_key.strip()
        return bool(token and token.lower() != "your_key_here")

    def _build_headers(self) -> dict[str, str]:
        return {
            "Authorization": f"Bearer {self._settings.openrouter_api_key.strip()}",
            "Content-Type": "application/json",
            "HTTP-Referer": "https://evalforge.local",
            "X-Title": "EvalForge",
        }

    async def generate_chat_reply(
        self,
        messages: list[dict[str, str]],
        model: str | None = None,
        max_tokens: int = 380,
    ) -> tuple[str | None, str, str | None]:
        """Generate a plain-text chat completion across configured free OpenRouter models."""
        candidates = (
            [model]
            if model
            else list(reversed(self._settings.free_models or ["qwen/qwen-2.5-7b-instruct:free"]))
        )
        chosen_model = candidates[0]
        if not self.has_live_key:
            return None, chosen_model, "missing_api_key"

        endpoint = f"{self.base_url}/chat/completions"
        headers = self._build_headers()
        timeout_s = min(12.0, max(3.0, self._settings.request_timeout_seconds))
        last_reason = "openrouter_unavailable"

        async with httpx.AsyncClient(timeout=timeout_s, transport=self._transport) as client:
            for model_id in candidates:
                chosen_model = model_id
                payload = {
                    "model": model_id,
                    "temperature": 0.35,
                    "max_tokens": max_tokens,
                    "messages": messages,
                }
                try:
                    response = await client.post(endpoint, headers=headers, json=payload)
                except httpx.HTTPError as exc:
                    last_reason = f"http_error:{type(exc).__name__}"
                    continue

                if response.status_code in {401, 402, 403}:
                    return None, model_id, f"http_status_{response.status_code}"
                if response.status_code == 429 or response.status_code >= 500 or response.status_code >= 400:
                    last_reason = f"http_status_{response.status_code}"
                    continue

                try:
                    body = response.json()
                    text = str(body["choices"][0]["message"]["content"]).strip()
                    if text:
                        return text, model_id, None
                except (KeyError, IndexError, TypeError, ValueError):
                    last_reason = "malformed_chat_response"

        return None, chosen_model, last_reason

    async def classify_telemetry(
        self,
        sample: EvalSample,
        model: str,
        deadline_ms: float = 1500.0,
    ) -> OpenRouterInferenceResult:
        """Call OpenRouter chat completions or fall back deterministically."""
        if not self.has_live_key:
            return self._simulate_response(
                sample=sample,
                model=model,
                reason="missing_api_key",
                deadline_ms=deadline_ms,
            )

        endpoint = f"{self.base_url}/chat/completions"
        headers = self._build_headers()
        messages = [
            {
                "role": "system",
                "content": (
                    "You classify sensor telemetry windows around nominal baseline 1.0 mV "
                    "(anomaly if absolute deviation > 0.80 mV). Reply ONLY with compact JSON: "
                    '{"label":"nominal"|"anomaly","estimated_value":float,"confidence":float}.'
                ),
            },
            {
                "role": "user",
                "content": (
                    f"Telemetry context: {sample.context_text}\n"
                    f"Payload JSON: {json.dumps(sample.payload_json, default=str)}"
                ),
            },
        ]
        payload = {
            "model": model,
            "temperature": 0.0,
            "max_tokens": 120,
            "messages": messages,
        }

        timeout_s = min(self._settings.request_timeout_seconds, max(0.25, deadline_ms / 1000.0))
        started = time.perf_counter()
        try:
            async with httpx.AsyncClient(timeout=timeout_s, transport=self._transport) as client:
                response = await client.post(endpoint, headers=headers, json=payload)
        except httpx.HTTPError as exc:
            return self._simulate_response(
                sample=sample,
                model=model,
                reason=f"http_error:{type(exc).__name__}",
                deadline_ms=deadline_ms,
            )

        elapsed_ms = (time.perf_counter() - started) * 1000.0 + sample.injected_latency_ms
        if response.status_code == 429:
            return self._simulate_response(
                sample=sample,
                model=model,
                reason="rate_limited_429",
                deadline_ms=deadline_ms,
            )
        if response.status_code in {401, 402, 403} or response.status_code >= 500:
            return self._simulate_response(
                sample=sample,
                model=model,
                reason=f"http_status_{response.status_code}",
                deadline_ms=deadline_ms,
            )
        if response.status_code >= 400:
            return OpenRouterInferenceResult(
                predicted_label="error",
                predicted_value=None,
                confidence=0.0,
                latency_ms=round(elapsed_ms, 4),
                mode="live",
                error=f"OpenRouter returned HTTP {response.status_code}",
                metadata={"mode": "live", "model": model, "status_code": response.status_code},
            )

        try:
            body = response.json()
            raw_content = body["choices"][0]["message"]["content"]
            parsed = _extract_json_object(raw_content)
        except (KeyError, IndexError, TypeError, ValueError):
            parsed = None

        if not parsed or parsed.get("label") not in {"nominal", "anomaly"}:
            return OpenRouterInferenceResult(
                predicted_label="error",
                predicted_value=None,
                confidence=0.0,
                latency_ms=round(elapsed_ms, 4),
                mode="live",
                error="Malformed JSON completion from OpenRouter",
                metadata={"mode": "live", "model": model},
            )

        est_val = sanitize_numeric_token(parsed.get("estimated_value"), max_abs=100.0)
        conf_raw = sanitize_numeric_token(parsed.get("confidence"), max_abs=1.0)
        confidence = float(np.clip(conf_raw if conf_raw is not None else 0.75, 0.0, 1.0))

        return OpenRouterInferenceResult(
            predicted_label=parsed["label"],
            predicted_value=est_val,
            confidence=round(confidence, 4),
            latency_ms=round(elapsed_ms, 4),
            mode="live",
            metadata={
                "mode": "live",
                "model": model,
                "usage": body.get("usage", {}),
            },
        )

    def _simulate_response(
        self,
        sample: EvalSample,
        model: str,
        reason: str,
        deadline_ms: float,
    ) -> OpenRouterInferenceResult:
        """Deterministic fallback modeling model capacity, latency, and fault sensitivity."""
        is_small_3b = "3b" in model.lower()
        base_latency_ms = 185.0 if is_small_3b else 275.0
        jitter_ms = _stable_unit_float(f"{sample.sample_id}:{model}:lat") * (95.0 if is_small_3b else 125.0)
        total_latency_ms = round(base_latency_ms + jitter_ms + sample.injected_latency_ms, 4)

        if total_latency_ms > deadline_ms:
            return OpenRouterInferenceResult(
                predicted_label="error",
                predicted_value=None,
                confidence=0.0,
                latency_ms=total_latency_ms,
                mode="simulated_fallback",
                error=f"Simulated inference exceeded deadline ({total_latency_ms:.1f}ms > {deadline_ms:.1f}ms)",
                metadata={
                    "mode": "simulated_fallback",
                    "fallback_reason": reason,
                    "model": model,
                },
            )

        # Schema corruption affects unguarded LLM JSON comprehension (3B more fragile than 7B).
        if sample.corrupted_schema:
            corrupt_roll = _stable_unit_float(f"{sample.sample_id}:{model}:schema:{sample.context_text}")
            fail_prob = 0.42 if is_small_3b else 0.18
            if corrupt_roll < fail_prob:
                return OpenRouterInferenceResult(
                    predicted_label="error",
                    predicted_value=None,
                    confidence=0.0,
                    latency_ms=total_latency_ms,
                    mode="simulated_fallback",
                    error="LLM failed to parse corrupted telemetry schema",
                    metadata={
                        "mode": "simulated_fallback",
                        "fallback_reason": reason,
                        "model": model,
                    },
                )

        # Infer strictly from observable telemetry without accessing ground truth.
        raw_readings = sample.payload_json.get("readings")
        candidates: list[float] = []
        if isinstance(raw_readings, list):
            for token in raw_readings:
                parsed = sanitize_numeric_token(token, max_abs=50.0)
                if parsed is not None:
                    candidates.append(parsed)
        if not candidates:
            for token in sample.signal:
                parsed = sanitize_numeric_token(token, max_abs=50.0)
                if parsed is not None:
                    candidates.append(parsed)

        if not candidates:
            return OpenRouterInferenceResult(
                predicted_label="error",
                predicted_value=None,
                confidence=0.0,
                latency_ms=total_latency_ms,
                mode="simulated_fallback",
                error="No parseable readings in telemetry payload",
                metadata={
                    "mode": "simulated_fallback",
                    "fallback_reason": reason,
                    "model": model,
                },
            )

        arr = np.asarray(candidates, dtype=float)
        if is_small_3b:
            # Smaller model focuses heavily on the last few tokens and is noisier.
            tail = arr[-min(4, len(arr)) :]
            raw_est = float(np.mean(tail))
            model_noise = (_stable_unit_float(f"{sample.sample_id}:{model}:noise") - 0.5) * 0.40
        else:
            # Larger 7B model aggregates median + tail smoothly.
            tail = arr[-min(6, len(arr)) :]
            raw_est = 0.5 * float(np.median(arr)) + 0.5 * float(np.mean(tail))
            model_noise = (_stable_unit_float(f"{sample.sample_id}:{model}:noise") - 0.5) * 0.18

        estimate = round(raw_est + model_noise, 4)
        pred_label = classify_from_estimate(estimate)
        confidence = round(float(np.clip(0.55 + abs(abs(estimate - 1.0) - 0.80) * 0.45, 0.35, 0.96)), 4)

        return OpenRouterInferenceResult(
            predicted_label=pred_label,
            predicted_value=estimate,
            confidence=confidence,
            latency_ms=total_latency_ms,
            mode="simulated_fallback",
            metadata={
                "mode": "simulated_fallback",
                "fallback_reason": reason,
                "model": model,
            },
        )


class OpenRouterCandidate(EvalCandidate):
    """EvalCandidate wrapper executing telemetry classification via OpenRouter."""

    def __init__(
        self,
        candidate_id: str,
        name: str,
        model_id: str,
        description: str,
        client: OpenRouterClient | None = None,
    ) -> None:
        self._client = client or OpenRouterClient()
        self._info = CandidateInfo(
            candidate_id=candidate_id,
            name=name,
            kind="llm",
            description=description,
            model_id=model_id,
            tags=["llm", "openrouter", "free-tier"],
            estimated_cost_per_1k_calls=0.0,
        )

    @property
    def info(self) -> CandidateInfo:
        return self._info

    async def evaluate_sample(
        self,
        sample: EvalSample,
        deadline_ms: float = 1500.0,
    ) -> CandidatePrediction:
        stage_metrics: list[StageMetric] = []

        # Stage 1: Prompt serialization.
        t0 = time.perf_counter()
        _ = f"{sample.context_text} | {sample.payload_json}"
        prep_ms = max(0.15, (time.perf_counter() - t0) * 1000.0)
        stage_metrics.append(
            StageMetric(
                stage_name="prompt_serialization",
                latency_ms=round(prep_ms, 4),
                success=True,
            )
        )

        # Stage 2: OpenRouter completion or deterministic simulated fallback.
        result = await self._client.classify_telemetry(
            sample=sample,
            model=self._info.model_id or "",
            deadline_ms=deadline_ms,
        )
        stage_metrics.append(
            StageMetric(
                stage_name="openrouter_inference",
                latency_ms=round(result.latency_ms, 4),
                success=result.error is None,
                detail=result.error,
                metadata=dict(result.metadata),
            )
        )

        # Stage 3: Output parsing & deadline check.
        t2 = time.perf_counter()
        parse_ok = result.predicted_label != "error" and result.error is None
        parse_ms = max(0.05, (time.perf_counter() - t2) * 1000.0)
        stage_metrics.append(
            StageMetric(
                stage_name="response_parsing",
                latency_ms=round(parse_ms, 4),
                success=parse_ok,
                detail=result.error,
            )
        )

        total_ms = round(sum(s.latency_ms for s in stage_metrics), 4)
        survived = parse_ok and total_ms <= deadline_ms
        return CandidatePrediction(
            sample_id=sample.sample_id,
            candidate_id=self.info.candidate_id,
            predicted_label=result.predicted_label if survived else "error",
            predicted_value=result.predicted_value,
            confidence=result.confidence if survived else 0.0,
            survived_fault=survived,
            total_latency_ms=total_ms,
            stage_metrics=stage_metrics,
            mode=result.mode,
            error=result.error if result.error else (None if survived else "Deadline exceeded"),
            metadata=dict(result.metadata),
        )

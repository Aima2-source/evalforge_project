# EvalForge

**EvalForge** is a deterministic evaluation, fault-injection, stress-sweeping, and Pareto-frontier benchmarking engine for comparing deterministic signal-processing pipelines, free-tier LLM pipelines (via OpenRouter), and hybrid guarded pipelines.

---

## Architecture Overview

```text
+-----------------------------------------------------------------------------+
|                           FastAPI v1 Interface                              |
|  /api/v1/health  /candidates  /presets  /evaluate  /sweep  /runs  /ci-gate  |
+--------------------------------------+--------------------------------------+
                                       |
                                       v
+-----------------------------------------------------------------------------+
|                             Evaluation Engine                               |
|                                                                             |
|  +------------------+   +---------------------+   +----------------------+  |
|  | Fault Injectors  |-->|   EvalRunner        |-->|   Pareto & Sweep     |  |
|  | - gaussian_noise |   | - StageMetric timer |   | - p50 / p95 latency  |  |
|  | - packet_dropout |   | - Accuracy & survival   | - Pareto frontier    |  |
|  | - latency_spike  |   | - Seeded datasets   |   | - Breaking points    |  |
|  | - schema_corrupt |   +----------+----------+   +----------------------+  |
|  +------------------+              |                                        |
|                                    v                                        |
|                        +-----------------------+                            |
|                        |   CandidateRegistry   |                            |
|                        +-----------+-----------+                            |
+------------------------------------+----------------------------------------+
                                     |
         +---------------------------+---------------------------+
         v                           v                           v
+------------------+     +-----------------------+    +----------------------+
| Signal Pipelines |     |  OpenRouter Adapter   |    |   Hybrid Pipeline    |
| - kalman-dsp     |     | - llama-3.2-3b:free   |    | - Schema sanitizer   |
| - raw-threshold  |     | - qwen-2.5-7b:free    |    | - Kalman pre-filter  |
+------------------+     | - simulated_fallback  |    | - Confidence-gated   |
                         +-----------------------+    |   LLM + guardrail    |
                                                      +----------------------+
```

---

## Folder Structure

```text
Evalforge/
├── .env.example
├── .gitignore
├── README.md
└── backend/
    ├── .env
    ├── pyproject.toml
    ├── app/
    │   ├── __init__.py
    │   ├── config.py
    │   ├── main.py
    │   ├── domain/
    │   │   ├── __init__.py
    │   │   ├── interfaces.py
    │   │   └── schemas.py
    │   ├── engine/
    │   │   ├── __init__.py
    │   │   ├── injectors.py
    │   │   ├── pareto.py
    │   │   ├── registry.py
    │   │   └── runner.py
    │   ├── adapters/
    │   │   ├── __init__.py
    │   │   ├── hybrid_pipelines.py
    │   │   ├── openrouter_client.py
    │   │   └── signal_pipelines.py
    │   ├── api/
    │   │   ├── __init__.py
    │   │   └── v1/
    │   │       ├── __init__.py
    │   │       ├── routes_eval.py
    │   │       └── routes_health.py
    │   └── storage/
    │       ├── __init__.py
    │       └── run_store.py
    └── tests/
        ├── __init__.py
        ├── test_api_endpoints.py
        ├── test_injectors.py
        └── test_runner_and_pareto.py
```

---

## Registered Evaluation Candidates

| Candidate ID | Kind | Description |
| --- | --- | --- |
| `kalman-dsp-chain` | `dsp` | 1D Kalman filter with innovation gating and anomaly classification |
| `raw-threshold-baseline` | `dsp` | Unguarded raw threshold baseline sensitive to noise and schema faults |
| `openrouter-llama-3.2-3b` | `llm` | OpenRouter `meta-llama/llama-3.2-3b-instruct:free` with deterministic fallback |
| `openrouter-qwen-2.5-7b` | `llm` | OpenRouter `qwen/qwen-2.5-7b-instruct:free` with deterministic fallback |
| `hybrid-guarded-pipeline` | `hybrid` | Schema sanitizer + Kalman pre-filter + confidence/latency-gated LLM + guardrail |

---

## Setup Guide

### 1. Configure Environment

Copy `.env.example` to `backend/.env` (already created for local fallback testing):

```dotenv
OPENROUTER_API_KEY=your_key_here
OPENROUTER_BASE_URL=https://openrouter.ai/api/v1
DEFAULT_FREE_MODELS=meta-llama/llama-3.2-3b-instruct:free,google/gemma-2-9b-it:free,qwen/qwen-2.5-7b-instruct:free
```

When `OPENROUTER_API_KEY` is unset, left as `your_key_here`, or rate-limited (`HTTP 429`), OpenRouter candidates automatically switch to a deterministic `simulated_fallback` mode (`metadata["mode"] = "simulated_fallback"`).

### 2. Install Backend Dependencies (Python 3.11+)

```bash
cd backend
python -m venv .venv
# Windows PowerShell:
.venv\Scripts\Activate.ps1
# macOS/Linux:
# source .venv/bin/activate

pip install -e .
```

### 3. Run the API Server

```bash
cd backend
uvicorn app.main:app --reload --port 8000
```

Interactive API docs will be available at `http://localhost:8000/docs`.

### 4. Run Tests

```bash
cd backend
pytest -v
```

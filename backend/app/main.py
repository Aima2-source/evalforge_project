"""FastAPI application factory and ASGI entrypoint for EvalForge."""

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware

from app.adapters.openrouter_client import OpenRouterClient
from app.api.v1 import eval_router, health_router
from app.api.v1.routes_health import build_health_response
from app.config import Settings, get_settings
from app.domain.schemas import HealthResponse
from app.engine.registry import build_default_registry
from app.engine.runner import EvalRunner
from app.storage.run_store import RunStore


def create_app(
    settings: Settings | None = None,
    openrouter_client: OpenRouterClient | None = None,
) -> FastAPI:
    """Construct and configure the FastAPI application with wired dependencies."""
    resolved_settings = settings or get_settings()
    resolved_client = openrouter_client or OpenRouterClient(settings=resolved_settings)
    registry = build_default_registry(
        settings=resolved_settings,
        openrouter_client=resolved_client,
    )
    run_store = RunStore()
    runner = EvalRunner(registry=registry, run_store=run_store)

    app = FastAPI(
        title=resolved_settings.app_name,
        version=resolved_settings.app_version,
        description="Deterministic fault-injection, stress-sweeping, and Pareto evaluation engine.",
    )
    allowed_origins = list(
        dict.fromkeys(
            [
                *resolved_settings.cors_origins,
                "https://evalforge-frontend-zeta.vercel.app",
            ]
        )
    )

    app.add_middleware(
        CORSMiddleware,
        allow_origins=allowed_origins,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    app.state.settings = resolved_settings
    app.state.openrouter_client = resolved_client
    app.state.registry = registry
    app.state.run_store = run_store
    app.state.runner = runner

    app.include_router(health_router, prefix=resolved_settings.api_v1_prefix, tags=["health"])
    app.include_router(eval_router, prefix=resolved_settings.api_v1_prefix, tags=["evaluation"])

    @app.get("/health", response_model=HealthResponse, include_in_schema=False)
    async def root_health(request: Request) -> HealthResponse:
        return build_health_response(request)

    return app


app = create_app()

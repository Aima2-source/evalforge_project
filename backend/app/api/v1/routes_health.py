"""Health and readiness endpoints."""

from fastapi import APIRouter, Request

from app.domain.schemas import HealthResponse

router = APIRouter()


def build_health_response(request: Request) -> HealthResponse:
    """Construct a HealthResponse from current application state."""
    settings = request.app.state.settings
    registry = request.app.state.registry
    run_store = request.app.state.run_store
    return HealthResponse(
        status="ok",
        app_name=settings.app_name,
        version=settings.app_version,
        openrouter_configured=settings.has_live_openrouter_key,
        registered_candidates=len(registry),
        stored_runs=run_store.count(),
    )


@router.get("/health", response_model=HealthResponse, summary="Service health check")
async def get_health(request: Request) -> HealthResponse:
    """Return service status, OpenRouter configuration flag, and registry counts."""
    return build_health_response(request)

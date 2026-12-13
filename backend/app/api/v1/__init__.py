"""Version 1 API routers."""

from app.api.v1.routes_eval import router as eval_router
from app.api.v1.routes_health import router as health_router

__all__ = ["eval_router", "health_router"]

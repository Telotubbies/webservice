"""FastAPI backend entrypoint — industrial dashboard.

Supports role-based process separation via ``WDS_PROCESS_ROLE``:
- ``all`` (default): HTTP/WS + API listeners + worker/ingest + scheduler tasks
  (100% backward compatible with ``uvicorn app.main:app`` in dev/test/compose)
- ``api``: HTTP/WS + API-local listeners (authz/tags NOTIFY, health watchdog)
- ``worker`` / ``scheduler``: run headlessly via ``python -m app.worker`` or
  ``python -m app.scheduler`` (or ``python -m app.runtime.runner --role ...``).
"""

from __future__ import annotations

import logging

import asyncpg
from fastapi import FastAPI, Request
from fastapi.encoders import jsonable_encoder
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from .alarming import notify
from .alarming.alarms import RULES_NOTIFY_CHANNEL
from .alarming.push import router as push_router
from .api import routers as api_routers
from .api.edges import (
    ENROLL_BODY_MAX,
    EdgeIn,
    EnrollIn,
    _edge_json,
)
from .api.edges import (
    router as edges_router,
)
from .api.system import ROLE_PERMISSIONS, OrgCreateIn, _db_up
from .api.system import router as system_router
from .api.v1_compat import CommandIn
from .api.v1_compat import router as v1_compat_router
from .api.v2_core import CommandInV2, _v2_tag
from .api.v2_core import router as v2_core_router
from .api.ws import _close_at_exp
from .api.ws import router as ws_router
from .artifacts import router as artifacts_router
from .core import config
from .core.observability import ObservabilityMiddleware
from .datasets.routes import router as datasets_router
from .datasources.routes import router as datasources_router
from .decisions.routes import router as decisions_router
from .deps import (
    _CONFIG,
    _OPERATE,
    _READ,
    CONFIG_ROLES,
    Scope,
    _authenticate,
    _effective_org_roles,
    _mutation_gate,
    _scope,
    _site_or_404,
    _uuid_or_404,
    _v2_org,
    _v2_scope,
    _v2_tag_or_404,
    org_tx,
    require_authenticated,
    require_operator,
    require_principal,
    require_user,
    st,
    step_up,
    v1_operate,
    v1_read,
    v1_tx,
)
from .edge import edgelogs
from .edge.ws import OriginGuardMiddleware, origin_allowed
from .iam import consents, orgguard
from .iam.security import AuthError, ForbiddenError
from .integration.routes import router as integration_router
from .lifecycle.routes import router as lifecycle_router
from .plant.board import router as board_router
from .plant.hierarchy import router as hierarchy_router
from .plant.routes import router as plant_router
from .production import eventsfeed, statuspage, tagquery
from .production.downtime_context import router as dt_context_router
from .production.formulas import router as formulas_router
from .production.handovers import router as handovers_router
from .production.oee import router as oee_router
from .production.reports import router as reports_router
from .runtime import (
    START_TIME,
    JsonFormatter,
    ProcessRole,
    State,
    TelemetryMsg,
    _handle_cfg,
    _handle_cmd_resp,
    _handle_heartbeat,
    _handle_message,
    _handle_telemetry,
    build_lifespan,
    health_watchdog,
    ingest_worker,
    new_ingest_counters,
    resolve_role,
    setup_logging,
)
from .tenancy import onboarding, orgapi
from .tenancy import platform as platform_api
from .vision.arming import router as arming_router
from .vision.cameras import router as cameras_router
from .vision.classes import router as classes_router
from .vision.events import router as vision_events_router
from .vision.external import router as vision_external_router
from .vision.material import router as material_router
from .vision.models import router as models_router
from .vision.quality import router as quality_router
from .vision.rules import router as vision_rules_router
from .vision.stream import router as stream_router
from .vision.videos import router as videos_router
from .work.routes import router as work_router

log = logging.getLogger("backend.main")

# Default lifespan honors WDS_PROCESS_ROLE (defaults to "all" for backward compat).
lifespan = build_lifespan()

# Docs only exist in dev (v4 T8 — T5-deferred F7): a prod deployment must not
# publish the API surface to anyone who can reach the port.
_DEV_DOCS = config.APP_ENV == "dev"


def create_app(role: ProcessRole | None = None) -> FastAPI:
    """Build the FastAPI application wired to the requested process role."""
    application = FastAPI(
        title="industrial-dashboard backend",
        lifespan=build_lifespan(role) if role is not None else lifespan,
        docs_url="/docs" if _DEV_DOCS else None,
        redoc_url="/redoc" if _DEV_DOCS else None,
        openapi_url="/openapi.json" if _DEV_DOCS else None,
    )

    @application.exception_handler(AuthError)
    async def auth_error_handler(request: Request, exc: AuthError):
        return JSONResponse(status_code=401, content={"detail": exc.detail})

    @application.exception_handler(ForbiddenError)
    async def forbidden_handler(request: Request, exc: ForbiddenError):
        return JSONResponse(status_code=403, content={"detail": exc.detail})

    @application.exception_handler(RequestValidationError)
    async def validation_handler(request: Request, exc: RequestValidationError):
        errors = []
        for err in exc.errors():
            err = dict(err)
            err.pop("ctx", None)
            if isinstance(err.get("input"), bytes):
                err["input"] = err["input"].decode("utf-8", "replace")
            errors.append(err)
        return JSONResponse(
            status_code=400,
            content={"detail": "invalid_request", "errors": jsonable_encoder(errors)},
        )

    # Plan-cap triggers (0033) raise CheckViolationError / RaiseError with
    # 'plan_limit:<key>'; map to 402 and re-raise anything else as a real 500.
    @application.exception_handler(asyncpg.CheckViolationError)
    @application.exception_handler(asyncpg.RaiseError)
    async def plan_limit_handler(request: Request, exc: asyncpg.PostgresError):
        msg = getattr(exc, "message", None) or str(exc)
        if msg.startswith("plan_limit:"):
            key = msg.split(":", 1)[1].split("\n")[0].strip()
            return JSONResponse(
                status_code=402,
                content={"detail": {"error": "plan_limit", "limit": key}},
            )
        raise exc

    # Middleware wrap order (outermost -> innermost):
    #   Observability -> OriginGuard -> CORS -> OrgGuard -> routes.
    application.add_middleware(orgguard.OrgGuardMiddleware)
    application.add_middleware(
        CORSMiddleware,
        allow_origins=[o.strip() for o in config.CORS_ORIGIN.split(",")],
        allow_credentials=False,
        allow_methods=["*"],
        allow_headers=["*"],
    )
    application.add_middleware(
        OriginGuardMiddleware,
        is_allowed=lambda origin, host: origin_allowed(
            origin,
            host,
            config.ALLOWED_ORIGINS,
            dev=config.APP_ENV in ("dev", "test"),
        ),
    )
    application.add_middleware(ObservabilityMiddleware)

    # Core routes (preserving original registration order)
    application.include_router(system_router)
    application.include_router(v1_compat_router)
    application.include_router(v2_core_router)
    application.include_router(edges_router)

    # Domain routers
    for router in (
        datasources_router,
        videos_router,
        plant_router,
        hierarchy_router,
        board_router,
        work_router,
        decisions_router,
        formulas_router,
        push_router,
        cameras_router,
        material_router,
        quality_router,
        arming_router,
        artifacts_router,
        models_router,
        classes_router,
        stream_router,
        vision_rules_router,
        vision_events_router,
        vision_external_router,
        notify.router,
        orgapi.router,
        platform_api.router,
        oee_router,
        handovers_router,
        dt_context_router,
        reports_router,
        consents.router,
        onboarding.router,
        eventsfeed.router,
        tagquery.router,
        datasets_router,
        integration_router,
        lifecycle_router,
        edgelogs.router,
        statuspage.router,
        *api_routers,
        ws_router,
    ):
        application.include_router(router)

    return application


app = create_app()

__all__ = [
    "CONFIG_ROLES",
    "ENROLL_BODY_MAX",
    "ROLE_PERMISSIONS",
    "RULES_NOTIFY_CHANNEL",
    "START_TIME",
    "_CONFIG",
    "_OPERATE",
    "_READ",
    "CommandIn",
    "CommandInV2",
    "EdgeIn",
    "EnrollIn",
    "JsonFormatter",
    "OrgCreateIn",
    "Scope",
    "State",
    "TelemetryMsg",
    "_authenticate",
    "_close_at_exp",
    "_db_up",
    "_edge_json",
    "_effective_org_roles",
    "_handle_cfg",
    "_handle_cmd_resp",
    "_handle_heartbeat",
    "_handle_message",
    "_handle_telemetry",
    "_mutation_gate",
    "_scope",
    "_site_or_404",
    "_uuid_or_404",
    "_v2_org",
    "_v2_scope",
    "_v2_tag",
    "_v2_tag_or_404",
    "app",
    "create_app",
    "health_watchdog",
    "ingest_worker",
    "lifespan",
    "new_ingest_counters",
    "org_tx",
    "require_authenticated",
    "require_operator",
    "require_principal",
    "require_user",
    "resolve_role",
    "setup_logging",
    "st",
    "step_up",
    "v1_operate",
    "v1_read",
    "v1_tx",
]

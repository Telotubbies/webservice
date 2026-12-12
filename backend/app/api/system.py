# ruff: noqa: B008  # FastAPI Depends/Query in route defaults
"""Machine health/metrics probes and auth bootstrap / org creation routes."""

from __future__ import annotations

import asyncio
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.responses import JSONResponse, Response
from pydantic import BaseModel, Field

from ..core import config
from ..core.observability import _client_ip, metrics_response, migration_at_head
from ..db.context import user_tx
from ..deps import _effective_org_roles, _mutation_gate, require_user, st
from ..iam.auth import Principal
from ..iam.security import AuthError, ForbiddenError
from ..runtime.state import State
from ..tenancy import orgs as orgs_mod

router = APIRouter()


@router.get("/healthz")
async def healthz():
    return {"status": "ok"}


@router.get("/readyz")
async def readyz(request: Request):
    """Readiness: DB connect + alembic_version at the code head (v4 T8,
    doc 18 §1.3). Backend-only — nginx does not proxy it (CONTRACT.v2); the
    compose healthcheck stays on /api/health."""
    s = st(request)
    db_up = await _db_up(s)
    mig_ok, mig_detail = (
        (await migration_at_head(s.pools.app)) if db_up else (False, "db_down")
    )
    ready = db_up and mig_ok
    return JSONResponse(
        status_code=200 if ready else 503,
        content={
            "status": "ready" if ready else "not_ready",
            "db": "up" if db_up else "down",
            "migrations": mig_detail,
        },
    )


@router.get("/metrics")
async def metrics():
    """Prometheus scrape — backend port only (loopback-bound; nginx returns
    404 for /metrics on the web origin). See app.core.observability docstring."""
    return metrics_response()


async def _db_up(s: State) -> bool:
    try:
        # Bounded wait — under pool saturation the probe must answer
        # down/503, not hang (T8 review).
        async with asyncio.timeout(5):
            async with s.pools.app.acquire() as conn:
                await conn.fetchval("SELECT 1")
        return True
    except Exception:  # noqa: BLE001
        return False


@router.get("/api/health")
async def health(request: Request):
    s = st(request)
    db = "up" if await _db_up(s) else "down"
    mqtt = "up" if s.mqtt.connected else "down"
    edge = s.edge_status()
    if db == "down" or mqtt == "down":
        status, code = "down", 503
    elif edge == "stale":
        status, code = "degraded", 200
    else:
        status, code = "ok", 200
    return JSONResponse(
        status_code=code,
        content={"status": status, "db": db, "mqtt": mqtt, "edge": edge},
    )


@router.get("/api/auth/config")
async def auth_config():
    """Unauthenticated bootstrap: which sign-in paths the shell may offer.
    The frontend builds the OIDC authority as <origin>/realms/<realm> —
    nginx proxies the IdP same-origin so iss==authority and no CSP change
    is needed."""
    return {
        "env": config.APP_ENV,
        "dev_tokens": config.APP_ENV == "dev",
        "oidc": {"realm": config.OIDC_REALM, "client_id": config.OIDC_CLIENT_ID},
        "idps": config.IDPS,
    }


# CONTRACT.v2 §1 permission table, by org role.
ROLE_PERMISSIONS = {
    "viewer": ["site:read"],
    "operator": ["site:read", "alarm:ack", "command:issue", "command:read"],
    "admin": [
        "site:read", "alarm:ack", "command:issue", "command:read",
        "config:write", "member:manage", "audit:read",
    ],
    "owner": [
        "site:read", "alarm:ack", "command:issue", "command:read",
        "config:write", "member:manage", "audit:read",
        "org:delete", "org:transfer",
    ],
}


@router.get("/api/me")
@router.get("/api/v1/me")
async def me(request: Request, p: Principal = Depends(require_user)):
    """Who the bearer token resolves to (CONTRACT.v2 `/api/v1/me` — the v1
    `/api/me` path is the compat alias). `role` is the v1 shim-org role;
    `memberships` is the full org list (CONTRACT.v2 §3 identity shape) so a
    no-membership user gets role 'none' rather than a 403."""
    roles = _effective_org_roles(p)
    names: dict[UUID, str] = {}
    if p.user_id is not None:
        # member orgs only (org_member_read policy) — never reveals others
        async with user_tx(st(request).pools.app, p.user_id) as conn:
            rows = await conn.fetch("SELECT id, name FROM organizations")
        names = {r["id"]: r["name"] for r in rows}
    memberships = [
        {
            "org_id": str(o),
            "org_name": names.get(o),
            "role": r,
            "permissions": ROLE_PERMISSIONS.get(r, []),
        }
        for o, r in roles.items()
    ]
    return {
        "user": {"sub": p.sub, "display_name": p.user},
        "role": p.role,                       # role in the v1 shim org
        "kind": p.kind,
        "orgs": [{"org_id": str(o), "role": r} for o, r in p.org_roles],
        "memberships": memberships,
    }


class OrgCreateIn(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    slug: str
    timezone: str = "Asia/Bangkok"
    language: str = "en"


@router.post("/api/v1/orgs", status_code=201)
async def create_organization(
    body: OrgCreateIn, request: Request, p: Principal = Depends(require_user)
):
    """Self-serve org creation (roadmap 1.2): creator becomes owner, a default
    site is created. Needs a verified email; API keys cannot create orgs."""
    if p.user_id is None or p.kind not in ("oidc", "dev"):
        raise ForbiddenError("a signed-in user is required")
    await _mutation_gate(request, p.user_id)
    try:
        out = await orgs_mod.create_org(
            st(request).pools,
            p.user_id,
            name=body.name,
            slug=body.slug,
            timezone=body.timezone,
            language=body.language,
        )
    except orgs_mod.OrgError as e:
        raise HTTPException(e.status, e.code) from None
    except ValueError as e:
        raise HTTPException(422, str(e)) from None
    st(request).auth.forget(p.sub)  # /me shows the new org at once
    return out


@router.post("/api/auth/backchannel-logout")
@router.post("/api/v1/auth/backchannel-logout")
async def backchannel_logout(request: Request):
    """Keycloak back-channel logout (ADR-12 §7). KC POSTs
    `logout_token` (form-encoded); we verify it as an RS256 JWT with
    aud=wds-web, the backchannel event claim and NO nonce, then revoke the
    session — revoked_sessions + wds_authz NOTIFY -> ≤5s effect."""
    ip = _client_ip(request)
    if not await st(request).logout_limiter.allow(ip):
        retry = await st(request).logout_limiter.retry_after(ip)
        return Response(
            status_code=429,
            headers={"Retry-After": str(max(1, int(retry + 0.999)))},
        )
    content_type = request.headers.get("content-type", "")
    token = None
    if "application/x-www-form-urlencoded" in content_type:
        import urllib.parse

        fields = urllib.parse.parse_qs((await request.body()).decode("utf-8"))
        vals = fields.get("logout_token") or []
        token = vals[0] if vals and isinstance(vals[0], str) else None
    else:
        try:
            body = await request.json()
        except Exception:  # noqa: BLE001
            body = None
        if isinstance(body, dict) and isinstance(body.get("logout_token"), str):
            token = body["logout_token"]
    if not token:
        raise AuthError("logout_token required")
    claims = await st(request).auth.verify_logout_token(token)
    await st(request).auth.record_logout(claims)
    return {"status": "ok"}

# ruff: noqa: B008  # FastAPI Depends/Query in route defaults
"""v2 REST core routes — CONTRACT.v2 §3/§4 org+site-scoped resources."""

from __future__ import annotations

from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field, field_validator

from ..alarming.insights import INSIGHT_KINDS
from ..db.util import finite_or_none, iso_z, parse_ts
from ..deps import (
    _OPERATE,
    _effective_org_roles,
    _mutation_gate,
    _site_or_404,
    _uuid_or_404,
    _v2_org,
    _v2_scope,
    _v2_tag_or_404,
    org_tx,
    require_user,
    st,
    step_up,
)
from ..iam.auth import Principal
from ..runtime.ingest import _finite

router = APIRouter()


class CommandInV2(BaseModel):
    """CONTRACT.v2 §3 commands body — the tag is selected by tag_id (an id in
    the path site); org/site come ONLY from the path, never the body."""

    tag_id: str
    value: float | bool
    ttl_s: int = Field(default=10, ge=1, le=60)
    idempotency_key: str | None = Field(default=None, min_length=1, max_length=64)
    note: str | None = Field(default=None, max_length=200)
    dry_run: bool = False

    _v_finite = field_validator("value")(_finite)


def _v2_tag(t, registry) -> dict:
    """CONTRACT.v2 §4 Tag — path is site-relative; ids only, no v1 names."""
    out = {
        "id": str(t.id),
        "site_id": str(t.site_id),
        "edge_id": str(t.edge_id) if t.edge_id else None,
        "path": t.path,
        "name": t.name,
        "type": t.type,
        "writable": t.writable,
    }
    if t.unit:
        out["unit"] = t.unit
    if t.min_value is not None:
        out["min"] = t.min_value
    if t.max_value is not None:
        out["max"] = t.max_value
    return out


@router.get("/api/v1/orgs/{org}")
async def v2_get_org(org: str, request: Request, p: Principal = Depends(require_user)):
    """Org detail for a member; non-member gets the same 404 as a
    non-existent org (CONTRACT.v2 §1 existence rule)."""
    org_id = _v2_org(org, p)
    async with org_tx(request, org_id) as tc:
        row = await tc.fetchrow(
            "SELECT name, created_at FROM organizations WHERE id=$1", org_id
        )
    return {
        "id": str(org_id),
        "name": row["name"],
        "role": _effective_org_roles(p)[org_id],
        "created_at": iso_z(row["created_at"]),
    }


@router.get("/api/v1/orgs/{org}/sites")
async def v2_list_sites(
    org: str, request: Request, p: Principal = Depends(require_user)
):
    org_id = _v2_org(org, p)
    async with org_tx(request, org_id) as tc:
        rows = await tc.fetch("SELECT id, name, code, timezone FROM sites ORDER BY name")
    return {
        "items": [
            {
                "id": str(r["id"]),
                "name": r["name"],
                "code": r["code"],
                "timezone": r["timezone"],
            }
            for r in rows
        ],
        "next_cursor": None,
    }


@router.get("/api/v1/orgs/{org}/sites/{site}/tags")
async def v2_list_tags(
    org: str,
    site: str,
    request: Request,
    search: str | None = Query(None),
    writable: bool | None = Query(None),
    p: Principal = Depends(require_user),
):
    org_id, site_id = _v2_scope(org, site, p)
    await _site_or_404(st(request).pools, org_id, site_id)
    s = st(request)
    await s.registry.maybe_refresh()
    items = []
    for t in sorted(s.registry.for_site(site_id), key=lambda t: t.path):
        if (
            search
            and search.lower() not in t.path.lower()
            and search.lower() not in t.name.lower()
        ):
            continue
        if writable is not None and t.writable != writable:
            continue
        items.append(_v2_tag(t, s.registry))
    return {"items": items, "next_cursor": None}


@router.get("/api/v1/orgs/{org}/sites/{site}/tags/latest")
async def v2_tags_latest(
    org: str, site: str, request: Request, p: Principal = Depends(require_user)
):
    org_id, site_id = _v2_scope(org, site, p)
    await _site_or_404(st(request).pools, org_id, site_id)
    async with org_tx(request, org_id) as tc:
        rows = await tc.fetch(
            "SELECT tag_id, v, q, ts FROM tag_latest WHERE tag_id IN"
            " (SELECT id FROM tags WHERE site_id=$1)",
            site_id,
        )
    return {
        "items": [
            {
                "tag_id": str(r["tag_id"]),
                "v": finite_or_none(r["v"]),
                "q": r["q"],
                "ts": iso_z(r["ts"]),
            }
            for r in rows
        ],
        "next_cursor": None,
    }


@router.get("/api/v1/orgs/{org}/sites/{site}/tags/{tag_id}/latest")
async def v2_tag_latest(
    org: str,
    site: str,
    tag_id: str,
    request: Request,
    p: Principal = Depends(require_user),
):
    org_id, site_id = _v2_scope(org, site, p)
    tag = await _v2_tag_or_404(request, org_id, site_id, tag_id)
    async with org_tx(request, org_id) as tc:
        row = await tc.fetchrow("SELECT v, q, ts FROM tag_latest WHERE tag_id=$1", tag.id)
    if row is None:
        raise HTTPException(404, "tag not found or no data yet")
    return {
        "tag_id": str(tag.id),
        "v": finite_or_none(row["v"]),
        "q": row["q"],
        "ts": iso_z(row["ts"]),
    }


@router.get("/api/v1/orgs/{org}/sites/{site}/tags/{tag_id}/history")
async def v2_tag_history(
    org: str,
    site: str,
    tag_id: str,
    request: Request,
    from_: str | None = Query(None, alias="from"),
    to: str | None = Query(None),
    limit: int = Query(500, ge=1, le=5000),
    p: Principal = Depends(require_user),
):
    org_id, site_id = _v2_scope(org, site, p)
    tag = await _v2_tag_or_404(request, org_id, site_id, tag_id)
    try:
        t_from = parse_ts(from_) if from_ else None
        t_to = parse_ts(to) if to else None
    except ValueError:
        raise HTTPException(400, "invalid_request") from None
    async with org_tx(request, org_id) as tc:
        rows = await tc.fetch(
            "SELECT v, q, ts FROM (SELECT v, q, ts FROM tag_history"
            " WHERE tag_id=$1 AND ($2::timestamptz IS NULL OR ts >= $2)"
            " AND ($3::timestamptz IS NULL OR ts <= $3)"
            " ORDER BY ts DESC LIMIT $4) x ORDER BY ts ASC",
            tag.id, t_from, t_to, limit,
        )
    return {
        "items": [
            {"v": finite_or_none(r["v"]), "q": r["q"], "ts": iso_z(r["ts"])}
            for r in rows
        ],
        "next_cursor": None,
    }


@router.get("/api/v1/orgs/{org}/sites/{site}/alarm-rules")
async def v2_list_alarm_rules(
    org: str, site: str, request: Request, p: Principal = Depends(require_user)
):
    org_id, site_id = _v2_scope(org, site, p)
    await _site_or_404(st(request).pools, org_id, site_id)
    async with org_tx(request, org_id) as tc:
        rows = await tc.fetch(
            "SELECT id, tag_id, name, kind, threshold, stale_s, deadband,"
            " severity, window_s, enabled, approval FROM alarm_rules WHERE tag_id IN"
            " (SELECT id FROM tags WHERE site_id=$1) ORDER BY name",
            site_id,
        )
    return {
        "items": [
            {
                "id": str(r["id"]),
                "tag_id": str(r["tag_id"]),
                "name": r["name"],
                "kind": r["kind"],
                "threshold": r["threshold"],
                "stale_s": r["stale_s"],
                "window_s": r["window_s"],
                "deadband": r["deadband"],
                "severity": r["severity"],
                "enabled": r["enabled"],
                "approval": r["approval"],
            }
            for r in rows
        ],
        "next_cursor": None,
    }


@router.get("/api/v1/orgs/{org}/sites/{site}/alarms")
async def v2_list_alarms(
    org: str,
    site: str,
    request: Request,
    state: str | None = Query(None),
    severity: str | None = Query(None),
    limit: int = Query(100, ge=1, le=500),
    p: Principal = Depends(require_user),
):
    org_id, site_id = _v2_scope(org, site, p)
    await _site_or_404(st(request).pools, org_id, site_id)
    async with org_tx(request, org_id) as tc:
        items = await st(request).alarms.list_alarms_v2(
            tc, site_id, state, severity, limit
        )
    return {"items": items, "next_cursor": None}


@router.post("/api/v1/orgs/{org}/sites/{site}/alarms/{alarm_id}/ack")
async def v2_ack_alarm(
    org: str,
    site: str,
    alarm_id: str,
    request: Request,
    p: Principal = Depends(require_user),
):
    """alarm:ack — operator role IN THE PATH ORG."""
    org_id, site_id = _v2_scope(org, site, p, need=_OPERATE)
    await _mutation_gate(request, p.user_id)
    async with org_tx(request, org_id, p.user_id) as tc:
        alarm = await st(request).alarms.ack(
            tc,
            _uuid_or_404(alarm_id, "alarm"),
            p.user_id,
            f"user:{p.user_id}",
            site_id=site_id,
        )
        if alarm is None:
            raise HTTPException(404, "alarm not found")
        out = await st(request).alarms._serialize_v2(tc, UUID(alarm["id"]))
    return out


@router.get("/api/v1/orgs/{org}/sites/{site}/insights")
async def v2_list_insights(
    org: str,
    site: str,
    request: Request,
    state: str | None = Query(None),
    kind: str | None = Query(None),
    tag: str | None = Query(None),
    from_: str | None = Query(None, alias="from"),
    to: str | None = Query(None),
    p: Principal = Depends(require_user),
):
    org_id, site_id = _v2_scope(org, site, p)
    await _site_or_404(st(request).pools, org_id, site_id)
    if state is not None and state not in ("open", "closed"):
        raise HTTPException(400, "invalid_request")
    if kind is not None and kind not in INSIGHT_KINDS:
        raise HTTPException(400, "invalid_request")
    tag_id = None
    if tag is not None:
        tag_id = (await _v2_tag_or_404(request, org_id, site_id, tag)).id
    try:
        t_from = parse_ts(from_) if from_ else None
        t_to = parse_ts(to) if to else None
    except ValueError:
        raise HTTPException(400, "invalid_request") from None
    async with org_tx(request, org_id) as tc:
        items = await st(request).insights.list_insights(
            tc, state, kind, tag_id, t_from, t_to, site_id=site_id
        )
    return {"items": items, "next_cursor": None}


@router.post("/api/v1/orgs/{org}/sites/{site}/commands", status_code=201)
async def v2_post_command(
    org: str,
    site: str,
    body: CommandInV2,
    request: Request,
    p: Principal = Depends(require_user),
):
    """command:issue — operator+ in the PATH org (CONTRACT.v2 §1)."""
    org_id, site_id = _v2_scope(org, site, p, need=_OPERATE)
    step_up(p)
    tag = await _v2_tag_or_404(request, org_id, site_id, body.tag_id)
    s = st(request)
    if body.dry_run:
        code, resp = await s.commands.dry_run(
            tag=tag,
            org_id=org_id,
            value=body.value,
            note=body.note,
            user_id=p.user_id,
        )
        return JSONResponse(status_code=code, content=resp)
    code, resp = await s.commands.issue(
        tag=tag,
        org_id=org_id,
        site_id=site_id,
        value=body.value,
        ttl_s=body.ttl_s,
        idempotency_key=body.idempotency_key,
        user_id=p.user_id,
        note=body.note,
    )
    if code in (200, 201):
        async with org_tx(request, org_id) as tc:
            cmd = await s.commands.get_v2(tc, UUID(resp["command_id"]), site_id)
        out = JSONResponse(status_code=code, content={"command": cmd})
    else:
        out = JSONResponse(status_code=code, content=resp)
    if code == 429:
        out.headers["Retry-After"] = str(resp.get("retry_after_s", 1))
    return out


@router.get("/api/v1/orgs/{org}/sites/{site}/commands")
async def v2_list_commands(
    org: str,
    site: str,
    request: Request,
    limit: int = Query(50, ge=1, le=500),
    cursor: str | None = Query(None),
    p: Principal = Depends(require_user),
):
    """command:read — operator+ in the path org (CONTRACT.v2 §1)."""
    org_id, site_id = _v2_scope(org, site, p, need=_OPERATE)
    await _site_or_404(st(request).pools, org_id, site_id)
    async with org_tx(request, org_id) as tc:
        items, next_cursor = await st(request).commands.list_v2(
            tc, site_id, limit, cursor
        )
    return {"items": items, "next_cursor": next_cursor}


@router.get("/api/v1/orgs/{org}/sites/{site}/commands/{command_id}")
async def v2_get_command(
    org: str,
    site: str,
    command_id: str,
    request: Request,
    p: Principal = Depends(require_user),
):
    org_id, site_id = _v2_scope(org, site, p, need=_OPERATE)
    async with org_tx(request, org_id) as tc:
        cmd = await st(request).commands.get_v2(
            tc, _uuid_or_404(command_id, "command"), site_id
        )
    if cmd is None:
        raise HTTPException(404, "command not found")
    return {"command": cmd}


@router.get("/api/v1/orgs/{org}/sites/{site}/health")
async def v2_site_health(
    org: str, site: str, request: Request, p: Principal = Depends(require_user)
):
    """Site liveness rollup: edges of THIS site only + shared substrate
    status (broker/db)."""
    org_id, site_id = _v2_scope(org, site, p)
    await _site_or_404(st(request).pools, org_id, site_id)
    s = st(request)
    async with org_tx(request, org_id) as tc:
        rows = await tc.fetch(
            "SELECT id, name, status, last_hb_at, clock_ok, buffer_depth"
            " FROM edges WHERE site_id=$1 ORDER BY name",
            site_id,
        )
        db_ok = await tc.fetchval("SELECT 1") == 1
    return {
        "edges": [
            {
                "id": str(r["id"]),
                "name": r["name"],
                "status": r["status"],
                "last_hb": iso_z(r["last_hb_at"]) if r["last_hb_at"] else None,
                "clock_ok": r["clock_ok"],
                "buffer_depth": r["buffer_depth"],
            }
            for r in rows
        ],
        "mqtt": "up" if s.mqtt.connected else "down",
        "db": "up" if db_ok else "down",
    }

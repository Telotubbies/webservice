# ruff: noqa: B008  # FastAPI Depends/Query in route defaults
"""v1 compatibility shim REST routes (pinned to config.V1_ORG_ID / V1_SITE_ID)."""

from __future__ import annotations

import time

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field, field_validator

from ..alarming.insights import INSIGHT_KINDS
from ..db.util import finite_or_none, iso_z, parse_ts, utcnow
from ..deps import (
    Scope,
    _mutation_gate,
    _uuid_or_404,
    org_tx,
    require_operator,
    st,
    step_up,
    v1_operate,
    v1_read,
)
from ..iam.auth import Principal
from ..runtime.state import START_TIME

router = APIRouter()


class CommandIn(BaseModel):
    tag: str = Field(min_length=1, max_length=200)
    value: float | bool
    ttl_s: int = Field(default=10, ge=1, le=60)
    idempotency_key: str | None = Field(default=None, min_length=1, max_length=64)
    reason: str | None = Field(default=None, max_length=200)
    dry_run: bool = False

    @field_validator("tag")
    @classmethod
    def tag_charset(cls, v: str) -> str:
        if any(c in v for c in "/ \\?#"):
            raise ValueError("invalid tag name")
        return v


@router.get("/api/tags")
async def list_tags(request: Request, sc: Scope = Depends(v1_read)):
    """v1 shim: the seeded site's tags only — the registry is now multi-org
    (v4 T9), so the compat surface must filter or other orgs' tags would
    leak under plant1-prefixed names."""
    s = st(request)
    await s.registry.maybe_refresh()
    return [
        {
            "name": s.registry.display_name(t),
            "writable": t.writable,
            **({"unit": t.unit} if t.unit else {}),
        }
        for t in sorted(
            s.registry.for_site(sc.site_id),
            key=lambda t: s.registry.display_name(t),
        )
    ]


@router.get("/api/tags/latest")
async def tags_latest_bulk(request: Request, sc: Scope = Depends(v1_read)):
    """All latest values for the site in one call (CONTRACT.v2 `/tags/latest`)."""
    s = st(request)
    await s.registry.maybe_refresh()
    async with org_tx(request, sc.org_id) as tc:
        rows = await tc.fetch("SELECT tag_id, v, q, ts FROM tag_latest")
    out = []
    for r in rows:
        tag = s.registry.by_id(r["tag_id"])
        if tag and tag.site_id == sc.site_id:
            out.append(
                {
                    "name": s.registry.display_name(tag),
                    "v": finite_or_none(r["v"]),
                    "q": r["q"],
                    "ts": iso_z(r["ts"]),
                }
            )
    return out


@router.get("/api/alarm-rules")
async def list_alarm_rules(request: Request, sc: Scope = Depends(v1_read)):
    s = st(request)
    async with org_tx(request, sc.org_id) as tc:
        rows = await tc.fetch(
            "SELECT tag_id, name, kind, threshold, stale_s, deadband, severity,"
            " enabled FROM alarm_rules ORDER BY name"
        )
    out = []
    for r in rows:
        tag = s.registry.by_id(r["tag_id"])
        if tag is not None and tag.site_id != sc.site_id:
            continue
        out.append(
            {
                "tag": s.registry.display_name(tag) if tag else None,
                "name": r["name"],
                "kind": r["kind"],
                "threshold": r["threshold"],
                "stale_s": r["stale_s"],
                "deadband": r["deadband"],
                "severity": r["severity"],
                "enabled": r["enabled"],
            }
        )
    return out


@router.get("/api/tags/{name:path}/latest")
async def tag_latest(name: str, request: Request, sc: Scope = Depends(v1_read)):
    tag = st(request).registry.by_display_name(sc.site_id, name)
    if tag is None:
        raise HTTPException(404, "tag not found or no data yet")
    async with org_tx(request, sc.org_id) as tc:
        row = await tc.fetchrow("SELECT v, q, ts FROM tag_latest WHERE tag_id=$1", tag.id)
    if row is None:
        raise HTTPException(404, "tag not found or no data yet")
    return {
        "name": name,
        "v": finite_or_none(row["v"]),
        "q": row["q"],
        "ts": iso_z(row["ts"]),
    }


@router.get("/api/tags/{name:path}/history")
async def tag_history(
    name: str,
    request: Request,
    from_: str | None = Query(None, alias="from"),
    to: str | None = Query(None),
    limit: int = Query(500, ge=1, le=5000),
    sc: Scope = Depends(v1_read),
):
    tag = st(request).registry.by_display_name(sc.site_id, name)
    if tag is None:
        return []
    try:
        t_from = parse_ts(from_) if from_ else None
        t_to = parse_ts(to) if to else None
    except ValueError:
        raise HTTPException(400, "invalid_request") from None
    async with org_tx(request, sc.org_id) as tc:
        rows = await tc.fetch(
            "SELECT v, q, ts FROM (SELECT v, q, ts FROM tag_history WHERE tag_id=$1"
            " AND ($2::timestamptz IS NULL OR ts >= $2) AND ($3::timestamptz IS NULL OR ts <= $3)"
            " ORDER BY ts DESC LIMIT $4) x ORDER BY ts ASC",
            tag.id, t_from, t_to, limit,
        )
    return [{"v": finite_or_none(r["v"]), "q": r["q"], "ts": iso_z(r["ts"])} for r in rows]


@router.get("/api/tags/{name:path}/availability")
async def tag_availability(
    name: str,
    request: Request,
    from_: str | None = Query(None, alias="from"),
    to: str | None = Query(None),
    sc: Scope = Depends(v1_read),
):
    """Share of samples with quality 'good' in the window (SLO SLI).
    Only as deep as tag_history retention (HISTORY_MAX_AGE_S)."""
    tag = st(request).registry.by_display_name(sc.site_id, name)
    try:
        t_from = parse_ts(from_) if from_ else None
        t_to = parse_ts(to) if to else utcnow()
    except ValueError:
        raise HTTPException(400, "invalid_request") from None
    out = {
        "name": name,
        "from": iso_z(t_from) if t_from else None,
        "to": iso_z(t_to),
        "samples": 0,
        "good_frac": None,
        "uptime": None,
        "down_s": None,
    }
    if tag is None:
        return out
    async with org_tx(request, sc.org_id) as tc:
        row = await tc.fetchrow(
            "SELECT count(*) AS n, count(*) FILTER (WHERE q='good') AS good,"
            " min(ts) AS first FROM tag_history WHERE tag_id=$1"
            " AND ($2::timestamptz IS NULL OR ts >= $2) AND ts <= $3",
            tag.id, t_from, t_to,
        )
    if row["n"]:
        frac = row["good"] / row["n"]
        start = max(t_from, row["first"]) if t_from else row["first"]
        out.update(
            samples=row["n"],
            good_frac=frac,
            uptime=frac,
            down_s=round((1 - frac) * (t_to - start).total_seconds(), 1),
        )
    return out


@router.post("/api/commands", status_code=201)
async def post_command(
    body: CommandIn, request: Request, sc: Scope = Depends(v1_operate)
):
    step_up(sc.p)
    s = st(request)
    tag = s.registry.by_display_name(sc.site_id, body.tag)
    if body.dry_run:
        code, resp = await s.commands.dry_run(
            tag=tag,
            org_id=sc.org_id,
            value=body.value,
            note=body.reason,
            user_id=sc.p.user_id,
        )
        return JSONResponse(status_code=code, content=resp)
    code, resp = await s.commands.issue(
        tag=tag,
        org_id=sc.org_id,
        site_id=sc.site_id,
        value=body.value,
        ttl_s=body.ttl_s,
        idempotency_key=body.idempotency_key,
        user_id=sc.p.user_id,
        note=body.reason,
    )
    out = JSONResponse(status_code=code, content=resp)
    if code == 429:
        out.headers["Retry-After"] = str(resp.get("retry_after_s", 1))
    return out


@router.get("/api/commands")
async def list_commands(
    request: Request,
    limit: int = Query(50, ge=1, le=500),
    tag: str | None = None,
    user: str | None = None,
    sc: Scope = Depends(v1_operate),
):
    async with org_tx(request, sc.org_id) as tc:
        return await st(request).commands.list(tc, limit, tag, user, site_id=sc.site_id)


@router.get("/api/commands/{cid}")
async def get_command(cid: str, request: Request, sc: Scope = Depends(v1_operate)):
    async with org_tx(request, sc.org_id) as tc:
        cmd = await st(request).commands.get(tc, _uuid_or_404(cid, "command"))
    if cmd is None:
        raise HTTPException(404, "command not found")
    return cmd


@router.get("/api/alarms")
async def list_alarms(
    request: Request,
    status: str | None = Query(None),
    severity: str | None = Query(None),
    limit: int = Query(100, ge=1, le=500),
    sc: Scope = Depends(v1_read),
):
    async with org_tx(request, sc.org_id) as tc:
        return await st(request).alarms.list_alarms(
            tc, status, severity, limit, site_id=sc.site_id
        )


@router.get("/api/insights")
async def list_insights(
    request: Request,
    state: str | None = Query(None),
    kind: str | None = Query(None),
    tag: str | None = Query(None),
    from_: str | None = Query(None, alias="from"),
    to: str | None = Query(None),
    sc: Scope = Depends(v1_read),
):
    """Engine-generated insights (doc 19 §4.3) — additive v1 endpoint."""
    s = st(request)
    if state is not None and state not in ("open", "closed"):
        raise HTTPException(400, "invalid_request")
    if kind is not None and kind not in INSIGHT_KINDS:
        raise HTTPException(400, "invalid_request")
    tag_id = None
    if tag is not None:
        t = s.registry.by_display_name(sc.site_id, tag)
        if t is None:
            return []
        tag_id = t.id
    try:
        t_from = parse_ts(from_) if from_ else None
        t_to = parse_ts(to) if to else None
    except ValueError:
        raise HTTPException(400, "invalid_request") from None
    async with org_tx(request, sc.org_id) as tc:
        return await s.insights.list_insights(
            tc, state, kind, tag_id, t_from, t_to, site_id=sc.site_id
        )


@router.post("/api/alarms/{alarm_id}/ack")
async def ack_alarm(
    alarm_id: str, request: Request, sc: Scope = Depends(v1_operate)
):
    uid = sc.p.user_id
    await _mutation_gate(request, uid)
    async with org_tx(request, sc.org_id, uid) as tc:
        alarm = await st(request).alarms.ack(
            tc, _uuid_or_404(alarm_id, "alarm"), uid,
            f"user:{uid}", site_id=sc.site_id,
        )
    if alarm is None:
        raise HTTPException(404, "alarm not found")
    return alarm


@router.get("/api/system/health")
async def system_health(request: Request, p: Principal = Depends(require_operator)):
    """Detail health — operator+ only (v4 T8, doc 20 §3.3)."""
    s = st(request)
    return {
        "mqtt": {"connected": s.mqtt.connected},
        "edge": {
            "last_heartbeat_ts": s.edge["last_heartbeat_ts"],
            "clock_ok": s.edge["clock_ok"],
        },
        "backend": {
            "uptime_s": round(time.monotonic() - START_TIME, 1),
            "ws_clients": s.ws.client_count(),
            "ws_msgs_dropped": s.ws.total_dropped,
            "mqtt_ingest_dropped": s.mqtt.dropped_msgs,
            **s.counters,
            **s.reconciler.counters,
            **s.alarms.counters,
            **s.insights.counters,
        },
    }

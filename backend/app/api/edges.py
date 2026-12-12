# ruff: noqa: B008  # FastAPI Depends/Query in route defaults
"""Edge gateway provisioning, credential rotation, enrollment, and disable routes."""

from __future__ import annotations

import base64
import contextlib
import logging
import math
import secrets
import uuid
from datetime import timedelta
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field

from ..core import config
from ..core.observability import _client_ip
from ..db import audit
from ..db.context import global_tx, tenant_tx
from ..db.util import iso_z, utcnow
from ..deps import (
    _CONFIG,
    _mutation_gate,
    _site_or_404,
    _uuid_or_404,
    _v2_scope,
    require_user,
    st,
)
from ..edge import credpush, enroll_codes
from ..edge.dynsec import (
    DynsecError,
    edge_acls,
    edge_client_name,
    edge_role_name,
    fingerprint,
    new_secret,
)
from ..iam.auth import Principal
from ..tenancy import plans

log = logging.getLogger("backend.main")
router = APIRouter()

ENROLL_BODY_MAX = 1024


class EdgeIn(BaseModel):
    name: str = Field(min_length=1, max_length=80)


class EnrollIn(BaseModel):
    code: str = Field(min_length=1, max_length=64)


def _edge_json(r, latest_ident=None) -> dict:
    return {
        "id": str(r["id"]),
        "org_id": str(r["org_id"]),
        "site_id": str(r["site_id"]),
        "name": r["name"],
        "status": r["status"],
        "mqtt_username": r["mqtt_username"],
        "credential_version": r["credential_version"],
        "last_hb_at": iso_z(r["last_hb_at"]) if r["last_hb_at"] else None,
        "clock_ok": r["clock_ok"],
        "adapter": r["adapter"],
        "config_version": r["config_version"],
        "config_applied": r["config_applied"],
        "config_error": r["config_error"],
        # the reconciler recreated a lost credential: broker is live, nobody
        # holds the secret — rotate to regain access (doc 17 §6)
        "needs_rotation": bool(latest_ident and not latest_ident["secret_issued"]),
    }


def _read_ca_pem() -> str:
    if not config.MQTT_CA_FILE:
        return ""
    try:
        with open(config.MQTT_CA_FILE, encoding="utf-8") as f:
            return f.read()
    except OSError:
        log.warning("MQTT_CA_FILE unreadable for enroll response")
        return ""


async def _issue_enroll_code(tc, eid: UUID, user_id: UUID | None):
    """New one-time code for an edge; unused older codes are voided. Only the
    sha256 is stored (spec 5.1)."""
    code = enroll_codes.new_code()
    expires = utcnow() + timedelta(seconds=enroll_codes.CODE_TTL_S)
    await tc.execute(
        "UPDATE edge_enrollments SET used_at=now()"
        " WHERE edge_id=$1 AND used_at IS NULL",
        eid,
    )
    await tc.execute(
        "INSERT INTO edge_enrollments(org_id, edge_id, code_hash, expires_at,"
        " created_by) VALUES ($1,$2,$3,$4,$5)",
        tc.org_id, eid, enroll_codes.hash_code(code), expires, user_id,
    )
    return code, expires


async def _rotate_edge_credential(
    request: Request,
    pool,
    org_id: UUID,
    site_id: UUID,
    eid: UUID,
    *,
    actor: str,
    user_id: UUID | None,
    action: str,
    audit_detail: dict | None = None,
) -> dict | None:
    """Mint credential version n+1 on the edge's role (doc 17 §5): broker
    client first, then the rows; the previous active identity drops to grace."""
    async with tenant_tx(pool, org_id) as tc:
        maxv = (
            await tc.fetchval(
                "SELECT max(version) FROM edge_identities WHERE edge_id=$1", eid
            )
            or 0
        )
    version = int(maxv) + 1
    username = edge_client_name(eid, version)
    secret = new_secret()
    fp = fingerprint(secret)
    try:
        await st(request).dynsec.ensure_role(
            edge_role_name(eid), edge_acls(org_id, site_id, eid)
        )
        await st(request).dynsec.create_client(username, secret, edge_role_name(eid))
    except DynsecError as exc:
        log.warning("edge rotation failed at broker", extra={"error": str(exc)})
        return None
    async with tenant_tx(pool, org_id, user_id) as tc:
        await tc.execute(
            "UPDATE edge_identities SET status='grace', rotated_at=now(),"
            " grace_until=now() + $2::int * interval '1 second'"
            " WHERE edge_id=$1 AND status='active'",
            eid, int(config.EDGE_CRED_GRACE_S),
        )
        await tc.execute(
            "INSERT INTO edge_identities(org_id, edge_id, version, username,"
            " fingerprint, status, secret_issued) VALUES ($1,$2,$3,$4,$5,'active',true)",
            org_id, eid, version, username, fp,
        )
        await tc.execute(
            "UPDATE edges SET credential_version=$2, mqtt_username=$3,"
            " credential_fingerprint=$4 WHERE id=$1",
            eid, version, username, fp,
        )
        await audit.append(
            tc,
            actor,
            action,
            {"edge_id": str(eid), "username": username},
            {"credential_version": version, **(audit_detail or {})},
        )
        await tc.execute("SELECT pg_notify('wds_edges', $1)", str(eid))
    await st(request).registry.refresh()
    return {"version": version, "username": username, "secret": secret}


@router.get("/api/v1/orgs/{org}/sites/{site}/edges")
async def list_edges(
    org: str, site: str, request: Request, p: Principal = Depends(require_user)
):
    org_id, site_id = _v2_scope(org, site, p)
    await _site_or_404(st(request).pools, org_id, site_id)
    async with tenant_tx(st(request).pools.app, org_id) as tc:
        rows = await tc.fetch(
            "SELECT id, org_id, site_id, name, status, mqtt_username,"
            " credential_version, last_hb_at, clock_ok, adapter,"
            " config_version, config_applied, config_error FROM edges"
            " WHERE site_id=$1 ORDER BY name",
            site_id,
        )
        latest = await tc.fetch(
            "SELECT DISTINCT ON (edge_id) edge_id, secret_issued"
            " FROM edge_identities ORDER BY edge_id, version DESC"
        )
    latest_by_edge = {r["edge_id"]: r for r in latest}
    return {"items": [_edge_json(r, latest_by_edge.get(r["id"])) for r in rows]}


@router.post("/api/v1/orgs/{org}/sites/{site}/edges", status_code=201)
async def provision_edge(
    org: str,
    site: str,
    body: EdgeIn,
    request: Request,
    p: Principal = Depends(require_user),
):
    """Provision an edge + its first MQTT credential (doc 17 §5)."""
    org_id, site_id = _v2_scope(org, site, p, need=_CONFIG)
    await _site_or_404(st(request).pools, org_id, site_id)
    await _mutation_gate(request, p.user_id)
    eid = uuid.uuid4()
    version = 1
    username = edge_client_name(eid, version)
    secret = new_secret()
    fp = fingerprint(secret)
    try:
        await st(request).dynsec.ensure_role(
            edge_role_name(eid), edge_acls(org_id, site_id, eid)
        )
        await st(request).dynsec.create_client(username, secret, edge_role_name(eid))
    except DynsecError as exc:
        log.warning("edge provisioning failed at broker", extra={"error": str(exc)})
        return JSONResponse(status_code=503, content={"detail": "provisioning_failed"})
    async with tenant_tx(st(request).pools.app, org_id, p.user_id) as tc:
        await plans.check_limit(tc, org_id, "max_edges")
        await tc.execute(
            "INSERT INTO edges(id, org_id, site_id, name, status, mqtt_username,"
            " credential_version, credential_fingerprint)"
            " VALUES ($1,$2,$3,$4,'active',$5,1,$6)",
            eid, org_id, site_id, body.name, username, fp,
        )
        await tc.execute(
            "INSERT INTO edge_identities(org_id, edge_id, version, username,"
            " fingerprint, status, secret_issued) VALUES ($1,$2,$3,$4,$5,'active',true)",
            org_id, eid, version, username, fp,
        )
        await audit.append(
            tc,
            f"user:{p.user_id}",
            "edge.provisioned",
            {"edge_id": str(eid), "username": username},
            {"name": body.name},
        )
        enroll_code, enroll_expires = await _issue_enroll_code(tc, eid, p.user_id)
        await tc.execute("SELECT pg_notify('wds_edges', $1)", str(eid))
    await st(request).registry.refresh()
    edge = {
        "id": str(eid),
        "org_id": str(org_id),
        "site_id": str(site_id),
        "name": body.name,
        "status": "active",
        "mqtt_username": username,
        "credential_version": version,
        "needs_rotation": False,
        "config_version": 0,
        "config_applied": None,
        "config_error": None,
    }
    return {
        "edge": edge,
        "secret": secret,
        "enroll_code": enroll_code,
        "enroll_expires_at": iso_z(enroll_expires),
    }


@router.post("/api/v1/orgs/{org}/sites/{site}/edges/{edge_id}/rotate")
async def rotate_edge(
    org: str,
    site: str,
    edge_id: str,
    request: Request,
    p: Principal = Depends(require_user),
):
    """Rotate the edge credential (doc 17 §5)."""
    org_id, site_id = _v2_scope(org, site, p, need=_CONFIG)
    await _mutation_gate(request, p.user_id)
    eid = _uuid_or_404(edge_id, "edge")
    async with tenant_tx(st(request).pools.app, org_id) as tc:
        edge = await tc.fetchrow(
            "SELECT id, status FROM edges WHERE id=$1 AND site_id=$2", eid, site_id
        )
        if edge is None:
            raise HTTPException(404, "edge not found")
        if edge["status"] != "active":
            raise HTTPException(409, "edge_not_active")
    cred = await _rotate_edge_credential(
        request,
        st(request).pools.app,
        org_id,
        site_id,
        eid,
        actor=f"user:{p.user_id}",
        user_id=p.user_id,
        action="edge.rotated",
    )
    if cred is None:
        return JSONResponse(status_code=503, content={"detail": "provisioning_failed"})
    credpush.push_cred(
        st(request).mqtt,
        org_id,
        site_id,
        eid,
        cred["version"],
        cred["username"],
        cred["secret"],
    )
    return {
        "edge_id": str(eid),
        "credential_version": cred["version"],
        "mqtt_username": cred["username"],
        "secret": cred["secret"],
        "grace_s": int(config.EDGE_CRED_GRACE_S),
    }


@router.post("/api/v1/orgs/{org}/sites/{site}/edges/{edge_id}/enroll-code")
async def new_enroll_code(
    org: str,
    site: str,
    edge_id: str,
    request: Request,
    p: Principal = Depends(require_user),
):
    """Fresh 30-min enrollment code for an edge (e.g. the first one expired)."""
    org_id, site_id = _v2_scope(org, site, p, need=_CONFIG)
    await _mutation_gate(request, p.user_id)
    eid = _uuid_or_404(edge_id, "edge")
    async with tenant_tx(st(request).pools.app, org_id, p.user_id) as tc:
        edge = await tc.fetchrow(
            "SELECT id, status FROM edges WHERE id=$1 AND site_id=$2", eid, site_id
        )
        if edge is None:
            raise HTTPException(404, "edge not found")
        if edge["status"] != "active":
            raise HTTPException(409, "edge_not_active")
        code, expires = await _issue_enroll_code(tc, eid, p.user_id)
        await audit.append(
            tc,
            f"user:{p.user_id}",
            "edge.enroll_code_issued",
            {"edge_id": str(eid)},
            None,
        )
    return {"enroll_code": code, "enroll_expires_at": iso_z(expires)}


@router.post("/api/v1/edge/enroll")
async def edge_enroll(request: Request):
    """Exchange a one-time code for the gateway identity (spec 5.1)."""
    s = st(request)
    ip = _client_ip(request)
    if not await s.enroll_limiter.allow(ip):
        retry = await s.enroll_limiter.retry_after(ip)
        raise HTTPException(
            status_code=429,
            detail="rate_limited",
            headers={"Retry-After": str(max(1, math.ceil(retry)))},
        )
    raw = await request.body()
    if len(raw) > ENROLL_BODY_MAX:
        raise HTTPException(413, "body_too_large")
    try:
        body = EnrollIn.model_validate_json(raw)
    except ValueError:
        raise HTTPException(422, "invalid_body") from None
    code_hash = enroll_codes.hash_code(body.code)
    if code_hash is None:
        raise HTTPException(404, "unknown_code")
    async with global_tx(s.pools.system) as conn:
        row = await conn.fetchrow(
            "SELECT en.id, en.org_id, en.edge_id, en.expires_at, en.used_at,"
            " e.site_id, e.status, o.deleted_at AS org_deleted_at"
            " FROM edge_enrollments en"
            " JOIN edges e ON e.org_id=en.org_id AND e.id=en.edge_id"
            " JOIN organizations o ON o.id=en.org_id"
            " WHERE en.code_hash=$1",
            code_hash,
        )
    if row is None:
        raise HTTPException(404, "unknown_code")
    if row["org_deleted_at"] is not None:
        raise HTTPException(410, "org_deleted")
    if row["status"] != "active":
        raise HTTPException(410, "edge_disabled")
    if row["used_at"] is not None:
        raise HTTPException(410, "code_used")
    if row["expires_at"] <= utcnow():
        raise HTTPException(410, "code_expired")
    org_id, site_id, eid = row["org_id"], row["site_id"], row["edge_id"]
    async with tenant_tx(s.pools.system, org_id) as tc:
        won = await tc.fetchval(
            "UPDATE edge_enrollments SET used_at=now() WHERE id=$1"
            " AND used_at IS NULL AND expires_at > now() RETURNING id",
            row["id"],
        )
    if won is None:
        raise HTTPException(410, "code_used")
    cred = await _rotate_edge_credential(
        request,
        s.pools.system,
        org_id,
        site_id,
        eid,
        actor=f"edge:{eid}",
        user_id=None,
        action="edge.enrolled",
        audit_detail={"enrollment_id": str(row["id"]), "ip": ip},
    )
    if cred is None:
        async with tenant_tx(s.pools.system, org_id) as tc:
            await tc.execute(
                "UPDATE edge_enrollments SET used_at=NULL WHERE id=$1", row["id"]
            )
        return JSONResponse(status_code=503, content={"detail": "provisioning_failed"})
    return JSONResponse(
        headers={"Cache-Control": "no-store"},
        content={
            "org_id": str(org_id),
            "site_id": str(site_id),
            "edge_id": str(eid),
            "mqtt_host": config.PUBLIC_MQTT_HOST or request.url.hostname or "localhost",
            "mqtt_port": config.PUBLIC_MQTT_PORT,
            "ca_pem": _read_ca_pem(),
            "mqtt_username": cred["username"],
            "mqtt_password": cred["secret"],
            "state_key": base64.urlsafe_b64encode(secrets.token_bytes(32)).decode(),
        },
    )


@router.post("/api/v1/orgs/{org}/sites/{site}/edges/{edge_id}/disable")
async def disable_edge(
    org: str,
    site: str,
    edge_id: str,
    request: Request,
    p: Principal = Depends(require_user),
):
    """Disable the edge: every credential version is disabled at the broker."""
    org_id, site_id = _v2_scope(org, site, p, need=_CONFIG)
    await _mutation_gate(request, p.user_id)
    eid = _uuid_or_404(edge_id, "edge")
    async with tenant_tx(st(request).pools.app, org_id, p.user_id) as tc:
        edge = await tc.fetchrow(
            "SELECT id, status FROM edges WHERE id=$1 AND site_id=$2", eid, site_id
        )
        if edge is None:
            raise HTTPException(404, "edge not found")
        usernames = [
            r["username"]
            for r in await tc.fetch(
                "UPDATE edge_identities SET status='disabled'"
                " WHERE edge_id=$1 AND status<>'disabled' RETURNING username",
                eid,
            )
        ]
        await tc.execute("UPDATE edges SET status='disabled' WHERE id=$1", eid)
        await audit.append(
            tc, f"user:{p.user_id}", "edge.disabled", {"edge_id": str(eid)}, None
        )
        await tc.execute("SELECT pg_notify('wds_edges', $1)", str(eid))
    for username in usernames:
        with contextlib.suppress(DynsecError):
            await st(request).dynsec.disable_client(username)
    await st(request).registry.refresh()
    return {"edge_id": str(eid), "status": "disabled"}

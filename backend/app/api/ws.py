"""WebSocket endpoints (/ws v1 shim and /ws/v1 CONTRACT.v2)."""

from __future__ import annotations

import asyncio
import contextlib
import json
import logging
import time
from uuid import UUID

from fastapi import APIRouter, WebSocket, WebSocketDisconnect

from ..core import config
from ..core.observability import _client_ip
from ..db.util import iso_z
from ..deps import _effective_org_roles
from ..edge.ws import WSAuthError, WSManager, origin_allowed, read_auth_frame
from ..iam.security import AuthError

log = logging.getLogger("backend.main")
router = APIRouter()


async def _close_at_exp(client, exp: float) -> None:
    """Close the socket at token exp + 30 s (ADR-12 WS section)."""
    delay = exp + 30 - time.time()
    if delay <= 0:
        delay = 0.01
    try:
        await asyncio.sleep(delay)
        with contextlib.suppress(Exception):
            await client.ws.close(code=4401)
    except asyncio.CancelledError:
        raise


@router.websocket("/ws")      # v1 compat shim — pins the seeded org's site
@router.websocket("/ws/v1")   # CONTRACT.v2 §5 — auth frame MUST carry site_id
async def ws_endpoint(ws: WebSocket):
    await ws.accept()
    manager: WSManager = ws.app.state.st.ws
    ip = _client_ip(ws)
    if not origin_allowed(
        ws.headers.get("origin"),
        ws.headers.get("host"),
        config.ALLOWED_ORIGINS,
        dev=config.APP_ENV in ("dev", "test"),
    ):
        log.info(
            "ws origin rejected — closing 4403",
            extra={"origin": ws.headers.get("origin"), "ip": ip},
        )
        with contextlib.suppress(Exception):
            await ws.close(code=4403)
        return
    if not await manager.acquire_ip(ip, config.RATE_WS_PER_IP):
        log.info("ws per-ip connection cap — closing 4403", extra={"ip": ip})
        with contextlib.suppress(Exception):
            await ws.close(code=4403)
        return
    try:
        try:
            frame = await read_auth_frame(ws)
            p = await ws.app.state.st.auth.authenticate(frame["token"] or None)
        except WSAuthError as e:
            log.info("ws auth failed — closing 4401", extra={"reason": str(e)})
            with contextlib.suppress(Exception):
                await ws.close(code=4401)
            return
        except AuthError as e:
            log.info("ws auth failed — closing 4401", extra={"reason": e.detail})
            with contextlib.suppress(Exception):
                await ws.close(code=4401)
            return
        if not p.member:
            log.info("ws authenticated but not a member — closing 4403")
            with contextlib.suppress(Exception):
                await ws.close(code=4403)
            return

        v2 = ws.url.path == "/ws/v1"
        site_s = frame["site_id"]
        if site_s is None:
            if v2:
                log.info("ws /ws/v1 auth frame without site_id — closing 4401")
                with contextlib.suppress(Exception):
                    await ws.close(code=4401)
                return
            site_id = config.V1_SITE_ID  # v1 shim: seeded site implicitly
        else:
            try:
                site_id = UUID(site_s)
            except ValueError:
                with contextlib.suppress(Exception):
                    await ws.close(code=4403)
                return
        st_ = ws.app.state.st
        await st_.registry.maybe_refresh()
        org_id = st_.registry.site_org(site_id)
        if org_id is None:                      # cold cache — retry once
            await st_.registry.refresh()
            org_id = st_.registry.site_org(site_id)
        roles = _effective_org_roles(p)
        if org_id is None or org_id not in roles:
            log.info(
                "ws site not visible to principal — closing 4403",
                extra={"site": str(site_id)},
            )
            with contextlib.suppress(Exception):
                await ws.close(code=4403)
            return
        if not await manager.acquire_sub(p.sub, config.RATE_WS_PER_USER):
            log.info("ws per-user connection cap — closing 4403")
            with contextlib.suppress(Exception):
                await ws.close(code=4403)
            return
        client = await manager.connect(
            ws,
            roles[org_id],
            sub=p.sub,
            sid=p.sid,
            org_id=org_id,
            org_roles=roles,
            user_id=p.user_id,
        )
        pump: asyncio.Task | None = None
        exp_task: asyncio.Task | None = None
        if p.exp:
            exp_task = asyncio.create_task(_close_at_exp(client, p.exp))
        try:
            pump = asyncio.create_task(manager.pump(client))
            if org_id == config.V1_ORG_ID:
                with contextlib.suppress(asyncio.QueueFull):
                    client.queue.put_nowait(st_.health_event())
            while True:
                text = await ws.receive_text()
                try:
                    msg = json.loads(text)
                except json.JSONDecodeError:
                    continue
                if isinstance(msg, dict) and msg.get("type") == "ping":
                    with contextlib.suppress(asyncio.QueueFull):
                        client.queue.put_nowait({"type": "pong", "ts": iso_z()})
        except WebSocketDisconnect:
            pass
        finally:
            if exp_task is not None:
                exp_task.cancel()
                with contextlib.suppress(asyncio.CancelledError):
                    await exp_task
            if pump is not None:
                pump.cancel()
                with contextlib.suppress(asyncio.CancelledError):
                    await pump
            await manager.disconnect(client)
            await manager.release_sub(p.sub)
    finally:
        await manager.release_ip(ip)

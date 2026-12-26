"""WebSocket fan-out manager.

Each connected client owns a bounded asyncio.Queue. broadcast() is
non-blocking: if a client's queue is full the OLDEST message is dropped (a
slow consumer must not stall the fan-out loop — see SDLC 06 §4 backpressure).
Drop-oldest events are counted and logged (throttled).
"""

from __future__ import annotations

import asyncio
import json
import logging
import time
from dataclasses import dataclass, field
from typing import Any
from urllib.parse import urlparse
from uuid import UUID, uuid4

from fastapi import WebSocket
from fastapi.responses import JSONResponse

from ..iam.auth import OPERATOR_ROLES

log = logging.getLogger("backend.ws")

QUEUE_MAX = 256
_MAX_PENDING_FANOUT = 1024
_DROP_LOG_EVERY = 50
RESYNC_MIN_S = 5.0  # at most one overflow `resync` notice per client per window
AUTH_TIMEOUT_S = 5.0


# ── Origin policy ───────────────────────────────────────────────────────────
_LOOPBACK = {"localhost", "127.0.0.1", "::1", "[::1]"}


def _hostname(netloc: str) -> str:
    h, sep, port = netloc.rpartition(":")
    if sep and port.isdigit():
        return h.strip("[]")
    return netloc.strip("[]")


def origin_allowed(origin: str | None, host: str | None,
                   allowlist: list[str] | None, dev: bool = False) -> bool:
    """Origin gate shared by the WS upgrade (v4 T4) and REST mutations
    (v4 T14, OriginGuardMiddleware).

    - No Origin header -> allowed: browsers always send Origin on a WebSocket
      upgrade, so absence means a non-browser client (curl, python-websockets,
      edge tooling). Cross-site WS hijacking needs a browser — which always
      sends Origin — so this carve-out doesn't weaken the check.
    - `allowlist` (ALLOWED_ORIGINS env) entries match the Origin exactly.
    - Same-origin is always allowed: Origin's host[:port] == Host header.
    - `dev` (APP_ENV != prod): loopback-to-loopback is allowed too — vite's
      dev proxy rewrites Host but not Origin, so a dev-server page would
      otherwise 4403 forever on a random port.
    - Everything else (cross-origin, "null", unparseable) -> reject 4403.
    """
    if not origin:
        return True
    o = origin.strip().rstrip("/")
    if allowlist and o in {a.strip().rstrip("/") for a in allowlist}:
        return True
    if not host:
        return False
    netloc = urlparse(o).netloc.lower()
    host_l = host.strip().lower()
    if netloc and netloc == host_l:
        return True
    if dev and netloc:
        return (_hostname(netloc) in _LOOPBACK
                and _hostname(host_l) in _LOOPBACK)
    return False


_MUTATING_METHODS = frozenset({"POST", "PUT", "PATCH", "DELETE"})


class OriginGuardMiddleware:
    """REST counterpart of the WS Origin gate (v4 T14; CONTRACT.v2 §2,
    ADR-12 §8): a mutating ``/api`` request that CARRIES an ``Origin``
    header must satisfy the same allowlist/same-origin policy as a
    WebSocket upgrade — a mismatch is refused 403 before routing, so a
    cross-site page can never ride the API from a user's browser.

    A MISSING ``Origin`` is allowed — the documented WS carve-out applied
    to REST for the same reasons:

    - browsers ALWAYS send ``Origin`` on cross-origin mutations (and on
      every non-GET fetch), so the header's presence is exactly the
      browser case this gate exists to police;
    - non-browser clients — curl, pytest, the IdP's server-side
      backchannel logout POST — send no ``Origin`` and would be
      unfixable collateral;
    - the API authenticates with bearer tokens, not ambient cookie
      credentials, so a forged cross-site form can't ride a session —
      the check is defense in depth, not the CSRF control itself.

    Pure ASGI (no Request construction): scope headers are lower-case
    bytes, so the lookup is a straight dict read. The policy callable is
    injected so the gate stays environment-agnostic — main.py wires it to
    :func:`origin_allowed` with the live ``ALLOWED_ORIGINS``/``APP_ENV``.
    """

    def __init__(self, app, is_allowed) -> None:
        self.app = app
        # (origin, host) -> bool — injected so tests can stub the policy
        self._is_allowed = is_allowed

    async def __call__(self, scope, receive, send):
        path = scope.get("path", "")
        if (scope.get("type") != "http"
                or scope.get("method") not in _MUTATING_METHODS
                or not (path == "/api" or path.startswith("/api/"))):
            await self.app(scope, receive, send)
            return
        headers = {}
        for k, v in scope.get("headers", []):
            headers[k.decode("latin-1")] = v.decode("latin-1", "replace")
        if not self._is_allowed(headers.get("origin"), headers.get("host")):
            log.info("rest mutation rejected by origin gate",
                     extra={"origin": headers.get("origin"),
                            "method": scope.get("method"),
                            "path": scope.get("path")})
            response = JSONResponse(
                status_code=403, content={"detail": "origin not allowed"})
            await response(scope, receive, send)
            return
        await self.app(scope, receive, send)


# ── First-frame auth ────────────────────────────────────────────────────────
class WSAuthError(Exception):
    """First frame wasn't a well-formed {"type":"auth"} message in time."""


async def read_auth_frame(ws: WebSocket) -> dict:
    """Read the first-frame auth message; returns the decoded frame dict.

    Shape (CONTRACT.v2 §5): {"type":"auth","token":"<access JWT>",
    "site_id"?: "<site uuid>"} — `site_id` selects the connection's site
    (required on /ws/v1; /ws v1 compat defaults to the seeded shim site).

    The token moved out of `?token=` (v4 T3) — query strings end up in
    access logs and proxy traces. Anything that isn't {"type":"auth"} on the
    first frame — a data frame sent pre-auth, a BINARY frame (receive_text
    raises KeyError on one; receive() is used so it's a clean WSAuthError),
    malformed JSON, disconnect, or silence past AUTH_TIMEOUT_S — raises
    WSAuthError; the endpoint closes 4401.
    """
    try:
        message = await asyncio.wait_for(ws.receive(), timeout=AUTH_TIMEOUT_S)
    except TimeoutError as e:
        raise WSAuthError("no auth frame") from e
    # websocket.disconnect, or a receive carrying bytes instead of text
    if message.get("type") != "websocket.receive" or not isinstance(
        message.get("text"), str
    ):
        raise WSAuthError("first frame not a text frame")
    try:
        msg = json.loads(message["text"])
    except (json.JSONDecodeError, RecursionError) as e:   # deep nesting -> RecursionError
        raise WSAuthError("auth frame not JSON") from e
    if not isinstance(msg, dict) or msg.get("type") != "auth":
        raise WSAuthError("first frame not auth")
    token = msg.get("token", "")
    # enforced now, not just at T5: a malformed token type must be an auth
    # failure (4401), never silently coerced to anonymous
    if not isinstance(token, str):
        raise WSAuthError("token not a string")
    site_id = msg.get("site_id")
    if site_id is not None and not isinstance(site_id, str):
        raise WSAuthError("site_id not a string")
    return {"token": token, "site_id": site_id}


# ── Clients + fan-out ───────────────────────────────────────────────────────
@dataclass(eq=False)  # identity hash — instances live in a set
class Client:
    ws: WebSocket
    role: str                   # role in the v1 shim org (compat display)
    org_id: UUID | None = None  # org of the site this connection serves
    sub: str = ""               # IdP subject — for wds_authz eviction (v4 T5)
    sid: str = ""               # OIDC session id — revoked_sessions eviction
    user_id: UUID | None = None  # users.id — the authz sweep's stable key
    # org_id -> role, from the principal's memberships (v4 T9): broadcast
    # scoping — a client only receives events for orgs it belongs to.
    org_roles: dict = field(default_factory=dict)
    queue: asyncio.Queue = field(default_factory=lambda: asyncio.Queue(QUEUE_MAX))
    dropped: int = 0
    # set when broadcast() had to drop an event for this client; pump() turns
    # it into one {"type":"resync"} frame so the loss is never silent
    resync_pending: bool = False
    last_resync: float = field(default_factory=lambda: -RESYNC_MIN_S)
    connected_at: float = field(default_factory=time.monotonic)


class WSManager:
    def __init__(self, instance_id: str | None = None) -> None:
        self._clients: set[Client] = set()
        self._lock = asyncio.Lock()
        self._by_ip: dict[str, int] = {}
        self._by_sub: dict[str, int] = {}
        self.total_dropped = 0
        self.instance_id: str = instance_id or uuid4().hex
        self._broker: Any = None
        self._fanout_publish: bool = False
        self._deliver_local: bool = True
        self._pending_publishes: set[asyncio.Task[Any]] = set()

    def configure_fanout(
        self,
        broker: Any,
        role: str,
        *,
        instance_id: str | None = None,
    ) -> None:
        """Configure cross-replica RabbitMQ WS fan-out for this process role.

        - `role == "all"` or disabled broker: local delivery only (no broker publish).
        - `role == "api"` with enabled broker: deliver locally AND publish to `wds.events`.
        - `role in ("worker", "scheduler")` with enabled broker: publish to `wds.events` only.
        """
        if instance_id is not None:
            self.instance_id = instance_id
        enabled = broker is not None and bool(getattr(broker, "enabled", False))
        self._broker = broker if enabled else None
        self._fanout_publish = enabled and role != "all"
        self._deliver_local = role in ("all", "api")

    async def drain_fanout(self, timeout: float = 2.0) -> None:
        """Wait briefly for in-flight background fan-out publishes during shutdown."""
        if not self._pending_publishes:
            return
        pending = list(self._pending_publishes)
        _done, still_pending = await asyncio.wait(pending, timeout=timeout)
        for task in still_pending:
            task.cancel()
        if still_pending:
            await asyncio.gather(*still_pending, return_exceptions=True)

    async def acquire_ip(self, ip: str, limit: int) -> bool:
        """Reserve a per-IP slot counted at accept time (v4 T4). Sockets are
        counted from accept — including pre-auth ones that will churn out in
        ≤ AUTH_TIMEOUT_S — so a connect flood can't sit under the auth gate
        uncounted. Pair every acquire with release_ip."""
        async with self._lock:
            if self._by_ip.get(ip, 0) >= limit:
                return False
            self._by_ip[ip] = self._by_ip.get(ip, 0) + 1
            return True

    async def release_ip(self, ip: str) -> None:
        async with self._lock:
            n = self._by_ip.get(ip, 0)
            if n <= 1:
                self._by_ip.pop(ip, None)
            else:
                self._by_ip[ip] = n - 1

    async def acquire_sub(self, sub: str, limit: int) -> bool:
        """Per-user slot, taken after auth (G9) so colleagues behind one NAT IP
        don't share a budget. Pair with release_sub."""
        async with self._lock:
            if self._by_sub.get(sub, 0) >= limit:
                return False
            self._by_sub[sub] = self._by_sub.get(sub, 0) + 1
            return True

    async def release_sub(self, sub: str) -> None:
        async with self._lock:
            n = self._by_sub.get(sub, 0)
            if n <= 1:
                self._by_sub.pop(sub, None)
            else:
                self._by_sub[sub] = n - 1

    def clients(self) -> list[Client]:
        """Snapshot of connected clients (wds_authz eviction iterates this)."""
        return list(self._clients)

    async def connect(self, ws: WebSocket, role: str,
                      sub: str = "", sid: str = "",
                      org_id: UUID | None = None,
                      org_roles: dict | None = None,
                      user_id: UUID | None = None) -> Client:
        # the endpoint accepts before connect() — the socket must be open
        # to read the first-frame auth handshake
        client = Client(ws=ws, role=role, sub=sub, sid=sid,
                        org_id=org_id, org_roles=dict(org_roles or {}),
                        user_id=user_id)
        async with self._lock:
            self._clients.add(client)
        log.info(
            "ws client connected",
            extra={"role": role, "clients": len(self._clients)},
        )
        return client

    async def disconnect(self, client: Client) -> None:
        async with self._lock:
            self._clients.discard(client)
        log.info("ws client disconnected", extra={"clients": len(self._clients)})

    async def pump(self, client: Client) -> None:
        """Drain the client's queue onto the socket. Runs as a task per client.

        After an overflow drop the pump also sends one `resync` frame (rate
        limited to RESYNC_MIN_S). It is written by the pump itself, not queued,
        so it can never be the thing a full queue drops.
        """
        try:
            while True:
                timeout = None
                if client.resync_pending:
                    timeout = max(
                        0.0, client.last_resync + RESYNC_MIN_S - time.monotonic())
                try:
                    if timeout is None:
                        event = await client.queue.get()
                    else:
                        event = await asyncio.wait_for(
                            client.queue.get(), timeout=timeout)
                except TimeoutError:
                    event = None
                if event is not None:
                    await client.ws.send_text(
                        json.dumps(event, separators=(",", ":")))
                if (client.resync_pending
                        and time.monotonic() - client.last_resync >= RESYNC_MIN_S):
                    client.resync_pending = False
                    client.last_resync = time.monotonic()
                    await client.ws.send_text(
                        '{"type":"resync","reason":"overflow"}')
        except asyncio.CancelledError:
            raise
        except Exception:  # socket died mid-send; endpoint cleanup handles it
            log.debug("ws pump ended (send failed)", exc_info=True)

    def broadcast_local(self, event: dict, org_id: UUID | None = None) -> None:
        """Offer event to eligible local clients; drop-oldest when a queue is full.

        Org scoping (v4 T9, CONTRACT.v2 §5): when `org_id` is set, only
        clients whose principal is a member of that org receive the event —
        tenant data never crosses to a socket serving another tenant.
        `org_id=None` events (none today — every producer scopes) would go
        to every client.

        Command lifecycle events go to operators only — and per-org: the
        client's role *in the event's org* must be operator+. A read-only
        viewer must not learn which tags are being driven, when, or by whom.
        """
        restricted = event.get("type") == "command"
        for client in list(self._clients):
            if org_id is not None:
                role = client.org_roles.get(org_id)
                if role is None:                      # not a member — no event
                    continue
                if restricted and role not in OPERATOR_ROLES:
                    continue
            elif restricted and client.role not in OPERATOR_ROLES:
                continue
            try:
                client.queue.put_nowait(event)
            except asyncio.QueueFull:
                try:
                    client.queue.get_nowait()  # drop oldest
                    client.queue.put_nowait(event)
                except (asyncio.QueueEmpty, asyncio.QueueFull):
                    pass
                client.dropped += 1
                client.resync_pending = True
                self.total_dropped += 1
                if client.dropped % _DROP_LOG_EVERY == 1:
                    log.warning(
                        "slow ws consumer — dropping oldest messages",
                        extra={
                            "client_dropped": client.dropped,
                            "queue_max": QUEUE_MAX,
                        },
                    )

    def broadcast(self, event: dict, org_id: UUID | None = None) -> None:
        """Offer event to local clients and fan out to `wds.events` in split roles."""
        if self._deliver_local:
            self.broadcast_local(event, org_id=org_id)
        if self._fanout_publish:
            self._schedule_fanout(event, org_id)

    def _schedule_fanout(self, event: dict, org_id: UUID | None) -> None:
        if len(self._pending_publishes) >= _MAX_PENDING_FANOUT:
            self.total_dropped += 1
            if self.total_dropped % _DROP_LOG_EVERY == 1:
                log.warning(
                    "ws fan-out backpressure — dropping broker publish",
                    extra={"pending": len(self._pending_publishes), "cap": _MAX_PENDING_FANOUT},
                )
            return
        try:
            loop = asyncio.get_running_loop()
        except RuntimeError:
            log.warning("ws fan-out skipped: no running event loop")
            return
        task = loop.create_task(self._publish_fanout(event, org_id))
        self._pending_publishes.add(task)
        task.add_done_callback(self._pending_publishes.discard)

    async def _publish_fanout(self, event: dict, org_id: UUID | None) -> None:
        if self._broker is None or not getattr(self._broker, "connected", True):
            return
        org_part = str(org_id) if org_id is not None else "global"
        ev_type = str(event.get("type") or "event")
        routing_key = f"org.{org_part}.{ev_type}"
        payload = {
            "origin_id": self.instance_id,
            "org_id": str(org_id) if org_id is not None else None,
            "event": event,
        }
        try:
            await self._broker.publish_event(routing_key, payload, org_id=org_id)
        except Exception:
            log.warning(
                "ws fan-out publish failed",
                extra={"routing_key": routing_key},
                exc_info=True,
            )

    def handle_fanout_message(self, payload: dict[str, Any]) -> bool:
        """Deliver a remote `wds.events` message locally; drop self echoes & bad frames."""
        if payload.get("origin_id") == self.instance_id:
            return False
        event = payload.get("event")
        if not isinstance(event, dict):
            log.warning("ws fan-out ignored payload without event dict")
            return False
        raw_org_id = payload.get("org_id")
        org_id: UUID | None
        if raw_org_id is None:
            org_id = None
        elif isinstance(raw_org_id, UUID):
            org_id = raw_org_id
        elif isinstance(raw_org_id, str):
            try:
                org_id = UUID(raw_org_id)
            except ValueError:
                log.warning(
                    "ws fan-out ignored invalid org_id",
                    extra={"org_id": raw_org_id},
                )
                return False
        else:
            log.warning("ws fan-out ignored non-string org_id")
            return False
        self.broadcast_local(event, org_id=org_id)
        return True

    def client_count(self) -> int:
        return len(self._clients)

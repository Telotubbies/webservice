"""Contract tests for production deploy readiness (docs, env, compose, nginx, CI)."""

from __future__ import annotations

import json
import os
import re
import shutil
import subprocess
from pathlib import Path

import pytest
import yaml

ROOT = Path(__file__).resolve().parents[2]
DOCKER = shutil.which("docker")

DEV_DEFAULT_SECRETS = (
    "postgres-dev-pass",
    "owner-dev-pass",
    "app-dev-pass",
    "system-dev-pass",
    "admin-dev-pass",
    "kc-demo-pass",
    "kc-db-dev-pass",
    "wds-dev-pass",
)

LONG_RUNNING_PROD_SERVICES = (
    "postgres",
    "keycloak",
    "mosquitto",
    "rabbitmq",
    "backend",
    "backend-worker",
    "backend-scheduler",
    "web",
    "backup",
)

HEALTHCHECKED_PROD_SERVICES = (
    "postgres",
    "keycloak",
    "mosquitto",
    "rabbitmq",
    "backend",
    "web",
)

PROD_ENV = {
    "PUBLIC_URL": "https://console.example.com",
    "BACKUP_S3_ENDPOINT": "http://garage:3900",
}


def test_deploy_md_references_real_scripts_and_current_architecture():
    text = (ROOT / "DEPLOY.md").read_text(encoding="utf-8")

    # Every referenced repo script path must exist on disk.
    referenced = set(re.findall(r"(?:scripts|infra)/[A-Za-z0-9_./-]+\.(?:sh|py)", text))
    assert referenced, "DEPLOY.md should reference operational scripts"
    for rel in sorted(referenced):
        assert (ROOT / rel).is_file(), f"DEPLOY.md references missing script: {rel}"

    # Key operational runbook elements must be documented.
    for required in (
        "infra/gen-secrets.sh",
        "infra/gen-certs.sh",
        "scripts/ops/deploy-preflight.sh",
        "scripts/ops/restore-drill.sh",
        "rabbitmq_pw",
        "backend-worker",
        "backend-scheduler",
        "WDS_PROCESS_ROLE=api",
        "WDS_PROCESS_ROLE=worker",
        "WDS_PROCESS_ROLE=scheduler",
    ):
        assert required in text, f"DEPLOY.md missing required reference: {required}"


def test_env_prod_example_has_required_vars_and_no_dev_secrets():
    text = (ROOT / ".env.prod.example").read_text(encoding="utf-8")

    for expected in (
        "APP_ENV=prod",
        "PUBLIC_URL=",
        "SECRETS_DIR=",
        "CERTS_DIR=",
        "BACKUP_S3_ENDPOINT=",
        "BACKUP_S3_BUCKET=",
        "RABBITMQ_USER=",
        "WDS_PROCESS_ROLE",
    ):
        assert expected in text, f".env.prod.example missing {expected}"

    for secret in DEV_DEFAULT_SECRETS:
        assert secret not in text, f".env.prod.example must not contain dev default {secret}"

    # Never assign a plaintext RabbitMQ password in prod .env.
    assert not re.search(r"^\s*RABBITMQ_PASS\s*=", text, re.MULTILINE)


@pytest.mark.skipif(DOCKER is None, reason="docker CLI not available")
def test_compose_prod_validates_and_enforces_restart_logging_and_healthchecks():
    env = os.environ.copy()
    env.update(PROD_ENV)

    quiet = subprocess.run(
        ["docker", "compose", "-f", "docker-compose.yml", "-f", "docker-compose.prod.yml", "config", "-q"],
        cwd=ROOT,
        env=env,
        capture_output=True,
        text=True,
        check=False,
    )
    assert quiet.returncode == 0, f"prod docker compose config -q failed:\n{quiet.stderr}"

    rendered = subprocess.run(
        ["docker", "compose", "-f", "docker-compose.yml", "-f", "docker-compose.prod.yml", "config", "--format", "json"],
        cwd=ROOT,
        env=env,
        capture_output=True,
        text=True,
        check=True,
    )
    services = json.loads(rendered.stdout)["services"]

    for name in LONG_RUNNING_PROD_SERVICES:
        assert name in services, f"prod compose missing service {name}"
        svc = services[name]
        assert svc.get("restart") == "unless-stopped", f"{name} must have restart: unless-stopped"
        assert svc.get("logging", {}).get("driver") == "json-file", f"{name} must configure log rotation"

    for name in HEALTHCHECKED_PROD_SERVICES:
        assert services[name].get("healthcheck"), f"{name} must define a healthcheck in prod"

    assert services["kc-sync"].get("restart") == "no"
    assert services["kc-sync"].get("logging", {}).get("driver") == "json-file"


def test_nginx_conf_blocks_internal_paths_and_hardens_proxy():
    text = (ROOT / "web" / "nginx.conf").read_text(encoding="utf-8")

    assert "server_tokens off;" in text
    assert "client_max_body_size" in text

    # Internal ops/docs paths must be blocked with 404.
    block = re.search(
        r"location\s+~\*\s+\^/\(([^)]+)\)\(/\.\*\)\?\$\s*\{([^}]+)\}",
        text,
        re.DOTALL,
    )
    assert block, "nginx.conf missing internal-path block location"
    blocked_paths = set(block.group(1).split("|"))
    for path in ("metrics", "readyz", "healthz", "docs", "redoc"):
        assert path in blocked_paths, f"nginx.conf must block /{path}"
    assert "return 404;" in block.group(2)

    # Keycloak admin console and master realm must return 404 (not SPA fallback),
    # while leaving SPA /admin/* routes (users, audit, keys, storage) intact.
    for loc in (
        r"location\s+=\s+/admin/master\s*\{([^}]+)\}",
        r"location\s+\^~\s+/admin/master/\s*\{([^}]+)\}",
        r"location\s+\^~\s+/auth/admin/\s*\{([^}]+)\}",
        r"location\s+=\s+/realms/master\s*\{([^}]+)\}",
        r"location\s+\^~\s+/realms/master/\s*\{([^}]+)\}",
    ):
        m = re.search(loc, text, re.DOTALL)
        assert m, f"nginx.conf missing block matching {loc}"
        assert "return 404;" in m.group(1)
    assert not re.search(r"location\s+\^~\s+/admin/\s*\{", text), "must not block SPA /admin/* routes"

    # WebSocket location must configure both read and send timeouts.
    ws_block = re.search(r"location\s+/ws\s*\{([^}]+)\}", text, re.DOTALL)
    assert ws_block, "nginx.conf missing /ws location"
    assert "proxy_read_timeout" in ws_block.group(1)
    assert "proxy_send_timeout" in ws_block.group(1)


def test_restore_drill_precreates_wds_roles_before_pg_restore():
    script = (ROOT / "scripts" / "ops" / "restore-drill.sh").read_text(encoding="utf-8")
    restore_idx = script.index("pg_restore")
    pre_restore = script[:restore_idx]
    for role in ("wds_owner", "wds_app", "wds_system"):
        assert role in pre_restore, f"restore-drill.sh must ensure {role} before pg_restore"
    assert "pg_roles" in pre_restore and "CREATE ROLE" in pre_restore


def test_ci_workflow_runs_shell_syntax_check_and_contract_tests():
    ci = yaml.safe_load((ROOT / ".github" / "workflows" / "ci.yml").read_text(encoding="utf-8"))
    steps = ci["jobs"]["contract"]["steps"]
    runs = [s.get("run", "") for s in steps]
    assert any("bash -n" in r and "scripts/ops/*.sh" in r and "infra/gen-secrets.sh" in r for r in runs)
    assert any("pytest" in r and "not integration" in r for r in runs)

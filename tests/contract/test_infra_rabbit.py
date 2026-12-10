"""Contract tests for RabbitMQ secrets hygiene and 3-process compose split."""

from __future__ import annotations

import json
import os
import shutil
import subprocess
from pathlib import Path
from urllib.parse import urlsplit

import pytest

ROOT = Path(__file__).resolve().parents[2]
DOCKER = shutil.which("docker")


def _compose_config(*args: str, extra_env: dict[str, str] | None = None) -> dict:
    env = os.environ.copy()
    if extra_env:
        env.update(extra_env)
    proc = subprocess.run(
        ["docker", "compose", *args, "config", "--format", "json"],
        cwd=ROOT,
        env=env,
        capture_output=True,
        text=True,
        check=False,
    )
    assert proc.returncode == 0, f"docker compose config failed:\n{proc.stderr}"
    return json.loads(proc.stdout)


def test_secrets_generation_and_preflight_include_rabbitmq_pw():
    gen = (ROOT / "infra" / "gen-secrets.sh").read_text(encoding="utf-8")
    assert "gen_env rabbitmq_pw" in gen
    assert "RABBITMQ_PASS" in gen
    assert "wds-dev-pass" in gen

    preflight = (ROOT / "scripts" / "ops" / "deploy-preflight.sh").read_text(encoding="utf-8")
    assert "rabbitmq_pw" in preflight
    assert "rabbitmq_pw:wds-dev-pass" in preflight
    assert "check_no_dev_default_secrets" in preflight

    makefile = (ROOT / "Makefile").read_text(encoding="utf-8")
    assert '"rabbitmq_pw wds-dev-pass"' in makefile


def test_env_example_documents_rabbitmq_and_process_role():
    env_example = (ROOT / ".env.example").read_text(encoding="utf-8")
    assert "RABBITMQ_URL=" in env_example
    assert "RABBITMQ_PASS=" in env_example
    assert "WDS_PROCESS_ROLE=" in env_example


@pytest.mark.skipif(DOCKER is None, reason="docker CLI not available")
def test_compose_base_defaults_to_all_and_gates_split_behind_profile():
    base = _compose_config("-f", "docker-compose.yml")
    services = base["services"]

    assert "backend" in services
    assert services["backend"]["environment"]["WDS_PROCESS_ROLE"] == "all"
    assert "backend-worker" not in services
    assert "backend-scheduler" not in services


@pytest.mark.skipif(DOCKER is None, reason="docker CLI not available")
def test_compose_split_profile_enables_worker_and_scheduler():
    split = _compose_config("-f", "docker-compose.yml", "--profile", "split")
    services = split["services"]

    assert "backend" in services
    assert services["backend-worker"]["command"] == ["python", "-m", "app.worker"]
    assert services["backend-worker"]["environment"]["WDS_PROCESS_ROLE"] == "worker"
    assert services["backend-scheduler"]["command"] == ["python", "-m", "app.scheduler"]
    assert services["backend-scheduler"]["environment"]["WDS_PROCESS_ROLE"] == "scheduler"


@pytest.mark.skipif(DOCKER is None, reason="docker CLI not available")
def test_compose_prod_runs_three_process_split_with_zero_plaintext_rabbitmq_password():
    prod = _compose_config(
        "-f",
        "docker-compose.yml",
        "-f",
        "docker-compose.prod.yml",
        extra_env={
            "PUBLIC_URL": "https://console.example.com",
            "BACKUP_S3_ENDPOINT": "http://garage:3900",
        },
    )
    services = prod["services"]

    expected_roles = {
        "backend": "api",
        "backend-worker": "worker",
        "backend-scheduler": "scheduler",
    }
    for svc_name, role in expected_roles.items():
        assert svc_name in services, f"{svc_name} must be active in prod"
        svc = services[svc_name]
        env = svc["environment"]
        assert env["WDS_PROCESS_ROLE"] == role
        assert env["APP_ENV"] == "prod"
        assert env["RABBITMQ_PASSWORD_FILE"] == "/run/secrets/rabbitmq_pw"

        rmq_url = env["RABBITMQ_URL"]
        parsed = urlsplit(rmq_url)
        assert parsed.scheme == "amqp"
        assert parsed.password is None, f"plaintext password in {svc_name}.RABBITMQ_URL"

        secret_sources = {s["source"] for s in svc.get("secrets", [])}
        assert "rabbitmq_pw" in secret_sources

    assert services["backend-worker"]["command"] == ["python", "-m", "app.worker"]
    assert services["backend-scheduler"]["command"] == ["python", "-m", "app.scheduler"]

    # RabbitMQ broker itself must not carry a plaintext password in env in prod.
    rmq_env = services["rabbitmq"]["environment"]
    assert not rmq_env.get("RABBITMQ_DEFAULT_PASS")
    rmq_secrets = {s["source"] for s in services["rabbitmq"].get("secrets", [])}
    assert "rabbitmq_pw" in rmq_secrets

    # Ensure no service anywhere in prod exposes the dev default RabbitMQ password.
    for svc_name, svc in services.items():
        for k, v in (svc.get("environment") or {}).items():
            assert "wds-dev-pass" not in str(v or ""), f"dev password leaked in {svc_name}.{k}"

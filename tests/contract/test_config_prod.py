"""APP_ENV=prod fail-fast (v4 T7, doc 20 §3.5): subprocess `import app.core.config`
must refuse loudly when required envs are missing or still dev-default.

Runs in a subprocess because the check fires at import time — in-process the
contract suite runs with APP_ENV unset (dev) and must stay green.
"""

from __future__ import annotations

import os
import subprocess
import sys
from pathlib import Path

import pytest

REPO = Path(__file__).resolve().parents[2]
BACKEND = REPO / "backend"

_CHECKED_VARS = [
    "OIDC_ISSUER", "OIDC_JWKS_URI", "OIDC_AUDIENCE", "OIDC_CLIENT_ID",
    "WDS_APP_DSN", "WDS_SYSTEM_DSN",
    "WDS_APP_PASSWORD", "WDS_APP_PASSWORD_FILE",
    "WDS_SYSTEM_PASSWORD", "WDS_SYSTEM_PASSWORD_FILE",
    "MQTT_USER", "MQTT_PASSWORD", "MQTT_PASSWORD_FILE", "MQTT_CA_FILE",
    "DYNSEC_ADMIN_PASSWORD_FILE", "SVC_BACKEND_PW_FILE", "EDGE_BOOTSTRAP_PW_FILE",
    "KC_ADMIN", "KC_ADMIN_PASSWORD", "KC_ADMIN_PASSWORD_FILE",
    "KC_DEMO_PASSWORD", "KC_DEMO_PASSWORD_FILE",
    "TRUSTED_PROXIES", "ALLOWED_ORIGINS", "CORS_ORIGIN", "DATA_SOURCE_KEY_FILE",
    "RABBITMQ_URL", "RABBITMQ_PASSWORD_FILE",
]


def _import_config(env_extra: dict) -> subprocess.CompletedProcess:
    env = os.environ.copy()
    for k in _CHECKED_VARS:
        env.pop(k, None)
    env.update(env_extra)
    env["PYTHONPATH"] = str(BACKEND)
    return subprocess.run(
        [sys.executable, "-c", "import app.core.config"],
        env=env, capture_output=True, text=True, timeout=30)


@pytest.fixture()
def prod_env(tmp_path: Path) -> dict:
    """A complete, non-dev prod env — every secret from a real file."""
    def secret(name: str, value: str) -> str:
        p = tmp_path / name
        p.write_text(value)
        return str(p)

    return {
        "APP_ENV": "prod",
        "OIDC_ISSUER": "https://idp.example.com/realms/wds",
        "OIDC_JWKS_URI": "https://idp.example.com/realms/wds/protocol/openid-connect/certs",
        "WDS_APP_DSN": "postgresql://wds_app@db.internal:5432/wds",
        "WDS_SYSTEM_DSN": "postgresql://wds_system@db.internal:5432/wds",
        "WDS_APP_PASSWORD_FILE": secret("app_pw", "r3al-app-pw"),
        "WDS_SYSTEM_PASSWORD_FILE": secret("sys_pw", "r3al-sys-pw"),
        "MQTT_USER": "svc-backend",
        "MQTT_PASSWORD_FILE": secret("mqtt_pw", "r3al-mqtt-pw"),
        "MQTT_CA_FILE": secret("ca", "-----BEGIN CERTIFICATE-----"),
        "DYNSEC_ADMIN_PASSWORD_FILE": secret("dynsec_pw", "r3al-dynsec-pw"),
        "SVC_BACKEND_PW_FILE": secret("svc_pw", "r3al-svc-pw"),
        "EDGE_BOOTSTRAP_PW_FILE": secret("edge_pw", "r3al-edge-pw"),
        "KC_ADMIN": "kc-admin",
        "KC_ADMIN_PASSWORD_FILE": secret("kc_pw", "r3al-kc-pw"),
        "KC_DEMO_PASSWORD_FILE": secret("kc_demo", "r3al-demo-pw"),
        "DATA_SOURCE_KEY_FILE": secret("ds_key", "A" * 43),
        "TRUSTED_PROXIES": "10.0.0.8/32",
        "ALLOWED_ORIGINS": "https://ops.example.com",
    }


def test_dev_default_app_env_unaffected():
    r = _import_config({"APP_ENV": "dev"})
    assert r.returncode == 0, r.stderr


def test_unset_app_env_is_dev():
    env = {"PYTHONPATH": str(BACKEND)}
    env.pop("APP_ENV", None)
    r = _import_config(env)
    assert r.returncode == 0, r.stderr


def test_test_env_unaffected():
    r = _import_config({"APP_ENV": "test"})
    assert r.returncode == 0, r.stderr


def test_prod_missing_envs_refuses():
    r = _import_config({"APP_ENV": "prod"})
    assert r.returncode != 0
    out = r.stderr + r.stdout
    for name in ("OIDC_ISSUER", "OIDC_JWKS_URI", "WDS_APP_DSN", "WDS_SYSTEM_DSN",
                 "MQTT_PASSWORD_FILE", "DYNSEC_ADMIN_PASSWORD_FILE",
                 "ALLOWED_ORIGINS", "TRUSTED_PROXIES"):
        assert name in out, name


def test_prod_dev_defaults_refuse(prod_env):
    """Every env present, but secrets still carry the documented dev values."""
    env = dict(prod_env)
    env["WDS_APP_DSN"] = "postgresql://wds_app:app-dev-pass@db.internal:5432/wds"
    env.pop("WDS_APP_PASSWORD_FILE")
    env.pop("KC_ADMIN_PASSWORD_FILE")
    env["KC_ADMIN_PASSWORD"] = "admin-dev-pass"
    r = _import_config(env)
    assert r.returncode != 0
    assert "dev-default" in (r.stderr + r.stdout)


def test_prod_dev_default_file_contents_refuse(prod_env, tmp_path):
    p = tmp_path / "app_pw_dev"
    p.write_text("app-dev-pass")
    env = dict(prod_env)
    env["WDS_APP_PASSWORD_FILE"] = str(p)
    r = _import_config(env)
    assert r.returncode != 0


def test_prod_default_oidc_issuer_refuses(prod_env):
    env = dict(prod_env)
    env["OIDC_ISSUER"] = "http://localhost:5173/realms/wds"
    r = _import_config(env)
    assert r.returncode != 0


def test_prod_unreadable_secret_file_refuses(prod_env):
    env = dict(prod_env)
    env["DYNSEC_ADMIN_PASSWORD_FILE"] = "/nonexistent/pw"
    r = _import_config(env)
    assert r.returncode != 0
    assert "DYNSEC_ADMIN_PASSWORD_FILE" in (r.stderr + r.stdout)


def test_unknown_app_env_is_fail_closed():
    """A typo'd APP_ENV must be strict, not silently treated as dev."""
    r = _import_config({"APP_ENV": "prodution"})
    assert r.returncode != 0


def test_prod_complete_env_passes(prod_env):
    r = _import_config(prod_env)
    assert r.returncode == 0, r.stderr


def test_prod_requires_data_source_key(prod_env):
    env = dict(prod_env)
    env.pop("DATA_SOURCE_KEY_FILE")
    r = _import_config(env)
    assert r.returncode != 0
    assert "DATA_SOURCE_KEY_FILE" in (r.stderr + r.stdout)
    assert _import_config(prod_env).returncode == 0


def test_prod_rabbitmq_dev_password_in_url_refuses(prod_env):
    env = dict(prod_env)
    env["RABBITMQ_URL"] = "amqp://wds:wds-dev-pass@rabbitmq:5672/"
    r = _import_config(env)
    assert r.returncode != 0
    out = r.stderr + r.stdout
    assert "RABBITMQ_URL" in out
    assert "dev-default" in out


def test_prod_rabbitmq_unreadable_or_empty_password_file_refuses(prod_env, tmp_path):
    env = dict(prod_env)
    env["RABBITMQ_URL"] = "amqp://wds@rabbitmq:5672/"
    env["RABBITMQ_PASSWORD_FILE"] = "/nonexistent/rabbitmq_pw"
    r = _import_config(env)
    assert r.returncode != 0
    assert "RABBITMQ_PASSWORD_FILE" in (r.stderr + r.stdout)

    empty = tmp_path / "empty_rmq_pw"
    empty.write_text("   \n")
    env["RABBITMQ_PASSWORD_FILE"] = str(empty)
    r2 = _import_config(env)
    assert r2.returncode != 0
    assert "RABBITMQ_PASSWORD_FILE" in (r2.stderr + r2.stdout)


def test_prod_rabbitmq_dev_password_in_file_refuses(prod_env, tmp_path):
    pw = tmp_path / "rmq_dev_pw"
    pw.write_text("wds-dev-pass\n")
    env = dict(prod_env)
    env["RABBITMQ_URL"] = "amqp://wds@rabbitmq:5672/"
    env["RABBITMQ_PASSWORD_FILE"] = str(pw)
    r = _import_config(env)
    assert r.returncode != 0
    assert "RABBITMQ_PASSWORD_FILE" in (r.stderr + r.stdout)


def test_prod_rabbitmq_passwordless_url_requires_password_file(prod_env, tmp_path):
    env = dict(prod_env)
    env["RABBITMQ_URL"] = "amqp://wds@rabbitmq:5672/"
    r = _import_config(env)
    assert r.returncode != 0
    assert "RABBITMQ_PASSWORD_FILE" in (r.stderr + r.stdout)

    pw = tmp_path / "rmq_real_pw"
    pw.write_text("r3al-rmq-pw\n")
    env["RABBITMQ_PASSWORD_FILE"] = str(pw)
    r_ok = _import_config(env)
    assert r_ok.returncode == 0, r_ok.stderr


@pytest.mark.parametrize("var,bad", [
    ("CORS_ORIGIN", "*"),
    ("CORS_ORIGIN", "http://localhost:5173"),
    ("ALLOWED_ORIGINS", "*"),
    ("ALLOWED_ORIGINS", "http://localhost:5173"),
])
def test_prod_cors_and_allowed_origins_block_dev_and_wildcard(prod_env, var, bad):
    env = dict(prod_env)
    env[var] = bad
    r = _import_config(env)
    assert r.returncode != 0
    assert var in (r.stderr + r.stdout)

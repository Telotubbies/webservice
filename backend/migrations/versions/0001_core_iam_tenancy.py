"""Core IAM, Multi-Tenancy, Plans & Tamper-Evident Audit

Revision ID: 0001
Revises: None
"""

from pathlib import Path

from alembic import op

revision = "0001"
down_revision = None
branch_labels = None
depends_on = None


def upgrade() -> None:
    sql = Path(__file__).with_name("0001_core_iam_tenancy.sql").read_text(encoding="utf-8")
    op.get_bind().exec_driver_sql(sql.replace("%", "%%"))


def downgrade() -> None:
    raise NotImplementedError("forward-only baseline migration 0001")

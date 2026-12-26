"""add categories.sort_order (admin จัดลำดับหมวดหมู่ได้)

Revision ID: e7b2d4f8a1c5
Revises: c4d8e2a6f1b3
Create Date: 2026-12-26 10:00:00

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'e7b2d4f8a1c5'
down_revision: Union[str, Sequence[str], None] = 'c4d8e2a6f1b3'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    op.add_column(
        'categories',
        sa.Column('sort_order', sa.Integer(), nullable=False, server_default='0'),
    )
    # คงลำดับเดิมที่ผู้ใช้เห็น (เดิมเรียงตาม id) — ค่าเรียงกันในกลุ่มพี่น้องเหมือนเดิม
    op.execute("UPDATE categories SET sort_order = id")


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_column('categories', 'sort_order')

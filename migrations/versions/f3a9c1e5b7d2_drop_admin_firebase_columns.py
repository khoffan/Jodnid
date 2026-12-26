"""drop administrator.uid / phone (ของเดิมสมัย Firebase — ขั้น 3b)

Revision ID: f3a9c1e5b7d2
Revises: e7b2d4f8a1c5
Create Date: 2026-12-27 10:00:00

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'f3a9c1e5b7d2'
down_revision: Union[str, Sequence[str], None] = 'e7b2d4f8a1c5'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    op.drop_index(op.f('ix_administrator_uid'), table_name='administrator')
    op.drop_column('administrator', 'uid')
    op.drop_column('administrator', 'phone')


def downgrade() -> None:
    """Downgrade schema — คืนแค่โครงคอลัมน์ ข้อมูลเดิมไม่กลับมา"""
    op.add_column('administrator', sa.Column('phone', sa.VARCHAR(), nullable=True))
    op.add_column('administrator', sa.Column('uid', sa.VARCHAR(), nullable=True))
    op.create_index(op.f('ix_administrator_uid'), 'administrator', ['uid'], unique=True)

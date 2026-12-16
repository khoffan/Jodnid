"""admin line login: administrator.line_user_id, uid/email nullable, adminsession table

Revision ID: a7c3e1f9d2b4
Revises: 4da82b0041ae
Create Date: 2026-12-16 12:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
import sqlmodel


# revision identifiers, used by Alembic.
revision: str = 'a7c3e1f9d2b4'
down_revision: Union[str, Sequence[str], None] = '4da82b0041ae'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    op.add_column(
        'administrator',
        sa.Column('line_user_id', sqlmodel.sql.sqltypes.AutoString(), nullable=True),
    )
    op.create_index(
        op.f('ix_administrator_line_user_id'), 'administrator', ['line_user_id'], unique=True
    )
    # admin ที่ login ด้วย LINE อย่างเดียวไม่มี Firebase uid / อีเมล
    op.alter_column('administrator', 'uid', existing_type=sa.VARCHAR(), nullable=True)
    op.alter_column('administrator', 'email', existing_type=sa.VARCHAR(), nullable=True)
    op.create_table('adminsession',
    sa.Column('token_hash', sqlmodel.sql.sqltypes.AutoString(), nullable=False),
    sa.Column('admin_id', sqlmodel.sql.sqltypes.AutoString(), nullable=False),
    sa.Column('created_at', sa.DateTime(), nullable=False),
    sa.Column('expires_at', sa.DateTime(), nullable=False),
    sa.ForeignKeyConstraint(['admin_id'], ['administrator.id'], ),
    sa.PrimaryKeyConstraint('token_hash')
    )
    op.create_index(op.f('ix_adminsession_admin_id'), 'adminsession', ['admin_id'], unique=False)


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_index(op.f('ix_adminsession_admin_id'), table_name='adminsession')
    op.drop_table('adminsession')
    # ล้มถ้ามี admin ที่ไม่มี uid/email อยู่แล้ว — ตั้งใจ ไม่ให้ downgrade ทิ้งข้อมูลเงียบๆ
    op.alter_column('administrator', 'email', existing_type=sa.VARCHAR(), nullable=False)
    op.alter_column('administrator', 'uid', existing_type=sa.VARCHAR(), nullable=False)
    op.drop_index(op.f('ix_administrator_line_user_id'), table_name='administrator')
    op.drop_column('administrator', 'line_user_id')

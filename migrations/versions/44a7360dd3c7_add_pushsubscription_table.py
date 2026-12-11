"""add pushsubscription table

Revision ID: 44a7360dd3c7
Revises: 1a29d250be7c
Create Date: 2026-12-11

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
import sqlmodel


# revision identifiers, used by Alembic.
revision: str = '44a7360dd3c7'
down_revision: Union[str, Sequence[str], None] = '1a29d250be7c'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """subscription ของ Web Push (1 แถวต่อเบราว์เซอร์)"""
    op.create_table('pushsubscription',
    sa.Column('id', sqlmodel.sql.sqltypes.AutoString(), nullable=False),
    sa.Column('user_id', sqlmodel.sql.sqltypes.AutoString(), nullable=False),
    sa.Column('endpoint', sqlmodel.sql.sqltypes.AutoString(), nullable=False),
    sa.Column('p256dh', sqlmodel.sql.sqltypes.AutoString(), nullable=False),
    sa.Column('auth', sqlmodel.sql.sqltypes.AutoString(), nullable=False),
    sa.Column('created_at', sa.DateTime(), nullable=False),
    sa.ForeignKeyConstraint(['user_id'], ['users.line_user_id'], ),
    sa.PrimaryKeyConstraint('id'),
    sa.UniqueConstraint('endpoint')
    )
    op.create_index(op.f('ix_pushsubscription_user_id'), 'pushsubscription', ['user_id'], unique=False)


def downgrade() -> None:
    op.drop_index(op.f('ix_pushsubscription_user_id'), table_name='pushsubscription')
    op.drop_table('pushsubscription')

"""add websession table

Revision ID: 1a29d250be7c
Revises: a98a9fb93c54
Create Date: 2026-12-11 18:15:59.376138

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
import sqlmodel


# revision identifiers, used by Alembic.
revision: str = '1a29d250be7c'
down_revision: Union[str, Sequence[str], None] = 'a98a9fb93c54'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """session ของเว็บ (cookie HttpOnly) — เก็บแค่ sha256 ของ token"""
    op.create_table('websession',
    sa.Column('token_hash', sqlmodel.sql.sqltypes.AutoString(), nullable=False),
    sa.Column('user_id', sqlmodel.sql.sqltypes.AutoString(), nullable=False),
    sa.Column('created_at', sa.DateTime(), nullable=False),
    sa.Column('expires_at', sa.DateTime(), nullable=False),
    sa.ForeignKeyConstraint(['user_id'], ['users.line_user_id'], ),
    sa.PrimaryKeyConstraint('token_hash')
    )
    op.create_index(op.f('ix_websession_user_id'), 'websession', ['user_id'], unique=False)


def downgrade() -> None:
    op.drop_index(op.f('ix_websession_user_id'), table_name='websession')
    op.drop_table('websession')

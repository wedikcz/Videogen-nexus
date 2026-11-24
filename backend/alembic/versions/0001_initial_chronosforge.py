"""Initial ChronosForge database schema with pgvector

Revision ID: 0001_initial_chronosforge
Revises: 
Create Date: 2026-11-23 12:00:00.000000

"""
from alembic import op
import sqlalchemy as sa
from pgvector.sqlalchemy import Vector

# revision identifiers, used by Alembic.
revision = '0001_initial_chronosforge'
down_revision = None
branch_labels = None
depends_on = None


def upgrade() -> None:
    # 0. Ensure vector extension
    op.execute("CREATE EXTENSION IF NOT EXISTS vector;")

    # 1. Folders
    op.create_table(
        'chronos_folders',
        sa.Column('id', sa.String(36), primary_key=True),
        sa.Column('name', sa.String(80), nullable=False),
        sa.Column('parent_id', sa.String(36), nullable=True),
        sa.Column('color_hex', sa.String(10), server_default='#3B82F6'),
        sa.Column('created_at', sa.DateTime(timezone=True), nullable=False),
        sa.Column('updated_at', sa.DateTime(timezone=True), nullable=False),
    )

    # 2. Worlds
    op.create_table(
        'chronos_worlds',
        sa.Column('id', sa.String(36), primary_key=True),
        sa.Column('name', sa.String(120), nullable=False),
        sa.Column('genre', sa.String(40), server_default='cyberpunk'),
        sa.Column('description', sa.Text(), nullable=False),
        sa.Column('atmosphere_tone', sa.Text(), nullable=False),
        sa.Column('physics_rules', sa.Text(), nullable=False),
        sa.Column('aesthetic_signature', sa.Text(), nullable=False),
        sa.Column('created_at', sa.DateTime(timezone=True), nullable=False),
        sa.Column('updated_at', sa.DateTime(timezone=True), nullable=False),
    )

    # 3. Projects
    op.create_table(
        'chronos_projects',
        sa.Column('id', sa.String(36), primary_key=True),
        sa.Column('name', sa.String(120), nullable=False),
        sa.Column('slug', sa.String(140), unique=True, index=True),
        sa.Column('description', sa.Text(), nullable=True),
        sa.Column('folder_id', sa.String(36), sa.ForeignKey('chronos_folders.id'), nullable=True),
        sa.Column('world_id', sa.String(36), sa.ForeignKey('chronos_worlds.id'), nullable=True),
        sa.Column('active_version', sa.String(32), server_default='v1.0.0'),
        sa.Column('is_template', sa.Boolean(), server_default='false'),
        sa.Column('visibility', sa.String(20), server_default='team'),
        sa.Column('created_by_id', sa.String(36), index=True),
        sa.Column('tags', sa.JSON(), nullable=False),
        sa.Column('metrics', sa.JSON(), nullable=False),
        sa.Column('created_at', sa.DateTime(timezone=True), nullable=False),
        sa.Column('updated_at', sa.DateTime(timezone=True), nullable=False),
    )

    # 4. Vector Memories
    op.create_table(
        'chronos_vector_memories',
        sa.Column('id', sa.String(36), primary_key=True),
        sa.Column('entity_type', sa.String(40), index=True),
        sa.Column('entity_id', sa.String(36), index=True),
        sa.Column('embedding_snippet', sa.Text(), nullable=False),
        sa.Column('embedding', Vector(1536), nullable=True),
        sa.Column('meta_info', sa.JSON(), nullable=False),
        sa.Column('decay_rate', sa.Float(), server_default='0.01'),
        sa.Column('created_at', sa.DateTime(timezone=True), nullable=False),
        sa.Column('updated_at', sa.DateTime(timezone=True), nullable=False),
    )


def downgrade() -> None:
    op.drop_table('chronos_vector_memories')
    op.drop_table('chronos_projects')
    op.drop_table('chronos_worlds')
    op.drop_table('chronos_folders')

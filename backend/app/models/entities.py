import uuid
from typing import List, Optional
from sqlalchemy import (
    String,
    Text,
    Integer,
    Float,
    Boolean,
    ForeignKey,
    JSON,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship
from pgvector.sqlalchemy import Vector
from backend.app.db.session import TimestampedModel


# ==========================================
# 1. PROJECT & FOLDERS
# ==========================================
class ProjectModel(TimestampedModel):
    __tablename__ = "chronos_projects"

    name: Mapped[str] = mapped_column(String(120), nullable=False)
    slug: Mapped[str] = mapped_column(String(140), unique=True, index=True)
    description: Mapped[Optional[str]] = mapped_column(Text)
    folder_id: Mapped[Optional[str]] = mapped_column(String(36), ForeignKey("chronos_folders.id"))
    world_id: Mapped[Optional[str]] = mapped_column(String(36), ForeignKey("chronos_worlds.id"))
    active_version: Mapped[str] = mapped_column(String(32), default="v1.0.0")
    is_template: Mapped[bool] = mapped_column(Boolean, default=False)
    visibility: Mapped[str] = mapped_column(String(20), default="team")
    created_by_id: Mapped[str] = mapped_column(String(36), index=True)
    tags: Mapped[list] = mapped_column(JSON, default=list)
    metrics: Mapped[dict] = mapped_column(JSON, default=dict)

    folder = relationship("FolderModel", back_populates="projects")
    world = relationship("WorldModel", back_populates="projects")
    scenes = relationship("SceneModel", back_populates="project", cascade="all, delete-orphan")
    generation_jobs = relationship("GenerationJobModel", back_populates="project")


class FolderModel(TimestampedModel):
    __tablename__ = "chronos_folders"

    name: Mapped[str] = mapped_column(String(80), nullable=False)
    parent_id: Mapped[Optional[str]] = mapped_column(String(36))
    color_hex: Mapped[str] = mapped_column(String(10), default="#3B82F6")

    projects = relationship("ProjectModel", back_populates="folder")


class AuditLogModel(TimestampedModel):
    __tablename__ = "chronos_audit_logs"

    actor: Mapped[str] = mapped_column(String(80), nullable=False)
    action: Mapped[str] = mapped_column(String(80), nullable=False, index=True)
    resource_type: Mapped[str] = mapped_column(String(40), index=True)
    resource_id: Mapped[str] = mapped_column(String(36), index=True)
    status: Mapped[str] = mapped_column(String(20), default="success")
    details: Mapped[str] = mapped_column(Text)
    ip_address: Mapped[Optional[str]] = mapped_column(String(45))


# ==========================================
# 2. WORLD ENGINE
# ==========================================
class WorldModel(TimestampedModel):
    __tablename__ = "chronos_worlds"

    name: Mapped[str] = mapped_column(String(120), nullable=False)
    genre: Mapped[str] = mapped_column(String(40), default="cyberpunk")
    description: Mapped[str] = mapped_column(Text)
    atmosphere_tone: Mapped[str] = mapped_column(Text)
    physics_rules: Mapped[str] = mapped_column(Text)
    aesthetic_signature: Mapped[str] = mapped_column(Text)

    projects = relationship("ProjectModel", back_populates="world")
    locations = relationship("LocationModel", back_populates="world", cascade="all, delete-orphan")
    lore_entries = relationship("LoreEntryModel", back_populates="world", cascade="all, delete-orphan")
    characters = relationship("CharacterModel", back_populates="world")


class LocationModel(TimestampedModel):
    __tablename__ = "chronos_locations"

    world_id: Mapped[str] = mapped_column(String(36), ForeignKey("chronos_worlds.id"), nullable=False)
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    climate: Mapped[str] = mapped_column(String(120))
    lighting_type: Mapped[str] = mapped_column(String(120))
    architectural_style: Mapped[str] = mapped_column(String(120))
    coordinates: Mapped[dict] = mapped_column(JSON, default=dict)
    lore_notes: Mapped[Optional[str]] = mapped_column(Text)

    world = relationship("WorldModel", back_populates="locations")


class LoreEntryModel(TimestampedModel):
    __tablename__ = "chronos_lore_entries"

    world_id: Mapped[str] = mapped_column(String(36), ForeignKey("chronos_worlds.id"), nullable=False)
    title: Mapped[str] = mapped_column(String(140), nullable=False)
    category: Mapped[str] = mapped_column(String(40), default="history")
    content: Mapped[str] = mapped_column(Text)
    canon_status: Mapped[str] = mapped_column(String(30), default="immutable_canon")

    world = relationship("WorldModel", back_populates="lore_entries")


# ==========================================
# 3. CHARACTER ENGINE
# ==========================================
class CharacterModel(TimestampedModel):
    __tablename__ = "chronos_characters"

    world_id: Mapped[str] = mapped_column(String(36), ForeignKey("chronos_worlds.id"), nullable=False)
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    role: Mapped[str] = mapped_column(String(40), default="protagonist")
    archetype: Mapped[str] = mapped_column(String(80))
    backstory: Mapped[str] = mapped_column(Text)
    consistency_score: Mapped[float] = mapped_column(Float, default=98.0)
    
    # Locked Appearance and Voice specifications stored as structured JSON
    traits: Mapped[list] = mapped_column(JSON, default=list)
    appearance_lock: Mapped[dict] = mapped_column(JSON, default=dict)
    voice_spec: Mapped[dict] = mapped_column(JSON, default=dict)

    world = relationship("WorldModel", back_populates="characters")


# ==========================================
# 4. SCENES, SHOTS & STORIES
# ==========================================
class SceneModel(TimestampedModel):
    __tablename__ = "chronos_scenes"

    project_id: Mapped[str] = mapped_column(String(36), ForeignKey("chronos_projects.id"), nullable=False)
    title: Mapped[str] = mapped_column(String(120), nullable=False)
    act_number: Mapped[int] = mapped_column(Integer, default=1)
    dramatic_beat: Mapped[str] = mapped_column(String(40), default="hook")

    project = relationship("ProjectModel", back_populates="scenes")
    shots = relationship("ShotModel", back_populates="scene", cascade="all, delete-orphan")


class ShotModel(TimestampedModel):
    __tablename__ = "chronos_shots"

    scene_id: Mapped[str] = mapped_column(String(36), ForeignKey("chronos_scenes.id"), nullable=False)
    sequence_index: Mapped[int] = mapped_column(Integer, default=1)
    title: Mapped[str] = mapped_column(String(120))
    duration_seconds: Mapped[float] = mapped_column(Float, default=2.2)
    visual_prompt: Mapped[str] = mapped_column(Text)
    negative_prompt: Mapped[str] = mapped_column(Text)
    camera_motion: Mapped[dict] = mapped_column(JSON, default=dict)
    lighting_cue: Mapped[str] = mapped_column(String(160))
    dialogue_script: Mapped[Optional[str]] = mapped_column(Text)
    target_provider: Mapped[str] = mapped_column(String(40), default="wan2.2")
    generation_status: Mapped[str] = mapped_column(String(20), default="idle")
    generated_video_url: Mapped[Optional[str]] = mapped_column(String(255))

    scene = relationship("SceneModel", back_populates="shots")


# ==========================================
# 5. PROMPT STUDIO
# ==========================================
class PromptTemplateModel(TimestampedModel):
    __tablename__ = "chronos_prompt_templates"

    name: Mapped[str] = mapped_column(String(120), nullable=False)
    category: Mapped[str] = mapped_column(String(40), default="cinematic_realism")
    target_engine: Mapped[str] = mapped_column(String(40), default="wan2.2")
    template_string: Mapped[str] = mapped_column(Text)
    active_version: Mapped[int] = mapped_column(Integer, default=1)
    versions: Mapped[list] = mapped_column(JSON, default=list)
    tags: Mapped[list] = mapped_column(JSON, default=list)


# ==========================================
# 6. MULTI-AGENT SYSTEM
# ==========================================
class AgentInstanceModel(TimestampedModel):
    __tablename__ = "chronos_agents"

    role: Mapped[str] = mapped_column(String(40), unique=True, index=True)
    display_name: Mapped[str] = mapped_column(String(80))
    specialization: Mapped[str] = mapped_column(String(160))
    system_directive: Mapped[str] = mapped_column(Text)
    status: Mapped[str] = mapped_column(String(20), default="idle")
    working_memory: Mapped[dict] = mapped_column(JSON, default=dict)
    recent_logs: Mapped[list] = mapped_column(JSON, default=list)
    metrics: Mapped[dict] = mapped_column(JSON, default=dict)


# ==========================================
# 7. WORLD MEMORY (PGVECTOR)
# ==========================================
class VectorMemoryModel(TimestampedModel):
    __tablename__ = "chronos_vector_memories"

    entity_type: Mapped[str] = mapped_column(String(40), index=True)
    entity_id: Mapped[str] = mapped_column(String(36), index=True)
    embedding_snippet: Mapped[str] = mapped_column(Text)
    # 1536-dimensional vector embedding column (Cosine/L2 similarity via pgvector)
    embedding: Mapped[Optional[List[float]]] = mapped_column(Vector(1536))
    meta_info: Mapped[dict] = mapped_column(JSON, default=dict)
    decay_rate: Mapped[float] = mapped_column(Float, default=0.01)


# ==========================================
# 8. GENERATION & GPU WORKERS
# ==========================================
class GenerationJobModel(TimestampedModel):
    __tablename__ = "chronos_generation_jobs"

    project_id: Mapped[str] = mapped_column(String(36), ForeignKey("chronos_projects.id"), nullable=False)
    shot_id: Mapped[Optional[str]] = mapped_column(String(36))
    task_type: Mapped[str] = mapped_column(String(40), default="generate")
    provider: Mapped[str] = mapped_column(String(40), default="wan2.2")
    prompt: Mapped[str] = mapped_column(Text)
    negative_prompt: Mapped[str] = mapped_column(Text)
    priority: Mapped[str] = mapped_column(String(20), default="normal")
    assigned_worker_id: Mapped[Optional[str]] = mapped_column(String(36))
    status: Mapped[str] = mapped_column(String(20), default="queued", index=True)
    progress_percent: Mapped[int] = mapped_column(Integer, default=0)
    vram_peak_gb: Mapped[float] = mapped_column(Float, default=0.0)
    artifact_url: Mapped[Optional[str]] = mapped_column(String(255))
    error_message: Mapped[Optional[str]] = mapped_column(Text)

    project = relationship("ProjectModel", back_populates="generation_jobs")


class GPUWorkerModel(TimestampedModel):
    __tablename__ = "chronos_gpu_workers"

    name: Mapped[str] = mapped_column(String(80))
    hostname: Mapped[str] = mapped_column(String(120), unique=True)
    gpu_model: Mapped[str] = mapped_column(String(80))
    total_vram_gb: Mapped[float] = mapped_column(Float)
    allocated_vram_gb: Mapped[float] = mapped_column(Float, default=0.0)
    temperature_celsius: Mapped[int] = mapped_column(Integer, default=50)
    power_watts: Mapped[int] = mapped_column(Integer, default=250)
    compute_utilization_pct: Mapped[int] = mapped_column(Integer, default=0)
    status: Mapped[str] = mapped_column(String(20), default="online_ready", index=True)
    supported_engines: Mapped[list] = mapped_column(JSON, default=list)
    jobs_processed_today: Mapped[int] = mapped_column(Integer, default=0)
    node_ip: Mapped[str] = mapped_column(String(45))

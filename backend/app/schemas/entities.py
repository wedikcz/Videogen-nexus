from datetime import datetime
from typing import Any, Dict, List, Optional
from pydantic import BaseModel, Field, ConfigDict


# ==========================================
# 1. PROJECTS & FOLDERS
# ==========================================
class FolderCreate(BaseModel):
    name: str = Field(..., max_length=80)
    parent_id: Optional[str] = None
    color_hex: str = "#3B82F6"


class FolderResponse(FolderCreate):
    id: str
    created_at: datetime
    model_config = ConfigDict(from_attributes=True)


class ProjectCreate(BaseModel):
    name: str = Field(..., min_length=2, max_length=120)
    description: Optional[str] = None
    folder_id: Optional[str] = None
    world_id: Optional[str] = None
    tags: List[str] = Field(default_factory=list)
    is_template: bool = False
    visibility: str = "team"


class ProjectResponse(ProjectCreate):
    id: str
    slug: str
    active_version: str
    created_by_id: str
    created_at: datetime
    updated_at: datetime
    metrics: Dict[str, Any] = Field(default_factory=dict)
    model_config = ConfigDict(from_attributes=True)


# ==========================================
# 2. WORLDS & LOCATIONS
# ==========================================
class LocationDTO(BaseModel):
    id: Optional[str] = None
    name: str
    climate: str
    lighting_type: str
    architectural_style: str
    coordinates: Dict[str, float] = Field(default_factory=dict)
    lore_notes: Optional[str] = None


class LoreEntryDTO(BaseModel):
    id: Optional[str] = None
    title: str
    category: str = "history"
    content: str
    canon_status: str = "immutable_canon"


class WorldCreate(BaseModel):
    name: str = Field(..., min_length=3, max_length=120)
    genre: str = "cyberpunk"
    description: str
    atmosphere_tone: str
    physics_rules: str
    aesthetic_signature: str
    locations: List[LocationDTO] = Field(default_factory=list)
    lore_entries: List[LoreEntryDTO] = Field(default_factory=list)


class WorldResponse(WorldCreate):
    id: str
    created_at: datetime
    updated_at: datetime
    model_config = ConfigDict(from_attributes=True)


# ==========================================
# 3. CHARACTERS
# ==========================================
class TraitDTO(BaseModel):
    name: str
    strength: float = 0.9
    visual_manifestation: str


class AppearanceLockDTO(BaseModel):
    seed_anchor: int
    facial_structure: str
    hair_style_and_color: str
    eye_color: str
    signature_outfit: str
    accessories: List[str] = Field(default_factory=list)
    lora_trigger_word: Optional[str] = None
    negative_prompt_tokens: List[str] = Field(default_factory=list)


class VoiceSpecDTO(BaseModel):
    voice_model_id: str
    timbre: str
    pitch_shift: float = 0.0
    pace_wpm: int = 160
    accent: str


class CharacterCreate(BaseModel):
    world_id: str
    name: str = Field(..., min_length=2, max_length=120)
    role: str = "protagonist"
    archetype: str
    backstory: str
    traits: List[TraitDTO] = Field(default_factory=list)
    appearance_lock: AppearanceLockDTO
    voice_spec: VoiceSpecDTO


class CharacterResponse(CharacterCreate):
    id: str
    consistency_score: float = 98.0
    created_at: datetime
    updated_at: datetime
    model_config = ConfigDict(from_attributes=True)


# ==========================================
# 4. SCENES & SHOTS
# ==========================================
class ShotCreate(BaseModel):
    sequence_index: int = 1
    title: str
    duration_seconds: float = 2.2
    visual_prompt: str
    negative_prompt: str = "blurry, watermark"
    camera_motion: Dict[str, Any] = Field(default_factory=dict)
    lighting_cue: str = "cinematic 35mm"
    dialogue_script: Optional[str] = None
    target_provider: str = "wan2.2"


class ShotResponse(ShotCreate):
    id: str
    scene_id: str
    generation_status: str
    generated_video_url: Optional[str] = None
    created_at: datetime
    model_config = ConfigDict(from_attributes=True)


# ==========================================
# 5. PROMPT OPTIMIZER
# ==========================================
class PromptOptimizeRequest(BaseModel):
    prompt: str = Field(..., min_length=3)
    target_engine: str = "wan2.2"


class PromptScoreDTO(BaseModel):
    visual_clarity: int
    temporal_motion_safety: int
    character_consistency_guard: int
    ypp_policy_safety: int
    lighting_coherence: int
    overall_score: float


class PromptOptimizeResponse(BaseModel):
    original_prompt: str
    optimized_prompt: str
    negative_prompt: str
    score: PromptScoreDTO
    explanation: str


# ==========================================
# 6. MULTI-AGENT EXECUTION
# ==========================================
class AgentExecuteRequest(BaseModel):
    agent_id: str
    task_prompt: str


class AgentResponse(BaseModel):
    id: str
    role: str
    display_name: str
    specialization: str
    status: str
    working_memory: Dict[str, Any] = Field(default_factory=dict)
    recent_logs: List[Dict[str, Any]] = Field(default_factory=list)
    metrics: Dict[str, Any] = Field(default_factory=dict)
    model_config = ConfigDict(from_attributes=True)


# ==========================================
# 7. GENERATION & GPU
# ==========================================
class GenerationJobCreate(BaseModel):
    project_id: str
    shot_id: Optional[str] = None
    prompt: str = Field(..., min_length=3)
    negative_prompt: Optional[str] = None
    provider: str = "wan2.2"
    task_type: str = "generate"
    priority: str = "normal"
    reference_image_url: Optional[str] = None


class GenerationJobResponse(BaseModel):
    id: str
    project_id: str
    task_type: str
    provider: str
    prompt: str
    status: str
    progress_percent: int
    vram_peak_gb: float
    assigned_worker_id: Optional[str] = None
    artifact_url: Optional[str] = None
    created_at: datetime
    model_config = ConfigDict(from_attributes=True)


class GPUWorkerResponse(BaseModel):
    id: str
    name: str
    hostname: str
    gpu_model: str
    total_vram_gb: float
    allocated_vram_gb: float
    temperature_celsius: int
    power_watts: int
    compute_utilization_pct: int
    status: str
    supported_engines: List[str]
    jobs_processed_today: int
    model_config = ConfigDict(from_attributes=True)


# ==========================================
# 8. MEMORY & SEARCH
# ==========================================
class SemanticSearchRequest(BaseModel):
    query: str
    limit: int = 5


class SemanticSearchItem(BaseModel):
    entity_type: str
    entity_id: str
    snippet: str
    similarity_score: float
    suggested_action: str

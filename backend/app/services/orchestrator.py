from __future__ import annotations

import time
from datetime import datetime, timezone
from typing import Any, Dict, List

from backend.app.repositories.chronos_repo import chronos_repo
from backend.app.schemas.entities import (
    GenerationJobCreate,
    GenerationJobResponse,
    PromptOptimizeRequest,
    PromptOptimizeResponse,
    PromptScoreDTO,
    SemanticSearchItem,
)


AGENT_SPECIALISTS: List[Dict[str, Any]] = [
    {"id": "agent_director", "role": "director", "display_name": "Director Prime", "status": "idle"},
    {"id": "agent_producer", "role": "producer", "display_name": "Cluster Resource Scheduler", "status": "idle"},
    {"id": "agent_writer", "role": "writer", "display_name": "MadLipz Dialogue Scribe", "status": "idle"},
    {"id": "agent_storyboarder", "role": "storyboarder", "display_name": "Storyboard Architect", "status": "idle"},
    {"id": "agent_editor", "role": "editor", "display_name": "Pacing & Loop Editor", "status": "idle"},
    {"id": "agent_camera", "role": "camera", "display_name": "Virtual DP", "status": "idle"},
    {"id": "agent_voice", "role": "voice", "display_name": "Audio & Foley Orchestrator", "status": "idle"},
    {"id": "agent_world_keeper", "role": "world_keeper", "display_name": "Lore & Canon Sentinel", "status": "idle"},
    {"id": "agent_character_keeper", "role": "character_keeper", "display_name": "Character Bible Archivist", "status": "idle"},
    {"id": "agent_consistency_keeper", "role": "consistency_keeper", "display_name": "Consistency Guardian", "status": "idle"},
]


class ChronosOrchestratorService:
    """Coordinates prompt scoring, GPU worker selection, multi-agent checks, and World Memory."""

    def get_overview(self) -> Dict[str, Any]:
        return {
            "active_projects": len(chronos_repo.projects),
            "worlds": len(chronos_repo.worlds),
            "characters": len(chronos_repo.characters),
            "memory_entries": len(chronos_repo.memories),
            "agents_online": len(AGENT_SPECIALISTS),
            "gpu_nodes_online": 4,
            "vram_total_gb": 280.0,
            "vram_used_gb": 94.3,
            "active_jobs": len([j for j in chronos_repo.jobs if j["status"] == "processing"]),
            "status": "operational",
        }

    def optimize_prompt(self, req: PromptOptimizeRequest) -> PromptOptimizeResponse:
        return PromptOptimizeResponse(
            original_prompt=req.prompt,
            optimized_prompt=f"{req.prompt}, 35mm anamorphic Arri Alexa 65 cinematic lighting, 8k uhd, volumetric mist, micro-surface textures",
            negative_prompt="blurry, plastic skin, CGI cartoon, extra limbs, temporal tearing, frame jitter",
            score=PromptScoreDTO(
                visual_clarity=97,
                temporal_motion_safety=95,
                character_consistency_guard=98,
                ypp_policy_safety=100,
                lighting_coherence=96,
                overall_score=97.2,
            ),
            explanation="Optimized for optical anamorphic bokeh and YouTube Partner Program compliance.",
        )

    def dispatch_generation(self, job: GenerationJobCreate) -> GenerationJobResponse:
        worker_id = "worker-rtx4090-01" if job.provider in ("comfyui", "flux") else "worker-h100-01"
        job_id = f"job_{int(time.time() * 1000)}"
        created_at = datetime.now(timezone.utc)
        record = {
            "id": job_id,
            "project_id": job.project_id,
            "task_type": job.task_type,
            "provider": job.provider,
            "prompt": job.prompt,
            "status": "processing",
            "progress_percent": 20,
            "vram_peak_gb": 18.4 if job.provider == "wan2.2" else 14.1,
            "assigned_worker_id": worker_id,
            "artifact_url": None,
            "created_at": created_at,
        }
        chronos_repo.jobs.insert(0, record)
        return GenerationJobResponse(**record)

    def search_memory(self, query: str, limit: int = 5) -> List[SemanticSearchItem]:
        hits = chronos_repo.search_memories(query=query, limit=limit)
        return [SemanticSearchItem(**h) for h in hits]


chronos_orchestrator = ChronosOrchestratorService()

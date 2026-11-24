from __future__ import annotations

from typing import Any, Dict, List, Optional
from fastapi import APIRouter, Query
from pydantic import BaseModel, Field

from backend.app.core.config import settings
from backend.app.repositories.chronos_repo import chronos_repo
from backend.app.schemas.entities import (
    GenerationJobCreate,
    GenerationJobResponse,
    PromptOptimizeRequest,
    PromptOptimizeResponse,
    SemanticSearchItem,
    SemanticSearchRequest,
)
from backend.app.services.orchestrator import AGENT_SPECIALISTS, chronos_orchestrator


class MemoryCreateDTO(BaseModel):
    entity_type: str = "lore"
    entity_id: str = Field(..., min_length=1)
    title: str = Field(..., min_length=1)
    snippet: str = Field(..., min_length=1)
    canon_locked: bool = False
    tags: List[str] = Field(default_factory=list)


v1_router = APIRouter(prefix=settings.API_V1_STR, tags=["ChronosForge V1"])


@v1_router.get("/overview")
async def get_overview() -> Dict[str, Any]:
    return chronos_orchestrator.get_overview()


@v1_router.get("/projects")
async def list_projects(
    limit: int = Query(default=20, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
) -> List[Dict[str, Any]]:
    return chronos_repo.list_projects(limit=limit, offset=offset)


@v1_router.get("/agents")
async def list_agents() -> List[Dict[str, Any]]:
    return AGENT_SPECIALISTS


@v1_router.post("/prompts/optimize", response_model=PromptOptimizeResponse)
async def optimize_prompt(req: PromptOptimizeRequest) -> PromptOptimizeResponse:
    return chronos_orchestrator.optimize_prompt(req)


@v1_router.post("/generate", response_model=GenerationJobResponse)
async def dispatch_generation(job: GenerationJobCreate) -> GenerationJobResponse:
    return chronos_orchestrator.dispatch_generation(job)


@v1_router.get("/memory")
async def list_memories(
    entity_type: Optional[str] = Query(default=None),
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
) -> List[Dict[str, Any]]:
    records = chronos_repo.list_memories(entity_type=entity_type, limit=limit, offset=offset)
    return [
        {
            "id": r.id,
            "entity_type": r.entity_type,
            "entity_id": r.entity_id,
            "title": r.title,
            "snippet": r.snippet,
            "canon_locked": r.canon_locked,
            "tags": r.tags,
            "updated_at": r.updated_at,
        }
        for r in records
    ]


@v1_router.post("/memory")
async def create_memory(body: MemoryCreateDTO) -> Dict[str, Any]:
    rec = chronos_repo.upsert_memory(
        entity_type=body.entity_type,
        entity_id=body.entity_id,
        title=body.title,
        snippet=body.snippet,
        canon_locked=body.canon_locked,
        tags=body.tags,
    )
    return {
        "id": rec.id,
        "entity_type": rec.entity_type,
        "entity_id": rec.entity_id,
        "title": rec.title,
        "snippet": rec.snippet,
        "canon_locked": rec.canon_locked,
    }


@v1_router.post("/memory/search", response_model=List[SemanticSearchItem])
async def search_memory(req: SemanticSearchRequest) -> List[SemanticSearchItem]:
    return chronos_orchestrator.search_memory(query=req.query, limit=req.limit)

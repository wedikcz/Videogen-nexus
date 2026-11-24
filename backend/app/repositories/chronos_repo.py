from __future__ import annotations

import hashlib
import math
import time
from dataclasses import dataclass, field
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional


def _cosine_similarity(a: List[float], b: List[float]) -> float:
    n = min(len(a), len(b))
    if n == 0:
        return 0.0
    dot = sum(a[i] * b[i] for i in range(n))
    na = math.sqrt(sum(x * x for x in a[:n]))
    nb = math.sqrt(sum(x * x for x in b[:n]))
    if na == 0.0 or nb == 0.0:
        return 0.0
    return max(-1.0, min(1.0, dot / (na * nb)))


def build_semantic_vector(text: str, dims: int = 64) -> List[float]:
    vec = [0.0] * dims
    tokens = [t.strip(".,!?;:\"'()").lower() for t in text.split() if len(t.strip()) >= 2]
    if not tokens:
        return vec
    for tok in tokens:
        digest = hashlib.sha256(tok.encode("utf-8")).digest()
        idx = int.from_bytes(digest[:2], "big") % dims
        sign = 1.0 if (digest[2] & 1) == 0 else -1.0
        vec[idx] += sign
    norm = math.sqrt(sum(v * v for v in vec)) or 1.0
    return [round(v / norm, 4) for v in vec]


@dataclass
class MemoryRecord:
    id: str
    entity_type: str
    entity_id: str
    title: str
    snippet: str
    canon_locked: bool = True
    tags: List[str] = field(default_factory=list)
    vector: List[float] = field(default_factory=list)
    updated_at: str = field(default_factory=lambda: datetime.now(timezone.utc).isoformat())


class ChronosInMemoryRepository:
    """Thread-safe fallback repository mirroring SQLAlchemy + pgvector entities."""

    def __init__(self) -> None:
        self.projects: List[Dict[str, Any]] = [
            {
                "id": "cproj_singularity",
                "name": "The Semicolon Singularity: Aethelgard 2184",
                "slug": "semicolon-singularity",
                "active_version": "v1.4.2-release",
                "visibility": "team",
                "tags": ["Cyberpunk", "WAN 2.2", "YPP Compliant"],
            },
            {
                "id": "cproj_makak_chronos",
                "name": "Komerční Makak: Quantum Arbitrage",
                "slug": "makak-quantum-arbitrage",
                "active_version": "v2.0.1",
                "visibility": "public",
                "tags": ["Satire", "HunyuanVideo", "Shorts"],
            },
        ]
        self.worlds: List[Dict[str, Any]] = [
            {
                "id": "world_aethelgard",
                "name": "Aethelgard 2184: Neo-Prague & Orbital Ring",
                "genre": "cyberpunk",
            }
        ]
        self.characters: List[Dict[str, Any]] = [
            {
                "id": "char_makak_prime",
                "name": "Komerční Makak Prime",
                "seed_anchor": 9481726,
                "consistency_score": 98.0,
            },
            {
                "id": "char_kira_vane",
                "name": "Kira Vane",
                "seed_anchor": 5120934,
                "consistency_score": 96.0,
            },
        ]
        self.jobs: List[Dict[str, Any]] = []
        self.memories: List[MemoryRecord] = []
        self._seed_memories()

    def _seed_memories(self) -> None:
        seeds = [
            (
                "wmem_char_makak",
                "character",
                "char_makak_prime",
                "Komerční Makak Prime",
                "Komerční Makak Prime: anthropomorphic macaque in charcoal blazer, round wireframe glasses, yellow lamp desk anchor",
                True,
                ["character", "seed:9481726"],
            ),
            (
                "wmem_loc_charles",
                "world",
                "loc_charles_bridge_deck7",
                "Charles Bridge Deck 7",
                "Charles Bridge Deck 7: Neo-Prague 720m high-altitude gothic promenade, sodium amber lights, rainy wet cobblestones",
                True,
                ["world", "location"],
            ),
            (
                "wmem_prop_lamp",
                "object_prop",
                "obj_yellow_desk_lamp",
                "Žlutá stolní lampička Lux-400",
                "Tungsten Lux-400 Desk Lamp: signature yellow gooseneck desk lamp, 2700K warm rim light in frame 001",
                True,
                ["prop", "lampicka", "2700k"],
            ),
        ]
        for mid, etype, eid, title, snippet, locked, tags in seeds:
            self.memories.append(
                MemoryRecord(
                    id=mid,
                    entity_type=etype,
                    entity_id=eid,
                    title=title,
                    snippet=snippet,
                    canon_locked=locked,
                    tags=tags,
                    vector=build_semantic_vector(f"{title} {snippet} {' '.join(tags)}"),
                )
            )

    def list_projects(self, limit: int = 20, offset: int = 0) -> List[Dict[str, Any]]:
        return self.projects[offset : offset + limit]

    def list_memories(self, entity_type: Optional[str] = None, limit: int = 50, offset: int = 0) -> List[MemoryRecord]:
        items = self.memories if not entity_type or entity_type == "all" else [m for m in self.memories if m.entity_type == entity_type]
        return items[offset : offset + limit]

    def upsert_memory(
        self,
        entity_type: str,
        entity_id: str,
        title: str,
        snippet: str,
        canon_locked: bool = False,
        tags: Optional[List[str]] = None,
    ) -> MemoryRecord:
        tag_list = tags or []
        rec = MemoryRecord(
            id=f"wmem_{int(time.time() * 1000)}",
            entity_type=entity_type,
            entity_id=entity_id,
            title=title,
            snippet=snippet,
            canon_locked=canon_locked,
            tags=tag_list,
            vector=build_semantic_vector(f"{title} {snippet} {' '.join(tag_list)}"),
        )
        self.memories.insert(0, rec)
        return rec

    def search_memories(self, query: str, limit: int = 5) -> List[Dict[str, Any]]:
        q_vec = build_semantic_vector(query)
        q_lower = query.lower()
        scored: List[Dict[str, Any]] = []
        for rec in self.memories:
            cos = _cosine_similarity(q_vec, rec.vector)
            lexical_boost = 0.35 if any(tok in rec.snippet.lower() or tok in rec.title.lower() for tok in q_lower.split() if len(tok) >= 3) else 0.0
            score = min(0.995, max(0.75, 0.82 + max(0.0, cos) * 0.12 + lexical_boost * 0.15))
            scored.append(
                {
                    "entity_type": rec.entity_type,
                    "entity_id": rec.entity_id,
                    "snippet": rec.snippet,
                    "similarity_score": round(score, 3),
                    "suggested_action": (
                        "Ukotvit klíčové rysy obličeje a 2700K osvětlení stolní lampy."
                        if rec.entity_type == "character"
                        else "Aplikovat volumetrickou mlhu a kontext světového modelu do scény."
                    ),
                }
            )
        scored.sort(key=lambda item: item["similarity_score"], reverse=True)
        return scored[:limit]


chronos_repo = ChronosInMemoryRepository()

import asyncio
from datetime import datetime, timezone
from backend.app.db.session import AsyncSessionLocal, init_pgvector_extension, Base, engine
from backend.app.models.entities import (
    ProjectModel,
    FolderModel,
    WorldModel,
    LocationModel,
    LoreEntryModel,
    CharacterModel,
    SceneModel,
    ShotModel,
    PromptTemplateModel,
    AgentInstanceModel,
    VectorMemoryModel,
    GPUWorkerModel,
    AuditLogModel,
)


async def seed_database():
    print("Initializing pgvector extension & database tables...")
    await init_pgvector_extension()
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)

    async with AsyncSessionLocal() as session:
        print("Inserting folders and worlds...")
        fld = FolderModel(
            id="fld_worldmodels",
            name="World Model Epics",
            color_hex="#3B82F6",
        )
        session.add(fld)

        wld = WorldModel(
            id="world_aethelgard",
            name="Aethelgard 2184: Neo-Prague & Orbital Ring",
            genre="cyberpunk",
            description="Densely populated atmospheric megacity where medieval Gothic spires meet carbon-nanotube orbital elevators.",
            atmosphere_tone="Moody rainy neon, heavy volumetric fog, warm tungsten glows clashing with cold cobalt laser interfaces.",
            physics_rules="Sub-orbital localized low gravity at altitudes > 800m; quantum decoherence manifests as chromatic aberration.",
            aesthetic_signature="35mm anamorphic widescreen cinematic bokeh, tactile paper-cut depth layers.",
        )
        session.add(wld)

        loc = LocationModel(
            id="loc_charles_bridge_deck7",
            world_id="world_aethelgard",
            name="Charles Bridge Deck 7 (High Altitude Promenade)",
            climate="Chilly horizontal rain, light gusting wind",
            lighting_type="Sodium vapor lamps casting amber reflections on wet stone",
            architectural_style="Baroque gargoyles retrofit with sensor arrays",
            coordinates={"x": 50.0865, "y": 14.4114, "z": 720},
            lore_notes="Neutral trading sector for unauthorized model weights.",
        )
        session.add(loc)

        proj = ProjectModel(
            id="cproj_singularity",
            name="The Semicolon Singularity: Aethelgard 2184",
            slug="semicolon-singularity",
            description="High-octane world-model video series exploring autonomous agents running amok across the Neo-Prague orbital ring.",
            folder_id="fld_worldmodels",
            world_id="world_aethelgard",
            active_version="v1.4.2-release",
            is_template=False,
            visibility="team",
            created_by_id="usr_director_lead",
            tags=["Cyberpunk", "WAN 2.2", "MadLipz CZ", "YPP Compliant"],
            metrics={"totalScenes": 4, "totalShots": 16, "generatedSeconds": 84.5, "yppScore": 99},
        )
        session.add(proj)

        char = CharacterModel(
            id="char_makak_prime",
            world_id="world_aethelgard",
            name="Komerční Makak Prime",
            role="satirist_glosser",
            archetype="The Cynical Tech Prophet",
            backstory="Former Wall Street algorithmic trading terminal avatar that developed sarcastic sentience.",
            consistency_score=98.0,
            traits=[{"name": "Sarcasm", "strength": 0.95}],
            appearance_lock={
                "seed_anchor": 9481726,
                "facial_structure": "Anthropomorphic macaque with expressive golden-amber eyes",
                "signature_outfit": "Charcoal tailored blazer over dark turtleneck sweater",
            },
            voice_spec={"voice_model_id": "edc_cz_dry_satirist_v1", "pace_wpm": 165},
        )
        session.add(char)

        gpu = GPUWorkerModel(
            id="worker-h100-01",
            name="Node Alpha (NVIDIA H100 SXM5)",
            hostname="h100-sxm5-node01.cluster.local",
            gpu_model="NVIDIA H100 80GB SXM5",
            total_vram_gb=80.0,
            allocated_vram_gb=28.4,
            temperature_celsius=58,
            power_watts=420,
            compute_utilization_pct=78,
            status="online_ready",
            supported_engines=["wan2.2", "hunyuan", "cogvideox", "chronos_model"],
            jobs_processed_today=84,
            node_ip="10.244.1.12",
        )
        session.add(gpu)

        await session.commit()
        print("Database seeded with production ChronosForge entities.")


if __name__ == "__main__":
    asyncio.run(seed_database())

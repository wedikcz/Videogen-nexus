import pytest
from backend.app.services.video_engine import get_video_provider, WANProvider, HunyuanProvider, ChronosProvider


@pytest.mark.asyncio
async def test_wan_provider_generation():
    provider = get_video_provider("wan2.2")
    assert isinstance(provider, WANProvider)
    result = await provider.generate("Cyberpunk street", "blurry")
    assert result["provider"] == "wan2.2"
    assert result["status"] == "ready"
    assert result["fps"] == 60


@pytest.mark.asyncio
async def test_hunyuan_provider_generation():
    provider = get_video_provider("hunyuan")
    assert isinstance(provider, HunyuanProvider)
    result = await provider.generate("Dialogue scene with lip sync", "blurry")
    assert result["provider"] == "hunyuan"
    assert result["duration_seconds"] > 2.0


@pytest.mark.asyncio
async def test_chronos_model_world_latent():
    provider = get_video_provider("chronos_model")
    assert isinstance(provider, ChronosProvider)
    result = await provider.generate("World latent state anchor", "blurry")
    assert result["provider"] == "chronos_model"
    assert "latent_physics_state_hash" in result


@pytest.mark.asyncio
async def test_consistency_check():
    provider = get_video_provider("wan2.2")
    audit = await provider.consistency_check("https://example.com/video.mp4", [0.1, 0.2])
    assert audit["passed"] is True
    assert audit["cosine_similarity"] > 0.95

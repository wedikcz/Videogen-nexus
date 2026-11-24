import pytest
from httpx import AsyncClient, ASGITransport
from backend.app.main import app


@pytest.mark.asyncio
async def test_health_check():
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as ac:
        response = await ac.get("/health")
        assert response.status_code == 200
        data = response.json()
        assert data["status"] == "healthy"
        assert "ChronosForge" in data["service"]


@pytest.mark.asyncio
async def test_chronos_overview():
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as ac:
        response = await ac.get("/api/v1/overview")
        assert response.status_code == 200
        data = response.json()
        assert data["active_projects"] >= 1
        assert data["gpu_nodes_online"] >= 1


@pytest.mark.asyncio
async def test_prompt_optimization():
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as ac:
        response = await ac.post(
            "/api/v1/prompts/optimize",
            json={"prompt": "Makak Prime na Karlově mostě", "target_engine": "wan2.2"},
        )
        assert response.status_code == 200
        data = response.json()
        assert "Arri Alexa" in data["optimized_prompt"]
        assert data["score"]["overall_score"] > 90.0


@pytest.mark.asyncio
async def test_semantic_memory_search():
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as ac:
        response = await ac.post(
            "/api/v1/memory/search",
            json={"query": "žlutá lampička", "limit": 2},
        )
        assert response.status_code == 200
        items = response.json()
        assert len(items) == 2
        assert items[0]["similarity_score"] > 0.90

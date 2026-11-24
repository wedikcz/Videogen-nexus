import time
from contextlib import asynccontextmanager
from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from prometheus_client import Counter, Histogram, generate_latest, CONTENT_TYPE_LATEST
from backend.app.core.config import settings
from backend.app.db.session import init_pgvector_extension, engine, Base
from backend.app.models.entities import ProjectModel, WorldModel, CharacterModel  # ensures models are loaded


# Prometheus metrics
REQUEST_COUNT = Counter("chronos_http_requests_total", "Total HTTP requests", ["method", "endpoint", "status_code"])
REQUEST_LATENCY = Histogram("chronos_http_request_duration_seconds", "HTTP request latency in seconds", ["endpoint"])
INFERENCE_COUNT = Counter("chronos_inference_dispatches_total", "Total video generation dispatches", ["provider", "task"])


@asynccontextmanager
async def lifespan(app: FastAPI):
    # Startup: ensure pgvector and database schemas
    try:
        await init_pgvector_extension()
        async with engine.begin() as conn:
            await conn.run_sync(Base.metadata.create_all)
        print("ChronosForge database schemas and pgvector initialized successfully.")
    except Exception as e:
        print(f"PostgreSQL connection deferred or offline (using memory vault): {e}")
    yield
    # Shutdown
    await engine.dispose()


app = FastAPI(
    title=settings.PROJECT_NAME,
    version=settings.VERSION,
    description="World Model Driven AI Video Generation Platform - Natively integrated with VideoNexus EDC.",
    openapi_url=f"{settings.API_V1_STR}/openapi.json",
    docs_url=f"{settings.API_V1_STR}/docs",
    redoc_url=f"{settings.API_V1_STR}/redoc",
    lifespan=lifespan,
)

# CORS
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.BACKEND_CORS_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.middleware("http")
async def prometheus_metrics_middleware(request: Request, call_next):
    start_time = time.time()
    response = await call_next(request)
    duration = time.time() - start_time
    
    endpoint = request.url.path
    status_code = str(response.status_code)
    REQUEST_COUNT.labels(method=request.method, endpoint=endpoint, status_code=status_code).inc()
    REQUEST_LATENCY.labels(endpoint=endpoint).observe(duration)
    return response


@app.get("/health", tags=["Health"])
async def health_check():
    return {
        "status": "healthy",
        "service": "ChronosForge Engine",
        "version": settings.VERSION,
        "environment": settings.ENVIRONMENT,
    }


@app.get("/metrics", tags=["Observability"])
async def metrics():
    return JSONResponse(content=generate_latest().decode("utf-8"), media_type=CONTENT_TYPE_LATEST)


from backend.app.api.v1.routers.chronos_router import v1_router

app.include_router(v1_router)

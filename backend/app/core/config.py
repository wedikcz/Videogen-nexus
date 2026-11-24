import os
from typing import List
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    PROJECT_NAME: str = "VideoNexus EDC - ChronosForge Engine"
    VERSION: str = "2.4.0"
    API_V1_STR: str = "/api/v1"
    
    # Environment
    ENVIRONMENT: str = os.getenv("ENVIRONMENT", "production")
    DEBUG: bool = os.getenv("DEBUG", "false").lower() == "true"
    
    # CORS
    BACKEND_CORS_ORIGINS: List[str] = [
        "http://localhost:3000",
        "http://127.0.0.1:3000",
        "https://videonexus.ai",
        "*"
    ]
    
    # Database (PostgreSQL 16 + pgvector)
    POSTGRES_SERVER: str = os.getenv("POSTGRES_SERVER", "localhost")
    POSTGRES_PORT: int = int(os.getenv("POSTGRES_PORT", "5432"))
    POSTGRES_USER: str = os.getenv("POSTGRES_USER", "chronos_user")
    POSTGRES_PASSWORD: str = os.getenv("POSTGRES_PASSWORD", "chronos_secret_2026")
    POSTGRES_DB: str = os.getenv("POSTGRES_DB", "chronosforge_db")
    
    @property
    def SQLALCHEMY_DATABASE_URI(self) -> str:
        return f"postgresql+asyncpg://{self.POSTGRES_USER}:{self.POSTGRES_PASSWORD}@{self.POSTGRES_SERVER}:{self.POSTGRES_PORT}/{self.POSTGRES_DB}"
    
    # Redis & Redis Streams
    REDIS_HOST: str = os.getenv("REDIS_HOST", "localhost")
    REDIS_PORT: int = int(os.getenv("REDIS_PORT", "6379"))
    REDIS_PASSWORD: str = os.getenv("REDIS_PASSWORD", "")
    REDIS_STREAM_KEY: str = "chronos:inference:stream"
    REDIS_GROUP_NAME: str = "chronos-gpu-workers"
    
    # S3 / MinIO Storage
    MINIO_ENDPOINT: str = os.getenv("MINIO_ENDPOINT", "localhost:9000")
    MINIO_ACCESS_KEY: str = os.getenv("MINIO_ACCESS_KEY", "minioadmin")
    MINIO_SECRET_KEY: str = os.getenv("MINIO_SECRET_KEY", "minioadmin_secret")
    MINIO_BUCKET_NAME: str = os.getenv("MINIO_BUCKET_NAME", "chronosforge-assets")
    MINIO_SECURE: bool = os.getenv("MINIO_SECURE", "false").lower() == "true"
    
    # Security & JWT
    SECRET_KEY: str = os.getenv("SECRET_KEY", "chronosforge_super_secure_jwt_secret_key_2026_production")
    ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 60 * 24 * 7  # 7 days
    
    # GPU & Inference
    MAX_CONCURRENT_GPU_JOBS: int = 16
    DEFAULT_VIDEO_PROVIDER: str = "wan2.2"
    EMBEDDING_DIMENSION: int = 1536

    model_config = SettingsConfigDict(case_sensitive=True, env_file=".env", extra="ignore")


settings = Settings()

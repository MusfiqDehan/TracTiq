from functools import lru_cache
from typing import Literal

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Application configuration loaded from environment variables."""

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    DATABASE_URL: str = "postgresql+psycopg://postgres:postgres@localhost:5443/tractiq"
    APP_NOW: str = "2026-11-11T15:00:00Z"
    APP_ENV: str = "development"
    AUTH_DEV_BYPASS: bool = False
    DEMO_USER_SWITCHER_ENABLED: bool = True
    DEMO_DEFAULT_PASSWORD: str = "tractiq-demo-2026"
    JWT_SECRET: str = "tractiq-dev-jwt-secret-key-min-32-chars-2026"
    JWT_ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 60
    REFRESH_TOKEN_EXPIRE_DAYS: int = 7
    SEED_FILE_PATH: str | None = None
    CORS_ORIGINS: str = "http://localhost:3003,http://127.0.0.1:3003"

    # Pluggable Media Provider:
    # - "local_webrtc": Zero-dependency native WebRTC over FastAPI WebSocket signaling (best for local dev)
    # - "livekit": Self-hosted LiveKit SFU or LiveKit Cloud (best for 15-50+ participant production rooms)
    # - "cloudflare_realtime": Reserved adapter scaffold for Cloudflare Realtime SFU
    MEDIA_PROVIDER: Literal["local_webrtc", "livekit", "cloudflare_realtime"] = "local_webrtc"
    STUN_URLS: str = "stun:stun.l.google.com:19302"
    LIVEKIT_URL: str = "http://localhost:7880"
    LIVEKIT_PUBLIC_URL: str = "ws://localhost:7880"
    LIVEKIT_API_KEY: str = "devkey"
    LIVEKIT_API_SECRET: str = "tractiq_livekit_dev_secret_key_min_32_chars"

    CF_ACCOUNT_ID: str = ""
    CF_REALTIME_APP_ID: str = ""
    CF_REALTIME_APP_SECRET: str = ""

    @property
    def cors_origin_list(self) -> list[str]:
        return [origin.strip() for origin in self.CORS_ORIGINS.split(",") if origin.strip()]


@lru_cache
def get_settings() -> Settings:
    return Settings()

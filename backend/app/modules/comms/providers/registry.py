from app.core.config import get_settings
from app.core.errors import AppError
from app.modules.comms.providers.base import MediaProviderName, RealtimeMediaProvider
from app.modules.comms.providers.cloudflare_realtime_provider import CloudflareRealtimeProvider
from app.modules.comms.providers.livekit_provider import LiveKitMediaProvider
from app.modules.comms.providers.local_webrtc_provider import LocalWebRTCProvider

_PROVIDERS: dict[str, RealtimeMediaProvider] = {
    "local_webrtc": LocalWebRTCProvider(),
    "livekit": LiveKitMediaProvider(),
    "cloudflare_realtime": CloudflareRealtimeProvider(),
}

_RUNTIME_PROVIDER_OVERRIDE: MediaProviderName | None = None


def get_active_media_provider_name() -> MediaProviderName:
    """Return the active media provider name (runtime Super-Admin override or env default)."""
    if _RUNTIME_PROVIDER_OVERRIDE is not None:
        return _RUNTIME_PROVIDER_OVERRIDE
    return get_settings().MEDIA_PROVIDER


def set_active_media_provider_name(name: MediaProviderName | None) -> MediaProviderName:
    """Switch the active media provider at runtime (e.g., from Super-Admin panel)."""
    global _RUNTIME_PROVIDER_OVERRIDE
    if name is not None and name not in _PROVIDERS:
        raise AppError(422, "UNKNOWN_MEDIA_PROVIDER", f"Unsupported media provider: {name}")
    _RUNTIME_PROVIDER_OVERRIDE = name
    return get_active_media_provider_name()


def get_media_provider() -> RealtimeMediaProvider:
    """Return the active RealtimeMediaProvider."""
    return get_media_provider_by_name(get_active_media_provider_name())


def get_media_provider_by_name(name: str) -> RealtimeMediaProvider:
    provider = _PROVIDERS.get(name)
    if provider is None:
        raise AppError(404, "UNKNOWN_MEDIA_PROVIDER", f"Unsupported media provider: {name}")
    return provider

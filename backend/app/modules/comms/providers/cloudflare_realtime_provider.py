from typing import Any

from app.core.config import get_settings
from app.core.errors import AppError
from app.modules.comms.providers.base import (
    MediaProviderName,
    MediaSessionCredentials,
    NormalizedMediaEvent,
    ParticipantPermissions,
    ProviderParticipantInfo,
    PublishSource,
)


class CloudflareRealtimeProvider:
    """Adapter scaffold for Cloudflare Realtime (Calls / RealtimeKit SFU).

    Activate by setting MEDIA_PROVIDER=cloudflare_realtime along with
    CF_ACCOUNT_ID, CF_REALTIME_APP_ID, and CF_REALTIME_APP_SECRET, then wiring
    Cloudflare RealtimeKit meeting/participant token APIs in this class.
    All REST routes, moderation endpoints, webhooks, DB analytics, and React UI
    components stay 100% unchanged.
    """

    provider_name: MediaProviderName = "cloudflare_realtime"

    def _ensure_configured(self) -> None:
        settings = get_settings()
        if not (
            settings.CF_ACCOUNT_ID
            and settings.CF_REALTIME_APP_ID
            and settings.CF_REALTIME_APP_SECRET
        ):
            raise AppError(
                501,
                "MEDIA_PROVIDER_NOT_CONFIGURED",
                "Cloudflare Realtime provider requires CF_ACCOUNT_ID, CF_REALTIME_APP_ID, and CF_REALTIME_APP_SECRET.",
            )
        raise AppError(
            501,
            "MEDIA_PROVIDER_NOT_IMPLEMENTED",
            "Cloudflare Realtime adapter scaffold is ready; complete Cloudflare RealtimeKit token API wiring to enable.",
        )

    async def issue_session_credentials(
        self,
        *,
        room_name: str,
        participant_identity: str,
        participant_name: str,
        participant_metadata: dict[str, Any],
        permissions: ParticipantPermissions,
    ) -> MediaSessionCredentials:
        self._ensure_configured()
        raise AssertionError("unreachable")

    async def update_participant_permissions(
        self,
        *,
        room_name: str,
        participant_identity: str,
        permissions: ParticipantPermissions,
    ) -> None:
        self._ensure_configured()

    async def mute_participant_tracks(
        self,
        *,
        room_name: str,
        participant_identity: str,
        sources: list[PublishSource] | None = None,
    ) -> int:
        self._ensure_configured()
        return 0

    async def mute_all_participants(
        self,
        *,
        room_name: str,
        exclude_identities: set[str] | None = None,
        sources: list[PublishSource] | None = None,
    ) -> int:
        self._ensure_configured()
        return 0

    async def list_participants(self, *, room_name: str) -> list[ProviderParticipantInfo]:
        return []

    async def delete_room(self, *, room_name: str) -> None:
        return None

    def verify_and_parse_webhook(
        self,
        *,
        raw_body: bytes,
        headers: dict[str, str],
    ) -> NormalizedMediaEvent | None:
        self._ensure_configured()
        return None

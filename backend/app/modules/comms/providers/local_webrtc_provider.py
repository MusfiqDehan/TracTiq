from typing import Any

from app.core.config import get_settings
from app.modules.comms.hub import comms_hub
from app.modules.comms.providers.base import (
    MediaProviderName,
    MediaSessionCredentials,
    NormalizedMediaEvent,
    ParticipantPermissions,
    ProviderParticipantInfo,
    PublishSource,
)


class LocalWebRTCProvider:
    """Zero-dependency native WebRTC Mesh provider using TracTiq's FastAPI WebSocket for signaling.

    Ideal for local development, localhost multi-tab calls, and small team huddles with zero
    external SFU or Docker networking dependencies.
    """

    provider_name: MediaProviderName = "local_webrtc"

    def _ice_servers(self) -> list[dict[str, Any]]:
        settings = get_settings()
        urls = [u.strip() for u in settings.STUN_URLS.split(",") if u.strip()]
        if not urls:
            return []
        return [{"urls": urls}]

    async def issue_session_credentials(
        self,
        *,
        room_name: str,
        participant_identity: str,
        participant_name: str,
        participant_metadata: dict[str, Any],
        permissions: ParticipantPermissions,
    ) -> MediaSessionCredentials:
        sources = list(permissions.can_publish_sources) if permissions.can_publish else []
        return MediaSessionCredentials(
            provider="local_webrtc",
            endpoint_url="",
            token="local_ws_signaling",
            room_name=room_name,
            participant_identity=participant_identity,
            participant_name=participant_name,
            can_publish=permissions.can_publish,
            can_screen_share="screen_share" in sources,
            is_moderator=permissions.is_moderator,
            extra={
                "ice_servers": self._ice_servers(),
                "role": participant_metadata.get("role", "team_member"),
            },
        )

    async def update_participant_permissions(
        self,
        *,
        room_name: str,
        participant_identity: str,
        permissions: ParticipantPermissions,
    ) -> None:
        can_screen = (
            permissions.can_publish and "screen_share" in permissions.can_publish_sources
        )
        await comms_hub.update_webrtc_peer_permissions(
            room_name=room_name,
            identity=participant_identity,
            can_publish=permissions.can_publish,
            can_screen_share=can_screen,
        )

    async def mute_participant_tracks(
        self,
        *,
        room_name: str,
        participant_identity: str,
        sources: list[PublishSource] | None = None,
    ) -> int:
        sent = await comms_hub.send_to_webrtc_peer(
            room_name=room_name,
            target_identity=participant_identity,
            message={
                "type": "RTC_FORCE_MUTE",
                "room_name": room_name,
                "sources": list(sources) if sources else ["microphone"],
            },
        )
        return 1 if sent else 0

    async def mute_all_participants(
        self,
        *,
        room_name: str,
        exclude_identities: set[str] | None = None,
        sources: list[PublishSource] | None = None,
    ) -> int:
        return await comms_hub.broadcast_webrtc_room(
            room_name=room_name,
            exclude_identities=exclude_identities,
            message={
                "type": "RTC_FORCE_MUTE",
                "room_name": room_name,
                "sources": list(sources) if sources else ["microphone"],
            },
        )

    async def list_participants(self, *, room_name: str) -> list[ProviderParticipantInfo]:
        peers = await comms_hub.list_webrtc_peers(room_name)
        return [
            ProviderParticipantInfo(
                identity=str(p["identity"]),
                name=str(p["name"]),
                can_publish=bool(p["can_publish"]),
                track_sids=[],
            )
            for p in peers
        ]

    async def delete_room(self, *, room_name: str) -> None:
        await comms_hub.clear_room(room_name)

    def verify_and_parse_webhook(
        self,
        *,
        raw_body: bytes,
        headers: dict[str, str],
    ) -> NormalizedMediaEvent | None:
        return None

from dataclasses import dataclass, field
from typing import Any, Literal, Protocol

MediaProviderName = Literal["local_webrtc", "livekit", "cloudflare_realtime"]
PublishSource = Literal["microphone", "camera", "screen_share", "screen_share_audio"]
MediaEventKind = Literal[
    "room_started",
    "room_finished",
    "participant_joined",
    "participant_left",
    "screen_share_started",
]


@dataclass(slots=True)
class ParticipantPermissions:
    can_publish: bool
    can_subscribe: bool = True
    can_publish_data: bool = True
    can_publish_sources: list[PublishSource] = field(default_factory=list)
    is_moderator: bool = False


@dataclass(slots=True)
class MediaSessionCredentials:
    provider: MediaProviderName
    endpoint_url: str
    token: str
    room_name: str
    participant_identity: str
    participant_name: str
    can_publish: bool
    can_screen_share: bool
    is_moderator: bool
    extra: dict[str, Any] = field(default_factory=dict)


@dataclass(slots=True)
class ProviderParticipantInfo:
    identity: str
    name: str
    can_publish: bool
    track_sids: list[tuple[str, str]] = field(default_factory=list)  # (sid, source)


@dataclass(slots=True)
class NormalizedMediaEvent:
    provider: MediaProviderName
    event_kind: MediaEventKind
    room_name: str
    participant_identity: str | None = None
    track_source: str | None = None


class RealtimeMediaProvider(Protocol):
    """Provider-agnostic SFU control interface (LiveKit Self-Hosted/Cloud, Cloudflare Realtime)."""

    provider_name: MediaProviderName

    async def issue_session_credentials(
        self,
        *,
        room_name: str,
        participant_identity: str,
        participant_name: str,
        participant_metadata: dict[str, Any],
        permissions: ParticipantPermissions,
    ) -> MediaSessionCredentials: ...

    async def update_participant_permissions(
        self,
        *,
        room_name: str,
        participant_identity: str,
        permissions: ParticipantPermissions,
    ) -> None: ...

    async def mute_participant_tracks(
        self,
        *,
        room_name: str,
        participant_identity: str,
        sources: list[PublishSource] | None = None,
    ) -> int: ...

    async def mute_all_participants(
        self,
        *,
        room_name: str,
        exclude_identities: set[str] | None = None,
        sources: list[PublishSource] | None = None,
    ) -> int: ...

    async def list_participants(self, *, room_name: str) -> list[ProviderParticipantInfo]: ...

    async def delete_room(self, *, room_name: str) -> None: ...

    def verify_and_parse_webhook(
        self,
        *,
        raw_body: bytes,
        headers: dict[str, str],
    ) -> NormalizedMediaEvent | None: ...

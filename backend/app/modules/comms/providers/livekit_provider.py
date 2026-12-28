import base64
import hashlib
import json
import logging
from datetime import UTC, datetime, timedelta
from typing import Any

import httpx
import jwt
from jwt import InvalidTokenError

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

logger = logging.getLogger(__name__)

_SOURCE_TO_PROTO: dict[str, str] = {
    "microphone": "MICROPHONE",
    "camera": "CAMERA",
    "screen_share": "SCREEN_SHARE",
    "screen_share_audio": "SCREEN_SHARE_AUDIO",
}


class LiveKitMediaProvider:
    """SFU provider for both Self-Hosted LiveKit and LiveKit Cloud (zero code change between both)."""

    provider_name: MediaProviderName = "livekit"

    def _creds(self) -> tuple[str, str, str, str]:
        settings = get_settings()
        return (
            settings.LIVEKIT_URL.rstrip("/"),
            settings.LIVEKIT_PUBLIC_URL.rstrip("/"),
            settings.LIVEKIT_API_KEY,
            settings.LIVEKIT_API_SECRET,
        )

    def _mint_server_jwt(self, room_name: str | None = None) -> str:
        _, _, api_key, api_secret = self._creds()
        now = datetime.now(UTC)
        video_grant: dict[str, Any] = {
            "roomAdmin": True,
            "roomList": True,
            "roomCreate": True,
        }
        if room_name:
            video_grant["room"] = room_name
        payload: dict[str, Any] = {
            "iss": api_key,
            "nbf": int(now.timestamp()),
            "iat": int(now.timestamp()),
            "exp": int((now + timedelta(minutes=5)).timestamp()),
            "video": video_grant,
        }
        return jwt.encode(payload, api_secret, algorithm="HS256")

    async def _twirp_call(
        self,
        method: str,
        payload: dict[str, Any],
        *,
        room_name: str | None = None,
    ) -> dict[str, Any]:
        server_url, _, _, _ = self._creds()
        http_base = server_url.replace("wss://", "https://").replace("ws://", "http://")
        url = f"{http_base}/twirp/livekit.RoomService/{method}"
        token = self._mint_server_jwt(room_name=room_name)
        try:
            async with httpx.AsyncClient(timeout=5.0) as client:
                res = await client.post(
                    url,
                    headers={
                        "Authorization": f"Bearer {token}",
                        "Content-Type": "application/json",
                    },
                    json=payload,
                )
            if res.status_code == 404:
                return {}
            res.raise_for_status()
            return dict(res.json()) if res.content else {}
        except httpx.HTTPError as exc:
            logger.warning("LiveKit Twirp %s skipped/failed (%s): %s", method, url, exc)
            return {}

    async def issue_session_credentials(
        self,
        *,
        room_name: str,
        participant_identity: str,
        participant_name: str,
        participant_metadata: dict[str, Any],
        permissions: ParticipantPermissions,
    ) -> MediaSessionCredentials:
        _, public_url, api_key, api_secret = self._creds()
        now = datetime.now(UTC)
        sources = list(permissions.can_publish_sources) if permissions.can_publish else []
        video_grant: dict[str, Any] = {
            "roomJoin": True,
            "room": room_name,
            "canSubscribe": permissions.can_subscribe,
            "canPublish": permissions.can_publish,
            "canPublishData": permissions.can_publish_data,
            "roomAdmin": permissions.is_moderator,
        }
        if permissions.can_publish:
            video_grant["canPublishSources"] = sources

        token_payload: dict[str, Any] = {
            "iss": api_key,
            "sub": participant_identity,
            "name": participant_name,
            "metadata": json.dumps(participant_metadata),
            "nbf": int(now.timestamp()),
            "iat": int(now.timestamp()),
            "exp": int((now + timedelta(hours=6)).timestamp()),
            "video": video_grant,
        }
        token = jwt.encode(token_payload, api_secret, algorithm="HS256")
        return MediaSessionCredentials(
            provider="livekit",
            endpoint_url=public_url,
            token=token,
            room_name=room_name,
            participant_identity=participant_identity,
            participant_name=participant_name,
            can_publish=permissions.can_publish,
            can_screen_share="screen_share" in sources,
            is_moderator=permissions.is_moderator,
        )

    async def update_participant_permissions(
        self,
        *,
        room_name: str,
        participant_identity: str,
        permissions: ParticipantPermissions,
    ) -> None:
        proto_sources = [
            _SOURCE_TO_PROTO[src]
            for src in permissions.can_publish_sources
            if src in _SOURCE_TO_PROTO
        ]
        await self._twirp_call(
            "UpdateParticipant",
            {
                "room": room_name,
                "identity": participant_identity,
                "permission": {
                    "can_subscribe": permissions.can_subscribe,
                    "can_publish": permissions.can_publish,
                    "can_publish_data": permissions.can_publish_data,
                    "can_publish_sources": proto_sources if permissions.can_publish else [],
                },
            },
            room_name=room_name,
        )

    async def list_participants(self, *, room_name: str) -> list[ProviderParticipantInfo]:
        data = await self._twirp_call(
            "ListParticipants",
            {"room": room_name},
            room_name=room_name,
        )
        items: list[ProviderParticipantInfo] = []
        for raw in data.get("participants", []):
            perm = raw.get("permission") or {}
            tracks: list[tuple[str, str]] = []
            for tr in raw.get("tracks", []):
                sid = str(tr.get("sid") or "")
                src = str(tr.get("source") or "").lower()
                if sid:
                    tracks.append((sid, src))
            items.append(
                ProviderParticipantInfo(
                    identity=str(raw.get("identity") or ""),
                    name=str(raw.get("name") or ""),
                    can_publish=bool(perm.get("can_publish", True)),
                    track_sids=tracks,
                )
            )
        return items

    async def mute_participant_tracks(
        self,
        *,
        room_name: str,
        participant_identity: str,
        sources: list[PublishSource] | None = None,
    ) -> int:
        participants = await self.list_participants(room_name=room_name)
        target = next((p for p in participants if p.identity == participant_identity), None)
        if target is None:
            return 0
        allowed_sources = set(sources) if sources else None
        muted_count = 0
        for sid, src in target.track_sids:
            if allowed_sources is not None and src not in allowed_sources:
                continue
            await self._twirp_call(
                "MutePublishedTrack",
                {
                    "room": room_name,
                    "identity": participant_identity,
                    "track_sid": sid,
                    "muted": True,
                },
                room_name=room_name,
            )
            muted_count += 1
        return muted_count

    async def mute_all_participants(
        self,
        *,
        room_name: str,
        exclude_identities: set[str] | None = None,
        sources: list[PublishSource] | None = None,
    ) -> int:
        excluded = exclude_identities or set()
        participants = await self.list_participants(room_name=room_name)
        allowed_sources = set(sources) if sources else None
        muted_count = 0
        for p in participants:
            if p.identity in excluded:
                continue
            for sid, src in p.track_sids:
                if allowed_sources is not None and src not in allowed_sources:
                    continue
                await self._twirp_call(
                    "MutePublishedTrack",
                    {
                        "room": room_name,
                        "identity": p.identity,
                        "track_sid": sid,
                        "muted": True,
                    },
                    room_name=room_name,
                )
                muted_count += 1
        return muted_count

    async def delete_room(self, *, room_name: str) -> None:
        await self._twirp_call("DeleteRoom", {"room": room_name}, room_name=room_name)

    def verify_and_parse_webhook(
        self,
        *,
        raw_body: bytes,
        headers: dict[str, str],
    ) -> NormalizedMediaEvent | None:
        _, _, api_key, api_secret = self._creds()
        auth_header = headers.get("authorization") or headers.get("Authorization") or ""
        token = auth_header[7:].strip() if auth_header.lower().startswith("bearer ") else auth_header.strip()
        if not token:
            raise AppError(401, "INVALID_WEBHOOK_SIGNATURE", "Missing LiveKit webhook Authorization header.")

        try:
            claims = jwt.decode(token, api_secret, algorithms=["HS256"], options={"verify_aud": False})
        except InvalidTokenError as exc:
            raise AppError(401, "INVALID_WEBHOOK_SIGNATURE", "Invalid LiveKit webhook signature.") from exc

        if claims.get("iss") != api_key:
            raise AppError(401, "INVALID_WEBHOOK_SIGNATURE", "LiveKit webhook API key mismatch.")

        expected_sha = base64.b64encode(hashlib.sha256(raw_body).digest()).decode("ascii")
        if claims.get("sha256") != expected_sha:
            raise AppError(401, "INVALID_WEBHOOK_SIGNATURE", "LiveKit webhook payload digest mismatch.")

        data = json.loads(raw_body.decode("utf-8"))
        event_name = str(data.get("event") or "")
        room_name = str((data.get("room") or {}).get("name") or "")
        participant_identity = (data.get("participant") or {}).get("identity")
        track_source = str((data.get("track") or {}).get("source") or "").lower() or None

        if not room_name:
            return None

        if event_name == "room_started":
            return NormalizedMediaEvent("livekit", "room_started", room_name)
        if event_name == "room_finished":
            return NormalizedMediaEvent("livekit", "room_finished", room_name)
        if event_name == "participant_joined":
            return NormalizedMediaEvent(
                "livekit",
                "participant_joined",
                room_name,
                participant_identity=str(participant_identity) if participant_identity else None,
            )
        if event_name == "participant_left":
            return NormalizedMediaEvent(
                "livekit",
                "participant_left",
                room_name,
                participant_identity=str(participant_identity) if participant_identity else None,
            )
        if event_name == "track_published" and track_source in ("screen_share", "screen_share_audio"):
            return NormalizedMediaEvent(
                "livekit",
                "screen_share_started",
                room_name,
                participant_identity=str(participant_identity) if participant_identity else None,
                track_source=track_source,
            )
        return None

import asyncio
import json
from dataclasses import dataclass
from datetime import UTC, datetime
from typing import Any

from fastapi import WebSocket


@dataclass(slots=True, eq=False)
class CommsConnection:
    websocket: WebSocket
    company_id: str
    team_id: str
    user_id: str
    user_name: str
    user_role: str
    room_name: str


@dataclass(slots=True)
class RaisedHandState:
    user_id: str
    user_name: str
    user_role: str
    raised_at: datetime


@dataclass(slots=True)
class WebRTCPeerState:
    identity: str
    name: str
    role: str
    is_moderator: bool
    can_publish: bool
    can_screen_share: bool
    mic_enabled: bool
    camera_enabled: bool
    screen_sharing: bool
    conn: CommsConnection

    def to_public_dict(self) -> dict[str, Any]:
        return {
            "identity": self.identity,
            "name": self.name,
            "role": self.role,
            "is_moderator": self.is_moderator,
            "can_publish": self.can_publish,
            "can_screen_share": self.can_screen_share,
            "mic_enabled": self.mic_enabled,
            "camera_enabled": self.camera_enabled,
            "screen_sharing": self.screen_sharing,
        }


class CommsHub:
    """In-memory Chat, Raise-Hand, Presence, Local WebRTC Signaling & Feature-Flag hub."""

    def __init__(self) -> None:
        self._by_team: dict[str, set[CommsConnection]] = {}
        self._raised_hands: dict[str, dict[str, RaisedHandState]] = {}
        self._call_members: dict[str, set[str]] = {}
        self._webrtc_peers: dict[str, dict[str, WebRTCPeerState]] = {}
        self._lock = asyncio.Lock()

    async def connect(self, conn: CommsConnection) -> None:
        async with self._lock:
            self._by_team.setdefault(conn.team_id, set()).add(conn)

    async def disconnect(self, conn: CommsConnection) -> list[tuple[str, str]]:
        """Remove a closed WebSocket and return any (room_name, identity) WebRTC rooms left."""
        left_rooms: list[tuple[str, str]] = []
        async with self._lock:
            bucket = self._by_team.get(conn.team_id)
            if bucket is not None:
                bucket.discard(conn)
                if not bucket:
                    self._by_team.pop(conn.team_id, None)

            for room_name, peers in list(self._webrtc_peers.items()):
                existing = peers.get(conn.user_id)
                if existing is not None and existing.conn is conn:
                    peers.pop(conn.user_id, None)
                    left_rooms.append((room_name, conn.user_id))
                    if not peers:
                        self._webrtc_peers.pop(room_name, None)
                    members = self._call_members.get(room_name)
                    if members is not None:
                        members.discard(conn.user_id)
                        if not members:
                            self._call_members.pop(room_name, None)

        for room_name, identity in left_rooms:
            await self.broadcast_webrtc_room(
                room_name=room_name,
                message={
                    "type": "RTC_PEER_LEFT",
                    "room_name": room_name,
                    "identity": identity,
                },
            )
            remaining = await self.call_participant_count(room_name)
            await self.broadcast_team(
                conn.team_id,
                {
                    "type": "CALL_PRESENCE_UPDATED",
                    "team_id": conn.team_id,
                    "room_name": room_name,
                    "participant_count": remaining,
                },
            )
        return left_rooms

    # ------------------------------------------------------------------
    # Local WebRTC Mesh Signaling Room Management
    # ------------------------------------------------------------------

    async def join_webrtc_room(
        self,
        *,
        room_name: str,
        conn: CommsConnection,
        is_moderator: bool,
        can_publish: bool,
        can_screen_share: bool,
    ) -> list[dict[str, Any]]:
        peer = WebRTCPeerState(
            identity=conn.user_id,
            name=conn.user_name,
            role=conn.user_role,
            is_moderator=is_moderator,
            can_publish=can_publish,
            can_screen_share=can_screen_share,
            mic_enabled=False,
            camera_enabled=False,
            screen_sharing=False,
            conn=conn,
        )
        async with self._lock:
            peers = self._webrtc_peers.setdefault(room_name, {})
            existing_list = [
                p.to_public_dict()
                for uid, p in peers.items()
                if uid != conn.user_id
            ]
            peers[conn.user_id] = peer
            self._call_members.setdefault(room_name, set()).add(conn.user_id)
            other_conns = [p.conn for uid, p in peers.items() if uid != conn.user_id]

        await self._send_many(
            other_conns,
            {
                "type": "RTC_PEER_JOINED",
                "room_name": room_name,
                "peer": peer.to_public_dict(),
            },
        )
        return existing_list

    async def leave_webrtc_room(self, *, room_name: str, identity: str) -> None:
        async with self._lock:
            peers = self._webrtc_peers.get(room_name)
            if peers is not None:
                peers.pop(identity, None)
                if not peers:
                    self._webrtc_peers.pop(room_name, None)
            members = self._call_members.get(room_name)
            if members is not None:
                members.discard(identity)
                if not members:
                    self._call_members.pop(room_name, None)
            remaining_conns = [p.conn for p in (self._webrtc_peers.get(room_name) or {}).values()]

        await self._send_many(
            remaining_conns,
            {
                "type": "RTC_PEER_LEFT",
                "room_name": room_name,
                "identity": identity,
            },
        )

    async def list_webrtc_peers(self, room_name: str) -> list[dict[str, Any]]:
        async with self._lock:
            peers = self._webrtc_peers.get(room_name, {})
            return [p.to_public_dict() for p in peers.values()]

    async def update_webrtc_peer_media(
        self,
        *,
        room_name: str,
        identity: str,
        mic_enabled: bool,
        camera_enabled: bool,
        screen_sharing: bool,
    ) -> None:
        async with self._lock:
            peers = self._webrtc_peers.get(room_name)
            if not peers or identity not in peers:
                return
            peer = peers[identity]
            peer.mic_enabled = mic_enabled and peer.can_publish
            peer.camera_enabled = camera_enabled and peer.can_publish
            peer.screen_sharing = screen_sharing and peer.can_screen_share
            payload = peer.to_public_dict()
            conns = [p.conn for uid, p in peers.items() if uid != identity]

        await self._send_many(
            conns,
            {
                "type": "RTC_PEER_MEDIA_STATE",
                "room_name": room_name,
                "peer": payload,
            },
        )

    async def update_webrtc_peer_permissions(
        self,
        *,
        room_name: str,
        identity: str,
        can_publish: bool,
        can_screen_share: bool,
    ) -> None:
        async with self._lock:
            peers = self._webrtc_peers.get(room_name)
            if not peers or identity not in peers:
                return
            peer = peers[identity]
            peer.can_publish = can_publish
            peer.can_screen_share = can_screen_share
            if not can_publish:
                peer.mic_enabled = False
                peer.camera_enabled = False
                peer.screen_sharing = False
            payload = peer.to_public_dict()
            conns = [p.conn for p in peers.values()]

        await self._send_many(
            conns,
            {
                "type": "RTC_PEER_MEDIA_STATE",
                "room_name": room_name,
                "peer": payload,
            },
        )

    async def send_to_webrtc_peer(
        self,
        *,
        room_name: str,
        target_identity: str,
        message: dict[str, Any],
    ) -> bool:
        async with self._lock:
            peers = self._webrtc_peers.get(room_name)
            peer = peers.get(target_identity) if peers else None
            target_conn = peer.conn if peer else None
        if target_conn is None:
            return False
        await self._send_many([target_conn], message)
        return True

    async def broadcast_webrtc_room(
        self,
        *,
        room_name: str,
        message: dict[str, Any],
        exclude_identities: set[str] | None = None,
    ) -> int:
        excluded = exclude_identities or set()
        async with self._lock:
            peers = self._webrtc_peers.get(room_name, {})
            conns = [p.conn for uid, p in peers.items() if uid not in excluded]
        await self._send_many(conns, message)
        return len(conns)

    # ------------------------------------------------------------------
    # Raise Hands & Room Presence
    # ------------------------------------------------------------------

    async def set_hand_raised(
        self,
        *,
        room_name: str,
        user_id: str,
        user_name: str,
        user_role: str,
        raised: bool,
    ) -> list[dict[str, Any]]:
        async with self._lock:
            hands = self._raised_hands.setdefault(room_name, {})
            if raised:
                if user_id not in hands:
                    hands[user_id] = RaisedHandState(
                        user_id=user_id,
                        user_name=user_name,
                        user_role=user_role,
                        raised_at=datetime.now(UTC),
                    )
            else:
                hands.pop(user_id, None)
                if not hands:
                    self._raised_hands.pop(room_name, None)
            ordered = sorted(
                self._raised_hands.get(room_name, {}).values(),
                key=lambda h: h.raised_at,
            )
            return [
                {
                    "user_id": h.user_id,
                    "user_name": h.user_name,
                    "user_role": h.user_role,
                    "raised_at": h.raised_at.isoformat(),
                }
                for h in ordered
            ]

    async def get_raised_hands(self, room_name: str) -> list[dict[str, Any]]:
        async with self._lock:
            ordered = sorted(
                self._raised_hands.get(room_name, {}).values(),
                key=lambda h: h.raised_at,
            )
            return [
                {
                    "user_id": h.user_id,
                    "user_name": h.user_name,
                    "user_role": h.user_role,
                    "raised_at": h.raised_at.isoformat(),
                }
                for h in ordered
            ]

    async def mark_call_member(self, room_name: str, user_id: str, *, joined: bool) -> int:
        async with self._lock:
            members = self._call_members.setdefault(room_name, set())
            if joined:
                members.add(user_id)
            else:
                members.discard(user_id)
                if not members:
                    self._call_members.pop(room_name, None)
            return len(self._call_members.get(room_name, set()))

    async def clear_room(self, room_name: str) -> None:
        async with self._lock:
            self._call_members.pop(room_name, None)
            self._raised_hands.pop(room_name, None)
            self._webrtc_peers.pop(room_name, None)

    async def call_participant_count(self, room_name: str) -> int:
        async with self._lock:
            return len(self._call_members.get(room_name, set()))

    async def _send_many(
        self,
        conns: list[CommsConnection],
        message: dict[str, Any],
    ) -> None:
        if not conns:
            return
        payload = json.dumps(message, default=str)
        dead: list[CommsConnection] = []
        for conn in conns:
            try:
                await conn.websocket.send_text(payload)
            except Exception:
                dead.append(conn)
        if dead:
            async with self._lock:
                for conn in dead:
                    bucket = self._by_team.get(conn.team_id)
                    if bucket is not None:
                        bucket.discard(conn)

    async def broadcast_team(self, team_id: str, message: dict[str, Any]) -> None:
        async with self._lock:
            conns = list(self._by_team.get(team_id, set()))
        await self._send_many(conns, message)

    async def broadcast_company(self, company_id: str, message: dict[str, Any]) -> None:
        async with self._lock:
            conns = [
                conn
                for bucket in self._by_team.values()
                for conn in bucket
                if conn.company_id == company_id
            ]
        await self._send_many(conns, message)

    async def broadcast_all(self, message: dict[str, Any]) -> None:
        async with self._lock:
            conns = [conn for bucket in self._by_team.values() for conn in bucket]
        await self._send_many(conns, message)


comms_hub = CommsHub()

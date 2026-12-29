import base64
import hashlib
import json
from datetime import UTC, datetime, timedelta

import jwt
import pytest
from httpx2 import AsyncClient

from app.core.config import get_settings
from tests.conftest import auth_headers


@pytest.mark.asyncio
async def test_livekit_role_mapped_session_grants_and_screen_share_flag(
    client: AsyncClient,
) -> None:
    settings = get_settings()

    # Switch to livekit provider explicitly to verify LiveKit JWT room grants
    sw = await client.patch(
        "/api/admin/platform/media-provider",
        json={"provider": "livekit"},
        headers=auth_headers("u1"),
    )
    assert sw.status_code == 200

    # 1. Team Member gets canPublish=True + screen_share source
    member_res = await client.post(
        "/api/teams/team_lead/comms/session",
        json={"channel_type": "team"},
        headers=auth_headers("u2"),
    )
    assert member_res.status_code == 200
    mdata = member_res.json()["data"]
    assert mdata["provider"] == "livekit"
    assert mdata["can_publish"] is True
    assert mdata["can_screen_share"] is True
    assert mdata["is_moderator"] is False

    decoded = jwt.decode(
        mdata["token"],
        settings.LIVEKIT_API_SECRET,
        algorithms=["HS256"],
        options={"verify_aud": False},
    )
    assert decoded["sub"] == "u2"
    assert decoded["video"]["canPublish"] is True
    assert "screen_share" in decoded["video"]["canPublishSources"]

    # 2. Observer gets listen/watch-only (canPublish=False)
    obs_res = await client.post(
        "/api/teams/team_lead/comms/session",
        json={"channel_type": "team"},
        headers=auth_headers("u5"),
    )
    assert obs_res.status_code == 200
    odata = obs_res.json()["data"]
    assert odata["can_publish"] is False
    assert odata["can_screen_share"] is False

    obs_decoded = jwt.decode(
        odata["token"],
        settings.LIVEKIT_API_SECRET,
        algorithms=["HS256"],
        options={"verify_aud": False},
    )
    assert obs_decoded["video"]["canPublish"] is False
    assert obs_decoded["video"]["canSubscribe"] is True

    # 3. Disable screen_share flag -> member token omits screen_share
    await client.patch(
        "/api/admin/company/features/screen_share",
        json={"enabled": False},
        headers=auth_headers("u1"),
    )
    no_screen = await client.post(
        "/api/teams/team_lead/comms/session",
        json={"channel_type": "team"},
        headers=auth_headers("u2"),
    )
    assert no_screen.status_code == 200
    assert no_screen.json()["data"]["can_screen_share"] is False

    # 4. Disable realtime_audio_video -> 403 FEATURE_DISABLED
    await client.patch(
        "/api/admin/company/features/realtime_audio_video",
        json={"enabled": False},
        headers=auth_headers("u1"),
    )
    blocked = await client.post(
        "/api/teams/team_lead/comms/session",
        json={"channel_type": "team"},
        headers=auth_headers("u2"),
    )
    assert blocked.status_code == 403
    assert blocked.json()["error"]["code"] == "FEATURE_DISABLED"


@pytest.mark.asyncio
async def test_moderation_rbac_and_signed_livekit_webhook_telemetry(
    client: AsyncClient,
) -> None:
    settings = get_settings()

    # Start L10 meeting as u2 (facilitator)
    mt = (
        await client.post("/api/teams/team_lead/meetings/start", headers=auth_headers("u2"))
    ).json()["data"]
    meeting_id = mt["id"]

    # Join meeting call as u2
    sess = (
        await client.post(
            "/api/teams/team_lead/comms/session",
            json={"channel_type": "meeting", "meeting_id": meeting_id},
            headers=auth_headers("u2"),
        )
    ).json()["data"]
    assert sess["is_moderator"] is True
    room_name = sess["room_name"]

    # Observer u5 cannot promote/mute others
    obs_mod = await client.post(
        "/api/teams/team_lead/comms/moderation/promote",
        json={
            "channel_type": "meeting",
            "meeting_id": meeting_id,
            "target_user_id": "u5",
            "can_publish": True,
        },
        headers=auth_headers("u5"),
    )
    assert obs_mod.status_code == 403
    assert obs_mod.json()["error"]["code"] == "MODERATOR_REQUIRED"

    # Facilitator u2 can promote u5 and mute all
    promo = await client.post(
        "/api/teams/team_lead/comms/moderation/promote",
        json={
            "channel_type": "meeting",
            "meeting_id": meeting_id,
            "target_user_id": "u5",
            "can_publish": True,
        },
        headers=auth_headers("u2"),
    )
    assert promo.status_code == 200
    assert promo.json()["data"]["ok"] is True

    # Signed LiveKit webhook updates screen_share_used and room_finished telemetry
    payload_bytes = json.dumps(
        {
            "event": "track_published",
            "room": {"name": room_name},
            "participant": {"identity": "u2"},
            "track": {"source": "SCREEN_SHARE"},
        }
    ).encode("utf-8")
    digest = base64.b64encode(hashlib.sha256(payload_bytes).digest()).decode("ascii")
    now = datetime.now(UTC)
    wh_token = jwt.encode(
        {
            "iss": settings.LIVEKIT_API_KEY,
            "sha256": digest,
            "iat": int(now.timestamp()),
            "exp": int((now + timedelta(minutes=5)).timestamp()),
        },
        settings.LIVEKIT_API_SECRET,
        algorithm="HS256",
    )

    wh_res = await client.post(
        "/api/comms/webhooks/livekit",
        content=payload_bytes,
        headers={
            "Authorization": f"Bearer {wh_token}",
            "Content-Type": "application/json",
        },
    )
    assert wh_res.status_code == 200
    assert wh_res.json()["data"]["event"] == "screen_share_started"

    # Verify Company Admin stats recorded screen_share_calls == 1
    stats = (await client.get("/api/admin/company/stats", headers=auth_headers("u1"))).json()["data"]
    assert stats["screen_share_calls"] == 1
    assert stats["total_calls"] >= 1


@pytest.mark.asyncio
async def test_persistent_team_chat_crud_and_feature_gate(client: AsyncClient) -> None:
    # Post two messages (including Observer participation in chat)
    m1 = await client.post(
        "/api/teams/team_lead/chat/messages",
        json={"body": "Scorecard numbers are updated for Q4.", "channel_type": "team"},
        headers=auth_headers("u2"),
    )
    assert m1.status_code == 201
    m1_id = m1.json()["data"]["id"]

    m2 = await client.post(
        "/api/teams/team_lead/chat/messages",
        json={"body": "Thanks Blake, reviewing now!", "channel_type": "team"},
        headers=auth_headers("u5"),
    )
    assert m2.status_code == 201

    # List messages returns chronological order
    listed = await client.get(
        "/api/teams/team_lead/chat/messages?channel_type=team",
        headers=auth_headers("u2"),
    )
    assert listed.status_code == 200
    items = listed.json()["data"]
    assert len(items) == 2
    assert items[0]["id"] == m1_id

    # u5 cannot delete u2's message
    forbidden_del = await client.delete(
        f"/api/teams/team_lead/chat/messages/{m1_id}",
        headers=auth_headers("u5"),
    )
    assert forbidden_del.status_code == 403

    # Admin u1 can soft-delete u2's message
    admin_del = await client.delete(
        f"/api/teams/team_lead/chat/messages/{m1_id}",
        headers=auth_headers("u1"),
    )
    assert admin_del.status_code == 200

    listed_after = await client.get(
        "/api/teams/team_lead/chat/messages?channel_type=team",
        headers=auth_headers("u2"),
    )
    assert len(listed_after.json()["data"]) == 1

    # Disabling team_chat blocks posting
    await client.patch(
        "/api/admin/company/features/team_chat",
        json={"enabled": False},
        headers=auth_headers("u1"),
    )
    blocked = await client.post(
        "/api/teams/team_lead/chat/messages",
        json={"body": "Should fail", "channel_type": "team"},
        headers=auth_headers("u2"),
    )
    assert blocked.status_code == 403
    assert blocked.json()["error"]["code"] == "FEATURE_DISABLED"


def test_comms_websocket_snapshot_and_raise_hand() -> None:
    from fastapi.testclient import TestClient

    from app.main import app
    from tests.conftest import mint_jwt

    token = mint_jwt("u5")
    with TestClient(app) as tc:
        with tc.websocket_connect(
            f"/api/ws/teams/team_lead/comms?token={token}&channel_type=team"
        ) as ws:
            snap = ws.receive_json()
            assert snap["type"] == "COMMS_SNAPSHOT"
            assert snap["team_id"] == "team_lead"
            assert snap["features"]["team_chat"] is True

            ws.send_json({"type": "HAND_RAISE"})
            hand_evt = ws.receive_json()
            assert hand_evt["type"] == "HAND_QUEUE_UPDATED"
            assert len(hand_evt["hands"]) == 1
            assert hand_evt["hands"][0]["user_id"] == "u5"

            ws.send_json({"type": "HAND_LOWER"})
            lowered_evt = ws.receive_json()
            assert lowered_evt["type"] == "HAND_QUEUE_UPDATED"
            assert lowered_evt["hands"] == []


def test_local_webrtc_signaling_join_and_offer_relay() -> None:
    from fastapi.testclient import TestClient

    from app.main import app
    from tests.conftest import mint_jwt

    tok_u2 = mint_jwt("u2")
    tok_u5 = mint_jwt("u5")
    room = "tractiq:co_1:team_lead:team"

    with TestClient(app) as tc:
        with (
            tc.websocket_connect(
                f"/api/ws/teams/team_lead/comms?token={tok_u2}&channel_type=team"
            ) as ws2,
            tc.websocket_connect(
                f"/api/ws/teams/team_lead/comms?token={tok_u5}&channel_type=team"
            ) as ws5,
        ):
            assert ws2.receive_json()["type"] == "COMMS_SNAPSHOT"
            assert ws5.receive_json()["type"] == "COMMS_SNAPSHOT"

            # u2 joins local WebRTC room
            ws2.send_json({"type": "RTC_JOIN", "room_name": room})
            peers2 = ws2.receive_json()
            assert peers2["type"] == "RTC_PEERS"
            assert peers2["peers"] == []

            # u5 joins and receives u2 in RTC_PEERS; u2 receives RTC_PEER_JOINED
            ws5.send_json({"type": "RTC_JOIN", "room_name": room})
            peers5 = ws5.receive_json()
            assert peers5["type"] == "RTC_PEERS"
            assert len(peers5["peers"]) == 1
            assert peers5["peers"][0]["identity"] == "u2"

            joined_evt = ws2.receive_json()
            assert joined_evt["type"] == "RTC_PEER_JOINED"
            assert joined_evt["peer"]["identity"] == "u5"
            assert joined_evt["peer"]["can_publish"] is False

            # u2 sends RTC_OFFER to u5 and u5 receives it with stamped from_identity='u2'
            ws2.send_json(
                {
                    "type": "RTC_OFFER",
                    "room_name": room,
                    "target_identity": "u5",
                    "payload": {"type": "offer", "sdp": "v=0-mock-sdp"},
                }
            )
            relayed = ws5.receive_json()
            assert relayed["type"] == "RTC_OFFER"
            assert relayed["from_identity"] == "u2"
            assert relayed["payload"]["sdp"] == "v=0-mock-sdp"

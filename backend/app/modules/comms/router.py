import json
from typing import Annotated

from fastapi import (
    APIRouter,
    Depends,
    Query,
    Request,
    WebSocket,
    WebSocketDisconnect,
)
from sqlalchemy import select

from app.core.config import get_settings
from app.core.database import get_async_session_factory
from app.core.deps import AuthorizedTeamDep, DBDep, require_feature
from app.core.pagination import CursorPaginationQuery
from app.core.responses import ApiResponse, make_response
from app.core.security import decode_token
from app.modules.admin.flags import get_effective_feature_flags, is_feature_enabled
from app.modules.auth.models import User
from app.modules.comms.hub import CommsConnection, comms_hub
from app.modules.comms.models import CallSession
from app.modules.comms.schemas import (
    ActiveCommsStatusRead,
    ChannelType,
    ChatMessageCreateRequest,
    ChatMessageRead,
    MediaSessionRead,
    MediaSessionRequest,
    ModerationActionResult,
    ModerationMuteRequest,
    ModerationPromoteRequest,
)
from app.modules.comms.service import (
    build_room_name,
    create_chat_message,
    delete_chat_message,
    get_active_comms_status,
    issue_media_session,
    leave_media_session,
    list_chat_messages,
    moderate_mute_participants,
    moderate_promote_participant,
    process_media_webhook,
)
from app.modules.teams.models import Membership, Team

router = APIRouter(tags=["comms"])


# ---------------------------------------------------------------------------
# Persistent Team & Meeting Chat REST API
# ---------------------------------------------------------------------------


@router.get(
    "/api/teams/{team_id}/chat/messages",
    dependencies=[Depends(require_feature("team_chat"))],
)
async def get_chat_messages(
    request: Request,
    page: CursorPaginationQuery,
    ctx: AuthorizedTeamDep,
    db: DBDep,
    channel_type: Annotated[ChannelType, Query()] = "team",
    meeting_id: Annotated[str | None, Query()] = None,
) -> ApiResponse[list[ChatMessageRead]]:
    """Fetch cursor-paginated chat messages for a team workspace or L10 meeting."""
    items, next_cursor, has_more = await list_chat_messages(
        db,
        company_id=ctx.company.id,
        team_id=ctx.team.id,
        channel_type=channel_type,
        meeting_id=meeting_id,
        cursor=page.cursor,
        limit=page.limit,
    )
    return make_response(items, request, next_cursor=next_cursor, has_more=has_more)


@router.post(
    "/api/teams/{team_id}/chat/messages",
    status_code=201,
    dependencies=[Depends(require_feature("team_chat"))],
)
async def post_chat_message(
    body: ChatMessageCreateRequest,
    request: Request,
    ctx: AuthorizedTeamDep,
    db: DBDep,
) -> ApiResponse[ChatMessageRead]:
    """Send a persistent message to a Team Workspace or Level 10 Meeting chat."""
    msg = await create_chat_message(
        db,
        company_id=ctx.company.id,
        team_id=ctx.team.id,
        user=ctx.user,
        body=body,
    )
    return make_response(msg, request)


@router.delete(
    "/api/teams/{team_id}/chat/messages/{message_id}",
    dependencies=[Depends(require_feature("team_chat"))],
)
async def remove_chat_message(
    message_id: str,
    request: Request,
    ctx: AuthorizedTeamDep,
    db: DBDep,
) -> ApiResponse[dict[str, bool]]:
    """Soft-delete a chat message (sender or company admin only)."""
    await delete_chat_message(
        db,
        company_id=ctx.company.id,
        team_id=ctx.team.id,
        message_id=message_id,
        user=ctx.user,
    )
    return make_response({"deleted": True}, request)


# ---------------------------------------------------------------------------
# Provider-Agnostic SFU Session Minting, Moderation & Webhooks
# ---------------------------------------------------------------------------


@router.post(
    "/api/teams/{team_id}/comms/session",
    dependencies=[Depends(require_feature("realtime_audio_video"))],
)
async def post_comms_session(
    body: MediaSessionRequest,
    request: Request,
    ctx: AuthorizedTeamDep,
    db: DBDep,
) -> ApiResponse[MediaSessionRead]:
    """Mint provider-agnostic SFU media credentials with role-mapped permissions."""
    session = await issue_media_session(
        db,
        company_id=ctx.company.id,
        team_id=ctx.team.id,
        user=ctx.user,
        body=body,
    )
    return make_response(session, request)


@router.post(
    "/api/teams/{team_id}/comms/token",
    dependencies=[Depends(require_feature("realtime_audio_video"))],
)
async def post_comms_token_alias(
    body: MediaSessionRequest,
    request: Request,
    ctx: AuthorizedTeamDep,
    db: DBDep,
) -> ApiResponse[MediaSessionRead]:
    """Alias for /api/teams/{team_id}/comms/session."""
    session = await issue_media_session(
        db,
        company_id=ctx.company.id,
        team_id=ctx.team.id,
        user=ctx.user,
        body=body,
    )
    return make_response(session, request)


@router.post("/api/teams/{team_id}/comms/leave")
async def post_comms_leave(
    body: MediaSessionRequest,
    request: Request,
    ctx: AuthorizedTeamDep,
    db: DBDep,
) -> ApiResponse[dict[str, int]]:
    """Notify backend when cleanly leaving a live huddle or meeting call."""
    res = await leave_media_session(
        db,
        company_id=ctx.company.id,
        team_id=ctx.team.id,
        user=ctx.user,
        body=body,
    )
    return make_response(res, request)


@router.get("/api/teams/{team_id}/comms/active")
async def get_comms_active(
    request: Request,
    ctx: AuthorizedTeamDep,
    db: DBDep,
) -> ApiResponse[ActiveCommsStatusRead]:
    """Return active call counts, raised hands queue, and effective comms flags."""
    status = await get_active_comms_status(
        db, company_id=ctx.company.id, team_id=ctx.team.id
    )
    return make_response(status, request)


@router.post(
    "/api/teams/{team_id}/comms/moderation/promote",
    dependencies=[Depends(require_feature("realtime_audio_video"))],
)
async def post_promote_participant(
    body: ModerationPromoteRequest,
    request: Request,
    ctx: AuthorizedTeamDep,
    db: DBDep,
) -> ApiResponse[ModerationActionResult]:
    """Promote an Observer to Speaker or return them to listen-only (Admin/Facilitator)."""
    result = await moderate_promote_participant(
        db,
        company_id=ctx.company.id,
        team_id=ctx.team.id,
        actor=ctx.user,
        body=body,
    )
    return make_response(result, request)


@router.post(
    "/api/teams/{team_id}/comms/moderation/mute",
    dependencies=[Depends(require_feature("realtime_audio_video"))],
)
async def post_mute_participants(
    body: ModerationMuteRequest,
    request: Request,
    ctx: AuthorizedTeamDep,
    db: DBDep,
) -> ApiResponse[ModerationActionResult]:
    """Mute a specific speaker or Mute All non-moderator participants (Admin/Facilitator)."""
    result = await moderate_mute_participants(
        db,
        company_id=ctx.company.id,
        team_id=ctx.team.id,
        actor=ctx.user,
        body=body,
    )
    return make_response(result, request)


@router.post("/api/comms/webhooks/{provider}")
async def post_media_webhook(
    provider: str,
    request: Request,
    db: DBDep,
) -> ApiResponse[dict[str, str | bool]]:
    """Receive signed SFU lifecycle webhooks (LiveKit, future Cloudflare Realtime)."""
    raw_body = await request.body()
    headers = {k.lower(): v for k, v in request.headers.items()}
    result = await process_media_webhook(
        db,
        provider_name=provider,
        raw_body=raw_body,
        headers=headers,
    )
    return make_response(result, request)


# ---------------------------------------------------------------------------
# Chat & Control Plane WebSocket (/api/ws/teams/{team_id}/comms)
# ---------------------------------------------------------------------------


@router.websocket("/api/ws/teams/{team_id}/comms")
async def team_comms_ws(
    websocket: WebSocket,
    team_id: str,
    token: Annotated[str | None, Query()] = None,
    channel_type: Annotated[ChannelType, Query()] = "team",
    meeting_id: Annotated[str | None, Query()] = None,
) -> None:
    """Real-time Chat, Typing, Raise-Hand Queue, Presence & Live Feature-Flag WebSocket."""
    settings = get_settings()
    resolved_user_id: str | None = None

    if token:
        try:
            payload = decode_token(token, expected_type="access")
            resolved_user_id = str(payload["sub"])
        except Exception:
            await websocket.close(code=4401)
            return
    elif websocket.cookies.get("tractiq_access_token"):
        try:
            payload = decode_token(
                websocket.cookies["tractiq_access_token"], expected_type="access"
            )
            resolved_user_id = str(payload["sub"])
        except Exception:
            await websocket.close(code=4401)
            return
    elif settings.AUTH_DEV_BYPASS and websocket.query_params.get("user_id"):
        resolved_user_id = websocket.query_params.get("user_id")

    if not resolved_user_id:
        await websocket.close(code=4401)
        return

    session_factory = get_async_session_factory()
    async with session_factory() as db:
        user = (
            await db.execute(select(User).where(User.id == resolved_user_id))
        ).scalar_one_or_none()
        if user is None or not user.is_active:
            await websocket.close(code=4401)
            return

        team = (
            await db.execute(
                select(Team).where(Team.id == team_id, Team.company_id == user.company_id)
            )
        ).scalar_one_or_none()
        if team is None:
            await websocket.close(code=4404)
            return

        if user.role != "admin":
            mem = (
                await db.execute(
                    select(Membership).where(
                        Membership.user_id == user.id,
                        Membership.team_id == team.id,
                        Membership.company_id == user.company_id,
                    )
                )
            ).scalar_one_or_none()
            if mem is None:
                await websocket.close(code=4404)
                return

        features = await get_effective_feature_flags(db, user.company_id)
        room_name = build_room_name(
            company_id=user.company_id,
            team_id=team.id,
            channel_type=channel_type,
            meeting_id=meeting_id,
        )

    await websocket.accept()
    conn = CommsConnection(
        websocket=websocket,
        company_id=user.company_id,
        team_id=team_id,
        user_id=user.id,
        user_name=user.name,
        user_role=user.role,
        room_name=room_name,
    )
    await comms_hub.connect(conn)

    try:
        hands = await comms_hub.get_raised_hands(room_name)
        count = await comms_hub.call_participant_count(room_name)
        await websocket.send_json(
            {
                "type": "COMMS_SNAPSHOT",
                "team_id": team_id,
                "room_name": room_name,
                "participant_count": count,
                "hands": hands,
                "features": features,
            }
        )

        while True:
            raw = await websocket.receive_text()
            if raw == "ping":
                await websocket.send_json({"type": "pong"})
                continue
            try:
                frame = json.loads(raw)
            except json.JSONDecodeError:
                continue

            frame_type = frame.get("type")
            if frame_type == "PING":
                await websocket.send_json({"type": "PONG"})
            elif frame_type == "CHAT_TYPING":
                await comms_hub.broadcast_team(
                    team_id,
                    {
                        "type": "CHAT_TYPING",
                        "team_id": team_id,
                        "channel_type": frame.get("channel_type", channel_type),
                        "meeting_id": frame.get("meeting_id", meeting_id),
                        "user_id": user.id,
                        "user_name": user.name,
                        "is_typing": bool(frame.get("is_typing", True)),
                    },
                )
            elif frame_type in ("HAND_RAISE", "HAND_LOWER"):
                target_room = str(frame.get("room_name") or room_name)
                updated_hands = await comms_hub.set_hand_raised(
                    room_name=target_room,
                    user_id=user.id,
                    user_name=user.name,
                    user_role=user.role,
                    raised=(frame_type == "HAND_RAISE"),
                )
                await comms_hub.broadcast_team(
                    team_id,
                    {
                        "type": "HAND_QUEUE_UPDATED",
                        "room_name": target_room,
                        "hands": updated_hands,
                    },
                )
            elif frame_type == "RTC_JOIN":
                target_room = str(frame.get("room_name") or room_name)
                async with session_factory() as check_db:
                    av_on = await is_feature_enabled(
                        check_db,
                        feature_key="realtime_audio_video",
                        company_id=user.company_id,
                    )
                    screen_on = await is_feature_enabled(
                        check_db,
                        feature_key="screen_share",
                        company_id=user.company_id,
                    )
                if not av_on:
                    await websocket.send_json(
                        {
                            "type": "RTC_ERROR",
                            "code": "FEATURE_DISABLED",
                            "message": "Realtime Audio & Video is disabled by your administrator.",
                        }
                    )
                    continue
                can_pub = user.role != "observer"
                is_mod = bool(frame.get("is_moderator")) and (
                    user.role == "admin" or user.is_super_admin or user.role == "team_member"
                )
                existing_peers = await comms_hub.join_webrtc_room(
                    room_name=target_room,
                    conn=conn,
                    is_moderator=is_mod,
                    can_publish=can_pub,
                    can_screen_share=can_pub and screen_on,
                )
                await websocket.send_json(
                    {
                        "type": "RTC_PEERS",
                        "room_name": target_room,
                        "peers": existing_peers,
                    }
                )
            elif frame_type == "RTC_LEAVE":
                target_room = str(frame.get("room_name") or room_name)
                await comms_hub.leave_webrtc_room(
                    room_name=target_room,
                    identity=user.id,
                )
            elif frame_type in ("RTC_OFFER", "RTC_ANSWER", "RTC_ICE_CANDIDATE"):
                target_room = str(frame.get("room_name") or room_name)
                target_id = str(frame.get("target_identity") or "")
                if target_id:
                    await comms_hub.send_to_webrtc_peer(
                        room_name=target_room,
                        target_identity=target_id,
                        message={
                            "type": frame_type,
                            "room_name": target_room,
                            "from_identity": user.id,
                            "from_name": user.name,
                            "payload": frame.get("payload"),
                        },
                    )
            elif frame_type == "RTC_MEDIA_STATE":
                target_room = str(frame.get("room_name") or room_name)
                screen_sharing = bool(frame.get("screen_sharing", False))
                await comms_hub.update_webrtc_peer_media(
                    room_name=target_room,
                    identity=user.id,
                    mic_enabled=bool(frame.get("mic_enabled", False)),
                    camera_enabled=bool(frame.get("camera_enabled", False)),
                    screen_sharing=screen_sharing,
                )
                if screen_sharing:
                    async with session_factory() as sdb:
                        cs = (
                            await sdb.execute(
                                select(CallSession)
                                .where(
                                    CallSession.room_name == target_room,
                                    CallSession.ended_at.is_(None),
                                )
                                .order_by(CallSession.started_at.desc())
                                .limit(1)
                            )
                        ).scalar_one_or_none()
                        if cs is not None and not cs.screen_share_used:
                            cs.screen_share_used = True
                            await sdb.commit()
    except WebSocketDisconnect:
        await comms_hub.disconnect(conn)
    except Exception:
        await comms_hub.disconnect(conn)

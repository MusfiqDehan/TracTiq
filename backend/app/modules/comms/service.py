import uuid
from datetime import UTC, datetime

from sqlalchemy import and_, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import AppError
from app.core.pagination import decode_cursor, encode_cursor
from app.modules.admin.flags import get_effective_feature_flags, is_feature_enabled
from app.modules.auth.models import User
from app.modules.comms.hub import comms_hub
from app.modules.comms.models import CallParticipant, CallSession, ChatMessage
from app.modules.comms.providers.base import (
    NormalizedMediaEvent,
    ParticipantPermissions,
    PublishSource,
)
from app.modules.comms.providers.registry import get_media_provider, get_media_provider_by_name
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
    RaisedHandRead,
)
from app.modules.meetings.models import Meeting


def build_room_name(
    *,
    company_id: str,
    team_id: str,
    channel_type: ChannelType,
    meeting_id: str | None = None,
) -> str:
    if channel_type == "meeting" and meeting_id:
        return f"tractiq:{company_id}:{team_id}:meeting:{meeting_id}"
    return f"tractiq:{company_id}:{team_id}:team"


async def _is_room_moderator(
    db: AsyncSession,
    *,
    user: User,
    company_id: str,
    team_id: str,
    meeting_id: str | None,
) -> bool:
    if user.role == "admin" or user.is_super_admin:
        return True
    if meeting_id:
        meeting = (
            await db.execute(
                select(Meeting).where(
                    Meeting.id == meeting_id,
                    Meeting.company_id == company_id,
                    Meeting.team_id == team_id,
                )
            )
        ).scalar_one_or_none()
        if meeting is not None and meeting.facilitator_id == user.id:
            return True
    return False


async def _validate_meeting_scope(
    db: AsyncSession,
    *,
    company_id: str,
    team_id: str,
    channel_type: ChannelType,
    meeting_id: str | None,
) -> str | None:
    if channel_type == "team":
        return None
    if not meeting_id:
        active = (
            await db.execute(
                select(Meeting).where(
                    Meeting.company_id == company_id,
                    Meeting.team_id == team_id,
                    Meeting.status == "active",
                )
            )
        ).scalar_one_or_none()
        if active is not None:
            return active.id
        raise AppError(
            422,
            "VALIDATION_ERROR",
            "meeting_id is required when no active Level 10 Meeting exists.",
            [{"field": "meeting_id", "message": "Provide meeting_id or start an L10 Meeting"}],
        )
    meeting = (
        await db.execute(
            select(Meeting).where(
                Meeting.id == meeting_id,
                Meeting.company_id == company_id,
                Meeting.team_id == team_id,
            )
        )
    ).scalar_one_or_none()
    if meeting is None:
        raise AppError(404, "MEETING_NOT_FOUND", "Meeting not found in this team.")
    return meeting.id


# ---------------------------------------------------------------------------
# Persistent Team & Meeting Chat
# ---------------------------------------------------------------------------


async def list_chat_messages(
    db: AsyncSession,
    *,
    company_id: str,
    team_id: str,
    channel_type: ChannelType = "team",
    meeting_id: str | None = None,
    cursor: str | None = None,
    limit: int = 50,
) -> tuple[list[ChatMessageRead], str | None, bool]:
    stmt = select(ChatMessage).where(
        ChatMessage.company_id == company_id,
        ChatMessage.team_id == team_id,
        ChatMessage.channel_type == channel_type,
        ChatMessage.deleted_at.is_(None),
    )
    if channel_type == "meeting":
        if meeting_id:
            stmt = stmt.where(ChatMessage.meeting_id == meeting_id)
        else:
            stmt = stmt.where(ChatMessage.meeting_id.is_not(None))
    else:
        stmt = stmt.where(ChatMessage.meeting_id.is_(None))

    if cursor:
        c = decode_cursor(cursor)
        c_dt = datetime.fromisoformat(str(c["created_at"]))
        c_id = str(c["id"])
        stmt = stmt.where(
            or_(
                ChatMessage.created_at < c_dt,
                and_(ChatMessage.created_at == c_dt, ChatMessage.id < c_id),
            )
        )

    stmt = stmt.order_by(ChatMessage.created_at.desc(), ChatMessage.id.desc()).limit(limit + 1)
    rows = list((await db.execute(stmt)).scalars().all())
    has_more = len(rows) > limit
    page = rows[:limit]

    next_cursor: str | None = None
    if has_more and page:
        oldest = page[-1]
        next_cursor = encode_cursor(
            {"created_at": oldest.created_at.isoformat(), "id": oldest.id}
        )

    sender_ids = {r.sender_id for r in page}
    users_map: dict[str, tuple[str, str]] = {}
    if sender_ids:
        user_rows = (
            await db.execute(select(User).where(User.id.in_(sender_ids)))
        ).scalars().all()
        users_map = {u.id: (u.name, u.role) for u in user_rows}

    # Return chronological order (oldest -> newest) for chat rendering
    page.reverse()
    items: list[ChatMessageRead] = []
    for r in page:
        s_name, s_role = users_map.get(r.sender_id, (r.sender_id, "team_member"))
        typed_channel: ChannelType = "meeting" if r.channel_type == "meeting" else "team"
        items.append(
            ChatMessageRead(
                id=r.id,
                company_id=r.company_id,
                team_id=r.team_id,
                meeting_id=r.meeting_id,
                channel_type=typed_channel,
                sender_id=r.sender_id,
                sender_name=s_name,
                sender_role=s_role,
                body=r.body,
                deleted=False,
                created_at=r.created_at,
            )
        )
    return items, next_cursor, has_more


async def create_chat_message(
    db: AsyncSession,
    *,
    company_id: str,
    team_id: str,
    user: User,
    body: ChatMessageCreateRequest,
) -> ChatMessageRead:
    cleaned = body.body.strip()
    if not cleaned:
        raise AppError(
            422,
            "VALIDATION_ERROR",
            "Message body cannot be blank.",
            [{"field": "body", "message": "Message cannot be empty"}],
        )

    resolved_meeting_id = await _validate_meeting_scope(
        db,
        company_id=company_id,
        team_id=team_id,
        channel_type=body.channel_type,
        meeting_id=body.meeting_id,
    )

    now = datetime.now(UTC)
    row = ChatMessage(
        id=f"msg_{uuid.uuid4().hex[:12]}",
        company_id=company_id,
        team_id=team_id,
        meeting_id=resolved_meeting_id,
        channel_type=body.channel_type,
        sender_id=user.id,
        body=cleaned,
        deleted_at=None,
        created_at=now,
    )
    db.add(row)
    await db.commit()

    msg = ChatMessageRead(
        id=row.id,
        company_id=company_id,
        team_id=team_id,
        meeting_id=resolved_meeting_id,
        channel_type=body.channel_type,
        sender_id=user.id,
        sender_name=user.name,
        sender_role=user.role,
        body=row.body,
        deleted=False,
        created_at=row.created_at,
    )
    await comms_hub.broadcast_team(
        team_id,
        {
            "type": "CHAT_MESSAGE",
            "team_id": team_id,
            "message": msg.model_dump(mode="json"),
        },
    )
    return msg


async def delete_chat_message(
    db: AsyncSession,
    *,
    company_id: str,
    team_id: str,
    message_id: str,
    user: User,
) -> None:
    row = (
        await db.execute(
            select(ChatMessage).where(
                ChatMessage.id == message_id,
                ChatMessage.company_id == company_id,
                ChatMessage.team_id == team_id,
                ChatMessage.deleted_at.is_(None),
            )
        )
    ).scalar_one_or_none()
    if row is None:
        raise AppError(404, "MESSAGE_NOT_FOUND", "Chat message not found.")
    if row.sender_id != user.id and user.role != "admin" and not user.is_super_admin:
        raise AppError(403, "FORBIDDEN", "Only the sender or an admin can delete this message.")

    row.deleted_at = datetime.now(UTC)
    await db.commit()

    await comms_hub.broadcast_team(
        team_id,
        {
            "type": "CHAT_MESSAGE_DELETED",
            "team_id": team_id,
            "message_id": message_id,
            "channel_type": row.channel_type,
            "meeting_id": row.meeting_id,
        },
    )


# ---------------------------------------------------------------------------
# Pluggable SFU Session Minting, Moderation & Telemetry
# ---------------------------------------------------------------------------


async def issue_media_session(
    db: AsyncSession,
    *,
    company_id: str,
    team_id: str,
    user: User,
    body: MediaSessionRequest,
) -> MediaSessionRead:
    resolved_meeting_id = await _validate_meeting_scope(
        db,
        company_id=company_id,
        team_id=team_id,
        channel_type=body.channel_type,
        meeting_id=body.meeting_id,
    )
    room_name = build_room_name(
        company_id=company_id,
        team_id=team_id,
        channel_type=body.channel_type,
        meeting_id=resolved_meeting_id,
    )
    screen_share_on = await is_feature_enabled(
        db, feature_key="screen_share", company_id=company_id
    )
    is_mod = await _is_room_moderator(
        db,
        user=user,
        company_id=company_id,
        team_id=team_id,
        meeting_id=resolved_meeting_id,
    )

    can_publish = user.role != "observer"
    sources: list[PublishSource] = []
    if can_publish:
        sources = ["microphone", "camera"]
        if screen_share_on:
            sources.extend(["screen_share", "screen_share_audio"])

    provider = get_media_provider()
    creds = await provider.issue_session_credentials(
        room_name=room_name,
        participant_identity=user.id,
        participant_name=user.name,
        participant_metadata={
            "user_id": user.id,
            "role": user.role,
            "team_id": team_id,
            "is_moderator": is_mod,
        },
        permissions=ParticipantPermissions(
            can_publish=can_publish,
            can_subscribe=True,
            can_publish_data=True,
            can_publish_sources=sources,
            is_moderator=is_mod,
        ),
    )

    # Record/reuse active CallSession & CallParticipant telemetry
    now = datetime.now(UTC)
    session_row = (
        await db.execute(
            select(CallSession)
            .where(
                CallSession.company_id == company_id,
                CallSession.room_name == room_name,
                CallSession.ended_at.is_(None),
            )
            .order_by(CallSession.started_at.desc())
            .limit(1)
        )
    ).scalar_one_or_none()
    if session_row is None:
        session_row = CallSession(
            id=f"call_{uuid.uuid4().hex[:10]}",
            company_id=company_id,
            team_id=team_id,
            meeting_id=resolved_meeting_id,
            room_name=room_name,
            provider=provider.provider_name,
            call_type="meeting_call" if body.channel_type == "meeting" else "team_huddle",
            started_by=user.id,
            started_at=now,
            ended_at=None,
            peak_participants=1,
            screen_share_used=False,
        )
        db.add(session_row)
        await db.flush()

    existing_part = (
        await db.execute(
            select(CallParticipant).where(
                CallParticipant.call_session_id == session_row.id,
                CallParticipant.user_id == user.id,
                CallParticipant.left_at.is_(None),
            )
        )
    ).scalar_one_or_none()
    if existing_part is None:
        db.add(
            CallParticipant(
                id=f"cpart_{uuid.uuid4().hex[:10]}",
                call_session_id=session_row.id,
                company_id=company_id,
                user_id=user.id,
                role_at_join=user.role,
                promoted_to_speaker=False,
                joined_at=now,
                left_at=None,
            )
        )
        await db.flush()

    live_count = await comms_hub.mark_call_member(room_name, user.id, joined=True)
    if live_count > session_row.peak_participants:
        session_row.peak_participants = live_count
    await db.commit()

    await comms_hub.broadcast_team(
        team_id,
        {
            "type": "CALL_PRESENCE_UPDATED",
            "team_id": team_id,
            "room_name": room_name,
            "participant_count": live_count,
        },
    )

    return MediaSessionRead(
        provider=creds.provider,
        endpoint_url=creds.endpoint_url,
        token=creds.token,
        room_name=creds.room_name,
        call_session_id=session_row.id,
        participant_identity=creds.participant_identity,
        participant_name=creds.participant_name,
        can_publish=creds.can_publish,
        can_screen_share=creds.can_screen_share,
        is_moderator=creds.is_moderator,
        extra=creds.extra,
    )


async def leave_media_session(
    db: AsyncSession,
    *,
    company_id: str,
    team_id: str,
    user: User,
    body: MediaSessionRequest,
) -> dict[str, int]:
    resolved_meeting_id = (
        body.meeting_id if body.channel_type == "meeting" else None
    )
    room_name = build_room_name(
        company_id=company_id,
        team_id=team_id,
        channel_type=body.channel_type,
        meeting_id=resolved_meeting_id,
    )
    now = datetime.now(UTC)
    remaining = await comms_hub.mark_call_member(room_name, user.id, joined=False)
    await comms_hub.set_hand_raised(
        room_name=room_name,
        user_id=user.id,
        user_name=user.name,
        user_role=user.role,
        raised=False,
    )

    session_row = (
        await db.execute(
            select(CallSession)
            .where(
                CallSession.company_id == company_id,
                CallSession.room_name == room_name,
                CallSession.ended_at.is_(None),
            )
            .order_by(CallSession.started_at.desc())
            .limit(1)
        )
    ).scalar_one_or_none()
    if session_row is not None:
        parts = (
            await db.execute(
                select(CallParticipant).where(
                    CallParticipant.call_session_id == session_row.id,
                    CallParticipant.user_id == user.id,
                    CallParticipant.left_at.is_(None),
                )
            )
        ).scalars().all()
        for p in parts:
            p.left_at = now
        if remaining == 0:
            session_row.ended_at = now
        await db.commit()

    await comms_hub.broadcast_team(
        team_id,
        {
            "type": "CALL_PRESENCE_UPDATED",
            "team_id": team_id,
            "room_name": room_name,
            "participant_count": remaining,
        },
    )
    return {"participant_count": remaining}


async def moderate_promote_participant(
    db: AsyncSession,
    *,
    company_id: str,
    team_id: str,
    actor: User,
    body: ModerationPromoteRequest,
) -> ModerationActionResult:
    resolved_meeting_id = await _validate_meeting_scope(
        db,
        company_id=company_id,
        team_id=team_id,
        channel_type=body.channel_type,
        meeting_id=body.meeting_id,
    )
    is_mod = await _is_room_moderator(
        db,
        user=actor,
        company_id=company_id,
        team_id=team_id,
        meeting_id=resolved_meeting_id,
    )
    if not is_mod:
        raise AppError(
            403,
            "MODERATOR_REQUIRED",
            "Only a Company Admin or the active L10 Facilitator can promote or demote speakers.",
        )

    target_user = (
        await db.execute(
            select(User).where(User.id == body.target_user_id, User.company_id == company_id)
        )
    ).scalar_one_or_none()
    if target_user is None:
        raise AppError(404, "USER_NOT_FOUND", "Target participant not found in this company.")

    room_name = build_room_name(
        company_id=company_id,
        team_id=team_id,
        channel_type=body.channel_type,
        meeting_id=resolved_meeting_id,
    )
    screen_share_on = await is_feature_enabled(
        db, feature_key="screen_share", company_id=company_id
    )
    sources: list[PublishSource] = []
    if body.can_publish:
        sources = ["microphone", "camera"]
        if screen_share_on:
            sources.extend(["screen_share", "screen_share_audio"])

    provider = get_media_provider()
    await provider.update_participant_permissions(
        room_name=room_name,
        participant_identity=target_user.id,
        permissions=ParticipantPermissions(
            can_publish=body.can_publish,
            can_subscribe=True,
            can_publish_data=True,
            can_publish_sources=sources,
            is_moderator=False,
        ),
    )

    # Mark promotion telemetry & clear raised hand when promoted
    session_row = (
        await db.execute(
            select(CallSession)
            .where(
                CallSession.company_id == company_id,
                CallSession.room_name == room_name,
                CallSession.ended_at.is_(None),
            )
            .limit(1)
        )
    ).scalar_one_or_none()
    if session_row is not None and body.can_publish:
        part = (
            await db.execute(
                select(CallParticipant).where(
                    CallParticipant.call_session_id == session_row.id,
                    CallParticipant.user_id == target_user.id,
                    CallParticipant.left_at.is_(None),
                )
            )
        ).scalar_one_or_none()
        if part is not None:
            part.promoted_to_speaker = True
            await db.commit()

    if body.can_publish:
        hands = await comms_hub.set_hand_raised(
            room_name=room_name,
            user_id=target_user.id,
            user_name=target_user.name,
            user_role=target_user.role,
            raised=False,
        )
        await comms_hub.broadcast_team(
            team_id,
            {"type": "HAND_QUEUE_UPDATED", "room_name": room_name, "hands": hands},
        )

    await comms_hub.broadcast_team(
        team_id,
        {
            "type": "PARTICIPANT_PROMOTED",
            "room_name": room_name,
            "target_user_id": target_user.id,
            "target_user_name": target_user.name,
            "can_publish": body.can_publish,
            "can_screen_share": "screen_share" in sources,
            "actor_name": actor.name,
        },
    )
    return ModerationActionResult(ok=True, room_name=room_name, affected_count=1)


async def moderate_mute_participants(
    db: AsyncSession,
    *,
    company_id: str,
    team_id: str,
    actor: User,
    body: ModerationMuteRequest,
) -> ModerationActionResult:
    resolved_meeting_id = await _validate_meeting_scope(
        db,
        company_id=company_id,
        team_id=team_id,
        channel_type=body.channel_type,
        meeting_id=body.meeting_id,
    )
    is_mod = await _is_room_moderator(
        db,
        user=actor,
        company_id=company_id,
        team_id=team_id,
        meeting_id=resolved_meeting_id,
    )
    if not is_mod:
        raise AppError(
            403,
            "MODERATOR_REQUIRED",
            "Only a Company Admin or the active L10 Facilitator can mute participants.",
        )

    room_name = build_room_name(
        company_id=company_id,
        team_id=team_id,
        channel_type=body.channel_type,
        meeting_id=resolved_meeting_id,
    )
    provider = get_media_provider()
    sources: list[PublishSource] | None = list(body.sources) if body.sources else ["microphone"]

    if body.mute_all:
        count = await provider.mute_all_participants(
            room_name=room_name,
            exclude_identities={actor.id},
            sources=sources,
        )
        await comms_hub.broadcast_team(
            team_id,
            {
                "type": "MODERATION_MUTE_ALL",
                "room_name": room_name,
                "actor_name": actor.name,
            },
        )
        return ModerationActionResult(ok=True, room_name=room_name, affected_count=count)

    if not body.target_user_id:
        raise AppError(
            422,
            "VALIDATION_ERROR",
            "Provide target_user_id or set mute_all=true.",
        )

    count = await provider.mute_participant_tracks(
        room_name=room_name,
        participant_identity=body.target_user_id,
        sources=sources,
    )
    await comms_hub.broadcast_team(
        team_id,
        {
            "type": "MODERATION_MUTE_USER",
            "room_name": room_name,
            "target_user_id": body.target_user_id,
            "actor_name": actor.name,
        },
    )
    return ModerationActionResult(ok=True, room_name=room_name, affected_count=count)


async def get_active_comms_status(
    db: AsyncSession,
    *,
    company_id: str,
    team_id: str,
) -> ActiveCommsStatusRead:
    provider = get_media_provider()
    flags = await get_effective_feature_flags(db, company_id)

    huddle_room = build_room_name(
        company_id=company_id, team_id=team_id, channel_type="team"
    )
    huddle_count = await comms_hub.call_participant_count(huddle_room)

    active_meeting = (
        await db.execute(
            select(Meeting).where(
                Meeting.company_id == company_id,
                Meeting.team_id == team_id,
                Meeting.status == "active",
            )
        )
    ).scalar_one_or_none()

    meeting_room: str | None = None
    meeting_count = 0
    hands_raw: list[dict[str, object]] = []
    if active_meeting is not None:
        meeting_room = build_room_name(
            company_id=company_id,
            team_id=team_id,
            channel_type="meeting",
            meeting_id=active_meeting.id,
        )
        meeting_count = await comms_hub.call_participant_count(meeting_room)
        hands_raw = await comms_hub.get_raised_hands(meeting_room)
    else:
        hands_raw = await comms_hub.get_raised_hands(huddle_room)

    return ActiveCommsStatusRead(
        provider=provider.provider_name,
        team_huddle_room=huddle_room,
        team_huddle_participants=huddle_count,
        meeting_room=meeting_room,
        meeting_participants=meeting_count,
        raised_hands=[
            RaisedHandRead(
                user_id=str(h["user_id"]),
                user_name=str(h["user_name"]),
                user_role=str(h["user_role"]),
                raised_at=datetime.fromisoformat(str(h["raised_at"])),
            )
            for h in hands_raw
        ],
        realtime_audio_video_enabled=flags.get("realtime_audio_video", True),
        screen_share_enabled=flags.get("screen_share", True),
        team_chat_enabled=flags.get("team_chat", True),
    )


# ---------------------------------------------------------------------------
# Provider-Agnostic Webhook Processing & Live Admin Flag Revocation
# ---------------------------------------------------------------------------


async def process_media_webhook(
    db: AsyncSession,
    *,
    provider_name: str,
    raw_body: bytes,
    headers: dict[str, str],
) -> dict[str, str | bool]:
    provider = get_media_provider_by_name(provider_name)
    event: NormalizedMediaEvent | None = provider.verify_and_parse_webhook(
        raw_body=raw_body, headers=headers
    )
    if event is None:
        return {"processed": False, "event": "ignored"}

    now = datetime.now(UTC)
    session_row = (
        await db.execute(
            select(CallSession)
            .where(
                CallSession.room_name == event.room_name,
                CallSession.ended_at.is_(None),
            )
            .order_by(CallSession.started_at.desc())
            .limit(1)
        )
    ).scalar_one_or_none()

    if session_row is None:
        return {"processed": False, "event": event.event_kind}

    if event.event_kind == "room_finished":
        session_row.ended_at = now
        open_parts = (
            await db.execute(
                select(CallParticipant).where(
                    CallParticipant.call_session_id == session_row.id,
                    CallParticipant.left_at.is_(None),
                )
            )
        ).scalars().all()
        for p in open_parts:
            p.left_at = now
        await comms_hub.clear_room(event.room_name)
        await db.commit()
    elif event.event_kind == "participant_joined" and event.participant_identity:
        cnt = await comms_hub.mark_call_member(
            event.room_name, event.participant_identity, joined=True
        )
        if cnt > session_row.peak_participants:
            session_row.peak_participants = cnt
        await db.commit()
    elif event.event_kind == "participant_left" and event.participant_identity:
        cnt = await comms_hub.mark_call_member(
            event.room_name, event.participant_identity, joined=False
        )
        open_parts = (
            await db.execute(
                select(CallParticipant).where(
                    CallParticipant.call_session_id == session_row.id,
                    CallParticipant.user_id == event.participant_identity,
                    CallParticipant.left_at.is_(None),
                )
            )
        ).scalars().all()
        for p in open_parts:
            p.left_at = now
        if cnt == 0:
            session_row.ended_at = now
        await db.commit()
    elif event.event_kind == "screen_share_started":
        session_row.screen_share_used = True
        await db.commit()

    return {"processed": True, "event": event.event_kind}


async def broadcast_company_feature_flags(
    company_id: str,
    effective_features: dict[str, bool],
) -> None:
    await comms_hub.broadcast_company(
        company_id,
        {
            "type": "FEATURE_FLAGS_UPDATED",
            "company_id": company_id,
            "features": effective_features,
        },
    )


async def broadcast_platform_feature_flag_change(
    feature_key: str,
    enabled: bool,
) -> None:
    await comms_hub.broadcast_all(
        {
            "type": "PLATFORM_FEATURE_UPDATED",
            "feature_key": feature_key,
            "enabled": enabled,
        }
    )


async def enforce_media_flag_revocation(
    db: AsyncSession,
    *,
    feature_key: str,
    company_id: str | None,
) -> None:
    """Immediately enforce Admin kill-switches on active SFU rooms."""
    stmt = select(CallSession).where(CallSession.ended_at.is_(None))
    if company_id is not None:
        stmt = stmt.where(CallSession.company_id == company_id)
    active_sessions = (await db.execute(stmt)).scalars().all()
    if not active_sessions:
        return

    provider = get_media_provider()
    now = datetime.now(UTC)

    for session_row in active_sessions:
        if feature_key == "realtime_audio_video":
            await provider.delete_room(room_name=session_row.room_name)
            session_row.ended_at = now
            await comms_hub.clear_room(session_row.room_name)
            await comms_hub.broadcast_team(
                session_row.team_id,
                {
                    "type": "CALL_FORCE_ENDED",
                    "room_name": session_row.room_name,
                    "reason": "Realtime Audio & Video was disabled by an administrator.",
                },
            )
        elif feature_key == "screen_share":
            await provider.mute_all_participants(
                room_name=session_row.room_name,
                sources=["screen_share", "screen_share_audio"],
            )
            await comms_hub.broadcast_team(
                session_row.team_id,
                {
                    "type": "SCREEN_SHARE_REVOKED",
                    "room_name": session_row.room_name,
                    "reason": "Screen Sharing was disabled by an administrator.",
                },
            )
    await db.commit()

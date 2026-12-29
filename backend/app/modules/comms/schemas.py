from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, Field

ChannelType = Literal["team", "meeting"]
MediaProviderLiteral = Literal["local_webrtc", "livekit", "cloudflare_realtime"]


class ChatMessageCreateRequest(BaseModel):
    body: str = Field(min_length=1, max_length=4000)
    channel_type: ChannelType = "team"
    meeting_id: str | None = None


class ChatMessageRead(BaseModel):
    id: str
    company_id: str
    team_id: str
    meeting_id: str | None = None
    channel_type: ChannelType
    sender_id: str
    sender_name: str
    sender_role: str
    body: str
    deleted: bool = False
    created_at: datetime


class MediaSessionRequest(BaseModel):
    channel_type: ChannelType = "team"
    meeting_id: str | None = None


class MediaSessionRead(BaseModel):
    provider: MediaProviderLiteral
    endpoint_url: str
    token: str
    room_name: str
    call_session_id: str
    participant_identity: str
    participant_name: str
    can_publish: bool
    can_screen_share: bool
    is_moderator: bool
    extra: dict[str, Any] = Field(default_factory=dict)


class ModerationPromoteRequest(BaseModel):
    channel_type: ChannelType = "meeting"
    meeting_id: str | None = None
    target_user_id: str = Field(min_length=1, max_length=64)
    can_publish: bool


class ModerationMuteRequest(BaseModel):
    channel_type: ChannelType = "meeting"
    meeting_id: str | None = None
    target_user_id: str | None = None
    mute_all: bool = False
    sources: list[Literal["microphone", "camera", "screen_share", "screen_share_audio"]] | None = None


class ModerationActionResult(BaseModel):
    ok: bool
    room_name: str
    affected_count: int = 1


class RaisedHandRead(BaseModel):
    user_id: str
    user_name: str
    user_role: str
    raised_at: datetime


class ActiveCommsStatusRead(BaseModel):
    provider: MediaProviderLiteral
    team_huddle_room: str
    team_huddle_participants: int
    meeting_room: str | None = None
    meeting_participants: int = 0
    raised_hands: list[RaisedHandRead] = Field(default_factory=list)
    realtime_audio_video_enabled: bool = True
    screen_share_enabled: bool = True
    team_chat_enabled: bool = True

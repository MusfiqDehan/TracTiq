from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field


class CompanyFeatureFlagRead(BaseModel):
    feature_key: str
    label: str
    description: str
    scope: Literal["company", "platform"]
    global_enabled: bool
    company_enabled: bool
    effective_enabled: bool
    updated_at: datetime | None = None


class PlatformFeatureFlagRead(BaseModel):
    feature_key: str
    label: str
    description: str
    scope: Literal["company", "platform"]
    enabled: bool
    updated_at: datetime | None = None


class FeatureFlagToggleRequest(BaseModel):
    enabled: bool


class MediaProviderUpdateRequest(BaseModel):
    provider: Literal["local_webrtc", "livekit", "cloudflare_realtime"]


class MediaProviderRead(BaseModel):
    provider: Literal["local_webrtc", "livekit", "cloudflare_realtime"]


class AdminTeamRead(BaseModel):
    id: str
    company_id: str
    name: str
    member_count: int


class AdminTeamCreateRequest(BaseModel):
    name: str = Field(min_length=2, max_length=120)


class AdminTeamUpdateRequest(BaseModel):
    name: str = Field(min_length=2, max_length=120)


class AdminUserRead(BaseModel):
    id: str
    name: str
    email: str
    role: Literal["admin", "team_member", "observer"]
    is_super_admin: bool
    is_active: bool
    team_ids: list[str]
    created_at: datetime


class AdminUserUpdateRequest(BaseModel):
    role: Literal["admin", "team_member", "observer"] | None = None
    is_active: bool | None = None
    team_ids: list[str] | None = None


class CompanyInviteRead(BaseModel):
    id: str
    company_id: str
    team_id: str | None = None
    team_name: str | None = None
    code: str
    email: str | None = None
    role: Literal["admin", "team_member", "observer"]
    max_uses: int
    use_count: int
    expires_at: datetime
    revoked_at: datetime | None = None
    created_at: datetime
    is_active: bool


class CompanyInviteCreateRequest(BaseModel):
    team_id: str | None = None
    role: Literal["admin", "team_member", "observer"] = "team_member"
    email: str | None = Field(default=None, max_length=255)
    max_uses: int = Field(default=10, ge=1, le=500)
    expires_in_days: int = Field(default=7, ge=1, le=90)


class MeetingRatingPoint(BaseModel):
    meeting_id: str
    team_name: str
    ended_at: datetime
    avg_rating: float


class TeamHealthStats(BaseModel):
    team_id: str
    team_name: str
    member_count: int
    measurables_count: int
    open_issues: int
    solved_issues: int
    open_todos: int
    overdue_todos: int
    rocks_total: int
    rocks_on_track: int
    rocks_off_track: int
    ended_meetings: int
    avg_meeting_rating: float | None = None
    chat_messages: int
    active_calls: int


class CompanyStatsRead(BaseModel):
    company_id: str
    company_name: str
    company_timezone: str
    users_total: int
    users_active: int
    admins_count: int
    members_count: int
    observers_count: int
    teams_total: int
    scorecard_attainment_pct: float
    scores_evaluated: int
    rocks_total: int
    rocks_on_track: int
    rocks_off_track: int
    rocks_complete: int
    issues_open: int
    issues_solved: int
    todos_open: int
    todos_done: int
    todos_overdue: int
    todo_completion_pct: float
    meetings_total: int
    meetings_active: int
    avg_meeting_rating: float | None = None
    recent_meeting_ratings: list[MeetingRatingPoint]
    active_calls: int
    total_calls: int
    peak_concurrent_participants: int
    screen_share_calls: int
    total_chat_messages: int
    team_chat_messages: int
    meeting_chat_messages: int
    media_provider: str
    per_team: list[TeamHealthStats]


class PlatformCompanySummary(BaseModel):
    id: str
    name: str
    timezone: str
    created_at: datetime
    users_count: int
    teams_count: int
    meetings_count: int
    active_calls: int
    chat_messages: int
    disabled_features_count: int


class PlatformStatsRead(BaseModel):
    total_companies: int
    total_users: int
    active_users: int
    total_teams: int
    total_meetings: int
    active_meetings: int
    active_calls: int
    total_calls: int
    total_chat_messages: int
    pending_contacts: int
    total_contacts: int
    media_provider: str
    companies: list[PlatformCompanySummary]

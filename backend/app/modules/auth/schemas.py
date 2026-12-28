from datetime import datetime

from pydantic import BaseModel, Field, field_validator


class TeamSummary(BaseModel):
    id: str
    name: str
    company_id: str


class SeededUserSummary(BaseModel):
    id: str
    name: str
    email: str
    role: str
    company_id: str
    team_ids: list[str]
    is_super_admin: bool = False


class UserProfile(BaseModel):
    id: str
    name: str
    email: str
    role: str
    is_super_admin: bool = False
    is_active: bool = True
    company_id: str
    company_name: str
    company_timezone: str
    teams: list[TeamSummary]
    features: dict[str, bool] = Field(default_factory=dict)


class AuthSwitchRequest(BaseModel):
    user_id: str | None = Field(default=None, min_length=1)
    email: str | None = Field(default=None, min_length=1)


class AuthLoginRequest(BaseModel):
    email: str | None = Field(default=None, min_length=1, max_length=255)
    password: str | None = Field(default=None, min_length=1, max_length=128)
    user_id: str | None = Field(default=None, min_length=1, max_length=64)


class AuthRegisterRequest(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    email: str = Field(min_length=3, max_length=255)
    password: str = Field(min_length=8, max_length=128)
    company_name: str = Field(min_length=2, max_length=160)
    timezone: str = Field(default="America/Chicago", min_length=2, max_length=128)
    initial_team_name: str = Field(default="Leadership", min_length=2, max_length=120)

    @field_validator("email")
    @classmethod
    def validate_email(cls, value: str) -> str:
        cleaned = value.strip().lower()
        if "@" not in cleaned or "." not in cleaned.split("@")[-1]:
            raise ValueError("Please enter a valid work email address.")
        return cleaned


class AuthRegisterInviteRequest(BaseModel):
    code: str = Field(min_length=4, max_length=64)
    name: str = Field(min_length=2, max_length=120)
    email: str = Field(min_length=3, max_length=255)
    password: str = Field(min_length=8, max_length=128)

    @field_validator("email")
    @classmethod
    def validate_email(cls, value: str) -> str:
        cleaned = value.strip().lower()
        if "@" not in cleaned or "." not in cleaned.split("@")[-1]:
            raise ValueError("Please enter a valid work email address.")
        return cleaned


class InvitePreviewRead(BaseModel):
    code: str
    company_id: str
    company_name: str
    team_id: str | None = None
    team_name: str | None = None
    role: str
    email_hint: str | None = None
    expires_at: datetime
    valid: bool
    reason: str | None = None


class AuthRefreshRequest(BaseModel):
    refresh_token: str = Field(min_length=1)


class AuthTokenBundle(BaseModel):
    access_token: str
    refresh_token: str
    token_type: str = "bearer"
    expires_in: int
    user: UserProfile


class AuthPublicConfig(BaseModel):
    demo_mode_enabled: bool
    self_registration_enabled: bool
    media_provider: str

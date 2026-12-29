from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field, field_validator

ContactTopic = Literal["demo", "enterprise", "support", "partnership", "general"]
ContactStatus = Literal["new", "in_review", "resolved", "archived"]


class ContactSubmitRequest(BaseModel):
    name: str = Field(min_length=2, max_length=160)
    email: str = Field(min_length=3, max_length=255)
    company_name: str | None = Field(default=None, max_length=160)
    team_size: str | None = Field(default=None, max_length=64)
    topic: ContactTopic = "demo"
    message: str = Field(min_length=10, max_length=4000)
    website: str | None = Field(default=None, max_length=255)  # Honeypot anti-spam field

    @field_validator("email")
    @classmethod
    def normalize_email(cls, value: str) -> str:
        cleaned = value.strip().lower()
        if "@" not in cleaned or "." not in cleaned.split("@")[-1]:
            raise ValueError("Please enter a valid email address.")
        return cleaned


class ContactSubmitResponse(BaseModel):
    id: str
    status: str
    created_at: datetime


class ContactSubmissionRead(BaseModel):
    id: str
    name: str
    email: str
    company_name: str | None = None
    team_size: str | None = None
    topic: ContactTopic
    message: str
    status: ContactStatus
    admin_notes: str | None = None
    created_at: datetime
    updated_at: datetime


class ContactUpdateRequest(BaseModel):
    status: ContactStatus | None = None
    admin_notes: str | None = Field(default=None, max_length=4000)

from datetime import UTC, datetime

from sqlalchemy import Boolean, DateTime, ForeignKey, String, func
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base

# Canonical feature flag registry: key -> (scope, label, description)
FEATURE_REGISTRY: dict[str, tuple[str, str, str]] = {
    "scorecard": (
        "company",
        "Weekly Scorecard",
        "13-week trailing Measurables matrix, goal statuses, and inline weekly score entry.",
    ),
    "rocks": (
        "company",
        "Quarterly Rocks",
        "Quarterly Rocks, Milestones tracking, and off-track issue escalation.",
    ),
    "issues": (
        "company",
        "IDS Issues",
        "Prioritized Issue List, Make-an-Issue linking, and IDS solve workflow.",
    ),
    "todos": (
        "company",
        "7-Day To-Dos",
        "Action items with 7-day due dates, overdue alerts, and completion rate metrics.",
    ),
    "l10_meetings": (
        "company",
        "Level 10 Meetings",
        "Structured 90-minute Level 10 facilitation, live synchronized timer, ratings, and summaries.",
    ),
    "realtime_audio_video": (
        "company",
        "Realtime Audio & Video",
        "SFU-backed live audio and video calls in Level 10 Meetings and Team Huddles.",
    ),
    "screen_share": (
        "company",
        "Screen Sharing",
        "High-clarity screen sharing inside Level 10 Meetings and Team Huddles.",
    ),
    "team_chat": (
        "company",
        "Team & Meeting Chat",
        "Persistent real-time chat channels for Team Workspaces and Level 10 Meetings.",
    ),
    "team_invites": (
        "company",
        "Team Invite Links",
        "Shareable invite codes allowing teammates to join a company workspace.",
    ),
    "self_registration": (
        "platform",
        "Public Self-Registration",
        "Global switch controlling whether new companies can self-register on /register.",
    ),
}

COMPANY_SCOPED_FEATURES: tuple[str, ...] = tuple(
    key for key, (scope, _, _) in FEATURE_REGISTRY.items() if scope == "company"
)


class PlatformFeatureFlag(Base):
    __tablename__ = "platform_feature_flags"

    feature_key: Mapped[str] = mapped_column(String(64), primary_key=True)
    enabled: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True, server_default="true")
    description: Mapped[str] = mapped_column(String(255), nullable=False)
    updated_by: Mapped[str | None] = mapped_column(
        String(64), ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        default=lambda: datetime.now(UTC),
        server_default=func.now(),
    )


class CompanyFeatureFlag(Base):
    __tablename__ = "company_feature_flags"

    company_id: Mapped[str] = mapped_column(
        String(64), ForeignKey("companies.id", ondelete="CASCADE"), primary_key=True
    )
    feature_key: Mapped[str] = mapped_column(
        String(64),
        ForeignKey("platform_feature_flags.feature_key", ondelete="CASCADE"),
        primary_key=True,
    )
    enabled: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True, server_default="true")
    updated_by: Mapped[str | None] = mapped_column(
        String(64), ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        default=lambda: datetime.now(UTC),
        server_default=func.now(),
    )

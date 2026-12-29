from datetime import UTC, datetime

from sqlalchemy import CheckConstraint, DateTime, String, Text, func
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base


class ContactSubmission(Base):
    __tablename__ = "contact_submissions"
    __table_args__ = (
        CheckConstraint("btrim(name) <> ''", name="ck_contact_name_nonempty"),
        CheckConstraint("btrim(email) <> ''", name="ck_contact_email_nonempty"),
        CheckConstraint("btrim(message) <> ''", name="ck_contact_message_nonempty"),
        CheckConstraint(
            "topic IN ('demo', 'enterprise', 'support', 'partnership', 'general')",
            name="ck_contact_topic_valid",
        ),
        CheckConstraint(
            "status IN ('new', 'in_review', 'resolved', 'archived')",
            name="ck_contact_status_valid",
        ),
    )

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    name: Mapped[str] = mapped_column(String(255), nullable=False)
    email: Mapped[str] = mapped_column(String(255), nullable=False, index=True)
    company_name: Mapped[str | None] = mapped_column(String(255), nullable=True)
    team_size: Mapped[str | None] = mapped_column(String(64), nullable=True)
    topic: Mapped[str] = mapped_column(String(64), nullable=False, default="general")
    message: Mapped[str] = mapped_column(Text, nullable=False)
    status: Mapped[str] = mapped_column(String(32), nullable=False, default="new", server_default="new")
    admin_notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        default=lambda: datetime.now(UTC),
        server_default=func.now(),
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        default=lambda: datetime.now(UTC),
        server_default=func.now(),
    )

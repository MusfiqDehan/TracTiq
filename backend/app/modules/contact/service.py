import time
import uuid
from collections import deque
from datetime import UTC, datetime
from typing import cast

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.errors import AppError
from app.modules.contact.models import ContactSubmission
from app.modules.contact.schemas import (
    ContactStatus,
    ContactSubmissionRead,
    ContactSubmitRequest,
    ContactSubmitResponse,
    ContactTopic,
    ContactUpdateRequest,
)

_IP_HITS: dict[str, deque[float]] = {}
_RATE_WINDOW_SECONDS = 600.0
_RATE_MAX_REQUESTS = 15


def _check_rate_limit(client_ip: str) -> None:
    if get_settings().APP_ENV == "test":
        return
    now = time.monotonic()
    bucket = _IP_HITS.setdefault(client_ip, deque())
    while bucket and (now - bucket[0]) > _RATE_WINDOW_SECONDS:
        bucket.popleft()
    if len(bucket) >= _RATE_MAX_REQUESTS:
        raise AppError(
            429,
            "RATE_LIMITED",
            "Too many contact requests. Please wait a few minutes before trying again.",
        )
    bucket.append(now)


def _to_read(row: ContactSubmission) -> ContactSubmissionRead:
    topic = cast(
        ContactTopic,
        row.topic
        if row.topic in ("demo", "enterprise", "support", "partnership", "general")
        else "general",
    )
    status = cast(
        ContactStatus,
        row.status
        if row.status in ("new", "in_review", "resolved", "archived")
        else "new",
    )
    return ContactSubmissionRead(
        id=row.id,
        name=row.name,
        email=row.email,
        company_name=row.company_name,
        team_size=row.team_size,
        topic=topic,
        message=row.message,
        status=status,
        admin_notes=row.admin_notes,
        created_at=row.created_at,
        updated_at=row.updated_at,
    )


async def create_contact_submission(
    db: AsyncSession,
    body: ContactSubmitRequest,
    *,
    client_ip: str = "unknown",
) -> ContactSubmitResponse:
    """Persist a public contact inquiry (silently ignoring honeypot spam)."""
    _check_rate_limit(client_ip)
    now = datetime.now(UTC)
    submission_id = f"cnt_{uuid.uuid4().hex[:10]}"

    # Silent honeypot drop for bots
    if body.website and body.website.strip():
        return ContactSubmitResponse(id=submission_id, status="new", created_at=now)

    row = ContactSubmission(
        id=submission_id,
        name=body.name.strip(),
        email=body.email,
        company_name=body.company_name.strip() if body.company_name else None,
        team_size=body.team_size.strip() if body.team_size else None,
        topic=body.topic,
        message=body.message.strip(),
        status="new",
        admin_notes=None,
        created_at=now,
        updated_at=now,
    )
    db.add(row)
    await db.commit()
    return ContactSubmitResponse(id=row.id, status=row.status, created_at=row.created_at)


async def list_contact_submissions(
    db: AsyncSession,
    *,
    status_filter: str | None = None,
) -> list[ContactSubmissionRead]:
    stmt = select(ContactSubmission).order_by(ContactSubmission.created_at.desc())
    if status_filter and status_filter != "all":
        stmt = stmt.where(ContactSubmission.status == status_filter)
    rows = (await db.execute(stmt)).scalars().all()
    return [_to_read(r) for r in rows]


async def update_contact_submission(
    db: AsyncSession,
    *,
    submission_id: str,
    body: ContactUpdateRequest,
) -> ContactSubmissionRead:
    row = (
        await db.execute(select(ContactSubmission).where(ContactSubmission.id == submission_id))
    ).scalar_one_or_none()
    if row is None:
        raise AppError(404, "CONTACT_NOT_FOUND", "Contact inquiry not found.")

    if body.status is not None:
        row.status = body.status
    if body.admin_notes is not None:
        row.admin_notes = body.admin_notes.strip() or None
    row.updated_at = datetime.now(UTC)
    await db.commit()
    await db.refresh(row)
    return _to_read(row)

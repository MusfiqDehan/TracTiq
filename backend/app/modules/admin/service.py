import secrets
import uuid
from datetime import UTC, datetime, timedelta
from decimal import Decimal
from typing import Literal, cast

from sqlalchemy import func, select
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.clock import get_app_now, get_company_today
from app.core.errors import AppError
from app.modules.admin.flags import ensure_company_feature_flags, get_effective_feature_flags
from app.modules.admin.models import (
    COMPANY_SCOPED_FEATURES,
    FEATURE_REGISTRY,
    CompanyFeatureFlag,
    PlatformFeatureFlag,
)
from app.modules.admin.schemas import (
    AdminTeamCreateRequest,
    AdminTeamRead,
    AdminTeamUpdateRequest,
    AdminUserRead,
    AdminUserUpdateRequest,
    CompanyFeatureFlagRead,
    CompanyInviteCreateRequest,
    CompanyInviteRead,
    CompanyStatsRead,
    MeetingRatingPoint,
    PlatformCompanySummary,
    PlatformFeatureFlagRead,
    PlatformStatsRead,
    TeamHealthStats,
)
from app.modules.auth.models import CompanyInvite, User
from app.modules.comms.models import CallSession, ChatMessage
from app.modules.comms.providers.registry import get_active_media_provider_name
from app.modules.companies.models import Company
from app.modules.contact.models import ContactSubmission
from app.modules.issues.models import Issue
from app.modules.meetings.models import Meeting, MeetingRating
from app.modules.rocks.models import Rock
from app.modules.scorecard.models import Measurable, Score
from app.modules.teams.models import Membership, Team
from app.modules.todos.models import Todo


def _score_meets_goal(meas: Measurable, value: Decimal) -> bool:
    if meas.goal_type == "gte" and meas.goal_value is not None:
        return value >= meas.goal_value
    if meas.goal_type == "lte" and meas.goal_value is not None:
        return value <= meas.goal_value
    if meas.goal_type == "between" and meas.goal_min is not None and meas.goal_max is not None:
        return meas.goal_min <= value <= meas.goal_max
    return False


async def list_company_feature_flags(
    db: AsyncSession,
    company_id: str,
) -> list[CompanyFeatureFlagRead]:
    await ensure_company_feature_flags(db, company_id)
    await db.commit()

    platform_rows = {
        row.feature_key: row
        for row in (await db.execute(select(PlatformFeatureFlag))).scalars().all()
    }
    company_rows = {
        row.feature_key: row
        for row in (
            await db.execute(
                select(CompanyFeatureFlag).where(CompanyFeatureFlag.company_id == company_id)
            )
        )
        .scalars()
        .all()
    }

    items: list[CompanyFeatureFlagRead] = []
    for key in COMPANY_SCOPED_FEATURES:
        _, label, desc = FEATURE_REGISTRY[key]
        p_row = platform_rows.get(key)
        c_row = company_rows.get(key)
        global_on = p_row.enabled if p_row is not None else True
        company_on = c_row.enabled if c_row is not None else True
        items.append(
            CompanyFeatureFlagRead(
                feature_key=key,
                label=label,
                description=desc,
                scope="company",
                global_enabled=global_on,
                company_enabled=company_on,
                effective_enabled=global_on and company_on,
                updated_at=c_row.updated_at if c_row else (p_row.updated_at if p_row else None),
            )
        )
    return items


async def toggle_company_feature_flag(
    db: AsyncSession,
    *,
    company_id: str,
    feature_key: str,
    enabled: bool,
    actor_id: str,
) -> tuple[CompanyFeatureFlagRead, dict[str, bool]]:
    if feature_key not in COMPANY_SCOPED_FEATURES:
        raise AppError(
            404,
            "FEATURE_NOT_FOUND",
            f"Unknown or non-company feature key: {feature_key}",
        )

    await ensure_company_feature_flags(db, company_id, actor_id=actor_id)
    now = datetime.now(UTC)
    stmt = (
        pg_insert(CompanyFeatureFlag)
        .values(
            company_id=company_id,
            feature_key=feature_key,
            enabled=enabled,
            updated_by=actor_id,
            updated_at=now,
        )
        .on_conflict_do_update(
            index_elements=[CompanyFeatureFlag.company_id, CompanyFeatureFlag.feature_key],
            set_={"enabled": enabled, "updated_by": actor_id, "updated_at": now},
        )
    )
    await db.execute(stmt)
    await db.commit()

    all_flags = await list_company_feature_flags(db, company_id)
    effective = await get_effective_feature_flags(db, company_id)
    target = next(f for f in all_flags if f.feature_key == feature_key)
    return target, effective


async def list_platform_feature_flags(db: AsyncSession) -> list[PlatformFeatureFlagRead]:
    now = datetime.now(UTC)
    await db.execute(
        pg_insert(PlatformFeatureFlag)
        .values(
            [
                {
                    "feature_key": key,
                    "enabled": True,
                    "description": desc,
                    "updated_by": None,
                    "updated_at": now,
                }
                for key, (_, _, desc) in FEATURE_REGISTRY.items()
            ]
        )
        .on_conflict_do_nothing()
    )
    await db.commit()

    rows = {
        row.feature_key: row
        for row in (await db.execute(select(PlatformFeatureFlag))).scalars().all()
    }
    items: list[PlatformFeatureFlagRead] = []
    for key, (scope, label, desc) in FEATURE_REGISTRY.items():
        row = rows.get(key)
        typed_scope = "platform" if scope == "platform" else "company"
        items.append(
            PlatformFeatureFlagRead(
                feature_key=key,
                label=label,
                description=desc,
                scope=typed_scope,
                enabled=row.enabled if row is not None else True,
                updated_at=row.updated_at if row is not None else None,
            )
        )
    return items


async def toggle_platform_feature_flag(
    db: AsyncSession,
    *,
    feature_key: str,
    enabled: bool,
    actor_id: str,
) -> PlatformFeatureFlagRead:
    if feature_key not in FEATURE_REGISTRY:
        raise AppError(404, "FEATURE_NOT_FOUND", f"Unknown feature key: {feature_key}")

    scope, label, desc = FEATURE_REGISTRY[feature_key]
    now = datetime.now(UTC)
    stmt = (
        pg_insert(PlatformFeatureFlag)
        .values(
            feature_key=feature_key,
            enabled=enabled,
            description=desc,
            updated_by=actor_id,
            updated_at=now,
        )
        .on_conflict_do_update(
            index_elements=[PlatformFeatureFlag.feature_key],
            set_={"enabled": enabled, "updated_by": actor_id, "updated_at": now},
        )
    )
    await db.execute(stmt)
    await db.commit()

    return PlatformFeatureFlagRead(
        feature_key=feature_key,
        label=label,
        description=desc,
        scope="platform" if scope == "platform" else "company",
        enabled=enabled,
        updated_at=now,
    )


async def list_company_teams(db: AsyncSession, company_id: str) -> list[AdminTeamRead]:
    teams = (
        await db.execute(select(Team).where(Team.company_id == company_id).order_by(Team.name))
    ).scalars().all()
    memberships = (
        await db.execute(select(Membership).where(Membership.company_id == company_id))
    ).scalars().all()
    counts: dict[str, int] = {}
    for m in memberships:
        counts[m.team_id] = counts.get(m.team_id, 0) + 1
    return [
        AdminTeamRead(
            id=t.id,
            company_id=t.company_id,
            name=t.name,
            member_count=counts.get(t.id, 0),
        )
        for t in teams
    ]


async def create_company_team(
    db: AsyncSession,
    *,
    company_id: str,
    actor_id: str,
    body: AdminTeamCreateRequest,
) -> AdminTeamRead:
    team_id = f"team_{uuid.uuid4().hex[:10]}"
    team = Team(id=team_id, company_id=company_id, name=body.name.strip())
    db.add(team)
    await db.flush()
    db.add(Membership(company_id=company_id, user_id=actor_id, team_id=team_id))
    await db.commit()
    return AdminTeamRead(id=team.id, company_id=company_id, name=team.name, member_count=1)


async def rename_company_team(
    db: AsyncSession,
    *,
    company_id: str,
    team_id: str,
    body: AdminTeamUpdateRequest,
) -> AdminTeamRead:
    team = (
        await db.execute(
            select(Team).where(Team.id == team_id, Team.company_id == company_id)
        )
    ).scalar_one_or_none()
    if team is None:
        raise AppError(404, "TEAM_NOT_FOUND", "Team not found.")
    team.name = body.name.strip()
    await db.commit()
    member_count = (
        await db.execute(
            select(func.count()).select_from(Membership).where(Membership.team_id == team_id)
        )
    ).scalar_one()
    return AdminTeamRead(
        id=team.id,
        company_id=company_id,
        name=team.name,
        member_count=int(member_count),
    )


async def list_company_users(db: AsyncSession, company_id: str) -> list[AdminUserRead]:
    users = (
        await db.execute(
            select(User).where(User.company_id == company_id).order_by(User.created_at, User.id)
        )
    ).scalars().all()
    memberships = (
        await db.execute(select(Membership).where(Membership.company_id == company_id))
    ).scalars().all()
    team_map: dict[str, list[str]] = {}
    for m in memberships:
        team_map.setdefault(m.user_id, []).append(m.team_id)

    result: list[AdminUserRead] = []
    for u in users:
        role_val = cast(
            Literal["admin", "team_member", "observer"],
            u.role if u.role in ("admin", "team_member", "observer") else "team_member",
        )
        result.append(
            AdminUserRead(
                id=u.id,
                name=u.name,
                email=u.email,
                role=role_val,
                is_super_admin=u.is_super_admin,
                is_active=u.is_active,
                team_ids=sorted(team_map.get(u.id, [])),
                created_at=u.created_at,
            )
        )
    return result


async def update_company_user(
    db: AsyncSession,
    *,
    company_id: str,
    user_id: str,
    body: AdminUserUpdateRequest,
) -> AdminUserRead:
    user = (
        await db.execute(
            select(User).where(User.id == user_id, User.company_id == company_id)
        )
    ).scalar_one_or_none()
    if user is None:
        raise AppError(404, "USER_NOT_FOUND", "User not found in this company.")

    # Guard against demoting or deactivating the last active company admin
    demoting_admin = body.role is not None and body.role != "admin" and user.role == "admin"
    deactivating_admin = body.is_active is False and user.role == "admin" and user.is_active
    if demoting_admin or deactivating_admin:
        other_admins = (
            await db.execute(
                select(func.count())
                .select_from(User)
                .where(
                    User.company_id == company_id,
                    User.role == "admin",
                    User.is_active.is_(True),
                    User.id != user.id,
                )
            )
        ).scalar_one()
        if int(other_admins) == 0:
            raise AppError(
                409,
                "LAST_ADMIN_PROTECTED",
                "Cannot demote or deactivate the last active admin of the company.",
            )

    if body.role is not None:
        user.role = body.role
    if body.is_active is not None:
        user.is_active = body.is_active

    if body.team_ids is not None:
        valid_teams = set(
            (
                await db.execute(select(Team.id).where(Team.company_id == company_id))
            ).scalars().all()
        )
        requested = [tid for tid in dict.fromkeys(body.team_ids) if tid in valid_teams]
        existing = (
            await db.execute(
                select(Membership).where(
                    Membership.company_id == company_id,
                    Membership.user_id == user.id,
                )
            )
        ).scalars().all()
        existing_ids = {m.team_id for m in existing}
        for m in existing:
            if m.team_id not in requested:
                await db.delete(m)
        for tid in requested:
            if tid not in existing_ids:
                db.add(Membership(company_id=company_id, user_id=user.id, team_id=tid))

    await db.commit()
    all_users = await list_company_users(db, company_id)
    return next(u for u in all_users if u.id == user_id)


async def list_company_invites(db: AsyncSession, company_id: str) -> list[CompanyInviteRead]:
    invites = (
        await db.execute(
            select(CompanyInvite)
            .where(CompanyInvite.company_id == company_id)
            .order_by(CompanyInvite.created_at.desc())
        )
    ).scalars().all()
    teams = {
        t.id: t.name
        for t in (
            await db.execute(select(Team).where(Team.company_id == company_id))
        ).scalars().all()
    }
    now = datetime.now(UTC)
    items: list[CompanyInviteRead] = []
    for inv in invites:
        active = (
            inv.revoked_at is None
            and inv.expires_at > now
            and inv.use_count < inv.max_uses
        )
        role_val = cast(
            Literal["admin", "team_member", "observer"],
            inv.role if inv.role in ("admin", "team_member", "observer") else "team_member",
        )
        items.append(
            CompanyInviteRead(
                id=inv.id,
                company_id=inv.company_id,
                team_id=inv.team_id,
                team_name=teams.get(inv.team_id) if inv.team_id else None,
                code=inv.code,
                email=inv.email,
                role=role_val,
                max_uses=inv.max_uses,
                use_count=inv.use_count,
                expires_at=inv.expires_at,
                revoked_at=inv.revoked_at,
                created_at=inv.created_at,
                is_active=active,
            )
        )
    return items


async def create_company_invite(
    db: AsyncSession,
    *,
    company_id: str,
    actor_id: str,
    body: CompanyInviteCreateRequest,
) -> CompanyInviteRead:
    team_name: str | None = None
    if body.team_id:
        team = (
            await db.execute(
                select(Team).where(Team.id == body.team_id, Team.company_id == company_id)
            )
        ).scalar_one_or_none()
        if team is None:
            raise AppError(404, "TEAM_NOT_FOUND", "Selected team does not exist.")
        team_name = team.name

    now = datetime.now(UTC)
    inv = CompanyInvite(
        id=f"inv_{uuid.uuid4().hex[:10]}",
        company_id=company_id,
        team_id=body.team_id,
        code=secrets.token_urlsafe(12),
        email=body.email.strip().lower() if body.email and body.email.strip() else None,
        role=body.role,
        created_by=actor_id,
        max_uses=body.max_uses,
        use_count=0,
        expires_at=now + timedelta(days=body.expires_in_days),
        revoked_at=None,
        created_at=now,
    )
    db.add(inv)
    await db.commit()
    return CompanyInviteRead(
        id=inv.id,
        company_id=inv.company_id,
        team_id=inv.team_id,
        team_name=team_name,
        code=inv.code,
        email=inv.email,
        role=body.role,
        max_uses=inv.max_uses,
        use_count=0,
        expires_at=inv.expires_at,
        revoked_at=None,
        created_at=inv.created_at,
        is_active=True,
    )


async def revoke_company_invite(
    db: AsyncSession,
    *,
    company_id: str,
    invite_id: str,
) -> None:
    inv = (
        await db.execute(
            select(CompanyInvite).where(
                CompanyInvite.id == invite_id,
                CompanyInvite.company_id == company_id,
            )
        )
    ).scalar_one_or_none()
    if inv is None:
        raise AppError(404, "INVITE_NOT_FOUND", "Invite not found.")
    inv.revoked_at = datetime.now(UTC)
    await db.commit()


async def compute_company_stats(db: AsyncSession, company_id: str) -> CompanyStatsRead:
    """Compute comprehensive EOS, user, team, and realtime communications metrics."""
    company = (
        await db.execute(select(Company).where(Company.id == company_id))
    ).scalar_one()
    today = get_company_today(get_app_now(), company.timezone)

    users = (await db.execute(select(User).where(User.company_id == company_id))).scalars().all()
    teams = (
        await db.execute(select(Team).where(Team.company_id == company_id).order_by(Team.name))
    ).scalars().all()
    memberships = (
        await db.execute(select(Membership).where(Membership.company_id == company_id))
    ).scalars().all()
    measurables = (
        await db.execute(select(Measurable).where(Measurable.company_id == company_id))
    ).scalars().all()
    scores = (await db.execute(select(Score).where(Score.company_id == company_id))).scalars().all()
    rocks = (await db.execute(select(Rock).where(Rock.company_id == company_id))).scalars().all()
    issues = (await db.execute(select(Issue).where(Issue.company_id == company_id))).scalars().all()
    todos = (await db.execute(select(Todo).where(Todo.company_id == company_id))).scalars().all()
    meetings = (
        await db.execute(
            select(Meeting)
            .where(Meeting.company_id == company_id)
            .order_by(Meeting.started_at.desc())
        )
    ).scalars().all()
    ratings = (
        await db.execute(select(MeetingRating).where(MeetingRating.company_id == company_id))
    ).scalars().all()
    calls = (
        await db.execute(select(CallSession).where(CallSession.company_id == company_id))
    ).scalars().all()
    chat_rows = (
        await db.execute(
            select(ChatMessage).where(
                ChatMessage.company_id == company_id,
                ChatMessage.deleted_at.is_(None),
            )
        )
    ).scalars().all()

    meas_map = {m.id: m for m in measurables}
    scores_hit = sum(
        1 for s in scores if s.measurable_id in meas_map and _score_meets_goal(meas_map[s.measurable_id], s.value)
    )
    scores_evaluated = len(scores)
    attainment_pct = round((scores_hit / scores_evaluated) * 100.0, 1) if scores_evaluated else 0.0

    rocks_on = sum(1 for r in rocks if r.status == "on_track")
    rocks_off = sum(1 for r in rocks if r.status == "off_track")
    rocks_complete = sum(1 for r in rocks if r.status == "complete")

    issues_open = sum(1 for i in issues if i.solved_at is None)
    issues_solved = sum(1 for i in issues if i.solved_at is not None)

    todos_done = sum(1 for t in todos if t.done_at is not None)
    todos_open = sum(1 for t in todos if t.done_at is None)
    todos_overdue = sum(1 for t in todos if t.done_at is None and t.due_date < today)
    todo_pct = round((todos_done / len(todos)) * 100.0, 1) if todos else 0.0

    ratings_by_meeting: dict[str, list[int]] = {}
    for r in ratings:
        ratings_by_meeting.setdefault(r.meeting_id, []).append(r.rating)

    team_name_map = {t.id: t.name for t in teams}
    ended_meetings = [m for m in meetings if m.status == "ended"]
    active_meetings = sum(1 for m in meetings if m.status == "active")

    all_rating_vals = [r.rating for r in ratings]
    avg_rating = (
        round(sum(all_rating_vals) / len(all_rating_vals), 2) if all_rating_vals else None
    )

    recent_points: list[MeetingRatingPoint] = []
    for m in ended_meetings[:10]:
        vals = ratings_by_meeting.get(m.id, [])
        if vals and m.ended_at is not None:
            recent_points.append(
                MeetingRatingPoint(
                    meeting_id=m.id,
                    team_name=team_name_map.get(m.team_id, m.team_id),
                    ended_at=m.ended_at,
                    avg_rating=round(sum(vals) / len(vals), 2),
                )
            )
    recent_points.reverse()

    active_calls = sum(1 for c in calls if c.ended_at is None)
    peak_participants = max((c.peak_participants for c in calls), default=0)
    screen_share_calls = sum(1 for c in calls if c.screen_share_used)

    team_chat_count = sum(1 for c in chat_rows if c.channel_type == "team")
    meeting_chat_count = sum(1 for c in chat_rows if c.channel_type == "meeting")

    per_team: list[TeamHealthStats] = []
    for t in teams:
        t_members = sum(1 for m in memberships if m.team_id == t.id)
        t_meas = sum(1 for m in measurables if m.team_id == t.id)
        t_open_issues = sum(1 for i in issues if i.team_id == t.id and i.solved_at is None)
        t_solved_issues = sum(1 for i in issues if i.team_id == t.id and i.solved_at is not None)
        t_open_todos = sum(1 for td in todos if td.team_id == t.id and td.done_at is None)
        t_overdue_todos = sum(
            1 for td in todos if td.team_id == t.id and td.done_at is None and td.due_date < today
        )
        t_rocks = [r for r in rocks if r.team_id == t.id]
        t_ended_meetings = [m for m in ended_meetings if m.team_id == t.id]
        t_ratings = [
            rv for m in t_ended_meetings for rv in ratings_by_meeting.get(m.id, [])
        ]
        t_avg_rating = round(sum(t_ratings) / len(t_ratings), 2) if t_ratings else None
        t_chats = sum(1 for c in chat_rows if c.team_id == t.id)
        t_active_calls = sum(1 for c in calls if c.team_id == t.id and c.ended_at is None)
        per_team.append(
            TeamHealthStats(
                team_id=t.id,
                team_name=t.name,
                member_count=t_members,
                measurables_count=t_meas,
                open_issues=t_open_issues,
                solved_issues=t_solved_issues,
                open_todos=t_open_todos,
                overdue_todos=t_overdue_todos,
                rocks_total=len(t_rocks),
                rocks_on_track=sum(1 for r in t_rocks if r.status == "on_track"),
                rocks_off_track=sum(1 for r in t_rocks if r.status == "off_track"),
                ended_meetings=len(t_ended_meetings),
                avg_meeting_rating=t_avg_rating,
                chat_messages=t_chats,
                active_calls=t_active_calls,
            )
        )

    return CompanyStatsRead(
        company_id=company.id,
        company_name=company.name,
        company_timezone=company.timezone,
        users_total=len(users),
        users_active=sum(1 for u in users if u.is_active),
        admins_count=sum(1 for u in users if u.role == "admin"),
        members_count=sum(1 for u in users if u.role == "team_member"),
        observers_count=sum(1 for u in users if u.role == "observer"),
        teams_total=len(teams),
        scorecard_attainment_pct=attainment_pct,
        scores_evaluated=scores_evaluated,
        rocks_total=len(rocks),
        rocks_on_track=rocks_on,
        rocks_off_track=rocks_off,
        rocks_complete=rocks_complete,
        issues_open=issues_open,
        issues_solved=issues_solved,
        todos_open=todos_open,
        todos_done=todos_done,
        todos_overdue=todos_overdue,
        todo_completion_pct=todo_pct,
        meetings_total=len(meetings),
        meetings_active=active_meetings,
        avg_meeting_rating=avg_rating,
        recent_meeting_ratings=recent_points,
        active_calls=active_calls,
        total_calls=len(calls),
        peak_concurrent_participants=peak_participants,
        screen_share_calls=screen_share_calls,
        total_chat_messages=len(chat_rows),
        team_chat_messages=team_chat_count,
        meeting_chat_messages=meeting_chat_count,
        media_provider=get_active_media_provider_name(),
        per_team=per_team,
    )


async def compute_platform_stats(db: AsyncSession) -> PlatformStatsRead:
    """Compute cross-company Platform Super-Admin telemetry."""
    companies = (
        await db.execute(select(Company).order_by(Company.created_at.desc()))
    ).scalars().all()
    users = (await db.execute(select(User))).scalars().all()
    teams = (await db.execute(select(Team))).scalars().all()
    meetings = (await db.execute(select(Meeting))).scalars().all()
    calls = (await db.execute(select(CallSession))).scalars().all()
    chats = (
        await db.execute(select(ChatMessage).where(ChatMessage.deleted_at.is_(None)))
    ).scalars().all()
    contacts = (await db.execute(select(ContactSubmission))).scalars().all()
    company_flags = (
        await db.execute(
            select(CompanyFeatureFlag).where(CompanyFeatureFlag.enabled.is_(False))
        )
    ).scalars().all()

    summaries: list[PlatformCompanySummary] = []
    for c in companies:
        summaries.append(
            PlatformCompanySummary(
                id=c.id,
                name=c.name,
                timezone=c.timezone,
                created_at=c.created_at,
                users_count=sum(1 for u in users if u.company_id == c.id),
                teams_count=sum(1 for t in teams if t.company_id == c.id),
                meetings_count=sum(1 for m in meetings if m.company_id == c.id),
                active_calls=sum(
                    1 for cs in calls if cs.company_id == c.id and cs.ended_at is None
                ),
                chat_messages=sum(1 for ch in chats if ch.company_id == c.id),
                disabled_features_count=sum(1 for f in company_flags if f.company_id == c.id),
            )
        )

    return PlatformStatsRead(
        total_companies=len(companies),
        total_users=len(users),
        active_users=sum(1 for u in users if u.is_active),
        total_teams=len(teams),
        total_meetings=len(meetings),
        active_meetings=sum(1 for m in meetings if m.status == "active"),
        active_calls=sum(1 for cs in calls if cs.ended_at is None),
        total_calls=len(calls),
        total_chat_messages=len(chats),
        pending_contacts=sum(1 for ct in contacts if ct.status in ("new", "in_review")),
        total_contacts=len(contacts),
        media_provider=get_active_media_provider_name(),
        companies=summaries,
    )

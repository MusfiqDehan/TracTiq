import uuid
from datetime import UTC, datetime
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.errors import AppError
from app.core.security import (
    create_access_token,
    create_refresh_token,
    decode_token,
    hash_password,
    verify_password,
)
from app.modules.admin.flags import (
    ensure_company_feature_flags,
    get_effective_feature_flags,
    is_feature_enabled,
)
from app.modules.auth.models import CompanyInvite, User
from app.modules.auth.schemas import (
    AuthPublicConfig,
    AuthRegisterInviteRequest,
    AuthRegisterRequest,
    AuthTokenBundle,
    InvitePreviewRead,
    SeededUserSummary,
    TeamSummary,
    UserProfile,
)
from app.modules.comms.providers.registry import get_active_media_provider_name
from app.modules.companies.models import Company
from app.modules.teams.models import Membership, Team


async def get_public_auth_config(db: AsyncSession) -> AuthPublicConfig:
    """Return non-sensitive auth/platform flags for public login/register pages."""
    settings = get_settings()
    self_reg = await is_feature_enabled(db, feature_key="self_registration", company_id=None)
    return AuthPublicConfig(
        demo_mode_enabled=settings.DEMO_USER_SWITCHER_ENABLED,
        self_registration_enabled=self_reg,
        media_provider=get_active_media_provider_name(),
    )


async def list_seeded_users(db: AsyncSession) -> list[SeededUserSummary]:
    """List demo/seeded users for the dev switcher (when DEMO_USER_SWITCHER_ENABLED)."""
    settings = get_settings()
    if not settings.DEMO_USER_SWITCHER_ENABLED:
        return []

    users = (
        await db.execute(select(User).where(User.is_active.is_(True)).order_by(User.id))
    ).scalars().all()
    teams = (await db.execute(select(Team).order_by(Team.id))).scalars().all()
    memberships = (await db.execute(select(Membership))).scalars().all()

    teams_by_company: dict[str, list[str]] = {}
    for t in teams:
        teams_by_company.setdefault(t.company_id, []).append(t.id)

    member_map: dict[str, list[str]] = {}
    for m in memberships:
        member_map.setdefault(m.user_id, []).append(m.team_id)

    result: list[SeededUserSummary] = []
    for u in users:
        team_ids = (
            list(teams_by_company.get(u.company_id, []))
            if u.role == "admin"
            else sorted(member_map.get(u.id, []))
        )
        result.append(
            SeededUserSummary(
                id=u.id,
                name=u.name,
                email=u.email,
                role=u.role,
                company_id=u.company_id,
                team_ids=team_ids,
                is_super_admin=u.is_super_admin,
            )
        )
    return result


async def build_user_profile(db: AsyncSession, user: User) -> UserProfile:
    """Build UserProfile containing accessible teams and effective feature flags."""
    company = (
        await db.execute(select(Company).where(Company.id == user.company_id))
    ).scalar_one()

    if user.role == "admin":
        teams_stmt = (
            select(Team)
            .where(Team.company_id == user.company_id)
            .order_by(Team.id)
        )
    else:
        teams_stmt = (
            select(Team)
            .join(Membership, Membership.team_id == Team.id)
            .where(
                Team.company_id == user.company_id,
                Membership.user_id == user.id,
            )
            .order_by(Team.id)
        )
    teams = (await db.execute(teams_stmt)).scalars().all()
    features = await get_effective_feature_flags(db, user.company_id)

    return UserProfile(
        id=user.id,
        name=user.name,
        email=user.email,
        role=user.role,
        is_super_admin=user.is_super_admin,
        is_active=user.is_active,
        company_id=user.company_id,
        company_name=company.name,
        company_timezone=company.timezone,
        teams=[
            TeamSummary(id=t.id, name=t.name, company_id=t.company_id) for t in teams
        ],
        features=features,
    )


async def _mint_bundle(db: AsyncSession, user: User) -> AuthTokenBundle:
    if not user.is_active:
        raise AppError(403, "ACCOUNT_DISABLED", "This account has been deactivated.")
    settings = get_settings()
    access_token = create_access_token(
        user.id,
        user.role,
        user.company_id,
        is_super_admin=user.is_super_admin,
    )
    refresh_token = create_refresh_token(
        user.id,
        user.role,
        user.company_id,
        is_super_admin=user.is_super_admin,
    )
    profile = await build_user_profile(db, user)
    return AuthTokenBundle(
        access_token=access_token,
        refresh_token=refresh_token,
        expires_in=settings.ACCESS_TOKEN_EXPIRE_MINUTES * 60,
        user=profile,
    )


async def issue_tokens_for_user(
    db: AsyncSession,
    *,
    user_id: str | None = None,
    email: str | None = None,
    require_demo_mode: bool = True,
) -> AuthTokenBundle:
    """Authenticate a demo/seeded user by user_id or email and issue JWT tokens."""
    settings = get_settings()
    if require_demo_mode and not settings.DEMO_USER_SWITCHER_ENABLED:
        raise AppError(
            403,
            "DEMO_SWITCH_DISABLED",
            "Passwordless user switching is disabled in this environment.",
        )

    if not user_id and not email:
        raise AppError(
            422,
            "VALIDATION_ERROR",
            "Either user_id or email must be provided.",
            [{"field": "user_id", "message": "Provide user_id or email"}],
        )

    if user_id:
        stmt = select(User).where(User.id == user_id)
    else:
        stmt = select(User).where(func.lower(User.email) == str(email).strip().lower())

    user = (await db.execute(stmt)).scalar_one_or_none()
    if user is None:
        raise AppError(401, "UNAUTHORIZED", "User credentials not found.")
    return await _mint_bundle(db, user)


async def authenticate_with_password(
    db: AsyncSession,
    *,
    email: str | None,
    password: str | None,
    user_id: str | None = None,
) -> AuthTokenBundle:
    """Authenticate via email + Argon2 password (with dev/demo fallback when password omitted)."""
    if password is not None:
        if not email:
            raise AppError(
                422,
                "VALIDATION_ERROR",
                "Email is required when signing in with a password.",
                [{"field": "email", "message": "Email is required"}],
            )
        normalized_email = email.strip().lower()
        user = (
            await db.execute(select(User).where(func.lower(User.email) == normalized_email))
        ).scalar_one_or_none()
        if user is None or not verify_password(password, user.password_hash):
            raise AppError(401, "INVALID_CREDENTIALS", "Invalid email or password.")
        return await _mint_bundle(db, user)

    # Backwards-compatible demo switcher fallback when password is omitted in dev/test
    return await issue_tokens_for_user(
        db,
        user_id=user_id,
        email=email,
        require_demo_mode=True,
    )


async def register_company_and_admin(
    db: AsyncSession,
    body: AuthRegisterRequest,
) -> AuthTokenBundle:
    """Multi-tenant self-registration: create a new Company, default Team, and Admin user."""
    reg_enabled = await is_feature_enabled(db, feature_key="self_registration", company_id=None)
    if not reg_enabled:
        raise AppError(
            403,
            "FEATURE_DISABLED",
            "Public self-registration is currently disabled by the platform administrator.",
        )

    try:
        ZoneInfo(body.timezone)
    except ZoneInfoNotFoundError as exc:
        raise AppError(
            422,
            "VALIDATION_ERROR",
            "Invalid IANA timezone identifier.",
            [{"field": "timezone", "message": f"Unknown timezone: {body.timezone}"}],
        ) from exc

    existing = (
        await db.execute(select(User).where(func.lower(User.email) == body.email))
    ).scalar_one_or_none()
    if existing is not None:
        raise AppError(
            409,
            "EMAIL_ALREADY_REGISTERED",
            "An account with this email address already exists.",
            [{"field": "email", "message": "Email already in use"}],
        )

    now = datetime.now(UTC)
    company_id = f"co_{uuid.uuid4().hex[:10]}"
    team_id = f"team_{uuid.uuid4().hex[:10]}"
    user_id = f"usr_{uuid.uuid4().hex[:10]}"

    company = Company(
        id=company_id,
        name=body.company_name.strip(),
        timezone=body.timezone.strip(),
        created_at=now,
    )
    team = Team(
        id=team_id,
        company_id=company_id,
        name=body.initial_team_name.strip(),
    )
    user = User(
        id=user_id,
        company_id=company_id,
        name=body.name.strip(),
        email=body.email,
        role="admin",
        password_hash=hash_password(body.password),
        is_super_admin=False,
        is_active=True,
        created_at=now,
    )
    membership = Membership(
        company_id=company_id,
        user_id=user_id,
        team_id=team_id,
    )

    db.add(company)
    await db.flush()
    db.add_all([team, user])
    await db.flush()
    db.add(membership)
    await db.flush()
    await ensure_company_feature_flags(db, company_id, actor_id=user_id)
    await db.commit()
    return await _mint_bundle(db, user)


async def preview_invite(db: AsyncSession, code: str) -> InvitePreviewRead:
    """Return public metadata & validity for a company invite link."""
    invite = (
        await db.execute(select(CompanyInvite).where(CompanyInvite.code == code.strip()))
    ).scalar_one_or_none()
    if invite is None:
        raise AppError(404, "INVITE_NOT_FOUND", "Invite code not found.")

    company = (
        await db.execute(select(Company).where(Company.id == invite.company_id))
    ).scalar_one()
    team_name: str | None = None
    if invite.team_id:
        team = (
            await db.execute(select(Team).where(Team.id == invite.team_id))
        ).scalar_one_or_none()
        if team is not None:
            team_name = team.name

    now = datetime.now(UTC)
    invites_enabled = await is_feature_enabled(
        db, feature_key="team_invites", company_id=invite.company_id
    )
    valid = True
    reason: str | None = None
    if not invites_enabled:
        valid = False
        reason = "Team invites are currently disabled for this workspace."
    elif invite.revoked_at is not None:
        valid = False
        reason = "This invite link has been revoked."
    elif invite.expires_at <= now:
        valid = False
        reason = "This invite link has expired."
    elif invite.use_count >= invite.max_uses:
        valid = False
        reason = "This invite link has reached its maximum number of uses."

    return InvitePreviewRead(
        code=invite.code,
        company_id=company.id,
        company_name=company.name,
        team_id=invite.team_id,
        team_name=team_name,
        role=invite.role,
        email_hint=invite.email,
        expires_at=invite.expires_at,
        valid=valid,
        reason=reason,
    )


async def register_with_invite(
    db: AsyncSession,
    body: AuthRegisterInviteRequest,
) -> AuthTokenBundle:
    """Register a user into an existing company & team via a valid invite code."""
    invite = (
        await db.execute(
            select(CompanyInvite)
            .where(CompanyInvite.code == body.code.strip())
            .with_for_update()
        )
    ).scalar_one_or_none()
    if invite is None:
        raise AppError(404, "INVITE_NOT_FOUND", "Invite code not found.")

    invites_enabled = await is_feature_enabled(
        db, feature_key="team_invites", company_id=invite.company_id
    )
    if not invites_enabled:
        raise AppError(
            403,
            "FEATURE_DISABLED",
            "Team invites are currently disabled for this workspace.",
        )

    now = datetime.now(UTC)
    if invite.revoked_at is not None:
        raise AppError(410, "INVITE_REVOKED", "This invite link has been revoked.")
    if invite.expires_at <= now:
        raise AppError(410, "INVITE_EXPIRED", "This invite link has expired.")
    if invite.use_count >= invite.max_uses:
        raise AppError(410, "INVITE_EXHAUSTED", "This invite link has reached its usage limit.")
    if invite.email and invite.email.strip().lower() != body.email:
        raise AppError(
            403,
            "INVITE_EMAIL_MISMATCH",
            "This invite link is restricted to a different email address.",
        )

    existing = (
        await db.execute(select(User).where(func.lower(User.email) == body.email))
    ).scalar_one_or_none()
    if existing is not None:
        raise AppError(
            409,
            "EMAIL_ALREADY_REGISTERED",
            "An account with this email address already exists.",
            [{"field": "email", "message": "Email already in use"}],
        )

    user_id = f"usr_{uuid.uuid4().hex[:10]}"
    user = User(
        id=user_id,
        company_id=invite.company_id,
        name=body.name.strip(),
        email=body.email,
        role=invite.role,
        password_hash=hash_password(body.password),
        is_super_admin=False,
        is_active=True,
        created_at=now,
    )
    db.add(user)
    await db.flush()

    target_team_id = invite.team_id
    if target_team_id is None:
        first_team = (
            await db.execute(
                select(Team).where(Team.company_id == invite.company_id).order_by(Team.id).limit(1)
            )
        ).scalar_one_or_none()
        if first_team is not None:
            target_team_id = first_team.id

    if target_team_id is not None:
        db.add(
            Membership(
                company_id=invite.company_id,
                user_id=user_id,
                team_id=target_team_id,
            )
        )

    invite.use_count += 1
    await db.commit()
    return await _mint_bundle(db, user)


async def refresh_user_tokens(db: AsyncSession, refresh_token: str) -> AuthTokenBundle:
    """Validate a refresh token and mint a fresh access + refresh token pair."""
    payload = decode_token(refresh_token, expected_type="refresh")
    user_id = str(payload["sub"])
    user = (await db.execute(select(User).where(User.id == user_id))).scalar_one_or_none()
    if user is None:
        raise AppError(401, "UNAUTHORIZED", "User credentials not found.")
    return await _mint_bundle(db, user)

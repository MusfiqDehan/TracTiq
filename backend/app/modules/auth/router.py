from fastapi import APIRouter, Request, Response

from app.core.deps import CurrentUserDep, DBDep
from app.core.responses import ApiResponse, make_response
from app.modules.auth.schemas import (
    AuthLoginRequest,
    AuthPublicConfig,
    AuthRefreshRequest,
    AuthRegisterInviteRequest,
    AuthRegisterRequest,
    AuthSwitchRequest,
    AuthTokenBundle,
    InvitePreviewRead,
    SeededUserSummary,
    UserProfile,
)
from app.modules.auth.service import (
    authenticate_with_password,
    build_user_profile,
    get_public_auth_config,
    issue_tokens_for_user,
    list_seeded_users,
    preview_invite,
    refresh_user_tokens,
    register_company_and_admin,
    register_with_invite,
)

router = APIRouter(prefix="/api/auth", tags=["auth"])


@router.get("/config")
async def get_auth_config(
    request: Request,
    db: DBDep,
) -> ApiResponse[AuthPublicConfig]:
    """Return public authentication capabilities (demo mode, self-registration, media provider)."""
    cfg = await get_public_auth_config(db)
    return make_response(cfg, request)


@router.get("/users")
async def get_seeded_users(
    request: Request,
    db: DBDep,
) -> ApiResponse[list[SeededUserSummary]]:
    """List seeded demo users (empty when DEMO_USER_SWITCHER_ENABLED=false)."""
    users = await list_seeded_users(db)
    return make_response(users, request)


@router.post("/switch")
async def switch_user(
    body: AuthSwitchRequest,
    request: Request,
    db: DBDep,
) -> ApiResponse[AuthTokenBundle]:
    """Mint JWT access and refresh tokens for a seeded demo user."""
    bundle = await issue_tokens_for_user(db, user_id=body.user_id, email=body.email)
    return make_response(bundle, request)


@router.post("/login")
async def login_user(
    body: AuthLoginRequest,
    request: Request,
    db: DBDep,
) -> ApiResponse[AuthTokenBundle]:
    """Authenticate via email + password (or dev demo switch when password omitted)."""
    bundle = await authenticate_with_password(
        db,
        email=body.email,
        password=body.password,
        user_id=body.user_id,
    )
    return make_response(bundle, request)


@router.post("/register", status_code=201)
async def register_user(
    body: AuthRegisterRequest,
    request: Request,
    db: DBDep,
) -> ApiResponse[AuthTokenBundle]:
    """Create a new multi-tenant Company, default Team, and Company Admin account."""
    bundle = await register_company_and_admin(db, body)
    return make_response(bundle, request)


@router.get("/invites/{code}")
async def get_invite_preview(
    code: str,
    request: Request,
    db: DBDep,
) -> ApiResponse[InvitePreviewRead]:
    """Preview an invite link's company, team, role, and validity before registration."""
    info = await preview_invite(db, code)
    return make_response(info, request)


@router.post("/register-invite", status_code=201)
async def register_via_invite(
    body: AuthRegisterInviteRequest,
    request: Request,
    db: DBDep,
) -> ApiResponse[AuthTokenBundle]:
    """Join an existing company workspace using an invite code."""
    bundle = await register_with_invite(db, body)
    return make_response(bundle, request)


@router.post("/refresh")
async def refresh_token(
    body: AuthRefreshRequest,
    request: Request,
    db: DBDep,
) -> ApiResponse[AuthTokenBundle]:
    """Exchange a valid refresh token for fresh JWT access and refresh tokens."""
    bundle = await refresh_user_tokens(db, body.refresh_token)
    return make_response(bundle, request)


@router.post("/logout")
async def logout_user(
    request: Request,
    response: Response,
) -> ApiResponse[dict[str, bool]]:
    """Clear auth cookies and acknowledge logout."""
    response.delete_cookie("tractiq_access_token")
    return make_response({"logged_out": True}, request)


@router.get("/me")
async def get_me(
    request: Request,
    user: CurrentUserDep,
    db: DBDep,
) -> ApiResponse[UserProfile]:
    """Return the authenticated user's profile, role, teams, and effective feature flags."""
    profile = await build_user_profile(db, user)
    return make_response(profile, request)

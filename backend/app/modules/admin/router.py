from typing import Annotated

from fastapi import APIRouter, Depends, Query, Request

from app.core.deps import CompanyAdminDep, DBDep, SuperAdminDep, require_feature
from app.core.responses import ApiResponse, make_response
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
    FeatureFlagToggleRequest,
    MediaProviderRead,
    MediaProviderUpdateRequest,
    PlatformFeatureFlagRead,
    PlatformStatsRead,
)
from app.modules.admin.service import (
    compute_company_stats,
    compute_platform_stats,
    create_company_invite,
    create_company_team,
    list_company_feature_flags,
    list_company_invites,
    list_company_teams,
    list_company_users,
    list_platform_feature_flags,
    rename_company_team,
    revoke_company_invite,
    toggle_company_feature_flag,
    toggle_platform_feature_flag,
    update_company_user,
)
from app.modules.comms.providers.registry import set_active_media_provider_name
from app.modules.comms.service import (
    broadcast_company_feature_flags,
    broadcast_platform_feature_flag_change,
    enforce_media_flag_revocation,
)
from app.modules.contact.schemas import ContactSubmissionRead, ContactUpdateRequest
from app.modules.contact.service import list_contact_submissions, update_contact_submission

router = APIRouter(prefix="/api/admin", tags=["admin"])


# ---------------------------------------------------------------------------
# Company Admin Endpoints (role == 'admin' or is_super_admin)
# ---------------------------------------------------------------------------


@router.get("/company/stats")
async def get_company_stats(
    request: Request,
    admin: CompanyAdminDep,
    db: DBDep,
) -> ApiResponse[CompanyStatsRead]:
    """Return company-wide EOS health and realtime communications statistics."""
    stats = await compute_company_stats(db, admin.company_id)
    return make_response(stats, request)


@router.get("/company/features")
async def get_company_features(
    request: Request,
    admin: CompanyAdminDep,
    db: DBDep,
) -> ApiResponse[list[CompanyFeatureFlagRead]]:
    """List all company-scoped feature flags with global & effective states."""
    flags = await list_company_feature_flags(db, admin.company_id)
    return make_response(flags, request)


@router.patch("/company/features/{feature_key}")
async def patch_company_feature(
    feature_key: str,
    body: FeatureFlagToggleRequest,
    request: Request,
    admin: CompanyAdminDep,
    db: DBDep,
) -> ApiResponse[CompanyFeatureFlagRead]:
    """Enable or disable a feature for the admin's company with live enforcement."""
    flag, effective = await toggle_company_feature_flag(
        db,
        company_id=admin.company_id,
        feature_key=feature_key,
        enabled=body.enabled,
        actor_id=admin.id,
    )
    await broadcast_company_feature_flags(admin.company_id, effective)
    if not flag.effective_enabled and feature_key in ("realtime_audio_video", "screen_share"):
        await enforce_media_flag_revocation(
            db,
            feature_key=feature_key,
            company_id=admin.company_id,
        )
    return make_response(flag, request)


@router.get("/company/teams")
async def get_company_teams(
    request: Request,
    admin: CompanyAdminDep,
    db: DBDep,
) -> ApiResponse[list[AdminTeamRead]]:
    teams = await list_company_teams(db, admin.company_id)
    return make_response(teams, request)


@router.post("/company/teams", status_code=201)
async def post_company_team(
    body: AdminTeamCreateRequest,
    request: Request,
    admin: CompanyAdminDep,
    db: DBDep,
) -> ApiResponse[AdminTeamRead]:
    team = await create_company_team(
        db, company_id=admin.company_id, actor_id=admin.id, body=body
    )
    return make_response(team, request)


@router.patch("/company/teams/{team_id}")
async def patch_company_team(
    team_id: str,
    body: AdminTeamUpdateRequest,
    request: Request,
    admin: CompanyAdminDep,
    db: DBDep,
) -> ApiResponse[AdminTeamRead]:
    team = await rename_company_team(
        db, company_id=admin.company_id, team_id=team_id, body=body
    )
    return make_response(team, request)


@router.get("/company/users")
async def get_company_users(
    request: Request,
    admin: CompanyAdminDep,
    db: DBDep,
) -> ApiResponse[list[AdminUserRead]]:
    users = await list_company_users(db, admin.company_id)
    return make_response(users, request)


@router.patch("/company/users/{user_id}")
async def patch_company_user(
    user_id: str,
    body: AdminUserUpdateRequest,
    request: Request,
    admin: CompanyAdminDep,
    db: DBDep,
) -> ApiResponse[AdminUserRead]:
    updated = await update_company_user(
        db, company_id=admin.company_id, user_id=user_id, body=body
    )
    return make_response(updated, request)


@router.get("/company/invites")
async def get_company_invites(
    request: Request,
    admin: CompanyAdminDep,
    db: DBDep,
) -> ApiResponse[list[CompanyInviteRead]]:
    invites = await list_company_invites(db, admin.company_id)
    return make_response(invites, request)


@router.post(
    "/company/invites",
    status_code=201,
    dependencies=[Depends(require_feature("team_invites"))],
)
async def post_company_invite(
    body: CompanyInviteCreateRequest,
    request: Request,
    admin: CompanyAdminDep,
    db: DBDep,
) -> ApiResponse[CompanyInviteRead]:
    invite = await create_company_invite(
        db, company_id=admin.company_id, actor_id=admin.id, body=body
    )
    return make_response(invite, request)


@router.delete("/company/invites/{invite_id}")
async def delete_company_invite(
    invite_id: str,
    request: Request,
    admin: CompanyAdminDep,
    db: DBDep,
) -> ApiResponse[dict[str, bool]]:
    await revoke_company_invite(db, company_id=admin.company_id, invite_id=invite_id)
    return make_response({"revoked": True}, request)


# ---------------------------------------------------------------------------
# Platform Super-Admin Endpoints (is_super_admin == True)
# ---------------------------------------------------------------------------


@router.get("/platform/stats")
async def get_platform_stats(
    request: Request,
    _super_admin: SuperAdminDep,
    db: DBDep,
) -> ApiResponse[PlatformStatsRead]:
    """Return cross-company platform telemetry and company directory."""
    stats = await compute_platform_stats(db)
    return make_response(stats, request)


@router.get("/platform/features")
async def get_platform_features(
    request: Request,
    _super_admin: SuperAdminDep,
    db: DBDep,
) -> ApiResponse[list[PlatformFeatureFlagRead]]:
    """List global platform kill-switches."""
    flags = await list_platform_feature_flags(db)
    return make_response(flags, request)


@router.patch("/platform/features/{feature_key}")
async def patch_platform_feature(
    feature_key: str,
    body: FeatureFlagToggleRequest,
    request: Request,
    super_admin: SuperAdminDep,
    db: DBDep,
) -> ApiResponse[PlatformFeatureFlagRead]:
    """Toggle a global platform feature flag across all companies."""
    flag = await toggle_platform_feature_flag(
        db,
        feature_key=feature_key,
        enabled=body.enabled,
        actor_id=super_admin.id,
    )
    await broadcast_platform_feature_flag_change(feature_key, body.enabled)
    if not body.enabled and feature_key in ("realtime_audio_video", "screen_share"):
        await enforce_media_flag_revocation(
            db,
            feature_key=feature_key,
            company_id=None,
        )
    return make_response(flag, request)


@router.get("/platform/contacts")
async def get_platform_contacts(
    request: Request,
    _super_admin: SuperAdminDep,
    db: DBDep,
    status: Annotated[str | None, Query()] = None,
) -> ApiResponse[list[ContactSubmissionRead]]:
    """List public /contact inquiries for Super-Admin triage."""
    items = await list_contact_submissions(db, status_filter=status)
    return make_response(items, request)


@router.patch("/platform/contacts/{submission_id}")
async def patch_platform_contact(
    submission_id: str,
    body: ContactUpdateRequest,
    request: Request,
    _super_admin: SuperAdminDep,
    db: DBDep,
) -> ApiResponse[ContactSubmissionRead]:
    """Update status and internal admin notes on a contact inquiry."""
    item = await update_contact_submission(db, submission_id=submission_id, body=body)
    return make_response(item, request)


@router.patch("/platform/media-provider")
async def patch_platform_media_provider(
    body: MediaProviderUpdateRequest,
    request: Request,
    _super_admin: SuperAdminDep,
) -> ApiResponse[MediaProviderRead]:
    """Switch the active realtime media provider live (local_webrtc, livekit, cloudflare_realtime)."""
    active = set_active_media_provider_name(body.provider)
    return make_response(MediaProviderRead(provider=active), request)

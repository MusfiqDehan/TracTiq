import pytest
from httpx2 import AsyncClient

from tests.conftest import auth_headers


@pytest.mark.asyncio
async def test_two_tier_feature_flag_enforcement_and_precedence(
    client: AsyncClient,
) -> None:
    # Non-admin cannot access company admin panel
    non_admin = await client.get("/api/admin/company/features", headers=auth_headers("u2"))
    assert non_admin.status_code == 403
    assert non_admin.json()["error"]["code"] == "ADMIN_REQUIRED"

    # Company Admin disables 'rocks' for co_1
    toggle = await client.patch(
        "/api/admin/company/features/rocks",
        json={"enabled": False},
        headers=auth_headers("u1"),
    )
    assert toggle.status_code == 200
    assert toggle.json()["data"]["company_enabled"] is False
    assert toggle.json()["data"]["effective_enabled"] is False

    # Rocks endpoint now strictly returns 403 FEATURE_DISABLED
    rocks_res = await client.get("/api/teams/team_lead/rocks", headers=auth_headers("u2"))
    assert rocks_res.status_code == 403
    assert rocks_res.json()["error"]["code"] == "FEATURE_DISABLED"

    # Re-enabling restores access
    await client.patch(
        "/api/admin/company/features/rocks",
        json={"enabled": True},
        headers=auth_headers("u1"),
    )
    rocks_ok = await client.get("/api/teams/team_lead/rocks", headers=auth_headers("u2"))
    assert rocks_ok.status_code == 200

    # Platform Super-Admin global kill switch overrides company-level enabled=True
    kill = await client.patch(
        "/api/admin/platform/features/self_registration",
        json={"enabled": False},
        headers=auth_headers("u1"),
    )
    assert kill.status_code == 200
    reg_blocked = await client.post(
        "/api/auth/register",
        json={
            "name": "Blocked User",
            "email": "blocked@example.com",
            "password": "Password123!",
            "company_name": "Blocked Corp",
        },
    )
    assert reg_blocked.status_code == 403
    assert reg_blocked.json()["error"]["code"] == "FEATURE_DISABLED"

    # Global kill on 'issues' blocks issues even though company flag is True
    await client.patch(
        "/api/admin/platform/features/issues",
        json={"enabled": False},
        headers=auth_headers("u1"),
    )
    issues_blocked = await client.get("/api/teams/team_lead/issues", headers=auth_headers("u2"))
    assert issues_blocked.status_code == 403
    assert issues_blocked.json()["error"]["code"] == "FEATURE_DISABLED"


@pytest.mark.asyncio
async def test_admin_stats_user_role_management_and_contact_inbox(
    client: AsyncClient,
) -> None:
    # 1. Company stats reflect seeded EOS metrics accurately
    stats_res = await client.get("/api/admin/company/stats", headers=auth_headers("u1"))
    assert stats_res.status_code == 200
    stats = stats_res.json()["data"]
    assert stats["company_id"] == "co_1"
    assert stats["users_total"] == 10
    assert stats["teams_total"] == 3
    assert stats["scores_evaluated"] > 0
    assert stats["media_provider"] == "local_webrtc"
    assert len(stats["per_team"]) == 3

    # Dedicated seeded Platform Super-Admin & Tenant Admin credentials work with proper scope
    plat_login = await client.post(
        "/api/auth/login",
        json={"email": "superadmin@tractiq.io", "password": "SuperAdmin!2026"},
    )
    assert plat_login.status_code == 200
    plat_token = plat_login.json()["data"]["access_token"]
    assert plat_login.json()["data"]["user"]["is_super_admin"] is True

    tenant_login = await client.post(
        "/api/auth/login",
        json={"email": "tenantadmin@acme.test", "password": "TenantAdmin!2026"},
    )
    assert tenant_login.status_code == 200
    tenant_token = tenant_login.json()["data"]["access_token"]
    assert tenant_login.json()["data"]["user"]["is_super_admin"] is False

    # Tenant Admin can access Company Admin panel, blocked from Platform Super-Admin panel
    tenant_co = await client.get(
        "/api/admin/company/stats",
        headers={"Authorization": f"Bearer {tenant_token}"},
    )
    assert tenant_co.status_code == 200
    tenant_plat = await client.get(
        "/api/admin/platform/stats",
        headers={"Authorization": f"Bearer {tenant_token}"},
    )
    assert tenant_plat.status_code == 403
    assert tenant_plat.json()["error"]["code"] == "SUPER_ADMIN_REQUIRED"

    # Platform Super-Admin can switch media provider live between local_webrtc and livekit
    sw = await client.patch(
        "/api/admin/platform/media-provider",
        json={"provider": "livekit"},
        headers={"Authorization": f"Bearer {plat_token}"},
    )
    assert sw.status_code == 200
    assert sw.json()["data"]["provider"] == "livekit"

    # 2. Last active admin cannot be demoted (verified on platform company with 1 admin)
    plat_uid = plat_login.json()["data"]["user"]["id"]
    demote_last = await client.patch(
        f"/api/admin/company/users/{plat_uid}",
        json={"role": "team_member"},
        headers={"Authorization": f"Bearer {plat_token}"},
    )
    assert demote_last.status_code == 409
    assert demote_last.json()["error"]["code"] == "LAST_ADMIN_PROTECTED"

    # 3. Promote u2 to admin, create a new team
    promote_u2 = await client.patch(
        "/api/admin/company/users/u2",
        json={"role": "admin"},
        headers=auth_headers("u1"),
    )
    assert promote_u2.status_code == 200
    assert promote_u2.json()["data"]["role"] == "admin"

    new_team = await client.post(
        "/api/admin/company/teams",
        json={"name": "Product & Engineering"},
        headers=auth_headers("u1"),
    )
    assert new_team.status_code == 201
    assert new_team.json()["data"]["name"] == "Product & Engineering"

    # 4. Public /api/contact submission -> Super-Admin triage inbox
    sub = await client.post(
        "/api/contact",
        json={
            "name": "Elena Vance",
            "email": "elena@acme-corp.io",
            "company_name": "Acme Corp",
            "team_size": "25-50",
            "topic": "enterprise",
            "message": "We want to run weekly 40-person EOS town halls with LiveKit.",
        },
    )
    assert sub.status_code == 201
    sub_id = sub.json()["data"]["id"]

    inbox = await client.get("/api/admin/platform/contacts", headers=auth_headers("u1"))
    assert inbox.status_code == 200
    rows = inbox.json()["data"]
    assert any(r["id"] == sub_id and r["status"] == "new" for r in rows)

    triage = await client.patch(
        f"/api/admin/platform/contacts/{sub_id}",
        json={"status": "in_review", "admin_notes": "Scheduled demo for Tuesday."},
        headers=auth_headers("u1"),
    )
    assert triage.status_code == 200
    assert triage.json()["data"]["status"] == "in_review"
    assert triage.json()["data"]["admin_notes"] == "Scheduled demo for Tuesday."

    plat_stats = await client.get("/api/admin/platform/stats", headers=auth_headers("u1"))
    assert plat_stats.status_code == 200
    assert plat_stats.json()["data"]["pending_contacts"] == 1

import pytest
from httpx2 import AsyncClient

from tests.conftest import auth_headers


@pytest.mark.asyncio
async def test_multi_tenant_company_registration_and_password_login(
    client: AsyncClient,
) -> None:
    # 1. Self-register a brand-new company + admin
    reg_res = await client.post(
        "/api/auth/register",
        json={
            "name": "Maya Patel",
            "email": "maya@northstar.io",
            "password": "StrongPassword!2026",
            "company_name": "Northstar Logistics",
            "timezone": "America/New_York",
            "initial_team_name": "Executive",
        },
    )
    assert reg_res.status_code == 201
    bundle = reg_res.json()["data"]
    assert bundle["user"]["email"] == "maya@northstar.io"
    assert bundle["user"]["role"] == "admin"
    assert bundle["user"]["is_super_admin"] is False
    assert bundle["user"]["company_name"] == "Northstar Logistics"
    assert len(bundle["user"]["teams"]) == 1
    assert bundle["user"]["teams"][0]["name"] == "Executive"
    assert bundle["user"]["features"]["scorecard"] is True

    # 2. Duplicate email rejected with 409
    dup_res = await client.post(
        "/api/auth/register",
        json={
            "name": "Maya Clone",
            "email": "MAYA@northstar.io",
            "password": "StrongPassword!2026",
            "company_name": "Another Co",
        },
    )
    assert dup_res.status_code == 409
    assert dup_res.json()["error"]["code"] == "EMAIL_ALREADY_REGISTERED"

    # 3. Real password login works and bad password fails
    bad_login = await client.post(
        "/api/auth/login",
        json={"email": "maya@northstar.io", "password": "WrongPassword!"},
    )
    assert bad_login.status_code == 401
    assert bad_login.json()["error"]["code"] == "INVALID_CREDENTIALS"

    good_login = await client.post(
        "/api/auth/login",
        json={"email": "maya@northstar.io", "password": "StrongPassword!2026"},
    )
    assert good_login.status_code == 200
    maya_token = good_login.json()["data"]["access_token"]

    # 4. Strict tenant isolation: Maya cannot access seeded company co_1's team_lead
    cross_tenant = await client.get(
        "/api/teams/team_lead/overview",
        headers={"Authorization": f"Bearer {maya_token}"},
    )
    assert cross_tenant.status_code == 404
    assert cross_tenant.json()["error"]["code"] == "TEAM_NOT_FOUND"

    # 5. Maya cannot access Super-Admin endpoints
    super_attempt = await client.get(
        "/api/admin/platform/stats",
        headers={"Authorization": f"Bearer {maya_token}"},
    )
    assert super_attempt.status_code == 403
    assert super_attempt.json()["error"]["code"] == "SUPER_ADMIN_REQUIRED"


@pytest.mark.asyncio
async def test_invite_creation_preview_redemption_and_revocation(
    client: AsyncClient,
) -> None:
    # Company Admin (u1) creates a team_member invite for Leadership
    inv_res = await client.post(
        "/api/admin/company/invites",
        json={
            "team_id": "team_lead",
            "role": "team_member",
            "email": "jordan@acme.example",
            "max_uses": 1,
            "expires_in_days": 5,
        },
        headers=auth_headers("u1"),
    )
    assert inv_res.status_code == 201
    invite = inv_res.json()["data"]
    code = invite["code"]

    # Public preview works without auth
    preview = await client.get(f"/api/auth/invites/{code}")
    assert preview.status_code == 200
    pdata = preview.json()["data"]
    assert pdata["valid"] is True
    assert pdata["team_id"] == "team_lead"
    assert pdata["role"] == "team_member"
    assert pdata["email_hint"] == "jordan@acme.example"

    # Email mismatch rejected
    wrong_email = await client.post(
        "/api/auth/register-invite",
        json={
            "code": code,
            "name": "Wrong Person",
            "email": "someoneelse@acme.example",
            "password": "Password123!",
        },
    )
    assert wrong_email.status_code == 403
    assert wrong_email.json()["error"]["code"] == "INVITE_EMAIL_MISMATCH"

    # Valid invite redemption succeeds
    redeemed = await client.post(
        "/api/auth/register-invite",
        json={
            "code": code,
            "name": "Jordan Lee",
            "email": "jordan@acme.example",
            "password": "Password123!",
        },
    )
    assert redeemed.status_code == 201
    rdata = redeemed.json()["data"]
    assert rdata["user"]["company_id"] == "co_1"
    assert rdata["user"]["role"] == "team_member"
    assert [t["id"] for t in rdata["user"]["teams"]] == ["team_lead"]

    # Second use fails because max_uses == 1
    exhausted = await client.post(
        "/api/auth/register-invite",
        json={
            "code": code,
            "name": "Jordan Two",
            "email": "jordan2@acme.example",
            "password": "Password123!",
        },
    )
    assert exhausted.status_code == 410
    assert exhausted.json()["error"]["code"] == "INVITE_EXHAUSTED"

    # Revoking a fresh invite prevents use
    inv2 = (
        await client.post(
            "/api/admin/company/invites",
            json={"team_id": "team_sales", "role": "observer", "max_uses": 5},
            headers=auth_headers("u1"),
        )
    ).json()["data"]
    rev = await client.delete(
        f"/api/admin/company/invites/{inv2['id']}",
        headers=auth_headers("u1"),
    )
    assert rev.status_code == 200
    prev2 = (await client.get(f"/api/auth/invites/{inv2['code']}")).json()["data"]
    assert prev2["valid"] is False

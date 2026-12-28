from datetime import UTC, datetime

from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.admin.models import (
    COMPANY_SCOPED_FEATURES,
    FEATURE_REGISTRY,
    CompanyFeatureFlag,
    PlatformFeatureFlag,
)


async def ensure_company_feature_flags(
    db: AsyncSession,
    company_id: str,
    *,
    actor_id: str | None = None,
) -> None:
    """Ensure all canonical platform and company feature flag rows exist."""
    now = datetime.now(UTC)
    platform_rows = [
        {
            "feature_key": key,
            "enabled": True,
            "description": desc,
            "updated_by": actor_id,
            "updated_at": now,
        }
        for key, (_, _, desc) in FEATURE_REGISTRY.items()
    ]
    await db.execute(
        pg_insert(PlatformFeatureFlag).values(platform_rows).on_conflict_do_nothing()
    )

    company_rows = [
        {
            "company_id": company_id,
            "feature_key": key,
            "enabled": True,
            "updated_by": actor_id,
            "updated_at": now,
        }
        for key in COMPANY_SCOPED_FEATURES
    ]
    await db.execute(
        pg_insert(CompanyFeatureFlag).values(company_rows).on_conflict_do_nothing()
    )


async def get_effective_feature_flags(
    db: AsyncSession,
    company_id: str,
) -> dict[str, bool]:
    """Compute effective feature flags = platform_enabled AND company_enabled."""
    platform_rows = (await db.execute(select(PlatformFeatureFlag))).scalars().all()
    platform_map = {row.feature_key: row.enabled for row in platform_rows}

    company_rows = (
        await db.execute(
            select(CompanyFeatureFlag).where(CompanyFeatureFlag.company_id == company_id)
        )
    ).scalars().all()
    company_map = {row.feature_key: row.enabled for row in company_rows}

    effective: dict[str, bool] = {}
    for key, (scope, _, _) in FEATURE_REGISTRY.items():
        global_on = platform_map.get(key, True)
        if scope == "platform":
            effective[key] = global_on
        else:
            company_on = company_map.get(key, True)
            effective[key] = global_on and company_on
    return effective


async def is_feature_enabled(
    db: AsyncSession,
    *,
    feature_key: str,
    company_id: str | None = None,
) -> bool:
    """Evaluate a single feature flag for a platform or company scope."""
    platform_flag = (
        await db.execute(
            select(PlatformFeatureFlag).where(PlatformFeatureFlag.feature_key == feature_key)
        )
    ).scalar_one_or_none()
    global_on = platform_flag.enabled if platform_flag is not None else True
    if not global_on:
        return False

    scope = FEATURE_REGISTRY.get(feature_key, ("company", "", ""))[0]
    if scope == "platform" or company_id is None:
        return global_on

    company_flag = (
        await db.execute(
            select(CompanyFeatureFlag).where(
                CompanyFeatureFlag.company_id == company_id,
                CompanyFeatureFlag.feature_key == feature_key,
            )
        )
    ).scalar_one_or_none()
    return company_flag.enabled if company_flag is not None else True

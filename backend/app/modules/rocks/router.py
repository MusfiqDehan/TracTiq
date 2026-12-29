from typing import Annotated

from fastapi import APIRouter, Depends, Query, Request

from app.core.deps import AuthorizedTeamDep, DBDep, require_feature
from app.core.responses import ApiResponse, make_response
from app.modules.rocks.schemas import RockRead
from app.modules.rocks.service import list_team_rocks

router = APIRouter(
    prefix="/api/teams/{team_id}/rocks",
    tags=["rocks"],
    dependencies=[Depends(require_feature("rocks"))],
)


@router.get("")
async def get_team_rocks(
    request: Request,
    ctx: AuthorizedTeamDep,
    db: DBDep,
    quarter: Annotated[str | None, Query()] = None,
) -> ApiResponse[list[RockRead]]:
    """Return read-only Rocks for the current quarter with computed status & milestones."""
    rocks = await list_team_rocks(
        db,
        company_id=ctx.company.id,
        team_id=ctx.team.id,
        tz_name=ctx.company.timezone,
        quarter=quarter,
    )
    return make_response(rocks, request)

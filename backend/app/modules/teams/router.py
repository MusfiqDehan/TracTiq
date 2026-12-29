from fastapi import APIRouter, Request

from app.core.deps import AuthorizedTeamDep, CurrentUserDep, DBDep
from app.core.responses import ApiResponse, make_response
from app.modules.auth.schemas import TeamSummary
from app.modules.teams.schemas import TeamDetailRead, TeamOverviewRead
from app.modules.teams.service import (
    get_team_detail,
    get_team_overview,
    list_accessible_teams,
)

router = APIRouter(prefix="/api/teams", tags=["teams"])


@router.get("")
async def get_teams(
    request: Request,
    user: CurrentUserDep,
    db: DBDep,
) -> ApiResponse[list[TeamSummary]]:
    """List teams accessible to the authenticated user."""
    teams = await list_accessible_teams(db, user)
    return make_response(teams, request)


@router.get("/{team_id}")
async def get_team(
    request: Request,
    ctx: AuthorizedTeamDep,
    db: DBDep,
) -> ApiResponse[TeamDetailRead]:
    """Return authorized team metadata, eligible non-observer owners, and active meeting."""
    detail = await get_team_detail(db, ctx)
    return make_response(detail, request)


@router.get("/{team_id}/overview")
async def get_overview(
    request: Request,
    ctx: AuthorizedTeamDep,
    db: DBDep,
) -> ApiResponse[TeamOverviewRead]:
    """Consolidated Team Page state (Scorecard, Unsolved Issues, To-Dos, Rocks, Meetings)."""
    overview = await get_team_overview(db, ctx)
    return make_response(overview, request)

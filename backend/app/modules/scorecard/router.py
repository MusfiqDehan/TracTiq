from datetime import date

from fastapi import APIRouter, Depends, Request, Response

from app.core.concurrency import parse_expected_version
from app.core.deps import AuthorizedTeamDep, DBDep, IfMatchHeader, TeamWriterDep, require_feature
from app.core.responses import ApiResponse, make_response
from app.modules.scorecard.schemas import ScorecardRead, ScoreCellRead, ScoreUpsertRequest
from app.modules.scorecard.service import get_team_scorecard, upsert_score

router = APIRouter(
    prefix="/api/teams/{team_id}",
    tags=["scorecard"],
    dependencies=[Depends(require_feature("scorecard"))],
)


@router.get("/scorecard")
async def read_scorecard(
    request: Request,
    ctx: AuthorizedTeamDep,
    db: DBDep,
) -> ApiResponse[ScorecardRead]:
    """Return the team's 13-week Scorecard matrix with computed cell statuses."""
    scorecard = await get_team_scorecard(
        db,
        company_id=ctx.company.id,
        team_id=ctx.team.id,
        tz_name=ctx.company.timezone,
    )
    return make_response(scorecard, request)


@router.put("/measurables/{measurable_id}/scores/{week_start}")
async def put_score(
    measurable_id: str,
    week_start: date,
    body: ScoreUpsertRequest,
    request: Request,
    response: Response,
    ctx: TeamWriterDep,
    db: DBDep,
    if_match: IfMatchHeader = None,
) -> ApiResponse[ScoreCellRead]:
    """Create or update a weekly score inline (supports optional If-Match optimistic concurrency)."""
    expected_version = parse_expected_version(if_match, body.expected_version)
    cell = await upsert_score(
        db,
        company_id=ctx.company.id,
        team_id=ctx.team.id,
        actor_id=ctx.user.id,
        tz_name=ctx.company.timezone,
        measurable_id=measurable_id,
        week_start=week_start,
        value=body.value,
        expected_version=expected_version,
    )
    if cell.version is not None:
        response.headers["ETag"] = f'W/"{cell.version}"'
    return make_response(cell, request)

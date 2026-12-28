from typing import Annotated

from fastapi import APIRouter, Depends, Query, Request, Response
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.concurrency import parse_expected_version
from app.core.deps import (
    AuthorizedTeamDep,
    DBDep,
    IfMatchHeader,
    TeamContext,
    TeamWriterDep,
    require_feature,
)
from app.core.pagination import CursorPaginationQuery
from app.core.responses import ApiResponse, make_response
from app.modules.issues.schemas import (
    IssueAddTodoRequest,
    IssueCreateRequest,
    IssueFilterParams,
    IssueRead,
    IssueSolveRequest,
    IssueUpdateRequest,
    MakeIssueRequest,
    MakeIssueResult,
)
from app.modules.issues.service import (
    add_todo_from_issue,
    create_issue,
    list_team_issues,
    make_issue_from_source,
    solve_issue,
    update_issue_priority,
)
from app.modules.todos.schemas import TodoRead

router = APIRouter(
    prefix="/api/teams/{team_id}",
    tags=["issues"],
    dependencies=[Depends(require_feature("issues"))],
)


@router.get("/issues")
async def get_issues(
    request: Request,
    filters: Annotated[IssueFilterParams, Query()],
    page: CursorPaginationQuery,
    ctx: AuthorizedTeamDep,
    db: DBDep,
) -> ApiResponse[list[IssueRead]]:
    """List unsolved Issues in strict Issue order, or cursor-paginated solved Issues."""
    items, next_cursor, has_more = await list_team_issues(
        db,
        company_id=ctx.company.id,
        team_id=ctx.team.id,
        status_filter=filters.status,
        search=filters.search,
        owner_id=filters.owner_id,
        priority=filters.priority,
        source_type=filters.source_type,
        cursor=page.cursor,
        limit=page.limit,
    )
    return make_response(items, request, next_cursor=next_cursor, has_more=has_more)


@router.post("/issues", status_code=201)
async def post_issue(
    body: IssueCreateRequest,
    request: Request,
    response: Response,
    ctx: TeamWriterDep,
    db: DBDep,
) -> ApiResponse[IssueRead]:
    """Create a new Issue owned by the creator."""
    issue = await create_issue(
        db,
        company_id=ctx.company.id,
        team_id=ctx.team.id,
        actor_id=ctx.user.id,
        payload=body,
    )
    response.headers["ETag"] = f'W/"{issue.version}"'
    return make_response(issue, request)


async def _handle_make_issue(
    body: MakeIssueRequest,
    request: Request,
    response: Response,
    ctx: TeamContext,
    db: AsyncSession,
) -> ApiResponse[MakeIssueResult]:
    result = await make_issue_from_source(
        db,
        company_id=ctx.company.id,
        team_id=ctx.team.id,
        actor_id=ctx.user.id,
        tz_name=ctx.company.timezone,
        payload=body,
    )
    response.status_code = 201 if result.created else 200
    response.headers["ETag"] = f'W/"{result.issue.version}"'
    return make_response(result, request)


@router.post("/issues/make-issue")
async def post_make_issue(
    body: MakeIssueRequest,
    request: Request,
    response: Response,
    ctx: TeamWriterDep,
    db: DBDep,
) -> ApiResponse[MakeIssueResult]:
    """Concurrency-safe Make it an Issue from off-track Measurable+week, Rock, or overdue To-Do."""
    return await _handle_make_issue(body, request, response, ctx, db)


@router.post("/scorecard/make-issue")
async def post_scorecard_make_issue(
    body: MakeIssueRequest,
    request: Request,
    response: Response,
    ctx: TeamWriterDep,
    db: DBDep,
) -> ApiResponse[MakeIssueResult]:
    """Concurrency-safe Make it an Issue from off-track Measurable+week, Rock, or overdue To-Do."""
    return await _handle_make_issue(body, request, response, ctx, db)


@router.patch("/issues/{issue_id}")
async def patch_issue(
    issue_id: str,
    body: IssueUpdateRequest,
    request: Request,
    response: Response,
    ctx: TeamWriterDep,
    db: DBDep,
    if_match: IfMatchHeader = None,
) -> ApiResponse[IssueRead]:
    """Update Issue priority with optional If-Match optimistic concurrency."""
    expected_version = parse_expected_version(if_match, body.expected_version)
    issue = await update_issue_priority(
        db,
        company_id=ctx.company.id,
        team_id=ctx.team.id,
        actor_id=ctx.user.id,
        issue_id=issue_id,
        priority=body.priority,
        expected_version=expected_version,
    )
    response.headers["ETag"] = f'W/"{issue.version}"'
    return make_response(issue, request)


@router.post("/issues/{issue_id}/solve")
async def post_solve_issue(
    issue_id: str,
    body: IssueSolveRequest,
    request: Request,
    response: Response,
    ctx: TeamWriterDep,
    db: DBDep,
) -> ApiResponse[IssueRead]:
    """Solve an Issue with a required resolution note."""
    issue = await solve_issue(
        db,
        company_id=ctx.company.id,
        team_id=ctx.team.id,
        actor_id=ctx.user.id,
        issue_id=issue_id,
        resolution_note=body.resolution_note,
    )
    response.headers["ETag"] = f'W/"{issue.version}"'
    return make_response(issue, request)


@router.post("/issues/{issue_id}/todos", status_code=201)
async def post_issue_todo(
    issue_id: str,
    body: IssueAddTodoRequest,
    request: Request,
    ctx: TeamWriterDep,
    db: DBDep,
) -> ApiResponse[TodoRead]:
    """Add a 7-day To-Do linked to a source Issue."""
    todo = await add_todo_from_issue(
        db,
        company_id=ctx.company.id,
        team_id=ctx.team.id,
        actor_id=ctx.user.id,
        tz_name=ctx.company.timezone,
        issue_id=issue_id,
        payload=body,
    )
    return make_response(todo, request)

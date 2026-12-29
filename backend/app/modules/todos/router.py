from typing import Annotated

from fastapi import APIRouter, Depends, Query, Request

from app.core.deps import AuthorizedTeamDep, DBDep, TeamWriterDep, require_feature
from app.core.pagination import CursorPaginationQuery
from app.core.responses import ApiResponse, make_response
from app.modules.todos.schemas import (
    TodoFilterParams,
    TodoRead,
    TodosListResponse,
    TodoToggleRequest,
)
from app.modules.todos.service import list_team_todos, toggle_todo_done

router = APIRouter(
    prefix="/api/teams/{team_id}/todos",
    tags=["todos"],
    dependencies=[Depends(require_feature("todos"))],
)


@router.get("")
async def get_todos(
    request: Request,
    filters: Annotated[TodoFilterParams, Query()],
    page: CursorPaginationQuery,
    ctx: AuthorizedTeamDep,
    db: DBDep,
) -> ApiResponse[TodosListResponse]:
    """Return team To-Dos with overdue flags, last closed week completion rate, and pagination."""
    payload, next_cursor, has_more = await list_team_todos(
        db,
        company_id=ctx.company.id,
        team_id=ctx.team.id,
        tz_name=ctx.company.timezone,
        status_filter=filters.status,
        owner_id=filters.owner_id,
        search=filters.search,
        cursor=page.cursor,
        limit=page.limit,
    )
    return make_response(payload, request, next_cursor=next_cursor, has_more=has_more)


@router.patch("/{todo_id}")
async def patch_todo(
    todo_id: str,
    body: TodoToggleRequest,
    request: Request,
    ctx: TeamWriterDep,
    db: DBDep,
) -> ApiResponse[TodoRead]:
    """Mark a To-Do done or undo completion."""
    todo = await toggle_todo_done(
        db,
        company_id=ctx.company.id,
        team_id=ctx.team.id,
        actor_id=ctx.user.id,
        tz_name=ctx.company.timezone,
        todo_id=todo_id,
        done=body.done,
    )
    return make_response(todo, request)

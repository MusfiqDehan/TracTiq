from typing import Annotated

from fastapi import APIRouter, Query, Request

from app.core.deps import AuthorizedTeamDep, DBDep
from app.core.pagination import AuditCursorPaginationQuery
from app.core.responses import ApiResponse, make_response
from app.modules.audit.schemas import AuditLogFilterParams, AuditLogRead
from app.modules.audit.service import list_audit_logs

router = APIRouter(prefix="/api/teams/{team_id}/audit-logs", tags=["audit"])


@router.get("")
async def get_audit_logs(
    request: Request,
    filters: Annotated[AuditLogFilterParams, Query()],
    page: AuditCursorPaginationQuery,
    ctx: AuthorizedTeamDep,
    db: DBDep,
) -> ApiResponse[list[AuditLogRead]]:
    """List team audit trail entries with cursor pagination and filters."""
    items, next_cursor, has_more = await list_audit_logs(
        db,
        company_id=ctx.company.id,
        team_id=ctx.team.id,
        entity_type=filters.entity_type,
        actor_id=filters.actor_id,
        action=filters.action,
        cursor=page.cursor,
        limit=page.limit,
    )
    return make_response(items, request, next_cursor=next_cursor, has_more=has_more)

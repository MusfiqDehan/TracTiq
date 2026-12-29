from fastapi import APIRouter, Request

from app.core.deps import DBDep
from app.core.responses import ApiResponse, make_response
from app.modules.contact.schemas import ContactSubmitRequest, ContactSubmitResponse
from app.modules.contact.service import create_contact_submission

router = APIRouter(prefix="/api/contact", tags=["contact"])


@router.post("", status_code=201)
async def submit_contact_form(
    body: ContactSubmitRequest,
    request: Request,
    db: DBDep,
) -> ApiResponse[ContactSubmitResponse]:
    """Public contact and demo inquiry submission routed to the Super-Admin inbox."""
    client_ip = request.client.host if request.client else "unknown"
    result = await create_contact_submission(db, body, client_ip=client_ip)
    return make_response(result, request)

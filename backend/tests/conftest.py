import asyncio
from collections.abc import AsyncGenerator
from contextlib import asynccontextmanager
from typing import Any

import pytest
from httpx2 import ASGITransport, AsyncClient
from starlette.types import Receive, Scope, Send

from app.core.database import dispose_engines, get_sync_session_factory
from app.core.events import event_bus
from app.core.security import create_access_token
from app.db.seed import seed_database
from app.main import app
from app.modules.comms.providers.registry import set_active_media_provider_name
from app.modules.meetings.realtime import realtime_hub

USER_FIXTURES = {
    "u1": ("admin", "co_1"),
    "u2": ("team_member", "co_1"),
    "u3": ("team_member", "co_1"),
    "u4": ("team_member", "co_1"),
    "u5": ("observer", "co_1"),
    "u6": ("team_member", "co_1"),
    "u7": ("observer", "co_1"),
    "u8": ("team_member", "co_1"),
    "u9": ("team_member", "co_1"),
}


def mint_jwt(user_id: str) -> str:
    role, company_id = USER_FIXTURES[user_id]
    return create_access_token(user_id=user_id, role=role, company_id=company_id)


def auth_headers(user_id: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {mint_jwt(user_id)}"}


@asynccontextmanager
async def _run_app_lifespan() -> AsyncGenerator[dict[str, Any]]:
    """Run FastAPI's lifespan inside one task so AnyIO cancel scopes enter and exit in the same task."""
    started = asyncio.Event()
    shutdown = asyncio.Event()
    state_holder: dict[str, Any] = {}
    error_holder: list[BaseException] = []

    async def _runner() -> None:
        try:
            async with app.router.lifespan_context(app) as state:
                if state:
                    state_holder.update(state)
                started.set()
                await shutdown.wait()
        except BaseException as exc:
            error_holder.append(exc)
            started.set()

    task = asyncio.create_task(_runner())
    await started.wait()
    if error_holder:
        await task
        raise error_holder[0]
    try:
        yield state_holder
    finally:
        shutdown.set()
        await task
        if error_holder:
            raise error_holder[0]


@pytest.fixture(autouse=True)
async def reset_seed_and_cleanup() -> AsyncGenerator[None]:
    """Ensure deterministic seed state before each test and dispose pools per loop."""
    set_active_media_provider_name(None)
    event_bus.subscribe_realtime(realtime_hub.handle_domain_event)
    session_factory = get_sync_session_factory()
    with session_factory() as session:
        seed_database(session, reset=True)
    yield
    set_active_media_provider_name(None)
    await dispose_engines()


@pytest.fixture
async def client() -> AsyncGenerator[AsyncClient]:
    async with _run_app_lifespan() as state:

        async def app_with_lifespan_state(
            scope: Scope, receive: Receive, send: Send
        ) -> None:
            if state:
                scope["state"] = state.copy()
            await app(scope, receive, send)

        async with AsyncClient(
            transport=ASGITransport(app=app_with_lifespan_state), base_url="http://test"
        ) as ac:
            yield ac

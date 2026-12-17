#!/bin/sh
set -e

uv run python -c "
import os, time, psycopg
url = os.environ['DATABASE_URL'].replace('postgresql+psycopg://', 'postgresql://')
for i in range(60):
    try:
        with psycopg.connect(url, connect_timeout=2):
            break
    except Exception:
        if i == 59:
            raise
        time.sleep(0.5)
"

uv run alembic upgrade head
uv run seed-db
exec uv run uvicorn app.main:app --host 0.0.0.0 --port "${PORT:-8080}"

import os
import time
from collections.abc import AsyncIterator, Callable
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from starlette.exceptions import HTTPException as StarletteHTTPException
from starlette.responses import Response
from starlette.staticfiles import StaticFiles
from starlette.types import Scope

from app import migrate
from app.bootstrap import ensure_user
from app.config import Settings
from app.db import AppContext
from app.routers import (
    aims,
    auth,
    bills,
    diary,
    habits,
    incomes,
    loans,
    money,
    projects,
    savings,
    tasks,
    today,
    work,
)
from app.security.middleware import OriginGuardMiddleware, SecurityHeadersMiddleware
from app.security.sessions import SessionCodec
from app.security.throttle import LoginThrottle


class SPAStaticFiles(StaticFiles):
    """The built frontend. Unknown paths outside /api get index.html (client-side routes)."""

    async def get_response(self, path: str, scope: Scope) -> Response:
        top = path.split(os.sep)[0]
        try:
            response = await super().get_response(path, scope)
        except StarletteHTTPException as exc:
            if exc.status_code != 404 or top in ("api", "assets"):
                raise
            response = await super().get_response("index.html", scope)
        # Files in assets/ have a content hash in their name. Everything else must be
        # checked again, or a browser would keep the old version after a deploy.
        response.headers["Cache-Control"] = (
            "public, max-age=31536000, immutable" if top == "assets" else "no-cache"
        )
        return response


def create_app(
    settings: Settings | None = None, *, clock: Callable[[], float] = time.time
) -> FastAPI:
    settings = settings or Settings()
    engine = create_engine(settings.database_url, pool_pre_ping=True)
    ctx = AppContext(
        settings=settings,
        engine=engine,
        sessionmaker=sessionmaker(engine, expire_on_commit=False),
        sessions=SessionCodec(
            settings.secret_key.get_secret_value(), max_age=settings.session_days * 86400
        ),
        throttle=LoginThrottle(clock),
        clock=clock,
    )

    @asynccontextmanager
    async def lifespan(_app: FastAPI) -> AsyncIterator[None]:
        migrate.upgrade(settings.database_url, settings.timezone)
        with ctx.sessionmaker() as db:
            ensure_user(db, settings)
            db.commit()
        yield
        engine.dispose()

    app = FastAPI(
        title="my money", lifespan=lifespan, docs_url=None, redoc_url=None, openapi_url=None
    )
    app.state.ctx = ctx

    @app.get("/healthz", include_in_schema=False)
    def healthz() -> dict[str, bool]:
        return {"ok": True}

    for module in (
        auth,
        money,
        bills,
        incomes,
        savings,
        projects,
        loans,
        tasks,
        habits,
        aims,
        diary,
        work,
        today,
    ):
        app.include_router(module.router)

    if settings.static_dir and Path(settings.static_dir, "index.html").is_file():
        app.mount("/", SPAStaticFiles(directory=settings.static_dir, html=True), name="spa")

    # The last one added runs first: the headers go on refusals too.
    app.add_middleware(OriginGuardMiddleware, allowed_origins=settings.allowed_origins)
    app.add_middleware(SecurityHeadersMiddleware, hsts=settings.cookie_secure)
    return app

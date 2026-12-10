from collections.abc import Callable, Iterator
from dataclasses import dataclass
from datetime import date, datetime
from typing import cast
from zoneinfo import ZoneInfo

from fastapi import Depends, Request
from sqlalchemy import Engine
from sqlalchemy.orm import Session, sessionmaker

from app.config import Settings
from app.security.sessions import SessionCodec
from app.security.throttle import LoginThrottle


@dataclass
class AppContext:
    """Everything a request handler needs, built once in create_app."""

    settings: Settings
    engine: Engine
    sessionmaker: sessionmaker[Session]
    sessions: SessionCodec
    throttle: LoginThrottle
    clock: Callable[[], float]

    @property
    def cookie_name(self) -> str:
        # __Host- makes the browser refuse the cookie unless it is Secure, host-only and
        # Path=/, so no other subdomain can set or shadow it.
        return "__Host-mymoney" if self.settings.cookie_secure else "mymoney"

    def today(self) -> date:
        return datetime.fromtimestamp(self.clock(), ZoneInfo(self.settings.timezone)).date()


def get_context(request: Request) -> AppContext:
    return cast(AppContext, request.app.state.ctx)


def get_db(ctx: AppContext = Depends(get_context)) -> Iterator[Session]:
    with ctx.sessionmaker() as db:
        yield db

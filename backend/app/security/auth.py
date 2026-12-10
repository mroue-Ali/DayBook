from dataclasses import replace

from fastapi import Depends, HTTPException, Request, Response, status
from sqlalchemy.orm import Session

from app.db import AppContext, get_context, get_db
from app.models import User
from app.security.sessions import SessionData

REFRESH_AFTER_SECONDS = 3600


def issue_session(response: Response, ctx: AppContext, user: User) -> None:
    data = SessionData(user_id=user.id, version=user.session_version, seen=int(ctx.clock()))
    _set_cookie(response, ctx, data)


def clear_session(response: Response, ctx: AppContext) -> None:
    response.delete_cookie(
        ctx.cookie_name,
        path="/",
        secure=ctx.settings.cookie_secure,
        httponly=True,
        samesite="strict",
    )


def _set_cookie(response: Response, ctx: AppContext, data: SessionData) -> None:
    response.set_cookie(
        ctx.cookie_name,
        ctx.sessions.dump(data),
        max_age=ctx.sessions.max_age,
        path="/",
        secure=ctx.settings.cookie_secure,
        httponly=True,
        samesite="strict",
    )


def require_user(
    request: Request,
    response: Response,
    ctx: AppContext = Depends(get_context),
    db: Session = Depends(get_db),
) -> User:
    """The signed-in user, or 401. Pushes the session's end back as the app is used."""
    token = request.cookies.get(ctx.cookie_name)
    now = ctx.clock()
    data = ctx.sessions.load(token, now=now) if token else None
    user = db.get(User, data.user_id) if data else None
    if data is None or user is None or user.session_version != data.version:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Not signed in")
    if now - data.seen >= REFRESH_AFTER_SECONDS:
        _set_cookie(response, ctx, replace(data, seen=int(now)))
    return user

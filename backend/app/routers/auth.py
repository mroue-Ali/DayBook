import logging
import math

from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.db import AppContext, get_context, get_db
from app.ledger import bad_request
from app.models import User
from app.schemas import LoginIn, MeOut, PasswordIn
from app.security.auth import clear_session, issue_session, require_user
from app.security.passwords import hash_password, verify_password

router = APIRouter(prefix="/api/auth", tags=["auth"])
logger = logging.getLogger("uvicorn.error")


def client_address(request: Request) -> str:
    # The host's nginx overwrites X-Real-IP with the real address. It only appends to
    # X-Forwarded-For, so whatever a client puts there first must not be believed.
    fallback = request.client.host if request.client else "unknown"
    return request.headers.get("x-real-ip") or fallback


@router.post("/login")
def login(
    body: LoginIn,
    request: Request,
    response: Response,
    ctx: AppContext = Depends(get_context),
    db: Session = Depends(get_db),
) -> MeOut:
    address = client_address(request)
    wait = math.ceil(ctx.throttle.retry_after(address))
    if wait > 0:
        raise HTTPException(
            status.HTTP_429_TOO_MANY_REQUESTS,
            f"Too many wrong attempts. Try again in {wait} seconds.",
            headers={"Retry-After": str(wait)},
        )
    user = db.scalar(select(User).where(User.username == body.username))
    if not verify_password(user.password_hash if user else None, body.password) or user is None:
        ctx.throttle.record_failure(address)
        logger.warning("failed sign-in from %r", address)
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Wrong username or password")
    ctx.throttle.record_success(address)
    issue_session(response, ctx, user)
    return MeOut.model_validate(user)


@router.post("/logout", status_code=status.HTTP_204_NO_CONTENT)
def logout(response: Response, ctx: AppContext = Depends(get_context)) -> None:
    clear_session(response, ctx)


@router.get("/me")
def me(user: User = Depends(require_user)) -> MeOut:
    return MeOut.model_validate(user)


@router.post("/password", status_code=status.HTTP_204_NO_CONTENT)
def change_password(
    body: PasswordIn,
    response: Response,
    ctx: AppContext = Depends(get_context),
    user: User = Depends(require_user),
    db: Session = Depends(get_db),
) -> None:
    """Also signs out every other browser."""
    if not verify_password(user.password_hash, body.current_password):
        raise bad_request("The current password is wrong")
    user.password_hash = hash_password(body.new_password)
    user.session_version += 1
    db.commit()
    issue_session(response, ctx, user)

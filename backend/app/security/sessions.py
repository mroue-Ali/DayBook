"""Stateless sessions: a signed cookie, ended by raising users.session_version."""

from dataclasses import dataclass
from typing import Any

from itsdangerous import BadSignature, URLSafeSerializer


@dataclass(frozen=True)
class SessionData:
    user_id: int
    version: int
    seen: int  # last activity (unix seconds), refreshed as the app is used


class SessionCodec:
    def __init__(self, secret_key: str, *, max_age: int) -> None:
        self._serializer = URLSafeSerializer(secret_key, salt="my-money.session")
        self.max_age = max_age

    def dump(self, data: SessionData) -> str:
        return str(self._serializer.dumps([data.user_id, data.version, data.seen]))

    def load(self, token: str, *, now: float) -> SessionData | None:
        """The session, if the signature is valid and it has not expired."""
        try:
            raw: Any = self._serializer.loads(token)
        except BadSignature:
            return None
        if not (isinstance(raw, list) and len(raw) == 3 and all(type(v) is int for v in raw)):
            return None
        data = SessionData(*raw)
        return data if now < data.seen + self.max_age else None

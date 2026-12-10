"""python -m app.cli reset-password   sets a new password for the login (asks for it)"""

import getpass
import sys

from sqlalchemy import create_engine, select
from sqlalchemy.orm import Session

from app.config import Settings
from app.models import User
from app.security.passwords import MIN_PASSWORD_LENGTH, hash_password


def reset_password() -> int:
    password = getpass.getpass("New password: ")
    if len(password) < MIN_PASSWORD_LENGTH:
        print(f"Use at least {MIN_PASSWORD_LENGTH} characters.")
        return 1
    if getpass.getpass("Again: ") != password:
        print("They don't match.")
        return 1
    with Session(create_engine(Settings().database_url)) as db:
        user = db.scalars(select(User)).one()
        user.password_hash = hash_password(password)
        user.session_version += 1
        db.commit()
        print(f"Password changed for {user.username}. Every browser is signed out.")
    return 0


if __name__ == "__main__":
    if sys.argv[1:] != ["reset-password"]:
        print(__doc__)
        sys.exit(2)
    sys.exit(reset_password())

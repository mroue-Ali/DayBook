"""The first start: creates the one user and the accounts and categories to begin with."""

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.config import Settings
from app.models import Account, AccountType, Category, CategoryKind, MoneyArea, User
from app.security.passwords import MIN_PASSWORD_LENGTH, hash_password

DEFAULT_CATEGORIES: dict[MoneyArea, dict[CategoryKind, list[str]]] = {
    MoneyArea.personal: {
        CategoryKind.income: ["Salary", "Other income"],
        CategoryKind.expense: [
            "Groceries",
            "Rent",
            "Utilities",
            "Transport",
            "Eating out",
            "Health",
            "Charity",
            "Other",
        ],
    },
    MoneyArea.business: {
        CategoryKind.income: ["Sales", "Other income"],
        CategoryKind.expense: [
            "Materials",
            "Equipment",
            "Delivery",
            "Marketing",
            "Subscriptions",
            "Other",
        ],
    },
}


class BootstrapError(RuntimeError):
    pass


def ensure_user(db: Session, settings: Settings) -> None:
    """Does nothing once a user exists, so later changes to APP_PASSWORD have no effect."""
    if db.scalar(select(User.id).limit(1)) is not None:
        return
    password = settings.app_password.get_secret_value()
    if len(password) < MIN_PASSWORD_LENGTH:
        raise BootstrapError(
            f"Set APP_PASSWORD in .env to at least {MIN_PASSWORD_LENGTH} characters. "
            "It becomes the password of the first login."
        )
    db.add(User(username=settings.app_username, password_hash=hash_password(password)))
    for area, kinds in DEFAULT_CATEGORIES.items():
        db.add(Account(area=area, name="Cash", type=AccountType.cash))
        for kind, names in kinds.items():
            db.add_all(Category(area=area, kind=kind, name=name) for name in names)

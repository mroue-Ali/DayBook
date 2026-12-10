from alembic.autogenerate import compare_metadata
from alembic.runtime.migration import MigrationContext
from fastapi import FastAPI

from app.models import Base


def test_migrations_match_the_models(app: FastAPI) -> None:
    with app.state.ctx.engine.connect() as connection:
        assert compare_metadata(MigrationContext.configure(connection), Base.metadata) == []

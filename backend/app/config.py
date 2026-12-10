"""Settings, read from the environment (see .env.example at the repo root)."""

from typing import Annotated, Any
from zoneinfo import ZoneInfo

from pydantic import Field, SecretStr, field_validator, model_validator
from pydantic_settings import BaseSettings, NoDecode, SettingsConfigDict
from sqlalchemy import URL


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=None, extra="ignore")

    # Where the app is opened in the browser. Requests that change data must come from here.
    app_url: str
    # Other allowed origins, comma-separated. Only for the Vite dev server.
    extra_origins: Annotated[list[str], NoDecode] = []

    # Signs the session cookie. Changing it signs everyone out.
    secret_key: SecretStr = Field(min_length=32)

    # The login created on the first start. Ignored once a user exists.
    app_username: str = "ali"
    app_password: SecretStr = SecretStr("")

    session_days: int = Field(default=30, ge=1)
    # Decides when "today" starts.
    timezone: str = "Asia/Beirut"

    postgres_host: str = "db"
    postgres_port: int = 5432
    postgres_db: str = "mymoney"
    postgres_user: str = "mymoney"
    postgres_password: SecretStr = SecretStr("")
    # Built from the POSTGRES_* values unless given.
    database_url: str = ""

    static_dir: str | None = None

    @field_validator("app_url")
    @classmethod
    def _no_trailing_slash(cls, value: str) -> str:
        if not value.startswith(("http://", "https://")):
            raise ValueError("APP_URL must start with http:// or https://")
        return value.rstrip("/")

    @field_validator("extra_origins", mode="before")
    @classmethod
    def _split(cls, value: Any) -> Any:
        if isinstance(value, str):
            return [o.strip().rstrip("/") for o in value.split(",") if o.strip()]
        return value

    @field_validator("timezone")
    @classmethod
    def _known_timezone(cls, value: str) -> str:
        try:
            ZoneInfo(value)
        except (KeyError, ValueError) as exc:
            raise ValueError(f"unknown timezone {value!r}") from exc
        return value

    @model_validator(mode="after")
    def _database_url(self) -> "Settings":
        if not self.database_url:
            # URL.create escapes the password, so any characters are fine in it.
            self.database_url = URL.create(
                "postgresql+psycopg",
                username=self.postgres_user,
                password=self.postgres_password.get_secret_value(),
                host=self.postgres_host,
                port=self.postgres_port,
                database=self.postgres_db,
            ).render_as_string(hide_password=False)
        return self

    @property
    def cookie_secure(self) -> bool:
        return self.app_url.startswith("https://")

    @property
    def allowed_origins(self) -> list[str]:
        return [self.app_url, *self.extra_origins]

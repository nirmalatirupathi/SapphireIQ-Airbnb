from functools import lru_cache
from typing import Literal
from sqlalchemy.engine import make_url

from pydantic import Field, SecretStr, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_prefix="AGENT_",
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    app_name: str = "AI Agent Coordination & Decision Engine"
    environment: Literal["development", "test", "production"] = "development"
    auth_mode: Literal["disabled", "oidc"] = "disabled"
    oidc_issuer: str | None = None
    oidc_audience: str | None = None
    oidc_jwks_url: str | None = None
    oidc_tenant_claim: str = "tenant_id"
    oidc_roles_claim: str = "roles"
    oidc_approver_role: str = "approver"
    llm_provider: Literal["mock", "openai"] = "mock"
    openai_api_key: SecretStr | None = None
    openai_model: str = "gpt-4o-mini"
    openai_base_url: str | None = None
    database_url: str = "sqlite:///./data/agent_platform.db"
    restore_database_url: SecretStr | None = None
    tool_timeout_seconds: float = Field(default=15, gt=0, le=60)
    workflow_timeout_seconds: int = Field(default=300, ge=1, le=3600)
    workflow_max_concurrency: int = Field(default=10, ge=1, le=100)
    search_api_key: SecretStr | None = None
    search_api_url: str = "https://api.tavily.com/search"
    weather_api_key: SecretStr | None = None
    weather_api_url: str = "https://api.weatherapi.com/v1/current.json"
    weather_geocoding_url: str = "https://geocoding-api.open-meteo.com/v1/search"
    weather_forecast_url: str = "https://api.open-meteo.com/v1/forecast"
    execution_retention_days: int = Field(default=90, ge=1, le=3650)
    conversation_retention_days: int = Field(default=90, ge=1, le=3650)
    memory_retention_days: int = Field(default=90, ge=1, le=3650)
    retention_interval_hours: int = Field(default=24, ge=1, le=168)
    retention_dry_run: bool = False
    backup_retention_days: int = Field(default=30, ge=1, le=3650)
    backup_interval_hours: int = Field(default=24, ge=1, le=168)
    backup_timeout_seconds: int = Field(default=300, ge=1, le=3600)
    backup_directory: str = "./data/backups"
    allowed_hosts: list[str] = Field(default_factory=lambda: ["localhost", "127.0.0.1"])
    cors_origins: list[str] = Field(
        default_factory=lambda: ["http://localhost:5173", "http://127.0.0.1:5173"]
    )

    @model_validator(mode="after")
    def production_requires_oidc_and_explicit_origins(self) -> "Settings":
        if self.environment == "production":
            if self.auth_mode != "oidc":
                raise ValueError("Production requires AGENT_AUTH_MODE=oidc.")
            if not all((self.oidc_issuer, self.oidc_audience, self.oidc_jwks_url)):
                raise ValueError(
                    "Production requires AGENT_OIDC_ISSUER, "
                    "AGENT_OIDC_AUDIENCE, and AGENT_OIDC_JWKS_URL."
                )
            if not self.oidc_roles_claim.strip() or not self.oidc_approver_role.strip():
                raise ValueError(
                    "Production requires a configured OIDC role claim and approver role."
                )
            if self.llm_provider == "mock":
                raise ValueError("Production requires a configured real LLM provider; mock mode is development-only.")
            if self.llm_provider == "openai" and self.openai_api_key is None:
                raise ValueError("Production OpenAI mode requires AGENT_OPENAI_API_KEY.")
            if make_url(self.database_url).get_backend_name() != "postgresql":
                raise ValueError("Production requires PostgreSQL; SQLite is development-only.")
            if not self.oidc_issuer.startswith("https://") or not self.oidc_jwks_url.startswith("https://"):
                raise ValueError("Production OIDC issuer and JWKS URLs must use HTTPS.")
            if not self.cors_origins:
                raise ValueError("Production requires explicit trusted CORS origins.")
            if "cors_origins" not in self.model_fields_set:
                raise ValueError(
                    "Production requires AGENT_CORS_ORIGINS to be explicitly configured."
                )
            if "*" in self.cors_origins:
                raise ValueError("Wildcard CORS origins are not allowed in production.")
            if not self.allowed_hosts:
                raise ValueError("Production requires explicit trusted hosts.")
            if "allowed_hosts" not in self.model_fields_set:
                raise ValueError(
                    "Production requires AGENT_ALLOWED_HOSTS to be explicitly configured."
                )
            if any(host in {"*", "0.0.0.0"} for host in self.allowed_hosts):
                raise ValueError("Production trusted hosts must not include wildcards.")
        return self


@lru_cache
def get_settings() -> Settings:
    return Settings()

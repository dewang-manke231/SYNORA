
from pathlib import Path
from typing import List, Optional

from pydantic import model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


BACKEND_DIR = Path(__file__).resolve().parent.parent.parent
ENV_FILE_PATH = BACKEND_DIR / ".env"


class Settings(BaseSettings):
    PROJECT_NAME: str = "Synora - Knowledge Continuity & Project Protection Platform"
    VERSION: str = "0.1.0"
    API_V1_STR: str = "/api/v1"

    ENVIRONMENT: str = "development"

    CORS_ORIGINS: List[str] = [
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "http://localhost:3000",
        "https://synora-b9co.vercel.app",
        "https://synora-b9co-30c9kf3yk-dewang-manke231.vercel.app",
    ]
    # Database configuration
    DATABASE_URL: str = "sqlite:///./synora.db"

    # Document storage configuration
    STORAGE_PROVIDER: str = "supabase"
    SUPABASE_URL: Optional[str] = None
    SUPABASE_SERVICE_ROLE_KEY: Optional[str] = None
    SUPABASE_STORAGE_BUCKET: str = "synora-documents"
    SUPABASE_SIGNED_URL_EXPIRES_SECONDS: int = 3600
    UPLOAD_DIR: str = "uploads"
    MAX_UPLOAD_SIZE_BYTES: int = 25 * 1024 * 1024

    # Security and authentication
    JWT_SECRET: Optional[str] = None
    JWT_ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 60 * 24

    DEMO_LOGIN_ENABLED: Optional[bool] = None
    DEMO_SEED_ENABLED: bool = False

    DEMO_MANAGER_EMAIL: Optional[str] = None
    DEMO_MANAGER_PASSWORD: Optional[str] = None
    DEMO_EMPLOYEE_EMAIL: Optional[str] = None
    DEMO_EMPLOYEE_PASSWORD: Optional[str] = None

    # AI configuration
    LLM_PROVIDER: str = "gemini"
    GEMINI_API_KEY: Optional[str] = None
    GEMINI_MODEL: str = "gemini-1.5-flash"
    EMBEDDING_PROVIDER: str = "local"
    EMBEDDING_MODEL: str = "all-MiniLM-L6-v2"

    model_config = SettingsConfigDict(
        env_file=(str(ENV_FILE_PATH), ".env"),
        env_file_encoding="utf-8",
        case_sensitive=True,
        extra="ignore",
    )

    @model_validator(mode="after")
    def validate_auth_configuration(self):
        environment = self.ENVIRONMENT.strip().lower()

        if environment == "production":
            database_url = self.DATABASE_URL.strip().lower()
            if not database_url.startswith((
                "postgres://",
                "postgresql://",
                "postgresql+psycopg2://",
            )):
                raise ValueError(
                    "Production requires DATABASE_URL to use PostgreSQL; "
                    "SQLite is supported only outside production."
                )

            if self.STORAGE_PROVIDER.strip().lower() != "supabase":
                raise ValueError("Production requires STORAGE_PROVIDER=supabase.")
            if not self.SUPABASE_URL or not self.SUPABASE_URL.strip().lower().startswith("https://"):
                raise ValueError("Production requires an HTTPS SUPABASE_URL.")
            if not self.SUPABASE_SERVICE_ROLE_KEY or not self.SUPABASE_SERVICE_ROLE_KEY.strip():
                raise ValueError("Production requires SUPABASE_SERVICE_ROLE_KEY.")
            if not self.SUPABASE_STORAGE_BUCKET.strip():
                raise ValueError("Production requires SUPABASE_STORAGE_BUCKET.")

            if self.LLM_PROVIDER.strip().lower() != "gemini":
                raise ValueError("Production requires LLM_PROVIDER=gemini.")
            if self.EMBEDDING_PROVIDER.strip().lower() != "gemini":
                raise ValueError("Production requires EMBEDDING_PROVIDER=gemini.")
            if (
                not self.GEMINI_API_KEY
                or not self.GEMINI_API_KEY.strip()
                or self.GEMINI_API_KEY.strip().lower().startswith(("your_", "placeholder", "replace-with"))
            ):
                raise ValueError("Production requires a configured GEMINI_API_KEY.")

            if not self.CORS_ORIGINS or any(
                not origin.strip().lower().startswith("https://")
                for origin in self.CORS_ORIGINS
            ):
                raise ValueError(
                    "Production CORS_ORIGINS must contain only HTTPS frontend origins."
                )

        if self.DEMO_LOGIN_ENABLED is None:
            self.DEMO_LOGIN_ENABLED = environment in {
                "development",
                "test",
                "prototype",
            }

        if (
            environment == "production"
            and self.DEMO_LOGIN_ENABLED
            and not self.DEMO_SEED_ENABLED
        ):
            raise ValueError(
                "Production demo login requires DEMO_SEED_ENABLED=true."
            )

        if self.DEMO_SEED_ENABLED:
            required_credentials = (
                self.DEMO_MANAGER_EMAIL,
                self.DEMO_MANAGER_PASSWORD,
                self.DEMO_EMPLOYEE_EMAIL,
                self.DEMO_EMPLOYEE_PASSWORD,
            )

            if any(
                not value or not value.strip()
                for value in required_credentials
            ):
                raise ValueError(
                    "DEMO_SEED_ENABLED requires manager and employee "
                    "demo email/password configuration."
                )

            if (
                self.DEMO_MANAGER_EMAIL.strip().lower()
                == self.DEMO_EMPLOYEE_EMAIL.strip().lower()
            ):
                raise ValueError(
                    "Manager and employee demo accounts must use "
                    "different email addresses."
                )

            if (
                len(self.DEMO_MANAGER_PASSWORD) < 12
                or len(self.DEMO_EMPLOYEE_PASSWORD) < 12
            ):
                raise ValueError(
                    "Configured demo passwords must contain at least "
                    "12 characters."
                )

            if environment == "production" and (
                self.DEMO_MANAGER_EMAIL.strip().lower()
                != "manager@demo.synora.app"
                or self.DEMO_EMPLOYEE_EMAIL.strip().lower()
                != "employee@demo.synora.app"
            ):
                raise ValueError(
                    "Production demo accounts must use the configured "
                    "public demo email addresses."
                )

        secret = self.JWT_SECRET

        insecure = (
            not secret
            or len(secret.strip()) < 32
            or any(
                marker in secret.lower()
                for marker in (
                    "changeme",
                    "change-me",
                    "placeholder",
                    "replace-with",
                    "your-secret",
                    "test-only",
                )
            )
        )

        if environment == "production" and insecure:
            raise ValueError(
                "JWT_SECRET must be configured with at least "
                "32 characters in production."
            )

        if secret and insecure:
            raise ValueError(
                "JWT_SECRET must contain at least 32 characters."
            )

        return self


settings = Settings()

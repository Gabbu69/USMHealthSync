from __future__ import annotations

import os
from dataclasses import dataclass, field
from pathlib import Path

from dotenv import load_dotenv


def _bool(name: str, default: bool) -> bool:
    value = os.getenv(name)
    if value is None:
        return default
    return value.strip().lower() in {"1", "true", "yes", "on"}


def _root() -> Path:
    return Path(__file__).resolve().parents[2]


load_dotenv(_root() / ".env")


@dataclass(frozen=True)
class Settings:
    app_name: str = "USM HealthSync"
    environment: str = field(default_factory=lambda: os.getenv("APP_ENV", "development"))
    demo_mode: bool = field(default_factory=lambda: _bool("DEMO_MODE", True))
    sms_dry_run: bool = field(default_factory=lambda: _bool("SMS_DRY_RUN", True))
    jwt_secret: str = field(
        default_factory=lambda: os.getenv("JWT_SECRET", "development-only-change-this-secret")
    )
    jwt_expiry_minutes: int = 480
    timezone: str = "Asia/Manila"
    frontend_origins: tuple[str, ...] = field(
        default_factory=lambda: tuple(
            origin.strip()
            for origin in os.getenv(
                "FRONTEND_ORIGINS", "http://localhost:5173,http://127.0.0.1:5173"
            ).split(",")
            if origin.strip()
        )
    )
    admin_username: str = field(default_factory=lambda: os.getenv("ADMIN_USERNAME", "admin"))
    admin_password: str = field(default_factory=lambda: os.getenv("ADMIN_PASSWORD", "Admin123!"))
    staff_username: str = field(default_factory=lambda: os.getenv("STAFF_USERNAME", "staff"))
    staff_password: str = field(default_factory=lambda: os.getenv("STAFF_PASSWORD", "Staff123!"))
    auth_users_file: Path = field(
        default_factory=lambda: Path(
            os.getenv("AUTH_USERS_FILE", str(_root() / "backend" / "credentials" / "users.json"))
        )
    )
    max_reminders_per_quarter: int = field(
        default_factory=lambda: int(os.getenv("MAX_REMINDERS_PER_QUARTER", "2"))
    )
    scheduler_enabled: bool = field(
        default_factory=lambda: _bool("REMINDER_SCHEDULER_ENABLED", False)
    )
    scheduler_hour: int = field(
        default_factory=lambda: int(os.getenv("REMINDER_SCHEDULER_HOUR", "8"))
    )
    demo_store_path: Path = field(
        default_factory=lambda: Path(
            os.getenv("DEMO_STORE_PATH", str(_root() / "backend" / "data" / "demo_store.json"))
        )
    )
    demo_seed_path: Path = field(
        default_factory=lambda: _root() / "backend" / "data" / "demo_seed.json"
    )
    spreadsheet_id: str = field(default_factory=lambda: os.getenv("GOOGLE_SPREADSHEET_ID", ""))
    clients_range: str = field(
        default_factory=lambda: os.getenv("GOOGLE_CLIENTS_RANGE", "Clients!A1:Q")
    )
    logs_range: str = field(
        default_factory=lambda: os.getenv("GOOGLE_LOGS_RANGE", "Logs!A1:H")
    )
    google_credentials_path: str = field(
        default_factory=lambda: os.getenv("GOOGLE_APPLICATION_CREDENTIALS", "")
    )
    semaphore_api_key: str = field(default_factory=lambda: os.getenv("SEMAPHORE_API_KEY", ""))
    semaphore_sender_name: str = field(
        default_factory=lambda: os.getenv("SEMAPHORE_SENDER_NAME", "USMHealth")
    )
    live_sms_enabled: bool = field(default_factory=lambda: _bool("LIVE_SMS_ENABLED", False))
    secure_deployment_confirmed: bool = field(
        default_factory=lambda: _bool("SECURE_DEPLOYMENT_CONFIRMED", False)
    )
    dpo_review_confirmed: bool = field(
        default_factory=lambda: _bool("DPO_REVIEW_CONFIRMED", False)
    )
    anthropic_api_key: str = field(default_factory=lambda: os.getenv("ANTHROPIC_API_KEY", ""))
    anthropic_model: str = field(
        default_factory=lambda: os.getenv("ANTHROPIC_MODEL", "claude-sonnet-4-5-20250929")
    )

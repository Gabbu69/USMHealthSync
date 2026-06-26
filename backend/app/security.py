from __future__ import annotations

import json
from datetime import datetime, timedelta, timezone
from pathlib import Path

import jwt
from fastapi import HTTPException, status
from pwdlib import PasswordHash

from .config import Settings
from .schemas import User


class SecurityManager:
    def __init__(self, settings: Settings) -> None:
        self.settings = settings
        password_hash = PasswordHash.recommended()
        self._hasher = password_hash
        if settings.demo_mode:
            self._users = {
                settings.admin_username: {
                    "password": password_hash.hash(settings.admin_password),
                    "user": User(
                        username=settings.admin_username,
                        role="admin",
                        display_name="Administrator",
                    ),
                },
                settings.staff_username: {
                    "password": password_hash.hash(settings.staff_password),
                    "user": User(
                        username=settings.staff_username,
                        role="staff",
                        display_name="UHC Staff",
                    ),
                },
            }
        else:
            users_path = settings.auth_users_file
            if not users_path.is_absolute():
                users_path = Path(__file__).resolve().parents[2] / users_path
            self._users = self._load_users(users_path)

    def _load_users(self, path) -> dict:
        if not path.exists():
            raise ValueError("AUTH_USERS_FILE must contain individual staff accounts in live mode.")
        rows = json.loads(path.read_text(encoding="utf-8"))
        users = {}
        for row in rows:
            if not row.get("active", True):
                continue
            user = User(
                username=row["username"],
                role=row["role"],
                display_name=row["display_name"],
            )
            users[user.username] = {"password": row["password_hash"], "user": user}
        if not users or not any(record["user"].role == "admin" for record in users.values()):
            raise ValueError("Live mode requires at least one active administrator account.")
        return users

    def authenticate(self, username: str, password: str) -> User | None:
        record = self._users.get(username)
        if not record or not self._hasher.verify(password, record["password"]):
            return None
        return record["user"]

    def issue_token(self, user: User) -> str:
        expiry = datetime.now(timezone.utc) + timedelta(minutes=self.settings.jwt_expiry_minutes)
        return jwt.encode(
            {"sub": user.username, "role": user.role, "name": user.display_name, "exp": expiry},
            self.settings.jwt_secret,
            algorithm="HS256",
        )

    def decode_token(self, token: str) -> User:
        try:
            payload = jwt.decode(token, self.settings.jwt_secret, algorithms=["HS256"])
            return User(
                username=payload["sub"],
                role=payload["role"],
                display_name=payload["name"],
            )
        except (jwt.PyJWTError, KeyError, ValueError) as exc:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Invalid or expired sign-in token.",
                headers={"WWW-Authenticate": "Bearer"},
            ) from exc

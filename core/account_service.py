"""SQLite-backed account service for the PixelDoodle clients."""

from __future__ import annotations

import base64
import hashlib
import hmac
import re
import secrets
import time
import uuid
from collections.abc import Callable
from contextlib import closing
from pathlib import Path

from .auth import IdentityError, issue_hmac_access_token, resolve_request_identity
from .commerce.db import connect, database_path, transaction, utc_iso


USERNAME_PATTERN = re.compile(r"^[A-Za-z0-9]{5,20}$")
PHONE_PATTERN = re.compile(r"^1\d{10}$")
EMAIL_PATTERN = re.compile(r"^[^\s@]+@[^\s@]+\.[^\s@]+$")
PASSWORD_ITERATIONS = 310_000
VERIFICATION_TTL_SECONDS = 600
MAX_VERIFICATION_ATTEMPTS = 5
VERIFICATION_RESEND_SECONDS = 60


class AccountError(ValueError):
    """Base class for public account-domain failures."""


class AccountConflict(AccountError):
    pass


class AccountNotFound(AccountError):
    pass


class AccountAccessDenied(AccountError):
    pass


class AccountUnavailable(AccountError):
    pass


class AccountRateLimited(AccountError):
    pass


VerificationSender = Callable[[str, str, str], None]


def _b64(value: bytes) -> str:
    return base64.urlsafe_b64encode(value).rstrip(b"=").decode("ascii")


def _unb64(value: str) -> bytes:
    return base64.urlsafe_b64decode(value + "=" * (-len(value) % 4))


def hash_password(password: str, *, salt: bytes | None = None) -> str:
    if not 8 <= len(password) <= 128:
        raise AccountError("Password must contain 8 to 128 characters")
    actual_salt = secrets.token_bytes(16) if salt is None else salt
    digest = hashlib.pbkdf2_hmac(
        "sha256", password.encode("utf-8"), actual_salt, PASSWORD_ITERATIONS
    )
    return f"pbkdf2_sha256${PASSWORD_ITERATIONS}${_b64(actual_salt)}${_b64(digest)}"


def verify_password(password: str, encoded: str) -> bool:
    try:
        algorithm, iterations, salt, expected = encoded.split("$", 3)
        if algorithm != "pbkdf2_sha256":
            return False
        digest = hashlib.pbkdf2_hmac(
            "sha256", password.encode("utf-8"), _unb64(salt), int(iterations)
        )
        return hmac.compare_digest(digest, _unb64(expected))
    except (ValueError, TypeError):
        return False


def is_active_account_user(
    user_id: str, *, db_path: str | Path | None = None
) -> bool:
    """Validate first-party bearer subjects without affecting legacy sandbox ids."""

    if not user_id.startswith("user-"):
        return True
    try:
        with closing(connect(db_path)) as connection:
            row = connection.execute(
                "SELECT active FROM account_users WHERE id = ?", (user_id,)
            ).fetchone()
    except Exception:
        return False
    return row is not None and bool(row["active"])


class AccountService:
    def __init__(
        self,
        *,
        db_path: str | Path | None = None,
        auth_secret: str,
        production: bool = False,
        verification_sender: VerificationSender | None = None,
        expose_debug_codes: bool = False,
        clock: Callable[[], float] = time.time,
    ) -> None:
        if len(auth_secret) < 32:
            raise AccountUnavailable("Account authentication secret is not configured")
        if production and expose_debug_codes:
            raise AccountUnavailable("Debug verification codes are disabled in production")
        self.db_path = Path(db_path) if db_path is not None else database_path()
        self.auth_secret = auth_secret
        self.production = production
        self.verification_sender = verification_sender
        self.expose_debug_codes = expose_debug_codes
        self.clock = clock
        self._initialize()

    def _initialize(self) -> None:
        with closing(connect(self.db_path)) as connection:
            connection.executescript(
                """
                CREATE TABLE IF NOT EXISTS account_users (
                    id TEXT PRIMARY KEY,
                    username TEXT NOT NULL UNIQUE COLLATE NOCASE,
                    password_hash TEXT NOT NULL,
                    nickname TEXT NOT NULL,
                    email TEXT UNIQUE COLLATE NOCASE,
                    phone TEXT UNIQUE,
                    active INTEGER NOT NULL DEFAULT 1,
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL
                );
                CREATE TABLE IF NOT EXISTS account_verification_codes (
                    channel TEXT NOT NULL,
                    destination TEXT NOT NULL,
                    purpose TEXT NOT NULL,
                    code_hash TEXT NOT NULL,
                    expires_at INTEGER NOT NULL,
                    attempts INTEGER NOT NULL DEFAULT 0,
                    created_at TEXT NOT NULL,
                    PRIMARY KEY (channel, destination, purpose)
                );
                CREATE INDEX IF NOT EXISTS idx_account_phone
                    ON account_users(phone);
                CREATE INDEX IF NOT EXISTS idx_account_email
                    ON account_users(email);
                """
            )

    @staticmethod
    def _normalize_username(value: str) -> str:
        username = value.strip()
        if not USERNAME_PATTERN.fullmatch(username):
            raise AccountError("Username must use 5 to 20 letters or numbers")
        return username

    @staticmethod
    def _normalize_phone(value: str) -> str:
        phone = value.strip()
        if not PHONE_PATTERN.fullmatch(phone):
            raise AccountError("Enter a valid phone number")
        return phone

    @staticmethod
    def _normalize_email(value: str) -> str:
        email = value.strip().lower()
        if len(email) > 254 or not EMAIL_PATTERN.fullmatch(email):
            raise AccountError("Enter a valid email address")
        return email

    @staticmethod
    def _normalize_nickname(value: str, fallback: str) -> str:
        nickname = value.strip() or fallback
        if len(nickname) > 30:
            raise AccountError("Nickname must contain 1 to 30 characters")
        return nickname

    def _verification_hash(
        self, channel: str, destination: str, purpose: str, code: str
    ) -> str:
        message = f"{channel}:{destination}:{purpose}:{code}".encode("utf-8")
        return hmac.new(self.auth_secret.encode("utf-8"), message, hashlib.sha256).hexdigest()

    def send_verification_code(
        self, *, channel: str, destination: str, purpose: str
    ) -> dict:
        if channel not in {"sms", "email"}:
            raise AccountError("Unsupported verification channel")
        if purpose not in {"login", "bind", "reset"}:
            raise AccountError("Unsupported verification purpose")
        normalized = (
            self._normalize_phone(destination)
            if channel == "sms"
            else self._normalize_email(destination)
        )
        if self.production and self.verification_sender is None:
            raise AccountUnavailable("Verification delivery provider is not configured")
        now_epoch = int(self.clock())
        with closing(connect(self.db_path)) as connection:
            existing = connection.execute(
                """
                SELECT expires_at FROM account_verification_codes
                WHERE channel = ? AND destination = ? AND purpose = ?
                """,
                (channel, normalized, purpose),
            ).fetchone()
        if existing is not None:
            retry_after = (
                int(existing["expires_at"])
                - now_epoch
                - (VERIFICATION_TTL_SECONDS - VERIFICATION_RESEND_SECONDS)
            )
            if retry_after > 0:
                raise AccountRateLimited(
                    f"Please wait {retry_after} seconds before requesting another code"
                )
        code = f"{secrets.randbelow(1_000_000):06d}"
        expires_at = now_epoch + VERIFICATION_TTL_SECONDS
        with closing(connect(self.db_path)) as connection, transaction(connection):
            connection.execute(
                """
                INSERT INTO account_verification_codes (
                    channel, destination, purpose, code_hash, expires_at, attempts, created_at
                ) VALUES (?, ?, ?, ?, ?, 0, ?)
                ON CONFLICT(channel, destination, purpose) DO UPDATE SET
                    code_hash = excluded.code_hash,
                    expires_at = excluded.expires_at,
                    attempts = 0,
                    created_at = excluded.created_at
                """,
                (
                    channel,
                    normalized,
                    purpose,
                    self._verification_hash(channel, normalized, purpose, code),
                    expires_at,
                    utc_iso(),
                ),
            )
        if self.verification_sender is not None:
            try:
                self.verification_sender(channel, normalized, code)
            except Exception:
                with closing(connect(self.db_path)) as connection, transaction(connection):
                    connection.execute(
                        """
                        DELETE FROM account_verification_codes
                        WHERE channel = ? AND destination = ? AND purpose = ?
                        """,
                        (channel, normalized, purpose),
                    )
                raise
        result = {"sent": True, "expires_in": VERIFICATION_TTL_SECONDS}
        if self.expose_debug_codes:
            result["debug_code"] = code
        return result

    def _consume_code(
        self, *, channel: str, destination: str, purpose: str, code: str
    ) -> None:
        with closing(connect(self.db_path)) as connection, transaction(connection):
            row = connection.execute(
                """
                SELECT code_hash, expires_at, attempts
                FROM account_verification_codes
                WHERE channel = ? AND destination = ? AND purpose = ?
                """,
                (channel, destination, purpose),
            ).fetchone()
            if row is None or int(row["expires_at"]) <= int(self.clock()):
                raise AccountAccessDenied("Verification code is invalid or expired")
            if int(row["attempts"]) >= MAX_VERIFICATION_ATTEMPTS:
                raise AccountAccessDenied("Too many verification attempts")
            valid = hmac.compare_digest(
                str(row["code_hash"]),
                self._verification_hash(channel, destination, purpose, code.strip()),
            )
            if not valid:
                connection.execute(
                    """
                    UPDATE account_verification_codes
                    SET attempts = attempts + 1
                    WHERE channel = ? AND destination = ? AND purpose = ?
                    """,
                    (channel, destination, purpose),
                )
                raise AccountAccessDenied("Verification code is invalid or expired")
            connection.execute(
                """
                DELETE FROM account_verification_codes
                WHERE channel = ? AND destination = ? AND purpose = ?
                """,
                (channel, destination, purpose),
            )

    @staticmethod
    def _public_user(row) -> dict:
        return {
            "id": row["id"],
            "username": row["username"],
            "nickname": row["nickname"],
            "email": row["email"] or "",
            "phone": row["phone"] or "",
            "active": bool(row["active"]),
            "created_at": row["created_at"],
            "updated_at": row["updated_at"],
        }

    def _token_response(self, row) -> dict:
        return {
            "access_token": issue_hmac_access_token(
                str(row["id"]), self.auth_secret, ttl_seconds=60 * 60
            ),
            "token_type": "bearer",
            "expires_in": 60 * 60,
            "user": self._public_user(row),
        }

    def register(self, *, username: str, password: str, nickname: str = "") -> dict:
        normalized_username = self._normalize_username(username)
        password_hash = hash_password(password)
        now = utc_iso()
        user_id = f"user-{uuid.uuid4().hex}"
        try:
            with closing(connect(self.db_path)) as connection, transaction(connection):
                connection.execute(
                    """
                    INSERT INTO account_users (
                        id, username, password_hash, nickname, created_at, updated_at
                    ) VALUES (?, ?, ?, ?, ?, ?)
                    """,
                    (
                        user_id,
                        normalized_username,
                        password_hash,
                        self._normalize_nickname(nickname, normalized_username),
                        now,
                        now,
                    ),
                )
                row = connection.execute(
                    "SELECT * FROM account_users WHERE id = ?", (user_id,)
                ).fetchone()
        except Exception as error:
            if "UNIQUE constraint failed" in str(error):
                raise AccountConflict("Username is already registered") from error
            raise
        return self._token_response(row)

    def login(self, *, username: str, password: str) -> dict:
        normalized_username = self._normalize_username(username)
        with closing(connect(self.db_path)) as connection:
            row = connection.execute(
                "SELECT * FROM account_users WHERE username = ? COLLATE NOCASE",
                (normalized_username,),
            ).fetchone()
        if row is None or not row["active"] or not verify_password(password, row["password_hash"]):
            raise AccountAccessDenied("Username or password is incorrect")
        return self._token_response(row)

    def login_by_phone(self, *, phone: str, code: str) -> dict:
        normalized_phone = self._normalize_phone(phone)
        self._consume_code(
            channel="sms", destination=normalized_phone, purpose="login", code=code
        )
        with closing(connect(self.db_path)) as connection:
            row = connection.execute(
                "SELECT * FROM account_users WHERE phone = ? AND active = 1",
                (normalized_phone,),
            ).fetchone()
        if row is None:
            raise AccountNotFound("No account is bound to this phone number")
        return self._token_response(row)

    def resolve_access_token(self, authorization: str) -> str:
        try:
            return resolve_request_identity(
                {"authorization": authorization},
                environ={
                    "PIXELDOODLE_ENV": "production",
                    "PIXELDOODLE_AUTH_MODE": "bearer_hmac",
                    "PIXELDOODLE_AUTH_SECRET": self.auth_secret,
                },
            ).user_id
        except IdentityError as error:
            raise AccountAccessDenied(str(error)) from error

    def get_user(self, user_id: str) -> dict:
        with closing(connect(self.db_path)) as connection:
            row = connection.execute(
                "SELECT * FROM account_users WHERE id = ? AND active = 1", (user_id,)
            ).fetchone()
        if row is None:
            raise AccountNotFound("Account not found")
        return self._public_user(row)

    def update_nickname(self, user_id: str, nickname: str) -> dict:
        current = self.get_user(user_id)
        normalized = self._normalize_nickname(nickname, current["username"])
        with closing(connect(self.db_path)) as connection, transaction(connection):
            connection.execute(
                "UPDATE account_users SET nickname = ?, updated_at = ? WHERE id = ?",
                (normalized, utc_iso(), user_id),
            )
        return self.get_user(user_id)

    def bind_contact(
        self, *, user_id: str, channel: str, destination: str, code: str
    ) -> dict:
        normalized = (
            self._normalize_phone(destination)
            if channel == "sms"
            else self._normalize_email(destination)
        )
        self._consume_code(
            channel=channel, destination=normalized, purpose="bind", code=code
        )
        column = "phone" if channel == "sms" else "email"
        try:
            with closing(connect(self.db_path)) as connection, transaction(connection):
                connection.execute(
                    f"UPDATE account_users SET {column} = ?, updated_at = ? WHERE id = ?",
                    (normalized, utc_iso(), user_id),
                )
        except Exception as error:
            if "UNIQUE constraint failed" in str(error):
                raise AccountConflict("This contact is already bound") from error
            raise
        return self.get_user(user_id)

    def update_password(self, *, user_id: str, old_password: str, new_password: str) -> None:
        with closing(connect(self.db_path)) as connection:
            row = connection.execute(
                "SELECT password_hash FROM account_users WHERE id = ? AND active = 1",
                (user_id,),
            ).fetchone()
        if row is None or not verify_password(old_password, row["password_hash"]):
            raise AccountAccessDenied("Current password is incorrect")
        encoded = hash_password(new_password)
        with closing(connect(self.db_path)) as connection, transaction(connection):
            connection.execute(
                "UPDATE account_users SET password_hash = ?, updated_at = ? WHERE id = ?",
                (encoded, utc_iso(), user_id),
            )

    def reset_password(
        self, *, channel: str, destination: str, code: str, new_password: str
    ) -> None:
        normalized = (
            self._normalize_phone(destination)
            if channel == "sms"
            else self._normalize_email(destination)
        )
        self._consume_code(
            channel=channel, destination=normalized, purpose="reset", code=code
        )
        column = "phone" if channel == "sms" else "email"
        with closing(connect(self.db_path)) as connection, transaction(connection):
            result = connection.execute(
                f"UPDATE account_users SET password_hash = ?, updated_at = ? WHERE {column} = ? AND active = 1",
                (hash_password(new_password), utc_iso(), normalized),
            )
        if result.rowcount != 1:
            raise AccountNotFound("Account not found")

    def deactivate(self, *, user_id: str, username_confirmation: str) -> None:
        user = self.get_user(user_id)
        if user["username"].lower() != username_confirmation.strip().lower():
            raise AccountAccessDenied("Username confirmation does not match")
        tombstone = f"deactivated-{uuid.uuid4().hex}"
        with closing(connect(self.db_path)) as connection, transaction(connection):
            connection.execute(
                """
                UPDATE account_users
                SET username = ?, email = NULL, phone = NULL, nickname = '已注销用户',
                    password_hash = ?, active = 0, updated_at = ?
                WHERE id = ?
                """,
                (tombstone, hash_password(secrets.token_urlsafe(32)), utc_iso(), user_id),
            )


__all__ = [
    "AccountAccessDenied",
    "AccountConflict",
    "AccountError",
    "AccountNotFound",
    "AccountRateLimited",
    "AccountService",
    "AccountUnavailable",
    "hash_password",
    "is_active_account_user",
    "verify_password",
]

from __future__ import annotations

import tempfile
import unittest
from pathlib import Path

from fastapi import HTTPException, Request

from core.account_api import (
    ContactBindingPayload,
    NicknamePayload,
    UsernameAuthPayload,
    VerificationPayload,
    create_account_router,
)
from core.account_service import (
    AccountAccessDenied,
    AccountNotFound,
    AccountRateLimited,
    AccountService,
    AccountUnavailable,
    hash_password,
    is_active_account_user,
    verify_password,
)


class Clock:
    def __init__(self) -> None:
        self.value = 1_800_000_000

    def __call__(self) -> float:
        return float(self.value)

    def advance(self, seconds: int) -> None:
        self.value += seconds


class AccountServiceTests(unittest.TestCase):
    def setUp(self) -> None:
        self.temp_dir = tempfile.TemporaryDirectory()
        self.clock = Clock()
        self.service = AccountService(
            db_path=Path(self.temp_dir.name) / "accounts.db",
            auth_secret="a" * 32,
            expose_debug_codes=True,
            clock=self.clock,
        )

    def tearDown(self) -> None:
        self.temp_dir.cleanup()

    def debug_code(self, channel: str, destination: str, purpose: str) -> str:
        result = self.service.send_verification_code(
            channel=channel,
            destination=destination,
            purpose=purpose,
        )
        return str(result["debug_code"])

    def test_password_hash_is_salted_and_verifiable(self):
        first = hash_password("correct-horse")
        second = hash_password("correct-horse")
        self.assertNotEqual(first, second)
        self.assertNotIn("correct-horse", first)
        self.assertTrue(verify_password("correct-horse", first))
        self.assertFalse(verify_password("wrong-password", first))

    def test_account_registration_binding_login_reset_and_deactivation(self):
        registered = self.service.register(
            username="creator01",
            password="password-01",
            nickname="创物小熊",
        )
        user_id = registered["user"]["id"]
        self.assertTrue(is_active_account_user(user_id, db_path=self.service.db_path))
        self.assertEqual(self.service.resolve_access_token(
            f"Bearer {registered['access_token']}"
        ), user_id)

        updated = self.service.update_nickname(user_id, "创物熊仔")
        self.assertEqual(updated["nickname"], "创物熊仔")

        email = "bear@example.com"
        email_code = self.debug_code("email", email, "bind")
        updated = self.service.bind_contact(
            user_id=user_id,
            channel="email",
            destination=email,
            code=email_code,
        )
        self.assertEqual(updated["email"], email)

        phone = "13800138000"
        phone_code = self.debug_code("sms", phone, "bind")
        updated = self.service.bind_contact(
            user_id=user_id,
            channel="sms",
            destination=phone,
            code=phone_code,
        )
        self.assertEqual(updated["phone"], phone)

        login_code = self.debug_code("sms", phone, "login")
        phone_login = self.service.login_by_phone(phone=phone, code=login_code)
        self.assertEqual(phone_login["user"]["id"], user_id)

        reset_code = self.debug_code("email", email, "reset")
        self.service.reset_password(
            channel="email",
            destination=email,
            code=reset_code,
            new_password="password-02",
        )
        with self.assertRaises(AccountAccessDenied):
            self.service.login(username="creator01", password="password-01")
        self.assertEqual(
            self.service.login(username="creator01", password="password-02")["user"]["id"],
            user_id,
        )

        self.service.deactivate(
            user_id=user_id,
            username_confirmation="creator01",
        )
        with self.assertRaises(AccountNotFound):
            self.service.get_user(user_id)
        self.assertFalse(is_active_account_user(user_id, db_path=self.service.db_path))

    def test_verification_codes_expire_and_are_single_use(self):
        code = self.debug_code("sms", "13800138001", "login")
        self.clock.advance(601)
        with self.assertRaises(AccountAccessDenied):
            self.service.login_by_phone(phone="13800138001", code=code)

        code = self.debug_code("email", "bear2@example.com", "reset")
        with self.assertRaises(AccountAccessDenied):
            self.service.reset_password(
                channel="email",
                destination="bear2@example.com",
                code="000000" if code != "000000" else "111111",
                new_password="password-03",
            )

    def test_verification_codes_are_rate_limited(self):
        self.debug_code("sms", "13800138002", "login")
        with self.assertRaises(AccountRateLimited):
            self.debug_code("sms", "13800138002", "login")
        self.clock.advance(60)
        self.debug_code("sms", "13800138002", "login")

    def test_production_requires_a_delivery_provider(self):
        production = AccountService(
            db_path=Path(self.temp_dir.name) / "production.db",
            auth_secret="b" * 32,
            production=True,
        )
        with self.assertRaises(AccountUnavailable):
            production.send_verification_code(
                channel="sms",
                destination="13800138000",
                purpose="login",
            )
        with self.assertRaises(AccountUnavailable):
            AccountService(
                db_path=Path(self.temp_dir.name) / "unsafe.db",
                auth_secret="b" * 32,
                production=True,
                expose_debug_codes=True,
            )


class AccountApiTests(unittest.TestCase):
    def setUp(self) -> None:
        self.temp_dir = tempfile.TemporaryDirectory()
        service = AccountService(
            db_path=Path(self.temp_dir.name) / "account-api.db",
            auth_secret="c" * 32,
            expose_debug_codes=True,
        )
        self.router = create_account_router(service)

    def tearDown(self) -> None:
        self.temp_dir.cleanup()

    def endpoint(self, path: str, method: str):
        return next(
            route.endpoint
            for route in self.router.routes
            if route.path == path and method in route.methods
        )

    @staticmethod
    def request(token: str) -> Request:
        return Request(
            {
                "type": "http",
                "method": "GET",
                "path": "/",
                "headers": [(b"authorization", f"Bearer {token}".encode())],
            }
        )

    def test_http_registration_login_and_authenticated_profile(self):
        registered = self.endpoint("/api/auth/register", "POST")(
            UsernameAuthPayload(
                username="creator03",
                password="password-03",
                nickname="创物熊仔",
            )
        )
        token = registered["access_token"]

        profile = self.endpoint("/api/me", "GET")(self.request(token))
        self.assertEqual(profile["nickname"], "创物熊仔")

        changed = self.endpoint("/api/me/nickname", "PUT")(
            self.request(token), NicknamePayload(nickname="新昵称")
        )
        self.assertEqual(changed["nickname"], "新昵称")

        with self.assertRaises(HTTPException) as rejected:
            self.endpoint("/api/auth/login", "POST")(
                UsernameAuthPayload(username="creator03", password="wrong-pass")
            )
        self.assertEqual(rejected.exception.status_code, 401)

    def test_http_verification_code_is_consumed_by_binding(self):
        registered = self.endpoint("/api/auth/register", "POST")(
            UsernameAuthPayload(username="creator04", password="password-04")
        )
        token = registered["access_token"]
        sent = self.endpoint("/api/email/send-code", "POST")(
            VerificationPayload(
                destination="creator04@example.com", purpose="bind"
            )
        )
        bound = self.endpoint("/api/email/bind", "POST")(
            self.request(token),
            ContactBindingPayload(
                destination="creator04@example.com",
                code=sent["debug_code"],
            ),
        )
        self.assertEqual(bound["email"], "creator04@example.com")


if __name__ == "__main__":
    unittest.main()

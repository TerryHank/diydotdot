"""FastAPI routes for the first-party PixelDoodle account service."""

from __future__ import annotations

import os
import smtplib
from email.message import EmailMessage

import requests
from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel, Field

from .account_service import (
    AccountAccessDenied,
    AccountConflict,
    AccountError,
    AccountNotFound,
    AccountRateLimited,
    AccountService,
    AccountUnavailable,
)
from .auth import is_production_environment


DEVELOPMENT_AUTH_SECRET = "pixeldoodle-local-account-secret-change-me"


def _verification_sender_from_environment(production: bool):
    sms_url = os.environ.get("PIXELDOODLE_SMS_WEBHOOK_URL", "").strip()
    sms_token = os.environ.get("PIXELDOODLE_SMS_WEBHOOK_TOKEN", "").strip()
    smtp_host = os.environ.get("PIXELDOODLE_SMTP_HOST", "").strip()
    smtp_port = int(os.environ.get("PIXELDOODLE_SMTP_PORT", "465"))
    smtp_user = os.environ.get("PIXELDOODLE_SMTP_USER", "").strip()
    smtp_password = os.environ.get("PIXELDOODLE_SMTP_PASSWORD", "")
    smtp_from = os.environ.get("PIXELDOODLE_SMTP_FROM", smtp_user).strip()
    if not sms_url and not smtp_host:
        return None

    def send(channel: str, destination: str, code: str) -> None:
        if channel == "sms":
            if not sms_url or (production and not sms_url.startswith("https://")):
                raise AccountUnavailable("SMS delivery provider is not configured")
            headers = {"content-type": "application/json"}
            if sms_token:
                headers["authorization"] = f"Bearer {sms_token}"
            try:
                response = requests.post(
                    sms_url,
                    headers=headers,
                    json={
                        "phone": destination,
                        "code": code,
                        "purpose": "account_verification",
                    },
                    timeout=10,
                )
                response.raise_for_status()
            except requests.RequestException as error:
                raise AccountUnavailable("SMS verification delivery failed") from error
            return

        if not smtp_host or not smtp_from:
            raise AccountUnavailable("Email delivery provider is not configured")
        message = EmailMessage()
        message["Subject"] = "创物集 DIY 拼豆验证码"
        message["From"] = smtp_from
        message["To"] = destination
        message.set_content(f"您的验证码是 {code}，10 分钟内有效。请勿向他人泄露。")
        try:
            if smtp_port == 465:
                client = smtplib.SMTP_SSL(smtp_host, smtp_port, timeout=10)
            else:
                client = smtplib.SMTP(smtp_host, smtp_port, timeout=10)
                client.starttls()
            with client:
                if smtp_user:
                    client.login(smtp_user, smtp_password)
                client.send_message(message)
        except (OSError, smtplib.SMTPException) as error:
            raise AccountUnavailable("Email verification delivery failed") from error

    return send


class UsernameAuthPayload(BaseModel):
    username: str
    password: str
    nickname: str = ""


class PhoneLoginPayload(BaseModel):
    phone: str
    code: str


class VerificationPayload(BaseModel):
    destination: str
    purpose: str = "bind"


class NicknamePayload(BaseModel):
    nickname: str


class ContactBindingPayload(BaseModel):
    destination: str
    code: str


class PasswordChangePayload(BaseModel):
    old_password: str
    new_password: str = Field(min_length=8, max_length=128)


class PasswordResetPayload(BaseModel):
    destination: str
    code: str
    new_password: str = Field(min_length=8, max_length=128)


class DeactivatePayload(BaseModel):
    username_confirmation: str


def build_default_account_service() -> AccountService:
    production = is_production_environment(os.environ)
    secret = os.environ.get("PIXELDOODLE_AUTH_SECRET", "").strip()
    if not secret and not production:
        secret = DEVELOPMENT_AUTH_SECRET
    expose_debug_codes = (
        not production
        and os.environ.get("PIXELDOODLE_AUTH_DEBUG_CODES", "false").strip().lower()
        in {"1", "true", "yes", "on"}
    )
    return AccountService(
        auth_secret=secret,
        production=production,
        verification_sender=_verification_sender_from_environment(production),
        expose_debug_codes=expose_debug_codes,
    )


def _raise_account_error(error: AccountError) -> None:
    if isinstance(error, AccountUnavailable):
        status = 503
    elif isinstance(error, AccountRateLimited):
        status = 429
    elif isinstance(error, AccountConflict):
        status = 409
    elif isinstance(error, AccountNotFound):
        status = 404
    elif isinstance(error, AccountAccessDenied):
        status = 401
    else:
        status = 400
    raise HTTPException(status_code=status, detail=str(error)) from error


def create_account_router(service: AccountService) -> APIRouter:
    router = APIRouter()

    def user_id(request: Request) -> str:
        try:
            return service.resolve_access_token(request.headers.get("authorization", ""))
        except AccountError as error:
            _raise_account_error(error)

    @router.post("/api/auth/register")
    def register(payload: UsernameAuthPayload):
        try:
            return service.register(
                username=payload.username,
                password=payload.password,
                nickname=payload.nickname,
            )
        except AccountError as error:
            _raise_account_error(error)

    @router.post("/api/auth/login")
    def login(payload: UsernameAuthPayload):
        try:
            return service.login(username=payload.username, password=payload.password)
        except AccountError as error:
            _raise_account_error(error)

    @router.post("/api/auth/login-by-phone")
    def login_by_phone(payload: PhoneLoginPayload):
        try:
            return service.login_by_phone(phone=payload.phone, code=payload.code)
        except AccountError as error:
            _raise_account_error(error)

    @router.post("/api/auth/logout")
    def logout(request: Request):
        user_id(request)
        return {"success": True}

    @router.post("/api/sms/send-code")
    def send_sms_code(payload: VerificationPayload):
        try:
            return service.send_verification_code(
                channel="sms",
                destination=payload.destination,
                purpose=payload.purpose,
            )
        except AccountError as error:
            _raise_account_error(error)

    @router.post("/api/email/send-code")
    def send_email_code(payload: VerificationPayload):
        try:
            return service.send_verification_code(
                channel="email",
                destination=payload.destination,
                purpose=payload.purpose,
            )
        except AccountError as error:
            _raise_account_error(error)

    @router.post("/api/auth/forgot-password/reset")
    def reset_password_by_email(payload: PasswordResetPayload):
        try:
            service.reset_password(
                channel="email",
                destination=payload.destination,
                code=payload.code,
                new_password=payload.new_password,
            )
            return {"success": True}
        except AccountError as error:
            _raise_account_error(error)

    @router.post("/api/auth/forgot-password-by-phone/reset")
    def reset_password_by_phone(payload: PasswordResetPayload):
        try:
            service.reset_password(
                channel="sms",
                destination=payload.destination,
                code=payload.code,
                new_password=payload.new_password,
            )
            return {"success": True}
        except AccountError as error:
            _raise_account_error(error)

    @router.get("/api/me")
    def me(request: Request):
        try:
            return service.get_user(user_id(request))
        except AccountError as error:
            _raise_account_error(error)

    @router.put("/api/me/nickname")
    def update_nickname(request: Request, payload: NicknamePayload):
        try:
            return service.update_nickname(user_id(request), payload.nickname)
        except AccountError as error:
            _raise_account_error(error)

    @router.put("/api/me/password")
    def update_password(request: Request, payload: PasswordChangePayload):
        try:
            service.update_password(
                user_id=user_id(request),
                old_password=payload.old_password,
                new_password=payload.new_password,
            )
            return {"success": True}
        except AccountError as error:
            _raise_account_error(error)

    @router.post("/api/email/bind")
    @router.post("/api/email/change")
    def bind_email(request: Request, payload: ContactBindingPayload):
        try:
            return service.bind_contact(
                user_id=user_id(request),
                channel="email",
                destination=payload.destination,
                code=payload.code,
            )
        except AccountError as error:
            _raise_account_error(error)

    @router.post("/api/phone/bind")
    @router.post("/api/phone/change")
    def bind_phone(request: Request, payload: ContactBindingPayload):
        try:
            return service.bind_contact(
                user_id=user_id(request),
                channel="sms",
                destination=payload.destination,
                code=payload.code,
            )
        except AccountError as error:
            _raise_account_error(error)

    @router.post("/api/me/deactivate")
    def deactivate(request: Request, payload: DeactivatePayload):
        try:
            service.deactivate(
                user_id=user_id(request),
                username_confirmation=payload.username_confirmation,
            )
            return {"success": True}
        except AccountError as error:
            _raise_account_error(error)

    return router


__all__ = [
    "build_default_account_service",
    "create_account_router",
]

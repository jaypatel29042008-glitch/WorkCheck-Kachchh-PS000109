"""Extended official authentication, OTP, email/phone verification, Google/Firebase bridge, and 2-Step Verification (TOTP + Backup codes)."""
import base64
import hashlib
import hmac
import json
import os
import secrets
import smtplib
import struct
import time
from datetime import timedelta
from email.message import EmailMessage
from typing import Literal, Optional
from urllib.parse import quote

import httpx
from fastapi import APIRouter, Depends, HTTPException, Request, Response
from pydantic import BaseModel, Field

from .core import (
    COOKIE,
    DEMO,
    DEMO_ORG,
    ENV,
    COMMON_PASSWORDS,
    COOKIE,
    current_user,
    db,
    hash_password,
    log_action,
    normalise_identity,
    now,
    open_session,
    password_ok,
    password_problem,
    public_user,
    set_cookie,
)
from .live import safe_forward_url
from .security import LOGIN_LIMIT, OTP_LIMIT, SIGNUP_LIMIT, limit

router = APIRouter(prefix="/api/auth")

BACKUPS_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"
VALID_MFA_METHODS = ("totp", "email", "sms")
VALID_LANGS = ("en", "gu", "hi")


def provider_capabilities() -> dict:
    """Return safe public flags (never secret values) describing active auth providers."""
    firebase_api_key = os.environ.get("WC_FIREBASE_WEB_API_KEY", "").strip()
    firebase_auth_domain = os.environ.get("WC_FIREBASE_AUTH_DOMAIN", "").strip()
    firebase_project_id = os.environ.get("WC_FIREBASE_PROJECT_ID", "").strip()
    firebase_app_id = os.environ.get("WC_FIREBASE_APP_ID", "").strip()
    firebase_storage_bucket = os.environ.get("WC_FIREBASE_STORAGE_BUCKET", "").strip()
    firebase_messaging_sender_id = os.environ.get("WC_FIREBASE_MESSAGING_SENDER_ID", "").strip()
    firebase_measurement_id = os.environ.get("WC_FIREBASE_MEASUREMENT_ID", "").strip()
    google_client_id = os.environ.get("WC_GOOGLE_CLIENT_ID", "").strip()
    email_live = bool(os.environ.get("WC_RESEND_API_KEY", "").strip() or os.environ.get("WC_SMTP_HOST", "").strip())
    sms_provider = _active_sms_provider(firebase_configured=bool(firebase_api_key and firebase_project_id))
    sms_live = sms_provider is not None
    fb_cfg = None
    if firebase_api_key and firebase_project_id:
        fb_cfg = {
            "apiKey": firebase_api_key,
            "authDomain": firebase_auth_domain or f"{firebase_project_id}.firebaseapp.com",
            "projectId": firebase_project_id,
        }
        if firebase_app_id:
            fb_cfg["appId"] = firebase_app_id
        if firebase_storage_bucket:
            fb_cfg["storageBucket"] = firebase_storage_bucket
        if firebase_messaging_sender_id:
            fb_cfg["messagingSenderId"] = firebase_messaging_sender_id
        if firebase_measurement_id:
            fb_cfg["measurementId"] = firebase_measurement_id
    return {
        "google_live": bool(google_client_id or (firebase_api_key and firebase_project_id)),
        "google_client_id": google_client_id or None,
        "firebase_configured": bool(firebase_api_key and firebase_project_id),
        "firebase_config": fb_cfg,
        "email_live": email_live,
        "sms_live": sms_live,
        "sms_provider": sms_provider,
        "demo_fallback_enabled": bool(DEMO),
        "totp_available": True,
    }


# ---------------------------------------------------------------------------
# Cryptographic TOTP (RFC 6238), OTP hashing, and backup recovery codes
# ---------------------------------------------------------------------------
def generate_totp_secret() -> str:
    return base64.b32encode(secrets.token_bytes(20)).decode("ascii").rstrip("=")


def _b32_decode(secret_b32: str) -> bytes:
    clean = secret_b32.strip().replace(" ", "").upper()
    pad = "=" * ((8 - len(clean) % 8) % 8)
    return base64.b32decode(clean + pad, casefold=True)


def totp_code(secret_b32: str, counter: Optional[int] = None) -> str:
    step = int(time.time() // 30) if counter is None else int(counter)
    key = _b32_decode(secret_b32)
    digest = hmac.new(key, struct.pack(">Q", step), hashlib.sha1).digest()
    offset = digest[-1] & 0x0F
    binary = struct.unpack(">I", digest[offset: offset + 4])[0] & 0x7FFFFFFF
    return f"{binary % 1_000_000:06d}"


def verify_totp(secret_b32: Optional[str], code: str, window: int = 1) -> bool:
    clean = "".join(c for c in str(code or "") if c.isdigit())
    if not secret_b32 or len(clean) != 6:
        return False
    now_step = int(time.time() // 30)
    for drift in range(-window, window + 1):
        if hmac.compare_digest(totp_code(secret_b32, now_step + drift), clean):
            return True
    return False


def totp_provisioning_uri(secret_b32: str, account_label: str) -> str:
    issuer = "WorkCheck Kachchh"
    label = quote(f"{issuer}:{account_label}")
    return f"otpauth://totp/{label}?secret={secret_b32}&issuer={quote(issuer)}&algorithm=SHA1&digits=6&period=30"


def _hash_challenge_code(challenge_id: str, code: str) -> str:
    clean = str(code or "").strip().upper().replace("-", "").replace(" ", "")
    return hashlib.sha256(f"{challenge_id}:{clean}".encode()).hexdigest()


def generate_backup_codes(count: int = 8) -> tuple[list[str], list[str]]:
    codes, hashes = [], []
    for _ in range(count):
        raw = "".join(secrets.choice(BACKUPS_ALPHABET) for _ in range(8))
        formatted = f"{raw[:4]}-{raw[4:]}"
        codes.append(formatted)
        hashes.append(hashlib.sha256(raw.encode()).hexdigest())
    return codes, hashes


def consume_backup_code(user: dict, candidate: str, con) -> bool:
    raw = str(candidate or "").strip().upper().replace("-", "").replace(" ", "")
    if len(raw) < 6:
        return False
    raw_hash = hashlib.sha256(raw.encode()).hexdigest()
    try:
        stored = json.loads(user.get("backup_codes_hash") or "[]")
    except Exception:
        return False
    for idx, h in enumerate(stored):
        if hmac.compare_digest(h, raw_hash):
            remaining = [item for j, item in enumerate(stored) if j != idx]
            con.execute("UPDATE users SET backup_codes_hash = ? WHERE id = ?", (json.dumps(remaining), user["id"]))
            log_action(con, user["id"], "mfa_backup_code_used")
            return True
    return False


def mask_target(target: str) -> str:
    if "@" in target:
        local, dom = target.split("@", 1)
        vis = local[:2] if len(local) > 2 else local[:1]
        return f"{vis}***@{dom}"
    digits = "".join(c for c in target if c.isdigit())
    if len(digits) >= 4:
        return f"+91 ••••••{digits[-4:]}"
    return "***"


def normalize_phone(value: str) -> str:
    digits = "".join(c for c in str(value or "") if c.isdigit())
    if len(digits) == 12 and digits.startswith("91"):
        digits = digits[2:]
    elif len(digits) == 11 and digits.startswith("0"):
        digits = digits[1:]
    if len(digits) != 10:
        raise HTTPException(400, "Enter a valid 10-digit Indian mobile number.")
    return digits


def find_user_by_identity(con, raw_identity: str) -> Optional[dict]:
    ident = normalise_identity(raw_identity)
    row = con.execute("SELECT * FROM users WHERE email = ? OR phone = ?", (ident, ident)).fetchone()
    return dict(row) if row else None


def append_auth_provider(con, user_id: int, provider: str) -> None:
    row = con.execute("SELECT auth_providers FROM users WHERE id = ?", (user_id,)).fetchone()
    try:
        items = json.loads((row["auth_providers"] if row else None) or '["password"]')
    except Exception:
        items = ["password"]
    if provider not in items:
        items.append(provider)
        con.execute("UPDATE users SET auth_providers = ? WHERE id = ?", (json.dumps(items), user_id))


# ---------------------------------------------------------------------------
# Code delivery adapters (Resend / SMTP / SMS Webhook / Demo Preview)
# ---------------------------------------------------------------------------
def _send_live_email(to_email: str, subject: str, code: str) -> bool:
    resend_key = os.environ.get("WC_RESEND_API_KEY", "").strip()
    from_addr = os.environ.get("WC_MAIL_FROM", os.environ.get("WC_SMTP_FROM", "noreply@workcheck.kachchh")).strip()
    text_body = f"Your WorkCheck Kachchh verification code is {code}. It expires in 10 minutes. Never share this code."
    if resend_key:
        try:
            res = httpx.post(
                "https://api.resend.com/emails",
                headers={"Authorization": f"Bearer {resend_key}", "Content-Type": "application/json"},
                json={"from": from_addr, "to": [to_email], "subject": subject, "text": text_body},
                timeout=6.0,
            )
            if 200 <= res.status_code < 300:
                return True
        except httpx.HTTPError:
            pass

    smtp_host = os.environ.get("WC_SMTP_HOST", "").strip()
    if smtp_host:
        smtp_port = int(os.environ.get("WC_SMTP_PORT", "587"))
        smtp_user = os.environ.get("WC_SMTP_USER", "").strip()
        smtp_pass = os.environ.get("WC_SMTP_PASS", "").strip()
        msg = EmailMessage()
        msg["Subject"] = subject
        msg["From"] = from_addr
        msg["To"] = to_email
        msg.set_content(text_body)
        try:
            if smtp_port == 465:
                with smtplib.SMTP_SSL(smtp_host, smtp_port, timeout=6) as server:
                    if smtp_user:
                        server.login(smtp_user, smtp_pass)
                    server.send_message(msg)
            else:
                with smtplib.SMTP(smtp_host, smtp_port, timeout=6) as server:
                    server.starttls()
                    if smtp_user:
                        server.login(smtp_user, smtp_pass)
                    server.send_message(msg)
            return True
        except Exception:
            pass
    return False


def _e164_india(raw: str) -> str:
    """Format a 10-digit Indian phone number or existing E.164 value consistently."""
    s = (raw or "").strip()
    if s.startswith("+") and len(s) > 4:
        return s
    digits = "".join(ch for ch in s if ch.isdigit())
    if len(digits) == 12 and digits.startswith("91"):
        return f"+{digits}"
    return f"+91{digits[-10:]}" if len(digits) >= 10 else ""


def _sms_gateway_targets(phone: str, code: str) -> list[tuple[str, str, dict, dict]]:
    """Build ordered (provider_name, url, payload, headers) SMS delivery targets."""
    e164_to = _e164_india(phone) or f"+91{phone}"
    msg = f"WorkCheck Kachchh OTP: {code} (valid 10m). Never share this code."
    targets: list[tuple[str, str, dict, dict]] = []

    tb_key = os.environ.get("WC_TEXTBEE_API_KEY", "").strip()
    tb_dev = os.environ.get("WC_TEXTBEE_DEVICE_ID", "").strip()
    if tb_key and tb_dev:
        tb_base = (os.environ.get("WC_TEXTBEE_BASE_URL", "https://api.textbee.dev").strip() or "https://api.textbee.dev").rstrip("/")
        targets.append((
            "textbee",
            f"{tb_base}/api/v1/gateway/send-sms",
            {"deviceId": tb_dev, "recipients": [e164_to], "message": msg},
            {"x-api-key": tb_key, "Content-Type": "application/json"},
        ))

    hs_key = os.environ.get("WC_HTTPSMS_API_KEY", "").strip()
    hs_from = _e164_india(os.environ.get("WC_HTTPSMS_FROM", ""))
    if hs_key and hs_from:
        hs_base = (os.environ.get("WC_HTTPSMS_BASE_URL", "https://api.httpsms.com").strip() or "https://api.httpsms.com").rstrip("/")
        targets.append((
            "httpsms",
            f"{hs_base}/v1/messages/send",
            {"from": hs_from, "to": e164_to, "content": msg},
            {"x-api-key": hs_key, "Content-Type": "application/json", "Accept": "application/json"},
        ))

    raw_url = os.environ.get("WC_SMS_WEBHOOK_URL", "").strip()
    if raw_url:
        headers = {"Content-Type": "application/json"}
        token = os.environ.get("WC_SMS_WEBHOOK_TOKEN", "").strip()
        if token:
            headers["Authorization"] = f"Bearer {token}"
        targets.append(("webhook", raw_url, {"to": e164_to, "code": code, "message": msg}, headers))

    return targets


def _active_sms_provider(firebase_configured: bool = False) -> Optional[str]:
    targets = _sms_gateway_targets("9876500000", "000000")
    if targets:
        return targets[0][0]
    return "firebase" if firebase_configured else None


def _post_sms_json(raw_url: str, payload: dict, headers: dict) -> bool:
    url = safe_forward_url(raw_url, allow_http_local=(ENV != "production"))
    if not url:
        return False
    try:
        res = httpx.post(url, json=payload, headers=headers, timeout=8.0)
        return 200 <= res.status_code < 300
    except httpx.HTTPError:
        return False


def _send_live_sms(phone: str, code: str) -> bool:
    for _provider, raw_url, payload, headers in _sms_gateway_targets(phone, code):
        if _post_sms_json(raw_url, payload, headers):
            return True
    return False


def issue_challenge(con, kind: str, target: str, user_id: Optional[int] = None, ttl_minutes: int = 10, channel: str = "email") -> dict:
    cid = secrets.token_urlsafe(24)
    code = f"{secrets.randbelow(900000) + 100000:06d}"
    stamp = now()
    con.execute("DELETE FROM auth_challenges WHERE expires_at < ? OR (user_id = ? AND kind = ? AND used_at IS NULL)",
                (stamp.isoformat(), user_id, kind))
    con.execute(
        "INSERT INTO auth_challenges (id, user_id, kind, target, code_hash, attempts, max_attempts, expires_at, created_at) VALUES (?,?,?,?,?,0,5,?,?)",
        (cid, user_id, kind, target, _hash_challenge_code(cid, code), (stamp + timedelta(minutes=ttl_minutes)).isoformat(), stamp.isoformat()),
    )

    live_sent = False
    if channel == "email" and "@" in target:
        live_sent = _send_live_email(target, "WorkCheck Kachchh Verification Code", code)
    elif channel == "sms":
        live_sent = _send_live_sms(target, code)

    if not live_sent and ENV == "production" and not DEMO:
        raise HTTPException(503, f"Live {channel.upper()} delivery is not configured on this server.")

    out = {
        "challenge_id": cid,
        "channel": channel,
        "delivery_channel": channel if live_sent else "demo_preview",
        "masked_target": mask_target(target),
        "expires_in_seconds": ttl_minutes * 60,
        "resend_after_seconds": 30,
    }
    if not live_sent:
        out["preview_code"] = code
    return out


def verify_challenge(con, challenge_id: str, kind: str, code: str) -> dict:
    row = con.execute("SELECT * FROM auth_challenges WHERE id = ? AND kind = ?", (challenge_id, kind)).fetchone()
    if row is None:
        raise HTTPException(400, "Verification session expired or invalid. Request a new code.")
    if row["used_at"] is not None:
        raise HTTPException(400, "This code has already been used. Request a new one.")
    if row["expires_at"] < now().isoformat():
        raise HTTPException(400, "Verification code expired. Request a new one.")
    if row["attempts"] >= row["max_attempts"]:
        raise HTTPException(429, "Too many incorrect attempts. Request a new verification code.")
    if not hmac.compare_digest(row["code_hash"], _hash_challenge_code(challenge_id, code)):
        con.execute("UPDATE auth_challenges SET attempts = attempts + 1 WHERE id = ?", (challenge_id,))
        con.commit()
        raise HTTPException(401, "That verification code is not right.")
    con.execute("UPDATE auth_challenges SET used_at = ? WHERE id = ?", (now().isoformat(), challenge_id))
    return dict(row)


def complete_user_sign_in(con, user: dict, response: Response, action: str = "login") -> dict:
    token = open_session(con, user["id"])
    con.execute("UPDATE users SET failed_logins = 0, locked_until = NULL WHERE id = ?", (user["id"],))
    log_action(con, user["id"], action)
    set_cookie(response, token)
    return public_user(user, con)


def issue_mfa_or_session(con, user: dict, response: Response, action: str = "login") -> dict:
    if not user.get("mfa_enabled"):
        return complete_user_sign_in(con, user, response, action=action)

    method = user.get("mfa_method") or "totp"
    cid = secrets.token_urlsafe(24)
    stamp = now()
    expires = (stamp + timedelta(minutes=10)).isoformat()

    if method == "totp":
        con.execute(
            "INSERT INTO auth_challenges (id, user_id, kind, target, code_hash, attempts, max_attempts, expires_at, created_at) VALUES (?,?,?, ?,?,0,5,?,?)",
            (cid, user["id"], "mfa_login", "authenticator", "TOTP", expires, stamp.isoformat()),
        )
        return {
            "mfa_required": True,
            "challenge_id": cid,
            "method": "totp",
            "masked_target": "Authenticator app",
            "expires_in_seconds": 600,
        }

    if method == "sms" and user.get("phone"):
        info = issue_challenge(con, "mfa_login", user["phone"], user_id=user["id"], ttl_minutes=10, channel="sms")
    else:
        method = "email"
        info = issue_challenge(con, "mfa_login", user["email"], user_id=user["id"], ttl_minutes=10, channel="email")

    return {"mfa_required": True, "method": method, **info}


# ---------------------------------------------------------------------------
# Public Login Endpoints: MFA Step 2, Phone/Email OTP Sign-In, Google/Firebase, Password Reset
# ---------------------------------------------------------------------------
class MfaVerifyPayload(BaseModel):
    challenge_id: str = Field(min_length=8, max_length=128)
    code: str = Field(min_length=4, max_length=32)


@router.post("/mfa/verify")
def mfa_verify(payload: MfaVerifyPayload, request: Request, response: Response):
    limit(LOGIN_LIMIT, request, "verification attempts")
    with db() as con:
        ch = con.execute("SELECT * FROM auth_challenges WHERE id = ? AND kind = 'mfa_login'", (payload.challenge_id,)).fetchone()
        if ch is None or ch["used_at"] is not None or ch["expires_at"] < now().isoformat():
            raise HTTPException(400, "2-Step verification session expired. Sign in again.")
        if ch["attempts"] >= ch["max_attempts"]:
            raise HTTPException(429, "Too many failed 2-step codes. Start sign-in again.")
        user_row = con.execute("SELECT * FROM users WHERE id = ?", (ch["user_id"],)).fetchone()
        if user_row is None:
            raise HTTPException(404, "Account no longer exists.")
        user = dict(user_row)

        ok = False
        if ch["target"] == "authenticator":
            ok = verify_totp(user.get("totp_secret"), payload.code) or consume_backup_code(user, payload.code, con)
        else:
            ok = hmac.compare_digest(ch["code_hash"], _hash_challenge_code(ch["id"], payload.code)) or consume_backup_code(user, payload.code, con)

        if not ok:
            con.execute("UPDATE auth_challenges SET attempts = attempts + 1 WHERE id = ?", (ch["id"],))
            con.commit()
            raise HTTPException(401, "Invalid 2-step verification or backup code.")

        con.execute("UPDATE auth_challenges SET used_at = ? WHERE id = ?", (now().isoformat(), ch["id"]))
        return complete_user_sign_in(con, user, response, action="mfa_login")


class MfaResendPayload(BaseModel):
    challenge_id: str = Field(min_length=8, max_length=128)


@router.post("/mfa/resend")
def mfa_resend(payload: MfaResendPayload, request: Request):
    limit(OTP_LIMIT, request, "OTP resends")
    with db() as con:
        ch = con.execute("SELECT * FROM auth_challenges WHERE id = ? AND kind = 'mfa_login'", (payload.challenge_id,)).fetchone()
        if ch is None or ch["used_at"] is not None:
            raise HTTPException(400, "2-Step session expired. Sign in again.")
        user_row = con.execute("SELECT * FROM users WHERE id = ?", (ch["user_id"],)).fetchone()
        if user_row is None:
            raise HTTPException(404, "Account not found.")
        user = dict(user_row)
        channel = "sms" if (user.get("mfa_method") == "sms" and user.get("phone")) else "email"
        target = user["phone"] if channel == "sms" else user["email"]
        return issue_challenge(con, "mfa_login", target, user_id=user["id"], ttl_minutes=10, channel=channel)


class OtpLoginRequest(BaseModel):
    identity: str = Field(min_length=3, max_length=120)
    channel: Optional[Literal["email", "sms"]] = None


@router.post("/otp/login-request")
def otp_login_request(payload: OtpLoginRequest, request: Request):
    limit(OTP_LIMIT, request, "OTP requests")
    ident = normalize_phone(payload.identity) if payload.channel == "sms" else normalise_identity(payload.identity)
    if payload.channel == "email" and "@" not in ident:
        raise HTTPException(400, "Enter a valid email address for Email OTP.")
    with db() as con:
        user = find_user_by_identity(con, ident)
        if user is None:
            raise HTTPException(404, "No account found for that email or phone number.")
        use_sms = payload.channel == "sms" or (payload.channel is None and ident.isdigit())
        if use_sms:
            target = user.get("phone") or (ident if ident.isdigit() else "")
            if not target:
                raise HTTPException(400, "No mobile number is linked to this account yet. Use Email OTP or add a phone number in Security Hub.")
            channel = "sms"
        else:
            if "@" not in user["email"]:
                raise HTTPException(400, "This account uses a mobile number without email. Choose Phone Number OTP.")
            target = user["email"]
            channel = "email"
        return issue_challenge(con, "otp_login", target, user_id=user["id"], ttl_minutes=10, channel=channel)


class OtpLoginVerify(BaseModel):
    challenge_id: str = Field(min_length=8, max_length=128)
    code: str = Field(min_length=4, max_length=12)


@router.post("/otp/login-verify")
def otp_login_verify(payload: OtpLoginVerify, request: Request, response: Response):
    limit(LOGIN_LIMIT, request, "OTP verification")
    with db() as con:
        ch = verify_challenge(con, payload.challenge_id, "otp_login", payload.code)
        user_row = con.execute("SELECT * FROM users WHERE id = ?", (ch["user_id"],)).fetchone()
        if user_row is None:
            raise HTTPException(404, "Account not found.")
        user = dict(user_row)
        if "@" in ch["target"]:
            con.execute("UPDATE users SET email_verified = 1 WHERE id = ?", (user["id"],))
            user["email_verified"] = 1
        elif ch["target"].isdigit():
            con.execute("UPDATE users SET phone_verified = 1, phone = COALESCE(phone, ?) WHERE id = ?", (ch["target"], user["id"]))
            user["phone_verified"] = 1
            user["phone"] = user.get("phone") or ch["target"]
        append_auth_provider(con, user["id"], "otp")
        fresh = dict(con.execute("SELECT * FROM users WHERE id = ?", (user["id"],)).fetchone())
        return issue_mfa_or_session(con, fresh, response, action="otp_login")


class GoogleSignInPayload(BaseModel):
    id_token: Optional[str] = None
    firebase_id_token: Optional[str] = None
    demo_email: Optional[str] = None


class FirebaseVerifyEmailPayload(BaseModel):
    firebase_id_token: str = Field(min_length=20, max_length=8192)


def _lookup_firebase_user(firebase_id_token: str, fb_key: str) -> dict:
    """Validate a Firebase ID token against Identity Toolkit and return its user record."""
    try:
        res = httpx.post(
            f"https://identitytoolkit.googleapis.com/v1/accounts:lookup?key={quote(fb_key)}",
            json={"idToken": firebase_id_token},
            timeout=8.0,
        )
        res.raise_for_status()
        users = res.json().get("users") or []
        if not users or not users[0].get("emailVerified") or not users[0].get("email"):
            raise HTTPException(401, "Firebase email verification token is invalid or unverified.")
        return users[0]
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(401, "Invalid Firebase sign-in token.") from exc


def _verify_google_or_firebase_identity(payload: GoogleSignInPayload) -> tuple[str, str, str]:
    """Verify Google GIS or Firebase ID token upstream; allow demo sandbox picker only when DEMO is active."""
    fb_key = os.environ.get("WC_FIREBASE_WEB_API_KEY", "").strip()
    google_cid = os.environ.get("WC_GOOGLE_CLIENT_ID", "").strip()

    if payload.firebase_id_token and fb_key:
        u = _lookup_firebase_user(payload.firebase_id_token, fb_key)
        return u["email"].lower(), u.get("displayName") or u["email"].split("@")[0], f"fb:{u['localId']}"

    if payload.id_token and google_cid:
        try:
            res = httpx.get("https://oauth2.googleapis.com/tokeninfo", params={"id_token": payload.id_token}, timeout=8.0)
            res.raise_for_status()
            claims = res.json()
            if claims.get("aud") != google_cid or claims.get("email_verified") not in (True, "true"):
                raise HTTPException(401, "Google ID token audience or email verification check failed.")
            return claims["email"].lower(), claims.get("name") or claims["email"].split("@")[0], f"google:{claims['sub']}"
        except HTTPException:
            raise
        except Exception as exc:
            raise HTTPException(401, "Invalid Google sign-in token.") from exc

    if DEMO and payload.demo_email:
        email = normalise_identity(payload.demo_email)
        return email, email.split("@")[0].title(), f"demo-google:{email}"

    raise HTTPException(503, "Live Google / Firebase OAuth is not configured on this server.")


@router.post("/google")
def google_sign_in(payload: GoogleSignInPayload, request: Request, response: Response):
    limit(LOGIN_LIMIT, request, "Google sign-ins")
    email, display_name, google_sub = _verify_google_or_firebase_identity(payload)
    with db() as con:
        row = con.execute("SELECT * FROM users WHERE google_sub = ? OR email = ?", (google_sub, email)).fetchone()
        if row is None:
            if DEMO and payload.firebase_id_token:
                con.execute(
                    "INSERT INTO users (email, password_hash, role, display_name, worker_id, org_id, created_at, email_verified, google_sub, auth_providers) VALUES (?,?,?,?,?,?,?,1,?,?)",
                    (email, hash_password(secrets.token_urlsafe(24)), "supervisor", display_name, None, DEMO_ORG, now().isoformat(), google_sub, '["google"]'),
                )
                con.commit()
                row = con.execute("SELECT * FROM users WHERE email = ?", (email,)).fetchone()
            else:
                raise HTTPException(404, f"No WorkCheck account matches Google email {email}. Set up your workplace or join with an invite code first, then link Google.")
        user = dict(row)
        con.execute("UPDATE users SET google_sub = ?, email_verified = 1 WHERE id = ?", (google_sub, user["id"]))
        append_auth_provider(con, user["id"], "google")
        fresh = dict(con.execute("SELECT * FROM users WHERE id = ?", (user["id"],)).fetchone())
        return issue_mfa_or_session(con, fresh, response, action="google_login")


class ForgotRequest(BaseModel):
    identity: str = Field(min_length=3, max_length=120)
    channel: Optional[Literal["email", "sms"]] = None


@router.post("/forgot/request")
def forgot_password_request(payload: ForgotRequest, request: Request):
    limit(OTP_LIMIT, request, "password reset requests")
    ident = normalize_phone(payload.identity) if payload.channel == "sms" else normalise_identity(payload.identity)
    if payload.channel == "email" and "@" not in ident:
        raise HTTPException(400, "Enter a valid account email address.")
    with db() as con:
        user = find_user_by_identity(con, ident)
        if user is None:
            raise HTTPException(404, "No account found matching that email or mobile number.")
        use_sms = payload.channel == "sms" or (payload.channel is None and ident.isdigit())
        if use_sms:
            target = user.get("phone") or (ident if ident.isdigit() else "")
            if not target:
                raise HTTPException(400, "No mobile number is linked to this account yet. Switch to Email to reset your password.")
            channel = "sms"
        else:
            if "@" not in user["email"]:
                raise HTTPException(400, "This account uses a mobile number without an email. Switch to Phone Number.")
            target = user["email"]
            channel = "email"
        return issue_challenge(con, "password_reset", target, user_id=user["id"], ttl_minutes=15, channel=channel)


class ForgotReset(BaseModel):
    challenge_id: str = Field(min_length=8, max_length=128)
    code: str = Field(min_length=4, max_length=12)
    new_password: str = Field(min_length=1, max_length=200)


@router.post("/forgot/reset")
def forgot_password_reset(payload: ForgotReset, request: Request, response: Response):
    limit(LOGIN_LIMIT, request, "password resets")
    with db() as con:
        ch = verify_challenge(con, payload.challenge_id, "password_reset", payload.code)
        user_row = con.execute("SELECT * FROM users WHERE id = ?", (ch["user_id"],)).fetchone()
        if user_row is None:
            raise HTTPException(404, "Account not found.")
        problem = password_problem(payload.new_password, user_row["email"])
        if problem:
            raise HTTPException(400, problem)
        con.execute("UPDATE users SET password_hash = ?, failed_logins = 0, locked_until = NULL WHERE id = ?",
                    (hash_password(payload.new_password), user_row["id"]))
        con.execute("DELETE FROM sessions WHERE user_id = ?", (user_row["id"],))
        fresh = dict(con.execute("SELECT * FROM users WHERE id = ?", (user_row["id"],)).fetchone())
        return complete_user_sign_in(con, fresh, response, action="password_reset_otp")


# ---------------------------------------------------------------------------
# Authenticated Account Security Hub: Email/Phone verification, 2FA, Sessions, Preferences
# ---------------------------------------------------------------------------
@router.get("/security")
def account_security(request: Request, user=Depends(current_user)):
    with db() as con:
        cur_token = request.cookies.get(COOKIE)
        cur_hash = hashlib.sha256(cur_token.encode()).hexdigest() if cur_token else ""
        sessions = con.execute("SELECT COUNT(*) FROM sessions WHERE user_id = ? AND expires_at >= ?", (user["id"], now().isoformat())).fetchone()[0]
        events = [dict(r) for r in con.execute("SELECT at, action, worker_id FROM access_log WHERE user_id = ? ORDER BY id DESC LIMIT 12", (user["id"],))]
        pref = con.execute("SELECT lang, alert_heat, alert_dust, alert_medical, emergency_contact FROM user_preferences WHERE user_id = ?", (user["id"],)).fetchone()
        backup_cnt = 0
        try:
            backup_cnt = len(json.loads(user.get("backup_codes_hash") or "[]"))
        except Exception:
            backup_cnt = 0
        return {
            "user": public_user(user, con),
            "active_sessions": sessions,
            "current_session_protected": bool(cur_hash),
            "backup_codes_remaining": backup_cnt,
            "events": events,
            "providers": provider_capabilities(),
            "preferences": dict(pref) if pref else {"lang": "en", "alert_heat": 1, "alert_dust": 1, "alert_medical": 1, "emergency_contact": ""},
        }


class EmailSendPayload(BaseModel):
    email: Optional[str] = Field(default=None, max_length=120)


@router.post("/email/send-verification")
def send_email_verification(payload: EmailSendPayload, request: Request, user=Depends(current_user)):
    limit(OTP_LIMIT, request, "email verifications")
    target = normalise_identity(payload.email) if payload.email else user["email"]
    if "@" not in target:
        raise HTTPException(400, "Enter a valid email address to verify.")
    with db() as con:
        conflict = con.execute("SELECT id FROM users WHERE email = ? AND id != ?", (target, user["id"])).fetchone()
        if conflict is not None:
            raise HTTPException(409, "That email is already linked to another account.")
        return issue_challenge(con, "email_verify", target, user_id=user["id"], ttl_minutes=15, channel="email")


class ChallengeVerifyPayload(BaseModel):
    challenge_id: str = Field(min_length=8, max_length=128)
    code: str = Field(min_length=4, max_length=12)


@router.post("/email/verify")
def confirm_email_verification(payload: ChallengeVerifyPayload, user=Depends(current_user)):
    with db() as con:
        ch = verify_challenge(con, payload.challenge_id, "email_verify", payload.code)
        if ch["user_id"] != user["id"]:
            raise HTTPException(403, "Verification session belongs to another user.")
        target = ch["target"]
        if target != user["email"]:
            conflict = con.execute("SELECT id FROM users WHERE email = ? AND id != ?", (target, user["id"])).fetchone()
            if conflict is not None:
                raise HTTPException(409, "That email is already used by another account.")
            con.execute("UPDATE users SET email = ?, email_verified = 1 WHERE id = ?", (target, user["id"]))
        else:
            con.execute("UPDATE users SET email_verified = 1 WHERE id = ?", (user["id"],))
        log_action(con, user["id"], "email_verified")
        fresh = dict(con.execute("SELECT * FROM users WHERE id = ?", (user["id"],)).fetchone())
        return {"ok": True, "user": public_user(fresh, con)}


@router.post("/firebase-verify-email")
def confirm_firebase_email_verification(payload: FirebaseVerifyEmailPayload, user=Depends(current_user)):
    fb_key = os.environ.get("WC_FIREBASE_WEB_API_KEY", "").strip()
    if not fb_key:
        raise HTTPException(503, "Firebase email verification is not configured on this server.")
    fb_user = _lookup_firebase_user(payload.firebase_id_token, fb_key)
    verified_email = normalise_identity(fb_user["email"])
    with db() as con:
        conflict = con.execute("SELECT id FROM users WHERE email = ? AND id != ?", (verified_email, user["id"])).fetchone()
        if conflict is not None:
            raise HTTPException(409, "That email is already linked to another account.")
        if verified_email != user["email"]:
            con.execute("UPDATE users SET email = ?, email_verified = 1 WHERE id = ?", (verified_email, user["id"]))
        else:
            con.execute("UPDATE users SET email_verified = 1 WHERE id = ?", (user["id"],))
        log_action(con, user["id"], "firebase_email_verified")
        fresh = dict(con.execute("SELECT * FROM users WHERE id = ?", (user["id"],)).fetchone())
        return {"ok": True, "user": public_user(fresh, con)}


class PhoneSendPayload(BaseModel):
    phone: str = Field(min_length=10, max_length=20)


@router.post("/phone/send-otp")
def send_phone_otp(payload: PhoneSendPayload, request: Request, user=Depends(current_user)):
    limit(OTP_LIMIT, request, "phone OTP requests")
    clean = normalize_phone(payload.phone)
    with db() as con:
        conflict = con.execute("SELECT id FROM users WHERE (phone = ? OR email = ?) AND id != ?", (clean, clean, user["id"])).fetchone()
        if conflict is not None:
            raise HTTPException(409, "That mobile number is already linked to another account.")
        return issue_challenge(con, "phone_verify", clean, user_id=user["id"], ttl_minutes=10, channel="sms")


@router.post("/phone/verify")
def confirm_phone_otp(payload: ChallengeVerifyPayload, user=Depends(current_user)):
    with db() as con:
        ch = verify_challenge(con, payload.challenge_id, "phone_verify", payload.code)
        if ch["user_id"] != user["id"]:
            raise HTTPException(403, "OTP session belongs to another user.")
        clean = ch["target"]
        conflict = con.execute("SELECT id FROM users WHERE (phone = ? OR email = ?) AND id != ?", (clean, clean, user["id"])).fetchone()
        if conflict is not None:
            raise HTTPException(409, "That mobile number is already used by another account.")
        con.execute("UPDATE users SET phone = ?, phone_verified = 1 WHERE id = ?", (clean, user["id"]))
        log_action(con, user["id"], "phone_verified")
        fresh = dict(con.execute("SELECT * FROM users WHERE id = ?", (user["id"],)).fetchone())
        return {"ok": True, "user": public_user(fresh, con)}


@router.post("/google/link")
def link_google_account(payload: GoogleSignInPayload, user=Depends(current_user)):
    email, _, google_sub = _verify_google_or_firebase_identity(payload)
    with db() as con:
        conflict = con.execute("SELECT id FROM users WHERE google_sub = ? AND id != ?", (google_sub, user["id"])).fetchone()
        if conflict is not None:
            raise HTTPException(409, "That Google account is already linked to a different user.")
        con.execute("UPDATE users SET google_sub = ?, email_verified = 1 WHERE id = ?", (google_sub, user["id"]))
        append_auth_provider(con, user["id"], "google")
        log_action(con, user["id"], "google_linked")
        fresh = dict(con.execute("SELECT * FROM users WHERE id = ?", (user["id"],)).fetchone())
        return {"ok": True, "user": public_user(fresh, con), "linked_email": email}


@router.post("/mfa/setup/totp")
def setup_totp(user=Depends(current_user)):
    secret = generate_totp_secret()
    uri = totp_provisioning_uri(secret, user["email"])
    with db() as con:
        con.execute("UPDATE users SET totp_secret = ? WHERE id = ?", (secret, user["id"]))
    return {"secret": secret, "otpauth_uri": uri}


class EnableMfaPayload(BaseModel):
    method: Literal["totp", "email", "sms"] = "totp"
    code: Optional[str] = Field(default=None, max_length=16)
    challenge_id: Optional[str] = Field(default=None, max_length=128)


@router.post("/mfa/setup/send-code")
def send_mfa_setup_code(method: Literal["email", "sms"], request: Request, user=Depends(current_user)):
    limit(OTP_LIMIT, request, "2FA setup codes")
    with db() as con:
        if method == "sms":
            if not user.get("phone"):
                raise HTTPException(400, "Add and verify your mobile number first.")
            return issue_challenge(con, "mfa_setup", user["phone"], user_id=user["id"], ttl_minutes=10, channel="sms")
        if "@" not in user["email"]:
            raise HTTPException(400, "Verify an email address first to use Email 2-Step verification.")
        return issue_challenge(con, "mfa_setup", user["email"], user_id=user["id"], ttl_minutes=10, channel="email")


@router.post("/mfa/enable")
def enable_mfa(payload: EnableMfaPayload, user=Depends(current_user)):
    with db() as con:
        fresh = dict(con.execute("SELECT * FROM users WHERE id = ?", (user["id"],)).fetchone())
        if payload.method == "totp":
            if not verify_totp(fresh.get("totp_secret"), payload.code or ""):
                raise HTTPException(401, "Enter the current 6-digit code shown in your Authenticator app.")
        else:
            if not payload.challenge_id or not payload.code:
                raise HTTPException(400, "Request and enter your 6-digit setup code first.")
            ch = verify_challenge(con, payload.challenge_id, "mfa_setup", payload.code)
            if ch["user_id"] != user["id"]:
                raise HTTPException(403, "Verification challenge belongs to another account.")
            if payload.method == "sms":
                con.execute("UPDATE users SET phone_verified = 1 WHERE id = ?", (user["id"],))
            else:
                con.execute("UPDATE users SET email_verified = 1 WHERE id = ?", (user["id"],))

        codes, hashes = generate_backup_codes(8)
        con.execute("UPDATE users SET mfa_enabled = 1, mfa_method = ?, backup_codes_hash = ? WHERE id = ?",
                    (payload.method, json.dumps(hashes), user["id"]))
        log_action(con, user["id"], f"mfa_enabled:{payload.method}")
        updated = dict(con.execute("SELECT * FROM users WHERE id = ?", (user["id"],)).fetchone())
        return {"ok": True, "user": public_user(updated, con), "backup_codes": codes}


class DisableMfaPayload(BaseModel):
    password: Optional[str] = Field(default=None, max_length=200)
    code: Optional[str] = Field(default=None, max_length=32)


@router.post("/mfa/disable")
def disable_mfa(payload: DisableMfaPayload, user=Depends(current_user)):
    with db() as con:
        fresh = dict(con.execute("SELECT * FROM users WHERE id = ?", (user["id"],)).fetchone())
        pw_ok = bool(payload.password and password_ok(payload.password, fresh["password_hash"]))
        code_ok = bool(payload.code and (verify_totp(fresh.get("totp_secret"), payload.code) or consume_backup_code(fresh, payload.code, con)))
        if not (pw_ok or code_ok):
            raise HTTPException(401, "Confirm your current password or 2FA code to turn off 2-Step Verification.")
        con.execute("UPDATE users SET mfa_enabled = 0, totp_secret = NULL, backup_codes_hash = NULL WHERE id = ?", (user["id"],))
        log_action(con, user["id"], "mfa_disabled")
        updated = dict(con.execute("SELECT * FROM users WHERE id = ?", (user["id"],)).fetchone())
        return {"ok": True, "user": public_user(updated, con)}


@router.post("/sessions/revoke-others")
def revoke_other_sessions(request: Request, user=Depends(current_user)):
    token = request.cookies.get(COOKIE) or ""
    cur_hash = hashlib.sha256(token.encode()).hexdigest()
    with db() as con:
        cur = con.execute("DELETE FROM sessions WHERE user_id = ? AND token_hash != ?", (user["id"], cur_hash))
        log_action(con, user["id"], "sessions_revoked_other")
        return {"ok": True, "removed": cur.rowcount}


class PreferencesPayload(BaseModel):
    lang: Literal["en", "gu", "hi"] = "en"
    alert_heat: bool = True
    alert_dust: bool = True
    alert_medical: bool = True
    emergency_contact: str = Field(default="", max_length=80)


@router.post("/preferences")
def save_preferences(payload: PreferencesPayload, user=Depends(current_user)):
    with db() as con:
        con.execute(
            """INSERT INTO user_preferences (user_id, lang, alert_heat, alert_dust, alert_medical, emergency_contact, updated_at)
               VALUES (?,?,?,?,?,?,?)
               ON CONFLICT(user_id) DO UPDATE SET lang=excluded.lang, alert_heat=excluded.alert_heat,
               alert_dust=excluded.alert_dust, alert_medical=excluded.alert_medical, emergency_contact=excluded.emergency_contact, updated_at=excluded.updated_at""",
            (user["id"], payload.lang, int(payload.alert_heat), int(payload.alert_dust), int(payload.alert_medical), payload.emergency_contact.strip(), now().isoformat()),
        )
        return {"ok": True, "preferences": payload.model_dump()}

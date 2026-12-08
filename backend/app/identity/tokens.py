"""Dev stub token: ``scout.<body>.<sig>``, HMAC-signed with ``auth_secret``.

Security-specific (HMAC over a base64url JSON body); intentionally not part of
ScoutCommonsLibs.
"""
from __future__ import annotations

import base64
import hashlib
import hmac
import json
import time

from fastapi import HTTPException

from ..config import settings
from .models import Identity


def _b64(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).decode("ascii").rstrip("=")


def _unb64(s: str) -> bytes:
    pad = "=" * (-len(s) % 4)
    return base64.urlsafe_b64decode(s + pad)


def issue_token(ident: Identity, ttl: int = 60 * 60 * 24 * 14) -> str:
    payload = {
        "u": ident.user_id,
        "c": ident.company_id,
        "n": ident.display_name,
        "g": ident.groups,
        "r": ident.roles,
        "exp": int(time.time()) + ttl,
    }
    body = _b64(json.dumps(payload, separators=(",", ":")).encode())
    sig = _b64(
        hmac.new(settings.auth_secret.encode(), body.encode(), hashlib.sha256).digest()
    )
    return f"scout.{body}.{sig}"


def parse_stub_token(token: str) -> Identity:
    try:
        kind, body, sig = token.split(".", 2)
    except ValueError as e:
        raise HTTPException(status_code=401, detail="Bad token") from e
    if kind != "scout":
        raise HTTPException(status_code=401, detail="Bad token")
    expect = _b64(
        hmac.new(settings.auth_secret.encode(), body.encode(), hashlib.sha256).digest()
    )
    if not hmac.compare_digest(expect, sig):
        raise HTTPException(status_code=401, detail="Bad token")
    payload = json.loads(_unb64(body))
    if int(payload.get("exp") or 0) < time.time():
        raise HTTPException(status_code=401, detail="Token expired")
    return Identity(
        user_id=str(payload["u"]),
        company_id=str(payload.get("c") or "anthracite"),
        display_name=str(payload.get("n") or payload["u"]),
        groups=list(payload.get("g") or []),
        roles=list(payload.get("r") or []),
        auth="stub",
    )

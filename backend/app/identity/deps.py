"""FastAPI dependencies + the context-binding middleware.

Token selection: ``scout.*`` → dev stub; otherwise the Keycloak JWT path (when
a Keycloak URL is configured). ``auth_disabled`` yields a fixed ``dev`` identity.
"""
from __future__ import annotations

from typing import Optional

from fastapi import Header, HTTPException, Request

from ..config import settings
from .access import is_admin
from .keycloak import parse_keycloak_jwt
from .models import Identity, set_identity, _IDENT
from .tokens import parse_stub_token


def _dev_identity() -> Identity:
    return Identity(
        user_id="dev",
        company_id=settings.default_company,
        display_name="Dev",
        groups=["capture"],
        auth="disabled",
    )


async def identity_from_bearer(authorization: Optional[str]) -> Optional[Identity]:
    if not authorization:
        return None
    raw = authorization[7:].strip() if authorization.lower().startswith("bearer ") else authorization.strip()
    if not raw:
        return None
    if raw.startswith("scout."):
        return parse_stub_token(raw)
    if settings.keycloak_url:
        return await parse_keycloak_jwt(raw)
    raise HTTPException(status_code=401, detail="Unknown token")


async def get_identity(
    authorization: Optional[str] = Header(default=None),
) -> Identity:
    ident = await identity_from_bearer(authorization)
    if ident:
        return ident
    if settings.auth_disabled:
        return _dev_identity()
    raise HTTPException(status_code=401, detail="Sign in")


async def optional_identity(
    authorization: Optional[str] = Header(default=None),
) -> Optional[Identity]:
    try:
        return await get_identity(authorization=authorization)
    except HTTPException:
        return None


async def require_admin(
    authorization: Optional[str] = Header(default=None),
) -> "Identity":
    ident = await identity_from_bearer(authorization)
    if ident is None and settings.auth_disabled:
        ident = _dev_identity()
    if not is_admin(ident):
        raise HTTPException(status_code=403, detail="Admin only")
    return ident  # type: ignore[return-value]


async def bind_identity_middleware(request: Request, call_next):
    ident = None
    try:
        ident = await identity_from_bearer(request.headers.get("authorization"))
    except HTTPException:
        ident = None
    if ident is None and settings.auth_disabled:
        ident = _dev_identity()
    token = set_identity(ident)
    try:
        return await call_next(request)
    finally:
        _IDENT.reset(token)

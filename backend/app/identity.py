"""Request-scoped identity.

Three token shapes are understood:
  - ``scout.<body>.<sig>``  dev stub, HMAC-signed with ``auth_secret``.
  - Keycloak access token    verified *locally* against the realm JWKS
                             (RS256 signature + exp + issuer + audience). No
                             per-request round-trip to Keycloak.
  - none, when ``auth_disabled`` is set (dev) -> a fixed ``dev`` identity.
"""
from __future__ import annotations

import asyncio
import base64
import hashlib
import hmac
import json
import time
from contextvars import ContextVar
from dataclasses import dataclass, field
from typing import Any, Optional

from fastapi import Header, HTTPException, Request

from .config import settings

_IDENT: ContextVar[Optional["Identity"]] = ContextVar("scout_identity", default=None)


@dataclass
class Identity:
    user_id: str
    company_id: str
    display_name: str
    groups: list[str] = field(default_factory=list)
    roles: list[str] = field(default_factory=list)
    auth: str = "stub"  # stub | keycloak | disabled


def current_identity() -> Optional[Identity]:
    return _IDENT.get()


def set_identity(ident: Optional[Identity]):
    return _IDENT.set(ident)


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


# ---- Keycloak: local JWK/JWT validation --------------------------------
#
# We verify the access token's RS256 signature against the realm JWKS, plus
# exp / issuer / audience, entirely in-process. PyJWKClient fetches the JWKS
# once and caches the keys (keyed by ``kid``), so steady state is zero network.

_jwk_client: Any = None
_jwk_url: str = ""


def _jwks_url() -> str:
    explicit = (settings.auth_jwks_url or "").strip()
    if explicit:
        return explicit
    base = settings.keycloak_url.rstrip("/")
    return f"{base}/realms/{settings.keycloak_realm}/protocol/openid-connect/certs"


def _get_jwk_client():
    """Process-wide PyJWKClient, rebuilt only if the JWKS URL changes."""
    global _jwk_client, _jwk_url
    from jwt import PyJWKClient  # local import: optional dep

    url = _jwks_url()
    if _jwk_client is None or _jwk_url != url:
        _jwk_client = PyJWKClient(url, cache_keys=True, lifespan=3600)
        _jwk_url = url
    return _jwk_client


def _expected_issuers() -> list[str]:
    out: list[str] = []
    issuer = (settings.auth_issuer or "").rstrip("/")
    if issuer:
        out.append(issuer)
    for base in (settings.keycloak_url, settings.keycloak_public_url):
        b = (base or "").rstrip("/")
        if b:
            out.append(f"{b}/realms/{settings.keycloak_realm}")
    return out


def _check_issuer(claims: dict[str, Any]) -> None:
    expected = _expected_issuers()
    if expected and claims.get("iss") not in expected:
        raise HTTPException(status_code=401, detail="Token issuer mismatch")


def _check_audience(claims: dict[str, Any]) -> None:
    # Keycloak puts the client id in ``azp`` and often ``account`` in ``aud``,
    # so accept the configured audience in either slot.
    want = (settings.keycloak_audience or "").strip()
    if not want:
        return
    aud = claims.get("aud")
    auds = aud if isinstance(aud, list) else [aud] if aud else []
    if want in auds or claims.get("azp") == want:
        return
    raise HTTPException(status_code=401, detail="Token audience mismatch")


_ROLE_NAMES = {
    "master",
    "user_master",
    "super_admin",
    "capture",
}


def _company_from_groups(groups: list[str], claims: dict[str, Any]) -> str:
    for key in ("company_id", "company", "tenant", "org"):
        val = str(claims.get(key) or "").strip().lower()
        if val:
            return val
    for g in groups:
        raw = (g or "").strip().lstrip("/").lower()
        if not raw or raw in _ROLE_NAMES:
            continue
        if raw.startswith("company:"):
            return raw.split(":", 1)[1].strip() or settings.default_company
        if "/" in raw:
            head = raw.split("/", 1)[0].strip()
            if head and head not in _ROLE_NAMES:
                return head
        if raw not in _ROLE_NAMES:
            return raw
    return settings.default_company


def _collect_roles(claims: dict[str, Any], groups: list[str], user_id: str) -> list[str]:
    out: set[str] = set()
    for g in groups:
        name = str(g).strip().lstrip("/")
        if not name:
            continue
        low = name.lower().replace("-", "_")
        if low in _ROLE_NAMES:
            out.add(low)
        if low.startswith("role:"):
            out.add(low.split(":", 1)[1].strip())
    realm = claims.get("realm_access") or {}
    if isinstance(realm, dict):
        for r in realm.get("roles") or []:
            rr = str(r).strip().lower().replace("-", "_")
            if rr:
                out.add(rr)
    access = claims.get("resource_access") or {}
    if isinstance(access, dict):
        for _, spec in access.items():
            if isinstance(spec, dict):
                for r in spec.get("roles") or []:
                    rr = str(r).strip().lower().replace("-", "_")
                    if rr:
                        out.add(rr)
    if user_id.lower() in {x.lower() for x in settings.scout_owner_list}:
        out.add("super_admin")
    return sorted(out)


def _identity_from_claims(claims: dict[str, Any], auth: str) -> Identity:
    uid = (
        claims.get("preferred_username")
        or claims.get("cognito:username")
        or claims.get("username")
        or claims.get("email")
        or claims.get("sub")
    )
    if not uid:
        raise HTTPException(status_code=401, detail="Token has no username")
    groups = [str(g).lstrip("/") for g in (claims.get("groups") or [])]
    groups += [str(g).lstrip("/") for g in (claims.get("cognito:groups") or [])]
    roles = _collect_roles(claims, groups, str(uid))
    return Identity(
        user_id=str(uid),
        company_id=_company_from_groups(groups, claims),
        display_name=str(claims.get("name") or uid),
        groups=groups or ["capture"],
        roles=roles,
        auth=auth,
    )


async def parse_keycloak_jwt(token: str) -> Identity:
    import jwt  # local import: optional dep

    try:
        signing_key = await asyncio.to_thread(
            _get_jwk_client().get_signing_key_from_jwt, token
        )
    except HTTPException:
        raise
    except Exception as e:  # noqa: BLE001 — JWKS fetch / kid lookup failures
        raise HTTPException(status_code=401, detail=f"Signing key lookup failed: {e}") from e

    try:
        claims = jwt.decode(
            token,
            signing_key.key,
            algorithms=["RS256"],
            # We enforce aud/iss ourselves (Keycloak's aud is quirky).
            options={"require": ["exp"], "verify_aud": False},
            leeway=30,
        )
    except jwt.ExpiredSignatureError as e:
        raise HTTPException(status_code=401, detail="Token expired") from e
    except jwt.InvalidTokenError as e:
        raise HTTPException(status_code=401, detail=f"Invalid token: {e}") from e

    _check_issuer(claims)
    _check_audience(claims)
    return _identity_from_claims(claims, auth="keycloak")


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
        return Identity(
            user_id="dev",
            company_id=settings.default_company,
            display_name="Dev",
            groups=["capture"],
            auth="disabled",
        )
    raise HTTPException(status_code=401, detail="Sign in")


async def optional_identity(
    authorization: Optional[str] = Header(default=None),
) -> Optional[Identity]:
    try:
        return await get_identity(authorization=authorization)
    except HTTPException:
        return None


def is_admin(ident: Optional["Identity"]) -> bool:
    """Curators of the GLOBAL artifact store. In dev (auth disabled) with no
    explicit allow-list, everyone is an admin; otherwise the user_id must be in
    SCOUT_ADMINS."""
    admins = settings.scout_admin_list
    if not admins:
        return settings.auth_disabled
    if ident and ("super_admin" in {r.lower() for r in ident.roles}):
        return True
    return bool(ident and ident.user_id in admins)


def has_role(ident: Optional["Identity"], role: str) -> bool:
    if not ident:
        return False
    want = role.strip().lower().replace("-", "_")
    have = {r.lower().replace("-", "_") for r in (ident.roles or [])}
    return want in have


def can_master_override(ident: Optional["Identity"]) -> bool:
    if not ident:
        return False
    # Policy: score-gate overrides are Keycloak-only.
    if not settings.keycloak_url or ident.auth != "keycloak":
        return False
    return has_role(ident, "super_admin") or has_role(ident, "master") or has_role(ident, "user_master")


async def require_admin(
    authorization: Optional[str] = Header(default=None),
) -> "Identity":
    ident = await identity_from_bearer(authorization)
    if ident is None and settings.auth_disabled:
        ident = Identity(
            user_id="dev",
            company_id=settings.default_company,
            display_name="Dev",
            groups=["capture"],
            auth="disabled",
        )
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
        ident = Identity(
            user_id="dev",
            company_id=settings.default_company,
            display_name="Dev",
            groups=["capture"],
            auth="disabled",
        )
    token = set_identity(ident)
    try:
        return await call_next(request)
    finally:
        _IDENT.reset(token)

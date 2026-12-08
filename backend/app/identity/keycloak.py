"""Keycloak / OIDC access tokens, verified locally against the realm JWKS.

We verify the access token's RS256 signature against the realm JWKS, plus
exp / issuer / audience, entirely in-process. PyJWKClient fetches the JWKS once
and caches the keys (keyed by ``kid``), so steady state is zero network.
"""
from __future__ import annotations

import asyncio
from typing import Any

from fastapi import HTTPException

from ..config import settings
from .models import Identity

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

"""Request-scoped identity.

Three token shapes are understood:
  - ``scout.<body>.<sig>``  dev stub, HMAC-signed with ``auth_secret`` (tokens).
  - Keycloak access token    verified *locally* against the realm JWKS (keycloak).
  - none, when ``auth_disabled`` is set (dev) -> a fixed ``dev`` identity.

Split from a single identity.py module; the public API is unchanged. The
Keycloak JWT verification lives in the ``keycloak`` submodule — tests that stub
the JWK client should patch ``identity.keycloak._get_jwk_client``.
"""
from __future__ import annotations

from fastapi import HTTPException  # re-exported: tests use identity.HTTPException

from ..config import settings  # re-exported: tests monkeypatch identity.settings
from . import keycloak
from .access import can_master_override, has_role, is_admin
from .deps import (
    bind_identity_middleware,
    get_identity,
    identity_from_bearer,
    optional_identity,
    require_admin,
)
from .keycloak import _company_from_groups, parse_keycloak_jwt
from .models import Identity, current_identity, set_identity
from .tokens import issue_token, parse_stub_token

__all__ = [
    "Identity",
    "current_identity",
    "set_identity",
    "issue_token",
    "parse_stub_token",
    "parse_keycloak_jwt",
    "identity_from_bearer",
    "get_identity",
    "optional_identity",
    "require_admin",
    "bind_identity_middleware",
    "is_admin",
    "has_role",
    "can_master_override",
    "settings",
    "HTTPException",
    "keycloak",
]

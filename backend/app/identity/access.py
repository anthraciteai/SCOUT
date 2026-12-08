"""Authorization helpers: admin / role checks and the Master override gate."""
from __future__ import annotations

from typing import Optional

from ..config import settings
from .models import Identity


def is_admin(ident: Optional["Identity"]) -> bool:
    """Curators of the GLOBAL artifact store. In dev (auth disabled) with no
    explicit allow-list, everyone is an admin; otherwise the user_id must be in
    SCOUT_ADMINS."""
    if ident and ("super_admin" in {r.lower() for r in ident.roles}):
        return True
    admins = settings.scout_admin_list
    if not admins:
        return settings.auth_disabled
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

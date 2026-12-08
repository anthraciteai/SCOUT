"""Keycloak Admin REST helper for the deployment admin page.

Lets a super-admin list the realm's sign-in accounts, list realm groups, and
provision a new user (with a temporary password + group membership) without
leaving SCOUT. Everything goes through the Keycloak Admin API using the
bootstrap admin credentials (KEYCLOAK_ADMIN_USER / KEYCLOAK_ADMIN_PASSWORD)
against the in-cluster ``keycloak_url``.

If admin credentials or the Keycloak URL are not configured, ``configured()``
returns False and callers surface a clean "not configured" state instead of
blowing up.
"""
from __future__ import annotations

from typing import Any, Optional

import httpx

from .config import settings


class KeycloakAdminError(RuntimeError):
    """Raised when a Keycloak admin call fails. ``status`` mirrors HTTP."""

    def __init__(self, message: str, status: int = 502):
        super().__init__(message)
        self.status = status


def configured() -> bool:
    return bool(
        settings.keycloak_url
        and settings.keycloak_admin_user
        and settings.keycloak_admin_password
    )


def _base() -> str:
    return settings.keycloak_url.rstrip("/")


async def _admin_token() -> str:
    """Password grant against the master realm with the admin-cli client."""
    url = f"{_base()}/realms/master/protocol/openid-connect/token"
    data = {
        "client_id": settings.keycloak_admin_client,
        "username": settings.keycloak_admin_user,
        "password": settings.keycloak_admin_password,
        "grant_type": "password",
    }
    try:
        async with httpx.AsyncClient(timeout=10.0) as c:
            r = await c.post(url, data=data)
    except Exception as e:  # noqa: BLE001 — network/DNS
        raise KeycloakAdminError(f"Keycloak unreachable: {e}", 502) from e
    if r.status_code != 200:
        raise KeycloakAdminError(
            f"Keycloak admin login failed ({r.status_code})", 502
        )
    tok = r.json().get("access_token")
    if not tok:
        raise KeycloakAdminError("Keycloak admin login returned no token", 502)
    return tok


def _realm_url(path: str) -> str:
    return f"{_base()}/admin/realms/{settings.keycloak_realm}{path}"


async def list_users(limit: int = 200) -> list[dict[str, Any]]:
    """Realm sign-in accounts, normalized to the fields the UI needs."""
    if not configured():
        return []
    token = await _admin_token()
    headers = {"Authorization": f"Bearer {token}"}
    async with httpx.AsyncClient(timeout=15.0, headers=headers) as c:
        r = await c.get(_realm_url("/users"), params={"max": limit, "briefRepresentation": "true"})
        if r.status_code != 200:
            raise KeycloakAdminError(f"List users failed ({r.status_code})", 502)
        users = r.json()
        out: list[dict[str, Any]] = []
        for u in users:
            uid = u.get("id")
            groups: list[str] = []
            if uid:
                gr = await c.get(_realm_url(f"/users/{uid}/groups"))
                if gr.status_code == 200:
                    groups = [g.get("name", "") for g in gr.json() if g.get("name")]
            out.append(
                {
                    "id": uid,
                    "username": (u.get("username") or "").lower(),
                    "email": u.get("email"),
                    "first_name": u.get("firstName"),
                    "last_name": u.get("lastName"),
                    "display_name": (
                        " ".join(
                            x for x in [u.get("firstName"), u.get("lastName")] if x
                        ).strip()
                        or u.get("username")
                    ),
                    "enabled": bool(u.get("enabled", True)),
                    "groups": groups,
                }
            )
    return out


async def list_groups() -> list[dict[str, Any]]:
    """Top-level realm groups (name + id)."""
    if not configured():
        return []
    token = await _admin_token()
    headers = {"Authorization": f"Bearer {token}"}
    async with httpx.AsyncClient(timeout=10.0, headers=headers) as c:
        r = await c.get(_realm_url("/groups"), params={"briefRepresentation": "true"})
        if r.status_code != 200:
            raise KeycloakAdminError(f"List groups failed ({r.status_code})", 502)
        return [
            {"id": g.get("id"), "name": g.get("name")}
            for g in r.json()
            if g.get("id")
        ]


async def _find_group_id(client: httpx.AsyncClient, name: str) -> Optional[str]:
    r = await client.get(_realm_url("/groups"), params={"search": name})
    if r.status_code != 200:
        return None

    def _walk(groups: list[dict]) -> Optional[str]:
        for g in groups:
            if (g.get("name") or "").lower() == name.lower():
                return g.get("id")
            sub = _walk(g.get("subGroups") or [])
            if sub:
                return sub
        return None

    return _walk(r.json())


async def create_user(
    *,
    username: str,
    password: str,
    email: Optional[str] = None,
    first_name: Optional[str] = None,
    last_name: Optional[str] = None,
    group: Optional[str] = None,
    temporary_password: bool = True,
) -> dict[str, Any]:
    """Create a realm user with a (temporary) password and optional group.

    Returns ``{"id", "username", "created"}``. If the user already exists we
    surface a 409 so the caller can report it instead of silently duplicating.
    """
    if not configured():
        raise KeycloakAdminError("Keycloak admin is not configured", 400)
    uname = username.strip().lower()
    if not uname:
        raise KeycloakAdminError("username is required", 400)
    if not password:
        raise KeycloakAdminError("password is required", 400)

    token = await _admin_token()
    headers = {"Authorization": f"Bearer {token}"}
    payload = {
        "username": uname,
        "enabled": True,
        "emailVerified": bool(email),
        "credentials": [
            {"type": "password", "value": password, "temporary": temporary_password}
        ],
    }
    if email:
        payload["email"] = email.strip()
    if first_name:
        payload["firstName"] = first_name.strip()
    if last_name:
        payload["lastName"] = last_name.strip()

    async with httpx.AsyncClient(timeout=15.0, headers=headers) as c:
        r = await c.post(_realm_url("/users"), json=payload)
        if r.status_code == 409:
            raise KeycloakAdminError(f"User '{uname}' already exists", 409)
        if r.status_code not in (201, 204):
            raise KeycloakAdminError(
                f"Create user failed ({r.status_code}): {r.text[:200]}", 502
            )
        # Resolve the new id from the Location header, else look it up.
        user_id = ""
        loc = r.headers.get("Location") or ""
        if "/users/" in loc:
            user_id = loc.rsplit("/", 1)[-1]
        if not user_id:
            lr = await c.get(_realm_url("/users"), params={"username": uname, "exact": "true"})
            if lr.status_code == 200 and lr.json():
                user_id = lr.json()[0].get("id", "")

        if group and user_id:
            gid = await _find_group_id(c, group)
            if gid:
                await c.put(_realm_url(f"/users/{user_id}/groups/{gid}"))

    return {"id": user_id, "username": uname, "created": True, "group": group}

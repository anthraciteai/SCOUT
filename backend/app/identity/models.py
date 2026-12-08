"""The Identity dataclass + request-scoped context var."""
from __future__ import annotations

from contextvars import ContextVar
from dataclasses import dataclass, field
from typing import Optional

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

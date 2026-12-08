"""Vault-backed cache for topic intel.

SHARED artifacts (OCR text, LLM summary) are topic-intrinsic and computed once
for everyone; a *fit* is private and scoped to the caller's verified identity.
Legacy flat-disk copies are promoted into the vault on first miss (no re-OCR).
"""
from __future__ import annotations

import json
import os
import re
from typing import Any, Optional

from fastapi import HTTPException

from ...config import settings
from ...identity import current_identity
from ...vault import get_vault


def _legacy_dir(topic_id: str) -> str:
    """Old flat disk cache: {data_dir}/topic_intel/{id}/. Read-only now; used
    to migrate text/summary into the vault without re-OCR / re-summarize."""
    safe = re.sub(r"[^A-Za-z0-9_.-]", "_", topic_id)[:120]
    return os.path.join(settings.data_dir, "topic_intel", safe)


def _legacy_read(topic_id: str, name: str) -> Optional[dict[str, Any]]:
    try:
        with open(os.path.join(_legacy_dir(topic_id), name), "r", encoding="utf-8") as f:
            return json.load(f)
    except (OSError, json.JSONDecodeError):
        return None


def _read_shared(topic_id: str, kind: str) -> Optional[dict[str, Any]]:
    """Read a SHARED topic artifact (kind = 'text'|'summary') from the vault,
    promoting any legacy disk copy on first miss."""
    vault = get_vault()
    key = vault.intel_text_key(topic_id) if kind == "text" else vault.intel_summary_key(topic_id)
    obj = vault.read_json(key)
    if obj is None:
        legacy = _legacy_read(topic_id, f"{kind}.json")
        if legacy is not None:
            vault.write_json(key, legacy, compact=True)
            obj = legacy
    return obj if isinstance(obj, dict) else None


def _write_shared(topic_id: str, kind: str, payload: dict[str, Any]) -> None:
    vault = get_vault()
    key = vault.intel_text_key(topic_id) if kind == "text" else vault.intel_summary_key(topic_id)
    vault.write_json(key, payload, compact=True)


def _read_fit(topic_id: str, company_id: str, user_id: str) -> Optional[dict[str, Any]]:
    obj = get_vault().read_json(get_vault().intel_fit_key(topic_id, company_id, user_id))
    return obj if isinstance(obj, dict) else None


def _write_fit(topic_id: str, company_id: str, user_id: str, payload: dict[str, Any]) -> None:
    get_vault().write_json(
        get_vault().intel_fit_key(topic_id, company_id, user_id), payload, compact=True
    )


def _require_fit_access(topic_id: str) -> tuple[str, str]:
    """Return (company_id, user_id) for the caller, enforcing company
    membership in production. Returns the key used to scope the fit."""
    from . import _ident_key  # package hosts _ident_key (tests monkeypatch identity there)

    cid, uid = _ident_key()
    ident = current_identity()
    if settings.auth_disabled:
        return cid, uid
    if ident is None:
        raise HTTPException(status_code=401, detail="Sign in")
    if not get_vault().can_read_sbir(ident, topic_id):
        raise HTTPException(status_code=403, detail="Not a member of this company")
    return cid, uid

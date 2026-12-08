"""Manifest state: migrate-on-read seeding, per-model availability, and the
examine payload Master renders (live flat key + every model namespace).
"""
from __future__ import annotations

from typing import Any

from ... import catalog
from ...vault import get_vault
from .keys import MANUAL_MODEL, _legacy_key, _live_payload, _manifest_key


def _migrate(kind: str, topic_id: str, model: str) -> dict[str, Any]:
    """Seed v1 (scout, published) from the legacy flat key if the manifest is
    empty, so existing topics show history without a regen."""
    v = get_vault()
    key = _manifest_key(kind, topic_id, model)
    man = v.read_manifest(key)
    if man.get("versions"):
        return man
    legacy = v.read_json(_legacy_key(kind, topic_id))
    if isinstance(legacy, dict) and legacy:
        return v.add_version(
            key, legacy, source="scout", author="scout", note="migrated", model=model, publish=True
        )
    return man


def _apply_published(kind: str, topic_id: str, payload: dict[str, Any]) -> None:
    """Make a version live for downstream consumers (sync legacy + hot cache)."""
    v = get_vault()
    if kind == "tags":
        catalog.apply_published_tags(topic_id, payload)
    else:
        v.write_json(_legacy_key(kind, topic_id), payload, compact=True)


def _is_migrate_note(note: str) -> bool:
    return (note or "").strip().lower().startswith("migrated")


def _model_available(versions: list[dict[str, Any]]) -> bool:
    """True only if this namespace has a real generation/edit — not a live-key seed.

    Migrate-on-read used to copy response.json into every empty model folder, which
    made nova look identical to llama. Those clones are not selectable in Master.
    """
    if not versions:
        return False
    return any(not _is_migrate_note(str(v.get("note") or "")) for v in versions)


def _kind_state(kind: str, topic_id: str, model: str, *, migrate: bool = True) -> dict[str, Any]:
    v = get_vault()
    man = _migrate(kind, topic_id, model) if migrate else v.read_manifest(_manifest_key(kind, topic_id, model))
    pub_sha = man.get("published")
    draft_sha = man.get("draft")
    reviewed_sha = man.get("reviewed")
    key = _manifest_key(kind, topic_id, model)
    versions = list(reversed(man.get("versions") or []))
    is_manual = kind != "ocr" and v.slug(model) == v.slug(MANUAL_MODEL)
    if kind == "ocr" or is_manual:
        available = True
    else:
        available = _model_available(versions)
    return {
        "kind": kind,
        "model": model or None,
        "slug": v.slug(model) if model else None,
        "published_sha": pub_sha,
        "draft_sha": draft_sha,
        "reviewed_sha": reviewed_sha,
        "ok": bool(reviewed_sha and pub_sha and reviewed_sha == pub_sha),
        "published": v.read_version(key, pub_sha) if pub_sha else None,
        "draft": v.read_version(key, draft_sha) if draft_sha else None,
        "versions": versions,
        "available": available,
        "is_manual": is_manual,
    }


def _kind_examine(kind: str, topic_id: str, active_model: str) -> dict[str, Any]:
    """Full examine payload: live flat key + every model namespace that exists.

    Empty / migrate-only namespaces are listed with ``available: false``.
    ``manual`` is always included for non-OCR kinds so Master can curate by hand.
    """
    v = get_vault()
    models = list(v.list_kind_models(topic_id, kind))
    if kind != "ocr":
        # Runtime model (may be empty / n/a until generated).
        if active_model:
            active_slug = v.slug(active_model)
            if not any(v.slug(m) == active_slug for m in models):
                models.append(active_model)
        # Always-on Manual column.
        if not any(v.slug(m) == v.slug(MANUAL_MODEL) for m in models):
            models.append(MANUAL_MODEL)
    by_model: list[dict[str, Any]] = []
    for m in models if kind != "ocr" else [""]:
        by_model.append(_kind_state(kind, topic_id, m, migrate=False))
    # Stable column order: available LLMs, then manual, then unavailable stubs last.
    def _col_key(s: dict[str, Any]) -> tuple:
        m = s.get("model") or ""
        if s.get("is_manual"):
            return (1, m.lower())
        if s.get("available"):
            return (0, m.lower())
        return (2, m.lower())

    by_model.sort(key=_col_key)
    available = [s for s in by_model if s.get("available")]
    selected = next((s for s in available if s.get("model") == active_model), None)
    if selected is None:
        selected = available[0] if available else (
            by_model[0] if by_model else _kind_state(kind, topic_id, active_model, migrate=False)
        )
    return {
        **selected,
        "live": _live_payload(kind, topic_id),
        "live_key": _legacy_key(kind, topic_id),
        "models": by_model,
        "active_model": active_model or None,
    }

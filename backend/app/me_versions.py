"""Content-addressed ME resume versions (checksum dedupe + vault snapshots)."""
from __future__ import annotations

import hashlib
import unicodedata
from datetime import datetime, timezone
from typing import Any, Optional

from sqlmodel import Session, select

from . import catalog
from .models import Resume
from .vault import Vault, get_vault


def normalize_me(text: str) -> str:
    """Canonical form for hashing: NFC, strip trailing ws per line, one trailing NL."""
    raw = unicodedata.normalize("NFC", text or "")
    lines = [ln.rstrip() for ln in raw.replace("\r\n", "\n").replace("\r", "\n").split("\n")]
    body = "\n".join(lines).rstrip() + "\n"
    return body if body.strip() else ""


def content_sha(text: str) -> str:
    norm = normalize_me(text)
    return hashlib.sha256(norm.encode("utf-8")).hexdigest()[:16]


def _now() -> str:
    return datetime.now(timezone.utc).isoformat()


def publish_me(
    user_id: str,
    text: str,
    *,
    source: str = "paste",
    filename: Optional[str] = None,
    parent_sha: Optional[str] = None,
    note: Optional[str] = None,
    pdf_bytes: Optional[bytes] = None,
    display_name: Optional[str] = None,
    company_id: Optional[str] = None,
    session: Optional[Session] = None,
    vault: Optional[Vault] = None,
) -> dict[str, Any]:
    """Write/idempotently set ME version. Returns {sha, deduped, chars, ...}."""
    v = vault or get_vault()
    uid = (user_id or "").strip()
    if not uid:
        raise ValueError("user_id required")
    norm = normalize_me(text)
    if not norm.strip():
        raise ValueError("ME text is empty")
    sha = content_sha(norm)
    snap_key = f"users/{uid}/resume/v/{sha}/me.md"
    meta_key = f"users/{uid}/resume/v/{sha}/meta.json"
    current_key = f"users/{uid}/resume/current.json"
    live_key = f"users/{uid}/me.md"

    deduped = v.exists(snap_key)
    if not deduped:
        v.write_text(snap_key, norm)
        meta = {
            "sha": sha,
            "source": source,
            "filename": filename,
            "parent_sha": parent_sha,
            "note": note or "",
            "chars": len(norm),
            "created_at": _now(),
        }
        v.write_json(meta_key, meta)
    else:
        meta = v.read_json(meta_key) or {"sha": sha, "source": source}

    if pdf_bytes and not v.exists(f"users/{uid}/resume/v/{sha}/source.pdf"):
        v.write_bytes(f"users/{uid}/resume/v/{sha}/source.pdf", pdf_bytes)

    v.write_text(live_key, norm)
    if display_name and display_name.strip():
        v.write_text(f"users/{uid}/display_name.txt", display_name.strip() + "\n")

    cur = {
        "sha": sha,
        "chars": len(norm),
        "source": source,
        "updated_at": _now(),
        "note": note or meta.get("note") or "",
        "filename": filename or meta.get("filename"),
        "parent_sha": parent_sha or meta.get("parent_sha"),
    }
    v.write_json(current_key, cur)

    if company_id:
        catalog.refresh_resume_tags_from_bundle(uid, company_id)

    if session is not None:
        _sync_sqlite_me(session, norm, sha, filename=filename, name=display_name or "ME")

    return {
        "sha": sha,
        "deduped": deduped,
        "chars": len(norm),
        "source": source,
        "current": cur,
        "text": norm,
    }


def _sync_sqlite_me(
    session: Session,
    text: str,
    sha: str,
    *,
    filename: Optional[str] = None,
    name: str = "ME",
) -> Resume:
    rows = list(session.exec(select(Resume).where(Resume.kind == "me")).all())
    active = next((r for r in rows if r.is_active), rows[0] if rows else None)
    if active is None:
        active = Resume(name=name or "ME", text=text, is_active=True, kind="me", filename=filename)
        if hasattr(active, "content_sha"):
            active.content_sha = sha
        session.add(active)
    else:
        for r in rows:
            if r.id != active.id and r.is_active:
                r.is_active = False
                session.add(r)
        active.text = text
        active.is_active = True
        active.kind = "me"
        active.name = name or active.name or "ME"
        if filename:
            active.filename = filename
        active.updated_at = datetime.utcnow()
        if hasattr(active, "content_sha"):
            active.content_sha = sha
        session.add(active)
    session.commit()
    session.refresh(active)
    return active


def current_meta(user_id: str, vault: Optional[Vault] = None) -> dict[str, Any]:
    v = vault or get_vault()
    return v.read_json(f"users/{user_id}/resume/current.json") or {}


def list_versions(user_id: str, vault: Optional[Vault] = None) -> list[dict[str, Any]]:
    v = vault or get_vault()
    uid = user_id.strip()
    prefix = f"users/{uid}/resume/v/"
    keys = v.list_prefix(prefix) if hasattr(v, "list_prefix") else []
    shas: set[str] = set()
    for key in keys:
        # users/{uid}/resume/v/{sha}/...
        parts = key.replace("\\", "/").split("/")
        try:
            i = parts.index("v")
            shas.add(parts[i + 1])
        except (ValueError, IndexError):
            continue
    cur = current_meta(uid, v)
    out: list[dict[str, Any]] = []
    for sha in shas:
        meta = v.read_json(f"users/{uid}/resume/v/{sha}/meta.json") or {"sha": sha}
        meta["is_current"] = cur.get("sha") == sha
        meta["has_export"] = v.exists(f"users/{uid}/resume/v/{sha}/export.pdf")
        meta["has_source"] = v.exists(f"users/{uid}/resume/v/{sha}/source.pdf")
        out.append(meta)
    out.sort(key=lambda m: str(m.get("created_at") or ""), reverse=True)
    return out


def read_version_text(user_id: str, sha: str, vault: Optional[Vault] = None) -> Optional[str]:
    v = vault or get_vault()
    return v.read_text(f"users/{user_id}/resume/v/{sha}/me.md") or None


def restore_version(
    user_id: str,
    sha: str,
    *,
    company_id: Optional[str] = None,
    session: Optional[Session] = None,
    vault: Optional[Vault] = None,
) -> dict[str, Any]:
    text = read_version_text(user_id, sha, vault)
    if not text:
        raise ValueError(f"version {sha} not found")
    meta = (vault or get_vault()).read_json(f"users/{user_id}/resume/v/{sha}/meta.json") or {}
    return publish_me(
        user_id,
        text,
        source="restore",
        parent_sha=sha,
        note=f"Restored {sha}",
        filename=meta.get("filename"),
        company_id=company_id,
        session=session,
        vault=vault,
    )

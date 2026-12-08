"""Immutable gzip blobs + the versioned-manifest layer built on top of them.

A global artifact is an ordered list of immutable blob versions plus a manifest
recording which version is `published` (what everyone reads) and an optional
`draft` (staged in MASTER, not yet public). Nothing is ever deleted.
"""
from __future__ import annotations

import gzip
import json
from typing import Any, Optional

from ..commons.hashing import sha16
from .paths import _now


class VersionMixin:
    # ---- blob store ------------------------------------------------------

    def put_blob(self, obj: Any) -> str:
        raw = json.dumps(obj, separators=(",", ":"), ensure_ascii=False, default=str).encode("utf-8")
        sha = sha16(raw)
        key = self.blob_key(sha)
        if not self.exists(key):
            self.write_bytes(key, gzip.compress(raw, compresslevel=6))
        return sha

    def get_blob(self, sha: str) -> Optional[Any]:
        data = self.read_bytes(self.blob_key(sha))
        if not data:
            return None
        if data[:2] == b"\x1f\x8b":
            data = gzip.decompress(data)
        try:
            return json.loads(data)
        except (json.JSONDecodeError, UnicodeDecodeError):
            return None

    # ---- versioned manifests ---------------------------------------------

    def read_manifest(self, key: str) -> dict[str, Any]:
        obj = self.read_json(key)
        if not isinstance(obj, dict):
            obj = {}
        obj.setdefault("versions", [])
        obj.setdefault("published", None)
        obj.setdefault("draft", None)
        obj.setdefault("reviewed", None)
        return obj

    def add_version(
        self,
        key: str,
        payload: Any,
        *,
        source: str = "scout",
        author: str = "scout",
        note: str = "",
        model: str = "",
        publish: Optional[bool] = None,
    ) -> dict[str, Any]:
        """Append an immutable version blob and update the manifest.

        publish=True  -> set it published (Publish / revert-forward).
        publish=False -> stage it as the draft (human edit awaiting review).
        publish=None  -> auto: publish only if nothing is published yet (so the
                         first Scout pass goes live, but later regenerations
                         stage as a draft and never clobber a curated version).
        """
        sha = self.put_blob(payload)
        man = self.read_manifest(key)
        entry = {
            "sha": sha,
            "source": source,
            "author": author or source,
            "note": note or "",
            "model": model or "",
            "created_at": _now(),
        }
        # Record provenance unless this is a no-op repeat of the latest version.
        if not (man["versions"] and man["versions"][-1].get("sha") == sha
                and man["versions"][-1].get("source") == source):
            man["versions"].append(entry)
        if publish is True or (publish is None and not man.get("published")):
            man["published"] = sha
            man["draft"] = None
        elif publish is False:
            man["draft"] = sha
        man["updated_at"] = _now()
        self.write_json(key, man, compact=True)
        return man

    def publish_version(self, key: str, sha: Optional[str] = None) -> dict[str, Any]:
        man = self.read_manifest(key)
        target = sha or man.get("draft")
        if target and any(v.get("sha") == target for v in man["versions"]):
            man["published"] = target
            if man.get("draft") == target:
                man["draft"] = None
            man["updated_at"] = _now()
            self.write_json(key, man, compact=True)
        return man

    def discard_draft(self, key: str) -> dict[str, Any]:
        man = self.read_manifest(key)
        man["draft"] = None
        man["updated_at"] = _now()
        self.write_json(key, man, compact=True)
        return man

    def mark_reviewed(
        self, key: str, sha: Optional[str] = None, *, by: str = ""
    ) -> dict[str, Any]:
        """Certify a version as human-OK for this namespace only (not live)."""
        man = self.read_manifest(key)
        target = sha or man.get("published")
        if target and any(v.get("sha") == target for v in man["versions"]):
            man["reviewed"] = target
            man["reviewed_at"] = _now()
            man["reviewed_by"] = by or ""
            man["updated_at"] = _now()
            self.write_json(key, man, compact=True)
        return man

    def read_published(self, key: str) -> Optional[Any]:
        man = self.read_manifest(key)
        sha = man.get("published")
        return self.get_blob(str(sha)) if sha else None

    def read_draft(self, key: str) -> Optional[Any]:
        man = self.read_manifest(key)
        sha = man.get("draft")
        return self.get_blob(str(sha)) if sha else None

    def read_version(self, key: str, sha: str) -> Optional[Any]:
        from .paths import _ok

        return self.get_blob(_ok(sha))

    def list_kind_models(self, topic_id: str, kind: str) -> list[str]:
        """Return model display names that have a manifest for this kind.

        OCR is model-agnostic (returns [\"\"]). Tags/summary live under
        ``llm/{slug}/…``; global agents under ``agent/{kind}/{slug}/``.
        """
        from .paths import _ok

        tid = _ok(topic_id)
        if kind == "ocr":
            return [""]
        found: dict[str, str] = {}  # slug -> preferred display model
        if kind in ("tags", "summary"):
            pref = f"sbirs/{tid}/llm/"
            suffix = f"/{kind}/manifest.json"
            for key in self.list_prefix(pref):
                if not key.endswith(suffix):
                    continue
                mid = key[len(pref) : -len(suffix)]
                slug = mid.split("/", 1)[0]
                if not slug:
                    continue
                man = self.read_manifest(f"sbirs/{tid}/llm/{slug}/{kind}/manifest.json")
                model = ""
                for v in reversed(man.get("versions") or []):
                    if v.get("model"):
                        model = str(v["model"])
                        break
                found[slug] = model or slug
        else:
            # objectives / program_office / any other agent kind
            agent = self.slug(kind)
            pref = f"sbirs/{tid}/agent/{agent}/"
            for key in self.list_prefix(pref):
                if not key.endswith("/manifest.json"):
                    continue
                rest = key[len(pref) :]
                # expect "{slug}/manifest.json" — skip nested junk
                parts = rest.split("/")
                if len(parts) != 2 or parts[1] != "manifest.json":
                    continue
                slug = parts[0]
                if slug in ("", "v"):
                    continue
                man = self.read_manifest(f"{pref}{slug}/manifest.json")
                model = ""
                for v in reversed(man.get("versions") or []):
                    if v.get("model"):
                        model = str(v["model"])
                        break
                found[slug] = model or slug
        # Stable order: display name ascending
        return sorted(found.values(), key=lambda m: m.lower())

"""Stable content hashes for collab cards + desk payloads (ScoutCommonsLibs)."""
from __future__ import annotations

from ..commons import sha16, sha_hex


def content_sha(text: str) -> str:
    return sha16(text or "")


def fingerprint(cards: list[dict]) -> str:
    joined = "|".join(sorted(str(c.get("sha") or "") for c in cards))
    return sha_hex(joined, 24)

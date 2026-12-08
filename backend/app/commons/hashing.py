"""Stable content hashes for cache keys / snapshot tags.

Portable: stdlib only, no SCOUT-domain knowledge.
"""
from __future__ import annotations

import hashlib
from typing import Optional, Union


def sha_hex(data: Union[str, bytes, None], n: Optional[int] = None) -> str:
    """Hex SHA-256 of text or bytes, optionally truncated to `n` chars."""
    if isinstance(data, bytes):
        raw = data
    else:
        raw = (data or "").encode("utf-8")
    digest = hashlib.sha256(raw).hexdigest()
    return digest[:n] if n else digest


def sha16(data: Union[str, bytes, None]) -> str:
    """16-char SHA-256 prefix — the common cache/snapshot key length."""
    return sha_hex(data, 16)

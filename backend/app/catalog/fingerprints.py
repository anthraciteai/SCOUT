"""Cheap content identities for change detection on the open window."""
from __future__ import annotations

from typing import Any, Optional

from ..commons.hashing import sha16
from ..commons.text import strip_html as _strip_html


def fingerprint(topic: dict[str, Any]) -> str:
    """Cheap search-row identity. Changes when a round amends title/dates/keywords."""
    keys = (
        "topicId",
        "topicTitle",
        "title",
        "topicCode",
        "finalTopicCode",
        "topicStatus",
        "keywords",
        "topicStartDate",
        "topicEndDate",
        "topicPreReleaseStartDate",
        "solicitationTitle",
    )
    blob = "|".join(str(topic.get(k) or "") for k in keys)
    return sha16(blob)


def content_sha(topic: dict[str, Any]) -> str:
    blob = "|".join(
        _strip_html(str(topic.get(k) or ""))
        for k in (
            "topicTitle",
            "title",
            "keywords",
            "objective",
            "topicObjective",
            "description",
            "topicDescription",
        )
    )
    return sha16(blob)


def _ms(topic: dict[str, Any], *keys: str) -> Optional[int]:
    for k in keys:
        v = topic.get(k)
        if isinstance(v, (int, float)) and v > 0:
            return int(v)
        if isinstance(v, str) and v.isdigit():
            return int(v)
    return None
